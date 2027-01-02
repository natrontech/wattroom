import type { SprintState } from '#lib/protocol.ts';
import { serverNow } from '#lib/server-clock.ts';
import { changes } from '#lib/sound/changes.ts';
import { play, playCountdownTick, playLeadInTick } from '#lib/sound/cues.ts';
import { DEFAULTS, type GuardPhase } from '#lib/workout/guards.ts';
import type { RideState } from '#lib/workout/ride-state.ts';
import { createBandOff } from '#lib/workout/band-off.svelte.ts';
import { cadenceBand } from '#lib/workout/block.ts';
import type { Segment } from '#lib/workout/types.ts';

/**
 * What a ride says out loud to the rider on it: a block change, their own
 * guard (auto-pause, the resume countdown), the spiral release, a trainer
 * fault and its recovery, a sprint window, the end. These lived in the
 * session's createSessionSounds (#834, #1412) and reached nobody riding alone
 * (#1792): a solo rider was auto-paused, released, dropped and finished in
 * silence, with one block cue the page played by hand. ADR-0046's parity
 * rule: a rider alone hears what the same rider in a session hears. The
 * session composes this and adds what needs people — the coach's pause, the
 * games.
 */
export interface RideSoundDeps {
	/**
	 * The fault worth hearing, already ranked by the caller in the order the
	 * banner ranks them. Null when nothing is wrong.
	 */
	fault: () => string | null;
	/** The sprint window — null or undefined when none. */
	sprint: () => SprintState | null | undefined;
	/** Your own ride guard: auto-pause and the resume countdown. */
	guard: () => GuardPhase | undefined;
	/** The spiral release: your targets off for a few seconds, on purpose. */
	spiral: () => boolean | undefined;
	/** The block you are in while the session runs; undefined otherwise. */
	block: () => number | undefined;
	/** What that block asks, W: whether the next one is harder or easier. */
	watts: () => number | null | undefined;
	/**
	 * The 3-2-1 before a harder block (`leadIn`, block.ts): the second to say,
	 * `0` when none is near, `undefined` while the clock stands.
	 */
	leadIn?: () => number | undefined;
	/**
	 * Which side of the block's cadence band the legs are on (#66), while the
	 * clock runs: said once the rider has been off it for `BAND_GRACE_MS`.
	 */
	cadenceSide?: () => -1 | 0 | 1 | undefined;
	/**
	 * The count-in into the start, in seconds left — `0` the moment it hands
	 * over to the running clock, `undefined` when nothing is counting in
	 * (including a count-in the coach cancelled, which must not say `go`).
	 * Both a session's shared countdown and a solo ride's own (#1800) feed
	 * this: one 3-2-1 for the surface, not one per screen.
	 */
	countdown?: () => number | undefined;
	/**
	 * The ride just ended by its own clock or the rider's button. A session
	 * says its end from the shared phase instead and leaves this out.
	 */
	ended?: () => boolean;
}

/** The guard phase a solo session's state stands for, for `guard` above. */
export function guardOfRide(
	state: RideState | undefined,
	/** The trainer went, not the rider: the fault's own cue says that. */
	trainerGone = false,
): GuardPhase | undefined {
	if (trainerGone) return undefined;
	if (state === 'autopaused' || state === 'resuming' || state === 'running')
		return state;
	return undefined;
}

/** What `soloRideSounds` reads off a solo ride's or the ramp's session. */
export interface SoloSession {
	state: RideState;
	sprint?: SprintState | null;
	spiralActive?: boolean;
	trainerGone?: boolean;
	leadIn?: number;
	info: {
		segmentIndex: number;
		segment?: Segment;
		targetWatts?: number | null;
	};
	sample?: { cadence?: number } | null;
	countdownRemaining: number;
}

/**
 * The deps /ride and /ramp both built by hand (#3359): one ride, one way of
 * saying it (ADR-0046's parity rule). A fault is the trainer going quiet; the
 * block, its lead-in, guard, spiral and end are the session's own; and the
 * count-in is its 3-2-1 and the `go` (#1800) — seconds left while counting in,
 * 0 once the clock runs so `go` lands, undefined when a cancelled count-in
 * must stay silent.
 */
