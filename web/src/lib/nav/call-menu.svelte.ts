/**
 * The call's own choices, shared by the bar, the sidebar's foot and the
 * phone's More: Away and its named states, and the ways out. One Leave
 * leaves the call; hanging up and leaving the session beside the call are
 * its second choices, never buttons of their own.
 */
import PhoneOff from '@lucide/svelte/icons/phone-off';
import Radio from '@lucide/svelte/icons/radio';
import { AWAY_CHOICES, AWAY_STATES } from '#lib/away.ts';
import { channelConnection } from '#lib/channel/connection.svelte.ts';
import { leaveSession } from '#lib/channel/leave.ts';
import type { MenuItem } from '#lib/context-menu.svelte.ts';
import { play } from '#lib/sound/cues.ts';

/** Voice is up, or on its way: there is a voice to hang up. */
export const voiced = (status: string | undefined): boolean =>
	status === 'live' || status === 'connecting' || status === 'reconnecting';

/** The leave cue's length: Away mutes the cues the moment it lands. */
const AWAY_CUE_MS = 260;
/** Stepping out, its cue still sounding. */
let stepping = $state<ReturnType<typeof setTimeout> | null>(null);

/** Away as the rider sees it: at once, before the cue has finished. */
export function awayShown(): boolean {
	return stepping !== null || (channelConnection.call?.av.away ?? false);
}

/**
 * Steps out (with a named state) or comes back: it mutes this device and
 * tells the channel. Stepping out sounds the others' away cue first, and the
 * mute follows once it has played (a mute acts at once and would cut it).
 * Coming back needs none of this: the channel's own cue for it is the first
 * thing this device hears.
 */
export function setAway(next: boolean, reason = ''): void {
	const pending = stepping !== null;
	if (stepping) clearTimeout(stepping);
	stepping = null;
	const call = channelConnection.call;
	// A second press before the mute landed: you never left.
	if (!call || (pending && !next)) return;
	if (!next || call.av.away) return call.setAway(next, reason);
	if (!pending) play('leave', { semitones: -7, say: 'You stepped away' });
	stepping = setTimeout(() => {
		stepping = null;
		channelConnection.call?.setAway(true, reason);
	}, AWAY_CUE_MS);
}

/** The named states behind Away's arrow (#706). */
export function awayItems(): MenuItem[] {
	return AWAY_CHOICES.map((key) => ({
		label: AWAY_STATES[key].label,
		icon: AWAY_STATES[key].icon,
		onSelect: () => setAway(true, key),
	}));
}

/** Leave's second choices: hang up and stay, or leave the session beside the call. */
export function leaveItems(): MenuItem[] {
	const call = channelConnection.call;
	const session = channelConnection.session;
	const items: MenuItem[] = [];
	if (call && voiced(call.av.status))
		items.push({
			label: 'Leave voice, stay in the channel',
			icon: PhoneOff,
			onSelect: () => void call.av.leave(),
		});
	if (call && session)
		items.push({
			label: `Leave ${session.address.name}`,
			icon: Radio,
			onSelect: leaveSession,
		});
	return items;
}
