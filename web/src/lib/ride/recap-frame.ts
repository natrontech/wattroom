import { formatClock } from '#lib/format.ts';

/**
 * The frame a finished ride is shown in (#3686): the closing card wears it
 * now and the ride page wears it next (#3687), so both say a ride the same
 * way — one eyebrow, one row of tiles, the same labels in the same order.
 */

/** One tile: an eyebrow label, a number, and the unit it is counted in. */
export interface RecapTile {
	label: string;
	value: string;
	unit?: string;
}

/** What a ride's tiles are made from. Absent means the ride has no answer. */
export interface RecapNumbers {
	seconds: number;
	kj?: number;
	avgWatts?: number;
	normWatts?: number;
	/** 0–1; absent when nothing scorable was ridden (#1454). */
	execution?: number;
	/** 0–1: the ride's time inside its cadence and heart-rate bands, where it asked for any. */
	onCadence?: number | null;
	onHeart?: number | null;
	xp?: number;
	/** The ride page's own, where the ride carried a strap or a cadence. */
	avgHr?: number;
	maxHr?: number;
	avgCadence?: number;
}

/**
 * The ride page's six numbers in the ride page's order, three by two. A
 * number the ride has no answer for drops its tile rather than showing 0:
 * a zero there reads as a ride that went nowhere. Heart rate and cadence follow
 * on the ride page, which alone hands them in.
 */
export function recapTiles(ride: RecapNumbers): RecapTile[] {
	const tiles: (RecapTile | false)[] = [
		ride.seconds > 0 && { label: 'duration', value: formatClock(ride.seconds) },
		!!ride.kj && { label: 'work', value: String(ride.kj), unit: 'kJ' },
		!!ride.avgWatts && {
			label: 'average',
			value: String(ride.avgWatts),
			unit: 'W',
		},
		!!ride.normWatts && {
			label: 'normalised',
			value: String(ride.normWatts),
			unit: 'W',
		},
		ride.execution !== undefined && {
			label: 'execution',
			value: String(Math.round(ride.execution * 100)),
			unit: '%',
		},
		typeof ride.onCadence === 'number' && {
			label: 'cadence on target',
			value: String(Math.round(ride.onCadence * 100)),
			unit: '%',
		},
		typeof ride.onHeart === 'number' && {
			label: 'heart rate on target',
			value: String(Math.round(ride.onHeart * 100)),
			unit: '%',
		},
		ride.xp !== undefined && {
			label: 'earned',
			value: String(ride.xp),
			unit: 'XP',
		},
		!!ride.avgHr && {
			label: 'average heart rate',
			value: String(ride.avgHr),
			unit: 'bpm',
		},
		!!ride.maxHr && {
			label: 'highest heart rate',
			value: String(ride.maxHr),
			unit: 'bpm',
		},
		!!ride.avgCadence && {
			label: 'average cadence',
			value: String(ride.avgCadence),
			unit: 'rpm',
		},
	];
	return tiles.filter((tile): tile is RecapTile => tile !== false);
}

/** What a ride's own page and its closing card call them, where a word is enough. */
const SHORT: Record<string, string> = {
	execution: 'on target',
	'average heart rate': 'heart rate',
	'highest heart rate': 'max heart rate',
	'average cadence': 'cadence',
};

/**
 * The same numbers as both pages set them: the one it leads with, which
 * is how much of the ride was on target, by the watts or else by the heart a
 * hold followed, and else its length, the length and
 * the average beside it, and the rest in their order.
 */
export function rideFigures(ride: RecapNumbers): {
	lead?: RecapTile;
	beside: RecapTile[];
	rest: RecapTile[];
} {
	const tiles = recapTiles(ride).map((tile) => ({
		...tile,
		label: SHORT[tile.label] ?? tile.label,
	}));
	const lead =
		tiles.find((t) => t.label === 'on target') ??
		tiles.find((t) => t.label === 'heart rate on target') ??
		tiles[0];
	const beside = tiles.filter(
		(t) => t !== lead && ['duration', 'average'].includes(t.label),
	);
	return {
		lead,
		beside,
		rest: tiles.filter((t) => t !== lead && !beside.includes(t)),
	};
}

/** The ride's mode, as docs/SPEC.md's glossary names the five. */
export type RideKind = 'Free ride' | 'Workout' | 'Bunch ride' | 'Race' | 'Game';

/**
 * “<weekday> · <ride kind> · Solo|<crew>”: the line under a finished ride's
 * title (TARGETS.md, closing-card).
 */
export function recapEyebrow(
	when: Date,
	kind: RideKind,
	crew?: string,
): string {
	const weekday = when.toLocaleDateString(undefined, { weekday: 'long' });
	return [weekday, kind, crew || 'Solo'].join(' · ');
}

const KIND_OF_MODE = {
	free: 'Free ride',
	workout: 'Workout',
	bunch: 'Bunch ride',
	race: 'Race',
	game: 'Game',
} as const satisfies Record<string, RideKind>;

/**
 * A saved ride's kind (#3687), as the closing card named it: the mode the
 * ride was saved with, except that a session on a road is a bunch ride
 * (SessionLayers). A ride older than its mode reads as a workout.
 */
export function rideKind(ride: {
	rideMode?: keyof typeof KIND_OF_MODE;
	inSession?: boolean;
	distanceM?: number;
}): RideKind {
	const kind = KIND_OF_MODE[ride.rideMode ?? 'workout'];
	return kind === 'Workout' && ride.inSession && ride.distanceM !== undefined
		? 'Bunch ride'
		: kind;
}
