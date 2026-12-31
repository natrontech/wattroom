import { arbitrate } from '#lib/ble/arbitrate.ts';
import { DEFAULT_PROFILE } from '#lib/profile.svelte.ts';
import type { TrainerSample } from '#lib/ble/trainer.ts';
import { createActuator } from '#lib/ride/actuation.svelte.ts';
import { bandHits, describeBlock, hudBlock, leadIn } from './block';
import { createRiderGuards } from './rider-guards.svelte';
import { wireSoloGuards } from './solo-guards';
import { createHrHold } from './hr-hold.svelte';
import { countsToward, createRideRecord } from './ride-record.svelte';
import { createLiveStats } from '#lib/ride/live-stats.svelte.ts';
import { createRideClock } from './ride-clock.svelte';
import { createRideLife } from './ride-life.svelte';
import { createRoadDot } from './road-dot.svelte';
import { createRideHud } from './ride-hud';
import { hudMap } from '#lib/ride/map-view.ts';
import { createSoloAim } from './solo-aim.svelte';
import { isOpenRoad, riddenWorkout, type RiddenPart } from './ridden';
import type { RideOptions, RideState } from './ride-state';
import type { Workout } from './types';

/**
 * Owns one ride: advances the workout clock, holds the trainer on target, and
 * implements the rider controls from #13. Deliberately not a Svelte component —
 * the screen renders this, it does not own it.
 */
