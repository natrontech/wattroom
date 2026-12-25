import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	backIn,
	listening,
	playerAction,
	playOf,
} from '#lib/channel/listening.svelte.ts';

const A = playOf({ id: '1', videoId: 'aaa' });
const B = playOf({ id: '2', videoId: 'bbb' });
/** The same video queued again — a new play, not the one we walked out on. */
const AGAIN = playOf({ id: '3', videoId: 'aaa' });

describe("sitting out the channel's music (#989)", () => {
	beforeEach(() => listening.rejoin());

	it('leaves the chase alone while out, whatever the player holds', () => {
		// No seek and no rate nudge can be issued from either branch: the
		// only thing out does is unload once and then idle.
		expect(playerAction(true, true)).toBe('unload');
		expect(playerAction(true, false)).toBe('idle');
		expect(playerAction(false, false)).toBe('chase');
		expect(playerAction(false, true)).toBe('chase');
	});

	it('rejoins a skip when the deck moves on', () => {
		listening.stepOut('skip', A, 300);
		listening.sees(A);
		expect(listening.out).toBe(true);

		listening.sees(B);
		expect(listening.out).toBe(false);
	});

	it('counts a repeat of the same video as the deck moving on', () => {
		listening.stepOut('skip', A, 300);
		listening.sees(AGAIN);
		expect(listening.out).toBe(false);
	});

	it('knows a restarted deck, whose entries count from 1 again', () => {
		listening.stepOut('skip', A, 300);
		listening.sees(playOf({ id: '1', videoId: 'bbb' }));
		expect(listening.out).toBe(false);
	});

	it('counts the next track of a playlist as the deck moving on', () => {
		listening.stepOut(
			'skip',
			playOf({ id: '1', index: 3, videoId: 'aaa' }),
			300,
		);
		listening.sees(playOf({ id: '1', index: 4, videoId: 'aaa' }));
		expect(listening.out).toBe(false);
	});

	it('rejoins a skip when the deck stops playing anything', () => {
		listening.stepOut('skip', A, 300);
		listening.sees(null);
		expect(listening.out).toBe(false);
	});

	it('keeps a stop through any number of track changes', () => {
		listening.stepOut('stop', A, 300);
		listening.sees(B);
		listening.sees(AGAIN);
		listening.sees(null);
		expect(listening.out).toBe(true);
		expect(listening.mode).toBe('stop');

		listening.rejoin();
		expect(listening.out).toBe(false);
	});

	it('knows a length only for the play it measured', () => {
		listening.stepOut('stop', A, 300);
		expect(listening.durationOf(A)).toBe(300);
		expect(listening.durationOf(B)).toBe(0);
		expect(listening.durationOf(AGAIN)).toBe(0);
		expect(listening.durationOf(null)).toBe(0);
	});

	it('has no countdown without a duration', () => {
		// A livestream, or a rider who joined after the player had unloaded.
		listening.stepOut('skip', A, 0);
		expect(backIn(listening.durationOf(A), 12)).toBeNull();
	});

	it('counts down to the end of a track it measured', () => {
		listening.stepOut('skip', A, 300);
		expect(backIn(listening.durationOf(A), 286)).toBe(14);
		// A playhead past the end never runs the timer backwards.
		expect(backIn(listening.durationOf(A), 400)).toBe(0);
	});

	it('does not survive a reload', async () => {
		listening.stepOut('stop', A, 300);
		vi.resetModules();
		const fresh = await import('#lib/channel/listening.svelte.ts');
		expect(fresh.listening.out).toBe(false);
	});
});
