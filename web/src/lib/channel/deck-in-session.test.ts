import { render } from 'svelte/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

// A crew session beside the call: `current` is the session, which has no deck.
const at = vi.hoisted(() => ({
	call: null as unknown,
	current: null as unknown,
}));
vi.mock('#lib/channel/connection.svelte.ts', () => ({ channelConnection: at }));

import AudioDeck from '#lib/channel/AudioDeck.svelte';
import JukeboxDock from '#lib/channel/JukeboxDock.svelte';
import { listening } from '#lib/channel/listening.svelte.ts';

const place = (current?: object) => ({
	live: {
		tick: {
			jukebox: { current, playing: true, positionSec: 0, anchorMs: 1 },
		},
	},
});

describe("the call's music while its rider is on a crew session (#4734)", () => {
	afterEach(() => listening.rejoin());

	it('plays a library song from the call', () => {
		at.call = place({ id: '1', videoId: '', trackId: 't1', title: 'Song' });
		at.current = place();
		expect(render(AudioDeck).body).toContain('/t1/audio');
	});

	it('keeps the video player on the call', () => {
		at.call = place({ id: '1', videoId: 'aaaaaaaaaaa', title: 'Film' });
		at.current = place();
		// Sat out, the dock names what the deck is on.
		listening.stepOut('stop', null);
		expect(render(JukeboxDock).body).toContain('Film');
	});

	it('plays nothing on a session with no call', () => {
		at.call = null;
		at.current = place();
		expect(render(AudioDeck).body).not.toContain('<audio');
		expect(render(JukeboxDock).body).not.toContain('jukebox-dock');
	});
});
