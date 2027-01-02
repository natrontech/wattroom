// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	DUCK_ATTACK_MS,
	DUCK_DEFAULT,
	DUCK_HOLD_MS,
	DUCK_RELEASE_MS,
} from '#lib/sound/ducking.ts';
import { CUES } from '#lib/sound/cue-catalogue.ts';

/**
 * Enough of an AudioContext for the master bus to exist: what this test
 * watches is the automation scheduled on its gain, not any sound.
 */
type Automation =
	| { kind: 'target'; value: number; at: number; tau: number }
	| { kind: 'value'; value: number; at: number };

const scheduled: Automation[] = [];
let now = 0;

function fakeParam() {
	return {
		value: 0,
		setValueAtTime: (value: number, at: number) =>
			void scheduled.push({ kind: 'value', value, at }),
		setTargetAtTime: (value: number, at: number, tau: number) =>
			void scheduled.push({ kind: 'target', value, at, tau }),
		exponentialRampToValueAtTime: () => {},
	};
}

/** When each source was told to start, and where each cue was panned. */
const starts: number[] = [];
const pans: number[] = [];
/** How far into its file each one started, in seconds. */
const froms: number[] = [];

function fakeNode() {
	return {
		connect: () => {},
		start: (at: number) => void starts.push(at),
		playbackRate: fakeParam(),
		stop: () => {},
		set buffer(_: unknown) {},
		pan: {
			set value(v: number) {
				pans.push(v);
			},
		},
		gain: fakeParam(),
		frequency: fakeParam(),
		detune: fakeParam(),
		Q: fakeParam(),
		threshold: fakeParam(),
		knee: fakeParam(),
		ratio: fakeParam(),
		attack: fakeParam(),
		release: fakeParam(),
		type: '',
	};
}

const master = fakeNode();

/** Two seconds of it: 40 ms of an encoder's silence, then the sound. */
const samples = new Float32Array(2000).fill(0.5).fill(0.001, 0, 40);
const recording = {
	numberOfChannels: 1,
	length: 2000,
	sampleRate: 1000,
	duration: 2,
	getChannelData: () => samples,
};

class FakeAudioContext {
	state = 'running';
	destination = {};
	get currentTime() {
		return now;
	}
	createGain = () => master;
	createDynamicsCompressor = fakeNode;
	createStereoPanner = fakeNode;
	createBufferSource = () =>
		Object.assign(fakeNode(), {
			start: (at: number, from: number) => {
				starts.push(at);
				froms.push(from);
			},
		});
	decodeAudioData = async () => recording;
	resume = async () => {};
}

vi.stubGlobal('AudioContext', FakeAudioContext);
const arrives = async () => ({
	ok: true,
	arrayBuffer: async () => new ArrayBuffer(8),
});
vi.stubGlobal('fetch', arrives);

/** The ramp `glideTo` schedules for a ramp that reads as `ms` long. */
const tau = (ms: number) => ms / 3000;

/**
 * The duck's state machine lives in `duck.ts` now (#988) — one attack, one
 * hold, one release for the cue bus and the jukebox alike — so a fresh cue
 * module comes with the fresh duck it subscribed to.
 */
async function freshCues() {
	vi.resetModules();
	const cues = await import('./cues');
	const duck = await import('./duck');
	return { ...cues, setDucked: duck.setDucking };
}

/** Long enough for a sound to be fetched, decoded and started. */
const settled = () => new Promise((done) => setTimeout(done));

