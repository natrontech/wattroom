/**
 * The gate's dynamics (#514) — when it opens, when it closes, and how fast it
 * gets there. Split from the chain that applies it so the decision is table
 * tested; `gate-scale.ts` owns the axis these numbers live on.
 *
 * The gate is deliberately asymmetric. Opening late clips the first word of a
 * sentence; closing late sends a moment of fan and breathing to the call. On a
 * bike the first is much worse than the second, so: open on the first sample
 * over the mark, close only well under it and only after a hang long enough to
 * ride through the gap between sentences.
 */

import type { VoiceDspOptions } from '#lib/channel/voice-dsp.ts';

/** How far under the open threshold the level must fall to start the hang. */
const GATE_CLOSE_DB = 6;
/** Below the close mark this long, and only then, the gate shuts (SPEC). */
export const GATE_HOLD_MS = 1200;
/** Gain ramps (SPEC): fast up so no syllable is clipped, slow down so a
 *  mistimed close fades instead of cutting. */
export const GATE_ATTACK_MS = 5;
export const GATE_RELEASE_MS = 150;
/** Level smoothing: catch a syllable's attack, let it fall gently (SPEC). */
export const ENV_ATTACK_MS = 5;
export const ENV_RELEASE_MS = 150;

/**
 * A one-pole envelope. The gate and the meter read the same number, so a
 * level that jumps around by the syllable would both chatter the gate and
 * make the bar dance — the point of the ballistics is that neither happens.
 */
export function envelope(
	previous: number,
	level: number,
	dtMs: number,
	attackMs = ENV_ATTACK_MS,
	releaseMs = ENV_RELEASE_MS,
): number {
	const tau = level > previous ? attackMs : releaseMs;
	if (!(dtMs > 0) || tau <= 0) return level;
	const decay = Math.exp(-dtMs / tau);
	return level + (previous - level) * decay;
}

/** The level the gate closes under, given the level it opens at. */
export function closeLevel(openAt: number): number {
	return openAt * 10 ** (-GATE_CLOSE_DB / 20);
}

export interface GateState {
	open: boolean;
	/** When the level was last loud enough to hold the gate open. */
	loudAt: number;
}

export const GATE_SHUT: GateState = { open: false, loudAt: 0 };

/**
 * One step of the gate, given the envelope now. `openAt` is the effective
 * threshold — the rider's, doubled while the jukebox plays (#478).
 */
export function gateStep(
	state: GateState,
	level: number,
	openAt: number,
	now: number,
	holdMs = GATE_HOLD_MS,
): GateState {
	// Once open, the far lower close mark holds it: a level hovering at one
	// threshold would otherwise chatter open and shut on its own noise.
	const holdsOpen = state.open ? closeLevel(openAt) : openAt;
	if (level >= holdsOpen) return { open: true, loudAt: now };
	if (!state.open) return state;
	return now - state.loudAt >= holdMs
		? { open: false, loudAt: state.loudAt }
		: state;
}

/** SPEC: the voice is held back this long (10.7 ms at 48 kHz). */
export const LOOKAHEAD = 512;

/**
 * The automatic gate (SPEC): open 12 dB over the room's noise floor, the
 * quietest FLOOR_TAU_MS of the last 5 s, and never under -50 dBFS or over
 * -26 dBFS. It reads what noise cancellation leaves, so the floor is where it
 * sits, and that floor is what opens on a soft "h": at -40 dBFS the first
 * sound of a word arrived up to 40 ms late. Without noise cancellation a fan
 * or a speaker's bleed lifts it. The ceiling stays well under a talking voice
 * (#2120 measured 0.17 to 0.29), so a loud room never shuts a rider out.
 */
export const AUTO_MARGIN_DB = 12;
export const AUTO_MIN = 0.003;
export const AUTO_MAX = 0.05;
export const FLOOR_WINDOW_MS = 5000;
export const FLOOR_TAU_MS = 20;

/**
 * How much noise cancellation may take (SPEC), in dB. On real voices quality
 * is flat from 25 to 30 and falls on both sides (RESEARCH §22.9). 40 was the
 * only setting until 2027-01, set on synthetic speech. Light is for a soft or
 * distant voice: across a room it loses a quarter of the words 28 does.
 */
export const NOISE_DB = { light: 15, standard: 28, strong: 40 } as const;
export type NoiseStrength = 'off' | keyof typeof NOISE_DB;

/** SPEC: DeepFilterNet3's 30 ms, and 512 samples to gather its frames. */
export const DENOISE_DELAY = 1952;
/** SPEC: a voice noise cancellation left quiet comes back up to -26 dBFS. */
export const LIFT_TO = 0.05;
export const LIFT_MAX_DB = 10;

export function voiceDspOptions(sampleRate: number): VoiceDspOptions {
	return {
		sampleRate,
		lookahead: LOOKAHEAD,
		envAttackMs: ENV_ATTACK_MS,
		envReleaseMs: ENV_RELEASE_MS,
		gateAttackMs: GATE_ATTACK_MS,
		gateReleaseMs: GATE_RELEASE_MS,
		holdMs: GATE_HOLD_MS,
		closeDb: GATE_CLOSE_DB,
		autoMarginDb: AUTO_MARGIN_DB,
		autoMin: AUTO_MIN,
		autoMax: AUTO_MAX,
		floorWindowMs: FLOOR_WINDOW_MS,
		floorTauMs: FLOOR_TAU_MS,
		dryDelay: DENOISE_DELAY,
		liftTo: LIFT_TO,
		liftMaxDb: LIFT_MAX_DB,
		liftTauMs: 2000,
		liftPeak: 0.9,
		quietRoom: 0.002,
	};
}
