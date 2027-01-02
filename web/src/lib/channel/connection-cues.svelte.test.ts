// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tick } from 'svelte';
import { channelAddress, crewSessionAddress } from '#lib/channel/address.ts';

const played: string[] = [];
vi.mock('#lib/sound/cues.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/sound/cues.ts')>()),
	play: (id: string) => played.push(id),
}));
vi.mock('#lib/notify.svelte.ts', () => ({
	notify: { push: () => {} },
	away: () => false,
}));
const signedIn = vi.hoisted(() => ({ me: null as null | { id: string } }));
vi.mock('#lib/account.svelte.ts', () => ({ account: signedIn }));

import { connectionCues } from '#lib/channel/connection-cues.svelte.ts';
import { listening, playOf } from '#lib/channel/listening.svelte.ts';
import { ducking, resetDucking, setDucking } from '#lib/sound/duck.ts';
import { toasts } from '#lib/toast.svelte.ts';

// A hand-driven tick: the roster is what these cues are about. $state, so an
// effect that fails to track it is caught rather than papered over.
let fakeTick = $state<unknown>(null);
let fakePoke = $state<unknown>(null);
const live = {
	get tick() {
		return fakeTick;
	},
	status: 'live',
	get lastPoke() {
		return fakePoke;
	},
};
// Voice never joined: no call, no screens, nobody speaking.
let voice = $state('off');
const av = {
	get status() {
		return voice;
	},
	stageSources: [],
	speaking: {},
	setDeckPlaying() {},
};

let stop = () => {};
function listen(address = channelAddress('c', 'lounge', 'Lounge')) {
	stop = $effect.root(() =>
		connectionCues({
			address,
			live: live as never,
			av: av as never,
		}),
	);
}

