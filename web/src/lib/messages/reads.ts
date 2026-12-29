/**
 * Which answer of a thread's overlapping reads may land. An older answer never
 * lands over a newer one, and a read asked before one of my own writes stood
 * is stale however late it comes: it would take my line out again, or put
 * back one I deleted. Every other answer lands, so a thread that is pinged
 * faster than it is answered still moves.
 */
export function readOrder() {
	let asked = 0;
	let landed = 0;
	return {
		begin: () => ++asked,
		lands(read: number) {
			if (read <= landed) return false;
			landed = read;
			return true;
		},
		/** My write stands: true when reads out now must be asked again. */
		wrote() {
			const out = landed < asked;
			landed = asked;
			return out;
		},
	};
}

/** A refusal that asking again will not change. */
export const isFinal = (code: string) =>
	/^(not_found|forbidden|unauthorized)$/.test(code);
