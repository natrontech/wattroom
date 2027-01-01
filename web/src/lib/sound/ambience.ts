import { Biome } from '#lib/world/biome.ts';
import type { Water } from '#lib/world/designed.ts';
import {
	bellOf,
	bufferOf,
	makerOf,
	playBed,
	type Bed,
	type Bell,
	type Playing,
} from '#lib/sound/ambience-graph.ts';
import { cueInput } from '#lib/sound/cues.ts';
import { glideTo } from '#lib/sound/glide.ts';

/**
 * The ride's ambience (#3186): the air you ride through and what runs, falls
 * or stands beside the road. It plays into the cue master, so it ducks under
 * a voice with the cues and a rider who turns those off hears none of it;
 * its own fader, 3D world, sits under that. What it is made of is
 * ambience-graph.ts; every number is docs/spec/world.md "Ambience" (defaults
 * — tune in alpha).
 */
export const AMBIENCE = {
	underMusicDb: -12,
	fadeMs: 1200,
	windFullKmh: 50,
	movingMps: 0.5,
	besideM: 25,
	brookM: 32,
	pastureM: 1300,
	villageM: 150,
	crowdM: 120,
	cowbellS: [40, 110],
	shotsApartS: 8,
} as const;

/** How loud each is at its fullest, dB: set by measure to sit near −45 LUFS at the faders' own defaults, a crowd at its line 7 over that (docs/spec/world.md). */
const FULL_DB: Record<Bed | Bell, number> = {
	wind: -31,
	stream: -41,
	rain: -36,
	tunnel: -35,
	crowd: -32,
	church: -24,
	cowbell: -28,
};

/** What the road runs under: a tunnel's tube, a gallery open on the valley's side, or the sky. */
export type Roof = 'tunnel' | 'gallery' | null;

export const fromDb = (db: number) => 10 ** (db / 20);
export const fullOf = (bed: Bed) => fromDb(FULL_DB[bed]);

/** Where each bed sits at this speed, with what is beside, over and ahead of you. */
export function bedLevels(
	mps: number,
	{
		roof = null,
		rain = false,
		crowdM = Infinity,
		brook = 0,
	}: { roof?: Roof; rain?: boolean; crowdM?: number; brook?: number } = {},
): Record<Bed, number> {
	const kmh = Math.max(0, mps) * 3.6;
	const open = roof === 'tunnel' ? 0 : 1;
	return {
		// #4368's in-the-wheel drop (docs/spec/races.md "Drafting": −4 dB, its
		// band × 0.8 at ≥ 20 % shelter) lands on this gain and on WIND_HZ.
		wind: fullOf('wind') * Math.min(1, kmh / AMBIENCE.windFullKmh) ** 2,
		stream: open * fullOf('stream') * Math.min(1, Math.max(0, brook)),
		// Under a gallery's roof half of it is kept off you; in a tunnel there is none.
		rain: rain ? open * fullOf('rain') * (roof ? 0.5 : 1) : 0,
		tunnel: roof ? fullOf('tunnel') * (roof === 'gallery' ? 0.4 : 1) : 0,
		// The people at a line, louder the nearer it is: heard before they are seen.
		crowd: fullOf('crowd') * Math.max(0, 1 - crowdM / AMBIENCE.crowdM) ** 2,
	};
}

/** How much running water is heard at (x, z): 1 over it where it falls, a third of that where it runs level, nothing 32 m off its bank. A lake lies still. */
export function brookAt(waters: readonly Water[], x: number, z: number) {
	let heard = 0;
	for (const { run, outline } of waters) {
		if (!run) continue;
		run.foam.forEach((foam, i) => {
			// Across it, from one bank to the other.
			const [a, b] = [outline[i], outline[outline.length - 1 - i]];
			const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
			const t = ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1);
			const at = Math.min(1, Math.max(0, t));
			const off = Math.hypot(a[0] + dx * at - x, a[1] + dz * at - z);
			const near = 1 - off / AMBIENCE.brookM;
			if (near > 0)
				heard = Math.max(heard, near * (0.35 + 0.65 * Math.min(1, foam)));
		});
	}
	return heard;
}

/** The ambience's level against the cue master: its fader's, 12 dB down while the jukebox plays. */
export const busLevel = (music: boolean, world: number) =>
	world * (music ? fromDb(AMBIENCE.underMusicDb) : 1);

/** How high the wind reaches, Hz: standing, and at full speed. In a tunnel a little over half of it: the tube holds the rush down. */
const WIND_HZ = [260, 620] as const;
const WIND_IN_TUNNEL = 0.55;

/** What the ride tells the ambience, a few times a second. */
export type Heard = {
	/** The count-in is running. */
	counting: boolean;
	mps: number;
	/** The land 25 m either side of the road. */
	beside: readonly (Biome | null)[];
	/** How much running water is heard, 0–1 (brookAt). */
	brook: number;
	/** The road's height under you, m. */
	ele: number;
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
	/** Each from the first moment it is heard. */
	beds: Partial<Record<Bed, Playing>>;
};

let graph: Graph | null = null;
let music = false;
let world = 0.5;
let started = false;
let village: number | null = null;
let cowbellAt = 0;

