import { DEFAULTS, type GuardSample } from './guards';
import { TRAINER_GONE_MS } from './ride-state';
import type { createRideRecord } from './ride-record.svelte';
import type { createRiderGuards } from './rider-guards.svelte';
import type { RideState } from './ride-state';

/**
 * The rider guards wired into a solo ride: auto-pause and the spiral release
 * (#788), and the ride that ends itself once its rider has gone (#2622).
 * What the trainer has to be told, they say through `actuate`.
 */
export function wireSoloGuards(
	guards: ReturnType<typeof createRiderGuards>,
	ride: {
		state: () => RideState;
		/** The PRESCRIBED target: the one the trainer holds is zero exactly
		 *  when a guard is already up. */
		prescribed: () => number;
		actuate: () => void;
		record: Pick<ReturnType<typeof createRideRecord>, 'trimStoppedTail'>;
		end: () => void;
		now: () => number;
		/** When the clock started: a trainer that never sends a sample is gone too. */
		ridingSince: () => number | undefined;
	},
) {
	let heardAt = 0;
	/** A late tick has been let off since the last sample: see `gone`. */
	let late = false;
	/** A sample ended a silence no tick has seen: see `gone`. */
	let slept = false;
	const silent = () =>
		ride.now() - Math.max(heardAt, ride.ridingSince() ?? 0) > TRAINER_GONE_MS;

	/**
	 * Whether the trainer is gone, so the clock waits: nothing would record
	 * what it counts. A late tick after a silence is this page asleep, not the
	 * trainer: its seconds are dropped, whether the sample that ended the
	 * silence came before it or is still to come, and the trainer gets its
	 * time to be heard anew. Once: a page whose every tick is late pauses too.
	 */
	function gone(seconds: number): boolean {
		const asleep = slept && seconds > 1;
		slept = false;
		if (asleep) return true;
		if (!silent()) return false;
		if (seconds > 1 && !late) {
			late = true;
			heardAt = ride.now();
			return true;
		}
		if (guards.lose()) ride.actuate();
		return true;
	}

	return {
		/**
		 * One sample, judged before the record keeps it, so the second that
		 * trips a guard is stamped as the guard's (#1796). The guards count
		 * seconds and a trainer notifies more than once a second, so only the
		 * sample that opens one counts it (#1798). Says whether the rider is
		 * pedalling.
		 */
		sample(next: GuardSample, opensSecond: boolean): boolean {
			if (ride.state() === 'running' && silent()) slept = true;
			late = false;
			heardAt = ride.now();
			const pedalling = guards.pedalling(next);
			if (
				ride.state() !== 'idle' &&
				guards.sample(next, ride.prescribed(), opensSecond ? 1 : 0)
			)
				ride.actuate();
			return pedalling;
		},
		/**
		 * The guards' share of a ride second. True when the second was theirs —
		 * counting back in, auto-paused, or not riding at all — and the
		 * workout clock stays where it is.
		 */
		tick(seconds: number): boolean {
			const state = ride.state();
			if ((state === 'running' || state === 'resuming') && gone(seconds))
				return true;
			if (state === 'resuming') {
				if (guards.tick(seconds)) ride.actuate();
				return true;
			}
			// Stopped long enough that the rider has gone (#2622): the ride ends
			// itself, and the stopped run is not part of it.
			if (state === 'autopaused') {
				if (guards.stoppedFor(seconds) >= DEFAULTS.stoppedEndsAfterSeconds) {
					ride.record.trimStoppedTail(guards.pedalling);
					ride.end();
				}
				return true;
			}
			if (state !== 'running') return true;
			if (guards.spiralActive && guards.tick(seconds)) ride.actuate();
			return false;
		},
	};
}
