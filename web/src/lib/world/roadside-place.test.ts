import { beforeAll, describe, expect, it } from 'vitest';
import { HOME_ROADS } from '#lib/ride/home-roads.ts';
import type { Road } from '#lib/road/road.ts';
import { at, leftOf } from '#lib/road/along.ts';
import { toRoute, type Route } from '#lib/road/route.ts';
import { Biome } from './biome';
import { yOf } from './geometry';
import { kitSpec, PIECE_MODELS, PROP_KINDS, type KitKind } from './props/kit';
import { tileOf } from './props/tiles';
import { routeOfRoad } from './road-route';
import {
	ART,
	BLOCK_M,
	COW_SLOPE_M,
	FOOT,
	reach,
	roadsidePlacer,
	spriteOwns,
	stretchesFor,
	type Spot,
} from './roadside-place';
import { syntheticPoints } from './synthetic';
import { linesOf } from './lines';
import { FORMATION } from './terrain/road-profile';
import { generate, type World } from './world';
import { BUILD_MS, longLoopPoints } from './world.test-helper';

describe('the roadside’s stretches', () => {
	it('stands what is ahead within reach and a little behind, nearest first', () => {
		expect(stretchesFor(1000, 100_000, false)).toEqual([3, 4, 5, 2]);
	});

	it('keeps a few stretches on a long road, never the whole of it', () => {
		expect(stretchesFor(50_000, 200_000, false).length).toBeLessThanOrEqual(4);
	});

	it('stops at the road’s ends', () => {
		expect(stretchesFor(0, 100_000, false)).toEqual([0, 1]);
		expect(stretchesFor(99_900, 100_000, false)).toEqual([333, 332]);
	});

	it('wraps a loop round to its start', () => {
		expect(stretchesFor(5900, 6000, true)).toEqual([19, 0, 1]);
		expect(stretchesFor(6050, 6000, true)).toEqual([0, 1, 19]);
	});

	it('takes the start for a rider with no place yet', () => {
		expect(stretchesFor(-Infinity, 6000, false)).toEqual([0, 1]);
	});
});

/** Stacked switchbacks (switchbacks.test.ts): 600 m legs about 60 m apart, each turned 180° over 100 m. */
function stacked(legs: number): Road {
	const heights = [100];
	const turns: number[] = [];
	for (let leg = 0; leg < legs; leg++) {
		for (let s = 0; s < 30; s++) turns.push(0);
		if (leg < legs - 1)
			for (let s = 0; s < 5; s++) turns.push(leg % 2 ? -36 : 36);
	}
	for (let i = 0; i < turns.length; i++) heights.push(heights[i] + 0.065 * 20);
	return { length: turns.length * 20, heights, turns };
}

/** A road that comes round a full circle back onto its own line, then runs on: it passes its own start of the loop. */
function looped(): Road {
	const turns = [
		...Array(20).fill(0),
		...Array(18).fill(20),
		...Array(20).fill(0),
	];
	const heights = [500];
	for (let i = 0; i < turns.length; i++) heights.push(heights[i] + 0.02 * 20);
	return { length: turns.length * 20, heights, turns };
}

type Case = { name: string; route: Route; world: World; stretches: number[] };
const cases: Case[] = [];

/** Each world's road segments, filed under every CELL_M square their bounding box touches. */
const CELL_M = 10;
const roadCells = new WeakMap<World, Map<string, number[]>>();

function cellsOf(world: World): Map<string, number[]> {
	let cells = roadCells.get(world);
	if (cells) return cells;
	cells = new Map();
	for (const line of world.roads)
		for (let i = 0; i + 1 < line.x.length; i++) {
			const seg = [line.x[i], line.z[i], line.x[i + 1], line.z[i + 1]];
			const [x0, x1] = [Math.min(seg[0], seg[2]), Math.max(seg[0], seg[2])];
			const [z0, z1] = [Math.min(seg[1], seg[3]), Math.max(seg[1], seg[3])];
			for (
				let ci = Math.floor(x0 / CELL_M);
				ci <= Math.floor(x1 / CELL_M);
				ci++
			)
				for (
					let cj = Math.floor(z0 / CELL_M);
					cj <= Math.floor(z1 / CELL_M);
					cj++
				) {
					const k = `${ci}:${cj}`;
					const list = cells.get(k);
					if (list) list.push(...seg);
					else cells.set(k, [...seg]);
				}
		}
	roadCells.set(world, cells);
	return cells;
}

/**
 * Metres from (x, z) to the nearest of the world's roads, Infinity when none is within r.
 * A segment nearer than r has a point inside the square of half side r round (x, z), so its
 * bounding box touches one of the cells that square covers: looking there finds it.
 * ponytail: every segment against every spot took 45 s and timed out on a busy runner.
 */
