import { feltGrade } from '#lib/ride/ride-grade.ts';
import { ZONE_NAMES, zoneOf } from '#lib/components/zones.ts';
import type { RoadReadout } from '#lib/road/readout.ts';
import type { TracePoint } from '#lib/components/trace.ts';
import { toleranceBand } from '#lib/workout/guards.ts';
import type { Segment, TargetInfo, Workout } from '#lib/workout/types.ts';

/** How long a finished block's line stays up in the next one (#3090). */
export const LAST_BLOCK_SECONDS = 6;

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
	/** Optional cadence band for this block (#66) — display-only. */
	cadenceLow?: number;
	cadenceHigh?: number;
	/** Optional HR band, bpm (#67) — display-only, never scored (ADR-0008). */
	hrLow?: number;
	hrHigh?: number;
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
	/** How the trainer rides it: slot 1's trainer chip (#3485). */
	trainer: BlockTrainer;
	/** Where a ride on a road is (#3639): the readout the HUD is sent too. */
	road?: RoadReadout;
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
): { text: string; unit: string; inBand: boolean } | null {
	const text =
		low !== undefined && high !== undefined
			? `${low}–${high} ${unit}`
			: high !== undefined
				? `under ${high} ${unit}`
				: low !== undefined
					? `over ${low} ${unit}`
					: null;
	if (!text) return null;
	const inBand =
		value > 0 &&
		(low === undefined || value >= low) &&
		(high === undefined || value <= high);
	return { text, unit, inBand };
}

export function blockBands(block: Block | null, cadence: number, hr: number) {
	if (!block) return [];
	return [
		bandText(block.cadenceLow, block.cadenceHigh, 'rpm', cadence),
		bandText(block.hrLow, block.hrHigh, 'bpm', hr),
	].filter((b) => b !== null);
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
		next: upcoming
			? {
					label: blockLabel(upcoming, workout, ftp),
					watts: blockWatts(upcoming, ftp, info.bias),
					seconds: upcoming.seconds,
				}
			: null,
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

/** How long the next block runs, as NEXT says it (D16): "15 s", "5 min". */
export const nextFor = (seconds: number): string =>
	seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`;

/**
 * What a block on the ride's interval graph says it is (#4159): its target,
 * trimmed by the bias as slot 1's is, and its length in NEXT's words. A ramp
 * gives both ends; a sprint and a road block have no watts to ask.
 */
export function blockWords(
	seg: Segment,
	ftp: number,
	bias = 1,
): [target: string, length: string] {
	const length = nextFor(seg.seconds);
	if (seg.kind === 'sprint') return ['Sprint', length];
	if (seg.kind === 'road') return ['Road', length];
	const from = Math.round((seg.watts ?? (seg.fromFraction ?? 0) * ftp) * bias);
	const to = Math.round(
		(seg.watts ?? (seg.toFraction ?? seg.fromFraction ?? 0) * ftp) * bias,
	);
	return [from === to ? `${from} W` : `${from}–${to} W`, length];
}
