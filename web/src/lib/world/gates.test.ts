// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { at } from '#lib/road/along.ts';
import { legsRoad, switchback } from '#lib/road/fixtures.ts';
import { toRoute } from '#lib/road/route.ts';
import type { PaintedGate } from '#lib/road/gates.ts';
import { BANNER_M, CHEVRONS_M, makeGates } from './gates';
import { road, ROAD_LIFT, roadMaterial, yOf } from './geometry';
import { RIDE } from './look.test-helper';
import { routeOfRoad } from './road-route';
import { syntheticPoints } from './synthetic';
import { ROAD_W } from './terrain/road-profile';

const route = routeOfRoad(legsRoad([1000, 0], [3000, 6], [1000, 0]));
const tempo: PaintedGate = {
	index: 1,
	m: 600,
	words: 'TEMPO 220 W',
	sprint: false,
};
const sprint: PaintedGate = {
	index: 2,
	m: 2400,
	words: 'SPRINT',
	sprint: true,
};

type Layer = ReturnType<typeof makeGates>;
const kind = (layer: Layer, k: string) =>
	layer.group.children.filter((o) => o.userData.kind === k);
const words = (layer: Layer) =>
	kind(layer, 'gate').filter((o) => o.visible) as THREE.Mesh<
		THREE.BufferGeometry,
		THREE.MeshLambertMaterial
	>[];
const chevrons = (layer: Layer) =>
	kind(layer, 'chevrons')[0] as THREE.InstancedMesh<
		THREE.BufferGeometry,
		THREE.MeshLambertMaterial
	>;

/** The words' left and right corner in row `k`, from their top (up the road) down, in the scene. */
const row = (mesh: THREE.Mesh, k: number) => {
	const corners = mesh.geometry.getAttribute('position');
	const of = (i: number) =>
		new THREE.Vector3()
			.fromBufferAttribute(corners, (i + corners.count) % corners.count)
			.add(mesh.position);
	return [of(3 * k), of(3 * k + 2)] as const;
};

