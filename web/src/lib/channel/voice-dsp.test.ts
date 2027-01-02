import { describe, expect, it } from 'vitest';
import {
	AUTO_MAX,
	AUTO_MIN,
	DENOISE_DELAY,
	LIFT_TO,
	LOOKAHEAD,
	NOISE_DB,
	voiceDspOptions,
} from '#lib/channel/gate.ts';
import { createVoiceDsp as shipped } from '#lib/channel/voice-dsp.ts';

// From its source alone, the way the worklet gets it: a module constant it
// leaned on once left the gate dead and the mic silent outside a minified build.
const createVoiceDsp: typeof shipped = new Function(`return ${shipped}`)();

const SR = 48_000;
const Q = 128;

let seed = 7;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

/** Runs `signal` through the DSP a render quantum at a time. */
function run(
	dsp: ReturnType<typeof createVoiceDsp>,
	signal: Float32Array,
	dry?: Float32Array,
) {
	const out = new Float32Array(signal.length);
	for (let i = 0; i + Q <= signal.length; i += Q)
		dsp.process(
			signal.subarray(i, i + Q),
			out.subarray(i, i + Q),
			dry?.subarray(i, i + Q),
		);
	return out;
}

function make(seconds: number, at: (i: number) => number) {
	const x = new Float32Array(SR * seconds);
	for (let i = 0; i < x.length; i++) x[i] = at(i);
	return x;
}

const rms = (x: Float32Array, from: number, to: number) => {
	let s = 0;
	for (let i = from; i < to; i++) s += x[i] * x[i];
	return Math.sqrt(s / (to - from));
};

