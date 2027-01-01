// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { BunchView } from '#lib/channel/bunch-view.ts';
import { HOME_ROADS, homeRoute } from '#lib/ride/home-roads.ts';
import type { PaintedGate } from '#lib/road/gates.ts';
import { compose } from './compose';
import { DESIGNS } from './designs';
import { road } from './geometry';
import { RIDE } from './look.test-helper';
import { routeOfRoad } from './road-route';
import { flatAt } from './road-surface';
import { sharedAt } from './shared-road';
import { generate } from './world';
import { BUILD_MS } from './world.test-helper';

/**
 * At a roundabout the road is drawn level where it would bank into its turn
 * (world.ts). Riders and what is painted on the road lie on that asphalt,
 * never on the bank it no longer has: that was up to 8.4 cm off it.
 */

const placeOf = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());

describe.each([false, true])('at a roundabout, ridden in laps: %s', (loop) => {
	it(
		'you, your ghost, your trail, the chalk and the block words lie on the asphalt as it is drawn',
		async () => {
			const design = DESIGNS.find((d) => d.rings)!;
			const home = HOME_ROADS.find((h) => h.id === design.id)!;
			const route = routeOfRoad((await homeRoute(home)).road);
			const world = generate(route);
			const ribbon = new THREE.Mesh(
				road(world.ridden),
				new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
			);
			ribbon.updateMatrixWorld();
			const ray = new THREE.Raycaster();
			const down = new THREE.Vector3(0, -1, 0);
			/** Metres `p` lies over the asphalt straight under or over it. */
			const over = (p: THREE.Vector3) => {
				ray.set(new THREE.Vector3(p.x, p.y + 2, p.z), down);
				const [hit] = ray.intersectObject(ribbon);
				return hit ? p.y - hit.point.y : Infinity;
			};

			// Where the road eases out of its bank beside a ring, and is drawn itself: neither on the ring nor hidden under an arm.
			const spots: number[] = [];
			for (let m = 0; m < route.length; m += 10)
				if (flatAt(world.ridden, m) > 0.05 && sharedAt(world.ridden, m) === 0)
					spots.push(m);
			expect(spots.length).toBeGreaterThan(10);

			let m = spots[0];
			let gates: PaintedGate[] = [];
			const view = (): BunchView => ({
				m,
				mps: 0,
				elapsed: 30,
				// You ride as alone, in the right lane: a bunch of one rides the middle, which no bank moves.
				order: [],
				offsets: {},
				resting: [],
				present: new Map(),
				game: false,
				cheered: [],
				chalk: [{ key: `a@${m}`, stamp: 'heart', letter: '', u: m }],
			});
			const w = compose(
				{
					route,
					world,
					style: RIDE,
					ftp: 250,
					youId: 'a',
					loop,
					metre: () => ({ m, mps: 0 }),
					bunch: view,
					gates: () => gates,
					ghosts: () => [{ m, mps: 0 }],
				},
				null,
			);
			const bad: string[] = [];
			for (m of spots) {
				gates = [{ index: m, m, words: 'TEMPO', sprint: false }];
				// Long enough for the figure to ease onto its new metre.
				for (let k = 0; k < 4; k++) w.advanceBy(1);
				w.scene.updateMatrixWorld(true);
				const marks: Record<string, THREE.Object3D> = {};
				w.scene.traverseVisible((o) => {
					if (o.userData.rider) marks.you = o;
					if (o.userData.kind) marks[o.userData.kind] ??= o;
					if (o.userData.words) marks.words = o;
				});
				const line = (marks.trail as THREE.Mesh).geometry.getAttribute(
					'position',
				);
				const near = (what: string, p: THREE.Vector3, lift: number) => {
					const off = over(p) - lift;
					if (Math.abs(off) > 0.015)
						bad.push(`${what} at ${m} m: ${off.toFixed(3)} m`);
				};
				near('you', placeOf(marks.you), 0);
				const ghost = new THREE.Matrix4();
				ghost.fromArray(
					(marks.ghost as THREE.InstancedMesh).instanceMatrix.array,
				);
				near('ghost', new THREE.Vector3().setFromMatrixPosition(ghost), 0);
				near('trail', new THREE.Vector3().fromBufferAttribute(line, 0), 0.03);
				near('chalk', placeOf(marks.chalk), 0.03);
				// The words' own near edge, a metre either side of the road's middle.
				for (const x of [-1, 1])
					near(
						'words',
						marks.words.localToWorld(new THREE.Vector3(x, 0, 0)),
						0.03,
					);
			}
			w.dispose();
			expect(bad).toEqual([]);
		},
		BUILD_MS,
	);
});