describe('connectionCues', () => {
	afterEach(() => {
		stop();
		// The tick is module state: a roster left behind here is the next
		// test's opening observation.
		fakeTick = null;
		fakePoke = null;
		voice = 'off';
		signedIn.me = null;
		listening.rejoin();
	});

	// Every tick carries one; the roster is what these two are about.
	const idle = { phase: 'idle', elapsed: 0 };

	// #906: an away rider stays in the roster, so the membership cues never
	// fire and a channel can empty to one in silence.
	it('sounds the pair when a rider steps out and comes back', async () => {
		listen();
		fakeTick = { state: idle, roster: [{ id: 'bob', name: 'Bob' }] };
		await tick();
		played.length = 0;

		fakeTick = {
			state: idle,
			roster: [{ id: 'bob', name: 'Bob', away: true }],
		};
		await tick();
		expect(played).toEqual(['away']);

		fakeTick = {
			state: idle,
			roster: [{ id: 'bob', name: 'Bob', away: false }],
		};
		await tick();
		expect(played).toEqual(['away', 'back']);
	});

	// #2721: a rider looking at the screen heard the cue and nothing else.
	it('names who poked, with a way to poke back', async () => {
		listen();
		fakePoke = { to: 'me', fromId: 'jan', from: 'Jan', at: 5000 };
		await tick();
		expect(played).toContain('poke');
		expect(toasts.items.at(-1)).toMatchObject({
			text: 'Jan poked you in Lounge',
			action: { label: 'Poke back' },
		});
	});

	// The hub hands the sender's socket its own poke back: it landed.
	it('tells the sender their poke landed, without the cue', async () => {
		signedIn.me = { id: 'me' };
		listen();
		fakeTick = { state: idle, roster: [{ id: 'sven', name: 'Sven' }] };
		await tick();
		played.length = 0;
		fakePoke = { to: 'sven', fromId: 'me', from: 'Me', at: 6000 };
		await tick();
		expect(played).toEqual([]);
		expect(toasts.items.at(-1)?.text).toBe('Poked Sven.');
	});

	// Arriving is the join cue's own event — a rider walking in is not a
	// rider coming back, and must not sound twice.
	it('does not hear an arrival as a return', async () => {
		listen();
		fakeTick = { state: idle, roster: [{ id: 'bob', name: 'Bob' }] };
		await tick();
		played.length = 0;

		fakeTick = {
			state: idle,
			roster: [
				{ id: 'bob', name: 'Bob' },
				{ id: 'ann', name: 'Ann' },
			],
		};
		await tick();
		expect(played).toEqual(['join']);
	});

	describe('the door', () => {
		const at = (ids: string[], voice: string[] = []) => ({
			state: idle,
			roster: ids.map((id) => ({ id, name: id })),
			voice,
		});
		async function walk(...ticks: unknown[]) {
			for (const next of ticks) {
				fakeTick = next;
				await tick();
			}
			return played.splice(0);
		}
		beforeEach(() => {
			vi.useFakeTimers();
			signedIn.me = { id: 'me' };
			fakeTick = null;
			listen();
			played.length = 0;
		});
		afterEach(() => vi.useRealTimers());

		it('says nobody who was there already, nor yourself', async () => {
			expect(await walk(null, at(['bob']), at(['bob', 'me']))).toEqual([]);
		});

		// Opening the channel and entering its call seconds apart is one arrival.
		it('says a rider once who comes in and enters the call', async () => {
			expect(
				await walk(
					at(['bob']),
					at(['bob', 'ann']),
					at(['bob', 'ann'], ['ann']),
				),
			).toEqual(['join']);
			// Bob was here all along: his entering the call is news.
			expect(await walk(at(['bob', 'ann'], ['ann', 'bob']))).toEqual(['join']);
		});

		it('says a goodbye once it is one, from both doors together', async () => {
			await walk(at(['bob', 'ann'], ['ann']));
			expect(await walk(at(['bob'], ['ann']), at(['bob']))).toEqual([]);
			vi.advanceTimersByTime(3000);
			expect(played.splice(0)).toEqual(['leave']);
		});

		it('says neither for a page reloaded', async () => {
			await walk(at(['bob', 'ann'], ['ann']));
			expect(
				await walk(
					at(['bob']),
					at(['bob', 'ann']),
					at(['bob', 'ann'], ['ann']),
				),
			).toEqual([]);
			vi.advanceTimersByTime(20_000);
			expect(played).toEqual([]);
		});
	});

	it('says when your own call connects, and not when it comes back', async () => {
		listen();
		await tick();
		played.length = 0;
		for (const next of ['connecting', 'live', 'reconnecting', 'live']) {
			voice = next;
			await tick();
		}
		expect(played).toEqual(['join']);
	});

	// A library song on the deck, no YouTube player anywhere: the player used
	// to be the only thing that ended a skip.
	it('sits out the song a rider skipped for themselves, and only that one', async () => {
		const song = { id: '1', videoId: '', trackId: 't1' };
		const on = (current: unknown, anchorMs: number) => ({
			state: idle,
			roster: [],
			jukebox: { current, anchorMs, playing: true, queue: [], history: [] },
		});
		listen();
		fakeTick = on(song, 1_000);
		await tick();
		listening.stepOut('skip', playOf(song));

		// Somebody seeks, or pauses and plays on: the same song.
		fakeTick = on(song, 9_000);
		await tick();
		expect(listening.out).toBe(true);

		fakeTick = on({ id: '2', videoId: '', trackId: 't2' }, 20_000);
		await tick();
		expect(listening.out).toBe(false);
	});

	it('ends no skip from a crew session, which has no deck', async () => {
		listen(crewSessionAddress('c', 's1', 'Ride'));
		listening.stepOut('skip', playOf({ id: '1', videoId: 'aaa' }));
		fakeTick = {
			state: idle,
			roster: [],
			jukebox: { playing: false, queue: [], history: [] },
		};
		await tick();
		expect(listening.out).toBe(true);
	});

	// #4734: the music is the call's, and so is the voice it dips under.
	it('leaves the duck to the call when a crew session opens beside it', async () => {
		vi.useFakeTimers();
		setDucking(true);
		listen(crewSessionAddress('c', 's1', 'Ride'));
		await tick();
		vi.advanceTimersByTime(5_000);
		stop();
		vi.advanceTimersByTime(5_000);
		expect(ducking()).toBe(true);
		resetDucking();
		vi.useRealTimers();
	});
});
