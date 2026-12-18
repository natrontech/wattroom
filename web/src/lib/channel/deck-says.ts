import type { ChannelEvent } from '#lib/protocol.ts';

/**
 * What the others read when one rider stops, starts or skips the music for
 * everyone (#4712): without it the music cut out and nothing said it was a
 * person. Nothing for the rider who did it, whose own press is the answer,
 * and nothing for a seek, which is many events a scrub.
 */
export function deckSays(event: ChannelEvent, me: string): string | null {
	if (event.kind !== 'jukebox' || !event.actor || event.actor === me)
		return null;
	const track = event.track ? `“${event.track}”` : 'the music';
	switch (event.verb) {
		case 'paused':
			return `${event.actor} paused the music.`;
		case 'resumed':
			return `${event.actor} started the music again.`;
		case 'skipped':
			return `${event.actor} skipped ${track}.`;
		case 'skippedPlaylist':
			return `${event.actor} skipped the rest of ${track}.`;
		default:
			return null;
	}
}
