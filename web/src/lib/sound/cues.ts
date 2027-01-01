import { ducking, onDuck } from '#lib/sound/duck.ts';
import { DUCK_ATTACK_MS, DUCK_DEFAULT } from '#lib/sound/ducking.ts';
import { CUES, type CueId } from '#lib/sound/cue-catalogue.ts';
import { makeLimiter, scheduleVoices } from '#lib/sound/cue-graph.ts';
import { glideTo } from '#lib/sound/glide.ts';
import { hear } from '#lib/sound/heard.svelte.ts';
import instruments from '#lib/sound/recorded/instruments.flac';

/**
 * Session sound design (WATTROOM.md feel layer, #33).
 *
 * Tunes as data, played on recorded instruments (recorded/SOURCES.md): one
 * 130 KB file, fetched when the first sound is asked for.
 *
 * This is the engine: one AudioContext, the master under the mixer's
 * volume and the duck, and `play`. What each cue sounds like is the
 * catalogue in cue-catalogue.ts.
 */

let ctx: AudioContext | undefined;
let master: GainNode | undefined;
/** Shared with the soundboard (#877) — see `bus()`. */
let limiter: AudioNode | undefined;
/** The instruments, once they are here. */
let takes: AudioBuffer | null = null;
let loading: Promise<void> | undefined;
/** The longest a first cue waits for them before it plays as a plain tone. */
const TAKES_WAIT_MS = 400;

/** Volume the cues sit at. They are mixed *under* voice — this is not the headroom. */
let volume = 0.7;
let muted = false;
/** Multiplier applied while someone is speaking, so cues never talk over a person. */
let duck = 1;
/** How hard that dip goes — the mixer's knob (#280); 1 = no ducking at all. */
let duckLevel = DUCK_DEFAULT;

/** Where the master belongs right now; every setter converges on it. */
function level(): number {
	return muted ? 0 : volume * duck;
}

/**
 * Moves the master to `level()` over `ms` — 0 acts now, the way a fader must
 * (audit #219). Ducking glides (#675): a cue already sounding when someone
 * starts talking used to take a step in gain, an audible click on the very
 * bus the limiter is there to keep clean, and another one coming back.
 */
function settle(ms: number): void {
	if (!master || !ctx) return;
	if (ms === 0) master.gain.setValueAtTime(level(), ctx.currentTime);
	else glideTo(master.gain, level(), ctx.currentTime, ms);
}

/**
 * The gestures a browser lets a suspended context resume in (#1681, #3022).
 *
 * `pointerdown` was a desk's list. A touch's pointerdown is not a user
 * activation — the HTML standard counts a touch when it lifts, at
 * `pointerup` and `touchend` — so on a phone every tap went by and the
 * context stayed shut: the roadside's whole audience heard nothing. Nothing
 * listened for a KEY either, which is the board's whole pitch: hitting a pad
 * without looking.
 */
export const GESTURES = [
	'pointerdown',
	'pointerup',
	'touchend',
	'keydown',
] as const;

/**
 * Resume a context the browser started suspended. Registered on the first
 * gesture of any kind above and removed once it takes.
 *
 * `ensure` already asks on every play, but a refused `resume()` is never
 * retried — and the ask arrives a tick after the press, inside a WebSocket
 * message rather than the gesture. So a rider who had not happened to make
 * the right gesture heard nothing — their own clip or anyone else's.
 */
function unlock(): void {
	if (!ctx) return;
	if (ctx.state !== 'running') {
		void ctx.resume();
		return;
	}
	for (const gesture of GESTURES) document.removeEventListener(gesture, unlock);
}

async function load(context: AudioContext): Promise<void> {
	try {
		const file = await (await fetch(instruments)).arrayBuffer();
		takes = await context.decodeAudioData(file);
	} catch (err) {
		console.warn('cues: the instruments did not load', err);
	}
	loading = undefined;
}

function ensure(): { ctx: AudioContext; master: GainNode } | null {
	if (typeof window === 'undefined') return null;
	if (!ctx) {
		ctx = new AudioContext();
		// Only once something has asked for sound: a page that never makes one
		// gets no listeners and no context to resume.
		for (const gesture of GESTURES) document.addEventListener(gesture, unlock);
		master = ctx.createGain();
		limiter = makeLimiter(ctx, ctx.destination);
		master.connect(limiter);
		master.gain.value = level();
	}
	// One that failed is asked for again by the next sound.
	if (!takes) loading ??= load(ctx);
	// Browsers start the context suspended until a user gesture; every play attempt retries.
	// An iPhone stops it as `interrupted` after a phone call.
	if (ctx.state !== 'running') void ctx.resume().catch(() => {});
	return { ctx, master: master! };
}

/**
 * Open the cue bus from inside a tap that wants to hear its own answer — the
 * roadside deck, whose cowbell comes back a tick later (#3022). The context
 * is made and resumed inside the gesture, the one moment a phone allows it,
 * rather than waiting for a sound to ask and the NEXT tap to let it out.
 */