/** What is worked out once and kept, 5 MB of it: a noise, a brook, a crowd, two bells. */
const kept = new Map<unknown, AudioBuffer>();
function keep(key: unknown, make: () => AudioBuffer): AudioBuffer {
	let sound = kept.get(key);
	if (!sound) kept.set(key, (sound = make()));
	return sound;
}
const noiseFor = (ctx: BaseAudioContext, bed: Bed) =>
	keep(makerOf(bed), () => bufferOf(ctx, makerOf(bed), Math.random));
const bellFor = (ctx: BaseAudioContext, bell: Bell) =>
	keep(bell, () => bellOf(ctx, bell, Math.random));

function build(): Graph | null {
	const cue = cueInput();
	if (!cue) return null;
	const bus = cue.ctx.createGain();
	bus.gain.value = busLevel(music, world);
	bus.connect(cue.input);
	return { ctx: cue.ctx, bus, beds: {} };
}

/** The last bell struck, and when. */
let rang: { level: AudioParam; at: number } | null = null;

/** A bell, unless one rang a moment ago. */
function ring(g: Graph, bell: Bell): void {
	const now = g.ctx.currentTime;
	if (rang && now - rang.at < AMBIENCE.shotsApartS) return;
	const source = g.ctx.createBufferSource();
	source.buffer = bellFor(g.ctx, bell);
	const level = g.ctx.createGain();
	level.gain.value = fromDb(FULL_DB[bell]);
	source.connect(level);
	level.connect(g.bus);
	source.start();
	rang = { level: level.gain, at: now };
}

export const ambience = {
	/** Works the sounds out while the world is still being built: a fifth of a second nobody should ride through. */
	prepare(): void {
		const ctx = world > 0 && cueInput()?.ctx;
		if (!ctx) return;
		for (const bed of ['wind', 'stream', 'crowd'] as const) noiseFor(ctx, bed);
		for (const bell of ['church', 'cowbell'] as const) bellFor(ctx, bell);
	},
	/** The ride's moment: starts once the ride has, then follows it. */
	hear(h: Heard): void {
		if (!started) {
			if (h.counting || h.mps <= AMBIENCE.movingMps) return;
			started = true;
			// Where a ride sets off is not a village it passes.
			village = h.village;
		}
		if (!graph && world === 0) return;
		graph ??= build();
		const g = graph;
		if (!g) return;
		const now = g.ctx.currentTime;
		const levels = bedLevels(h.mps, h);
		for (const bed of Object.keys(levels) as Bed[]) {
			if (levels[bed] > 0)
				g.beds[bed] ??= playBed(g.ctx, bed, noiseFor(g.ctx, bed), g.bus);
			const level = g.beds[bed]?.level.gain;
			if (level) glideTo(level, levels[bed], now, AMBIENCE.fadeMs);
		}
		const tunnel = h.roof === 'tunnel';
		if (g.beds.wind) {
			const speed = Math.min(
				1,
				(Math.max(0, h.mps) * 3.6) / AMBIENCE.windFullKmh,
			);
			glideTo(
				g.beds.wind.top.frequency,
				(WIND_HZ[0] + (WIND_HZ[1] - WIND_HZ[0]) * speed) *
					(tunnel ? WIND_IN_TUNNEL : 1),
				now,
				AMBIENCE.fadeMs,
			);
		}

		if (h.village !== null && h.village !== village && !tunnel)
			ring(g, 'church');
		village = h.village;

		const pasture =
			!tunnel &&
			h.beside.some(
				(b) =>
					b === Biome.Alpine ||
					(b === Biome.Meadow && h.ele > AMBIENCE.pastureM),
			);
		if (!pasture) cowbellAt = 0;
		else if (!cowbellAt) cowbellAt = now + within(AMBIENCE.cowbellS) / 2;
		else if (now >= cowbellAt) {
			ring(g, 'cowbell');
			cowbellAt = now + within(AMBIENCE.cowbellS);
		}
	},
	/** One bell, for a rider setting the fader: the one before it is hushed, or ten steps of a key are ten bells. */
	sample(): void {
		graph ??= build();
		if (!graph) return;
		if (rang) glideTo(rang.level, 0, graph.ctx.currentTime, 60);
		rang = null;
		ring(graph, 'church');
	},
	/** The world closed: what plays fades out and the graph goes. */
	stop(): void {
		const g = graph;
		graph = null;
		started = false;
		village = null;
		cowbellAt = 0;
		rang = null;
		if (!g) return;
		const end = g.ctx.currentTime + AMBIENCE.fadeMs / 1000;
		glideTo(g.bus.gain, 0, g.ctx.currentTime, AMBIENCE.fadeMs);
		for (const bed of Object.values(g.beds))
			for (const s of bed.sources) s.stop(end);
		setTimeout(() => g.bus.disconnect(), AMBIENCE.fadeMs + 100);
	},
};

const within = ([lo, hi]: readonly [number, number]) =>
	lo + Math.random() * (hi - lo);

function settle(ms: number): void {
	if (graph)
		glideTo(graph.bus.gain, busLevel(music, world), graph.ctx.currentTime, ms);
}

/** The jukebox is playing to this rider: the ambience steps 12 dB down under it. */
export function setMusic(on: boolean): void {
	music = on;
	settle(AMBIENCE.fadeMs);
}

/** The 3D world fader, 0–1 (mixer.svelte.ts). */
export function setWorld(level: number): void {
	world = Math.min(1, Math.max(0, level));
	settle(60);
}
