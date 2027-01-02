import { ducking, onDuck } from '#lib/sound/duck.ts';
import { DUCK_ATTACK_MS, DUCK_DEFAULT } from '#lib/sound/ducking.ts';
import { CUES, type CueId } from '#lib/sound/cue-catalogue.ts';
import { makeLimiter, onset } from '#lib/sound/cue-graph.ts';
import { glideTo } from '#lib/sound/glide.ts';
import { hear } from '#lib/sound/heard.svelte.ts';

/**
 * Session sound design (WATTROOM.md feel layer, #33): the engine. One
 * AudioContext, the master under the mixer's volume and the duck, and `play`.
 * What there is to play is the catalogue in cue-catalogue.ts, one recording
 * each (pack/SOURCES.md).
 */

/** `no-inline`: the content policy lets the page fetch files, never data: URLs. */
const PACK = import.meta.glob<string>('./pack/*.mp3', {
	eager: true,
	query: '?url&no-inline',
	import: 'default',
});
const IDS = Object.keys(CUES) as CueId[];

let ctx: AudioContext | undefined;
let master: GainNode | undefined;
/** Shared with the soundboard (#877) — see `bus()`. */
let limiter: AudioNode | undefined;
/** The pack's files as they came, and the ones played so far, decoded: all of it decoded is 30 MB. */
const files = new Map<CueId, Promise<ArrayBuffer>>();
const takes = new Map<CueId, Promise<{ buffer: AudioBuffer; from: number }>>();
/** A sound this late is about something past: it stays silent. */
const LATE_MS = 800;
/** The same recording twice within this is one event heard twice, and rings hollow. */
const TWICE_MS = 60;
const last = new Map<CueId, number>();
/** The big ones take turns: a medal waits for the finish's last chord, it never lands on it. */
const IN_TURN: ReadonlySet<CueId> = new Set([
	'finish',
	'podium',
	'medal',
	'level-up',
]);
let stageFree = 0;
/** Heard over and over: a hair faster or slower each time, as no two real ones are alike. */
const VARIED: ReadonlySet<CueId> = new Set([
	'shift-up',
	'shift-down',
	'cheer',
	'cowbell',
	'pass',
	'swish',
]);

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

function file(id: CueId): Promise<ArrayBuffer> {
	let got = files.get(id);
	if (!got) {
		got = fetch(PACK[`./pack/${id}.mp3`]).then((res) => {
			if (!res.ok) throw new Error(`${id}: ${res.status}`);
			return res.arrayBuffer();
		});
		files.set(id, got);
		// One that failed is asked for again by the next sound that wants it.
		got.catch(() => files.delete(id));
	}
	return got;
}

function take(context: AudioContext, id: CueId) {
	let got = takes.get(id);
	if (!got) {
		got = file(id)
			.then((bytes) => context.decodeAudioData(bytes))
			.then((buffer) => ({ buffer, from: onset(buffer) }));
		takes.set(id, got);
		got.catch(() => {
			takes.delete(id);
			files.delete(id);
		});
	}
	return got;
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
		// All of them (1.3 MB) behind the one being played: the sound that says
		// the connection dropped has to be here before it does.
		setTimeout(() => IDS.forEach((id) => void file(id).catch(() => {})));
	}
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
 * same limiter, because an airhorn and a sprint landing in the same second is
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
	inMs?: number;
	pan?: number;
	/** What happened, in words, for the caption (heard.svelte.ts); else the cue's name. */
	say?: string;
}

/** Past this a cue is in one ear, which reads as a broken headphone, not a place. */
export const PAN_LIMIT = 0.8;

export function play(
	id: CueId,
	{ inMs = 0, pan = 0, say }: CueTiming = {},
): void {
	// debug-level so sound issues are diagnosable without ears on the machine
	console.debug('[cue]', id, say ?? '');
	// A cue nobody can hear opens nothing: making the AudioContext costs a
	// muted rider 88 ms in the task that enters a voice channel. Nor does it
	// get a caption, which for silence is noise.
	if (muted || volume === 0) return;
	const audio = ensure();
	if (!audio) return;
	hear(id, say);
	const asked = performance.now();
	if (asked - (last.get(id) ?? -Infinity) < TWICE_MS) return;
	last.set(id, asked);
	const { ctx: context, master: out } = audio;
	const at = context.currentTime + Math.max(0, inMs) / 1000 + 0.01;
	// A context no gesture has opened yet keeps its sounds waiting: without the
	// wait here, a page full of them went off together on the first tap.
	const open = context.state === 'running' ? null : context.resume();
	Promise.all([take(context, id), open]).then(
		([{ buffer, from }]) => {
			if (performance.now() - asked > Math.max(0, inMs) + LATE_MS) return;
			let start = Math.max(at, context.currentTime);
			if (IN_TURN.has(id)) {
				start = Math.max(start, stageFree);
				stageFree = start + buffer.duration;
			}
			// A panner per cue, not one on the bus: two cues overlapping from
			// different sides would otherwise drag each other to the last one's.
			const side = context.createStereoPanner();
			side.pan.value = Math.min(PAN_LIMIT, Math.max(-PAN_LIMIT, pan));
			side.connect(out);
			const source = context.createBufferSource();
			source.buffer = buffer;
			if (VARIED.has(id))
				source.playbackRate.value = 0.97 + 0.06 * Math.random();
			source.connect(side);
			source.start(start, from);
		},
		(err) => console.warn('[cue]', id, 'did not play', err),
	);
}

/** One of the 3-2-1 into a start. `go` is its zero. */
export function playCountdownTick(secondsLeft: number): void {
	play(`count-${secondsLeft as 1 | 2 | 3}`);
}

/** One of the 3-2-1 before a harder block. `harder` is its zero. */
export function playLeadInTick(secondsLeft: number): void {
	play(`lead-${secondsLeft as 1 | 2 | 3}`);
}
