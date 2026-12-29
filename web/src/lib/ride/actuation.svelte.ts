import { encodeSimulation } from '#lib/ble/ftms.ts';
import { reattachDelay } from '#lib/ble/reattach.ts';
import type { SimParams, Trainer, TrainerSample } from '#lib/ble/trainer.ts';
import { MaxTrainerGrade, MinTrainerGrade } from '#lib/protocol.ts';
import {
	gearSpace,
	ratioState,
	simTransform,
	trackRatio,
	type Clamp,
} from '#lib/ride/drivetrain.ts';
import { gearsEnabled } from '#lib/ride/gears-enabled.ts';
import { ROAD } from '#lib/ride/ride-grade.ts';
import {
	EASIER_HARDER_OFF,
	type EasierHarder,
	type ErgPress,
} from '#lib/ride/easier-harder.ts';

/** The rider's sprint setup (#30/#41), read per sprint so a change on /settings lands mid-ride. */
export interface SprintSetup {
	grade: number;
	singleSpeed: boolean;
}

/**
 * The grade a sprint rides: the rider's own sprint grade while there is no
 * road. On a session's road a geared rider's sprint rides the road under
 * them instead (#3553, #3102), written through `road()` second by second.
 * A Prime a spectator arms is not this rider's sprint and never gets here.
 */
export function sprintSlope(setup: SprintSetup): number {
	return setup.grade;
}

/**
 * A bare grade, held to the write range every trainer shares (docs/SPEC.md,
 * ADR-0062): /dev/hardware's own probes. Everything a ride writes in SIM is
 * composed instead, bar the entry flat, which is 0 and in range.
 */
export function simulate(
	trainer: Trainer,
	gradePercent: number,
): Promise<void> {
	const gradePct = Math.min(
		MaxTrainerGrade,
		Math.max(MinTrainerGrade, gradePercent),
	);
	return trainer.setSimulation({ gradePct });
}

/**
 * The one composer every SIM write goes through (ADR-0084, #3327), in its
 * order: the felt input — a road's felt grade from rideGrade(), the free
 * ride's hand-set grade or a sprint's slope, none of which difficulty
 * touches here — then shelter while "Feel the draft" is on, the gear, and
 * the clamp to the write range.
 */
export function composeSim(
	input: { feltPct: number },
	shelter: number,
	k: number,
	draftOn: boolean,
	vFwLast = 0,
): { road: Required<SimParams>; clamp: Clamp } {
	return simTransform(
		{ gradePct: input.feltPct },
		draftOn ? shelter : 0,
		k,
		vFwLast,
	);
}

const bytes = (road: SimParams) =>
	Array.from(new Uint8Array(encodeSimulation(road))).join();
const FLAT = bytes({ gradePct: 0 });

/**
 * What one ride writes to its trainer: a target, a grade, a road or a sprint,
 * at the rider's gear. The solo ride and the session ride each say what they
 * want (#3049), and this decides the writes, under ADR-0084's policy:
 * - a shift is one composed write at once, and never a mode change;
 * - terrain is written when the composed bytes change;
 * - entering SIM from ERG writes a flat for ROAD.entryFlatMs first — the only
 *   write that is not the target road. A shift inside it moves k only, and
 *   its timed write reads the gear and the road when it fires;
 * - a reconnect re-issues the current state, recomputed (#1846);
 * - a write the trainer did not take is written again while it is still what
 *   the ride wants, and nothing is written to a link that is down.
 *
 * The gear starts at k = 1 on each ride. The trainer is read at each write
 * rather than captured, so a trainer swapped mid-ride (#1847) is the one
 * that gets the next write.
 */
