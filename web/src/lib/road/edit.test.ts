import { describe, expect, it } from 'vitest';
import { heightAt } from './at-metre';
import {
	checksOf,
	cutAt,
	editedPoints,
	evenedRoad,
	kept,
	JOIN_M,
	keptM,
	left,
	trackOf,
	unedited,
	widestGap,
	type Edits,
} from './edit';
import { decodePolyline6 } from './road';
import { toRoute } from './route';

/**
 * East for 3 km at 2 %, with a wrong turn at 1.5 km: 200 m up a side street
 * and back, which the recording climbed 4 m less of on the way home.
 */
function wrongTurn(at = 1500) {
	const points: { lat: number; lon: number; ele: number }[] = [];
	const put = (x: number, z: number, ele: number) =>
		points.push({ lat: z / 111195, lon: x / 111195, ele });
	for (let x = 0; x <= at; x += 5) put(x, 0, 500 + 0.02 * x);
	for (let z = 5; z <= 200; z += 5) put(at, z, 500 + 0.02 * at);
	for (let z = 195; z >= 5; z -= 5) put(at + 2, z, 500 + 0.02 * at);
	for (let x = at + 5; x <= 3000; x += 5) put(x, 0, 500 + 0.02 * x);
	return toRoute(points);
}
const route = wrongTurn();
const { road } = route;
const track = trackOf(decodePolyline6(route.shape), road);
const edit = (change: Partial<Edits>) => ({ ...unedited(road), ...change });
const saved = (e: Edits) => toRoute(editedPoints(track, road, e), false);
/** Metres a resampled line may lose at this track's three square corners. */
const CORNERS_M = 8;

describe("a route's edits", () => {
	it('saves an unedited route as it was', () => {
		const same = saved(unedited(road));
		expect(Math.abs(same.length - route.length)).toBeLessThan(CORNERS_M);
		for (let m = 0; m < road.length; m += 50)
			expect(heightAt(same.road, m)).toBeCloseTo(heightAt(road, m), 0);
	});

	it('starts and finishes where it is told', () => {
		const e = edit({ start: 200, finish: 2800 });
		expect(left(e, road.length)).toEqual([
			[0, 200],
			[2800, road.length],
		]);
		const short = saved(e);
		expect(Math.abs(short.length - 2600)).toBeLessThan(CORNERS_M);
		expect(short.road.heights[0]).toBeCloseTo(heightAt(road, 200), 1);
	});

	it('finds the wrong turn, and closes the road over it', () => {
		const back = checksOf(track, road).find((c) => c.kind === 'back')!;
		expect(Math.abs(back.at - 1700)).toBeLessThan(25);
		const cut = cutAt(track, back.span);
		if (!Array.isArray(cut)) throw new Error('no cut');
		const e = edit({ cuts: [cut] });
		expect(keptM(e)).toBeCloseTo(road.length - (cut[1] - cut[0]), 3);
		const mended = saved(e);
		expect(Math.abs(mended.length - 3000)).toBeLessThan(40);
		expect(Math.max(...mended.z) - Math.min(...mended.z)).toBeLessThan(40);
		expect(
			checksOf(
				trackOf(decodePolyline6(mended.shape), mended.road),
				mended.road,
			),
		).toEqual([]);
	});

	it('closes the road over a cut wherever it lies', () => {
		for (let at = 900; at <= 2100; at += 47) {
			const made = wrongTurn(at);
			const on = trackOf(decodePolyline6(made.shape), made.road);
			const back = checksOf(on, made.road).find((c) => c.kind === 'back')!;
			const cut = cutAt(on, back.span);
			if (!Array.isArray(cut)) throw new Error('no cut');
			// Off the track's own points, as a mark set by hand is.
			const e = { ...unedited(made.road), cuts: [cut], start: at / 7 };
			const mended = toRoute(editedPoints(on, made.road, e), false);
			expect(Math.abs(mended.length - (3000 - at / 7))).toBeLessThan(40);
			expect(widestGap(on, e)).toBeLessThan(JOIN_M);
		}
	});

	it('sees the hole two cuts leave that each alone does not', () => {
		const e = edit({
			cuts: [
				[300, 500],
				[450, 900],
			],
		});
		expect(Math.abs(widestGap(track, e) - 600)).toBeLessThan(20);
	});

	it('evens heights over a cut without a ramp at it', () => {
		const back = checksOf(track, road).find((c) => c.kind === 'back')!;
		const cut = cutAt(track, back.span) as [number, number];
		const even = saved(edit({ cuts: [cut], evened: [[1300, 2200]] }));
		const { heights } = even.road;
		const step = even.road.length / (heights.length - 1);
		heights.slice(1).forEach((h, i) => {
			expect(Math.abs((h - heights[i]) / step)).toBeLessThan(0.035);
		});
	});

	it('leaves a stretch whose ends lie apart', () => {
		expect(cutAt(track, [300, 1000])).toEqual({
			gapM: expect.closeTo(400, -2),
		});
	});

	it('evens a height that jumped, and nothing beside it', () => {
		const jumped = {
			...road,
			heights: road.heights.map((h, i) => (i === 40 ? h + 5 : h)),
		};
		const [steep] = checksOf(track, jumped).filter((c) => c.kind === 'steep');
		expect(steep.span[0]).toBeLessThan(800);
		expect(steep.span[1]).toBeGreaterThan(800);
		const even = evenedRoad(jumped, { cuts: [], evened: [steep.span] });
		expect(checksOf(track, even).filter((c) => c.kind === 'steep')).toEqual([]);
		expect(heightAt(even, 800)).toBeCloseTo(heightAt(road, 800), 0);
		expect(even.heights[20]).toBe(jumped.heights[20]);
	});

	it('takes the gentler flank of a jump along with the steep one', () => {
		const bump = [2.5, 5, 7.5, 10, 6.7, 3.3];
		const jumped = {
			...road,
			heights: road.heights.map((h, i) => h + (bump[i - 40] ?? 0)),
		};
		const [steep] = checksOf(track, jumped).filter((c) => c.kind === 'steep');
		const even = evenedRoad(jumped, { cuts: [], evened: [steep.span] });
		for (let m = 780; m <= 940; m += 20)
			expect(Math.abs(heightAt(even, m) - heightAt(road, m))).toBeLessThan(1);
	});

	it('keeps what two cuts that meet, or run past the finish, leave', () => {
		const e = edit({
			finish: 2000,
			cuts: [
				[900, 1200],
				[500, 1000],
				[1900, 2400],
			],
		});
		expect(kept(e)).toEqual([
			[0, 500],
			[1200, 1900],
		]);
	});
});
