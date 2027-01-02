// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { BunchView } from '#lib/channel/bunch-view.ts';
import { HOME_ROADS, homeRoute } from '#lib/ride/home-roads.ts';
import type { PaintedGate } from '#lib/road/gates.ts';
import { compose } from './compose';
import { DESIGNS } from './designs';
import { ribbonOf, road } from './geometry';
import { RIDE } from './look.test-helper';
import { routeOfRoad } from './road-route';
import { flatAt, liftOf } from './road-surface';
import { generate } from './world';
import { BUILD_MS } from './world.test-helper';

/**
 * At a roundabout the road is drawn level where it would bank into its turn
 * (world.ts). Riders and what is painted on the road lie on that asphalt,
 * never on the bank it no longer has, which was up to 8.4 cm off it, and
 * on the ring's asphalt where that is drawn over the road ridden.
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
			// The road ridden, and the rings and arms drawn over it where it runs on them.
			const asphalt = [
				{ of: world.ridden, ridden: true },
				...world.sides
					.filter((s) => s.route.widen || s.route.level)
					.map((s) => ({ of: s.route, ridden: false })),
			].map(({ of, ridden }) => {
				const ribbon = new THREE.Mesh(
					road(of, { ...ribbonOf(of), lift: liftOf(of, ridden) }),
					new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
				);
				ribbon.updateMatrixWorld();
				return ribbon;
			});
			const ray = new THREE.Raycaster();
			const down = new THREE.Vector3(0, -1, 0);
			/** Metres `p` lies over the asphalt straight under or over it. */
			const over = (p: THREE.Vector3) => {
				ray.set(new THREE.Vector3(p.x, p.y + 2, p.z), down);
				const [hit] = ray.intersectObjects(asphalt);
				return hit ? p.y - hit.point.y : Infinity;
			};

			// On the ring, on its arms and where the road eases back into its bank.
			const spots: number[] = [];
			for (let m = 0; m < route.length; m += 10)
				if (flatAt(world.ridden, m) > 0.05) spots.push(m);
			expect(spots.length).toBeGreaterThan(30);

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
					// The ring's asphalt hides a zone ring 3 cm under it.
					if (off < -0.02 || off > 0.03)
						bad.push(`${what} at ${m} m: ${off.toFixed(3)} m`);
				};
				near('you', placeOf(marks.you), 0);
				const ghost = new THREE.Matrix4();
				ghost.fromArray(
					(marks.ghost as THREE.InstancedMesh).instanceMatrix.array,
				);
				near('ghost', new THREE.Vector3().setFromMatrixPosition(ghost), 0);
				near('trail', new THREE.Vector3().fromBufferAttribute(line, 0), 0.03);
				// The stamp from corner to corner: on the ring too, where the ridden line cuts inside it.
				const chalk = marks.chalk as THREE.Mesh;
				const stamp = chalk.geometry.getAttribute('position');
				for (let i = 0; i < stamp.count; i++)
					near(
						'chalk',
						chalk.localToWorld(
							new THREE.Vector3().fromBufferAttribute(stamp, i),
						),
						0.03,
					);
				// The words from their near edge to their far one, a metre either side of the road's middle.
				const words = marks.words as THREE.Mesh;
				const corners = words.geometry.getAttribute('position');
				const corner = (i: number) =>
					words.localToWorld(
						new THREE.Vector3().fromBufferAttribute(corners, i),
					);
				for (let i = 0; i < corners.count; i += 3)
					for (const side of [0, 2])
						near('words', corner(i + 1).lerp(corner(i + side), 1 / 2.9), 0.03);
			}
			w.dispose();
			expect(bad).toEqual([]);
		},
		BUILD_MS,
	);
});
