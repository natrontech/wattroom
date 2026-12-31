import { Biome } from '#lib/world/biome.ts';
import type { NoiseVoice, Voice } from '#lib/sound/cue-catalogue.ts';
import { makeNoise, scheduleVoices } from '#lib/sound/cue-graph.ts';
import { cueInput } from '#lib/sound/cues.ts';
import { glideTo } from '#lib/sound/glide.ts';

/**
 * The ride's ambience (#3186): the land beside the road and the air you ride
 * through, synthesised like the cues, played into the cue master so the cue
 * fader and the duck under a voice carry it — no mixer channel of its own.
 * Every number is docs/spec/world.md "The living world" (defaults — tune in
 * alpha).
 */
export const AMBIENCE = {
	voices: 6,
	oneShotsPerMin: 8,
	underMusicDb: -12,
	bedDb: -24,
	fadeMs: 2000,
	besideM: 25,
	windFullKmh: 50,
	movingMps: 0.5,
	cowbellS: [10, 30],
	pastureM: 1300,
	villageM: 150,
	crowdM: 120,
	crowdDb: -18,
	tunnelDb: -13,
	dripS: [5, 12],
	whooshMps: 3,
} as const;

export type Bed =
	| 'wind'
	| 'forest'
	| 'meadow'
	| 'stream'
	| 'alpine'
	| 'rain'
	| 'tunnel'
	| 'crowd';
/** What the road runs under: a tunnel's tube, a gallery open on the valley's side, or the sky. */
export type Roof = 'tunnel' | 'gallery' | null;

const BED_OF: Partial<Record<Biome, Bed>> = {
	[Biome.Forest]: 'forest',
	[Biome.Meadow]: 'meadow',
	[Biome.Dry]: 'meadow',
	[Biome.Water]: 'stream',
	[Biome.Alpine]: 'alpine',
	[Biome.Rock]: 'alpine',
	[Biome.Snow]: 'alpine',
	[Biome.Frost]: 'alpine',
	[Biome.Moor]: 'alpine',
};

export const fromDb = (db: number) => 10 ** (db / 20);

/** Where each bed sits at this speed, with this land either side of the road, and what is over and ahead of you. */
export function bedLevels(
	mps: number,
	beside: readonly (Biome | null)[],
	{
		roof = null,
		rain = false,
		crowdM = Infinity,
	}: { roof?: Roof; rain?: boolean; crowdM?: number } = {},
): Record<Bed, number> {
	const top = fromDb(AMBIENCE.bedDb);
	const kmh = Math.max(0, mps) * 3.6;
	// An even hiss for as long as it rains: under the land's beds, or it tires.
	const wet = 0.7 * top;
	const levels: Record<Bed, number> = {
		// #4368's in-the-wheel drop (docs/spec/races.md "Drafting": −4 dB, its
		// band × 0.8 at ≥ 20 % shelter) lands on this gain and on WIND's band.
		wind: top * Math.min(1, kmh / AMBIENCE.windFullKmh) ** 2,
		forest: 0,
		meadow: 0,
		stream: 0,
		alpine: 0,
		// Under a gallery it drums on the roof, half as loud; in a tunnel there is none.
		rain: rain && roof !== 'tunnel' ? (roof ? wet / 2 : wet) : 0,
		tunnel: roof
			? fromDb(AMBIENCE.tunnelDb) * (roof === 'gallery' ? 0.4 : 1)
			: 0,
		// The people at a line, louder the nearer it is: heard before they are seen.
		crowd:
			fromDb(AMBIENCE.crowdDb) * Math.max(0, 1 - crowdM / AMBIENCE.crowdM) ** 2,
	};
	// Inside the hill no land is heard.
	if (roof === 'tunnel') return levels;
	for (const b of beside) {
		const bed = b == null ? undefined : BED_OF[b];
		if (bed) levels[bed] += top / beside.length;
	}
	return levels;
}

