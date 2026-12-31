// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Chalk } from '#lib/channel/bunch-view.ts';
import { at, leftOf } from '#lib/road/along.ts';
import { legsRoad, switchback, windingRoad } from '#lib/road/fixtures.ts';
import { toRoute } from '#lib/road/route.ts';
import { LANE } from './bunch';
import { lanesFor } from './lanes';
import { BESIDE, makeChalk } from './chalk';
import { EXAG, road, ROAD_LIFT, roadMaterial, yOf } from './geometry';
import { RIDE } from './look.test-helper';
import { routeOfRoad } from './road-route';
import { syntheticPoints } from './synthetic';
import { banksOf } from './terrain/road-frame';
import { across, drawnRows, ROAD_W } from './terrain/road-profile';

const route = routeOfRoad(legsRoad([1000, 0], [2000, 6], [1000, 0]));
const stamps = (layer: ReturnType<typeof makeChalk>) =>
	layer.group.children as THREE.Mesh<
		THREE.BufferGeometry,
		THREE.MeshLambertMaterial
	>[];

/** The stamp's left and right corner in row `k`, from its top (up the road) down, in the scene. */
const row = (mesh: THREE.Mesh, k: number) => {
	const corners = mesh.geometry.getAttribute('position');
	const of = (i: number) =>
		new THREE.Vector3()
			.fromBufferAttribute(corners, (i + corners.count) % corners.count)
			.add(mesh.position);
	return [of(2 * k), of(2 * k + 1)] as const;
};
/** From the middle of its bottom edge to the middle of its top: the way it reads. */
const upOf = (mesh: THREE.Mesh) => {
	const [a, b] = row(mesh, 0);
	const [c, d] = row(mesh, -1);
	return a.add(b).sub(c).sub(d).divideScalar(2);
};

