import { byReference } from '#lib/workout/road-workout.ts';
import { account } from '#lib/account.svelte.ts';
import { pairError } from '#lib/ble/pair-error.ts';
import type { Trainer } from '#lib/ble/trainer.ts';
import type { RideBatzen } from '#lib/ride/batzen.ts';
import { openRideBuffer, type RideBuffer } from '#lib/ride/buffer.ts';
import { outbox } from '#lib/ride/outbox.svelte.ts';
import {
	recordingUpload,
	uploadRide,
	type RideUpload,
	type SaveFailure,
} from '#lib/ride/save.ts';
import { bufferedRecording } from '#lib/ride/ride-alone-save.ts';
import { replan } from '#lib/ride/ride-alone-session.ts';
import { sensors } from '#lib/sensors.svelte.ts';
import { wireMetrics } from '#lib/session/wire.ts';
import { createRideSession } from '#lib/workout/session.svelte.ts';
import type { Workout } from '#lib/workout/types.ts';

type RideSession = ReturnType<typeof createRideSession>;

export type OwnRideOutcome =
	| { saved: string | null; xp?: number; batzen?: RideBatzen }
	/** `kept`: this device holds every second of it, checked (#4600). */
	| { failure: SaveFailure; kept: boolean }
	| { nothing: true };

/**
 * What an own workout whose save failed says after the server's words: where
 * the ride is now and what happens next, as a ride alone says it. A refusal
 * the server would repeat is not kept, and its words say why.
 */
export function ownNotSavedLine(failure: SaveFailure, kept: boolean): string {
	if (failure.final) return '';
	return kept
		? 'It is kept on this device and saves on its own once the server answers.'
		: 'This browser could not keep a copy of it, so keep this page open and press Try again.';
}

/**
 * Your own workout, beside the channel's session (#2329, ADR-0059 amended):
 * picked from the same library as /ride and ridden on the ride-alone
 * lifecycle — the 3 s count-in, your own clock with +1 min and Skip block,
 * saved and scored like a ride alone. Its live numbers go to whoever has the
 * channel open, as a free ride's do; the workout's name and steps go to
 * nobody. It is a spectator of any session: nothing of it counts there, and
 * joining the session saves it first.
 *
 * It borrows the channel's trainer for the ride and hands it back at the end,
 * so the channel keeps one trainer and one control channel to it (#521). It
 * lives on the connection beside the free ride, so it keeps riding while the
 * rider reads chat or picks a song.
 */
