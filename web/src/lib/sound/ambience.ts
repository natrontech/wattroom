import birds from '#lib/sound/recorded/birds.mp3';
import church from '#lib/sound/recorded/church.mp3';
import cowbell from '#lib/sound/recorded/cowbell.mp3';
import crowd from '#lib/sound/recorded/crowd.mp3';
import rain from '#lib/sound/recorded/rain.mp3';
import stream from '#lib/sound/recorded/stream.mp3';
import { Biome } from '#lib/world/biome.ts';
import type { Water } from '#lib/world/designed.ts';
import { cueInput } from '#lib/sound/cues.ts';
import { glideTo } from '#lib/sound/glide.ts';

/**
 * The ride's ambience (#3186): what sings, runs, falls or stands beside the
 * road. Every sound is a recording of the real thing (recorded/SOURCES.md),
 * fetched when the road first comes to it. Two rounds of sounds worked out by
 * code were heard as an engine humming, so there is no wind: recorded or not,
 * it is noise, and it never stops.
 *
 * It plays into the cue master, so it ducks under a voice with the cues and a
 * rider who turns those off hears none of it; its own fader, 3D world, sits
 * under that. Every number is docs/spec/world.md "Ambience" (defaults — tune
 * in alpha).
 */
export const AMBIENCE = {
	underMusicDb: -12,
	fadeMs: 1200,
	movingMps: 0.5,
	besideM: 25,
	brookM: 32,
	pastureM: 1300,
	villageM: 150,
	crowdM: 120,
	cowbellS: [60, 150],
	shotsApartS: 12,
} as const;

type Bed = 'birds' | 'stream' | 'rain' | 'crowd';
type Bell = 'church' | 'cowbell';

const FILES: Record<Bed | Bell, string> = {
	birds,
	stream,
	rain,
	crowd,
	church,
	cowbell,
};
/** How long a bed is before it comes round, s. Its file holds `LEAD_S` more of it at either end, so a decoder that starts a little late still loops on the sample. */
const LOOP_S: Record<Bed, number> = {
	birds: 42,
	stream: 22,
	rain: 22,
	crowd: 15,
};
const LEAD_S = 0.1;
/** Samples a second a recording is kept at: all a bird has, in two thirds of the memory. */
const RATE = 32_000;

/** How loud each is at its fullest, dB over its file (docs/spec/world.md). */
const FULL_DB: Record<Bed | Bell, number> = {
	birds: -14,
	stream: -14,
	rain: -14,
	crowd: -9,
	church: -14,
	cowbell: -15,
};

/** What the road runs under: a tunnel's tube, a gallery open on the valley's side, or the sky. */
export type Roof = 'tunnel' | 'gallery' | null;

export const fromDb = (db: number) => 10 ** (db / 20);
export const fullOf = (bed: Bed) => fromDb(FULL_DB[bed]);

/** Where each bed sits, with what is beside, over and ahead of you. A tunnel shuts all of it out but its own crowd; a gallery keeps half. */
export function bedLevels({
	roof,
	rain,
	birds,
	brook,
	crowdM,
}: Pick<Heard, 'roof' | 'rain' | 'birds' | 'brook' | 'crowdM'>): Record<
	Bed,
	number
