/**
 * What a master is made of (#152, #3353). No imports and no module state, so a
 * page can load it by its source and render a sound offline: what it measures
 * is what plays.
 */

/**
 * The limiter the cue and board bus ends in (cues.ts), wired into
 * `destination`; returns its input. Cues pile up — a sprint, a cheer burst and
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
 * Where a decoded sound starts, in seconds: its first sample past 1 % of its
 * loudest. An MP3 begins with up to 50 ms of its encoder's silence, which
 * Safari leaves in, and a count has to land on its second.
 */
export function onset(buffer: AudioBuffer): number {
	const sides = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
		buffer.getChannelData(i),
	);
	let peak = 0;
	for (const side of sides)
		for (const x of side) peak = Math.max(peak, Math.abs(x));
	for (let i = 0; i < buffer.length; i++)
		if (sides.some((side) => Math.abs(side[i]) > peak * 0.01))
			return i / buffer.sampleRate;
	return 0;
}