export function createRideSession({
	trainer,
	workout: first,
	ftp,
	now = Date.now,
	startedAt: startedAtMs,
	readings = () => ({}),
	sprint = () => ({
		grade: DEFAULT_PROFILE.sprintGrade,
		singleSpeed: DEFAULT_PROFILE.singleSpeed,
	}),
	onRecord,
	onPlan,
	kg = () => 0,
	ask = () => 0,
	borrowed = false,
}: RideOptions) {
	const startedAt = new Date(startedAtMs ?? now());
	let sample = $state<TrainerSample | null>(null);
	/**
	 * Auto-pause and the spiral release, shared with the group path so a rider
	 * gets the same protection in a session as alone (#788).
	 */
	const guards = createRiderGuards();
	const record = createRideRecord(ftp);
	// The bike computer's numbers (#3068, #3088), one second per recorded one.
	const live = createLiveStats(() => ftp, kg);
	// A step that holds heart rate moves its own watts (#67).
	const hrHold = createHrHold(ftp);
	const life = createRideLife(trainer, {
		onSample,
		tick,
		now,
		state: () => state,
		back: () => actuator.reissue(),
		swapped: () => {
			actuator.release();
			applyTarget();
		},
	});
	/** The ride's life, and while it rides, the guards' word on how (#3369). */
	const state = $derived<RideState>(
		life.life === 'riding' ? guards.phase : life.life,
	);

	// The workout under way; a change mid-ride (#4257) swaps it, its clock
	// from its first block, and keeps the ride, its record and the road.
	let workout = $state.raw(first);
	/** The workouts ridden before this one, each with how far it got. */
	let ridden = $state.raw<RiddenPart[]>([]);
	/** The end of the furthest second recorded on this workout: where it is cut. */
	let reached = 0;
	/** Puts the skipped block back under way, once the clock is back in it. */
	let backInBlock: (() => void) | undefined;
	/** Blocks of the workouts before this one, so a block's numbers start over. */
	let blocksBefore = 0;
	// Whole seconds: a road's clock is fractional, and a step is not. The
	// workout as ridden, with the minutes +1 min added (#4445).
	const part = (): RiddenPart => ({
		workout: clock.workout,
		reached: Math.min(clock.total, Math.ceil(Math.max(reached, clock.seconds))),
	});
	/** Every workout ridden, this one whole: what the crash buffer keeps. */
	const planned = () =>
		riddenWorkout([
			...ridden,
			{ workout: clock.workout, reached: clock.total },
		]);

	// A road workout's blocks end at their metres (#3499): the dot's
	// position is the clock.
	const dot = createRoadDot(first, kg);
	const clockOf = (w: Workout) =>
		createRideClock(w, ftp, {
			bias: () => aim.bias,
			// No sprint counts down on screen while the ride waits for its trainer.
			over: () => state === 'done' || guards.away,
			road: dot.position,
		});
	let clock = $state.raw(clockOf(first));
	// No workout, the road on (#4277): the ride reads as a free ride on that
	// road does, its own time and no end, not the six hours it may last.
	const open = $derived(isOpenRoad(workout));

	const actuator = createActuator(() => life.trainer);
	const aim = createSoloAim({
		actuator,
		clock: () => clock,
		guards,
		hrHold,
		state: () => state,
		sample: () => sample,
		sprint,
		ftp,
		road: dot,
		open: () => open,
		ask,
	});
	const applyTarget = aim.apply;
	const guarding = wireSoloGuards(guards, {
		state: () => state,
		prescribed: () => aim.prescribed,
		actuate: applyTarget,
		record,
		end: finish,
		now,
		ridingSince: () => life.ridingSince,
	});

	// The HUD hears each sample once it is taken, the dot moved: slot 1 and
	// the HUD then say the same second of the road (#3639).
	function onSample(raw: TrainerSample) {
		take(raw);
		publish();
	}

	/** One second on the road, and the workout second it leaves the rider at. */
	function rideRoad(watts: number, at: number) {
		const virtualMps = dot.second(watts, at)?.virtualMps;
		return { virtualMps, ...dot.fields(), clock: clock.seconds };
	}

	function take(raw: TrainerSample) {
		// A paired power meter outranks the trainer, and a dedicated cadence sensor
		// outranks both (RESEARCH.md §11). Resolved here so the whole ride — targets,
		// auto-pause, execution, the .fit — reads one agreed set of numbers.
		const metrics = arbitrate({ trainer: raw, sensors: readings() }, raw.at);
		actuator.sample(raw);
		// After the end nothing is recorded (#1795): the trainer is let go,
		// but a sample already in flight — or a test's — must not stretch the
		// export past the ride the account was handed.
		if (state === 'done') return;
		const next: TrainerSample = {
			watts: metrics.watts,
			cadence: metrics.cadence,
			heartRate: metrics.heartRate,
			at: raw.at,
		};
		sample = next;
		// Stamped with when the heart rate was measured, not when this sample
		// arrived: a silent strap must age into lost, not stay fresh (#3517).
		hrHold.reading(metrics.heartRate, metrics.heartRateAt ?? raw.at);
		// Nothing is ridden during the count-in (#1800): the sample is kept, so
		// the numbers are live the instant the clock starts, but the record, the
		// score and the guards belong to a ride that has not begun.
		if (state === 'countdown') return;
		// The record and the score admit one sample per ride second; the
		// guards look at every one — a stop is noticed by the sample that
		// stopped, not by the second's first.
		const admit = record.admits(raw.at);
		// On a road a coasted descent is riding (#3056).
		const pedalling = guarding.sample(
			{ ...next, virtualMps: dot.here?.virtualMps },
			admit,
		);
		if (!admit) return;
		// The trainer is back and the rider is not: the dot stays where it stopped.
		if (dot.here && guards.away && state === 'autopaused') return;
		// The seconds missed first, then this one: on a road the dot rides each.
		for (const bridged of record.bridge(
			raw.at,
			clock.seconds,
			next,
			!guards.scoring,
			dot.pinned && { pinned: !!dot.position, second: rideRoad },
		)) {
			onRecord?.(bridged);
			live.push({
				watts: bridged.watts,
				block: blocksBefore + clock.info.segmentIndex,
				mps: dot.here?.virtualMps,
			});
		}
		const place = dot.pinned && rideRoad(next.watts, raw.at);
		// The upload keeps the whole second (save.ts): this one ends a second on.
		reached = Math.max(reached, Math.floor(clock.seconds) + 1);
		const recorded = record.add(
			raw.at,
			clock.seconds,
			{ ...next, ...place },
			aim.bias,
			!guards.scoring,
		);
		onRecord?.(recorded);
		const target = aim.target;
		const scored = countsToward({
			state,
			target,
			pedalling,
			segment: clock.info.segment,
		});
		live.push({
			watts: next.watts,
			block: blocksBefore + clock.info.segmentIndex,
			target: scored ? target : undefined,
			...bandHits(clock.info.segment, next.cadence, next.heartRate ?? 0),
			mps: dot.here?.virtualMps,
		});
		if (scored) record.score(next.watts, target, aim.bias);
	}

	const publish = createRideHud({
		get label() {
			return workout.name;
		},
		state: () => state,
		sample: () => sample,
		target: () => aim.target,
		remaining: () => (open ? 0 : clock.total - clock.seconds),
		elapsed: () => (open ? live.current.seconds : undefined),
		block: () =>
			open || !clock.segments.length
				? undefined
				: hudBlock(describeBlock(clock.info, clock.segments, workout, ftp)),
		ridingSince: () => life.ridingSince,
		now,
		road: () => dot.summary?.readout,
		speedKph: () => live.current.speedKph,
		map: () =>
			dot.summary &&
			hudMap({
				road: dot.summary.road,
				m: dot.summary.along,
				reverse: dot.summary.reverse,
			}),
	});

	/**
	 * Advance the ride by `seconds`. Normally one, but a throttled or delayed tick
	 * reports the seconds it actually covers (#51) — the ride catches up in a jump
	 * rather than running slow for as long as the tab stays hidden.
	 */
	function tick(seconds = 1) {
		// The count-in runs on the ride's own clock (#1800), so the digit on
		// screen and the 3-2-1 cue cannot drift apart — and a throttled tab
		// catches up here the way the ride does. The workout clock, the score
		// and the first ERG write all wait for it.
		if (state === 'countdown') {
			if (life.countIn(seconds)) {
				applyTarget();
				clock.sync();
			}
			return;
		}
		publish();
		if (guarding.tick(seconds)) {
			if (guards.lost) clock.sync();
			// Seconds this page slept through, dropped.
			else if (seconds > 1 && state === 'running') clock.resync();
			return;
		}
		clock.advance(seconds);
		if (clock.seconds >= clock.total) {
			finish();
			return;
		}
		hrHold.tick(clock.info.segment, now());
		applyTarget();
		clock.sync();
	}

	/**
	 * The end of the ride, whichever door it came through: the clock running
	 * out, a rider gone (#2622) or End. It used to live in stop() alone
	 * (#1795), so riding a workout to its end left the link open, the screen
	 * awake and the recorder running under the summary.
	 */
	function finish() {
		if (!life.end(borrowed)) return;
		actuator.release();
		clock.sync();
	}

	return {
		get segments() {
			return clock.segments;
		},
		/** The workout's length; 0 with no workout, which has no end (#4277). */
		get total() {
			return open ? 0 : clock.total;
		},
		/** The workout under way (#4257): the one the ride started with until changed. */
		get workout() {
			return workout;
		},
		/** Every workout this ride rode, as it saves: one, until a change. */
		get ridden() {
			return riddenWorkout([...ridden, part()]);
		},
		/** The same with this workout whole: what a ride recovered after a crash saves as. */
		get planned() {
			return planned();
		},
		/**
		 * Ride `next` from its first block, here (#4257): the ride, its record,
		 * its score so far and its place on the road carry on. Only while it
		 * rides; the page puts `next` on the road where the dot is.
		 */
		changeWorkout(next: Workout) {
			if (state === 'idle' || state === 'countdown' || state === 'done') return;
			ridden = [...ridden, part()];
			blocksBefore += clock.segments.length;
			record.changeWorkout(ridden.reduce((t, p) => t + p.reached, 0));
			reached = 0;
			dot.follow(next);
			workout = next;
			clock = clockOf(next);
			applyTarget();
			clock.sync();
			publish();
			onPlan?.(planned());
		},
		/** The workout's clock; with no workout, the whole ride's (#4277). */
		get elapsed() {
			return open ? live.current.seconds : clock.seconds;
		},
		get state() {
			return state;
		},
		get sample() {
			return sample;
		},
		get trace() {
			return record.trace;
		},
		/** The ride's live numbers so far (#3068). */
		get live() {
			return live.current;
		},
		/** The ride as recorded, for .fit export. */
		get recording() {
			return record.recording;
		},
		get startedAt() {
			return startedAt;
		},
		/** The FTP the workout's targets are shares of. */
		get ftp() {
			return ftp;
		},
		get target() {
			return aim.target;
		},
		get bias() {
			return aim.bias;
		},
		get info() {
			return clock.info;
		},
		get execution() {
			return record.execution;
		},
		/** False when the workout prescribed nothing to score (#1454, #1544). */
		get scored() {
			return record.scored;
		},
		get inBand() {
			return aim.inBand;
		},
		get resumeIn() {
			return guards.resumeIn;
		},
		/** The rider paused the ride (#3217): clock, score and target wait for Resume. */
		get held() {
			return guards.held;
		},
		/**
		 * Paused because the trainer is gone (docs/spec/riding.md): it goes on
		 * once the trainer is back and the rider pedals.
		 */
		get trainerGone() {
			return state === 'autopaused' && guards.lost;
		},
		/** Stops the clock and releases the target, until resume(). Only while riding. */
		pause() {
			if (state !== 'running' && state !== 'autopaused' && state !== 'resuming')
				return;
			if (guards.hold()) applyTarget();
		},
		resume() {
			guards.resume();
		},
		get spiralActive() {
			return guards.spiralActive;
		},
		/** A heart-rate hold with no fresh heart rate: holding its watts (#67). */
		get hrHoldLost() {
			return hrHold.lost;
		},
		/** The trainer this ride holds, for the recovery card (#1847). */
		get trainerName() {
			return life.trainer.name;
		},
		/** The trainer it rides on now: another than it began on, after a repair. */
		get trainer() {
			return life.trainer;
		},
		get trainerStatus() {
			return life.status;
		},
		/** Ride on with another trainer (#1847): see the life's repair. */
		repair: life.repair,
		/** The sprint block on screen, or the one about to be — null otherwise. */
		get sprint() {
			return clock.window;
		},
		/**
		 * The 3-2-1 before a harder block, 0 when none is near; undefined while
		 * the clock stands, so a pause never says a second twice.
		 */
		get leadIn() {
			return state === 'running'
				? leadIn(clock.info, clock.segments, workout, ftp)
				: undefined;
		},
		/** Seconds left in the count-in — 0 unless `state` is `countdown`. */
		get countdownRemaining() {
			return life.countdownRemaining;
		},
		start: life.start,
		abort: life.abort,
		stop: finish,
		nudgeBias: aim.nudgeBias,
		/** Road or Watts with no workout on the road (#4283). */
		get drive() {
			return aim.drive;
		},
		/** The watts ERG by the road asks in Watts, before the guards; null in Road. */
		get roadWatts() {
			return aim.roadWatts;
		},
		setDrive: aim.setDrive,
		atEnd: actuator.atEnd,
		easierHarder: aim.easierHarder,
		/** The virtual gear Easier and Harder move (ADR-0084), for slot 1 and RIDE. */
		get gear() {
			return actuator.gear;
		},
		get sim() {
			return actuator.sim;
		},
		/** Jump to the start of the next block; false when there is none. */
		skip(): boolean {
			const left = clock.info.segmentIndex;
			const roll = dot.mark();
			const hold = hrHold.mark();
			if (!clock.skip()) return false;
			backInBlock = () => {
				// Back after the block's own end: the next one runs as it is.
				if (clock.info.segmentIndex !== left) return;
				roll(clock.info.segment);
				hold();
			};
			applyTarget();
			clock.sync();
			return true;
		},
		/** The last Skip can be taken back: until End or another workout. */
		get skipped() {
			return state !== 'done' && clock.skipped;
		},
		/**
		 * Take the last Skip back (see the clock's undoSkip). `reached` stays:
		 * the seconds ridden past the Skip are recorded on the block they were
		 * ridden in, so a workout changed after must not be cut before them.
		 */
		undoSkip() {
			if (state === 'done' || !clock.undoSkip()) return;
			backInBlock?.();
			applyTarget();
			clock.sync();
		},
		/** Lengthen the block under way (see the clock's extend). */
		extend(seconds: number) {
			if (!clock.extend(seconds)) return;
			applyTarget();
			clock.sync();
			onPlan?.(planned());
		},
		/**
		 * A road workout's place on its road (#3499): where the dot is and
		 * where the ride ends, in metres along the owner's road. Null off one.
		 */
		get road() {
			return dot.summary;
		},
		/** Exposed for the ride screen's clock display and tests. */
		tick,
		onSample,
	};
}