export function unlockCues(): void {
	ensure();
}

/**
 * The bus a channel other than the cues plugs into (#877, ADR-0033). The
 * soundboard needs a fader of its own, never the cue fader — but it wants the
 * same limiter, because an airhorn and a klaxon landing in the same second is
 * exactly the pileup that limiter exists for. One context, two channels.
 */
export function bus(): { ctx: AudioContext; input: AudioNode } | null {
	const audio = ensure();
	if (!audio || !limiter) return null;
	return { ctx: audio.ctx, input: limiter };
}

/**
 * The cue master itself (#3186): what plays into it sits under the cue fader
 * and ducks under a voice with the cues — the ride's ambience, whose own
 * fader, 3D world, sits under this one.
 */
export function cueInput(): { ctx: AudioContext; input: AudioNode } | null {
	const audio = ensure();
	return audio && { ctx: audio.ctx, input: audio.master };
}

export function setVolume(next: number): void {
	volume = Math.min(1, Math.max(0, next));
	settle(0);
}

export function setMuted(next: boolean): void {
	muted = next;
	settle(0);
}

/**
 * Ride-critical cues still get through; this only pulls them down under a
 * voice. The attack, the hold and the release are the duck controller's
 * (`duck.ts`, #988) — this only applies what it is told, at the moment the
 * jukebox is told the same thing, so a rider hears one duck rather than two
 * a few tens of milliseconds apart.
 */
onDuck(({ down, ms }) => {
	duck = down ? duckLevel : 1;
	settle(ms);
});

/**
 * Duck depth, 0 (silence under a voice) … 1 (never duck). Mixer-owned. A knob
 * turned mid-duck re-aims the dip without touching a release already waiting.
 */
export function setDuckLevel(next: number): void {
	duckLevel = Math.min(1, Math.max(0, next));
	if (ducking()) {
		duck = duckLevel;
		settle(DUCK_ATTACK_MS);
	}
}

/**
 * When and where a cue sounds (#3209). `inMs` puts it on the audio clock that
 * far ahead, so a sound lands on the frame its motion hits rather than
 * whenever the call happened to run — audio may trail a visual hit by 40 ms
 * and lead it by 20. `pan` puts it on a side, -1 left to 1 right.
 */
export interface CueTiming {
	semitones?: number;
	inMs?: number;
	pan?: number;
	/** What happened, in words, for the caption (heard.svelte.ts); else the cue's name. */
	say?: string;
}

/** Past this a cue is in one ear, which reads as a broken headphone, not a place. */
export const PAN_LIMIT = 0.8;

export function play(
	id: CueId,
	{ semitones = 0, inMs = 0, pan = 0, say }: CueTiming = {},
): void {
	// debug-level so sound issues are diagnosable without ears on the machine
	console.debug('[cue]', id, semitones || '', say ?? '');
	// A cue nobody can hear opens nothing: making the AudioContext costs a
	// muted rider 88 ms in the task that enters a voice channel. Nor does it
	// get a caption, which for silence is noise.
	if (muted || volume === 0) return;
	const audio = ensure();
	if (!audio) return;
	hear(id, say);
	const { ctx: context, master: out } = audio;
	const at = context.currentTime + Math.max(0, inMs) / 1000 + 0.01;
	const shift = Math.pow(2, semitones / 12);
	// A panner per cue, not one on the bus: two cues overlapping from
	// different sides would otherwise drag each other to the last one's.
	const side = context.createStereoPanner();
	side.pan.value = Math.min(PAN_LIMIT, Math.max(-PAN_LIMIT, pan));
	side.connect(out);

	const sound = () =>
		scheduleVoices(
			context,
			side,
			CUES[id].voices,
			Math.max(at, context.currentTime),
			shift,
			takes,
		);
	if (takes || !loading) sound();
	else
		void Promise.race([
			loading,
			new Promise((done) => setTimeout(done, TAKES_WAIT_MS)),
		]).then(sound);
}

/** 3-2-1 rise up the minor triad so each tick tells you how many are left; 'go' resolves above them. */
const TICK_STEPS: Record<number, number> = { 3: 0, 2: 3, 1: 7 };

export function playCountdownTick(secondsLeft: number): void {
	play('countdown', { semitones: TICK_STEPS[secondsLeft] ?? 0 });
}

/** The 3-2-1 before a harder block: the same rise, in the block tone's voice. */
export function playLeadInTick(secondsLeft: number): void {
	play('lead-in', { semitones: TICK_STEPS[secondsLeft] ?? 0 });
}

/** The full 3-2-1-go sequence, at real cadence. */
export function playCountdown(): void {
	playCountdownTick(3);
	setTimeout(() => playCountdownTick(2), 1000);
	setTimeout(() => playCountdownTick(1), 2000);
	setTimeout(() => play('go'), 3000);
}