/** The ambience's level against the cue master: 12 dB down while the jukebox plays. */
export const busLevel = (music: boolean) =>
	music ? fromDb(AMBIENCE.underMusicDb) : 1;

/**
 * Whether a one-shot may sound now: at most 8 started in any minute, and the
 * beds sounding plus every voice still ringing at most 6. `now` in seconds.
 */
export function createGate() {
	let started: number[] = [];
	let ringing: { until: number; voices: number }[] = [];
	return (now: number, beds: number, shot: readonly Envelope[]): boolean => {
		started = started.filter((t) => now - t < 60);
		ringing = ringing.filter((r) => r.until > now);
		const busy = beds + ringing.reduce((n, r) => n + r.voices, 0);
		if (started.length >= AMBIENCE.oneShotsPerMin) return false;
		if (busy + shot.length > AMBIENCE.voices) return false;
		started.push(now);
		ringing.push({
			until: now + Math.max(...shot.map((v) => v.at + v.dur)),
			voices: shot.length,
		});
		return true;
	};
}

type Envelope = Voice | NoiseVoice;

/** What a bed is: white noise through one filter, swelling at `swell` Hz by `depth`. */
const BEDS: Record<
	Bed,
	{
		type: BiquadFilterType;
		freq: number;
		q: number;
		swell: number;
		depth: number;
	}
> = {
	// Air past the ears: its band climbs with speed (WIND_BAND).
	wind: { type: 'bandpass', freq: 300, q: 0.7, swell: 0.2, depth: 0.25 },
	// Leaves: a low rustle that comes and goes.
	forest: { type: 'lowpass', freq: 700, q: 0.7, swell: 0.15, depth: 0.4 },
	// Crickets: a high, narrow trill.
	meadow: { type: 'bandpass', freq: 5200, q: 6, swell: 7, depth: 0.5 },
	// Water over stones: broad and babbling.
	stream: { type: 'bandpass', freq: 1800, q: 0.8, swell: 0.9, depth: 0.3 },
	// High, open air: slow gusts.
	alpine: { type: 'bandpass', freq: 450, q: 0.5, swell: 0.08, depth: 0.6 },
	// Rain: a wide, even hiss.
	rain: { type: 'bandpass', freq: 3400, q: 0.35, swell: 0.21, depth: 0.12 },
	// A tube of air: a low hum round you.
	tunnel: { type: 'lowpass', freq: 190, q: 2.2, swell: 0.13, depth: 0.25 },
	// Many voices at once, none of them a word.
	crowd: { type: 'bandpass', freq: 950, q: 0.9, swell: 2.7, depth: 0.3 },
};
/** The wind's band, standing to full speed. */
const WIND_BAND = [300, 1200] as const;
/** And its share of that in a tunnel: the tube holds the rush down. */
const WIND_IN_TUNNEL = 0.55;

