import { account } from '#lib/account.svelte.ts';
import { MaxBridgedGap, MinRideSamples } from '#lib/protocol.ts';
import {
	openingWatts,
	nudged,
	RAMP,
	rampWatts,
	snappedWatts,
	type FreeMode,
	type RampKind,
} from '#lib/ride/free-ride-controls.ts';
import { ergByRoad } from '#lib/ride/ride-grade.ts';
import { gearsEnabled } from '#lib/ride/gears-enabled.ts';
import { createRoadReadout } from '#lib/ride/road-readout.ts';
import { wayUp } from '#lib/ride/climb-repeats.ts';
import { createRoadLaps, type RoadSecond } from '#lib/ride/road-ride.ts';
import { homeRoad } from '#lib/ride/home-roads.ts';
import type { RideableRoute } from '#lib/ride/roads.ts';
import type { RideBatzen } from '#lib/ride/batzen.ts';
import {
	openRideBuffer,
	type BufferedSample,
	type RideBuffer,
	type RideMeta,
} from '#lib/ride/buffer.ts';
import { createLiveStats } from '#lib/ride/live-stats.svelte.ts';
import {
	uploadRide,
	type RideUpload,
	type SaveFailure,
} from '#lib/ride/save.ts';
import { outbox } from '#lib/ride/outbox.svelte.ts';
import { DEFAULTS } from '#lib/workout/guards.ts';
import { play } from '#lib/sound/cues.ts';

/** The empty, unscored workout a free ride saves as — a game's shape. */
export const FREE_RIDE_NAME = 'Free ride';
/** What the HUD calls a free ride: “Free ride · <road>” on one (#3678). */
export const freeRideLabel = (road?: { name?: string } | null): string =>
	road?.name ? `${FREE_RIDE_NAME} · ${road.name}` : FREE_RIDE_NAME;
export const FREE_RIDE_JSON = JSON.stringify({
	name: FREE_RIDE_NAME,
	unscored: true,
	steps: [],
});

/**
 * The free ride as it saves (#4248): on one of WattRoom's roads it carries
 * the road by reference, so the server saves it under the road's name; on
 * any other road the route row (or nothing, on a mate's) does the naming.
 */
export function freeRideJson(
	route: { id: string; road: { length: number } } | null | undefined,
): string {
	const home = route && homeRoad(route.id);
	if (!route || !home) return FREE_RIDE_JSON;
	return JSON.stringify({
		name: FREE_RIDE_NAME,
		unscored: true,
		steps: [],
		road: {
			routeId: home.routeId,
			fromM: 0,
			toM: Math.max(1, Math.round(route.road.length)),
		},
	});
}

export type FreeRideOutcome =
	| {
			saved: {
				id: string;
				xp?: number;
				batzen?: RideBatzen;
				/** Saved without its road: the sentence that says why (#4600). */
				roadLeftOff?: string;
			};
	  }
	/** `kept`: this device holds every second of it, checked (#4600). */
	| { failure: SaveFailure; kept: boolean }
	| { short: true };

/**
 * What a free ride whose save failed says after the server's words (#4600):
 * where the ride is now, and what happens next. "Kept on this device" only
 * when it was checked to be, which the card used to say regardless.
 */
export function notSavedLine(failure: SaveFailure, kept: boolean): string {
	if (!kept)
		return 'This browser could not keep a copy of it, so keep this page open and press Try again.';
	return failure.final
		? 'It is kept on this device, and Rides offers it to download.'
		: 'It is kept on this device and saves on its own once the server answers.';
}

/**
 * A ride's seconds as the crash buffer holds them (#4600): what a failed save
 * writes in one go, from the seconds the closing card shows.
 */
export function bufferedSamples(
	samples: RideUpload['samples'],
	startedAt: number,
): BufferedSample[] {
	return samples.map(({ hr, ...sample }, i) => ({
		...sample,
		seq: i + 1,
		heartRate: hr,
		at: startedAt + i * 1000,
	}));
}