function roadDistance(world: World, x: number, z: number, r: number): number {
	const cells = cellsOf(world);
	let best = Infinity;
	for (
		let ci = Math.floor((x - r) / CELL_M);
		ci <= Math.floor((x + r) / CELL_M);
		ci++
	)
		for (
			let cj = Math.floor((z - r) / CELL_M);
			cj <= Math.floor((z + r) / CELL_M);
			cj++
		) {
			const segs = cells.get(`${ci}:${cj}`) ?? [];
			for (let k = 0; k < segs.length; k += 4) {
				const [ax, az] = [segs[k], segs[k + 1]];
				const dx = segs[k + 2] - ax;
				const dz = segs[k + 3] - az;
				const len = dx * dx + dz * dz;
				const t =
					len > 0
						? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len))
						: 0;
				best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
			}
		}
	return best;
}

const linesAt = (c: Case) => linesOf(c.route, c.world.arches, true);

/** Every case's spots, placed once: placing is deterministic (the last test holds it to that). */
const placed = new WeakMap<Case, Spot[][]>();
const all = (c: Case) => {
	let spots = placed.get(c);
	if (!spots) {
		const placer = roadsidePlacer(c.route, c.world, linesAt(c));
		spots = c.stretches.map((b) => placer.spots(b));
		placed.set(c, spots);
	}
	return spots;
};

beforeAll(async () => {
	const add = (name: string, route: Route, stretches?: number[]) => {
		const last = Math.ceil(route.length / BLOCK_M) - 1;
		cases.push({
			name,
			route,
			world: generate(route),
			stretches: stretches ?? Array.from({ length: last + 1 }, (_, b) => b),
		});
	};
	for (const home of HOME_ROADS)
		add(home.name, toRoute(syntheticPoints(await home.shape())));
	add('stacked switchbacks', routeOfRoad(stacked(4)));
	add('a road round onto itself', routeOfRoad(looped()));
	// A long road, a stretch of it here and there: the roadside holds anywhere along it.
	add('a 124 km loop', toRoute(longLoopPoints()), [0, 1, 2, 150, 151, 412]);
}, BUILD_MS * 4);

