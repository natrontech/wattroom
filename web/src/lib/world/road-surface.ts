/**
 * The road's drawn surface, three-free: where the ribbon lies in the scene,
 * and how the roads' surfaces stack where two of them meet. geometry.ts
 * draws on it; world.ts reads it to seat a side road on the road it joins.
 *
 * The stack, from the bottom: the ground, SUBGRADE (0.45 m) under a road's
 * line (terrain/ground.ts); a road joining another at a junction, SEAT_SINK
 * under that road's carriageway where the two overlap, and on its own line
 * past it; the road it joins, at its own lift (ROAD_LIFT, a side road
 * SIDE_SINK under the road ridden); and what is painted on a road, over the
 * ribbon it lies on (scenery.ts). Every surface a junction is made of lies
 * at one of these heights, never at two that merely agree to a centimetre
 * somewhere: two surfaces that agree only roughly leave a step, and through
 * a step the eye sees under the ribbon, to the ground.
 */
import { at } from '#lib/road/along.ts';
import type { Route } from '#lib/road/route.ts';
import { smoothstep } from './rand';
import { sharedAt } from './shared-road';
import { BANK_SPAN_M, banksOf } from './terrain/road-frame';
import { FORMATION, ribbonRows, ROAD_W } from './terrain/road-profile';

export const EXAG = 1.2; // vertical exaggeration; the Alps read flat from a chase cam otherwise
/** The road ridden's ribbon over its line. */
export const ROAD_LIFT = 0.12;
/** A side road's ribbon lies this far under the road ridden's. */
export const SIDE_SINK = 0.01;
/** And a road where it runs into the road it meets, this far under that road's carriageway: drawn under its asphalt, and level with it. */
export const SEAT_SINK = 0.01;
/** Metres past the formation of the road it meets over which a side road eases from that road's carriageway back to its own surface. */
export const SEAT_EASE_M = 8;

/** Metres a later pass sinks under an earlier one it is easing onto, so the earlier draws over it (#4531). */
export const SHARED_SINK = 0.06;

/** A roundabout's arm a finger over the road ridden where that laps it. */
export const ARM_RISE = 0.02;
/** And its ring a finger over the arm: the ring's asphalt and its edge, dashed across the mouth, lie whole over the arm's flared start, which the ring's shoulder gives way to. */
export const RING_RISE = 0.03;
/** A road's ribbon over its line: the road ridden's, or one of the map's other roads'. */
export const liftOf = (route: Route, ridden: boolean) =>
	ridden
		? ROAD_LIFT
		: ROAD_LIFT -
			SIDE_SINK +
			(route.widen && !route.gravel ? ARM_RISE : 0) +
			(route.level && route.loop ? RING_RISE : 0);

export const yOf = (route: Route, ele: number) => (ele - route.minEle) * EXAG;

/**
 * A road's drawn surface, as road() draws its ribbon with `lift`: the
 * height at metre `d`, `u` metres left of its centre line, banked as the
 * ribbon is, and seated on the road it runs into at a junction (seatOf).
 * What is painted on a road is laid on this, never on a guess at it: a
 * metre along a grade or across a bank is centimetres of height.
 * At a roundabout it is the ring's asphalt, not the ribbon under it, and
 * where a later pass runs onto an earlier one, the earlier one's: the later
 * is not drawn there.
 */
export function surfaceOf(route: Route, lift = ROAD_LIFT) {
	const own = carriageway(route, lift);
	const seat = seatOf(route);
	/** The asphalt seen at metre `d`: a pass's own, or the earlier one's it runs onto, which may lie on one earlier still. */
	const seen = (d: number, u: number) => {
		const p = own(d, u);
		const on = earlierAt(route, d);
		if (on >= 0) {
			// Short of halfway between the two: a ride that turned on the spot finds its way out there, never itself.
			const q = footOn(route, on, p.x, p.z, (on + onRoad(route, d)) / 2);
			// Eased over its shoulder, or a rider would hop and tip where the two asphalts meet.
			const w = 1 - smoothstep(ROAD_W / 2 - 0.1, FORMATION, q.off);
			if (w > 0) p.y += (seen(q.d, q.u).y - p.y) * w;
		}
		return p;
	};
	return (d: number, u: number) => {
		const p = seen(d, u);
		const s = seat?.(d, p.x, p.z);
		if (s) p.y += (s.y - p.y) * s.w;
		// At a roundabout its ring and arms are drawn over the road ridden (liftOf), and hid what lay on it. Lifted by the ring's height all the way: 1 cm over an arm, and eased out past it.
		p.y += (RING_RISE - SIDE_SINK) * flatAt(route, d);
		return p;
	};
}

/** Each road's banks, read once: a side road's every mouth reads the road it meets. */
const banked = new WeakMap<Route, Float64Array | null>();

/** A metre on the road itself: a lapped road's run on, lap after lap, and held to its length every later lap lay at the start's height. */
const onRoad = ({ loop, length: L }: Route, metre: number) =>
	loop ? ((metre % L) + L) % L : Math.min(Math.max(metre, 0), L);

/** The metre of the earlier pass beside metre `d` of a later one (Route.sharedOn), -1 where there is none. */
const earlierAt = (route: Route, d: number) =>
	route.sharedOn?.[Math.round(onRoad(route, d) / route.step)] ?? -1;

