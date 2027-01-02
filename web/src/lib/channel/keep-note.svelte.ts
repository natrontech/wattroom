import { account, voiceUp } from '#lib/account.svelte.ts';
import type { PlaceAddress } from '#lib/channel/address.ts';
import type { createChannelAv } from '#lib/channel/av.svelte.ts';
import { listening } from '#lib/channel/listening.svelte.ts';
import {
	REJOIN_HEARTBEAT_MS,
	clearNote,
	leftBehind,
	readNotes,
	sessionNote,
	shouldRejoinVoice,
	tabId,
	writeNote,
} from '#lib/channel/rejoin.ts';

/**
 * Puts back what a reload took from this place — away, its voice, the music
 * the rider sat out — and keeps the note the next reload reads (rejoin.ts,
 * #480). The camera is never in it: a shut capture device stays shut.
 *
 * Call inside the connection's effect root: leaving the place ends the root
 * and tears the note up, a page that dies leaves it standing.
 */
export function keepNote({
	address,
	av,
	setAway,
	awayReason,
}: {
	address: PlaceAddress;
	av: ReturnType<typeof createChannelAv>;
	setAway: (next: boolean, reason: string) => void;
	awayReason: () => string;
}): void {
	const { key, crew, name } = address;
	// A crew session beside the call has a note of its own, and no call in it.
	const tab = address.avToken ? tabId() : sessionNote();
	let voice = $state(false);
	let mic = $state(false);

	const left = leftBehind(tab);
	if (address.avToken && left?.key === key) {
		if (left.music) listening.stepOut(left.music.mode, left.music.on);
		// Before the voice, which then opens no mic.
		if (left.away) setAway(true, left.away.reason);
		const back = shouldRejoinVoice({
			notes: readNotes(),
			tab,
			key,
			avEnabled: voiceUp(account.me),
			now: Date.now(),
		});
		if (back) {
			mic = back.mic;
			void av.join({ mic: back.mic });
		}
	}

	// In voice until the rider hangs up or is refused. A drop reads off too,
	// while voice-recover.ts gets them back in: a reload then is still one.
	let drops = av.dropped;
	$effect(() => {
		void av.left;
		if (av.status !== 'off') voice = true;
		else if (av.dropped === drops) voice = false;
		drops = av.dropped;
	});
	// The mic as the rider means it: one still opening, or that died on them,
	// is open. Only while live, so a drop or a join on its way keeps it.
	$effect(() => {
		if (av.status === 'live') mic = av.micOn || av.micStarting || !!av.micFault;
	});

	const stamp = (gone = false) =>
		writeNote(tab, {
			key,
			crew,
			name,
			at: Date.now(),
			voice,
			mic: mic && !av.away,
			...(av.away && { away: { reason: awayReason(), mic: av.micBeforeAway } }),
			...(listening.mode &&
				address.avToken && {
					music: { mode: listening.mode, on: listening.leftOn },
				}),
			...(gone && { left: true }),
		});
	$effect(() => stamp());
	$effect(() => {
		const beat = setInterval(() => stamp(), REJOIN_HEARTBEAT_MS);
		const goodbye = () => stamp(true);
		window.addEventListener('pagehide', goodbye);
		return () => {
			clearInterval(beat);
			window.removeEventListener('pagehide', goodbye);
			clearNote(tab);
		};
	});
}
