/**
 * House radio's mixing desk: the buses its voices play into, the tone and
 * tape that make it lofi, and the mixer's fader last of all.
 */
import type { Buses } from '#lib/lounge/radio-voices.ts';

/** The tone control before a tune sets its own; house-radio.ts closes it for a breakdown. */
export const OPEN_HZ = 3200;

/** Gain after the compressor that brings the station up to the records. */
const MAKEUP = 2.5;

/** Each style's gain into the compressor, so a set of one is as loud as a set of another. */
export const STYLE_LEVEL = { lofi: 1.2, chip: 1.35, ambient: 1.5 } as const;

export interface Graph extends Buses {
	level: GainNode;
	master: GainNode;
	tuneGain: GainNode;
	/** Evens the styles out: house-radio.ts sets it to each tune's STYLE_LEVEL. */
	styleGain: GainNode;
	toneFilter: BiquadFilterNode;
	echo: DelayNode;
	/** The reverb's return; each tune sets its own. */
	space: GainNode;
	rain: GainNode;
}

export function build(ctx: AudioContext): Graph {
	const buffer = (sec: number, fill: (i: number, n: number) => number) => {
		const b = ctx.createBuffer(
			2,
			Math.floor(ctx.sampleRate * sec),
			ctx.sampleRate,
		);
		for (let ch = 0; ch < 2; ch++) {
			const d = b.getChannelData(ch);
			for (let i = 0; i < d.length; i++) d[i] = fill(i, d.length);
		}
		return b;
	};
	const gain = (v: number, to?: AudioNode) => {
		const g = ctx.createGain();
		g.gain.value = v;
		if (to) g.connect(to);
		return g;
	};
	const filter = (type: BiquadFilterType, f: number, to?: AudioNode) => {
		const n = ctx.createBiquadFilter();
		n.type = type;
		n.frequency.value = f;
		n.Q.value = 0.4;
		if (to) n.connect(to);
		return n;
	};
	const lfo = (rate: number, depth: number, param: AudioParam) => {
		const o = ctx.createOscillator();
		o.frequency.value = rate;
		o.connect(gain(depth, undefined)).connect(param);
		o.start();
	};
	const loop = (b: AudioBuffer, to: AudioNode) => {
		const s = ctx.createBufferSource();
		s.buffer = b;
		s.loop = true;
		s.connect(to);
		s.start();
	};

	// The mixer's fader and duck, last, so they scale what the rider hears.
	const level = gain(0, ctx.destination);
	const comp = ctx.createDynamicsCompressor();
	comp.threshold.value = -20;
	comp.knee.value = 12;
	comp.ratio.value = 2;
	// Back up to the records' loudness after the compressor has evened it.
	comp.connect(gain(MAKEUP, level));
	const master = gain(0.45, comp);
	const styleGain = gain(1, master);
	const tuneGain = gain(1, styleGain);
	const toneFilter = filter('lowpass', OPEN_HZ, tuneGain);
	const wow = ctx.createDelay(0.05);
	wow.delayTime.value = 0.006;
	wow.connect(toneFilter);
	// Wow and flutter: about eight cents of slow drift and a faint fast shiver.
	lfo(0.45, 0.0018, wow.delayTime);
	lfo(5.7, 0.00007, wow.delayTime);
	const pre = gain(1, wow);

	const verb = ctx.createConvolver();
	verb.buffer = buffer(
		2.6,
		(i, n) => (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3),
	);
	const space = gain(0.22, pre);
	verb.connect(space);
	const drums = gain(0.6, pre);
	const duck = gain(1, pre);
	const trem = gain(0.88, duck);
	trem.connect(gain(0.4, verb));
	lfo(4.2, 0.08, trem.gain);
	const keys = gain(1, trem);
	const bassBus = gain(1, filter('lowpass', 520, duck));
	const melodyBus = gain(1, pre);
	melodyBus.connect(gain(0.5, verb));
	const echo = ctx.createDelay(2);
	const echoTone = filter('lowpass', 2200);
	melodyBus.connect(echo);
	echo.connect(echoTone);
	echoTone.connect(gain(0.3, echo));
	echoTone.connect(gain(0.3, pre));

	// No vinyl at all: riders heard its pops, then its hiss, as crackle over
	// the music (Jan, 2026-11-03).
	// Rain against the window: brown noise, far back and dark, on an 11.3 s
	// loop that never lines up with a bar. The loop used to jump at its seam,
	// a click every 4 s that read as crackle too; each channel now ends where
	// it starts.
	const rainLoop = buffer(11.3, () => 0);
	for (let ch = 0; ch < 2; ch++) {
		const d = rainLoop.getChannelData(ch);
		let brown = 0;
		for (let i = 0; i < d.length; i++) {
			brown = (brown + 0.02 * (Math.random() * 2 - 1)) / 1.02;
			d[i] = brown * 3.5;
		}
		const tilt = (d[d.length - 1] - d[0]) / (d.length - 1);
		for (let i = 0; i < d.length; i++) d[i] -= tilt * i;
	}
	const rain = gain(0, master);
	loop(rainLoop, filter('lowpass', 700, rain));
	return {
		ctx,
		noise: buffer(1, () => Math.random() * 2 - 1),
		keys,
		bass: bassBus,
		melody: melodyBus,
		drums,
		duck,
		level,
		master,
		tuneGain,
		styleGain,
		toneFilter,
		echo,
		space,
		rain,
	};
}
