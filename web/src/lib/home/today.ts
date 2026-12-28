import { plainTitle, type ServerRide } from '#lib/ride/list.ts';
import { localDay, type PlannedRide } from '#lib/workout/plan.svelte.ts';

/** One of today's planned rides, and the ride that did it. */
export interface TodayRow {
	plan: PlannedRide;
	ridden: ServerRide | null;
}

/**
 * Whether a ride rode this workout. By name, because a ride keeps no workout
 * id, and by the name it was saved under: the rider's own title is never
 * read. A workout ridden on a road is the workout, not the road; a planned
 * road is known by the name the ride kept or by the rider's own for it.
 */
function rode(ride: ServerRide, workoutName: string): boolean {
	const name = workoutName.trim();
	if (ride.workoutOwnName) return ride.workoutOwnName === name;
	return ride.workoutName === name || plainTitle(ride) === name;
}

/**
 * `day`'s planned rides, each with the newest ride of it that started that
 * day by the rider's clock. A ride does one plan only, so a workout planned
 * twice is done once it is ridden twice.
 */
export function todayRows(
	plans: readonly PlannedRide[],
	rides: readonly ServerRide[],
	day: string,
): TodayRow[] {
	const left = rides
		.filter((ride) => localDay(new Date(ride.startedAt)) === day)
		.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
	return plans
		.filter((plan) => plan.day === day)
		.map((plan) => {
			const at = left.findIndex((ride) => rode(ride, plan.workoutName));
			return { plan, ridden: at < 0 ? null : left.splice(at, 1)[0] };
		});
}

/** What Home's lead card is about, and the one button filled in it. */
export type HomeLead = 'join' | 'today' | 'crew' | 'door' | 'alone' | null;

/**
 * Which button Home fills, one at a time (TARGETS home 4): the ride that is
 * on; the one planned for today and not ridden yet; before the first crew,
 * the crew (ADR-0010); else the door this rider takes; else the alone door,
 * standing by itself.
 */
export function homeLead(home: {
	riding: boolean;
	today: readonly TodayRow[];
	crewless: boolean;
	doors: boolean;
	ready: boolean;
}): HomeLead {
	if (home.riding) return 'join';
	if (home.today.some((row) => !row.ridden)) return 'today';
	if (home.crewless) return 'crew';
	if (home.doors) return 'door';
	return home.ready ? 'alone' : null;
}