describe('voice dsp', () => {
	it('passes the voice through untouched, LOOKAHEAD samples late', () => {
		const dsp = createVoiceDsp(voiceDspOptions(SR));
		const x = make(1, (i) => 0.3 * Math.sin((2 * Math.PI * 440 * i) / SR));
		const y = run(dsp, x);
		for (let i = SR / 10; i < x.length; i++)
			expect(Math.abs(y[i] - x[i - LOOKAHEAD])).toBeLessThan(1e-5);
	});

	it('is open before the first sound of a word leaves the machine', () => {
		const dsp = createVoiceDsp(voiceDspOptions(SR));
		const onset = SR * 2;
		const x = make(3, (i) =>
			i < onset ? 1e-4 * noise() : 0.1 * Math.sin((2 * Math.PI * 300 * i) / SR),
		);
		const y = run(dsp, x);
		// The word's first 5 ms, as it reaches the call: all of it.
		const from = onset + LOOKAHEAD;
		expect(
			rms(y, from, from + 240) / rms(x, onset, onset + 240),
		).toBeGreaterThan(0.95);
		// And the room before it: nothing.
		expect(rms(y, SR, onset)).toBe(0);
	});

	it('sets its own mark from the room, and a voice does not move it', () => {
		const dsp = createVoiceDsp(voiceDspOptions(SR));
		// A fan at -48 dBFS RMS.
		run(
			dsp,
			make(6, () => 0.004 * Math.SQRT2 * noise()),
		);
		const room = dsp.threshold;
		expect(room).toBeGreaterThan(0.01);
		expect(room).toBeLessThan(0.02);
		// Five seconds of talking over it, four syllables a second.
		run(
			dsp,
			make(5, (i) => {
				const syllable = Math.max(0, Math.sin((2 * Math.PI * 4 * i) / SR)) ** 2;
				return 0.004 * Math.SQRT2 * noise() + 0.3 * syllable * noise();
			}),
		);
		expect(Math.abs(20 * Math.log10(dsp.threshold / room))).toBeLessThan(3);
		// A loud fan lifts it only to the ceiling; silence drops it to the floor.
		run(
			dsp,
			make(6, () => 0.05 * noise()),
		);
		expect(dsp.threshold).toBe(AUTO_MAX);
		run(
			dsp,
			make(6, () => 0),
		);
		expect(dsp.threshold).toBe(AUTO_MIN);
	});

	it('holds its mark through a long sentence with only short gaps in it', () => {
		const dsp = createVoiceDsp(voiceDspOptions(SR));
		const room = () => 0.0003 * noise();
		run(dsp, make(6, room));
		expect(dsp.threshold).toBe(AUTO_MIN);
		// Eight seconds without a breath: 80 ms between words, no more.
		run(
			dsp,
			make(8, (i) => ((i / SR) % 0.4 < 0.32 ? 0.2 * noise() : room())),
		);
		// 20 dB under the voice at least; it used to end up at AUTO_MAX.
		expect(dsp.threshold).toBeLessThan(0.01);
	});

	describe('behind noise cancellation', () => {
		const dB = (v: number) => 20 * Math.log10(v);
		const tone = (i: number, level: number) =>
			level * Math.SQRT2 * Math.sin((2 * Math.PI * 300 * i) / SR);
		/** Two seconds of voice, then one of room, over and over. */
		const talking = (i: number) => (i / SR) % 3 >= 1;
		/** The model's half: what it let through, DENOISE_DELAY late. */
		const late = (x: Float32Array) => {
			const y = new Float32Array(x.length);
			y.set(x.subarray(0, x.length - DENOISE_DELAY), DENOISE_DELAY);
			return y;
		};

		it('gives back the share of the mic the strength leaves, in step with it', () => {
			// The model took everything: what comes out is the mic, turned down.
			const dsp = createVoiceDsp({ ...voiceDspOptions(SR), liftMaxDb: 0 });
			const keep = 10 ** (-NOISE_DB.light / 20);
			dsp.set({ keep });
			const dry = make(2, (i) => tone(i, 0.2));
			const y = run(dsp, new Float32Array(dry.length), dry);
			const behind = DENOISE_DELAY + LOOKAHEAD;
			for (let i = SR; i < dry.length; i++)
				expect(Math.abs(y[i] - dry[i - behind] * keep)).toBeLessThan(1e-3);
			// The same envelope as the level's, which reads a tone a little high.
			expect(Math.abs(dB(dsp.before / 0.2))).toBeLessThan(1);
		});

		it('says how much quieter the room is, and a voice does not change that', () => {
			const dsp = createVoiceDsp(voiceDspOptions(SR));
			dsp.set({ keep: 10 ** (-NOISE_DB.standard / 20) });
			expect(dsp.removed).toBe(null);
			const voice = make(9, (i) => (talking(i) ? tone(i, 0.1) : 0));
			const dry = voice.map((v) => v + 0.02 * Math.sqrt(3) * noise());
			run(dsp, late(voice), dry);
			expect(Math.abs(dsp.removed! - NOISE_DB.standard)).toBeLessThan(2);
			// A quiet room has nothing to take out.
			const quiet = make(9, () => 1e-4 * noise());
			run(dsp, new Float32Array(quiet.length), quiet);
			expect(dsp.removed).toBe(0);
		});

		it('lifts a quiet voice to the others, leaves a normal one and never clips', () => {
			const level = (voice: number) => {
				const dsp = createVoiceDsp(voiceDspOptions(SR));
				dsp.set({ keep: 0 });
				const x = make(18, (i) => (talking(i) ? tone(i, voice) : 0));
				const y = run(dsp, x, x);
				return { dsp, got: rms(y, SR * 16.5, SR * 17.5) };
			};
			expect(Math.abs(dB(level(0.02).got / LIFT_TO))).toBeLessThan(1);
			expect(dB(level(0.006).got / 0.006)).toBeCloseTo(10, 0); // and no more
			expect(dB(level(0.1).got / 0.1)).toBeCloseTo(0, 1);

			// A shout straight after a voice that was lifted all the way.
			const { dsp } = level(0.006);
			const shout = make(1, (i) => tone(i, 0.6));
			const y = run(dsp, shout, shout);
			expect(Math.max(...y.map(Math.abs))).toBeLessThan(0.95);
		});

		it('is not lifting a fan while nobody talks, nor anything without it', () => {
			const dsp = createVoiceDsp(voiceDspOptions(SR));
			dsp.set({ auto: false, threshold: 0.003, keep: 0 });
			const x = make(6, (i) => tone(i, 0.01));
			expect(rms(run(dsp, x), SR * 5, SR * 6)).toBeCloseTo(0.01, 4);
		});
	});
});