/**
 * A free ride (ADR-0059): riding a voice channel with no session and no
 * workout. Lives on the channel connection beside the trainer, so it keeps
 * recording while the rider reads chat or picks a song.
 *
 * Armed by opening the Free ride surface, never by pedalling: a warm-up in
 * the Lounge before a session is not a ride of its own, and saving it would
 * put one on Strava. It records the seconds the rider pedals — a rest is not
 * ride time, as auto-paused time is not (docs/SPEC.md) — and it is kept in
 * the crash buffer, so a ride that never reaches End ride is offered back.
 *
 * It opens in grade, except on a one-gear setup (`singleSpeed`), where the
 * slope has no usable range and it opens in watts (#3203). Read when asked,
 * not when created: the profile arrives after the connection does.
 */
export function createFreeRide(deps: {
	ftp: () => number;
	singleSpeed?: () => boolean;
	/** The rider's weight, kg: a road's dot carries it (#3027). */
	kg?: () => number;
}) {
	let armed = $state(false);
	/**
	 * A warm-up or cool-down (#4100): ERG for its length, whatever the mode,
	 * then back to the mode it started from. `t` counts ridden seconds.
	 */
	let ramp = $state<{
		kind: RampKind;
		from: number;
		to: number;
		seconds: number;
		t: number;
		back: FreeMode;
	} | null>(null);
	/** The mode the rider picked; null until they pick one. */
	let picked = $state<FreeMode | null>(null);
	const mode = $derived<FreeMode>(
		ramp ? 'watts' : (picked ?? (deps.singleSpeed?.() ? 'watts' : 'grade')),
	);
	let grade = $state(0);
	let watts = $state<number | null>(null);
	/** The ramp that just ran its length, said for RAMP.doneSeconds. */
	let done = $state<{ kind: RampKind; left: number } | null>(null);
	let lastWatts = 0;
	/**
	 * The wall second of the last reading heard, and of the last one ridden
	 * (#4316): a silence is bridged only after a ridden second. A zero reading
	 * is heard, not ridden, and what follows it is a stop, never a gap.
	 */
	let heardAt = -1;
	let riddenAt = -1;
	const rampTarget = $derived(ramp && rampWatts(ramp, ramp.t));
	/**
	 * Ends a ramp at its current target. Run to its length it hands back to
	 * the mode it started from; ended early, manual control takes over the
	 * target in watts.
	 */
	function endRamp(early: boolean) {
		if (!ramp || rampTarget === null) return;
		watts = rampTarget;
		picked = early ? 'watts' : ramp.back;
		const { kind } = ramp;
		if (!early) done = { kind, left: RAMP.doneSeconds };
		ramp = null;
		// A ramp's start and end announce themselves (ux.md).
		play('split', {
			say: kind === 'warmup' ? 'Warm-up over' : 'Cool-down over',
		});
	}
	let startedAt = $state<number | null>(null);
	let seconds = $state(0);
	let saving = $state(false);
	let outcome = $state<FreeRideOutcome | null>(null);
	let samples: RideUpload['samples'] = [];
	/** The last ride's samples, kept past its end for its closing card. */
	let ridden = $state.raw<RideUpload['samples']>([]);
	// The bike computer's numbers (#3068, #3088): no blocks and no target —
	// a free ride is unscored — so its block numbers are the ride's.
	const live = createLiveStats(deps.ftp, () => deps.kg?.() ?? 0);
	let rideId = '';
	let buffer: RideBuffer | null = null;
	/**
	 * Whether this device is keeping the ride (#4600): null until the buffer
	 * answers, then its word, read again every second, as a store can stop
	 * mid-ride. The riding screen says false; the closing card says what End
	 * ride left.
	 */
	let kept = $state<boolean | null>(null);
	/** The last ride's upload and its buffer, while it is not on the account. */
	let unsaved: { ride: RideUpload; buffer: RideBuffer; rideId: string } | null =
		null;
	const metaOf = (
		id: string,
		started: number,
	): RideMeta & { ownerId: string | undefined } => ({
		rideId: id,
		ownerId: account.me?.id,
		startedAt: started,
		workoutName: FREE_RIDE_NAME,
		workoutJson: freeRideJson(onRoad?.route),
		...(saveOn && { routeId: saveOn.id }),
	});
	// A road is an attribute of the free ride, not a mode (#3027, decided
	// 2026-09-28): Grade reads Road on one, and Watts rides ERG by the road.
	let onRoad = $state.raw<{
		route: RideableRoute;
		laps: ReturnType<typeof createRoadLaps>;
	} | null>(null);
	let here = $state.raw<RoadSecond | null>(null);
	/**
	 * Climb repeats (#3193): up the road and down it at 0 % felt, over and
	 * over, in SIM only — Hells500's virtual rules ban ERG. A way into the
	 * free ride, not a mode: it saves as a free ride with its laps.
	 */
	let repeating = $state(false);
	const up = $derived(
		onRoad ? wayUp(onRoad.route.road, !!onRoad.route.loop) : null,
	);
	function repeat(on: boolean) {
		if (!onRoad || on === repeating || (on && up === null)) return;
		repeating = on;
		onRoad.laps.repeats = on ? up : null;
		play(on ? 'on' : 'off');
	}
	// The route a ride on it saves against: never a borrowed one (#3621).
	const saveOn = $derived(
		onRoad && !onRoad.route.borrowed ? onRoad.route : null,
	);
	const readoutAt = createRoadReadout();
	const road = $derived(
		onRoad && here
			? {
					id: onRoad.route.id,
					name: onRoad.route.name,
					length: onRoad.route.road.length,
					lap: onRoad.laps.lap,
					borrowed: !!onRoad.route.borrowed,
					/** It has no end: each lap rolls into the next (#4261). */
					loop: !!onRoad.route.loop,
					/** The road's own heights, for the Skyline (#3059). */
					profile: onRoad.route.road,
					/** This lap rides it back from the far end: `m` counts down. */
					reverse: onRoad.laps.reverse,
					/** Where this lap began: past 0 a resumed ride's or a mate's metre. */
					from: onRoad.laps.from,
					/** The tops climb repeats turned at (#3193). */
					ascents: onRoad.laps.ascents,
					/** Where it is, as the HUD says it (#3639). */
					readout: readoutAt(onRoad.route.road, here.m, onRoad.laps.reverse),
					...here,
				}
			: null,
	);

	/** The dot rides one second, `at` ms; where that second began, or null off a road. */
	function roll(watts: number, at: number): RoadSecond | null {
		const began = here;
		if (!onRoad) return began;
		const way = onRoad.laps.reverse;
		here = onRoad.laps.second(watts, at);
		// A repeat's turn at either end announces itself (ux.md).
		if (repeating && onRoad.laps.reverse !== way)
			play('split', { say: 'Turning round' });
		return began;
	}

	/**
	 * One ridden second, kept. The sample keeps where the second began, as the
	 * server's replay steps it (ADR-0074): a ride from km 0 keeps from_m 0 (#3615).
	 */
	function keep(
		second: { watts: number; cadence: number; hr: number },
		began: RoadSecond | null,
	) {
		// The upload's own fields: its decoder refuses anything else.
		const place = began && onRoad?.laps.fields(began);
		samples.push({ ...second, ...place });
		seconds = samples.length;
		live.push({ watts: second.watts, mps: here?.virtualMps });
		if (buffer) kept = buffer.crashSafe;
		buffer?.append({
			seq: samples.length,
			watts: second.watts,
			cadence: second.cadence,
			heartRate: second.hr,
			...place,
			at: Date.now(),
		});
	}

	/** The unsaved ride is on the account now; its card says so. */
	function settled(saved: { id: string; xp?: number; batzen?: RideBatzen }) {
		if (!unsaved) return;
		unsaved = null;
		outcome = { saved };
	}

	return {
		get armed() {
			return armed;
		},
		get mode() {
			return mode;
		},
		get grade() {
			return grade;
		},
		get watts() {
			return rampTarget ?? watts ?? openingWatts(deps.ftp());
		},
		/** The ramp running, its target and seconds left; null when none. */
		get ramp() {
			return ramp && rampTarget !== null
				? { kind: ramp.kind, target: rampTarget, left: ramp.seconds - ramp.t }
				: null;
		},
		/** The ramp that just ran its length; null a few seconds on. */
		get rampDone() {
			return done?.kind ?? null;
		},
		/** Climb repeats are on (#3193). */
		get repeats() {
			return repeating;
		},
		/** Climb repeats could start: a road with a way up, ridden in SIM. */
		get repeatable() {
			return up !== null && mode === 'grade';
		},
		/** Climb repeats on or off (#3193); never in watts, which is ERG. */
		setRepeats(on: boolean) {
			if (on && mode !== 'grade') return;
			repeat(on);
		},
		/** The road under the ride, and where on it; null off a road. */
		get road() {
			return road;
		},
		/**
		 * The watts the trainer holds: the rider's own in watts mode, or on a
		 * road the road's (ERG by the road, docs/SPEC.md); none in grade mode.
		 */
		get targetWatts() {
			if (mode !== 'watts') return 0;
			return road
				? ergByRoad(deps.ftp(), road.roadPct)
				: (rampTarget ?? watts ?? openingWatts(deps.ftp()));
		},
		/** Pedalled at least once since it was armed. */
		get recording() {
			return startedAt !== null;
		},
		/** The route it is on, to start it elsewhere along it. */
		get route(): RideableRoute | null {
			return onRoad?.route ?? null;
		},
		/** The ride's pedalled seconds; once it ends, the time it ended on. */
		get seconds() {
			return seconds;
		},
		get live() {
			return live.current;
		},
		get saving() {
			return saving;
		},
		/** What the ride that ended rode, second by second (#3686). */
		get ridden() {
			return ridden;
		},
		get outcome() {
			return outcome;
		},
		/**
		 * Whether this device is keeping the ride being ridden (#4600); null
		 * until its store answers. False is the riding screen's to say.
		 */
		get crashSafe() {
			return kept;
		},
		/** The ride that ended unsaved, by its buffer's id; null once saved. */
		get unsavedId() {
			return unsaved?.rideId ?? null;
		},
		/** When the ended ride that has not saved started (ISO 8601), for its .fit. */
		get unsavedStartedAt(): string | null {
			return unsaved?.ride.startedAt ?? null;
		},
		arm() {
			// A new arming is a new ride's clock; the last one's ended time
			// stays on screen until then (#3762).
			if (!armed && startedAt === null) seconds = 0;
			armed = true;
		},
		/**
		 * Stops counting without ending (UX-07): no second is recorded and the
		 * dot stays put. `arm()` carries the same ride on, `end()` saves it.
		 */
		disarm() {
			armed = false;
		},
		setMode(next: FreeMode) {
			endRamp(true);
			// SIM only (#3193): Watts is ERG, so it ends climb repeats.
			if (next === 'watts') repeat(false);
			if (next === 'watts' && watts === null) watts = openingWatts(deps.ftp());
			picked = next;
		},
		/**
		 * Onto a road, before the ride starts: a ride saved against a route is
		 * ridden on it from its first second. `from` is a resumed ride's metre.
		 */
		ride(route: RideableRoute, from = 0) {
			if (startedAt !== null) return;
			const laps = createRoadLaps(route.road, {
				kg: () => deps.kg?.() ?? 0,
				from,
				loop: route.loop,
			});
			ramp = null;
			repeating = false;
			onRoad = { route, laps };
			here = laps.second(0, Date.now());
		},
		/** Off the road again, before the ride starts. */
		leaveRoad() {
			if (startedAt !== null) return;
			repeating = false;
			onRoad = null;
			here = null;
		},
		/**
		 * At the end of the road (#3205): back the way you came, or from the
		 * start again — the same ride, one more lap.
		 */
		turn(way: 'back' | 'again') {
			if (!onRoad || !here?.atEnd) return;
			onRoad.laps.turn(way);
			// The lap's first sample stands where it starts (#3117): the
			// server's replay rides each lap from there.
			here = onRoad.laps.start();
		},
		/**
		 * "Ride with <name>" (#3117): to a channel-mate's metre on this road,
		 * their way along it. Before the ride starts, the road starts there;
		 * once it has, the next lap does, at the speed you were riding.
		 */
		rideWith(m: number, reverse: boolean) {
			if (!onRoad) return;
			if (startedAt === null) {
				onRoad = {
					route: onRoad.route,
					laps: createRoadLaps(onRoad.route.road, {
						kg: () => deps.kg?.() ?? 0,
						from: m,
						reverse,
						loop: onRoad.route.loop,
					}),
				};
				if (repeating) onRoad.laps.repeats = up;
			} else onRoad.laps.jump(m, reverse);
			here = onRoad.laps.start();
		},
		/**
		 * Warm up or Cool down, off a road. Cool down falls from the target
		 * held, or in grade mode from the last second's watts.
		 */
		startRamp(kind: RampKind, minutes: number) {
			if (onRoad) return;
			const ftp = deps.ftp();
			const held = mode === 'watts' ? (watts ?? openingWatts(ftp)) : lastWatts;
			const floor = RAMP.cooldownFloor * ftp;
			ramp = {
				kind,
				...(kind === 'warmup'
					? { from: RAMP.warmup.from * ftp, to: RAMP.warmup.to * ftp }
					: { from: Math.max(snappedWatts(held), floor), to: floor }),
				seconds: minutes * 60,
				t: 0,
				back: mode,
			};
			done = null;
			if (kind === 'warmup') play('harder', { say: 'Warm-up started' });
			else play('easier', { say: 'Cool-down started' });
		},
		/** Stop: the ramp's target stays held, in watts. */
		stopRamp() {
			endRamp(true);
		},
		nudge(dir: 1 | -1) {
			// A tap in a ramp steps from its target, in watts.
			endRamp(true);
			if (mode === 'grade') grade = nudged('grade', grade, dir);
			else watts = nudged('watts', watts ?? openingWatts(deps.ftp()), dir);
		},
		/** One counted second from the trainer, while no session drives it. */
		second(sample: {
			watts: number;
			cadence: number;
			hr: number;
			/** On a road, the dot's speed: a coasted descent is ridden (#3056). */
			virtualMps?: number;
			/** ms epoch; the road's dot moves by the time between samples. */
			at?: number;
		}) {
			const wallSecond = Math.floor((sample.at ?? Date.now()) / 1000);
			const silent =
				riddenAt >= 0 && heardAt === riddenAt ? wallSecond - riddenAt - 1 : 0;
			heardAt = wallSecond;
			if (!armed) return;
			const ridden = () =>
				sample.watts > 0 ||
				sample.cadence > 0 ||
				(here?.virtualMps ?? sample.virtualMps ?? 0) > DEFAULTS.ridingMps;
			// A reading that landed a second late leaves the one before it empty,
			// and the ride is its count of seconds. A short silence is drawn as a
			// line between the two readings (#4316), and on a road the dot rides
			// each of its seconds (#4831). A longer silence is a gap.
			const before = startedAt === null ? undefined : samples.at(-1);
			let passed = 1;
			if (before && ridden() && silent > 0 && silent <= MaxBridgedGap) {
				passed += silent;
				const line = (from: number, to: number, step: number) =>
					Math.round(from + ((to - from) * step) / (silent + 1));
				const both = (from: number, to: number, step: number) =>
					from > 0 && to > 0 ? line(from, to, step) : 0;
				for (let step = 1; step <= silent; step++) {
					const watts = line(before.watts, sample.watts, step);
					const from = roll(watts, (riddenAt + step) * 1000);
					keep(
						{
							watts,
							cadence: both(before.cadence, sample.cadence, step),
							hr: both(before.hr, sample.hr, step),
						},
						from,
					);
				}
			}
			// On a road the dot moves first: whether this second counts reads
			// its speed, and the trainer's next grade is read where it lands.
			const began = roll(sample.watts, sample.at ?? Date.now());
			if (!ridden()) return;
			lastWatts = sample.watts;
			if (done && (done.left -= passed) <= 0) done = null;
			if (ramp && (ramp.t += passed) >= ramp.seconds) endRamp(false);
			if (startedAt === null) {
				startedAt = Date.now();
				outcome = null;
				samples = [];
				riddenAt = -1;
				live.reset();
				rideId = crypto.randomUUID();
				buffer = null;
				kept = null;
				unsaved = null;
				const opening = rideId;
				void openRideBuffer(metaOf(rideId, startedAt)).then((opened) => {
					// Still this ride, and still riding: End ride before the store
					// answered keeps the ride its own way.
					if (rideId === opening && startedAt !== null) {
						buffer = opened;
						kept = opened.crashSafe;
					} else opened.release();
				});
			}
			riddenAt = wallSecond;
			keep(
				{ watts: sample.watts, cadence: sample.cadence, hr: sample.hr },
				began,
			);
		},
		/**
		 * End ride: disarms, and saves what was ridden — or lets a misclick go,
		 * under docs/SPEC.md's minute. A failed save stays on this device, all of
		 * it and checked (#4600), which is what offers it back; `kept` says
		 * whether it did.
		 */
		async end(): Promise<FreeRideOutcome | null> {
			armed = false;
			ramp = null;
			if (startedAt === null || saving) return null;
			const began = startedAt;
			const ride: RideUpload = {
				workoutName: FREE_RIDE_NAME,
				workoutJson: freeRideJson(onRoad?.route),
				startedAt: new Date(began).toISOString(),
				samples,
				...(saveOn && {
					routeId: saveOn.id,
					drive:
						mode === 'watts'
							? ('ergByRoad' as const)
							: gearsEnabled()
								? ('gears' as const)
								: ('sim' as const),
				}),
			};
			const ended = buffer;
			const id = rideId;
			startedAt = null;
			ridden = samples;
			samples = [];
			// The buffer never offers a ride this short back either.
			if (ride.samples.length < MinRideSamples) {
				ended?.end();
				outcome = { short: true };
				return outcome;
			}
			saving = true;
			const result = await uploadRide(ride);
			if ('saved' in result) {
				saving = false;
				ended?.end();
				outcome = result;
				return result;
			}
			// Not saved: every second onto the device before anything says it is
			// kept (#4600). A store that never answered the ride's first second
			// gets its chance now.
			const store = ended ?? (await openRideBuffer(metaOf(id, began)));
			kept = await store.keep(bufferedSamples(ride.samples, began), {
				drive: ride.drive,
				...(result.failure.final && { refused: result.failure.message }),
			});
			// No longer recorded: a ride to offer back (#2617).
			store.release();
			saving = false;
			unsaved = { ride, buffer: store, rideId: id };
			outcome = { failure: result.failure, kept };
			if (kept && !result.failure.final) outbox.kick();
			return outcome;
		},
		/** Try again (#4600): the same upload; the server keys it on its start. */
		async retry(): Promise<void> {
			const last = unsaved;
			if (!last || saving) return;
			saving = true;
			const result = await uploadRide(last.ride);
			saving = false;
			if (unsaved !== last) return;
			if ('saved' in result) {
				last.buffer.end();
				settled(result.saved);
			} else outcome = { failure: result.failure, kept: kept ?? false };
		},
		/**
		 * The unsaved ride reached the account some other way, the outbox
		 * (#4600), which took it off the device as well. True when it was this
		 * ride's, so the card says it and no toast doubles it.
		 */
		claim(id: string, saved: { id: string; xp?: number; batzen?: RideBatzen }) {
			if (unsaved?.rideId !== id) return false;
			settled(saved);
			return true;
		},
	};
}

export type FreeRide = ReturnType<typeof createFreeRide>;