export function createOwnRide(deps: {
	ride: { handOff(): Trainer | null; ride(next: Trainer): Promise<void> };
	live: { sendMetrics(payload: ReturnType<typeof wireMetrics>): void };
	profile: {
		readonly current: {
			ftp: number;
			shareHr: boolean;
			sprintGrade: number;
			singleSpeed: boolean;
			kg: number;
		};
	};
	joined: () => boolean;
	/** The free ride this one replaces, saved first as joining a session does. */
	endFreeRide: () => Promise<unknown>;
}) {
	let session = $state<RideSession | null>(null);
	let workout = $state<Workout | null>(null);
	let error = $state<string | null>(null);
	let saving = $state(false);
	let outcome = $state<OwnRideOutcome | null>(null);
	let noCrashSafety = $state(false);
	let buffer: RideBuffer | undefined;
	let borrowed: Trainer | null = null;
	let saved = false;
	/** The ride that ended unsaved: its upload and its seconds, until the account has it. */
	let unsaved: {
		rideId: string;
		upload: RideUpload;
		buffer: RideBuffer | undefined;
		current: RideSession;
	} | null = null;

	/** The trainer goes back to the channel, still paired, for the free ride or the session. */
	function giveBack() {
		const trainer = borrowed;
		borrowed = null;
		if (trainer) void deps.ride.ride(trainer);
	}

	async function save(
		current: RideSession,
		rode: Workout,
		back = true,
	): Promise<OwnRideOutcome | null> {
		if (saved) return null;
		saved = true;
		// The one it ended on: "Pair again" may have changed it, and a lost one
		// would open the browser's chooser with nobody asking.
		borrowed =
			back && current.trainerStatus !== 'disconnected' ? current.trainer : null;
		giveBack();
		if (!back) void current.trainer.disconnect();
		const ended = buffer;
		buffer = undefined;
		if (current.recording.length === 0) {
			ended?.end();
			outcome = { nothing: true };
			return outcome;
		}
		unsaved = {
			rideId: String(current.startedAt.getTime()),
			upload: recordingUpload(rode, current.startedAt, current.recording),
			buffer: ended,
			current,
		};
		return send(unsaved);
	}

	/** One try at the account; the first, or Try again. */
	async function send(last: NonNullable<typeof unsaved>) {
		saving = true;
		const result = await uploadRide(last.upload);
		saving = false;
		if ('saved' in result) {
			// On the account: NOW it stops being a ride to recover.
			last.buffer?.end();
			if (unsaved === last) settled(result.saved);
			return outcome;
		}
		// Saved meanwhile by the outbox, or let go: that answer stands.
		if (unsaved !== last) return outcome;
		// A refusal the server would repeat is not a ride to recover.
		let kept = false;
		if (result.failure.final) {
			last.buffer?.end();
			unsaved = null;
		} else {
			// Every second onto the device before anything says it is kept
			// (#4600), then offered back, and sent again on its own.
			kept =
				!!last.buffer &&
				(await last.buffer.keep(bufferedRecording(last.current)));
			last.buffer?.release();
			if (kept) outbox.kick();
			if (unsaved !== last) return outcome;
		}
		outcome = { failure: result.failure, kept };
		return outcome;
	}

	/** The unsaved ride is on the account now; its card says so. */
	function settled(on: { id: string; xp?: number; batzen?: RideBatzen }) {
		unsaved = null;
		outcome = { saved: on.id || null, xp: on.xp, batzen: on.batzen };
	}

	/**
	 * The outbox saved a ride (#4600): this one's card says Saved, and no
	 * toast doubles it.
	 */
	function claim(
		rideId: string,
		on: { id: string; xp?: number; batzen?: RideBatzen },
	) {
		if (unsaved?.rideId !== rideId) return false;
		settled(on);
		return true;
	}
	$effect(() => outbox.claim(claim));

	$effect(() => {
		if (session?.state === 'done' && workout) void save(session, workout);
	});
	// Joining the session saves this ride first (ADR-0059). On the step in,
	// not on being in: the roster says "in" for a tick after Leave the ride.
	let wasJoined = false;
	$effect(() => {
		const now = deps.joined();
		if (now && !wasJoined && session && session.state !== 'done')
			session.stop();
		wasJoined = now;
	});

	return {
		/** The ride, from the count-in to its summary; null when there is none. */
		get session() {
			return session;
		},
		get workout() {
			return workout;
		},
		/** Why it could not start: persistent, beside the picker's way back in. */
		get error() {
			return error;
		},
		get saving() {
			return saving;
		},
		get outcome() {
			return outcome;
		},
		get noCrashSafety() {
			return noCrashSafety;
		},
		/** It holds the channel's trainer: counting in or riding. */
		get riding() {
			return !!session && session.state !== 'done';
		},
		async start(next: Workout) {
			if (session && session.state !== 'done') return;
			error = null;
			outcome = null;
			unsaved = null;
			saved = false;
			await deps.endFreeRide();
			const trainer = deps.ride.handOff();
			if (!trainer) {
				error =
					'Pair your trainer first: the workout needs something to hold its targets.';
				return;
			}
			borrowed = trainer;
			const startedAt = Date.now();
			try {
				buffer = await openRideBuffer({
					rideId: String(startedAt),
					ownerId: account.me?.id,
					startedAt,
					workoutName: next.name,
					workoutJson: JSON.stringify(byReference(next)),
					...(next.road && { routeId: next.road.routeId }),
				});
				noCrashSafety = !buffer.crashSafe;
				const profile = deps.profile.current;
				const ride = createRideSession({
					trainer,
					workout: next,
					ftp: profile.ftp,
					kg: () => deps.profile.current.kg,
					startedAt,
					borrowed: true,
					readings: () => sensors.readings,
					sprint: () => ({
						grade: deps.profile.current.sprintGrade,
						singleSpeed: deps.profile.current.singleSpeed,
					}),
					onPlan: (planned) => replan(buffer, planned),
					onRecord: (sample) => {
						buffer?.append({
							...sample,
							seq: sample.second + 1,
							at: Date.now(),
						});
						// Your numbers, as a free ride's go to the call (ADR-0059).
						deps.live.sendMetrics(
							wireMetrics(
								{ ...sample, from: {} },
								deps.profile.current.shareHr,
								sample.bias,
								sample.released,
							),
						);
					},
				});
				workout = next;
				session = ride;
				await ride.start();
			} catch (cause) {
				session = null;
				workout = null;
				buffer?.end();
				buffer = undefined;
				giveBack();
				error = pairError(cause);
			}
		},
		/** Changed their mind during the count-in (#1800): nothing ridden, nothing saved. */
		cancel() {
			const lost = session?.trainerStatus === 'disconnected';
			const back = session?.abort();
			if (lost) borrowed = null;
			else if (back) borrowed = back;
			session = null;
			workout = null;
			buffer?.end();
			buffer = undefined;
			giveBack();
		},
		/**
		 * Leaving the channel ends it and saves it — the rider left the
		 * channel, not the ride. The trainer goes with the channel, not back
		 * to it; its answer arrives after the page has gone.
		 */
		leave(): Promise<OwnRideOutcome | null> {
			if (!session || session.state === 'done' || !workout)
				return Promise.resolve(null);
			session.stop();
			return save(session, workout, false);
		},
		/** Try again (#4600): the same upload; the server keys it on its start. */
		async retry(): Promise<OwnRideOutcome | null> {
			if (!unsaved || saving) return null;
			return send(unsaved);
		},
		/**
		 * Off the summary and back to the channel's free ride. An unsaved ride
		 * this device kept is the outbox's now, which says when it saves.
		 */
		dismiss() {
			if (session && session.state !== 'done') return;
			session = null;
			workout = null;
			outcome = null;
			unsaved = null;
			error = null;
		},
	};
}

export type OwnRide = ReturnType<typeof createOwnRide>;
