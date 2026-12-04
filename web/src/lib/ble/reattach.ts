/**
 * The waits before each reattach after a dropout (#37, #1716), the last one
 * repeating: the first at once, then 1, 2 and 5 s. It was 1 s doubling to
 * 30 s, so a trainer back in range after twenty seconds waited up to half a
 * minute more, and its riders pedalled a block blind. Trying again costs one
 * GATT connect that fails fast, against a rider three metres from the screen
 * mid-interval (WATTROOM.md: trainer reconnect mid-interval is core).
 */
export const REATTACH_MS = [0, 1000, 2000, 5000] as const;

/** The wait before reattach attempt `n`, counted from 0 since the link was last up. */
export const reattachDelay = (n: number): number =>
	REATTACH_MS[Math.min(n, REATTACH_MS.length - 1)];

/**
 * Reattach after a dropout, on REATTACH_MS, until `settled` says the link is
 * back or the rider let go. The grant persists in-page, so no chooser opens:
 * a rider on a bike cannot answer one.
 *
 * One loop at a time: a link that opens and dies again mid-attach reports a
 * second dropout while the first one's attach is still failing, and each
 * started a loop of its own, so the tries doubled and each new attach cut
 * the link the other had just opened. A dropout during a loop is the same
 * dropout, and the loop runs until `settled`.
 */
export function createReattach(
	attach: () => Promise<void>,
	settled: () => boolean,
) {
	let attempts = 0;
	let running = false;
	function next(): void {
		// Checked before the wait too: after an attach that got the link
		// back, no try is counted against the next dropout.
		if (settled()) {
			running = false;
			return;
		}
		setTimeout(() => {
			if (settled()) running = false;
			else void attach().then(next, next);
		}, reattachDelay(attempts++));
	}
	return {
		schedule(): void {
			if (running) return;
			running = true;
			next();
		},
		/** The link is up: the next dropout starts again at once. */
		reset() {
			attempts = 0;
		},
	};
}
