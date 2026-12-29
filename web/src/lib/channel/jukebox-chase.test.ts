import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JukeboxEntry, JukeboxState } from '#lib/protocol.ts';
import {
	createJukeboxChase,
	type ChaseHost,
	type EndKind,
	type Play,
} from './jukebox-chase';
import { playerInfo } from './jukebox-player.svelte';
import { listening, playOf } from './listening.svelte';
import {
	BUFFERING,
	CUED,
	ENDED,
	PAUSED,
	PLAYING,
	UNSTARTED,
} from './youtube-api';

// The tiers themselves are playhead.test.ts's (#286). These cover what the
// chase adds on top: which player call each tier turns into, when a video is
// loaded rather than chased, and the local reasons a client stops chasing at
// all — fullscreen elsewhere, sitting out, a library track, no ticks.

const ANCHOR = 1_700_000_000_000;

/**
 * One clock for both readings the chase takes: `Date.now()` against the
 * deck's anchor, and `performance.now()` for the settle windows. The latter
 * starts well past zero, as it does in any real tab — the autoplay watchdog
 * reads a zero as "never asked".
 */
const PERF_START = 5_000;
let clock = 0;
function pass(ms: number) {
	clock += ms;
}

let calls: string[] = [];
let player = {
	state: UNSTARTED as number,
	at: 0,
	duration: 0,
	rate: 1,
	live: false,
};

const embed = {
	loadVideoById: (id: string, start?: number) =>
		calls.push(`load ${id}@${start}`),
	cueVideoById: (id: string, start?: number) =>
		calls.push(`cue ${id}@${start}`),
	playVideo: () => calls.push('play'),
	pauseVideo: () => calls.push('pause'),
	stopVideo: () => calls.push('stop'),
	seekTo: (seconds: number) => calls.push(`seek ${seconds}`),
	getCurrentTime: () => player.at,
	getDuration: () => player.duration,
	getPlayerState: () => player.state,
	getPlaybackRate: () => player.rate,
	setPlaybackRate: (rate: number) => {
		player.rate = rate;
		calls.push(`rate ${rate}`);
	},
	getVideoData: () => ({ isLive: player.live }),
};

function track(over: Partial<JukeboxEntry> = {}): JukeboxEntry {
	return { id: 'e1', videoId: 'vid1', title: 'Warmup', addedBy: 'me', ...over };
}

/** A deck playing `vid1`, ten seconds in, with the anchor exactly now. */
function deck(over: Partial<JukeboxState> = {}): JukeboxState {
	return {
		queue: [],
		history: [],
		current: track(),
		playing: true,
		positionSec: 10,
		anchorMs: ANCHOR,
		...over,
	};
}

/** The end of `vid1` as it is reported, against the anchor it played on. */
const over = (anchorMs = ANCHOR) => ({
	videoId: 'vid1',
	anchorMs,
	kind: 'ended' as const,
});

let ended: Array<Play & { kind: EndKind }> = [];
let loads = 0;
let host: ChaseHost & { deckNow: JukeboxState | null; hiddenNow: boolean };

function chaseOn(): ReturnType<typeof createJukeboxChase> {
	return createJukeboxChase(host);
}

beforeEach(() => {
	clock = 0;
	calls = [];
	ended = [];
	loads = 0;
	player = { state: UNSTARTED, at: 0, duration: 0, rate: 1, live: false };
	listening.rejoin();
	playerInfo.duration = 0;
	playerInfo.live = false;
	playerInfo.drift = 0;
	playerInfo.blocked = false;
	vi.spyOn(Date, 'now').mockImplementation(() => ANCHOR + clock);
	vi.spyOn(performance, 'now').mockImplementation(() => PERF_START + clock);
	host = {
		deckNow: deck(),
		hiddenNow: false,
		player: () => embed,
		deck: () => host.deckNow,
		hidden: () => host.hiddenNow,
		ended: (play, kind) => ended.push({ ...play, kind }),
		loaded: () => loads++,
	};
});
afterEach(() => vi.restoreAllMocks());

