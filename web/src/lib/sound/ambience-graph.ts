/**
 * What the ride's ambience is made of (docs/spec/world.md "Ambience"): five
 * beds and two bells, each worked out into a buffer once and played from it.
 * Three things keep a bed from wearing on a rider, and every one of them was
 * missing before: it is long enough that its loop is never heard as a beat,
 * it is pink and not white, so nothing hisses, and its two ears differ.
 * Nothing here knows of the ride, so a page can render it offline: what it
 * measures is what plays.
 */

export type Bed = 'wind' | 'stream' | 'rain' | 'tunnel' | 'crowd';
export type Bell = 'church' | 'cowbell';

/** Samples a second: every bed is cut off well under half of it. */
const RATE = 16_000;
/** Seconds of a bed before it comes round, and over which its end runs into its start. */
const LOOP_S = 11;
const JOIN_S = 1;
/** How much of either ear's sound the other hears too. */
const SHARED = 0.35;

type Random = () => number;
/** Fills an ear of a bed. */
type Maker = (out: Float32Array, random: Random) => void;
type Ears = [left: Float32Array, right: Float32Array];

const samples = (s: number) => Math.round(s * RATE);

/** Pink noise (Paul Kellet's filter): as much in every octave, as air and water have it. */
function pink(out: Float32Array, random: Random) {
	let [a, b, c] = [0, 0, 0];
	for (let i = 0; i < out.length; i++) {
		const white = random() * 2 - 1;
		a = 0.99765 * a + white * 0.099046;
		b = 0.963 * b + white * 0.2965164;
		c = 0.57 * c + white * 1.0526913;
		out[i] = a + b + c + white * 0.1848;
	}
}

/** A tone that dies away, added into `out`: a wheel turned a little each sample, no sine worked out for it. */
function ring(
	out: Float32Array,
	at: number,
	hz: number,
	dies: number,
	gain: number,
	/** How far it has risen by its end, a bubble's. */
	rise = 1,
) {
	const n = Math.min(samples(dies * 5), out.length - at);
	const dying = Math.exp(-1 / (dies * RATE));
	const turn = (2 * Math.PI * hz) / RATE;
	let [x, y, c, s] = [1, 0, Math.cos(turn), Math.sin(turn)];
	const more = (turn * (rise - 1)) / Math.max(1, n);
	const [dc, ds] = [Math.cos(more), Math.sin(more)];
	let level = gain;
	// Its first 2 ms come up from nothing: struck, never clicked.
	const soft = samples(0.002);
	for (let i = 0; i < n; i++) {
		out[at + i] += y * level * (i < soft ? i / soft : 1);
		[x, y] = [x * c - y * s, x * s + y * c];
		[c, s] = [c * dc - s * ds, c * ds + s * dc];
		level *= dying;
	}
}

/** Water over stones: bubbles, each a short rising tone, the small ones high and quiet. */
function brook(out: Float32Array, random: Random) {
	pink(out, random);
	let low = 0;
	for (let i = 0; i < out.length; i++)
		out[i] = low += (out[i] * 0.05 - low) * 0.25;
	for (let n = (out.length / RATE) * 150; n > 0; n--) {
		const hz = 380 * 2 ** (random() * 2.3);
		ring(
			out,
			Math.floor(random() * out.length),
			hz,
			6 / hz + 0.004,
			(0.3 + 0.7 * random() ** 2) * (380 / hz) ** 0.7,
			1.25,
		);
	}
}

/** People clapping, some way off: each clap a few milliseconds of noise through a pair of hands. */
function claps(out: Float32Array, random: Random) {
	for (let n = (out.length / RATE) * 260; n > 0; n--) {
		const at = Math.floor(random() * out.length);
		const hz = 700 + 1300 * random();
		const turn = (2 * Math.PI * hz) / RATE;
		const keep = 0.9;
		const [p, q] = [2 * keep * Math.cos(turn), -keep * keep];
		const gain = 0.35 + 0.65 * random();
		let [y1, y2, level] = [0, 0, gain];
		for (let i = at; i < Math.min(at + samples(0.03), out.length); i++) {
			const y = (random() * 2 - 1) * level + p * y1 + q * y2;
			out[i] += y;
			[y2, y1] = [y1, y];
			level *= 0.98;
		}
	}
}

/** One buffer, as loud on the whole as any other: 1 RMS over both ears, or 1 at its peak. */
function buffer(
	context: BaseAudioContext,
	ears: Ears,
	by: 'rms' | 'peak',
): AudioBuffer {
	let [sum, peak] = [0, 0];
	for (const ear of ears)
		for (const v of ear) {
			sum += v * v;
			peak = Math.max(peak, Math.abs(v));
		}
	const k =
		1 / ((by === 'rms' ? Math.sqrt(sum / (2 * ears[0].length)) : peak) || 1);
	const made = context.createBuffer(2, ears[0].length, RATE);
	ears.forEach((ear, i) => {
		const to = made.getChannelData(i);
		for (let j = 0; j < ear.length; j++) to[j] = ear[j] * k;
	});
	return made;
}

/** A sound that comes round without a seam: its last second crossed into its first, at even power. */
function looped(context: BaseAudioContext, make: Maker, random: Random) {
	const [n, join] = [samples(LOOP_S), samples(JOIN_S)];
	const ear = () => {
		const long = new Float32Array(n + join);
		make(long, random);
		for (let i = 0; i < join; i++) {
			const t = ((i / join) * Math.PI) / 2;
			long[i] = long[i] * Math.sin(t) + long[n + i] * Math.cos(t);
		}
		return long.subarray(0, n);
	};
	// Each ear hears some of the other's: two strangers' noises in headphones sit inside the head.
	const [l, r] = [ear(), ear()];
	for (let i = 0; i < n; i++)
		[l[i], r[i]] = [l[i] + SHARED * r[i], r[i] + SHARED * l[i]];
	return buffer(context, [l, r], 'rms');
}

