import { describe, expect, it } from 'vitest';
import { roadStep, turnedRound, type Road } from '#lib/road/road.ts';
import { routeOfRoad, type RidePlace } from '../road-route';
import { Biome } from '../biome';
import { PIPED_M, wetWithin, type Water } from '../designed';
import { EXAG, yOf } from '../road-surface';
import { FORMATION, ROAD_W } from '../terrain/road-profile';
import { waterSheets } from '../water';
import { generate, pipesOf, type World } from '../world';
import { BUILD_MS, worstRiseThroughRoad } from '../world.test-helper';
import { airfieldOf } from './airfield';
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
		// The airfield's hangar.
		...w.tilesWithin(...spot(2400, -450), 400),
	]
		.filter(
			([i, j], k, all) => all.findIndex((t) => t[0] === i && t[1] === j) === k,
		)
		.flatMap(([i, j]) => w.town!.houses(i, j));

/** A world's streets as they are laid, a tile's corners at a time. */
function laid({ route, world }: ReturnType<typeof built>) {
	const grey: V3 = [0.5, 0.5, 0.5];
	const streets = streetsOf({
		...world.town!,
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
	return (i: number, j: number) => {
		const pieces = streets.tile(i, j);
		let r = pieces.next();
		while (!r.done) r = pieces.next();
		return r.value.pos;
	};
}

/** A stream's width at a cross-section. */
const wideAt = ({ outline: o }: Water, i: number) =>
	Math.hypot(
		o[i][0] - o[o.length - 1 - i][0],
		o[i][1] - o[o.length - 1 - i][1],
	);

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

describe('its brook and its airfield', () => {
	// Where the made-up country has them: server/internal/geo/geotest.
	const BROOK_X = 2500;

	it('runs a brook through the road in a pipe, with no bridge for it', () => {
		const { world } = own;
		const [x] = spot(BROOK_X, 0);
		expect(world.pipes).toHaveLength(2);
		for (const p of world.pipes) expect(Math.abs(p.x - x)).toBeLessThan(15);
		const [a, b] = world.pipes;
		// One end each side of the road, its mouth away from it.
		expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(2 * FORMATION);
		expect(a.way[1] * b.way[1]).toBeLessThan(0);
	});

	it('lays a brook on its bed, and lets it start and end as a trickle', () => {
		const { route, world } = own;
		const brooks = world.waters.filter(
			(w) => w.run && wideAt(w, w.run.levels.length >> 1) < PIPED_M,
		);
		expect(brooks.length).toBeGreaterThan(0);
		for (const w of brooks) {
			const { position } = waterSheets(route, [w], world.heightAt).attributes;
			// Its middle, over the ground drawn under it: here and there a bank holds it up.
			let floats = 0;
			for (let i = 1; i < position.count; i += 3)
				if (
					position.getY(i) -
						yOf(route, world.heightAt(position.getX(i), position.getZ(i))) >
					0.5
				)
					floats++;
			expect(floats / (position.count / 3)).toBeLessThan(0.15);
			expect(wideAt(w, 0)).toBeLessThan(0.5);
		}
	});

	it('keeps a wide river as wide where the map’s line for it is cut', () => {
		const rivers = own.world.waters.filter(
			(w) => w.run && wideAt(w, w.run.levels.length >> 1) > 30,
		);
		expect(rivers.length).toBeGreaterThan(0);
		for (const w of rivers) {
			expect(wideAt(w, 0)).toBeGreaterThan(30);
			expect(wideAt(w, w.run!.levels.length - 1)).toBeGreaterThan(30);
		}
	});

	it('finds both mouths of a pipe under a high fill', () => {
		// A road along x, 20 m over a level brook along z, its fill falling two in three.
		const rows = Array.from({ length: 51 }, (_, k) => ({
			x: 2 * k - 49,
			z: 3,
			ele: 20,
		}));
		const course = Array.from({ length: 21 }, (_, k) => 10 * k - 100);
		const brook: Water = {
			level: 0,
			outline: [
				...course.map((z): [number, number] => [-1, z]),
				...course.toReversed().map((z): [number, number] => [1, z]),
			],
			run: {
				levels: course.map(() => 0),
				foam: course.map(() => 0),
				roofed: course.map(() => false),
			},
		};
		const fill = (_: number, z: number) =>
			Math.max(-0.5, 20 - Math.max(0, Math.abs(z - 3) - FORMATION) / 1.5);
		const ends = pipesOf(rows, [brook], fill);
		expect(ends.map((p) => Math.sign(p.z)).sort()).toEqual([-1, 1]);
		for (const p of ends)
			expect(Math.abs(p.z - 3)).toBeLessThan(FORMATION + 31);
	});

	it('paints no ground near the road as water that is not drawn', () => {
		const { world } = own;
		// A shore's own corner of the ground, 10 m apart, lies in its lake.
		for (let x = -2500; x <= 2500; x += 20)
			for (let off = -300; off <= 300; off += 20) {
				const [px, pz] = spot(x, roadZ(x) + off);
				if (world.biomeAt(px, pz) === Biome.Water)
					expect(wetWithin(world.waterAt, px, pz, 8)).toBe(true);
			}
	});

	it('parks planes off every street, house and road, and hangs out a windsock', () => {
		const { world } = own;
		const { planes, socks } = airfieldOf(world);
		expect(socks).toHaveLength(1);
		expect(planes.length).toBeGreaterThan(0);
		for (const p of planes)
			expect(world.town!.blocks(p.x, p.z, 5, true)).toBe(false);
		const runway = world.town!.streets.find((s) => s.kind === STREET.runway)!;
		const [[ax, az], [bx, bz]] = [runway.line[0], runway.line.at(-1)!];
		// And no tree where a wing passes.
		expect(world.town!.blocks((ax + bx) / 2, (az + bz) / 2 + 40, 2)).toBe(true);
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
		const { world } = own;
		const town = world.town!;
		const of = (kind: number) =>
			town.mouths.filter((m) => town.streets[m.street].kind === kind).length;
		expect([of(STREET.street), of(STREET.track)]).toEqual([1, 1]);
		const streets = laid(own);
		let corner = 0;
		let onRoad = 0;
		for (const [i, j] of world.tilesWithin(...spot(-700, 0), 1200)) {
			const pos = streets(i, j);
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

	it.each([
		['as it is drawn', () => own],
		[
			'the other way',
			() =>
				built(turnedRound(goldenRoad), { place: goldenPlace, turned: true }),
		],
	])(
		'runs each street right up to the road, ridden %s',
		(_, of) => {
			const ridden = of();
			const { mouths, nearest, streets } = ridden.world.town!;
			const tile = laid(ridden);
			expect(mouths).toHaveLength(2);
			for (const { line, street } of mouths) {
				const pos = ridden.world
					.tilesWithin(...line[0], 250)
					.flatMap(([i, j]) => tile(i, j));
				/** Whether a surface lies at (x, z). */
				const paved = (x: number, z: number) => {
					for (let k = 0; k < pos.length; k += 9) {
						const turn = (a: number, b: number) =>
							(pos[k + b] - pos[k + a]) * (z - pos[k + a + 2]) -
							(pos[k + b + 2] - pos[k + a + 2]) * (x - pos[k + a]);
						const sides = [turn(0, 3), turn(3, 6), turn(6, 0)];
						if (sides.every((v) => v > 0) || sides.every((v) => v < 0))
							return true;
					}
					return false;
				};
				// A farm track ends at the shoulder's edge, a street at the asphalt's.
				const from =
					streets[street].kind === STREET.track ? FORMATION : ROAD_W / 2;
				const out = line.filter(
					([x, z]) => (nearest(x, z)?.d ?? Infinity) > from + 0.3,
				);
				expect(out.length).toBeGreaterThan(4);
				expect(out.filter(([x, z]) => !paved(x + 0.01, z))).toEqual([]);
			}
		},
		BUILD_MS,
	);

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
