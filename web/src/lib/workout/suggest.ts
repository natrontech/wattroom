/**
 * Which workouts to suggest for the day the server read off the rider's load
 * (docs/spec/stats.md "Suggested for today"), and the easier one to offer in
 * a planned ride's place. A hint each time, never a gate.
 */
import {
	suggestedFocuses,
	type Suggestion,
	type TrendRide,
} from '#lib/progression.ts';
import { effortOf, type EffortLevel } from './effort';
import { durationSeconds } from './engine';
import type { Workout } from './types';

const HOUR = 3600;
/** How many rides say what length is usual. */
const LAST = 10;
/** How many of a focus take turns, a day each. */
const TURNS = 4;
/** The hardest effort a focus may have here: no Openers on a day to recover. */
const AT_MOST: Record<string, EffortLevel> = { Recovery: 1, Cadence: 2 };

/** The middle length of the rider's last rides; an hour before there are any. */
export function usualSeconds(rides: readonly TrendRide[]): number {
	const last = rides
		.slice(-LAST)
		.map((r) => r.seconds)
		.sort((a, b) => a - b);
	return last.length ? last[Math.floor(last.length / 2)] : HOUR;
}

/**
 * `n` of a list for today: each focus in turn, those nearest the length the
 * rider usually rides, and another few of them tomorrow. Easy days take the
 * light cadence work too: it is endurance riding with something to do.
 */
export function suggestWorkouts<T extends { focus?: string; workout: Workout }>(
	list: readonly T[],
	suggestion: Suggestion | null | undefined,
	rides: readonly TrendRide[],
	ftp: number,
	n: number,
	today = new Date(),
): T[] {
	const usual = usualSeconds(rides);
	const day = Math.floor(
		Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) /
			86_400_000,
	);
	const away = (e: T) => Math.abs(durationSeconds(e.workout) - usual);
	const pools = suggestedFocuses(suggestion).map((focus) => {
		const near = list
			.filter(
				(e) =>
					e.focus === focus &&
					(effortOf(e.workout, ftp) ?? 5) <= (AT_MOST[focus] ?? 5),
			)
			.sort((a, b) => away(a) - away(b))
			.slice(0, TURNS);
		// Those of about that length take turns; the rest come after them.
		const turns = near.filter((e) => away(e) <= usual / 2).length || 1;
		return near.map((e, i) => (i < turns ? near[(i + day) % turns] : e));
	});
	const out: T[] = [];
	for (let i = 0; i < TURNS && out.length < n; i++)
		for (const pool of pools) if (pool[i] && out.length < n) out.push(pool[i]);
	return out;
}

/**
 * Whether today's form asks for less than a planned ride of this effort: a
 * recovery day for anything but a light one, an easy day for a hard one.
 */
export const tooMuch = (
	effort: EffortLevel | null | undefined,
	suggestion: Suggestion | null | undefined,
): boolean =>
	suggestion?.intent === 'recover'
		? (effort ?? 1) >= 3
		: suggestion?.intent === 'endurance' && (effort ?? 1) >= 4;