/** The one-shots: softer and lower than the cue catalogue's, so a cowbell on the pasture never reads as one rung for you. */
const SHOTS = {
	cowbells: [
		{
			type: 'square',
			freq: 380,
			at: 0,
			dur: 0.45,
			gain: 0.1,
			filter: { from: 620, q: 3, type: 'bandpass' },
		},
		{
			type: 'square',
			freq: 560,
			at: 0.22,
			dur: 0.4,
			gain: 0.08,
			filter: { from: 620, q: 3, type: 'bandpass' },
		},
	],
	// One toll, a bell's hum, its minor third and its fifth above, dying slow.
	church: [
		{ type: 'sine', freq: 330, at: 0, dur: 2.8, gain: 0.1 },
		{ type: 'sine', freq: 792, at: 0, dur: 1.8, gain: 0.05 },
		{ type: 'sine', freq: 990, at: 0, dur: 2.2, gain: 0.04 },
	],
	// The mouth of a tunnel going by: the open air shuts, or opens up again.
	into: [
		{
			type: 'noise',
			at: 0,
			dur: 0.8,
			gain: 0.12,
			rise: 0.12,
			filter: { from: 1800, to: 220, q: 0.8, type: 'bandpass' },
		},
	],
	out: [
		{
			type: 'noise',
			at: 0,
			dur: 0.8,
			gain: 0.1,
			rise: 0.3,
			filter: { from: 260, to: 1900, q: 0.8, type: 'bandpass' },
		},
	],
	// A drop off the vault, and the tube answering twice.
	drip: [0, 0.21, 0.42].map((at, i): Voice => ({
		type: 'sine',
		freq: 1500,
		to: 2300,
		at,
		dur: 0.07,
		gain: 0.07 * 0.45 ** i,
	})),
	// Wings beating up off the verge: three beats, each softer.
	flock: [0, 0.11, 0.21].map((at, i): NoiseVoice => ({
		type: 'noise',
		at,
		dur: 0.09,
		gain: 0.13 * 0.75 ** i,
		rise: 0.03,
		filter: { from: 800, to: 450, q: 0.9, type: 'bandpass' },
	})),
	// The pawls on the ratchet as the legs stop.
	freewheel: [0, 0.07, 0.14].map((at): NoiseVoice => ({
		type: 'noise',
		at,
		dur: 0.012,
		gain: 0.12,
		filter: { from: 4200, q: 2, type: 'bandpass' },
	})),
} satisfies Record<string, Envelope[]>;

/** What the ride tells the ambience, a few times a second. */
export type Heard = {
	/** The count-in is running. */
	counting: boolean;
	mps: number;
	/** The land 25 m either side of the road. */
	beside: readonly (Biome | null)[];
	/** The road's height under you, m. */
	ele: number;
	/** Your power; null while the trainer is silent. */
	watts: number | null;
	/** The village you are passing (its metre along the road), or null. */
	village: number | null;
	/** What is over the road here. */
	roof: Roof;
	/** It rains on this ride. */
	rain: boolean;
	/** Metres along the road to the nearest line a crowd stands at. */
	crowdM: number;
};

type Graph = {
	ctx: AudioContext;
	bus: GainNode;
	levels: Record<Bed, GainNode>;
	windBand: BiquadFilterNode;
	sources: AudioScheduledSourceNode[];
	noise: AudioBuffer;
};

let graph: Graph | null = null;
let music = false;
let started = false;
let gate = createGate();
let coasting = false;
let village: number | null = null;
let cowbellAt = 0;
let dripAt = 0;
let inTunnel = false;
/** Beds sounding as of the last moment heard. */
let beds = 0;

function build(): Graph | null {
	const cue = cueInput();
	if (!cue) return null;
	const { ctx } = cue;
	const noise = makeNoise(ctx);
	const bus = ctx.createGain();
	bus.gain.value = busLevel(music);
	bus.connect(cue.input);
	const sources: AudioScheduledSourceNode[] = [];
	const levels = {} as Record<Bed, GainNode>;
	let windBand: BiquadFilterNode | null = null;
	for (const [bed, b] of Object.entries(BEDS) as [Bed, (typeof BEDS)[Bed]][]) {
		const src = ctx.createBufferSource();
		src.buffer = noise;
		src.loop = true;
		const filter = ctx.createBiquadFilter();
		filter.type = b.type;
		filter.frequency.value = b.freq;
		filter.Q.value = b.q;
		// The swell rides the gain between 1 − 2·depth and 1.
		const swell = ctx.createGain();
		swell.gain.value = 1 - b.depth;
		const lfo = ctx.createOscillator();
		lfo.frequency.value = b.swell;
		const depth = ctx.createGain();
		depth.gain.value = b.depth;
		lfo.connect(depth);
		depth.connect(swell.gain);
		const level = ctx.createGain();
		level.gain.value = 0;
		src.connect(filter);
		filter.connect(swell);
		swell.connect(level);
		level.connect(bus);
		src.start();
		lfo.start();
		sources.push(src, lfo);
		levels[bed] = level;
		if (bed === 'wind') windBand = filter;
	}
	return { ctx, bus, levels, windBand: windBand!, sources, noise };
}

