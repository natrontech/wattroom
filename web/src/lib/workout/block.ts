import { feltGrade } from '#lib/ride/ride-grade.ts';
import { ZONE_NAMES, zoneOf } from '#lib/components/zones.ts';
import { formatClock } from '#lib/format.ts';
import type { HudSnapshot } from '#lib/hud/feed.ts';
import type { RoadReadout } from '#lib/road/readout.ts';
import type { TracePoint } from '#lib/components/trace.ts';
import { toleranceBand } from '#lib/workout/guards.ts';
import type { Segment, TargetInfo, Workout } from '#lib/workout/types.ts';

/** How long a finished block's line stays up in the next one (#3090). */
export const LAST_BLOCK_SECONDS = 6;

/** The 3-2-1 before a harder block: docs/spec/workouts.md's numbers. */
const LEAD_IN = { seconds: 3, risePercent: 15, afterSeconds: 20 } as const;

/**
 * How the trainer rides the block (ADR-0062's table): to the watts in ERG;
 * in ERG on a route whose blocks run by the clock, the road only shown
 * ("scenery"); or the road's own grade in SIM, felt as ADR-0062 scales it.
 */
export type BlockTrainer =
	| { kind: 'erg' }
	| { kind: 'scenery' }
	| { kind: 'road'; grade: number; felt: number };

/**
 * The block a rider is in, as every riding surface reads it — the live
 * shell's, the solo ride's and the ramp test's.
 */
export interface Block {
	/** 1-based position in the flattened timeline, for "block 3 of 6" */
	index: number;
	count: number;
	/**
	 * Where in the work this is, in the ride's own words, over the time left:
	 * the ramp test's "Step 3 of 25", whose warm-up is no step. Absent, the
	 * label and "3/6".
	 */
	place?: string;
	label: string;
	watts: number;
	secondsLeft: number;
	/** How much of it is behind the rider, 0–1. */
	done?: number;
	/** Optional cadence band for this block (#66) — display-only. */
	cadenceLow?: number;
	cadenceHigh?: number;
	/** Optional HR band, bpm (#67) — display-only, never scored (ADR-0008). */
	hrLow?: number;
	hrHigh?: number;
	/** Heart rate is the target and the watts follow it (#67): the heart leads the HUD. */
	hold?: boolean;
	/** The watts a rider counts as on target — execution's own band. */
	band: { low: number; high: number } | null;
	/** "rep 3 of 5": which pass of a repeated step this is. Absent outside one. */
	rep?: { index: number; count: number };
	/**
	 * How the block just finished went, for the first seconds of this one
	 * (#3090): its average watts and the share of it inside the band. Null
	 * when there is no trace to read, or the last block had no target.
	 */
	last: { watts: number; onTarget: number } | null;
	next: { label: string; watts: number; seconds: number } | null;
	/** 3, 2, 1 before a harder block, the second its tick says; 0 otherwise. */
	leadIn: number;
	/** How the trainer rides it: slot 1's trainer chip (#3485). */
	trainer: BlockTrainer;
	/** Where a ride on a road is (#3639): the readout the HUD is sent too. */
	road?: RoadReadout;
}

/** What a block asks of your legs or your heart, and where you are against it. */
export interface Band {
	/** "85–95 rpm" */
	text: string;
	unit: string;
	low?: number;
	high?: number;
	/** −1 under it, 1 over it, 0 in it or with nothing measured. */
	side: -1 | 0 | 1;
	inBand: boolean;
}

/**
 * A block's cadence or HR band as a rider reads it, coloured by their own live
 * value (#66, #67 — display-only, never scored). Shared by the TV strip and
 * the Training header: the header never drew the band at all, so a torque
 * block read as "Sweet spot · 240 W" on the surface the rider pedals in
 * front of (audit 2026-09-09).
 */
export function bandText(
	low: number | undefined,
	high: number | undefined,
	unit: string,
	value: number,
): Band | null {
	const text =
		low !== undefined && high !== undefined
			? `${low}–${high} ${unit}`
			: high !== undefined
				? `under ${high} ${unit}`
				: low !== undefined
					? `over ${low} ${unit}`
					: null;
	if (!text) return null;
	const side =
		value > 0 && low !== undefined && value < low
			? -1
			: value > 0 && high !== undefined && value > high
				? 1
				: 0;
	return { text, unit, low, high, side, inBand: value > 0 && side === 0 };
}

