import { channelConnection } from '#lib/channel/connection.svelte.ts';
import { FtmsTrainer } from '#lib/ble/ftms.ts';
import { pairError } from '#lib/ble/pair-error.ts';
import type {
	Trainer,
	TrainerSample,
	TrainerStatus,
} from '#lib/ble/trainer.ts';
import { type PairState, trainerState } from '#lib/session/sensor-status.ts';
import {
	quietFault,
	TRAINER_LOST,
	type TrainerFault,
} from '#lib/session/sensor-status.ts';

/**
 * The trainer of the SOLO screens — /ride, /ramp and Settings › Equipment
 * (#611). One of these exists, held by `soloTrainer()` at the foot of this
 * file; the factory stays exported for the tests, which want a fresh one.
 *
 * A voice channel holds its BLE connection for as long as you stand in it
 * (`session/ride.svelte.ts`, #521). The solo screens had no equivalent: one
 * "Pair trainer and start" button connected and started in the same click, so
 * there was no moment at which a trainer was paired and not yet riding — and
 * so nothing for a paired-devices overview to show. This is that moment.
 *
 * It deliberately does not ride: no target is written, nothing is recorded.
 * `handOff` gives the live connection to `createRideSession`, which takes it
 * from `status === 'connected'` without a second `connect()`.
 */
export function createSoloTrainer() {
	let trainer = $state.raw<Trainer | null>(null);
	let status = $state<TrainerStatus>('disconnected');
	let pairing = $state(false);
	let error = $state<string | null>(null);
	let sample = $state.raw<TrainerSample | null>(null);
	let lastSampleAt = $state(0);
	let now = $state(Date.now());
	let unsubscribe: (() => void)[] = [];

	// Silence is judged against the wall clock, so nothing invalidates this on
	// its own — a trainer that never sends a sample is exactly the case to
	// catch (#520). The interval only runs while there is a trainer to doubt.
	$effect(() => {
		if (!trainer) return;
		const id = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(id);
	});

	const fault = $derived.by((): TrainerFault => {
		if (!trainer) return null;
		if (status !== 'connected') return 'reconnecting';
		return now - lastSampleAt > 10_000 ? quietFault(trainer) : null;
	});

	function release() {
		for (const off of unsubscribe) off();
		unsubscribe = [];
	}

	/** Hold a connected trainer and watch its samples. */
	function hold(next: Trainer) {
		status = next.status;
		// t0 for the silence check; the first frame should be ~1 s away.
		lastSampleAt = Date.now();
		now = lastSampleAt;
		unsubscribe.push(
			next.onSample((s) => {
				sample = s;
				lastSampleAt = s.at;
			}),
		);
		trainer = next;
	}

	/** The link, as the driver says it: one it gave up on leaves the slot empty. */
	const watch = (next: Trainer) =>
		next.onStatus((s) => {
			status = s;
			if (s !== 'disconnected' || trainer !== next) return;
			forget();
			error = TRAINER_LOST;
		});

	/** Pair and hold. The rider starts the ride themselves, once. */
	async function pair(next: Trainer): Promise<void> {
		if (pairing) return;
		// Release before attach (#1716). A second pair over a live one used to
		// leave the first connected — and an FtmsTrainer nobody holds keeps
		// its #37 reattach loop, so the hardware ended up with two GATT
		// clients both asking for control.
		if (trainer) forget();
		error = null;
		sample = null;
		pairing = true;
		// One trainer, one rider (#521): a voice channel you are standing in
		// owns the same hardware, so take it back before opening a second
		// connection.
		channelConnection.current?.ride.unpair();
		unsubscribe.push(watch(next));
		try {
			await next.connect();
			hold(next);
		} catch (cause) {
			error = pairError(cause);
			release();
			status = 'disconnected';
		} finally {
			pairing = false;
		}
	}

	function forget() {
		release();
		void trainer?.disconnect();
		trainer = null;
		status = 'disconnected';
		sample = null;
		lastSampleAt = 0;
		error = null;
	}

	/**
	 * Hand the live connection to the session that will ride it: the slot stops
	 * watching samples and lets go of the reference, without disconnecting.
	 * Returns null when nothing is paired, here or in the voice channel you
	 * stand in, so a caller cannot start a ride on a trainer that is not there.
	 */
	function handOff(): Trainer | null {
		// A voice channel's trainer is the one to ride when this slot holds
		// none (#2635): handed over connected, never dropped to pair again.
		if (!trainer) return channelConnection.current?.ride.handOff() ?? null;
		const held = trainer;
		release();
		trainer = null;
		status = 'disconnected';
		sample = null;
		lastSampleAt = 0;
		return held;
	}

	/**
	 * Take back a trainer no ride started on (#2615): the count-in cancelled,
	 * or the rider left during it. `handOff` let go without disconnecting, so
	 * nothing held it — the pre-ride showed it unpaired over an open GATT
	 * link, and pairing again put a second client on the unit (#1716). It is
	 * still connected, so no `connect()`.
	 */
	function adopt(next: Trainer | null | undefined) {
		if (!next || next === trainer) return;
		if (trainer) forget();
		error = null;
		if (next.status === 'disconnected') {
			error = TRAINER_LOST;
			return;
		}
		sample = null;
		unsubscribe.push(watch(next));
		hold(next);
	}

	return {
		get trainer() {
			return trainer;
		},
		get error() {
			return error;
		},
		/** null while it is behaving; the card renders the rest (#520). */
		get fault() {
			return fault;
		},
		/** The chooser is open — the channel's trainer answers this too (#1716). */
		get pairing() {
			return pairing;
		},
		/** The four-state machine every sensor card speaks (sensor-status.ts). */
		get state(): PairState {
			return trainerState({ trainer, fault, error, pairing });
		},
		/**
		 * Live-ness is the honest confirmation, same as a sensor's: a name alone
		 * cannot tell a working trainer from a silent one.
		 */
		get reading(): string | undefined {
			if (!sample) return undefined;
			return `${sample.watts} W · ${sample.cadence} rpm`;
		},
		pair,
		forget,
		handOff,
		adopt,
	};
}

let held: ReturnType<typeof createSoloTrainer> | null = null;

/**
 * The one solo trainer, held above the router (#1716).
 *
 * Same reason `sensors` is a module singleton and the channel's trainer belongs
 * to the connection (#521): a Web Bluetooth grant is expensive and belongs to
 * the session, not to a screen. /settings/equipment, /ride and /ramp each
 * built their own slot, so pairing on one and walking to another showed "Not
 * connected" over hardware that was still connected — the abandoned
 * `FtmsTrainer` keeping its reattach loop alive because nothing ever told it
 * to close.
 *
 * Its effects outlive every page, which is the point, so the root is never
 * disposed. Lazy so that importing this on the server builds nothing.
 */
export function soloTrainer(): ReturnType<typeof createSoloTrainer> {
	if (!held) {
		$effect.root(() => {
			held = createSoloTrainer();
		});
	}
	return held!;
}

/**
 * The trainer a voice channel's Pair button takes (#1851): the one paired on
 * Settings › Equipment, handed over live, else a fresh chooser. Pairing there
 * used to open a second chooser over a trainer this slot still held — two
 * GATT clients on one unit, and this slot's reattach loop running for ever —
 * while the slot's own `pair` already took the channel's back (#521).
 */
export function trainerForChannel(): Trainer {
	return soloTrainer().handOff() ?? new FtmsTrainer();
}
