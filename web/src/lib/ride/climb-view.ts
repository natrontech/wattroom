import { heightAt } from '#lib/road/at-metre.ts';
import { climbCard, type ClimbCard } from '#lib/road/climb-card.ts';
import { classedOf, climbsOf, type ClassedClimb } from '#lib/road/climbs.ts';
import { turnedRound, type Road } from '#lib/road/road.ts';
import { gradeStep, type SkylineView } from '#lib/road/skyline.ts';

/**
 * The climb card as a surface draws it (#3645): #3089's numbers for the road
 * as this lap rides it, the climb they belong to and its profile in 100 m
 * bars. Null with no classed climb near.
 */
export interface ClimbView {
	card: ClimbCard;
	climb: ClassedClimb;
	/** The dot: metres along the road as ridden. */
	m: number;
	/** Metres to the climb's foot; 0 once on it. */
	toFootM: number;
	/** The road's height under the dot. */
	heightNow: number;
	bars: ClimbBar[];
	/** The climb's lowest and highest heights, the bars' scale. */
	lo: number;
	hi: number;
	/** On a workout, before the foot: the block that lands on the climb (#3101). */
	lands?: string;
	/** On the climb, racing your ghost: the gap since its foot, seconds behind (+) or ahead (−) (#3246). */
	ghost?: { seconds: number; best: boolean };
}

/** 100 m of a climb (#3645): where it ends, how high, and its grade step. */
export interface ClimbBar {
	fromM: number;
	toM: number;
	height: number;
	step: number;
}

/** The climb card's profile bars, 100 m each (#3645). */
export const BAR_M = 100;

export function climbBars(road: Road, climb: ClassedClimb): ClimbBar[] {
	const bars: ClimbBar[] = [];
	for (let from = climb.startM; from < climb.topM; from += BAR_M) {
		const to = Math.min(from + BAR_M, climb.topM);
		const height = heightAt(road, to);
		const pct = ((height - heightAt(road, from)) / (to - from)) * 100;
		bars.push({ fromM: from, toM: to, height, step: gradeStep(pct) });
	}
	return bars;
}

// A road's climbs and its turned-round copy, once per road rather than once a
// second: the road a ride rides does not change under it.
const climbsOnce = new WeakMap<Road, ReturnType<typeof climbsOf>>();
const turnedOnce = new WeakMap<Road, Road>();
function once<T>(cache: WeakMap<Road, T>, road: Road, make: () => T): T {
	let value = cache.get(road);
	if (value === undefined) cache.set(road, (value = make()));
	return value;
}

/** The road as this lap rides it, and the dot's metre on it. */
export function riddenOf(view: Pick<SkylineView, 'road' | 'm' | 'reverse'>): {
	road: Road;
	m: number;
} {
	return {
		road: view.reverse
			? once(turnedOnce, view.road, () => turnedRound(view.road))
			: view.road,
		m: view.reverse ? view.road.length - view.m : view.m,
	};
}

/** The road's climbs, once per road. */
export const climbsOnRoad = (road: Road) =>
	once(climbsOnce, road, () => climbsOf(road));

/** The climb card for a ride on a road, or null. */
export function climbView(view: SkylineView | null): ClimbView | null {
	if (!view) return null;
	const { road, m } = riddenOf(view);
	const climbs = climbsOnRoad(road);
	const card = climbCard(road, climbs, m, view.mps);
	if (!card) return null;
	const climb = classedOf(climbs)[card.n - 1];
	const bars = climbBars(road, climb);
	const heights = [heightAt(road, climb.startM), ...bars.map((b) => b.height)];
	return {
		card,
		climb,
		m,
		toFootM: Math.max(climb.startM - m, 0),
		heightNow: heightAt(road, m),
		bars,
		lo: Math.min(...heights),
		hi: Math.max(...heights),
	};
}

/** The climb card with the block that lands on its climb (#3101): a workout's, before the foot. */
export function landed(
	view: ClimbView | null,
	lands: ((toFootM: number) => string | null) | undefined,
): ClimbView | null {
	const line = view && lands?.(view.toFootM);
	return view && line ? { ...view, lands: line } : view;
}

/** The climb card with your ghost's gap since the climb's foot (#3246), once you are past it. */
export function raced(
	view: ClimbView | null,
	since: ((fromM: number) => ClimbView['ghost'] | null) | undefined,
): ClimbView | null {
	const ghost = view && since?.(view.climb.startM);
	return view && ghost ? { ...view, ghost } : view;
}
