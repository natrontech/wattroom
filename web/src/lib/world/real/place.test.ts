import { describe, expect, it } from 'vitest';
import { roadStep, turnedRound, type Road } from '#lib/road/road.ts';
import { routeOfRoad, type RidePlace } from '../road-route';
import { Biome } from '../biome';
import { EXAG, yOf } from '../road-surface';
import { FORMATION } from '../terrain/road-profile';
import { generate, type World } from '../world';
import { BUILD_MS, worstRiseThroughRoad } from '../world.test-helper';
import { STREET, type RealPlace } from './data';
import { goldenPlace, goldenRoad, roadZ } from './golden.test-helper';
import { lineOn } from './map';
import { lineAt } from './scene';
import { streetsOf, type V3 } from './streets';
import { corners } from './town';

/** The place as the server cuts it for a crew (geo/encode.go): the road between its anchors, its heights from that road's first. */
function crews(): { road: Road; place: RealPlace } {
	const p = goldenPlace;
	const k = Math.round(1000 / roadStep(goldenRoad));
	const startM = k * roadStep(goldenRoad);
	const first = Math.ceil((startM - p.fromM) / p.stepM);
	const n = Math.floor((p.roadM - 2 * startM) / p.stepM);
	return {
		road: {
			length: p.roadM - 2 * startM,
			heights: goldenRoad.heights.slice(k, -k),
			turns: goldenRoad.turns.slice(k, -k),
		},
		place: {
			...p,
			startM,
			roadM: p.roadM - 2 * startM,
			fromM: p.fromM + first * p.stepM,
			line: p.line.slice(first, first + n),
		},
	};
}
const built = (road: Road, real: RidePlace) => {
	const route = routeOfRoad(road, true, real);
	return { route, world: generate(route) };
};
const own = built(goldenRoad, { place: goldenPlace });

/** Where the country's middle lies in the place's own metres: under the line's middle. */
const mid = lineAt(goldenPlace, goldenPlace.length / 2);
const spot = (x: number, z: number) => [mid[0] + x, mid[1] + z] as const;

/** Every house along the road, as it stands. */
const houses = (w: World) =>
	[
		...w.tilesWithin(...spot(0, 0), 1500),
		...w.tilesWithin(...spot(-1200, 0), 600),
	]
		.filter(
			([i, j], k, all) => all.findIndex((t) => t[0] === i && t[1] === j) === k,
		)
		.flatMap(([i, j]) => w.town!.houses(i, j));

describe('a road with a map of where it runs', () => {
	it('lies on the map’s line between its ends, at the ride’s own metres', () => {
		const { route } = own;
		expect(route.length).toBe(goldenRoad.length);
		let worst = 0;
		for (let k = 150; k < route.x.length - 150; k++) {
			const [x, z] = [route.x[k] - mid[0], route.z[k] - mid[1]];
			worst = Math.max(worst, Math.abs(z - roadZ(x)));
		}
		// The file itself is 4 m off it.
		expect(worst).toBeLessThan(1.5);
	});

	it('is drawn on its map the way it is ridden, and back', () => {
		const line = (turned: boolean) =>
			lineOn(goldenPlace, turned, 0, goldenRoad.length, 50);
		const [there, back] = [line(false), line(true)];
		expect(there.length).toBe(back.length);
		const [a, b] = [there[20], back[back.length - 21]];
		expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(1);
		// The motorway 3 km south is the map's alone.
		const far = goldenPlace.distant.flatMap((d) => d.line.map(([, z]) => z));
		expect(goldenPlace.distant.every((d) => d.kind === STREET.motorway)).toBe(
			true,
		);
		expect(far.some((z) => Math.abs(z - mid[1] - 3000) < 5)).toBe(true);
	});

	it('has its bridge, its lake and its wood where the map has them', () => {
		const { world } = own;
		expect(world.bridges).toHaveLength(1);
		const [lakeX, lakeZ] = spot(1200, roadZ(1200) + 290);
		const level = world.waterAt(lakeX, lakeZ)!;
		expect(Math.abs(level + goldenPlace.datum - 404)).toBeLessThan(3);
		expect(world.heightAt(lakeX, lakeZ)).toBeLessThan(level);
		expect(world.waterAt(...spot(-575, 600))).not.toBeNull();
		expect(world.biomeAt(...spot(-1500, roadZ(-1500) - 300))).toBe(
			Biome.Forest,
		);
	});

	it('runs over its ground, never under it', () => {
		expect(worstRiseThroughRoad(own.route, own.world)).toBeLessThan(0.05);
	});

	it(
		'is one country for its owner, for a crew on its cut of it, and for a ride the other way',
		() => {
			const crew = crews();
			const others = [
				built(crew.road, { place: crew.place }),
				built(turnedRound(goldenRoad), { place: goldenPlace, turned: true }),
				built(turnedRound(crew.road), { place: crew.place, turned: true }),
			];
			const at = own.world.bridges[0];
			const start = crew.place.startM;
			const spans = [
				[at[0] - start, at[1] - start],
				[goldenRoad.length - at[1], goldenRoad.length - at[0]],
				[start + crew.road.length - at[1], start + crew.road.length - at[0]],
			];
			others.forEach(({ route, world }, k) => {
				const mine = houses(own.world);
				expect(houses(world).map((h) => h.kind)).toEqual(
					mine.map((h) => h.kind),
				);
				expect(world.bridges).toHaveLength(1);
				expect(Math.abs(world.bridges[0][0] - spans[k][0])).toBeLessThan(15);
				expect(Math.abs(world.bridges[0][1] - spans[k][1])).toBeLessThan(15);
				for (let x = -2500; x <= 2500; x += 500) {
					const p = spot(x, roadZ(x) + 130);
					expect(
						Math.abs(world.heightAt(...p) - own.world.heightAt(...p)),
					).toBeLessThan(1.5);
				}
				expect(worstRiseThroughRoad(route, world)).toBeLessThan(0.05);
			});
		},
		BUILD_MS,
	);
});