export function soloRideSounds(
	session: () => SoloSession | null | undefined,
	signalLost: () => boolean,
): RideSoundDeps {
	return {
		fault: () => (signalLost() ? 'trainer' : null),
		sprint: () => session()?.sprint ?? null,
		guard: () => guardOfRide(session()?.state, session()?.trainerGone),
		spiral: () => session()?.spiralActive,
		block: () => {
			const s = session();
			return s &&
				s.state !== 'idle' &&
				s.state !== 'countdown' &&
				s.state !== 'done'
				? s.info.segmentIndex
				: undefined;
		},
		watts: () => session()?.info.targetWatts,
		leadIn: () => session()?.leadIn,
		cadenceSide: () => {
			const s = session();
			return s?.state === 'running'
				? cadenceBand(s.info.segment, s.sample?.cadence ?? 0)?.side
				: undefined;
		},
		countdown: () => {
			const s = session();
			return s?.state === 'countdown'
				? Math.max(1, s.countdownRemaining)
				: s?.state === 'running'
					? 0
					: undefined;
		},
		ended: () => session()?.state === 'done',
	};
}

/** The cadence cue says it at most this often (docs/spec/workouts.md). */
const CADENCE_CALL_MS = 60_000;

export function createRideSounds(deps: RideSoundDeps) {
	// The start is the biggest state change in the product, so it is counted
	// in out loud. The last count spoken, so a tick is said once — and -1 is
	// "nothing yet", which is also what makes `go` fire exactly once on the
	// way out. Lifted from createSessionSounds (#834) when a solo ride got its
	// own count-in (#1800); a session now feeds this instead of repeating it.
	let heardCount = -1;
	$effect(() => {
		const left = deps.countdown?.();
		if (left === undefined) {
			heardCount = -1;
			return;
		}
		if (left <= 0) {
			if (heardCount > 0) {
				heardCount = -1;
				play('go');
			}
			return;
		}
		if (left <= 3 && left !== heardCount) {
			heardCount = left;
			playCountdownTick(left);
		}
	});

	// A block change is the most frequent "your legs do something different"
	// there is. Only while the session runs: the index going to undefined at
	// the end is the end, not a block. Up and down are two sounds: a rider
	// with their eyes shut knows which it was. A road block asks no watts, so
	// it is neither. A sprint's gun says its own block, and what follows one
	// is easier whatever it asks.
	let asked = 0;
	let sprinting = false;
	const heardBlock = changes<number | null>((index, previous) => {
		if (index === null || previous === null) return;
		const sprint = deps.sprint();
		sprinting = !!sprint && serverNow() < sprint.endsAtMs + 1000;
		if (sprinting) return;
		const watts = deps.watts() ?? 0;
		if (!watts || !asked || watts === asked)
			play('split', { say: 'New block' });
		else if (watts > asked) play('harder', { say: 'New block: harder' });
		else play('easier', { say: 'New block: easier' });
	});
	$effect(() => {
		heardBlock(deps.block() ?? null);
		asked = deps.watts() || (sprinting ? Infinity : 0);
	});

	// The 3-2-1 before a harder block, for a rider whose eyes are elsewhere;
	// `harder` above is its landing. A pause keeps the last second said,
	// so resuming does not say it again. A sprint the coach armed over it has
	// the ear: two counts to two zeros say neither.
	let heardLeadIn = 0;
	$effect(() => {
		const left = deps.leadIn?.();
		if (left === undefined || left === heardLeadIn) return;
		const sprint = deps.sprint();
		if (sprint && serverNow() < sprint.endsAtMs) return;
		heardLeadIn = left;
		if (left > 0) playLeadInTick(left);
	});

	// Off the cadence the block asks for, and back on it: a rider spinning at
	// the wrong rpm is looking at the road, not at the number.
	// At most one call a minute, and its answer: more is nagging.
	const cadence = createBandOff(() => deps.cadenceSide?.(), deps.block);
	let cadenceCalled = -Infinity;
	let calling = false;
	const heardCadence = changes<number>((side) => {
		if (side) {
			calling = Date.now() - cadenceCalled >= CADENCE_CALL_MS;
			if (calling) cadenceCalled = Date.now();
		}
		if (!calling) return;
		// The band went with its block, or the ride paused: no answer to give.
		if (!side && deps.cadenceSide?.() === undefined) return;
		play(
			side < 0 ? 'cadence-faster' : side ? 'cadence-slower' : 'cadence-good',
		);
	});
	$effect(() => heardCadence(cadence.side));

	// The spiral release (docs/SPEC.md): the target drops on purpose, and
	// comes back — said the way auto-pause is, since it feels the same.
	const heardSpiral = changes<boolean>((on) => {
		// Ended by a pause, not by the target coming back.
		if (!on && deps.guard() !== 'running') return;
		play(on ? 'pause' : 'resume', {
			say: on ? 'Cadence collapsed: targets off' : 'Targets back on',
		});
	});
	$effect(() => heardSpiral(deps.spiral() ?? false));

	// A fault, and its recovery, announce themselves too. The banner is the
	// whole story only for someone reading the screen — which is nobody on a
	// bike.
	const heardFault = changes<string | null>((now, previous) =>
		now
			? play('fault', { say: faultWords(now) })
			: play('recover', {
					say: previous ? `${faultWords(previous)}: back` : undefined,
				}),
	);
	$effect(() => heardFault(deps.fault()));

	// Your own guard (#1412): auto-pause is the state change the rider cannot
	// see coming — it fires when they have stopped looking — and the resume
	// countdown exists so picking up is not a jump-scare (docs/SPEC.md).
	let counting: ReturnType<typeof setInterval> | undefined;
	$effect(() => () => clearInterval(counting));
	const heardGuard = changes<GuardPhase | undefined>((next, previous) => {
		clearInterval(counting);
		if (next === 'autopaused')
			play('pause', { say: 'Auto-paused: you stopped pedalling' });
		else if (next === 'resuming') {
			let left = DEFAULTS.resumeCountdown;
			playCountdownTick(left);
			counting = setInterval(() => {
				if (--left > 0) playCountdownTick(left);
				else clearInterval(counting);
			}, 1000);
		} else if (next === 'running' && previous === 'resuming')
			play('go', { say: 'Resumed' });
	});
	$effect(() => heardGuard(deps.guard()));

	// The sprint announces itself from here (#1412): the call, the gun and
	// the podium lived in the overlay only the Training place draws, so a
	// rider on Chat or Members when the coach armed one heard nothing for all
	// fifteen seconds — the one moment WATTROOM.md lets the app go loud.
	// Timed on the server's clock, like the overlay and the ERG flip.
	let sprintNow = $state(serverNow());
	$effect(() => {
		if (!deps.sprint()) return;
		const id = setInterval(() => (sprintNow = serverNow()), 100);
		return () => clearInterval(id);
	});
	let heardSprint: {
		startsAtMs: number;
		stage: string;
		second: number;
	} | null = null;
	$effect(() => {
		const sprint = deps.sprint();
		if (!sprint) {
			heardSprint = null;
			return;
		}
		const now = sprintNow;
		if (!heardSprint || heardSprint.startsAtMs !== sprint.startsAtMs) {
			heardSprint = {
				startsAtMs: sprint.startsAtMs,
				stage: 'called',
				second: -1,
			};
			play('sprint');
		}
		const heard = heardSprint;
		if (now < sprint.startsAtMs) {
			const left = Math.ceil((sprint.startsAtMs - now) / 1000);
			if (left > 0 && left <= 2 && left !== heard.second) {
				heard.second = left;
				playCountdownTick(left);
			}
		} else if (now < sprint.endsAtMs) {
			if (heard.stage === 'called') {
				heard.stage = 'live';
				play('go');
			}
		} else if (heard.stage === 'live') {
			heard.stage = 'podium';
			play('podium', { say: 'The sprint is over' });
		}
	});

	// The end is the phase change nobody announced (audit 2026-09-09): the
	// instrument vanishes, and a rider mid-interval read that as a crash.
	const heardEnd = changes<boolean>((over) => {
		if (over) play('finish', { say: 'Ride finished' });
	});
	$effect(() => {
		if (deps.ended) heardEnd(deps.ended());
	});
}

/** A fault kind as the caption says it (the banner's ranking, ChannelShell). */
function faultWords(kind: string): string {
	switch (kind) {
		case 'trainer':
			return 'Trainer lost';
		case 'channel':
			return 'Connection lost';
		case 'voice':
			return 'Voice dropped';
		case 'mic':
			return 'Microphone stopped';
		default:
			return 'Something broke';
	}
}
