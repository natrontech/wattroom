import type { Instrument, Voice } from './cue-catalogue';

/**
 * The nodes a cue and a master are made of (#152, #3353). No imports and no
 * module state, so a page can load them by their source and render them
 * offline: what it measures is what plays.
 */

/**
 * The limiter the cue and board bus ends in (cues.ts), wired into
 * `destination`; returns its input. Cues pile up — a klaxon, a cheer burst and
 * a block change can land in the same second — and a summed peak past 1.0
 * hard-clips, which is harsh on laptop speakers and headphones alike.
 *
 * Two stages. The compressor squashes the pileup, from -6 dBFS at 12:1, and
 * Web Audio gives it a makeup gain of its own ((1 ÷ its gain at 0 dBFS)^0.6,
 * +2.6 dB measured in Chrome) that the cue loudness was measured with. Its
 * 3 ms attack lets an onset through, though: every cue at once with the
 * loudest board clip peaked at +0.84 dBFS (#3353). `makeCeiling` after it
 * holds the line.
 */
export function makeLimiter(
	context: BaseAudioContext,
	destination: AudioNode,
): AudioNode {
	const squash = context.createDynamicsCompressor();
	squash.threshold.value = -6;
	squash.knee.value = 4;
	squash.ratio.value = 12;
	squash.attack.value = 0.003;
	squash.release.value = 0.25;
	squash.connect(makeCeiling(context, destination));
	return squash;
}

/**
 * A brickwall at -1 dBFS, wired into `destination`; returns its input. Ratio
 * 20, no knee, no attack, and a trim that takes back the makeup gain Web Audio
 * gives it, so nothing under the ceiling changes at all. The voice bus ends in
 * this alone (av-output.ts): voices must never ride a compressor, because one
 * shared compressor turns every loud voice into a dip in all the others.
 */
export function makeCeiling(
	context: BaseAudioContext,
	destination: AudioNode,
): AudioNode {
	const ceiling = -1;
	const ratio = 20;
	const brick = context.createDynamicsCompressor();
	brick.threshold.value = ceiling;
	brick.knee.value = 0;
	brick.ratio.value = ratio;
	brick.attack.value = 0;
	brick.release.value = 0.05;
	const trim = context.createGain();
	trim.gain.value = 10 ** ((0.6 * ceiling * (1 - 1 / ratio)) / 20);
	brick.connect(trim);
	trim.connect(destination);
	return brick;
}

/**
 * recorded/instruments.flac, in its order: a take every `TAKE_S`, each from its
 * very first stroke, and the note it was struck at. 440 stands for a thing with
 * no note of its own. FLAC, because every browser starts it on the sample: an
 * MP3's lead-in would be heard as a late countdown.
 */
const TAKE_S = 1.5;
const TAKES: readonly [Instrument, hz: number][] = [
	['marimba', 196],
	['marimba', 349.23],
	['marimba', 523.25],
	['marimba', 783.99],
	['marimba', 1396.91],
	['cowbell', 440],
	['drum', 440],
	['wood', 440],
];
/** How an instrument is damped: gone in about half a second, never cut. */
const DAMP_S = 0.1;

/** The take nearest a note, so none is stretched further than it must be. */
function takeFor(type: string, hz: number): number {
	let best = -1;
	TAKES.forEach(([instrument, at], i) => {
		const off = (k: number) => Math.abs(Math.log2(hz / TAKES[k][1]));
		if (instrument === type && (best < 0 || off(i) < off(best))) best = i;
	});
	return best;
}

/**
 * One cue's voices onto `out`, starting at `now`, every pitch times `shift`.
 * Without `takes` (the file did not load) an instrument's voice is a plain
 * tone: a dropped trainer is heard whatever the network does.
 */
export function scheduleVoices(
	context: BaseAudioContext,
	out: AudioNode,
	voices: readonly Voice[],
	now: number,
	shift: number,
	takes: AudioBuffer | null,
): void {
	for (const voice of voices) {
		const start = now + voice.at;
		const end = start + voice.dur;
		const hz = voice.freq * shift;
		const take = takeFor(voice.type, hz);
		const env = context.createGain();
		env.connect(out);

		if (take >= 0 && takes) {
			const struck = context.createBufferSource();
			struck.buffer = takes;
			struck.playbackRate.value = hz / TAKES[take][1];
			env.gain.setValueAtTime(voice.gain, start);
			env.gain.setTargetAtTime(0, end, DAMP_S);
			struck.connect(env);
			struck.start(start, take * TAKE_S, TAKE_S);
			struck.stop(end + 8 * DAMP_S);
			continue;
		}

		const osc = context.createOscillator();
		osc.type = take >= 0 ? 'triangle' : (voice.type as OscillatorType);
		osc.frequency.setValueAtTime(hz, start);
		if (voice.to)
			osc.frequency.exponentialRampToValueAtTime(voice.to * shift, end);
		if (voice.wobble) {
			const lfo = context.createOscillator();
			const depth = context.createGain();
			lfo.frequency.value = voice.wobble.rate;
			depth.gain.value = voice.wobble.depth;
			lfo.connect(depth);
			depth.connect(osc.detune);
			lfo.start(start);
			lfo.stop(end);
		}
		let node: AudioNode = osc;
		if (voice.filter) {
			const filter = context.createBiquadFilter();
			filter.type = 'lowpass';
			filter.frequency.setValueAtTime(voice.filter.from, start);
			filter.frequency.exponentialRampToValueAtTime(voice.filter.to, end);
			node.connect(filter);
			node = filter;
		}
		// Short attack keeps it percussive; exponential release never reaches 0, so floor it.
		env.gain.setValueAtTime(0.0001, start);
		env.gain.exponentialRampToValueAtTime(voice.gain, start + 0.008);
		env.gain.exponentialRampToValueAtTime(0.0001, end);
		node.connect(env);
		osc.start(start);
		osc.stop(end + 0.02);
	}
}
