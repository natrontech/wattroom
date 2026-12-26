/**
 * Text as a rider types it: "VO₂ 5×3" is found by "vo2" and "5x3", which are
 * on every keyboard, and "sweetspot" finds Sweet Spot.
 */
const typed = (text: string) =>
	text
		.normalize('NFKD')
		.replace(/\p{M}|\s/gu, '')
		.replaceAll('×', 'x')
		.toLowerCase();

/** Whether a workout's name, or anything else said of it, holds the query. */
export function workoutFound(
	query: string,
	...said: (string | undefined)[]
): boolean {
	const q = typed(query);
	return !q || said.some((text) => typed(text ?? '').includes(q));
}

/**
 * The time a rider has, in minutes, in the words Routes uses for its own. The
 * library has too little under half an hour for a shorter one.
 */
export const TIME_LIMITS = [
	{ minutes: 45, label: '45 min' },
	{ minutes: 60, label: '1 h' },
	{ minutes: 90, label: '90 min' },
] as const;

/** One of TIME_LIMITS' minutes, or null for any time. */
export type TimeLimit = (typeof TIME_LIMITS)[number]['minutes'] | null;

/**
 * Whether a workout fits the time. To the nearest minute: twenty seconds over
 * the hour is still an hour's ride. A route ride's clock is the longest it may
 * take (`lengthLabel`), so it fits no limit rather than promising one.
 */
export function fitsIn(seconds: number, limit: TimeLimit): boolean {
	return limit === null || Math.round(seconds / 60) <= limit;
}

/** "fits in 45 min", for the line under a list a time emptied. */
export const fitsWords = (limit: TimeLimit) =>
	`fits in ${TIME_LIMITS.find((t) => t.minutes === limit)?.label}`;
