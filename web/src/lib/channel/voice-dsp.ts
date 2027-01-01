/**
 * The transmit path's audio-thread half: a lookahead and the gate, sample by
 * sample.
 *
 * The gate used to decide on the main thread. The worklet posted a level every
 * 20 ms, a busy main thread (video tiles, the jukebox, the ride world) handled
 * it when it could, and only then did the gain begin its 5 ms ramp. Every
 * sentence after a pause lost its first 20 to 60 ms: the soft consonant that
 * starts it ("h", "s", "f"), which is most of what makes speech sound clear.
 * Here the decision and the gain run on the same sample, and the audio itself
 * is held back by LOOKAHEAD samples, so the gate is already open when the
 * first sound of a word leaves the machine.
 *
 * Behind noise cancellation it does two more things. It puts a share of the
 * mic's own sound back under the model's, which is how strong the cancelling
 * is: the model takes soft and distant words with the noise, and at 1 % put
 * back those were as good as muted. And it lifts a voice that came out quiet,
 * here and not before the gate, so the level and the line keep their meaning.
 *
 * Self-contained, no imports and no module constants, because `mic-level.ts`
 * ships it into the AudioWorklet by its source: a name from out here is not
 * defined in there, and the gate then dies and sends silence. The test builds
 * it from its source the same way.
 */

export interface VoiceDspOptions {
	sampleRate: number;
	/** Audio is held back this many samples: the gate's head start on a word. */
	lookahead: number;
	envAttackMs: number;
	envReleaseMs: number;
	gateAttackMs: number;
	gateReleaseMs: number;
	holdMs: number;
	/** How far under the open mark the level may fall and still hold it. */
	closeDb: number;
	/** The automatic threshold sits this far over the measured noise floor. */
	autoMarginDb: number;
	autoMin: number;
	autoMax: number;
	/** The floor is the quietest moment of this long. */
	floorWindowMs: number;
	/** How long a moment is: shorter than the gap between two words. */
	floorTauMs: number;
	/** How far the model's output trails the mic, in samples. */
	dryDelay: number;
	/** A quiet voice is lifted toward this level (RMS), at most this much. */
	liftTo: number;
	liftMaxDb: number;
	/** How fast the estimate of the rider's speech level follows them. */
	liftTauMs: number;
	/** No lift takes a peak over this. */
	liftPeak: number;
	/** Under this (RMS) a room is quiet: there is no noise to take out. */
	quietRoom: number;
}

export interface VoiceDspParams {
	/** The gate's mark when not automatic (RMS 0..1). */
	threshold: number;
	auto: boolean;
	/** Nobody is on the other end: shut, whatever the level. */
	shut: boolean;
	/** The share of the mic's own sound that stays (0..1). */
	keep: number;
}

