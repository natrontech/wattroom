import { riddenOf, climbsOnRoad } from '#lib/ride/climb-view.ts';
import { classedOf, type ClassedClimb } from '#lib/road/climbs.ts';
import type { HudSnapshot } from '#lib/hud/feed.ts';
import type { Road } from '#lib/road/road.ts';
import type { SkylineView } from '#lib/road/skyline.ts';
import { PARTS, walk } from '#lib/world/place/stroke.ts';
import type { RouteRef } from '#lib/world/real/load.ts';

/**
 * The MAP page's road (#3645, ADR-0063): the tier a rider on any road is
 * sent — heights, turns, climbs. The shape is walked from the turns alone, so
 * it carries no coordinate, no north and no place. Of its owner's ride it
 * says which route it is, and the map asks the server for the land under it,
 * which nobody else is given.
 */
export interface MapView {
	road: Road;
	/** The dot: metres along the road as ridden. */
	m: number;
	climbs: ClassedClimb[];
	/** The route the road is of, and whether it is ridden from that route's far end: its owner's map has the real land under it. */
	from?: RouteRef;
}

export function mapView(
	view: SkylineView | null,
	from?: RouteRef,
): MapView | null {
	if (!view) return null;
	const { road, m } = riddenOf(view);
	return {
		road,
		m,
		climbs: classedOf(climbsOnRoad(road)),
		// A lap back down the road has `road` turned round.
		from: from && { ...from, turned: !!from.turned !== !!view.reverse },
	};
}

const shapes = new WeakMap<Road, { x: number[]; z: number[] }>();

/**
 * The road's shape from its turns, once per road rather than once a second,
 * one vertex per stored sample: a stroke's finer parts are for the world.
 */
export function shapeOf(road: Road): { x: number[]; z: number[] } {
	let shape = shapes.get(road);
	if (!shape) {
		const { x, z } = walk(road);
		const at = (i: number) => i % PARTS === 0 || i === x.length - 1;
		shape = {
			x: Array.from(x).filter((_, i) => at(i)),
			z: Array.from(z).filter((_, i) => at(i)),
		};
		shapes.set(road, shape);
	}
	return shape;
}

/** The most points the HUD's map carries: it is a few hundred pixels wide. */
const HUD_POINTS = 160;
const thumbs = new WeakMap<Road, { x: number[]; z: number[] }>();

/** The road's shape and the dot on it, small enough to publish every second. */
export function hudMap(
	view: Pick<SkylineView, 'road' | 'm' | 'reverse'>,
): NonNullable<HudSnapshot['map']> {
	const { road, m } = riddenOf(view);
	let thumb = thumbs.get(road);
	if (!thumb) {
		const { x, z } = shapeOf(road);
		const step = Math.max(1, Math.ceil(x.length / HUD_POINTS));
		const keep = (_: number, i: number) => i % step === 0 || i === x.length - 1;
		thumb = { x: x.filter(keep), z: z.filter(keep) };
		thumbs.set(road, thumb);
	}
	return { ...thumb, at: Math.min(1, Math.max(0, m / (road.length || 1))) };
}

/**
 * The shape turned, in 2° steps, to where it fills a w × h panel best: the
 * largest scale of the aspect-kept fit. A map has no north to keep (ADR-0063).
 */
export function bestTurn(
	x: number[],
	z: number[],
	w: number,
	h: number,
	pad: number,
): { x: number[]; z: number[] } {
	let best = { x, z };
	let top = 0;
	for (let deg = 0; deg < 180; deg += 2) {
		const [c, s] = [
			Math.cos((deg * Math.PI) / 180),
			Math.sin((deg * Math.PI) / 180),
		];
		const rx = x.map((xi, i) => xi * c - z[i] * s);
		const rz = x.map((xi, i) => xi * s + z[i] * c);
		const k = Math.min(
			(w - 2 * pad) / (Math.max(...rx) - Math.min(...rx) || 1),
			(h - 2 * pad) / (Math.max(...rz) - Math.min(...rz) || 1),
		);
		if (k > top) [top, best] = [k, { x: rx, z: rz }];
	}
	return best;
}