/** A bell's tones over its strike note: how high, how loud, and how long each lasts against the longest. A church's is tuned so, minor third and all. */
const TONES: Record<Bell, [ratio: number, gain: number, dies: number][]> = {
	church: [
		[0.5, 0.5, 1],
		[1, 0.55, 0.6],
		[1.19, 0.4, 0.45],
		[1.5, 0.16, 0.3],
		[2, 0.34, 0.25],
		[2.52, 0.1, 0.14],
		[3.01, 0.08, 0.1],
	],
	cowbell: [
		[1, 0.7, 1],
		[1.62, 0.3, 0.6],
		[2.43, 0.22, 0.42],
		[3.31, 0.1, 0.25],
	],
};

/** A bell from some way off: what is struck, and the land's answer, a hundred faint copies of it over a second. */
function struck(
	context: BaseAudioContext,
	bell: Bell,
	random: Random,
): AudioBuffer {
	const church = bell === 'church';
	const dry = new Float32Array(samples(church ? 9 : 5));
	// A church tolls twice; a cow's rings as it grazes, never in time.
	let at = 0.02;
	for (let k = 0; k < (church ? 2 : 7); k++) {
		const loud = church ? 1 : 0.25 + 0.75 * random();
		for (const [ratio, gain, dies] of TONES[bell])
			ring(
				dry,
				samples(at),
				(church ? 262 : 610) * ratio,
				(church ? 1.5 : 0.22) * dies,
				gain * loud,
			);
		at += church ? 2.4 : 0.16 + 0.5 * random();
	}
	const ear = () => {
		const out = Float32Array.from(dry, (v) => v * 0.55);
		for (let k = 0; k < 90; k++) {
			const late = 0.03 + 1.1 * random() ** 1.6;
			const gain = (random() < 0.5 ? -1 : 1) * 0.16 * Math.exp(-3.2 * late);
			const by = samples(late);
			for (let i = by; i < out.length; i++) out[i] += dry[i - by] * gain;
		}
		// Gone by the buffer's end, whatever still rang.
		const fade = samples(0.8);
		for (let i = 1; i <= fade; i++) out[out.length - i] *= (i - 1) / fade;
		return out;
	};
	return buffer(context, [ear(), ear()], 'peak');
}

/** How each bed is cut out of its noise, and how far its gusts take it down: two slow waves that never fall together twice in a ride. */
const BEDS: Record<
	Bed,
	{
		make: Maker;
		filters: [type: BiquadFilterType, hz: number, q: number][];
		gust: number;
	}
> = {
	// Air past the ears: how high it reaches climbs with speed (WIND_HZ).
	wind: {
		make: pink,
		filters: [
			['highpass', 60, 0.5],
			['lowpass', 260, 0.3],
		],
		gust: 0.3,
	},
	stream: { make: brook, filters: [['lowpass', 2600, 0.5]], gust: 0.1 },
	// Rain on leaves and road: soft, and no hiss.
	rain: {
		make: pink,
		filters: [
			['highpass', 500, 0.4],
			['lowpass', 3200, 0.3],
		],
		gust: 0.15,
	},
	tunnel: { make: pink, filters: [['lowpass', 170, 0.6]], gust: 0.15 },
	crowd: {
		make: claps,
		filters: [
			['highpass', 350, 0.5],
			['lowpass', 2800, 0.5],
		],
		gust: 0.2,
	},
};
/** Seconds each of a gust's two waves takes. */
const GUST_S = [9.7, 15.1];

export type Playing = {
	level: GainNode;
	/** The last of its filters, the one a caller moves: the wind's height. */
	top: BiquadFilterNode;
	sources: AudioScheduledSourceNode[];
};

/** What a bed is cut from: wind, rain and a tunnel's air from one noise, so a caller keeps three buffers and not five. */
export const makerOf = (bed: Bed) => BEDS[bed].make;
export const bufferOf = looped;
export const bellOf = struck;

/** A bed, playing into `out` at nothing until its level is told. */
export function playBed(
	context: BaseAudioContext,
	bed: Bed,
	sound: AudioBuffer,
	out: AudioNode,
	random: Random = Math.random,
): Playing {
	const source = context.createBufferSource();
	source.buffer = sound;
	source.loop = true;
	let node: AudioNode = source;
	let top!: BiquadFilterNode;
	for (const [type, hz, q] of BEDS[bed].filters) {
		top = context.createBiquadFilter();
		top.type = type;
		top.frequency.value = hz;
		top.Q.value = q;
		node.connect(top);
		node = top;
	}
	const { gust } = BEDS[bed];
	const swell = context.createGain();
	swell.gain.value = 1 - gust;
	const waves = GUST_S.map((s) => {
		const wave = context.createOscillator();
		wave.frequency.value = 1 / s;
		const depth = context.createGain();
		depth.gain.value = gust / GUST_S.length;
		wave.connect(depth);
		depth.connect(swell.gain);
		wave.start();
		return wave;
	});
	const level = context.createGain();
	level.gain.value = 0;
	node.connect(swell);
	swell.connect(level);
	level.connect(out);
	source.start(0, random() * LOOP_S);
	return { level, top, sources: [source, ...waves] };
}