describe('a road ridden out and home again on the map’s line', () => {
	// A turn on the spot, and a barometer that came home 7 m higher than it went out.
	const out = Math.round(7000 / roadStep(goldenRoad));
	const there = goldenRoad.heights.slice(0, out + 1);
	const back = there.slice(0, -2000 / roadStep(goldenRoad)).length;
	const road: Road = {
		length: (2 * out - back) * roadStep(goldenRoad),
		heights: [
			...there,
			...there
				.slice(back, -1)
				.reverse()
				.map((h, k) => h + Math.min(7, k / 10)),
		],
		turns: [
			...goldenRoad.turns.slice(0, out),
			...goldenRoad.turns
				.slice(back, out)
				.reverse()
				.map((t) => -t),
		],
	};
	const p = goldenPlace;
	const to = Math.round((out * roadStep(goldenRoad) - p.fromM) / p.stepM);
	const line = p.line.slice(0, to + 1);
	const from = Math.round((back * roadStep(goldenRoad) - p.fromM) / p.stepM);
	const place: RealPlace = {
		...p,
		length: road.length,
		roadM: road.length,
		line: [...line, ...line.slice(from, -1).reverse()],
	};

	it.each([
		['as recorded', false, 0],
		// Where the way out runs on past the way home's end, the two meet.
		['turned round', true, 2],
	])('is one road there, %s', (_, turned, meetings) => {
		const { route, world } = built(turned ? turnedRound(road) : road, {
			place,
			turned,
		});
		// Every metre of the way home is on the way out, but the turn itself.
		const twice = route.shared!.filter((s) => s === 1).length * route.step;
		expect(twice).toBeGreaterThan(1850);
		// No crossing of itself, and no bridge over it.
		expect(route.bare ?? []).toHaveLength(meetings);
		for (const [a, b] of world.bridges) expect(b - a).toBeLessThan(110);
		expect(worstRiseThroughRoad(route, world)).toBeLessThan(0.05);
	});
});

describe('what stands along it', () => {
	it('has every house the map has, clear of the road, on the ground and out of the water', () => {
		const { world } = own;
		const all = houses(world);
		expect(all).toHaveLength(goldenPlace.houses.length);
		for (const h of all)
			for (const [x, z] of corners(h)) {
				const hit = world.town!.nearest(x, z);
				if (hit) expect(hit.d).toBeGreaterThan(FORMATION);
				expect(world.waterAt(x, z)).toBeNull();
				// Its floor is never in the air by more than its walls reach down.
				expect(h.base - world.heightAt(x, z)).toBeLessThan(h.high / EXAG);
			}
	});

	it('lays its streets on the ground, off the road ridden, each joined to it once', () => {
		const { route, world } = own;
		const town = world.town!;
		const of = (kind: number) =>
			town.mouths.filter((m) => town.streets[m.street].kind === kind).length;
		expect([of(STREET.street), of(STREET.track)]).toEqual([1, 1]);
		const grey: V3 = [0.5, 0.5, 0.5];
		const streets = streetsOf({
			...town,
			heightAt: world.heightAt,
			waterAt: world.waterAt,
			channelAt: world.channelAt,
			surfaceAt: world.roadSurfaceAt,
			level: world.level,
			yOf: (e) => yOf(route, e),
			ribbon: 0.12,
			colors: {
				asphalt: grey,
				lane: grey,
				track: grey,
				stone: grey,
				earth: grey,
			},
		});
		let corner = 0;
		let onRoad = 0;
		for (const [i, j] of world.tilesWithin(...spot(-700, 0), 1200)) {
			const pieces = streets.tile(i, j);
			let r = pieces.next();
			while (!r.done) r = pieces.next();
			const { pos } = r.value;
			for (let k = 0; k < pos.length; k += 3) {
				corner++;
				expect(pos.slice(k, k + 3).every(Number.isFinite)).toBe(true);
				const hit = town.nearest(pos[k], pos[k + 2]);
				if (hit && hit.d < 2.5) onRoad++;
			}
		}
		expect(corner).toBeGreaterThan(300);
		expect(onRoad).toBe(0);
	});

	it('grows nothing in a house or on a street', () => {
		const { world } = own;
		const h = houses(world)[0];
		expect(world.town!.blocks(h.x, h.z, 0.5)).toBe(true);
		const street = world.town!.streets.find((s) => s.kind === STREET.street)!;
		const [x, z] = street.line[Math.floor(street.line.length / 2)];
		expect(world.town!.blocks(x, z, 0.5)).toBe(true);
		expect(world.town!.blocks(...spot(500, -900), 2)).toBe(false);
	});
});