/** The block's cadence band against your rpm; null where it asks for none. */
export const cadenceBand = (
	block: Pick<Block, 'cadenceLow' | 'cadenceHigh'> | null | undefined,
	rpm: number,
) => (block ? bandText(block.cadenceLow, block.cadenceHigh, 'rpm', rpm) : null);

/** The block's heart-rate band against your bpm; null where it asks for none. */
export const heartBand = (
	block: Pick<Block, 'hrLow' | 'hrHigh'> | null | undefined,
	bpm: number,
) => (block ? bandText(block.hrLow, block.hrHigh, 'bpm', bpm) : null);

/** Whether this second is inside each band, for the live stats: absent where none is asked or measured. */
export function bandHits(
	segment: Pick<Block, 'cadenceLow' | 'cadenceHigh' | 'hrLow' | 'hrHigh'>,
	rpm: number,
	bpm: number,
): { inCadence?: boolean; inHeart?: boolean } {
	const legs = rpm > 0 ? cadenceBand(segment, rpm) : null;
	const heart = bpm > 0 ? heartBand(segment, bpm) : null;
	return {
		...(legs && { inCadence: legs.inBand }),
		...(heart && { inHeart: heart.inBand }),
	};
}

export function blockBands(
	block: Pick<Block, 'cadenceLow' | 'cadenceHigh' | 'hrLow' | 'hrHigh'> | null,
	cadence: number,
	hr: number,
) {
	if (!block) return [];
	return [cadenceBand(block, cadence), heartBand(block, hr)].filter(
		(b) => b !== null,
	);
}

const samePath = (a: number[], b: number[]) =>
	a.length === b.length && a.every((n, i) => n === b[i]);

/** The target a segment prescribed at workout-clock second `t`, with the rider's bias, unrounded. */
export function targetOf(
	seg: Segment,
	t: number,
	ftp: number,
	bias: number,
): number {
	if (seg.watts !== undefined) return seg.watts * bias;
	const from = seg.fromFraction ?? 0;
	const to = seg.toFraction ?? from;
	const at = Math.min(1, Math.max(0, (t - seg.startSeconds) / seg.seconds));
	return (from + (to - from) * at) * ftp * bias;
}

/**
 * The 3-2-1 before a harder block (docs/spec/workouts.md): the second to say
 * and to show, 0 when there is none. Only for a rise the legs have to get
 * ready for: a sprint has its own klaxon, a road block asks no watts, the
 * ramp's steps are not intervals, and a block that ends at a metre has no
 * seconds to count.
 */
export function leadIn(
	info: TargetInfo,
	segments: readonly Segment[],
	workout: Workout | null,
	ftp: number,
): number {
	const { segment } = info;
	const next = segments[info.segmentIndex + 1];
	const left = Math.round(info.secondsRemainingInSegment);
	if (left < 1 || left > LEAD_IN.seconds || !next || !(ftp > 0)) return 0;
	if (info.byMetre || workout?.unscored) return 0;
	if (segment.seconds < LEAD_IN.afterSeconds) return 0;
	if ([segment, next].some((s) => s.kind === 'sprint' || s.kind === 'road'))
		return 0;
	const from = targetOf(
		segment,
		segment.startSeconds + segment.seconds,
		ftp,
		1,
	);
	const to = targetOf(next, next.startSeconds, ftp, 1);
	// Rounded: 70 to 85 % is a rise of 15, whatever the floats say.
	return Math.round(((to - from) / ftp) * 100) >= LEAD_IN.risePercent
		? left
		: 0;
}

