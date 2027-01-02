import type { customWorkouts } from './custom.svelte';
import { byId } from './library';
import type { PlannedRide } from './plan.svelte';
import { planRide, RAMP_TEST } from './training';
import type { Workout } from './types';

export interface PlannedWorkout {
	/** Absent while the shelf is read, or where this app no longer knows it. */
	workout?: Workout;
	href: string;
	/** What the ride sheet is asked with in a call; the ramp test rides alone. */
	pick?: string;
}

/** The workout a planned ride names, and the way to ride it. */
export function plannedWorkout(
	ride: PlannedRide,
	shelf: Pick<ReturnType<typeof customWorkouts>, 'byId'>,
	ftp: number,
	lthr?: number,
): PlannedWorkout {
	if (ride.libraryId === RAMP_TEST.id)
		return { workout: planRide(RAMP_TEST.id, ftp).workout, href: '/ramp' };
	const pick = ride.libraryId ?? ride.workoutId ?? '';
	return {
		workout: ride.libraryId
			? byId(ride.libraryId, lthr)?.workout
			: shelf.byId(pick)?.workout,
		href: `/ride?w=${encodeURIComponent(pick)}`,
		pick,
	};
}
