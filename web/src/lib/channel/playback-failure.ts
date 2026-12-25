/**
 * Whose failure is it (#1896)? Every client reports the end of a play and
 * the hub takes the first, so a rider reporting "ended" on a failure that
 * was theirs alone — a dropped range request, a codec their browser lacks,
 * a player hiccup — skipped the track for the whole channel, with a toast
 * only they saw. Only a failure nobody can get past ends the deck's play;
 * the rest sits this rider out until the deck moves on.
 */

/** YouTube player error codes that mean no rider can play the video. */
export function youtubeFailureIsGlobal(code: number): boolean {
	// 2: malformed id. 100: removed or private. 101/150: embedding refused.
	// 5 (an HTML5 player error) and anything unlisted is this browser's.
	return code === 2 || code === 100 || code === 101 || code === 150;
}

/** An uploaded track's answer to a HEAD: gone for everyone, or not. */
export function trackFailureIsGlobal(status: number): boolean {
	return status === 404 || status === 410;
}

/**
 * What a failed track asks for once its HEAD is answered, which can be after
 * the deck moved on: `act` is false then. `loaded` is whether the element that
 * failed is still the one playing: a rider who stepped out meanwhile, or came
 * back to a fresh one, is not sat out by the old one's failure.
 */
export function trackFailure(
	status: number,
	stillOn: boolean,
	loaded: boolean,
): { gone: boolean; act: boolean } {
	const gone = trackFailureIsGlobal(status);
	return { gone, act: stillOn && (gone || loaded) };
}
