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
