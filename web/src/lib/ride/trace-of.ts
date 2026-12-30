/**
 * A saved ride as its page draws it: the workout's blocks, the trace over them
 * and the axis under both, all on one clock.
 */
import {
	heartAnchor,
	heartFraction,
	type TracePoint,
	tracePoint,
} from '#lib/components/trace.ts';
import { CEILING } from '#lib/components/zones.ts';
import type { Segment } from '#lib/workout/types.ts';
import type { RideDetail, RideTraceSample } from './detail';

export interface RideTrace {
	segments: Segment[];
	trace: TracePoint[];
	total: number;
	/** The graph's top, in FTP: past 1.5 only where the workout asks for more. */
	ceiling: number;
}

/**
 * With blocks, a second stands at the workout second it was ridden at: a pause
 * takes no room, a skip leaves its gap, and a rider who joined a session late
 * starts where they joined. A ride that stamped no clock, or kept no blocks to
 * line up with, runs second by second. The server reads the clock the same way
 * for the score and the picture (stats.BlockTargets).
 */
export function traceOf(
	ride: Pick<RideDetail, 'samples' | 'blocks' | 'ftp'>,
): RideTrace {
	const blocks = ride.blocks ?? [];
	const keyed =
		blocks.length > 0 && ride.samples.some((s) => (s.clock ?? 0) > 0);
	const trace: TracePoint[] = [];
	ride.samples.forEach((sample, second) => {
		const t = keyed ? (sample.clock ?? 0) : second;
		// A paused clock holds its second: one point, or the line would break
		// at every second of a road workout ridden under its pace.
		if (trace.at(-1)?.t === t) trace.pop();
		trace.push(tracePoint(t, sample.watts, sample.hr));
	});

	let total = trace.length > 0 ? 1 : 0;
	for (const point of trace) total = Math.max(total, point.t + 1);
	let ceiling = CEILING;
	const segments: Segment[] = [];
	for (const [i, { s, n, f, t }] of blocks.entries()) {
		total = Math.max(total, s + n);
		// Free riding, a sprint, a heart-rate hold: no watts asked, nothing to fill.
		if (f <= 0 && t <= 0) continue;
		const from = f / ride.ftp;
		const to = t / ride.ftp;
		ceiling = Math.max(ceiling, from, to);
		segments.push({
			kind: f === t ? 'steady' : 'ramp',
			startSeconds: s,
			seconds: n,
			// Never rounded here: 75 % of 250 W is 187.5, and 188 would colour
			// the block a zone above the one it was ridden in.
			...(f === t ? { watts: f } : { fromFraction: from, toFraction: to }),
			stepPath: [i],
		});
	}
	return { segments, trace, total, ceiling };
}

/**
 * How high the ride's own graph goes: over what the blocks, the power and the
 * heart rate reach and a little past FTP, so an easy hour does not hang under
 * empty air. Never above the ride's `ceiling`, which cuts a sprint's spike.
 */
export function graphTop(
	{ segments, trace, ceiling }: RideTrace,
	ftp: number,
	lthr?: number,
): number {
	const anchor = heartAnchor(lthr);
	let top = 1.1;
	for (const seg of segments)
		top = Math.max(
			top,
			(seg.watts ?? 0) / ftp,
			seg.fromFraction ?? 0,
			seg.toFraction ?? 0,
		);
	for (const { w, h } of trace)
		top = Math.max(top, w / ftp, h ? heartFraction(h, anchor) : 0);
	return Math.min(ceiling, top * 1.05);
}

const TICK_MINUTES = [1, 5, 10, 15, 30, 60, 120, 240];
/** What a phone's width holds without two labels touching. */
const MAX_TICKS = 7;

/** The minutes marked under the trace, the start left out. */
export function minuteTicks(totalSeconds: number): number[] {
	const minutes = totalSeconds / 60;
	const step =
		TICK_MINUTES.find((every) => minutes / every <= MAX_TICKS) ??
		TICK_MINUTES[TICK_MINUTES.length - 1];
	const ticks: number[] = [];
	for (let at = step; at <= minutes; at += step) ticks.push(at);
	return ticks;
}

/**
 * Average and highest heart rate, and average cadence. A second without a
 * reading, or with the legs still, is left out; undefined where the ride has
 * none at all.
 */
export function bodyNumbers(samples: readonly RideTraceSample[]): {
	avgHr?: number;
	maxHr?: number;
	avgCadence?: number;
} {
	const read = (pick: (s: RideTraceSample) => number | undefined) =>
		samples.map((s) => pick(s) ?? 0).filter((value) => value > 0);
	const mean = (values: number[]) =>
		values.length > 0
			? Math.round(values.reduce((a, b) => a + b, 0) / values.length)
			: undefined;
	const hr = read((s) => s.hr);
	return {
		avgHr: mean(hr),
		maxHr: hr.length > 0 ? hr.reduce((a, b) => Math.max(a, b)) : undefined,
		avgCadence: mean(read((s) => s.cadence)),
	};
}