describe('cue ducking follows the SPEC envelope (#675)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.spyOn(console, 'debug').mockImplementation(() => {});
		scheduled.length = 0;
		now = 10;
	});
	afterEach(() => vi.useRealTimers());

	it('glides down over the attack, to the depth under the cue level', async () => {
		const cues = await freshCues();
		cues.play('go'); // opens the bus
		cues.setVolume(0.8);
		scheduled.length = 0;

		cues.setDucked(true);
		expect(scheduled).toEqual([
			{
				kind: 'target',
				value: 0.8 * DUCK_DEFAULT,
				at: 10,
				tau: tau(DUCK_ATTACK_MS),
			},
		]);
	});

	it('holds, then glides back up over the release — never a snap', async () => {
		const cues = await freshCues();
		cues.play('go');
		cues.setVolume(0.8);
		cues.setDucked(true);
		scheduled.length = 0;

		cues.setDucked(false);
		vi.advanceTimersByTime(DUCK_HOLD_MS - 1);
		expect(scheduled).toEqual([]);

		now = 20;
		vi.advanceTimersByTime(1);
		expect(scheduled).toEqual([
			{ kind: 'target', value: 0.8, at: 20, tau: tau(DUCK_RELEASE_MS) },
		]);
	});

	it('a voice returning inside the hold cancels the release', async () => {
		const cues = await freshCues();
		cues.play('go');
		cues.setDucked(false);
		cues.setDucked(true);
		cues.setDucked(false);
		cues.setDucked(true);
		vi.advanceTimersByTime(DUCK_HOLD_MS * 2);
		expect(scheduled.filter((a) => a.value === 0.7)).toEqual([]);
	});

	it('a knob turned mid-duck re-aims the dip and leaves the release alone', async () => {
		const cues = await freshCues();
		cues.play('go');
		cues.setDucked(true);
		cues.setDucked(false);
		scheduled.length = 0;

		cues.setDuckLevel(0.5);
		expect(scheduled).toEqual([
			{ kind: 'target', value: 0.7 * 0.5, at: 10, tau: tau(DUCK_ATTACK_MS) },
		]);
		vi.advanceTimersByTime(DUCK_HOLD_MS);
		expect(scheduled.at(-1)).toEqual({
			kind: 'target',
			value: 0.7,
			at: 10,
			tau: tau(DUCK_RELEASE_MS),
		});
	});

	it('a fader move and a mute act now, ducked or not', async () => {
		const cues = await freshCues();
		cues.play('go');
		cues.setDucked(true);
		scheduled.length = 0;

		cues.setVolume(0.5);
		cues.setMuted(true);
		expect(scheduled).toEqual([
			{ kind: 'value', value: 0.5 * DUCK_DEFAULT, at: 10 },
			{ kind: 'value', value: 0, at: 10 },
		]);
	});

	it('starts from the SPEC depth before the mixer has spoken', async () => {
		const cues = await freshCues();
		cues.play('go');
		scheduled.length = 0;
		cues.setDucked(true);
		expect(scheduled[0]?.value).toBeCloseTo(0.7 * DUCK_DEFAULT);
	});
});

/**
 * The context browsers start suspended (#1681). A refused `resume()` was never
 * retried and nothing listened for a keystroke — so a rider who fired a pad
 * without having clicked anything heard silence, and opening the board's panel
 * (a click) was what secretly fixed it.
 */
