import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { at } from '#lib/road/along.ts';
import { homeStreet, outAndBack } from '#lib/road/fixtures.ts';
import { toRoute, type Route } from '#lib/road/route.ts';
import { placeOn } from './crew';
import { ribbonOf, road } from './geometry';
import { routeOfRoad } from './road-route';
import { surfaceOf } from './road-surface';
import { sharedAt, WIDE_M } from './shared-road';
import { BANK_MAX, FORMATION, ROAD_W } from './terrain/road-profile';

/**
 * Where a route eases onto a stretch it already rode (#4878), the later pass
 * is drawn sunk and unbanked, and not at all inside the earlier one's
 * asphalt. Riders and paint lie on whichever is seen there: they lay on the
 * later pass's own bank and height, up to 32 cm off it.
 */

const HALF = ROAD_W / 2;
const M_PER_DEG = (Math.PI / 180) * 6371008.8;

/** The road as it is seen from above at (x, z): what the shader does not discard (geometry.ts roadMaterial); undefined where there is none. */
function seenOn(route: Route) {
	const geometry = road(route, ribbonOf(route));
	// A hit's distance to the other pass and which of the two it is, as the road's shader reads them (crossings.ts meetingAt).
	geometry.setAttribute('uv1', geometry.getAttribute('bare'));
	const ribbon = new THREE.Mesh(
		geometry,
		new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
	);
	const ray = new THREE.Raycaster();
	const down = new THREE.Vector3(0, -1, 0);
	return (p: { x: number; y: number; z: number }) => {
		ray.set(new THREE.Vector3(p.x, p.y + 2, p.z), down);
		return ray.intersectObject(ribbon).find(({ uv, uv1 }) => {
			const shoulder = Math.abs(uv!.x) > HALF;
			if (uv1!.y > 0.5) return uv1!.x >= (shoulder ? FORMATION : HALF - 0.1);
			return !(uv1!.y < -0.5 && shoulder && uv1!.x < HALF - 0.15);
		});
	};
}

describe.each([
	['out and back', outAndBack()],
	['home along its own street', homeStreet()],
])('a route %s', (_, track) => {
	const route = routeOfRoad(toRoute(track).road);
	const surface = surfaceOf(route);
	const seen = seenOn(route);
	/** Metres where it eases on or off, and some where it lies on the earlier pass. */
	const spots: number[] = [];
	for (let m = 0; m < route.length; m += 3) {
		const w = sharedAt(route, m);
		if (w > 0.05 && (w < 1 || m % 30 === 0)) spots.push(m);
	}

	it('lays riders and paint on the asphalt that is seen', () => {
		const bad: string[] = [];
		let checked = 0;
		for (const m of spots)
			for (const u of [-2.5, -1.5, 0, 1.5, 2.5]) {
				const p = surface(m, u);
				const hit = seen(p)!;
				// Over the earlier one's shoulder the height eases from one asphalt to the other.
				if (hit.uv1!.y > 0.5 && hit.uv1!.x < FORMATION) continue;
				checked++;
				const off = p.y - hit.point.y;
				if (Math.abs(off) > 0.03)
					bad.push(`${u} m left at ${m} m: ${off.toFixed(3)} m`);
			}
		expect(checked).toBeGreaterThan(200);
		expect(bad).toEqual([]);
	});

	it('carries a rider from one asphalt to the other without a hop or a tip', () => {
		const rider = new THREE.Object3D();
		for (const lane of [-1.5, 0, 1.5]) {
			let was: number | null = null;
			for (let m = 0; m < route.length; m += 0.25) {
				if (sharedAt(route, m) === 0) {
					was = null;
					continue;
				}
				placeOn(rider, route, m, lane);
				expect(Math.abs(rider.rotation.z)).toBeLessThanOrEqual(BANK_MAX);
				if (was !== null)
					expect(Math.abs(rider.position.y - was), `${m} m`).toBeLessThan(0.05);
				was = rider.position.y;
			}
		}
	});
});

it('on a third pass lies on the first, where the second is drawn on it too', () => {
	// A 400 m climb ridden up, down and up again: each pass laid on the one before.
	const samples = Array.from({ length: 121 }, (_, i) => i * 10);
	const east = samples.map((d) => (d <= 400 ? d : Math.abs(800 - d)));
	const route = {
		step: 10,
		length: 1200,
		loop: false,
		x: Float64Array.from(east),
		z: new Float64Array(121),
		ele: Float64Array.from(east, (x) => x / 20),
		grade: new Float64Array(121),
		minEle: 0,
		shared: Float64Array.from(samples, (d) => (d > 400 ? 1 : 0)),
		sharedOn: Float64Array.from(samples, (d) =>
			d <= 400 ? -1 : d <= 800 ? 800 - d : 1600 - d,
		),
	} as unknown as Route;
	const surface = surfaceOf(route);
	expect(surface(600, 1).y).toBeCloseTo(surface(200, -1).y, 3);
	expect(surface(1000, 1).y).toBeCloseTo(surface(200, 1).y, 3);
});

/** Four laps of a 1.6 km ring, each wandering up to 12 m off it: two waves that do not come round with the lap, [waves a lap, where it starts]. */
const lapped = (...waves: [number, number][]) =>
	Array.from({ length: 640 }, (_, i) => {
		const a = (i / 160) * 2 * Math.PI;
		const r =
			250 + waves.reduce((sum, [f, at]) => sum + 6 * Math.sin(f * a + at), 0);
		return {
			lat: 46.6 + (r * Math.sin(a)) / M_PER_DEG,
			lon:
				7.6 +
				(r * Math.cos(a)) / (M_PER_DEG * Math.cos((46.6 * Math.PI) / 180)),
			ele: 500 + 8 * Math.sin(a),
		};
	});

it.each([
	['the second', lapped([1.79, 2], [4.37, 0])],
	['the second and the third', lapped([1.13, 3.18], [5.66, 2.79])],
])('draws road under every lap where it lies on %s', (_, track) => {
	const route = routeOfRoad(toRoute(track).road);
	const surface = surfaceOf(route);
	const seen = seenOn(route);
	const on = route.sharedOn!;
	const bare: number[] = [];
	let checked = 0;
	for (let m = 0; m < route.length; m += 4) {
		const i = Math.floor(m / route.step);
		// Where it changes from one lap to another beside it, it crosses what lies between.
		if (sharedAt(route, m) <= 0.05 || Math.abs(on[i + 1] - on[i]) > 300)
			continue;
		checked++;
		const hit = seen(surface(m, 0));
		if (!hit || Math.abs(hit.uv!.x) > HALF) bare.push(m);
	}
	expect(checked).toBeGreaterThan(800);
	expect(bare).toEqual([]);
});

it('lies on the lap beside it through a jog between two laps, never across the ring', () => {
	const route = routeOfRoad(toRoute(lapped([2.24, 2.59], [4.18, 2.32])).road);
	let far = 0;
	route.sharedOn!.forEach((on, i) => {
		if (route.shared![i] < 1) return;
		const q = at(route, on);
		far = Math.max(far, Math.hypot(route.x[i] - q.x, route.z[i] - q.z));
	});
	expect(far).toBeLessThan(WIDE_M);
});

it('joins the lap it eases onto, never the whole lap between two', () => {
	const { bare } = routeOfRoad(toRoute(lapped([2.49, 3.2], [3.32, 4.51])).road);
	expect(bare!.length).toBeGreaterThan(0);
	// A join's ramp, and what lies either side of it: the ring is 1.6 km.
	expect(Math.max(...bare!.map(([, , from, to]) => to - from))).toBeLessThan(
		500,
	);
});
