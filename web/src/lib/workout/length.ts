import { formatDuration } from '#lib/format.ts';
import { durationSeconds } from './engine';
import { lengthLabel } from './road-workout';
import type { Workout } from './types';

/** "1 h 05"; a route ride ends at the road's end, so it is the road's km. */
export function workoutLength(workout: Workout): string {
	const label = lengthLabel(workout);
	return label.includes('km')
		? label
		: formatDuration(durationSeconds(workout));
}