describe('the suspended context', () => {
	beforeEach(() => {
		scheduled.length = 0;
		now = 0;
	});

	it('resumes on a keystroke, not only on a click', async () => {
		const resumes: string[] = [];
		class Suspended extends FakeAudioContext {
			state = 'suspended';
			resume = async () => void resumes.push('resume');
		}
		vi.stubGlobal('AudioContext', Suspended);
		const cues = await freshCues();
		cues.play('go'); // opens the bus, and asks once on its own
		resumes.length = 0;

		document.dispatchEvent(new Event('keydown'));
		expect(resumes).toHaveLength(1);
		document.dispatchEvent(new Event('pointerdown'));
		expect(resumes).toHaveLength(2);

		vi.stubGlobal('AudioContext', FakeAudioContext);
	});

	// A listener for the life of the page is not worth the one gesture it
	// catches: once the context runs, both come off.
	it('stops listening once it is running', async () => {
		const cues = await freshCues();
		cues.play('go');
		const off = vi.spyOn(document, 'removeEventListener');
		document.dispatchEvent(new Event('pointerdown'));
		expect(off.mock.calls.map(([kind]) => kind)).toEqual([
			'pointerdown',
			'pointerup',
			'touchend',
			'keydown',
		]);
		off.mockRestore();
	});

	/**
	 * A phone's context (#3022): a resume takes only inside a user
	 * activation, which a touch's pointerdown is not — the tap counts when it
	 * lifts. Listening for the press alone left every phone silent.
	 */
	function phone() {
		const phone = { activated: false, made: 0 };
		class Phone extends FakeAudioContext {
			state = 'suspended';
			constructor() {
				super();
				phone.made++;
			}
			resume = async () => {
				if (phone.activated) this.state = 'running';
			};
		}
		vi.stubGlobal('AudioContext', Phone);
		return phone;
	}
	const stateOf = (cues: Awaited<ReturnType<typeof freshCues>>) =>
		(cues.bus()?.ctx as unknown as { state: string }).state;

	it.each(['pointerup', 'touchend'])(
		'resumes on the %s that ends a tap, not only on the press',
		async (lift) => {
			const device = phone();
			const cues = await freshCues();
			cues.play('go'); // a sound asked outside any gesture: still shut
			document.dispatchEvent(new Event('pointerdown'));
			expect(stateOf(cues)).toBe('suspended');

			device.activated = true;
			document.dispatchEvent(new Event(lift));
			device.activated = false;
			await Promise.resolve();
			expect(stateOf(cues)).toBe('running');
			vi.stubGlobal('AudioContext', FakeAudioContext);
		},
	);

	it('opens the bus from inside a deck tap before anything asked for sound', async () => {
		const device = phone();
		const cues = await freshCues();
		expect(device.made).toBe(0);

		device.activated = true; // inside the click handler
		cues.unlockCues();
		device.activated = false;
		await Promise.resolve();
		expect(device.made).toBe(1);
		expect(stateOf(cues)).toBe('running');
		vi.stubGlobal('AudioContext', FakeAudioContext);
	});
});

describe('the pack', () => {
	beforeEach(() => {
		vi.spyOn(console, 'debug').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		starts.length = froms.length = 0;
		now = 5;
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.stubGlobal('fetch', arrives);
	});

	it('has one recording for every sound, and no more', () => {
		const files = Object.keys(import.meta.glob('./pack/*.mp3'));
		expect(files.sort()).toEqual(
			Object.keys(CUES)
				.map((id) => `./pack/${id}.mp3`)
				.sort(),
		);
	});

	it('starts a sound past its encoder’s silence, so a count lands on its second', async () => {
		const cues = await freshCues();
		cues.playCountdownTick(3);
		await settled();
		expect(froms).toEqual([0.04]);
	});

	// A dropped connection is one of the things a sound has to tell.
	it('has them all here once one was asked for, whatever the network does next', async () => {
		const cues = await freshCues();
		cues.play('join');
		await settled();
		vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
		cues.play('fault');
		await settled();
		expect(starts).toHaveLength(2);
	});

	it('asks again for one that failed', async () => {
		vi.stubGlobal('fetch', async () => ({ ok: false, status: 503 }));
		const cues = await freshCues();
		cues.play('go');
		await settled();
		expect(starts).toEqual([]);
		vi.stubGlobal('fetch', arrives);
		await new Promise((done) => setTimeout(done, 70));
		cues.play('go');
		await settled();
		expect(starts).toHaveLength(1);
	});

	it.each([
		[300, 1],
		[1500, 0],
	])('one that took %i ms to get here plays %i times', async (ms, times) => {
		vi.useFakeTimers();
		vi.stubGlobal('fetch', async () => {
			await new Promise((done) => setTimeout(done, ms));
			return arrives();
		});
		const cues = await freshCues();
		cues.play('count-3');
		await vi.advanceTimersByTimeAsync(ms);
		expect(starts).toHaveLength(times);
	});

	it('drops what nobody could hear yet, instead of playing it all on the first tap', async () => {
		vi.useFakeTimers();
		let tap = () => {};
		class Shut extends FakeAudioContext {
			state = 'suspended';
			resume = () => new Promise<void>((done) => (tap = done));
		}
		vi.stubGlobal('AudioContext', Shut);
		const cues = await freshCues();
		cues.play('join');
		await vi.advanceTimersByTimeAsync(60_000);
		tap();
		await vi.advanceTimersByTimeAsync(0);
		expect(starts).toEqual([]);
		vi.stubGlobal('AudioContext', FakeAudioContext);
	});
});

