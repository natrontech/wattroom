import { setWorld } from '#lib/sound/ambience.ts';
import { setDuckLevel, setVolume as setCueVolume } from '#lib/sound/cues.ts';
import { DUCK_DEFAULT } from '#lib/sound/ducking.ts';
import { mixerStorage } from '#lib/sound/mixer-storage.ts';

/**
 * The mix has one owner (#179, #152): music, cues, and each rider's voice
 * set here, applied by their outputs. Ducking still happens ON TOP of the
 * music level — the mixer sets the ceiling, the ducker dips under it.
 * Per-device, persisted: a mix is ears, not account state.
 */

/** A rider's fader, 0–2 — above 1 is the "make them louder" ask (#463). */
const RIDER_GAIN_MAX = 2;

function load(): {
	music: number;
	cues: number;
	world: number;
	board: number;
	share: number;
	duck: number;
	duckSelf: boolean;
	riders: Record<string, number>;
} {
	try {
		const raw = JSON.parse(mixerStorage.read() ?? '{}');
		const riders: Record<string, number> = {};
		for (const [id, gain] of Object.entries(raw.riders ?? {})) {
			// Unity is the default, so an entry AT unity is a leftover, not a
			// mix — and junk falls back to unity, which is the same thing.
			const g = clamp(gain, 0, RIDER_GAIN_MAX, 1);
			if (g === 1) continue;
			riders[id] = g;
		}
		return {
			music: clamp(raw.music, 0, 100, 70),
			cues: clamp(raw.cues, 0, 1, 0.7),
			world: clamp(raw.world, 0, 1, 0.5),
			board: clamp(raw.board, 0, 1, 0.7),
			share: clamp(raw.share, 0, 1, 1),
			duck: clamp(raw.duck, 0, 1, DUCK_DEFAULT),
			duckSelf: raw.duckSelf === true,
			riders,
		};
	} catch {
		return {
			music: 70,
			cues: 0.7,
			world: 0.5,
			board: 0.7,
			share: 1,
			duck: DUCK_DEFAULT,
			duckSelf: false,
			riders: {},
		};
	}
}

function clamp(v: unknown, lo: number, hi: number, fallback: number): number {
	return typeof v === 'number' && v >= lo && v <= hi ? v : fallback;
}

let music = $state(70);
let cues = $state(0.7);
/**
 * What a ride's 3D world sounds like, 0–1: its birds, water and bells. Under
 * the cues fader, which silences both, and its own because a rider who is
 * tired of the birds still wants the countdown.
 */
let world = $state(0.5);
/**
 * The soundboard's level (#877, ADR-0033), 0–1. Its OWN channel, never the
 * cues fader: a quiet ride must not silence the board, and turning the board
 * down must not cost the rider their countdown.
 */
let board = $state(0.7);
/**
 * Somebody else's computer, coming through the voice channel (#1124,
 * ADR-0037). Its own fader because ADR-0011 says every audible source gets
 * one — and 1 by default, because a rider who started a share meant everyone
 * to hear it. It ducks under voice like the jukebox; this is the ceiling
 * that dip sits under.
 */
let share = $state(1);
let duck = $state(DUCK_DEFAULT);
let duckSelf = $state(false);
let riders = $state<Record<string, number>>({});
/**
 * Stepped out (#706, #875): everything the voice channel plays goes quiet on
 * this device — voices, music, cues — because a rider who is not there is not
 * there to turn it down. The faders keep their values, so coming back
 * restores the mix they set and never a default. Not persisted: away is
 * where the rider is, not how they like the mix.
 */
let muted = $state(false);
const initial = load();
music = initial.music;
cues = initial.cues;
world = initial.world;
board = initial.board;
share = initial.share;
duck = initial.duck;
duckSelf = initial.duckSelf;
riders = initial.riders;
setCueVolume(cues);
setWorld(world);
setDuckLevel(duck);

function persist() {
	mixerStorage.write(
		JSON.stringify({
			music,
			cues,
			world,
			board,
			share,
			duck,
			duckSelf,
			riders,
		}),
	);
}

export const mixer = {
	/** Jukebox ceiling, 0–100 (the YouTube player's scale). */
	get music() {
		return music;
	},
	setMusic(v: number) {
		music = Math.min(100, Math.max(0, Math.round(v)));
		persist();
	},
	/** Cue mixer level, 0–1. */
	get cues() {
		return cues;
	},
	setCues(v: number) {
		cues = Math.min(1, Math.max(0, v));
		setCueVolume(muted ? 0 : cues);
		persist();
	},
	/** The 3D world's own sounds, 0–1 — see the note on the state above. */
	get world() {
		return world;
	},
	setWorld(v: number) {
		world = Math.min(1, Math.max(0, v));
		setWorld(world);
		persist();
	},
	/** Soundboard level, 0–1 — see the note on the state above. */
	get board() {
		return board;
	},
	setBoard(v: number) {
		board = Math.min(1, Math.max(0, v));
		persist();
	},
	/** Shared computer audio, 0–1 — see the note on the state above. */
	get share() {
		return share;
	},
	setShare(v: number) {
		share = Math.min(1, Math.max(0, v));
		persist();
	},
	/** Silent while the rider is away — the outputs each read this. */
	get muted() {
		return muted;
	},
	setMuted(on: boolean) {
		muted = on;
		setCueVolume(on ? 0 : cues);
	},
	/**
	 * How far music and cues dip while someone is speaking (#280), 0–1:
	 * 0 silences them under a voice, 1 turns ducking off. One knob for both,
	 * because "how hard does it duck" is one question to a rider.
	 */
	get duck() {
		return duck;
	},
	setDuck(v: number) {
		duck = Math.min(1, Math.max(0, v));
		setDuckLevel(duck);
		persist();
	},
	/**
	 * Whether your own voice ducks the mix too (#867). Off: the music and the
	 * cues dip for other riders only, which is what the app has always done —
	 * hearing the mix drop every time you open your mouth is a taste, and a
	 * coach talking over a set is the one who has it.
	 */
	get duckSelf() {
		return duckSelf;
	},
	setDuckSelf(on: boolean) {
		duckSelf = on;
		persist();
	},
	/** Per-rider voice gain, 0–2; 1 (unity) for anyone never adjusted. */
	riderGain(id: string): number {
		return riders[id] ?? 1;
	},
	/** Unity is the default, so setting a rider back to 1 forgets them. */
	setRiderGain(id: string, v: number) {
		const gain = Math.min(RIDER_GAIN_MAX, Math.max(0, v));
		const nextRiders = { ...riders };
		if (gain === 1) delete nextRiders[id];
		else nextRiders[id] = gain;
		riders = nextRiders;
		persist();
	},
};