/** The carriageway's own plane across, its centre's height and its bank, as road() draws them: surfaceOf before any seat. */
function carriageway(route: Route, lift: number) {
	const banks = banked.has(route) ? banked.get(route)! : banksAlong(route);
	banked.set(route, banks);
	return (metre: number, u: number) => {
		const d = onRoad(route, metre);
		const p = at(route, d);
		const k = banks
			? Math.min(banks.length - 1, Math.max(0, Math.round(d / 2)))
			: 0;
		const flat = flatAt(route, d);
		const w = sharedAt(route, d);
		const bank = banks ? banks[k] * (1 - w) * (1 - flat) : 0;
		return {
			x: p.x + Math.cos(p.heading) * u,
			// Sunk onto an earlier pass, not onto a roundabout's arm: what lies on the road there lies on the arm (surfaceOf).
			y:
				yOf(route, p.ele) +
				lift -
				SHARED_SINK * w * (1 - flat) -
				u * Math.tan(bank),
			z: p.z - Math.sin(p.heading) * u,
		};
	};
}

/** How far a road's bank is taken out at metre `d` (Route.flat): 1 drawn level across. */
export const flatAt = (route: Route, d: number) =>
	route.flat
		? sharedAt(
				{ shared: route.flat, length: route.length, step: route.step },
				d,
			)
		: 0;

/** A road's bank at each of its ribbon's rows, as road() banks them; none on a level road. */
function banksAlong(route: Route): Float64Array | null {
	if (route.level) return null;
	// The ribbon is drawn on the road, not on its laps: where a lapped road's ends lie apart, its last row is its end, never its start.
	const rows = ribbonRows({ ...route, loop: false }, 2);
	const cx: number[] = [];
	const cz: number[] = [];
	// A road that goes round banks through its start line: read with the rows round it, as the ribbon is.
	const round = rows.ring ? BANK_SPAN_M : 0;
	for (let k = -round; k < rows.count + round; k++) {
		const p = rows.row(k);
		cx.push(p.x);
		cz.push(p.z);
	}
	return banksOf(cx, cz).subarray(round, round + rows.count);
}

/** The point of a road near its metre `near` that (x, z) lies beside: its metre, how far left of it and how far off. */
function footOn(
	route: Route,
	near: number,
	x: number,
	z: number,
	most = Infinity,
) {
	const reach = 60;
	const a = Math.max(0, Math.floor((near - reach) / route.step));
	const b = Math.min(
		route.x.length - 2,
		Math.ceil((near + reach) / route.step),
		Math.ceil(most / route.step) - 1,
	);
	let off = Infinity;
	let d = near;
	for (let i = a; i <= b; i++) {
		const sx = route.x[i + 1] - route.x[i];
		const sz = route.z[i + 1] - route.z[i];
		const px = x - route.x[i];
		const pz = z - route.z[i];
		const t = Math.min(
			1,
			Math.max(0, (px * sx + pz * sz) / (sx * sx + sz * sz || 1)),
		);
		const o = Math.hypot(px - sx * t, pz - sz * t);
		if (o < off) {
			off = o;
			d = (i + t) * route.step;
		}
	}
	// Across, from the drawn line's own point and heading there: the chord's foot is a hair off it on a bend.
	const p = at(route, d);
	const u = (x - p.x) * Math.cos(p.heading) - (z - p.z) * Math.sin(p.heading);
	return { d, u, off };
}

/**
 * A road's carriageway as a height over the plan, near its metre `near`:
 * the plane of its asphalt at (x, z), carried on across its shoulders, the
 * way a road joining it meets it. What a side road is seated on (seatOf).
 */
export function carriagewayAt(route: Route, lift: number, near: number) {
	let surface: ReturnType<typeof carriageway> | null = null;
	return (x: number, z: number) => {
		const { d, u } = footOn(route, near, x, z);
		surface ??= carriageway(route, lift);
		return surface(d, u).y;
	};
}

/**
 * Where a road runs into another at a junction (Route.meets, an entry with
 * `onto`), the height its surface takes at (x, z) and how much: on the met
 * road's formation its carriageway's plane, SEAT_SINK under it, so the two
 * asphalts are one surface and their shoulders meet as one; easing back to
 * its own over SEAT_EASE_M past that formation. Null where it meets none.
 * A side road meets a road at that road's height at its centre (side-roads.ts),
 * but a road on a grade or banked into a bend is centimetres higher or lower
 * at its edges, and that step showed the ground through it.
 */
export function seatOf(route: Route) {
	const entries = (route.meets ?? []).filter((o) => o.onto);
	if (entries.length === 0) return null;
	return (
		d: number,
		x: number,
		z: number,
	): { y: number; w: number; up: [number, number, number] } | null => {
		const L = route.length;
		const dd = d < 0 || d > L ? ((d % L) + L) % L : d;
		let best = Infinity;
		let hit: (typeof entries)[number] | null = null;
		for (const o of entries) {
			if (dd < o.from || dd > o.to) continue;
			for (let i = 0; i + 1 < o.x.length; i++) {
				const sx = o.x[i + 1] - o.x[i];
				const sz = o.z[i + 1] - o.z[i];
				const px = x - o.x[i];
				const pz = z - o.z[i];
				const t = Math.min(
					1,
					Math.max(0, (px * sx + pz * sz) / (sx * sx + sz * sz || 1)),
				);
				const off = Math.hypot(px - sx * t, pz - sz * t);
				if (off < best) {
					best = off;
					hit = o;
				}
			}
		}
		if (!hit || best > FORMATION + SEAT_EASE_M) return null;
		const y = hit.onto!(x, z);
		// The plane's up, from its rise half a metre east and half a metre south.
		const ex = (hit.onto!(x + 0.5, z) - y) / 0.5;
		const ez = (hit.onto!(x, z + 0.5) - y) / 0.5;
		const n = Math.hypot(ex, 1, ez);
		return {
			y: y - SEAT_SINK,
			w: 1 - smoothstep(FORMATION, FORMATION + SEAT_EASE_M, best),
			up: [-ex / n, 1 / n, -ez / n],
		};
	};
}
