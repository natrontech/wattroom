import type { CustomWorkout } from './custom.svelte';
import { libraryFor } from './library';
import type { Workout } from './types';

/**
 * The shelf a session is picked from: what the rider wrote, then the curated
 * library. One shape, because every surface that plans a session renders the
 * same picker — a voice channel's and the crew's Schedule (#359).
 */
export interface ShelfEntry {
	id: string;
	yours: boolean;
	/** Ridden in your recent history — the picker lists these first, named. */
	recent?: boolean;
	focus?: string;
	/** One line on what it is for; the library's, absent on your own. */
	summary?: string;
	workout: Workout;
}

/**
 * `lthr` puts the heart-rate workouts on it. They ride alone, so only a surface
 * that rides alone hands it in.
 */
export function buildShelf(
	custom: CustomWorkout[],
	lthr?: number,
): ShelfEntry[] {
	return [
		...custom.map((entry) => ({ ...entry, yours: true })),
		...libraryFor(lthr).map((entry) => ({ ...entry, yours: false })),
	];
}
