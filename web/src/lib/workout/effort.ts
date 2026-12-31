import { normalizedPower } from '#lib/ride/stats.ts';
import { flatten, segmentsDuration, targetAt } from './engine';
import type { Segment, Workout } from './types';

/**
 * How hard a workout is, 1 to 5, read off its steps alone, so a custom workout
 * and an imported one are rated as the library is (docs/spec/workouts.md).
 *
 * Load ranks three easy hours over twice as hard as five 3-minute efforts at
 * 115 %, because it squares the intensity. This sums the hours at each
 * intensity to the 5th power instead: time still counts, and time over FTP
 * counts for what it costs.
 */
export const EFFORT = {
	power: 5,
	/** Nothing counts for more than this share of FTP: a 15 s sprint is no hour's work. */
	cap: 1.4,
	/** Where levels 2 to 5 start. */
	edges: [8, 25, 43, 75],
} as const;

export const EFFORT_WORDS = [
	'Easy',
	'Light',
	'Moderate',
	'Hard',
	'Very hard',
] as const;

export type EffortLevel = 1 | 2 | 3 | 4 | 5;

/** A segment's share of FTP at `at` (0–1) of its length; a sprint rides at the cap. */
function share(seg: Segment, at: number, ftp: number): number {
	if (seg.kind === 'sprint') return EFFORT.cap;
	if (seg.watts !== undefined) return ftp > 0 ? seg.watts / ftp : 0;
	const from = seg.fromFraction ?? 0;
	return from + ((seg.toFraction ?? from) - from) * at;
}

export function effortScore(segments: Segment[], ftp: number): number {
	const SLICES = 10; // a ramp in ten steps, each at its middle
	let sum = 0;
	for (const seg of segments)
		for (let i = 0; i < SLICES; i++)
			sum +=
				(seg.seconds / SLICES) *
				Math.min(share(seg, (i + 0.5) / SLICES, ftp), EFFORT.cap) **
					EFFORT.power;
	return (sum / 3600) * 100;
}

/** The workout's level, or null where a road sets the watts: nothing in it says how hard. */
export function effortOf(workout: Workout, ftp: number): EffortLevel | null {
	const segments = flatten(workout);
	if (segments.length === 0 || segments.some((s) => s.kind === 'road'))
		return null;
	const score = effortScore(segments, ftp);
	return (1 + EFFORT.edges.filter((e) => score >= e).length) as EffortLevel;
}

/** The Load it brings ridden as written (docs/spec/stats.md), beside the level. */
export function plannedLoad(workout: Workout, ftp: number): number {
	const segments = flatten(workout);
	const seconds = segmentsDuration(segments);
	const samples = Array.from({ length: seconds }, (_, t) => {
		const { targetWatts, segment } = targetAt(segments, ftp, t);
		return {
			watts: targetWatts ?? (segment.kind === 'sprint' ? EFFORT.cap * ftp : 0),
		};
	});
	const intensity = ftp > 0 ? normalizedPower(samples) / ftp : 0;
	return Math.round(intensity * intensity * (seconds / 3600) * 100);
}