describe('the roadside’s chalk (#3029)', () => {
	const heart: Chalk = { key: 'kim@1500', stamp: 'heart', letter: '', u: 1500 };
	const initial: Chalk = {
		key: 'kim@2500',
		stamp: 'initial',
		letter: 'A',
		u: 2500,
	};

	it('lays each stamp flat on the road at its metre, unlit, reading up the road', () => {
		const layer = makeChalk(route, RIDE);
		layer.update([heart, initial]);
		expect(stamps(layer)).toHaveLength(2);
		for (const [mesh, c] of stamps(layer).map(
			(m, i) => [m, [heart, initial][i]] as const,
		)) {
			const p = at(route, c.u);
			const { lx, lz } = leftOf(p.heading);
			expect(mesh.position.x).toBeCloseTo(p.x + lx * BESIDE, 3);
			expect(mesh.position.z).toBeCloseTo(p.z + lz * BESIDE, 3);
			// On the asphalt, a hair above it: the road rides ROAD_LIFT over the centre line.
			const asphalt = yOf(route, p.ele) + ROAD_LIFT;
			expect(mesh.position.y - asphalt).toBeGreaterThan(0);
			expect(mesh.position.y - asphalt).toBeLessThan(0.1);
			// Reading up the road: the texture's top points the way the riders
			// go, and up the 6 % it lies on; its right side is on their right.
			const top = upOf(mesh);
			const flat = Math.hypot(top.x, top.z);
			expect(top.x / flat).toBeCloseTo(Math.sin(p.heading), 6);
			expect(top.z / flat).toBeCloseTo(Math.cos(p.heading), 6);
			expect(top.y / flat).toBeCloseTo(0.06 * EXAG, 6);
			const [left, right] = row(mesh, 4);
			const across = right.sub(left).normalize();
			expect(across.x).toBeCloseTo(-lx, 6);
			expect(across.y).toBeCloseTo(0, 6);
			expect(across.z).toBeCloseTo(-lz, 6);
			// Scenery, shaded as the road's paint is (ADR-0072), and nothing on it glows (ADR-0005).
			expect(mesh.material).toBeInstanceOf(roadMaterial(RIDE.road).constructor);
			expect(mesh.material.emissive.getHex()).toBe(0);
			expect(mesh.userData.stamp).toBe(c.stamp);
		}
	});

	it('lies beside the riders’ line, never under three abreast, and on the asphalt (v2-erg)', () => {
		const layer = makeChalk(route, RIDE);
		layer.update([heart]);
		const [mesh] = stamps(layer);
		const [left, right] = row(mesh, 4);
		const half = left.distanceTo(right) / 2;
		// Three abreast ride ±LANE; the room's rider reaches 0.45 m either side of their line.
		const widest = ((lanesFor(6) - 1) / 2) * LANE + 0.45;
		expect(BESIDE - half).toBeGreaterThan(widest);
		expect(BESIDE + half).toBeLessThanOrEqual(ROAD_W / 2);
	});

	it('keeps a stamp while it lies on the road, and lets it go once ridden over', () => {
		const layer = makeChalk(route, RIDE);
		layer.update([heart, initial]);
		const [first, second] = stamps(layer);
		layer.update([initial]);
		expect(stamps(layer)).toEqual([second]);
		expect(stamps(layer)).not.toContain(first);
		layer.update([initial, { ...heart, key: 'cy@1700', u: 1700 }]);
		expect(stamps(layer)[0]).toBe(second);
		layer.update([]);
		expect(stamps(layer)).toHaveLength(0);
	});

	it('banks with the ribbon through a hairpin: on the tilted asphalt at its offset, rolled as it is (#3222)', () => {
		const bend = toRoute(switchback());
		const u = 1014; // the 9 m hairpin's apex
		// The bank the ribbon is drawn with there: its rows lie 2 m apart.
		const rows = drawnRows(bend);
		const bank = banksOf(
			rows.map((p) => p.x),
			rows.map((p) => p.z),
		)[u / 2];
		expect(Math.abs(bank)).toBeGreaterThan(0.05);
		const layer = makeChalk(bend, RIDE);
		layer.update([{ ...heart, u }]);
		const [mesh] = stamps(layer);
		const asphalt =
			yOf(bend, at(bend, u).ele) + ROAD_LIFT + across(BESIDE, bank);
		expect(mesh.position.y - asphalt).toBeGreaterThan(0);
		expect(mesh.position.y - asphalt).toBeLessThan(0.05);
		const [left, right] = row(mesh, 4);
		const side = right.sub(left);
		expect(Math.atan(side.y / Math.hypot(side.x, side.z))).toBeCloseTo(bank, 3);
	});

	const every = (from: number, to: number, step: number) =>
		Array.from(
			{ length: Math.floor((to - from) / step) + 1 },
			(_, i) => from + i * step,
		);
	const odd = toRoute(windingRoad());
	// A lap whose start, in floating point, falls a hair short of it: the end of the lap before.
	const lap = every(1, 50, 1).find((k) => (k * odd.length) % odd.length > 1)!;
	const home = toRoute(
		[...Array(41).keys()].map((i) => {
			const m = 60 * Math.min(i, 40 - i);
			return { lat: 0, lon: m / 111_320, ele: 500 + 0.04 * m };
		}),
	);
	it.each([
		// Its grade breaks hard at 1000 and 3000.
		['a climb', route, [...every(996, 1004, 1), 2000, ...every(2996, 3004, 1)]],
		// Its ends meet on the map, 122 m over each other: no road to lap.
		[
			'a hairpin on a climb',
			{ ...toRoute(switchback()), loop: false },
			every(990, 1040, 1),
		],
		[
			'a pass ridden in laps',
			toRoute(syntheticPoints()),
			[-1, 1, 381, 6590, 8032, 8046],
		],
		[
			'a climb ridden in laps whose ends lie apart',
			{ ...route, loop: true },
			[...every(route.length - 3, route.length + 3, 1), 5500],
		],
		[
			'a later lap of an odd length',
			{ ...odd, loop: true },
			[odd.length * lap - 1, odd.length * lap + 1],
		],
		[
			// It turns where it started: left of it is the other side of the road.
			'a street ridden out and back in laps',
			{ ...home, loop: true },
			[home.length - 0.5, home.length, home.length + 0.5],
		],
	])('lies whole on the asphalt as drawn on %s (#4875)', (_, on, metres) => {
		// Drawn as the road it is, whether the ride laps it or not (compose.ts).
		const ribbon = new THREE.Mesh(
			road({ ...on, loop: false }),
			new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
		);
		const layer = makeChalk(on, RIDE);
		layer.update(metres.map((u) => ({ ...heart, key: `kim@${u}`, u })));
		const down = new THREE.Vector3(0, -1, 0);
		let low = Infinity;
		let high = -Infinity;
		let missed = 0;
		for (const mesh of stamps(layer)) {
			// Its own shape: never drawn across the map, or over both lanes.
			expect(upOf(mesh).length()).toBeLessThan(6.5);
			for (let k = 0; k <= 8; k++)
				for (const corner of row(mesh, k)) {
					// A hair inside its edge: a ray on the ribbon's very end meets nothing.
					const from = corner.lerp(mesh.position, 0.001);
					from.y += 5;
					const [hit] = new THREE.Raycaster(from, down, 0, 10).intersectObject(
						ribbon,
					);
					if (!hit) {
						missed++;
						continue;
					}
					low = Math.min(low, hit.distance - 5);
					high = Math.max(high, hit.distance - 5);
				}
			for (let k = 0; k <= 8; k++) {
				const [left, right] = row(mesh, k);
				expect(left.distanceTo(right)).toBeCloseTo(1.41, 1);
			}
		}
		expect(missed).toBe(0);
		// 3 cm over it, but for the crease down each of the ribbon's squares in a 9 m bend.
		expect(low).toBeGreaterThan(-0.03);
		expect(high).toBeLessThan(0.06);
	});
});