function shot(g: Graph, voices: readonly Envelope[], beds: number): void {
	const now = g.ctx.currentTime;
	if (!gate(now, beds, voices)) return;
	scheduleVoices(g.ctx, g.bus, voices, now + 0.01, 1, () => g.noise);
}

export const ambience = {
	/** The ride's moment: builds the beds once the ride has started, then follows it. */
	hear(h: Heard): void {
		if (!started) {
			if (h.counting || h.mps <= AMBIENCE.movingMps) return;
			started = true;
		}
		graph ??= build();
		const g = graph;
		if (!g) return;
		const now = g.ctx.currentTime;
		const levels = bedLevels(h.mps, h.beside, h);
		beds = 0;
		for (const bed of Object.keys(levels) as Bed[]) {
			glideTo(g.levels[bed].gain, levels[bed], now, AMBIENCE.fadeMs);
			if (levels[bed] > 0) beds++;
		}
		const speed = Math.min(
			1,
			(Math.max(0, h.mps) * 3.6) / AMBIENCE.windFullKmh,
		);
		const tunnel = h.roof === 'tunnel';
		glideTo(
			g.windBand.frequency,
			(WIND_BAND[0] + (WIND_BAND[1] - WIND_BAND[0]) * speed) *
				(tunnel ? WIND_IN_TUNNEL : 1),
			now,
			AMBIENCE.fadeMs,
		);

		const moving = h.mps > AMBIENCE.movingMps;
		const coast = moving && h.watts === 0;
		if (coast && !coasting) shot(g, SHOTS.freewheel, beds);
		coasting = coast;

		if (h.village !== null && h.village !== village)
			shot(g, SHOTS.church, beds);
		village = h.village;

		if (tunnel !== inTunnel && h.mps > AMBIENCE.whooshMps)
			shot(g, tunnel ? SHOTS.into : SHOTS.out, beds);
		inTunnel = tunnel;
		if (!tunnel) dripAt = 0;
		else if (!dripAt) dripAt = now + within(AMBIENCE.dripS);
		else if (now >= dripAt) {
			shot(g, SHOTS.drip, beds);
			dripAt = now + within(AMBIENCE.dripS);
		}

		const pasture =
			!tunnel &&
			h.beside.some(
				(b) =>
					b === Biome.Alpine ||
					(b === Biome.Meadow && h.ele > AMBIENCE.pastureM),
			);
		if (!pasture) cowbellAt = 0;
		else if (!cowbellAt) cowbellAt = now + within(AMBIENCE.cowbellS);
		else if (now >= cowbellAt) {
			shot(g, SHOTS.cowbells, beds);
			cowbellAt = now + within(AMBIENCE.cowbellS);
		}
	},
	/** A flock takes off beside you. */
	flock(): void {
		if (graph) shot(graph, SHOTS.flock, beds);
	},
	/** The world closed: the beds fade out and the graph goes. */
	stop(): void {
		const g = graph;
		graph = null;
		started = coasting = inTunnel = false;
		village = null;
		cowbellAt = dripAt = 0;
		gate = createGate();
		if (!g) return;
		const end = g.ctx.currentTime + AMBIENCE.fadeMs / 1000;
		glideTo(g.bus.gain, 0, g.ctx.currentTime, AMBIENCE.fadeMs);
		for (const s of g.sources) s.stop(end);
		g.sources[0].onended = () => g.bus.disconnect();
	},
};

const within = ([lo, hi]: readonly [number, number]) =>
	lo + Math.random() * (hi - lo);

/** The jukebox is playing to this rider: the ambience steps 12 dB down under it. */
export function setMusic(on: boolean): void {
	music = on;
	if (graph)
		glideTo(
			graph.bus.gain,
			busLevel(music),
			graph.ctx.currentTime,
			AMBIENCE.fadeMs,
		);
}
