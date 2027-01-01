// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	DUCK_ATTACK_MS,
	DUCK_DEFAULT,
	DUCK_HOLD_MS,
	DUCK_RELEASE_MS,
} from '#lib/sound/ducking.ts';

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
/** What was struck: how far into the instruments' file, and how much faster than recorded. */
const struck: { from: number; rate: number }[] = [];
/** The plain tones played. */
const tones: string[] = [];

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

class FakeAudioContext {
	state = 'running';
	destination = {};
	get currentTime() {
		return now;
	}
	createGain = () => master;
	createDynamicsCompressor = fakeNode;
	createOscillator = () => {
		const node = fakeNode();
		return Object.assign(node, {
			start: (at: number) => {
				starts.push(at);
				tones.push(node.type);
			},
		});
	};
	createBiquadFilter = fakeNode;
	createStereoPanner = fakeNode;
	createBufferSource = () => {
		const node = fakeNode();
		return Object.assign(node, {
			start: (at: number, from: number) => {
				starts.push(at);
				struck.push({ from, rate: node.playbackRate.value });
			},
		});
	};
	decodeAudioData = async () => ({});
	resume = async () => {};
}

vi.stubGlobal('AudioContext', FakeAudioContext);
const arrives = async () => ({ arrayBuffer: async () => new ArrayBuffer(8) });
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

/** The same with its instruments here, as they are from the second sound on. */
async function loadedCues() {
	const cues = await freshCues();
	cues.unlockCues();
	await new Promise((done) => setTimeout(done));
	return cues;
}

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

describe('the instruments', () => {
	beforeEach(() => {
		vi.spyOn(console, 'debug').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		for (const list of [starts, struck, tones]) list.length = 0;
		now = 5;
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.stubGlobal('fetch', arrives);
	});

	it('strikes each note on the take nearest it, at that note', async () => {
		const cues = await loadedCues();
		// C#5 and, seven semitones up, G#5: the C and the G were recorded.
		cues.play('countdown');
		cues.play('countdown', { semitones: 7 });
		expect(struck.map((s) => s.from)).toEqual([3, 4.5]);
		for (const { rate } of struck)
			expect(12 * Math.log2(rate)).toBeCloseTo(1, 1);
		expect(tones).toEqual([]);
	});

	it('holds the first sound until they are here', async () => {
		const cues = await freshCues();
		cues.play('countdown');
		expect(starts).toEqual([]);
		await new Promise((done) => setTimeout(done));
		expect(struck).toHaveLength(1);
		expect(tones).toEqual([]);
	});

	// A dropped connection is one of the things a cue has to tell.
	it.each([
		['fail', () => Promise.reject(new Error('offline'))],
		['hang', () => new Promise(() => {})],
	])('plays a plain tone when they %s, and is not late', async (_, gone) => {
		vi.useFakeTimers();
		vi.stubGlobal('fetch', gone);
		const cues = await freshCues();
		cues.play('fault');
		await vi.advanceTimersByTimeAsync(400);
		expect(tones).toEqual(['triangle', 'triangle']);
		expect(struck).toEqual([]);
	});

	it('asks for them again after a failure', async () => {
		vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
		const cues = await loadedCues();
		vi.stubGlobal('fetch', arrives);
		cues.play('block');
		await new Promise((done) => setTimeout(done));
		expect(struck).toHaveLength(2);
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
		const cues = await loadedCues();
		cues.play('match');
		const soon = starts.splice(0);
		cues.play('match', { inMs: 250 });
		const later = starts.splice(0);
		expect(soon).toHaveLength(1);
		expect(soon[0]).toBeCloseTo(5 + 0.01, 3);
		expect(later[0] - soon[0]).toBeCloseTo(0.25, 3);
	});

	it('keeps every voice of a cue in step, however far ahead', async () => {
		const cues = await loadedCues();
		cues.play('prime', { inMs: 400 });
		expect(starts).toEqual([
			expect.closeTo(5.41, 3),
			expect.closeTo(5.41 + 0.12, 3),
			expect.closeTo(5.41 + 0.24, 3),
		]);
	});

	it('never schedules into the past', async () => {
		const cues = await loadedCues();
		cues.play('match', { inMs: -500 });
		expect(starts[0]).toBeCloseTo(5.01, 3);
	});

	it('pans, and clamps short of one ear', async () => {
		const cues = await loadedCues();
		cues.play('equip', { pan: -0.3 });
		cues.play('equip', { pan: 1 });
		cues.play('equip', { pan: -4 });
		cues.play('equip');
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
		await new Promise((done) => setTimeout(done));
		expect(made.n).toBe(1);
		expect(starts.length).toBeGreaterThan(0);
		vi.stubGlobal('AudioContext', FakeAudioContext);
	});
});
