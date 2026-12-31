import { describe, expect, it } from 'vitest';
import type { Route } from '#lib/road/route.ts';
import { linesOf, watchLines } from './lines';
import { lonelyTops } from './world';

/** A straight road of `ele`, a sample every 10 m along x. */
const road = (ele: number[], loop = false) =>
	({
		x: Float64Array.from(ele, (_, i) => i * 10),
		z: new Float64Array(ele.length),
		ele: Float64Array.from(ele),
		grade: new Float64Array(ele.length),
		step: 10,
		length: (ele.length - 1) * 10,
		loop,
	}) as unknown as Route;

/** Up 200 m to its middle and down again. */
const pass = Array.from({ length: 401 }, (_, i) => 200 - Math.abs(200 - i));

/** Rides from `from` at `v` m/s, 20 frames a second, and says where each line went off. */
function ride(
	r: Route,
	step: ReturnType<typeof watchLines>,
	from: number,
	v: number,
	to: number,
) {
	const out: { m: number; at: number }[] = [];
	for (let d = from; d <= to; d += v / 20) {
		const line = step(Math.min(d, r.length), v);
		if (line) out.push({ m: line.m, at: d });
	}
	return out;
}

describe('the lines a ride crosses', () => {
	it('puts one under each arch, and a finish at the end of a road that has one', () => {
		const lines = linesOf(road(pass), [{ x: 2000, z: 1 }], true);
		expect(lines.map((l) => [l.m, l.kind, l.won])).toEqual([
			[0, 'start', false],
			[2000, 'kom', true],
			[4000, 'finish', true],
		]);
		expect(linesOf(road(pass), [], false).map((l) => l.kind)).toEqual([
			'start',
		]);
	});

	it('finds the metre of an arch that stands between two samples', () => {
		const kom = linesOf(road(pass), [{ x: 1994.4, z: 0.5 }], false)[1];
		expect(kom.m).toBeCloseTo(1994.4, 0);
	});

	it('wins a climb ridden up to, not one come back down through', () => {
		const lines = linesOf(
			road(pass),
			[
				{ x: 1000, z: 0 },
				{ x: 3000, z: 0 },
			],
			false,
		);
		expect(lines.map((l) => l.won)).toEqual([false, true, false]);
		// A second pass lower than the one before it is a top of its own.
		const two = [...pass.slice(0, 301), ...pass.slice(101, 161)];
		expect(
			linesOf(road(two), [{ x: 3590, z: 0 }], false).map((l) => l.won),
		).toEqual([false, true]);
	});

	it('gives an out and back a line each way under one arch', () => {
		const back = road(pass);
		for (let i = 200; i <= 400; i++) back.x[i] = 4000 - i * 10;
		expect(
			linesOf(back, [{ x: 1500, z: 0 }], false).map((l) => [l.m, l.won]),
		).toEqual([
			[0, false],
			[1500, true],
			[2500, false],
		]);
		// Down and up it again: topped again.
		const twice = road([...pass, ...pass.slice(1)]);
		twice.x.forEach((_, i) => (twice.x[i] = (i % 400) * 10));
		expect(
			linesOf(twice, [{ x: 2000, z: 0 }], false).map((l) => [l.m, l.won]),
		).toEqual([
			[0, false],
			[2000, true],
			[6000, true],
		]);
	});

	it('goes off once, a moment before you reach it at any speed', () => {
		const r = road(pass);
		for (const v of [2.5, 8, 20]) {
			const off = ride(
				r,
				watchLines(r, linesOf(r, [{ x: 2000, z: 0 }], true)),
				0,
				v,
				4000,
			);
			expect(off.map((o) => o.m)).toEqual([2000, 4000]);
			for (const o of off) {
				expect(o.m - o.at).toBeGreaterThan(3);
				expect((o.m - o.at) / v).toBeLessThan(1.7);
			}
		}
	});

	it('stays quiet at the start, and where you are set down on a line', () => {
		const r = road(pass, true);
		const step = watchLines(r, linesOf(r, [{ x: 2000, z: 0 }], false));
		expect(ride(r, step, 0, 8, 500)).toEqual([]);
		expect(ride(r, step, 1995, 8, 2100)).toEqual([]);
	});

	it('goes off each lap of a long loop, and never round a track', () => {
		const long = road(pass, true);
		const laps = watchLines(long, linesOf(long, [], false));
		let n = 0;
		for (let d = 0; d < 12100; d += 0.4) if (laps(d, 8)) n++;
		expect(n).toBe(3);
		expect(linesOf(road(pass.slice(0, 40), true), [], false)[0].won).toBe(
			false,
		);
	});
});

describe('a climb that is no pass', () => {
	const hill = {
		...road(pass),
		climbs: [{ startM: 0, topM: 2000, gainM: 200, cls: 'III' }],
	} as unknown as Route;
	const free = () => true;

	it('gets an arch of its own over its top, won as it is climbed', () => {
		const arches = lonelyTops(hill, [], free);
		expect(arches.map((a) => a.label)).toEqual(['KOM · 2.0 KM']);
		expect(linesOf(hill, arches, false).slice(1)).toEqual([
			{ m: 2000, kind: 'kom', won: true },
		]);
	});

	it('gets none by a pass, off the ranks, or where another road runs at its posts', () => {
		expect(lonelyTops(hill, [{ x: 2100, z: 0 }], free)).toEqual([]);
		expect(lonelyTops(hill, [], () => false)).toEqual([]);
		const small = { ...hill, climbs: [{ ...hill.climbs[0], cls: null }] };
		expect(lonelyTops(small, [], free)).toEqual([]);
	});
});
