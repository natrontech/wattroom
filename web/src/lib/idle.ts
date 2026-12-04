/**
 * Runs `run` once the window is idle, so it never competes with the page the
 * rider opened; a timer where the browser has no idle callback. Returns the
 * cancel, for an effect's cleanup.
 */
export function whenIdle(run: () => void, timeout = 5_000): () => void {
	if ('requestIdleCallback' in window) {
		const id = requestIdleCallback(run, { timeout });
		return () => cancelIdleCallback(id);
	}
	const id = setTimeout(run, 2_000);
	return () => clearTimeout(id);
}
