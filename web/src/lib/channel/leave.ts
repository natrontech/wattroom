import { goto } from '$app/navigation';
import { page } from '$app/state';
import { onPlacePath } from './address';
import { channelConnection } from './connection.svelte';

/**
 * Leaving the place you are standing in — the you panel's way out (#2447). A
 * disconnect, not a leaving: the membership stays and so does the row.
 *
 * The page has to leave too when it is the place's own, or you stare at a
 * place you are no longer in with no way back in (rider report). It lands on
 * the crew the channel belongs to: you left a channel, not the crew, and Home
 * is "You", somewhere else entirely (#2560). A surface that is not the
 * place's — the messages list, Home — stays exactly where it is. Asked before
 * the leave: after it there is no place to ask about.
 */
export function leaveChannel(): void {
	const place = channelConnection.current?.address;
	const standing = channelConnection.onPlacePath(page.url.pathname);
	channelConnection.leave();
	if (place && standing) void goto(`/crew/${place.crew}`, { replace: true });
}

/**
 * The now bar's Leave: the voice channel you are in. A session you ride
 * beside it stays, and so does its page; the session has its own Leave on
 * the ride's row. With no call, the session is what there is to leave.
 */
export function leaveCall(): void {
	const call = channelConnection.call;
	if (!call) return leaveChannel();
	const { address } = call;
	const standing = onPlacePath(page.url.pathname, address);
	channelConnection.leaveCall();
	if (standing) void goto(`/crew/${address.crew}`, { replace: true });
}

/**
 * The session beside the call, left from Leave's menu. Its page gives way
 * to the call's, where the ride goes on as your own (docs/SESSIONS.md).
 */
export function leaveSession(): void {
	const session = channelConnection.session;
	if (!session) return;
	const standing = onPlacePath(page.url.pathname, session.address);
	const to =
		channelConnection.call?.address.home ?? `/crew/${session.address.crew}`;
	channelConnection.leaveSession();
	if (standing) void goto(to, { replace: true });
}
