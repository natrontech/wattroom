/**
 * How long ago, said two ways (docs/spec/crew.md): the sidebar's "12m"
 * beside a name in a voice channel, and the roster's "12 min ago" under one
 * who has gone. Coarse on purpose: last active is stamped in five-minute
 * steps, so nothing finer than "just now" is true about it.
 */

const MINUTE = 60_000;

/** "now", "12m", "3h", "2d": the sidebar's, beside a name. */
export function agoShort(ms: number, now = Date.now()): string {
	const min = Math.floor(Math.max(0, now - ms) / MINUTE);
	if (min < 1) return 'now';
	if (min < 60) return `${min}m`;
	const hours = Math.floor(min / 60);
	if (hours < 24) return `${hours}h`;
	return `${Math.floor(hours / 24)}d`;
}

/**
 * "just now", "12 min ago", "3 h ago", "a day ago", "4 days ago", "over a
 * month ago". Under five minutes is "just now" for a last active, which is
 * not finer than that; `exact` (a join time) counts the minutes from one.
 */
export function agoLong(ms: number, now = Date.now(), exact = false): string {
	const min = Math.floor(Math.max(0, now - ms) / MINUTE);
	if (min < (exact ? 1 : 5)) return 'just now';
	if (min < 60) return `${min} min ago`;
	const hours = Math.floor(min / 60);
	if (hours < 24) return `${hours} h ago`;
	const days = Math.floor(hours / 24);
	if (days === 1) return 'a day ago';
	if (days < 31) return `${days} days ago`;
	return 'over a month ago';
}