describe('the jukebox chase (#286)', () => {
	it('does nothing at all before the embed is ready', () => {
		host.player = () => null;
		chaseOn().tick();
		expect(calls).toEqual([]);
	});

	it('pauses this client while something else is fullscreen (#395)', () => {
		host.hiddenNow = true;
		player.state = PLAYING;
		chaseOn().tick();
		expect(calls).toEqual(['pause']);
	});

	it('drops a rate nudge when there are no ticks to chase', () => {
		host.deckNow = null;
		chaseOn().tick();
		expect(calls).toEqual(['rate 1']);
	});

	it("loads the deck's video at the shared playhead", () => {
		const chase = chaseOn();
		chase.tick();
		expect(calls).toEqual(['rate 1', 'load vid1@10']);
		expect(loads).toBe(1);
	});

	it('cues rather than loads while the deck is paused, so nothing blasts', () => {
		host.deckNow = deck({ playing: false });
		chaseOn().tick();
		expect(calls).toEqual(['rate 1', 'cue vid1@10']);
	});

	it('loads the same video queued again as the new play it is', () => {
		const chase = chaseOn();
		chase.tick();
		player.state = PLAYING;
		calls = [];
		pass(5_000);
		host.deckNow = deck({
			current: track({ id: 'e2' }),
			anchorMs: ANCHOR + 5_000,
			positionSec: 0,
		});
		chase.tick();
		expect(calls).toEqual(['rate 1', 'load vid1@0']);
	});

	it('loads the track Back steps to inside a playlist', () => {
		host.deckNow = deck({ current: track({ videoId: 'vid2', index: 1 }) });
		const chase = chaseOn();
		chase.tick();
		player.state = PLAYING;
		calls = [];
		host.deckNow = deck({
			current: track({ index: 0 }),
			anchorMs: ANCHOR + 1,
			positionSec: 0,
		});
		pass(1);
		chase.tick();
		expect(calls).toEqual(['rate 1', 'load vid1@0']);
	});

	// A resume, a jump and a Back that starts the song over move the anchor and
	// nothing else: loading for one blanked the player for everyone.
	it.each([
		['resumes', PAUSED, 10],
		['jumps', PLAYING, 90],
		['starts over', BUFFERING, 0],
		['goes back into a song that had ended', ENDED, 40],
	])('%s with a seek, never a load', (_, state, positionSec) => {
		const chase = chaseOn();
		chase.tick();
		player.duration = 300;
		player.state = state;
		pass(5_000);
		calls = [];
		host.deckNow = deck({ anchorMs: ANCHOR + 5_000, positionSec });
		chase.tick();
		expect(calls).toEqual(['rate 1', `seek ${positionSec}`, 'play']);
		// Settling: nothing is measured, and nothing is asked for twice.
		calls = [];
		pass(250);
		player.state = PLAYING;
		chase.tick();
		expect(calls).toEqual([]);
	});

	it('starts a video that was only cued by loading it, since nothing of it is loaded', () => {
		host.deckNow = deck({ playing: false });
		const chase = chaseOn();
		chase.tick();
		player.state = CUED;
		calls = [];
		pass(5_000);
		host.deckNow = deck({ anchorMs: ANCHOR + 5_000 });
		chase.tick();
		expect(calls).toEqual(['rate 1', 'load vid1@10']);
	});

	it('cues a jump on a paused deck whose video never ran: a seek would start it', () => {
		host.deckNow = deck({ playing: false });
		const chase = chaseOn();
		chase.tick();
		player.state = CUED;
		calls = [];
		pass(5_000);
		host.deckNow = deck({
			playing: false,
			anchorMs: ANCHOR + 5_000,
			positionSec: 90,
		});
		chase.tick();
		expect(calls).toEqual(['rate 1', 'cue vid1@90']);
	});

	it('leaves a library track to the audio deck, unloading what it holds (#267)', () => {
		const chase = chaseOn();
		chase.tick();
		calls = [];
		host.deckNow = deck({ current: track({ videoId: '', trackId: 'trk1' }) });
		chase.tick();
		expect(calls).toEqual(['stop']);
		chase.over();
		expect(ended).toEqual([]);
	});

	it('leaves house radio to its own deck, so no player skips it (ADR-0094)', () => {
		const chase = chaseOn();
		chase.tick();
		calls = [];
		host.deckNow = deck({
			current: track({ videoId: '', title: 'House radio', radio: true }),
		});
		chase.tick();
		expect(calls).toEqual(['stop']);
		chase.over();
		expect(ended).toEqual([]);
	});

	it('seeks a real gap and nudges the rate on a small one', () => {
		const chase = chaseOn();
		chase.tick();
		player.state = PLAYING;
		player.duration = 300;
		// Past the settle, ten seconds behind the deck: that earns a seek.
		pass(2_000);
		calls = [];
		player.at = 0;
		chase.tick();
		expect(calls).toEqual(['rate 1', 'seek 12']);
		expect(playerInfo.drift).toBeCloseTo(-12);

		// Half a second ahead closes on the rate instead of a stutter.
		pass(2_000);
		calls = [];
		player.at = 14.5;
		chase.tick();
		expect(calls).toEqual(['rate 0.95']);
	});

	it('measures nothing through a seek it has just asked for', () => {
		const chase = chaseOn();
		chase.tick();
		player.state = PLAYING;
		player.duration = 300;
		pass(500);
		calls = [];
		player.at = 0;
		chase.tick();
		expect(calls).toEqual([]);
	});

	it('re-seeks a paused deck that was scrubbed under it (#647)', () => {
		host.deckNow = deck({ playing: false });
		const chase = chaseOn();
		chase.tick();
		player.state = PAUSED;
		pass(2_000);
		calls = [];
		// The jump moves the anchor too, as the hub's does.
		host.deckNow = deck({
			playing: false,
			positionSec: 90,
			anchorMs: ANCHOR + 2_000,
		});
		chase.tick();
		expect(calls).toEqual(['seek 90']);
	});

	it('pauses a playing embed when the deck stops', () => {
		const chase = chaseOn();
		chase.tick();
		player.state = BUFFERING;
		calls = [];
		host.deckNow = deck({ playing: false });
		chase.tick();
		expect(calls).toEqual(['pause']);
	});

	it('says a track the deck ran off the end of is over', () => {
		const chase = chaseOn();
		chase.tick();
		player.state = PLAYING;
		player.duration = 12;
		pass(2_000);
		calls = [];
		host.deckNow = deck({ positionSec: 20 });
		chase.tick();
		expect(ended).toEqual([over()]);
		expect(calls).toEqual([]);
	});

	it('reports an end once, however it was noticed, and once more if the deck stays', () => {
		const chase = chaseOn();
		chase.tick();
		player.state = PLAYING;
		player.duration = 12;
		pass(2_000);
		chase.tick(); // the shared playhead is at 12 s: past the end
		player.state = ENDED;
		chase.over(); // and the player says so too
		pass(250);
		chase.tick();
		expect(ended).toEqual([over()]);
		pass(3_000);
		chase.tick();
		expect(ended).toEqual([over(), over()]);
		pass(30_000);
		chase.tick();
		expect(ended).toHaveLength(2);
	});

	it('reports the end again after a jump back into the song', () => {
		const chase = chaseOn();
		chase.tick();
		player.state = PLAYING;
		player.duration = 12;
		pass(2_000);
		chase.tick();
		player.state = ENDED;
		host.deckNow = deck({ anchorMs: ANCHOR + 2_000, positionSec: 5 });
		chase.tick();
		// The old end, heard late: the song was just wound back.
		chase.over();
		expect(ended).toHaveLength(1);
		player.state = PLAYING;
		pass(7_000);
		chase.tick();
		expect(ended).toEqual([over(), over(ANCHOR + 2_000)]);
	});

	it('says again after a reconnect what the dropped socket may have lost', () => {
		const chase = chaseOn();
		chase.tick();
		player.state = PLAYING;
		player.duration = 12;
		pass(2_000);
		chase.tick();
		pass(3_000);
		chase.tick();
		const now = host.deckNow;
		host.deckNow = null;
		pass(20_000);
		chase.tick();
		host.deckNow = now;
		chase.tick();
		expect(ended).toHaveLength(3);
	});

	it('reports a video nobody could play as unplayable, once', () => {
		const chase = chaseOn();
		chase.tick();
		chase.over('unplayable');
		chase.over('unplayable');
		calls = [];
		pass(250);
		chase.tick();
		expect(ended).toEqual([
			{ videoId: 'vid1', anchorMs: ANCHOR, kind: 'unplayable' },
		]);
		// Nor is the player asked to play it.
		expect(calls).toEqual([]);
	});

	it('resumes a livestream at its edge, not on the anchor', () => {
		const chase = chaseOn();
		chase.tick();
		player.state = PAUSED;
		player.live = true;
		player.duration = 4_000;
		pass(2_000);
		chase.tick();
		calls = [];
		pass(60_000);
		host.deckNow = deck({ anchorMs: ANCHOR + 62_000 });
		chase.tick();
		expect(calls).toEqual(['rate 1', 'seek 4000', 'play']);
		// Its end has no playhead to be noticed by, only the player's word.
		chase.over();
		expect(ended).toHaveLength(1);
	});

	it('rides the edge of a livestream instead of chasing an anchor', () => {
		const chase = chaseOn();
		chase.tick();
		player.state = PLAYING;
		player.live = true;
		player.duration = 4_000;
		pass(2_000);
		calls = [];
		player.at = 0;
		chase.tick();
		// The edge, once — and no drift correction afterwards.
		expect(calls).toEqual(['seek 4000']);
		expect(playerInfo.live).toBe(true);
		expect(playerInfo.duration).toBe(0);
		pass(2_000);
		calls = [];
		chase.tick();
		expect(calls).toEqual([]);
	});

	it('unloads for a rider sitting the track out, keeping the length they measured (#989)', () => {
		const chase = chaseOn();
		chase.tick();
		player.duration = 210;
		pass(2_000);
		chase.tick();
		calls = [];
		listening.stepOut('stop', playOf(track()), 210);
		chase.tick();
		expect(calls).toEqual(['stop']);
		expect(playerInfo.duration).toBe(210);
		// Out stays out: nothing is loaded, so nothing is chased.
		calls = [];
		chase.tick();
		expect(calls).toEqual([]);
	});

	it('marks the tab blocked when the browser refuses to start (#219)', () => {
		const chase = chaseOn();
		chase.tick();
		player.state = PAUSED;
		calls = [];
		pass(2_500);
		chase.tick();
		expect(calls).toContain('play');
		expect(playerInfo.blocked).toBe(true);
	});

	it('forgets its play when the iframe goes away', () => {
		const chase = chaseOn();
		chase.tick();
		player.duration = 210;
		pass(2_000);
		player.state = PLAYING;
		chase.tick();
		chase.reset();
		chase.over();
		expect(ended).toEqual([]);
		expect(playerInfo.duration).toBe(0);
	});
});
