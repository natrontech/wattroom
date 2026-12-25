import { listening } from '#lib/channel/listening.svelte.ts';
import { radioSongAt, type RadioPick } from '#lib/lounge/state.ts';
import { serverNow } from '#lib/server-clock.ts';

/**
 * "Skip this one for me" on house radio ends with the record (#4736). The
 * radio is one entry on the deck however many records it plays, so the deck
 * never says it moved on; only the clock knows. `radio` is null while
 * something else is on.
 */
export function endSkipWithRecord(
	radio: () => { station: string; pick: RadioPick; shiftMs: number } | null,
): void {
	// Kept across re-runs: "Next record" moves the shift, and that is the change.
	let leftOn: string | null = null;
	$effect(() => {
		const on = radio();
		if (listening.mode !== 'skip' || !on) {
			leftOn = null;
			return;
		}
		const check = () => {
			const song = radioSongAt(
				on.station,
				on.pick,
				(serverNow() + on.shiftMs) / 1000,
			);
			leftOn ??= song;
			if (song !== leftOn) listening.rejoin();
		};
		check();
		const every = setInterval(check, 1000);
		return () => clearInterval(every);
	});
}
