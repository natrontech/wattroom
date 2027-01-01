/**
 * `n` of a list, evenly from its first to its last: a shelf's short row shows
 * the range it holds, not only its shortest.
 */
export function spread<T>(list: readonly T[], n: number): T[] {
	if (list.length <= n || n < 2) return list.slice(0, n);
	return Array.from(
		{ length: n },
		(_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))],
	);
}
