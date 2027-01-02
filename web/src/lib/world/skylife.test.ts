// @vitest-environment happy-dom
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { HOME_ROADS } from '#lib/ride/home-roads.ts';
import { at } from '#lib/road/along.ts';
import { toRoute, type Route } from '#lib/road/route.ts';
import { linesOf } from './lines';
import { DIORAMA_RIDE } from './look.test-helper';
import { makeSkylife, startleM } from './skylife';
import { syntheticPoints } from './synthetic';
import { FORMATION } from './terrain/road-profile';
import { generate, type World } from './world';
import { BUILD_MS } from './world.test-helper';

/** 36 km/h, in steps of a tenth of a second. */
const V = 10;
const DT = 0.1;

describe('what lives over the road', () => {
	let route: Route;
	let world: World;
	beforeAll(async () => {
		const road = HOME_ROADS.find((r) => r.name === 'Valley loop')!;
		route = toRoute(syntheticPoints(await road.shape()));
		world = generate(route);
	}, BUILD_MS);
	const make = () =>
		makeSkylife(route, world, DIORAMA_RIDE, linesOf(route, world.arches, true));
	const flockOf = (s: ReturnType<typeof makeSkylife>) =>
		s.group.children.find((o) => o.userData.kind === 'flock') as THREE.Mesh;

	it('startles a flock ahead of the rider, off the road, a few times in 6 km and never two at once', () => {
		let up = 0;
		const life = make();
		for (let d = 0; d < 6000; d += V * DT) {
			const before = life.flying;
			life.update(d, V, DT, false);
			if (before || !life.flying) continue;
			up++;
			const f = flockOf(life).position;
			const p = at(route, d);
			const away = Math.hypot(f.x - p.x, f.z - p.z);
			expect(away).toBeLessThan(startleM(V) + 2 * FORMATION);
			expect(away).toBeGreaterThan(startleM(V) - 5);
			expect(world.clearOf(f.x, f.z, FORMATION)).toBe(true);
		}
		expect(up).toBeGreaterThanOrEqual(3);
		expect(up).toBeLessThanOrEqual(8);
	}, 60_000);

	it('flies nothing on the steady camera, and leaves a standing rider their flock', () => {
		const still = make();
		for (let d = 0; d < 3000; d += V * DT) {
			still.update(d, V, DT, true);
			if (still.flying) throw new Error(`a flock went up at ${d} m`);
		}
		expect(flockOf(still).visible).toBe(false);
		const stood = make();
		for (let k = 0; k < 200; k++) {
			stood.update(1000, 0, DT, false);
			if (stood.flying) throw new Error('a flock left a standing rider');
		}
	}, 60_000);
});