export function createVoiceDsp(o: VoiceDspOptions) {
	const sr = o.sampleRate;

	const params = { threshold: 0.02, auto: true, shut: false, keep: 1 };

	// --- level, floor, gate
	let env = 0;
	let quick = 0;
	let open = false;
	let loudAt = -Infinity;
	let gain = 0;
	let now = 0; // ms of audio processed
	const margin = Math.pow(10, o.autoMarginDb / 20);
	const holdRatio = Math.pow(10, -o.closeDb / 20);
	const prior = o.autoMin / margin;
	const buckets = Math.max(1, Math.round(o.floorWindowMs / 1000));
	const past: number[] = [];
	for (let i = 0; i < buckets - 1; i++) past.push(prior);
	let bucketMin = prior;
	let bucketAt = 0;
	let floor = prior;
	const upStep = 1 / ((o.gateAttackMs * sr) / 1000);
	const downStep = 1 / ((o.gateReleaseMs * sr) / 1000);

	function mark() {
		if (!params.auto) return params.threshold;
		return Math.min(o.autoMax, Math.max(o.autoMin, floor * margin));
	}

	// --- noise cancellation: what it was given, what it left, and the lift
	const dryLine = new Float32Array(o.dryDelay);
	let drySlot = 0;
	let keep = 1;
	let before = 0;
	let roomBefore = 0;
	let roomAfter = 0;
	let speech = o.liftTo * o.liftTo; // power: no lift until they have spoken
	let lifted = 1;
	let peak = 0;
	const liftMax = Math.pow(10, o.liftMaxDb / 20);
	const ease = 1 - Math.exp(-1 / (0.002 * sr)); // settled inside the lookahead
	// Slow: a peak leaves `lookahead` after it came in, and must still count.
	const peakFall = Math.exp(-1 / (0.5 * sr));

	/** What the model was given, what it does to the room, and the rider's level. */
	function weigh(block: Float32Array, dryPower: number) {
		const dt = (block.length / sr) * 1000;
		const dry = Math.sqrt(dryPower);
		const tau = dry > before ? o.envAttackMs : o.envReleaseMs;
		before = dry + (before - dry) * Math.exp(-dt / tau);
		let power = 0;
		for (let i = 0; i < block.length; i++) power += block[i] * block[i];
		power /= block.length;
		if (env >= mark()) {
			speech = power + (speech - power) * Math.exp(-dt / o.liftTauMs);
		} else if (quick < mark() * holdRatio) {
			// Only between words: under a voice, the voice is what is compared.
			const slow = Math.exp(-dt / 500);
			roomBefore = dryPower + (roomBefore - dryPower) * slow;
			roomAfter = power + (roomAfter - power) * slow;
		}
	}

	function judge(block: Float32Array) {
		let sum = 0;
		for (let i = 0; i < block.length; i++) sum += block[i] * block[i];
		const rms = Math.sqrt(sum / block.length);
		const dt = (block.length / sr) * 1000;
		const tau = rms > env ? o.envAttackMs : o.envReleaseMs;
		env = rms + (env - rms) * Math.exp(-dt / tau);
		now += dt;

		// Minimum statistics: the quietest moment of each second, and the
		// quietest of the last few seconds is the room. Not read off `env`:
		// its slow release bridges the gaps between words, so a long sentence
		// passed for the room and dragged the mark up to the voice. A fan that
		// starts is measured within the window.
		quick = rms + (quick - rms) * Math.exp(-dt / o.floorTauMs);
		bucketMin = Math.min(bucketMin, quick);
		if (now - bucketAt >= 1000) {
			past.push(bucketMin);
			if (past.length > buckets - 1) past.shift();
			bucketMin = quick;
			bucketAt = now;
		}
		floor = bucketMin;
		for (const m of past) floor = Math.min(floor, m);

		if (params.shut) {
			open = false;
			return;
		}
		const at = mark();
		if (env >= (open ? at * holdRatio : at)) {
			open = true;
			loudAt = now;
		} else if (open && now - loudAt >= o.holdMs) {
			open = false;
		}
	}

	const delay = new Float32Array(o.lookahead);
	let slot = 0;

	return {
		set(next: Partial<VoiceDspParams>) {
			Object.assign(params, next);
		},
		/**
		 * One render quantum in, the same length out, `lookahead` samples late.
		 * `dry` is the mic before noise cancellation, given while it runs.
		 */
		process(input: Float32Array, output: Float32Array, dry?: Float32Array) {
			let dryPower = 0;
			for (let i = 0; i < input.length; i++) {
				output[i] = input[i];
				if (!dry) continue;
				const was = dryLine[drySlot];
				dryLine[drySlot] = dry[i];
				drySlot = (drySlot + 1) % o.dryDelay;
				keep += (params.keep - keep) * ease;
				output[i] += (was - input[i]) * keep;
				dryPower += was * was;
			}
			judge(output);
			if (dry) weigh(output, dryPower / input.length);
			else if (before) {
				dryLine.fill(0);
				before = roomBefore = roomAfter = 0;
				speech = o.liftTo * o.liftTo;
			}
			const lift = Math.min(liftMax, o.liftTo / Math.sqrt(speech));
			const target = open ? 1 : 0;
			for (let i = 0; i < input.length; i++) {
				const x = output[i];
				peak = Math.max(Math.abs(x), peak * peakFall);
				lifted +=
					(Math.max(1, Math.min(lift, o.liftPeak / peak)) - lifted) * ease;
				output[i] = delay[slot] * gain * lifted;
				delay[slot] = x;
				slot = (slot + 1) % o.lookahead;
				gain =
					target > gain
						? Math.min(target, gain + upStep)
						: Math.max(target, gain - downStep);
			}
		},
		/** What the mic picked up before noise cancellation; 0 without it. */
		get before() {
			return before;
		},
		/** How many dB quieter the room is for it: null until a pause was heard. */
		get removed() {
			if (!roomAfter) return null;
			if (roomBefore < o.quietRoom * o.quietRoom) return 0;
			return 10 * Math.log10(roomBefore / roomAfter);
		},
		get level() {
			return env;
		},
		get open() {
			return open;
		},
		/** The mark gating the rider right now, automatic or set. */
		get threshold() {
			return mark();
		},
		get floor() {
			return floor;
		},
	};
}
