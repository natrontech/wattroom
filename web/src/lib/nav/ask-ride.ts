import { goto } from '$app/navigation';
import { page } from '$app/state';
import { onPlacePath } from '#lib/channel/address.ts';
import { channelConnection } from '#lib/channel/connection.svelte.ts';
import { device } from '#lib/device.svelte.ts';
import { nowPanel } from './now-panel.svelte.ts';

/**
 * The one way into a ride from a voice channel (#4616). In a call, a door
 * opens the ride sheet, pre-filled, over the page it was pressed on: only
 * an answer navigates. Out of one there is nothing to ask: false, and the
 * door does what it always did. A phone rides nothing.
 */
export function askRide(ask: { who?: 'join'; pick?: string } = {}): boolean {
	if (!channelConnection.call || device.spectator) return false;
	nowPanel.ride = { who: ask.who ?? null, pick: ask.pick ?? null };
	return true;
}

/** A link's click that the ride sheet takes over while you are in a call. */
export function rideClick(
	event: MouseEvent,
	ask: { who?: 'join'; pick?: string } = {},
): void {
	if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)
		return;
	if (askRide(ask)) event.preventDefault();
}

/**
 * The session picker, for an answer on the ride sheet: the call's shell
 * draws it, so from any other page the call's own page opens under it.
 */
export function askPicker(intent: 'start' | 'ride', pick: string | null): void {
	const conn = channelConnection.call;
	if (!conn) return;
	nowPanel.picker = { intent, pick };
	if (!onPlacePath(page.url.pathname, conn.address))
		void goto(conn.address.home);
}
