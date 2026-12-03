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

function fakeNode() {
	return {
		connect: () => {},
		start: (at: number) => void starts.push(at),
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
	createOscillator = fakeNode;
	createBiquadFilter = fakeNode;
	createStereoPanner = fakeNode;
	createBufferSource = fakeNode;
	sampleRate = 8;
	createBuffer = () => ({ getChannelData: () => new Float32Array(8) });
	resume = async () => {};
}

vi.stubGlobal('AudioContext', FakeAudioContext);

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

describe('the cowbell (#3022)', () => {
	// The catalogue can say bandpass all it likes; the engine is what rings it.
	it('rings through a bandpass, where every other cue takes the lowpass', async () => {
		const filters: { type: string }[] = [];
		class Recording extends FakeAudioContext {
			createBiquadFilter = () => {
				const filter = fakeNode();
				filters.push(filter);
				return filter;
			};
		}
		vi.stubGlobal('AudioContext', Recording);
		const cues = await freshCues();
		cues.play('cowbell');
		expect(filters.map((filter) => filter.type)).toEqual([
			'bandpass',
			'bandpass',
		]);
		filters.length = 0;
		cues.play('klaxon');
		expect(filters.map((filter) => filter.type)).toEqual([
			'lowpass',
			'lowpass',
		]);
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
		cues.play('shutter');
		const soon = starts.splice(0);
		cues.play('shutter', { inMs: 250 });
		const later = starts.splice(0);
		expect(soon).toHaveLength(1);
		expect(soon[0]).toBeCloseTo(5 + 0.01, 3);
		expect(later[0] - soon[0]).toBeCloseTo(0.25, 3);
	});

	it('keeps every voice of a cue in step, however far ahead', async () => {
		const cues = await freshCues();
		cues.play('prime', { inMs: 400 });
		expect(starts).toEqual([
			expect.closeTo(5.41, 3),
			expect.closeTo(5.41 + 0.14, 3),
		]);
	});

	it('never schedules into the past', async () => {
		const cues = await freshCues();
		cues.play('shutter', { inMs: -500 });
		expect(starts[0]).toBeCloseTo(5.01, 3);
	});

	it('pans, and clamps short of one ear', async () => {
		const cues = await freshCues();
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
		expect(made.n).toBe(1);
		expect(starts.length).toBeGreaterThan(0);
		vi.stubGlobal('AudioContext', FakeAudioContext);
	});
});
