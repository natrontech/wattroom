/**
 * The personal ride guards: auto-pause and the spiral release.
 *
 * Personal because they follow the rider and not the timeline. Solo, the two
 * are the same thing and the clock stops with the rider. In a session the
 * clock belongs to everyone in it — so the guards mask THIS rider's target
 * and nothing else, and the shared session runs on without them (#788).
 *
 * A plain machine, no runes: both callers already own the reactivity, and the
 * numbers here are docs/SPEC.md's — do not tune them in code.
 */

import * as protocol from '#lib/protocol.ts';

/**
 * docs/SPEC.md's tolerance band around a target, in watts: ±5 % with a ±10 W
 * floor. The numbers come from the generated protocol (#2122), so the server
 * that scores the ride and the app that draws "on target" cannot disagree
 * about what counts.
 *
 * Here rather than beside the session: the channel's view reads it too, and it
 * is a plain function — nothing that pulls a rune module into a module that has
 * no state of its own (#2159).
 */
export function toleranceBand(target: number): number {
	return Math.max(
		target * protocol.TargetBandFraction,
		protocol.TargetBandFloorWatts,
	);
}

export const DEFAULTS = {
	/** Below this cadence AND below pedallingWatts, the rider has stopped. */
	pauseCadence: 5,
	/**
	 * Power floor for "still pedalling". Cadence alone is not safe: a Kickr v2 reports
	 * no cadence at all (RESEARCH.md §9), and keying auto-pause on cadence would leave
	 * those riders permanently paused mid-ride.
	 */
	pedallingWatts: 20,
	/**
	 * docs/SPEC.md "Riding on a road": virtual speed above this is riding —
	 * a descent coasted at 0 W is not a rider who stopped (#3056).
	 */
	ridingMps: 0.5,
	/** Seconds of not-pedalling before their targets pause. */
	pauseAfterSeconds: 3,
	/** Countdown shown when they start again, so resuming is not a jump-scare. */
	resumeCountdown: 3,
	/**
	 * Auto-paused this long, and a solo ride ends itself (#2622): the rider got
	 * off and walked away. Without it the ride sat paused all night and End
	 * filed a nine-hour ride the server refuses.
	 */
	stoppedEndsAfterSeconds: 600,
	/** Spiral guard: cadence under this while an ERG target is held. */
	spiralCadence: 50,
	/** ...for this long, before the target is released. */
	spiralAfterSeconds: 5,
	/** No cadence source? Fall back to power collapsing this far under target. */
	spiralPowerFraction: 0.5,
	/** How long the target stays released once the guard trips. */
	spiralReleaseSeconds: 10,
	/** Bias step and range for the ±% control. */
	biasStep: 0.01,
	biasMin: protocol.MinBias,
	biasMax: protocol.MaxBias,
} as const;

/** The ±% control's next bias: `step` on, to the percent, inside its range. */
export function nudgedBias(bias: number, step: number): number {
	return Math.min(
		DEFAULTS.biasMax,
		Math.max(DEFAULTS.biasMin, Math.round((bias + step) * 100) / 100),
	);
}

/** Where the rider is, personally — the session may be somewhere else entirely. */
export type GuardPhase = 'running' | 'autopaused' | 'resuming';

export interface GuardSample {
	watts: number;
	cadence: number;
	/**
	 * On a road, the dot's speed, m/s (ADR-0062) — never the trainer's, which
	 * is the drivetrain's alone. Absent off a road.
	 */
	virtualMps?: number;
}

/** Turning the pedals, or rolling down a road: either way, riding. */
export function riding(sample: GuardSample): boolean {
	return (
		sample.cadence >= DEFAULTS.pauseCadence ||
		sample.watts >= DEFAULTS.pedallingWatts ||
		(sample.virtualMps ?? 0) > DEFAULTS.ridingMps
	);
}