export function createActuator(
	trainer: () => Trainer | null | undefined,
	/** The gear restarted at k = 1; `was` is the k it left. */
	onGearReset: (was: number) => void = () => {},
) {
	// What the ride wants: watts to hold, or a felt grade to ride.
	let intent: { watts: number } | { felt: number } | undefined;
	// In slope for a sprint, so the flip happens once per window.
	let sprinting = false;
	// State, so a gear field follows k, the clamp and the real ratio (#3330).
	let k = $state(1);
	const ratio = ratioState();
	let realRatio = $state<number | null>(null);
	let shelter = 0;
	let draftOn = false;
	let clamp = $state<Clamp>(null);
	let entry: ReturnType<typeof setTimeout> | undefined;
	// Another of the rider's screens took the trainer (#1853). While it is
	// set nothing is written: the intent still follows, so the grant coming
	// back writes the road this screen is on, and no caller has to remember
	// the rule (#3517).
	let lost = false;
	// The last write, unless it failed: to which trainer, and its SIM bytes
	// (null for a target), so unchanged terrain writes nothing — and a
	// trainer swapped in (#1847) is written afresh.
	let written: { to: Trainer; bytes: string | null } | undefined;
	let retry: ReturnType<typeof setTimeout> | undefined;
	/** Writes failed in a row. */
	let failures = 0;

	function compose(felt: number) {
		const out = composeSim({ feltPct: felt }, shelter, k, draftOn, ratio.speed);
		clamp = out.clamp;
		return out.road;
	}

	/**
	 * The trainer, while a write can reach it. On a link that is down a write
	 * only fails, or lands ahead of the control grant: the intent is kept, and
	 * reissue() says it once the link is back.
	 */
	function reachable(): Trainer | undefined {
		const held = trainer();
		if (lost || !held) return undefined;
		if (held.status === 'connected') return held;
		written = undefined;
		return undefined;
	}

	/**
	 * One write, held as written until it fails (#3515). One the trainer timed
	 * out or refused is forgotten while it is still the last one, and said
	 * again a second later unless the ride has written since: a session cut
	 * off from the server holds a target once for the whole block, so a missed
	 * one left the rider on the watts of the block before. A trainer that
	 * keeps refusing is asked on a reattach's waits, up to 5 s apart.
	 */
	function put(held: Trainer, bytes: string | null, sent: Promise<void>) {
		clearTimeout(retry);
		const mine = { to: held, bytes };
		written = mine;
		sent.then(
			() => {
				if (written === mine) failures = 0;
			},
			() => {
				if (written !== mine) return;
				written = undefined;
				retry = setTimeout(() => {
					if (trainer() === held) say();
				}, reattachDelay(++failures));
			},
		);
	}

	/** What the ride wants now, whatever was written last. */
	function say() {
		if (!intent) return;
		if ('watts' in intent) toWatts(intent.watts);
		else toSim(intent.felt);
	}

	/** The current felt road at the current gear, unless the trainer already holds it. */
	function writeRoad(held: Trainer, force: boolean) {
		if (!intent || !('felt' in intent)) return;
		const road = compose(intent.felt);
		const next = bytes(road);
		if (!force && written?.to === held && written.bytes === next) return;
		put(held, next, held.setSimulation(road));
	}

	function toSim(felt: number) {
		intent = { felt };
		const held = reachable();
		if (!held || entry) return;
		if (held.mode !== 'erg') {
			writeRoad(held, false);
			return;
		}
		put(held, FLAT, held.setSimulation({ gradePct: 0 }));
		entry = setTimeout(() => {
			entry = undefined;
			const now = reachable();
			if (now) writeRoad(now, false);
		}, ROAD.entryFlatMs);
	}

	function toWatts(watts: number) {
		intent = { watts };
		const held = reachable();
		if (held) put(held, null, held.setTargetPower(watts));
	}

	function shift(dir: 1 | -1): boolean {
		if (lost || !gearsEnabled() || !intent || !('felt' in intent)) return false;
		const space = gearSpace(ratio.ratio, k);
		if (space.atEnd(dir)) return false;
		k = space.step(dir);
		const held = reachable();
		if (held && !entry) writeRoad(held, true);
		return true;
	}

	/** Out of the sprint and off the road: the next flips again, and a pending grade never lands. */
	function leave() {
		clearTimeout(entry);
		entry = undefined;
		sprinting = false;
	}

	/** The ride lets go: a write that failed, or still fails, is not said again. */
	function release() {
		leave();
		clearTimeout(retry);
		written = undefined;
	}

	return {
		/**
		 * The sprint, once per window. Slope has no usable range on a
		 * single-speed setup (Zwift Cog), so there it runs as a target nobody
		 * holds instead (#30/#41). Otherwise the hill, flat first out of ERG.
		 */
		sprint(setup: SprintSetup, ftp: number) {
			if (sprinting || !trainer()) return;
			sprinting = true;
			if (setup.singleSpeed) toWatts(ftp * 2);
			else toSim(sprintSlope(setup));
		},
		/** This second's felt grade from createRideGrade — roads only. */
		road(percent: number) {
			sprinting = false;
			toSim(percent);
		},
		/**
		 * Hold a target, or a flat road where there is none (#2658): zero in
		 * ERG is a freewheel. Letting go of the trainer — Stop, leaving —
		 * still writes ERG 0 W; nobody is riding it then.
		 */
		hold(watts: number) {
			leave();
			if (watts > 0) toWatts(watts);
			else toSim(0);
		},
		/** A grade the rider chose — a free ride's slope, not a target to hold. */
		grade(percent: number) {
			leave();
			toSim(percent);
		},
		release,
		/**
		 * One gear harder or easier, in SIM only (ERG routes Easier/Harder to
		 * the target, #3328). One composed write at once, exempt from the
		 * felt-grade slew and the drafting spacing; inside the entry flat it
		 * moves k only. False when nothing moved.
		 */
		shift,
		/**
		 * Easier / Harder, the ride's one pair of controls (ADR-0084; Jan,
		 * 2026-09-28): a gear in SIM; in ERG what `erg` moves — a workout's
		 * bias, the free ride's watts — and never k; anywhere else nothing,
		 * with the hint the controls show.
		 */
		easierHarder(dir: 1 | -1, erg?: ErgPress): EasierHarder {
			if (!gearsEnabled()) return { disabled: EASIER_HARDER_OFF.gated };
			if (!trainer()) return { disabled: EASIER_HARDER_OFF.noTrainer };
			if (lost) return { disabled: EASIER_HARDER_OFF.lost };
			if (!intent) return { disabled: EASIER_HARDER_OFF.idle };
			if ('felt' in intent) return { moved: shift(dir) };
			if (!erg) return { disabled: EASIER_HARDER_OFF.fixed };
			return { moved: erg(dir) };
		},
		/** A trainer sample, for the drivetrain: the real ratio and the flywheel speed. */
		sample(sample: TrainerSample) {
			trackRatio(ratio, sample);
			if (ratio.ratio !== realRatio) realRatio = ratio.ratio;
		},
		/** A shift this way moves nothing: the gear is at an end of its range (SIM only). */
		atEnd(dir: 1 | -1): boolean {
			return (
				!!intent && 'felt' in intent && gearSpace(ratio.ratio, k).atEnd(dir)
			);
		},
		/** The hub's shelter, felt only while "Feel the draft" is on (ADR-0077). */
		shelter(value: number, feel: boolean) {
			shelter = value;
			draftOn = feel;
			if (intent && 'felt' in intent) toSim(intent.felt);
		},
		/** The link came back (#1846): the current state again, recomputed. */
		reissue() {
			if (!reachable()) return;
			clearTimeout(entry);
			entry = undefined;
			written = undefined;
			say();
		},
		/**
		 * Whether this screen drives the trainer (#1853); the gear lives
		 * beside the grant. Losing it lets go. Getting it back starts the
		 * gear again at k = 1, says so (#3330), and writes afresh whatever
		 * this screen last sent — the screen that was driving may have left
		 * the trainer anywhere.
		 */
		grant(held: boolean): boolean {
			if (!held) {
				lost = true;
				release();
				trainer()?.standDown?.();
				return false;
			}
			if (lost) {
				lost = false;
				const was = k;
				k = 1;
				onGearReset(was);
			}
			return true;
		},
		get gear() {
			return { k, label: gearSpace(realRatio, k).label, clamp };
		},
		/** The trainer is on a road (SIM): Easier / Harder moves the gear, not a target. */
		get sim() {
			return !!intent && 'felt' in intent;
		},
	};
}
