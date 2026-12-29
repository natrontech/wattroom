/** Workout JSON per docs/SPEC.md — targets are fractions of FTP unless `watts` is given. */

export interface RampStep {
	type: 'warmup' | 'cooldown' | 'ramp';
	seconds: number;
	from: number;
	to: number;
}

export interface SteadyStep {
	type: 'steady';
	seconds: number;
	target?: number;
	watts?: number;
	/**
	 * Optional cadence band, rpm (#66) — display-only: the execution score
	 * stays power-based per docs/SPEC.md. One side may be omitted: "under 60"
	 * is { cadenceHigh: 60 }, "over 100" is { cadenceLow: 100 }.
	 */
	cadenceLow?: number;
	cadenceHigh?: number;
	/**
	 * Optional HR band, raw bpm (#67 flavour 1) — display-only and never
	 * scored (ADR-0008: no HR-derived competition). Raw bpm on purpose:
	 * these are personal workouts; %LTHR is the upgrade path if sharing
	 * ever wants it.
	 */
	hrLow?: number;
	hrHigh?: number;
	/**
	 * HR hold (#67 flavour 2, docs/SPEC.md): the rider's own client moves the
	 * ERG watts to keep heart rate in the band above, within ±10 % FTP of the
	 * target. Needs a band; never scored; rides alone.
	 */
	hrHold?: boolean;
}

export interface RepeatStep {
	type: 'repeat';
	times: number;
	/**
	 * Repeats nest. `flatten()` has always recursed, but this type used to forbid it,
	 * which made over-unders — sets of alternating efforts — impossible to express
	 * without writing every rep out by hand.
	 */
	steps: WorkoutStep[];
}

/** Armed sprint moment: no ERG target — trainer flips to slope mode for the window. */
export interface SprintStep {
	type: 'sprint';
	seconds: number;
}

/** Untargeted road riding in SIM; an absent start carries on from the last step. */
export interface RoadStep {
	type: 'road';
	seconds: number;
	fromM?: number;
}

export type WorkoutStep =
	RampStep | SteadyStep | RepeatStep | SprintStep | RoadStep;

export interface Workout {
	name: string;
	author?: string;
	steps: WorkoutStep[];
	/**
	 * The workout declaring its own execution score meaningless (#1400), which
	 * the server reads off this JSON when it saves the ride. Absent is scored.
	 * The ramp test is the only workout that sets it — its steps are targets
	 * the trainer holds the rider on, so the score would measure the trainer.
	 * The editor never writes it; it is not a per-workout setting.
	 */
	unscored?: boolean;
	/**
	 * The road it rides, by reference (#3051): the stored route and the
	 * stretch of it, with where each block ends on a road workout (#3026).
	 * The server attaches the reader's cut of the road on read; a profile is
	 * never sent back up.
	 */
	road?: WorkoutRoad;
}

export interface WorkoutRoad {
	routeId: string;
	fromM: number;
	toM: number;
	stepEndM?: number[];
	/**
	 * Attached on read, never sent back (byReference): the reader's cut of
	 * the road, packed and base64, starting `originM` metres along the
	 * owner's road (#3051).
	 */
	profile?: string;
	originM?: number;
	/** Attached with the profile, never sent back: the whole road, ending where it began (#4261). */
	loop?: boolean;
	/** Attached with the profile, never sent back: a free ride's slot 1 names it (#4283). */
	name?: string;
}

/** One entry of the flattened timeline — repeats expanded, absolute offsets. */
export interface Segment {
	kind: 'ramp' | 'steady' | 'sprint' | 'road';
	/** Optional start on the owner's road, for a road step. */
	fromM?: number;
	startSeconds: number;
	seconds: number;
	/** fractions of FTP at segment start/end (equal for steady); undefined for sprint and road */
	fromFraction?: number;
	toFraction?: number;
	/** absolute watts override (SteadyStep.watts) */
	watts?: number;
	/** cadence band carried from the step (steady only, display-only) */
	cadenceLow?: number;
	cadenceHigh?: number;
	/** HR band carried from the step (steady only, display-only, bpm) */
	hrLow?: number;
	hrHigh?: number;
	/** The band is held rather than shown (#67) — unscored. */
	hrHold?: boolean;
	/**
	 * Path into the original (unexpanded) step tree, for UI highlighting:
	 * `[i]` a top-level step, `[i, j]` a step inside a repeat. Every pass of a
	 * repeat carries the same path — the tree has one node per step, however
	 * many times it is ridden.
	 */
	stepPath: number[];
}

export interface TargetInfo {
	/** ERG watts to hold; null during sprint and road segments (SIM owns the trainer) */
	targetWatts: number | null;
	segment: Segment;
	segmentIndex: number;
	secondsIntoSegment: number;
	secondsRemainingInSegment: number;
	secondsRemainingTotal: number;
	/** The block ends at a metre of its road (#3499): its seconds left are an estimate. */
	byMetre?: boolean;
	/** true when t is past the end of the workout */
	done: boolean;
	/**
	 * The rider's trim that targetWatts carries (docs/SPEC.md: the target is
	 * the prescribed fraction × their bias). What the next block is told in
	 * too, or a rider at 90 % reads the prescribed number for it (#2835).
	 */
	bias: number;
}