describe('where the roadside stands', () => {
	it('turns a crowd out at every finish and every top', () => {
		for (const c of cases) {
			const people = all(c)
				.flat()
				.filter((s) => ART[s.art].name === 'person');
			for (const l of linesAt(c)) {
				if (!c.stretches.includes(Math.floor((l.m - 1) / BLOCK_M))) continue;
				const p = at(c.route, l.m);
				const near = people.filter(
					(s) => Math.hypot(s.x - p.x, s.z - p.z) < 50,
				).length;
				expect(near, `${c.name} at ${l.kind} ${l.m}`).toBeGreaterThan(4);
			}
		}
	}, 120_000);

	it('keeps every thing its half width off every road, round hairpins and where a road comes back by itself', () => {
		for (const c of cases) {
			const worst = all(c)
				.flat()
				.map((s) => {
					const clear = FORMATION + reach(s.art);
					return roadDistance(c.world, s.x, s.z, clear + 1) - clear;
				})
				.reduce((a, b) => Math.min(a, b), Infinity);
			expect(worst, c.name).toBeGreaterThanOrEqual(-0.05);
		}
	}, 120_000);

	it('stands no tree between a sign and the rider coming up a straight to it', () => {
		let read = 0;
		for (const c of cases) {
			const trees = all(c)
				.flat()
				.filter((s) => /spruce|leafy/.test(ART[s.art].name));
			for (const d of c.stretches.flatMap((b) =>
				Array.from({ length: 24 }, (_, k) => b * BLOCK_M + 60 + k * 10),
			)) {
				if (d > c.route.length) continue;
				const [far, near] = [at(c.route, d - 40), at(c.route, d)];
				if (Math.abs(far.heading - near.heading) > 0.05) continue;
				const right = leftOf(far.heading);
				const [ex, ez] = [far.x - 1.75 * right.lx, far.z - 1.75 * right.lz];
				for (const s of c.world.tile(...tileOf(near.x, near.z)).signs) {
					const [dx, dz] = [s.x - ex, s.z - ez];
					// Beside this row, and facing this way.
					if (Math.hypot(s.x - near.x, s.z - near.z) > 9) continue;
					if (s.turn[1] * dx + s.turn[0] * dz > 0) continue;
					read++;
					const hidden = trees.filter((t) => {
						const k = ((t.x - ex) * dx + (t.z - ez) * dz) / (dx * dx + dz * dz);
						return (
							k > 0 &&
							k < 1 &&
							Math.hypot(t.x - ex - dx * k, t.z - ez - dz * k) <
								reach(t.art) * 0.8
						);
					});
					expect(hidden, `${c.name}: ${s.lines} at ${d} m`).toEqual([]);
				}
			}
		}
		expect(read).toBeGreaterThan(10);
	}, 120_000);

	it('stands nothing in anything else', () => {
		for (const c of cases) {
			const spots = all(c).flat();
			const grid = new Map<string, Spot[]>();
			const key = (x: number, z: number) =>
				`${Math.floor(x / 3)}:${Math.floor(z / 3)}`;
			for (const s of spots) {
				const k = key(s.x, s.z);
				grid.set(k, [...(grid.get(k) ?? []), s]);
			}
			const touching: string[] = [];
			for (const s of spots) {
				const [i, j] = [Math.floor(s.x / 3), Math.floor(s.z / 3)];
				for (let di = -1; di <= 1; di++)
					for (let dj = -1; dj <= 1; dj++)
						for (const o of grid.get(`${i + di}:${j + dj}`) ?? []) {
							if (o === s) continue;
							const gap =
								Math.hypot(o.x - s.x, o.z - s.z) -
								FOOT[ART[s.art].name] -
								FOOT[ART[o.art].name];
							if (gap < -1e-6)
								touching.push(`${ART[s.art].name}/${ART[o.art].name}`);
						}
			}
			expect(touching, c.name).toEqual([]);
		}
	}, 120_000);

	it('stands nothing inside a house, a sign or anything else the world builds there', () => {
		const kits = new Set<string>([...PROP_KINDS, ...PIECE_MODELS]);
		for (const c of cases) {
			const inside: string[] = [];
			// A tile's things, gathered once: neighbouring spots share most of their nine tiles.
			const tileThings = new Map<
				string,
				{ kind: string; x: number; z: number; r: number }[]
			>();
			const thingsAt = (i: number, j: number) => {
				const k = `${i}:${j}`;
				let things = tileThings.get(k);
				if (things) return things;
				const t = c.world.tile(i, j);
				things = [
					...t.props.filter((p) => !spriteOwns(c.world, p.kind, p.x, p.z)),
					...t.pieces.map((p) => ({ ...p, scale: 1 })),
				].map((p) => ({
					kind: p.kind,
					x: p.x,
					z: p.z,
					// The contact box's inner circle: inside it is inside the thing, whichever way it is turned.
					r: kits.has(p.kind)
						? Math.min(
								kitSpec(p.kind as KitKind).hw,
								kitSpec(p.kind as KitKind).hd,
							) * p.scale
						: 0.2,
				}));
				tileThings.set(k, things);
				return things;
			};
			for (const s of all(c).flat()) {
				const [ti, tj] = tileOf(s.x, s.z);
				for (let i = ti - 1; i <= ti + 1; i++)
					for (let j = tj - 1; j <= tj + 1; j++)
						for (const p of thingsAt(i, j))
							if (
								Math.hypot(p.x - s.x, p.z - s.z) <
								p.r + FOOT[ART[s.art].name]
							)
								inside.push(`${ART[s.art].name} in ${p.kind}`);
			}
			expect(inside, c.name).toEqual([]);
		}
	}, 120_000);

	it('stands everything on the ground: nothing floats, and a cow grazes only on a gentle bank', () => {
		for (const c of cases) {
			const off: string[] = [];
			for (const s of all(c).flat()) {
				const ground = yOf(c.route, c.world.heightAt(s.x, s.z));
				const name = ART[s.art].name;
				if (name !== 'cow' && Math.abs(s.y - ground) > 1e-6) off.push(name);
				// A cow stands on its lower end: never over the ground, never sunk past a gentle bank.
				if (
					name === 'cow' &&
					(s.y > ground + 1e-6 || ground - s.y > COW_SLOPE_M * 1.2)
				)
					off.push('a cow off its bank');
				// Whichever way the bank falls: a cow on a cliff, seen face on, was never on a gentle one.
				if (name === 'cow') {
					const r = reach(s.art) * 0.8;
					const h = [
						[r, 0],
						[-r, 0],
						[0, r],
						[0, -r],
					].map(([dx, dz]) => c.world.heightAt(s.x + dx, s.z + dz));
					if (Math.max(...h) - Math.min(...h) > COW_SLOPE_M * 1.5)
						off.push('a cow on a steep bank');
				}
			}
			expect(off, c.name).toEqual([]);
		}
	}, 120_000);

	it('grows nothing on water, rock or snow, and no tree above the trees', () => {
		for (const c of cases) {
			const wrong = all(c)
				.flat()
				.filter((s) => {
					const b = c.world.biomeAt(s.x, s.z);
					const tree = ['spruce', 'leafy'].includes(ART[s.art].name);
					return (
						b === null ||
						b === Biome.Water ||
						b === Biome.Rock ||
						b === Biome.Snow ||
						(b === Biome.Alpine && tree)
					);
				});
			expect(wrong.length, c.name).toBe(0);
		}
	}, 120_000);

	it('leaves no stretch of road bare', () => {
		for (const c of cases) {
			const counts = all(c).map((spots, k) => ({
				b: c.stretches[k],
				n: spots.length,
			}));
			// A stretch cut short at the road's end may be bare; a whole one never is.
			const whole = counts.filter(
				({ b }) => (b + 1) * BLOCK_M <= c.route.length,
			);
			expect(Math.min(...whole.map((w) => w.n)), c.name).toBeGreaterThan(10);
		}
	}, 120_000);

	it('stands the same things in the same places whichever stretch is built first, on every screen', () => {
		for (const c of cases) {
			const forward = all(c);
			const fresh = roadsidePlacer(c.route, generate(c.route), linesAt(c));
			const backward = [...c.stretches]
				.reverse()
				.map((b) => fresh.spots(b))
				.reverse();
			expect(backward, c.name).toEqual(forward);
		}
	}, 240_000);
});
