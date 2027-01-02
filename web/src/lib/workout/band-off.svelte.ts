/** Out of a band, or into a new block, this long before anything says so (docs/spec/workouts.md). */
export const BAND_GRACE_MS = 10_000;

/**
 * Which side of its band a rider has been on for long enough to be told:
 * −1 under, 1 over, 0 in it. Back in it counts at once; `block` is whose band
 * it is, and a new one starts the wait again.
 */
export function createBandOff(
	side: () => -1 | 0 | 1 | undefined,
	block: () => unknown = () => 0,
) {
	let off = $state<-1 | 0 | 1>(0);
	const now = $derived(side() ?? 0);
	const key = $derived(block());
	$effect(() => {
		const at = now;
		void key;
		off = 0;
		if (at === 0) return;
		const id = setTimeout(() => (off = at), BAND_GRACE_MS);
		return () => clearTimeout(id);
	});
	return {
		get side() {
			return off;
		},
	};
}