/** The block that just ended, read off the trace (#3090). */
function lastBlock(
	seg: Segment | undefined,
	trace: TracePoint[],
	ftp: number,
	bias: number,
): Block['last'] {
	if (!seg || seg.kind === 'sprint' || seg.kind === 'road') return null;
	const end = seg.startSeconds + seg.seconds;
	const points = trace.filter((p) => p.t >= seg.startSeconds && p.t < end);
	if (points.length === 0) return null;
	const inBand = points.filter((p) => {
		const target = targetOf(seg, p.t, ftp, bias);
		return Math.abs(p.w - target) <= toleranceBand(target);
	}).length;
	return {
		watts: Math.round(points.reduce((sum, p) => sum + p.w, 0) / points.length),
		onTarget: Math.round((inBand / points.length) * 100),
	};
}

/** A block's name, as NEXT and the road's paint say it (D16): "Warm-up", "Sprint", the zone's name. */
export function blockLabel(
	seg: Segment | undefined,
	workout: Workout | null,
	ftp: number,
): string {
	if (!seg) return '';
	if (seg.kind === 'sprint') return 'Sprint';
	if (seg.kind === 'road') return 'Road';
	const step = workout?.steps[seg.stepPath[0]];
	if (step?.type === 'warmup') return 'Warm-up';
	if (step?.type === 'cooldown') return 'Cool-down';
	const mid =
		((seg.fromFraction ?? 0) + (seg.toFraction ?? seg.fromFraction ?? 0)) / 2;
	return ZONE_NAMES[zoneOf(seg.watts ?? mid * ftp, ftp)];
}

/**
 * A block's watts, trimmed as the current block is (#2835), absolute watts
 * included — targetAt's rule, so the two numbers side by side agree. 0 for
 * a sprint, which has none.
 */
export function blockWatts(
	seg: Segment | undefined,
	ftp: number,
	bias: number,
): number {
	if (!seg || seg.kind === 'sprint') return 0;
	const mid =
		((seg.fromFraction ?? 0) + (seg.toFraction ?? seg.fromFraction ?? 0)) / 2;
	return Math.round((seg.watts ?? mid * ftp) * bias);
}

/** "rep 3 of 5": which pass of a repeated step segment `index` is; absent outside a repeat. */
export function repOf(
	segments: readonly Segment[],
	index: number,
): Block['rep'] {
	const path = segments[index]?.stepPath;
	if (!path) return undefined;
	const passes = segments.filter((s) => samePath(s.stepPath, path));
	return passes.length > 1
		? {
				index:
					segments.slice(0, index).filter((s) => samePath(s.stepPath, path))
						.length + 1,
				count: passes.length,
			}
		: undefined;
}

/** What a rider reads mid-interval: what this block is, how long is left, what's next. */
export function describeBlock(
	info: TargetInfo,
	segments: Segment[],
	workout: Workout | null,
	ftp: number,
	/** The rider's own trace, for the finished block's line; none, no line. */
	trace: TracePoint[] = [],
	/** How the trainer rides it, where that is not ERG to the watts (#3485). */
	trainer: BlockTrainer = { kind: 'erg' },
	/** Where on its road the ride is this second (#3639); off a road, none. */
	road?: RoadReadout,
): Block {
	const upcoming = segments[info.segmentIndex + 1];
	const watts = info.targetWatts ?? 0;
	const band = watts > 0 ? toleranceBand(watts) : 0;
	return {
		index: info.segmentIndex + 1,
		count: segments.length,
		label: blockLabel(info.segment, workout, ftp),
		watts,
		band:
			watts > 0
				? { low: Math.round(watts - band), high: Math.round(watts + band) }
				: null,
		rep: repOf(segments, info.segmentIndex),
		last:
			info.segmentIndex > 0 && info.secondsIntoSegment < LAST_BLOCK_SECONDS
				? lastBlock(segments[info.segmentIndex - 1], trace, ftp, info.bias)
				: null,
		secondsLeft: Math.round(info.secondsRemainingInSegment),
		done:
			info.secondsIntoSegment /
			(info.secondsIntoSegment + info.secondsRemainingInSegment || 1),
		trainer:
			info.segment.kind === 'road'
				? {
						kind: 'road',
						grade: road?.grade ?? 0,
						felt: feltGrade(road?.grade ?? 0),
					}
				: trainer,
		cadenceLow: info.segment.cadenceLow,
		cadenceHigh: info.segment.cadenceHigh,
		hrLow: info.segment.hrLow,
		hrHigh: info.segment.hrHigh,
		hold: info.segment.hrHold,
		next: upcoming
			? {
					label: blockLabel(upcoming, workout, ftp),
					watts: blockWatts(upcoming, ftp, info.bias),
					seconds: upcoming.seconds,
				}
			: null,
		leadIn: leadIn(info, segments, workout, ftp),
		...(road && { road }),
	};
}