describe('the next blocks painted on the road (#3101)', () => {
	it('paints a block’s words flat on the asphalt from where it starts, reading up the road', () => {
		const layer = makeGates(route, RIDE);
		layer.update([tempo, sprint], 0);
		const painted = words(layer);
		expect(painted.map((m) => m.userData.words)).toEqual([
			'TEMPO 220 W',
			'SPRINT',
		]);
		for (const [mesh, g] of painted.map(
			(m, i) => [m, [tempo, sprint][i]] as const,
		)) {
			const p = at(route, g.m);
			expect(mesh.position.x).toBeCloseTo(p.x, 3);
			expect(mesh.position.z).toBeCloseTo(p.z, 3);
			const asphalt = yOf(route, p.ele) + ROAD_LIFT;
			expect(mesh.position.y - asphalt).toBeGreaterThan(0);
			expect(mesh.position.y - asphalt).toBeLessThan(0.1);
			// The paint runs up the road from the gate's metre, never back down it, its right side on the riders' right.
			const [near, far] = [row(mesh, -1), row(mesh, 0)];
			for (const [k, edge] of [near, far].entries()) {
				const q = at(route, g.m + 16 * k);
				const middle = edge[0].clone().lerp(edge[1], 0.5);
				expect(middle.x).toBeCloseTo(q.x, 3);
				expect(middle.z).toBeCloseTo(q.z, 3);
				const right = edge[1].clone().sub(edge[0]);
				expect(right.length()).toBeLessThanOrEqual(ROAD_W);
				expect(right.normalize().x).toBeCloseTo(-Math.cos(q.heading), 6);
				expect(right.z).toBeCloseTo(Math.sin(q.heading), 6);
			}
			// Road paint (ADR-0072), and nothing on it glows (ADR-0005).
			expect(mesh.material).toBeInstanceOf(roadMaterial(RIDE.road).constructor);
			expect(mesh.material.emissive.getHex()).toBe(0);
			expect(mesh.userData.family).toBe('road');
		}
	});

	it('leads to each gate with chevrons over its last 100 m, in the road line', () => {
		const layer = makeGates(route, RIDE);
		layer.update([tempo, sprint], 0);
		const ch = chevrons(layer);
		expect(ch.count).toBe(10);
		expect(ch.material.color.getHexString()).toBe(
			new THREE.Color(RIDE.road.line).getHexString(),
		);
		expect(ch.material.emissive.getHex()).toBe(0);
		const m = new THREE.Matrix4();
		const v = new THREE.Vector3();
		for (let i = 0; i < ch.count; i++) {
			ch.getMatrixAt(i, m);
			v.setFromMatrixPosition(m);
			const gate = i < 5 ? tempo : sprint;
			// On the road somewhere in the 100 m before its gate.
			const near = Array.from({ length: CHEVRONS_M + 1 }, (_, k) =>
				at(route, gate.m - k),
			).some((p) => Math.hypot(p.x - v.x, p.z - v.z) < 0.5);
			expect(near, `chevron ${i}`).toBe(true);
		}
	});

	it('stands a sprint’s banner across the road from 1 km out, and lets it go once ridden past', () => {
		const layer = makeGates(route, RIDE);
		const gates = [tempo, sprint];
		layer.update(gates, sprint.m - BANNER_M - 10);
		expect(kind(layer, 'arch')).toHaveLength(0);
		layer.update(gates, sprint.m - BANNER_M + 10);
		const [arch] = kind(layer, 'arch');
		expect(BANNER_M).toBe(1000);
		expect(arch.userData.words).toBe('SPRINT');
		expect(arch.userData.family).toBe('dressing');
		// The KOM arch's frame and banner faces (furniture.arch), and nothing on it glows.
		arch.traverse((o) => {
			const mats = [
				(o as THREE.Mesh).material ?? [],
			].flat() as THREE.MeshLambertMaterial[];
			for (const mat of mats) expect(mat.emissive.getHex()).toBe(0);
		});
		expect(arch.children).toHaveLength(2);
		const p = at(route, sprint.m);
		expect(arch.position.x).toBeCloseTo(p.x, 3);
		expect(arch.position.z).toBeCloseTo(p.z, 3);
		// The plan ridden again moves it, the same banner.
		const moved = [tempo, { ...sprint, m: sprint.m + 6 }];
		layer.update(moved, sprint.m - 500);
		expect(kind(layer, 'arch')).toEqual([arch]);
		expect(arch.position.x).toBeCloseTo(at(route, sprint.m + 6).x, 3);
		layer.update(moved, sprint.m + 20);
		expect(kind(layer, 'arch')).toHaveLength(0);
	});

	it('paints only the gates it is given, and nothing once none are left', () => {
		const layer = makeGates(route, RIDE);
		layer.update([tempo, sprint], 0);
		const first = words(layer)[0].material.map;
		layer.update([sprint], 700);
		expect(words(layer).map((m) => m.userData.words)).toEqual(['SPRINT']);
		expect(chevrons(layer).count).toBe(5);
		expect(words(layer)[0].material.map).not.toBe(first);
		layer.update([], 2500);
		expect(words(layer)).toHaveLength(0);
		expect(chevrons(layer).count).toBe(0);
	});

	it.each([
		// Its grade breaks hard at 1000 and 3000.
		['a climb', route, [985, 992, 999, 2000, 2985, 2992, 2999]],
		[
			'a hairpin on a climb',
			{ ...toRoute(switchback()), loop: false },
			[980, 990, 1000, 1010, 1020, 1030],
		],
		[
			'a pass ridden in laps',
			toRoute(syntheticPoints()),
			[1, 381, 6590, 8032, 8046],
		],
		[
			// The next lap starts where the road began: words never run past its end.
			'a climb ridden in laps whose ends lie apart',
			{ ...route, loop: true },
			[route.length - 8, route.length, route.length + 990],
		],
		['a climb’s end', route, [route.length - 8, route.length + 1]],
	])('lie whole on the asphalt as drawn on %s (#4880)', (_, on, metres) => {
		const ribbon = new THREE.Mesh(
			road({ ...on, loop: false }),
			new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
		);
		const layer = makeGates(on, RIDE);
		const down = new THREE.Vector3(0, -1, 0);
		const bad: string[] = [];
		for (const m of metres) {
			// A new array each time, on the same meshes: words are laid again where the plan moves them.
			layer.update([{ ...tempo, m }], m - 50);
			const [mesh] = words(layer);
			// Culled by where it lies now, never by where it lay.
			const { center, radius } = mesh.geometry.boundingSphere!;
			for (let k = 0; k <= 16; k++) {
				const [left, right] = row(mesh, k);
				// Its own shape: never drawn across the map. Straight from row to row, it is a hand narrower in a 9 m bend.
				expect(Math.abs(left.distanceTo(right) - (ROAD_W - 0.6))).toBeLessThan(
					0.2,
				);
				for (const t of [0.001, 0.25, 0.5, 0.75, 0.999]) {
					const p = left.clone().lerp(right, t);
					expect(p.clone().sub(mesh.position).distanceTo(center)).toBeLessThan(
						radius + 0.01,
					);
					// A hair inside its edge: a ray on the ribbon's very end meets nothing.
					p.lerp(mesh.position.clone().setY(p.y), 0.0001);
					const from = p.clone().setY(p.y + 5);
					const [hit] = new THREE.Raycaster(from, down, 0, 10).intersectObject(
						ribbon,
					);
					const over = hit ? hit.distance - 5 : Infinity;
					if (over < -0.01 || over > 0.08)
						bad.push(`${m} m, row ${k}, ${t}: ${over.toFixed(3)} m`);
				}
			}
		}
		expect(bad).toEqual([]);
	});
});