export function createPersonalGuards() {
	let phase: GuardPhase = 'running';
	let idleSeconds = 0;
	let lowCadenceSeconds = 0;
	let spiralSeconds = 0;
	let resumeIn = 0;
	// A rider's own hold (the phone remote's Pause, #3217): the pedals do not
	// end it, only resume() does.
	let held = false;
	// The trainer went away (docs/spec/riding.md): its next sample says how the
	// rider is, so nothing but a sample ends it.
	let lost = false;
	// Still that pause, its samples back or not, until the ride runs again.
	let away = false;

	return {
		/** Paused because the trainer is gone, not because the rider stopped. */
		get lost() {
			return lost;
		},
		/** The same until the ride runs again: the trainer back, the rider not yet. */
		get away() {
			return away;
		},
		get held() {
			return held;
		},
		get phase() {
			return phase;
		},
		get resumeIn() {
			return resumeIn;
		},
		get spiralActive() {
			return spiralSeconds > 0;
		},
		/**
		 * While true the rider's prescribed target must read as zero. Resuming
		 * is deliberately NOT released: the target is back on screen during the
		 * countdown, and only the trainer waits — resuming is not a jump-scare.
		 */
		get released() {
			return phase === 'autopaused' || spiralSeconds > 0;
		},
		/**
		 * Whether a second counts for the score: no guard up in any form —
		 * not paused, not counting back in, not released. What the sample
		 * carries as `released` on the wire and in the record (#1796), so the
		 * saved ride and the session's meter leave out what the live meter did.
		 */
		get scoring() {
			return phase === 'running' && spiralSeconds === 0;
		},
		/** Is the rider riding at all? The caller's accounting wants it. */
		pedalling: riding,

		/**
		 * One sample against the target the rider was PRESCRIBED — not the one
		 * the trainer currently holds, which is zero exactly when a guard is up.
		 * Returns whether the trainer has to be told something new.
		 *
		 * `seconds` is how much of the clock this sample stands for — 1 for the
		 * first sample of a wall-clock second, 0 for the rest (#1798). The
		 * counters are named in seconds because docs/SPEC.md names the
		 * thresholds in seconds; a trainer notifying at 2 Hz used to reach
		 * auto-pause in 1.5 s and the spiral release in 2.5 s. Transitions
		 * still fire on every sample: a stop is noticed by the sample that
		 * stopped, and a resume by the first one turning again.
		 */
		sample(sample: GuardSample, target: number, seconds = 1): boolean {
			let actuate = false;
			lost = false;
			if (held) return false;
			// Auto-pause: their targets stop, the clock does not rewind.
			// A dot still rolling when the trainer went is no rider: after a loss
			// only the pedals say so.
			const turning = riding(
				away && phase === 'autopaused'
					? { watts: sample.watts, cadence: sample.cadence }
					: sample,
			);
			if (!turning) {
				if (phase === 'running') {
					idleSeconds += seconds;
					if (idleSeconds >= DEFAULTS.pauseAfterSeconds) {
						phase = 'autopaused';
						actuate = true;
					}
				}
			} else {
				idleSeconds = 0;
				if (phase === 'autopaused') {
					phase = 'resuming';
					resumeIn = DEFAULTS.resumeCountdown;
				}
			}

			// Spiral guard. Cadence is the good signal; power collapse is the fallback
			// when no cadence source exists at all (RESEARCH.md §9 — the Kickr v2 case).
			if (phase === 'running' && target > 0 && spiralSeconds === 0) {
				const collapsing =
					sample.cadence > 0
						? sample.cadence < DEFAULTS.spiralCadence
						: sample.watts < target * DEFAULTS.spiralPowerFraction;
				lowCadenceSeconds = collapsing ? lowCadenceSeconds + seconds : 0;
				if (lowCadenceSeconds >= DEFAULTS.spiralAfterSeconds) {
					spiralSeconds = DEFAULTS.spiralReleaseSeconds;
					lowCadenceSeconds = 0;
					actuate = true;
				}
			}
			return actuate;
		},

		/** Advance the countdowns. Returns whether the trainer has to be told. */
		tick(seconds = 1): boolean {
			if (phase === 'resuming') {
				resumeIn -= seconds;
				if (resumeIn <= 0) {
					resumeIn = 0;
					phase = 'running';
					away = false;
					return true;
				}
				return false;
			}
			if (phase !== 'running') return false;
			if (spiralSeconds > 0) {
				spiralSeconds = Math.max(0, spiralSeconds - seconds);
				return spiralSeconds === 0;
			}
			return false;
		},

		/**
		 * The rider paused: targets release at once, whatever the pedals do.
		 * Says whether the trainer has to be told.
		 */
		hold(): boolean {
			if (held || phase === 'autopaused') {
				held = true;
				return false;
			}
			held = true;
			phase = 'autopaused';
			idleSeconds = lowCadenceSeconds = spiralSeconds = resumeIn = 0;
			return true;
		},

		/**
		 * The trainer has gone quiet: the pause of a rider who stopped, ended by
		 * a sample of one who rides. Says whether the trainer has to be told.
		 */
		lose(): boolean {
			if (phase === 'autopaused') return false;
			lost = away = true;
			phase = 'autopaused';
			idleSeconds = lowCadenceSeconds = spiralSeconds = resumeIn = 0;
			return true;
		},

		/** The rider resumed: the same 3 s count-back-in an auto-pause gets. */
		resume(): void {
			if (!held) return;
			held = false;
			phase = 'resuming';
			resumeIn = DEFAULTS.resumeCountdown;
		},

		/** Back to a rider who is riding — a fresh session, or a fresh trainer. */
		reset(): void {
			phase = 'running';
			held = lost = away = false;
			idleSeconds = lowCadenceSeconds = spiralSeconds = resumeIn = 0;
		},
	};
}