/**
 * A cue lands on its motion's hit (#3209): scheduled on the audio clock, not
 * whenever the call happened to run, and placed on a side.
 */
describe('when and where a cue sounds', () => {
	beforeEach(() => {
		vi.spyOn(console, 'debug').mockImplementation(() => {});
		starts.length = 0;
		pans.length = 0;
		now = 5;
	});

	it('starts inMs after the audio clock, to the millisecond', async () => {
		const cues = await freshCues();
		cues.play('match');
		cues.play('split', { inMs: 250 });
		cues.play('equip', { inMs: -500 });
		await settled();
		expect(starts).toEqual([
			expect.closeTo(5.01, 3),
			expect.closeTo(5.26, 3),
			expect.closeTo(5.01, 3),
		]);
	});

	it('says the same thing once when two places say it at once', async () => {
		const cues = await freshCues();
		cues.play('join');
		cues.play('join');
		cues.play('leave');
		await settled();
		expect(starts).toHaveLength(2);
	});

	// The end of a ride brings up to three of them in a second.
	it('lets the big ones take turns, and nothing else wait', async () => {
		const cues = await freshCues();
		cues.play('finish');
		cues.play('medal');
		cues.play('level-up');
		cues.play('chat');
		await settled();
		expect(starts).toEqual([
			expect.closeTo(5.01, 3),
			expect.closeTo(7.01, 3),
			expect.closeTo(9.01, 3),
			expect.closeTo(5.01, 3),
		]);
	});

	it('pans, and clamps short of one ear', async () => {
		const cues = await freshCues();
		cues.play('equip', { pan: -0.3 });
		cues.play('pass', { pan: 1 });
		cues.play('lamp', { pan: -4 });
		cues.play('join');
		await settled();
		expect(pans).toEqual([-0.3, cues.PAN_LIMIT, -cues.PAN_LIMIT, 0]);
	});
});

/**
 * A muted rider entering a voice channel paid 88 ms for an AudioContext that
 * could only ever play silence (PERF-02): the connection cue opened the bus
 * before anything asked whether the cue could be heard.
 */
describe('a cue nobody can hear', () => {
	type Cues = Awaited<ReturnType<typeof freshCues>>;

	beforeEach(() => {
		vi.spyOn(console, 'debug').mockImplementation(() => {});
		starts.length = 0;
	});

	function counting() {
		const made = { n: 0 };
		class Counting extends FakeAudioContext {
			constructor() {
				super();
				made.n++;
			}
		}
		vi.stubGlobal('AudioContext', Counting);
		return made;
	}

	it.each([
		['the fader at 0', (cues: Cues) => cues.setVolume(0)],
		['muted', (cues: Cues) => cues.setMuted(true)],
	])('opens no audio context with %s', async (_, silence) => {
		const made = counting();
		const cues = await freshCues();
		silence(cues);
		cues.play('go');
		expect(made.n).toBe(0);
		expect(starts).toEqual([]);
		vi.stubGlobal('AudioContext', FakeAudioContext);
	});

	it('plays the first cue once the fader comes back up', async () => {
		const made = counting();
		const cues = await freshCues();
		cues.setVolume(0);
		cues.play('go');
		cues.setVolume(0.5);
		cues.play('go');
		await settled();
		expect(made.n).toBe(1);
		expect(starts.length).toBeGreaterThan(0);
		vi.stubGlobal('AudioContext', FakeAudioContext);
	});
});