/**
 * Whether the road's grade is what the rider rides (#4426): no block, or
 * a block the trainer rides in SIM — a free ride, a road block. In ERG the
 * watts are the work and the grade is scenery, so the grade readout, the
 * climb line and the climb cues stand down.
 */
export function ridesTheRoad(
	block: Pick<Block, 'trainer'> | null | undefined,
): boolean {
	return !block || block.trainer.kind === 'road';
}

/** Slot 1's trainer chip (#3485), in TARGETS' one-home words: how the trainer rides this block. */
export function trainerChip(block: Pick<Block, 'trainer' | 'watts'>): string {
	const t = block.trainer;
	if (t.kind === 'scenery') return 'ERG: the road is scenery';
	if (t.kind === 'erg') return `Watts · ${block.watts} W`;
	return `SIM · you feel ${t.felt.toFixed(1)} %`;
}

/** NEXT's one wording on every surface (D16): "Sprint · 15 s", "Tempo · 220 W · 5 min". */
export const nextText = (next: NonNullable<Block['next']>): string =>
	[next.label, next.watts > 0 ? `${next.watts} W` : '', nextFor(next.seconds)]
		.filter(Boolean)
		.join(' · ');

/** How long the next block runs, as NEXT says it (D16): "15 s", "5 min", "4:45 min". */
export const nextFor = (seconds: number): string =>
	seconds < 60
		? `${seconds} s`
		: `${seconds % 60 ? formatClock(seconds) : seconds / 60} min`;

/** NEXT on the ride's HUDs: how long first, so a narrow one cuts the name and never the length. */
export const nextFirst = (next: NonNullable<Block['next']>): string =>
	[nextFor(next.seconds), next.watts > 0 ? `${next.watts} W` : '', next.label]
		.filter(Boolean)
		.join(' · ');

/**
 * What a block on the ride's interval graph says it is (#4159): its target,
 * trimmed by the bias as slot 1's is, its length in NEXT's words, and the
 * cadence or heart rate it asks for. A ramp gives both ends; a sprint and a
 * road block have no watts to ask, and a heart-rate hold asks for the heart's.
 */
export function blockWords(
	seg: Segment,
	ftp: number,
	bias = 1,
): [target: string, length: string, cadence?: string] {
	const length = nextFor(seg.seconds);
	const heart = seg.hrHold && bandText(seg.hrLow, seg.hrHigh, 'bpm', 0);
	const rpm = bandText(seg.cadenceLow, seg.cadenceHigh, 'rpm', 0);
	if (heart) return rpm ? [heart.text, length, rpm.text] : [heart.text, length];
	if (seg.kind === 'sprint') return ['Sprint', length];
	if (seg.kind === 'road') return ['Road', length];
	const from = Math.round((seg.watts ?? (seg.fromFraction ?? 0) * ftp) * bias);
	const to = Math.round(
		(seg.watts ?? (seg.toFraction ?? seg.fromFraction ?? 0) * ftp) * bias,
	);
	const target = from === to ? `${from} W` : `${from}–${to} W`;
	return rpm ? [target, length, rpm.text] : [target, length];
}

/** A riding surface's block, as the HUD is sent it. */
export function hudBlock(
	block: Block | null | undefined,
): HudSnapshot['block'] {
	if (!block) return undefined;
	const { label, secondsLeft, done = 0, next } = block;
	return {
		label,
		left: secondsLeft,
		done,
		next: next ? nextFirst(next) : undefined,
		cadenceLow: block.cadenceLow,
		cadenceHigh: block.cadenceHigh,
		hrLow: block.hrLow,
		hrHigh: block.hrHigh,
		hold: block.hold,
	};
}