> {
	const open = roof === 'tunnel' ? 0 : roof === 'gallery' ? 0.5 : 1;
	return {
		birds: birds && !rain ? open * fullOf('birds') : 0,
		stream: open * fullOf('stream') * Math.min(1, Math.max(0, brook)),
		rain: rain ? open * fullOf('rain') : 0,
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

/** What the ride tells the ambience, a few times a second. */
export type Heard = {
	/** The count-in is running. */
	counting: boolean;
	mps: number;
	/** The land 25 m either side of the road. */
	beside: readonly (Biome | null)[];
	/** Birds sing: by day, and not in the snow. */
	birds: boolean;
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
	beds: Partial<
		Record<Bed, { level: GainNode; source: AudioScheduledSourceNode }>
	>;
};

let graph: Graph | null = null;
let music = false;
let world = 0.5;
let started = false;
let village: number | null = null;
let cowbellAt = 0;

/** What this ride has fetched, 30 MB if it meets all of it, and gone with it. Null did not load: that one is silent until the next ride. */
const kept = new Map<Bed | Bell, Promise<AudioBuffer | null>>();
function recorded(name: Bed | Bell): Promise<AudioBuffer | null> {
	let sound = kept.get(name);
	if (!sound) {
		sound = fetch(FILES[name])
			.then((file) => file.arrayBuffer())
			.then((file) => new OfflineAudioContext(2, 1, RATE).decodeAudioData(file))
			.catch((err) => {
				console.warn(`ambience: ${name} did not load`, err);
				return null;
			});
		kept.set(name, sound);
	}
	return sound;
}

function build(): Graph | null {
	const cue = cueInput();
	if (!cue) return null;
	const bus = cue.ctx.createGain();
	bus.gain.value = busLevel(music, world);
	bus.connect(cue.input);
	return { ctx: cue.ctx, bus, beds: {} };
}

/** A bed, playing at nothing until the next look tells it its level. */
async function playBed(g: Graph, bed: Bed): Promise<void> {
	const sound = await recorded(bed);
	// The ride may have ended, or an earlier look may have been here first.
	if (!sound || graph !== g || g.beds[bed]) return;
	const level = g.ctx.createGain();
	level.gain.value = 0;
	level.connect(g.bus);
	const source = g.ctx.createBufferSource();
	source.buffer = sound;
	source.loop = true;
	source.loopStart = LEAD_S;
	source.loopEnd = LEAD_S + LOOP_S[bed];
	source.connect(level);
	source.start(0, LEAD_S + Math.random() * LOOP_S[bed]);
	g.beds[bed] = { level, source };
}

/** The last bell struck, and when. */
let rang: { level: AudioParam; at: number } | null = null;

/** A bell, unless one rang a moment ago. */
async function ring(g: Graph, bell: Bell): Promise<void> {
	const sound = await recorded(bell);
	const now = g.ctx.currentTime;
	if (!sound || graph !== g) return;
	if (rang && now - rang.at < AMBIENCE.shotsApartS) return;
	const source = g.ctx.createBufferSource();
	source.buffer = sound;
	const level = g.ctx.createGain();
	level.gain.value = fromDb(FULL_DB[bell]);
	source.connect(level);
	level.connect(g.bus);
	source.start();
	rang = { level: level.gain, at: now };
}

export const ambience = {
	/** Opens the sound while the world is still being built, so the count-in's first tick is on time. */
	prepare(): void {
		if (world > 0 && cueInput()) void recorded('birds');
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
		const levels = bedLevels(h);
		for (const bed of Object.keys(levels) as Bed[]) {
			const playing = g.beds[bed];
			if (playing)
				glideTo(playing.level.gain, levels[bed], now, AMBIENCE.fadeMs);
			else if (levels[bed] > 0) void playBed(g, bed);
		}

		const tunnel = h.roof === 'tunnel';
		if (h.village !== null && h.village !== village && !tunnel)
			void ring(g, 'church');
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
			void ring(g, 'cowbell');
			cowbellAt = now + within(AMBIENCE.cowbellS);
		}
	},
	/** One bell, for a rider setting the fader: the one before it is hushed, or ten steps of a key are ten bells. */
	sample(): void {
		graph ??= build();
		if (!graph) return;
		if (rang) glideTo(rang.level, 0, graph.ctx.currentTime, 60);
		rang = null;
		void ring(graph, 'church');
	},
	/** The world closed: what plays fades out and the graph goes. */
	stop(): void {
		const g = graph;
		graph = null;
		started = false;
		village = null;
		cowbellAt = 0;
		rang = null;
		kept.clear();
		if (!g) return;
		const end = g.ctx.currentTime + AMBIENCE.fadeMs / 1000;
		glideTo(g.bus.gain, 0, g.ctx.currentTime, AMBIENCE.fadeMs);
		for (const bed of Object.values(g.beds)) bed.source.stop(end);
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
