import { describe, expect, it } from 'vitest';
import { packRoad, type Road } from '#lib/road/road.ts';
import { createRoadDot } from './road-dot.svelte';
import type { Workout } from './types';

// A hand-written road, 2 km climbing a steady 2 %: nobody's route.
const road: Road = {
	length: 2000,
	heights: Array.from({ length: 101 }, (_, i) => 100 + 0.4 * i),
	turns: Array<number>(100).fill(0),
};
/** A workout on it, the road cut from the owner's metre 500 on. */
const on = (over: Partial<NonNullable<Workout['road']>> = {}): Workout => ({
	name: 'On a road',
	steps: [{ type: 'steady', seconds: 3600, target: 0.8 }],
	road: {
		routeId: 'one',
		fromM: 500,
		toM: 2500,
		profile: btoa(String.fromCharCode(...packRoad(road))),
		originM: 500,
		...over,
	},
});
const dotOn = (workout: Workout) => {
	const dot = createRoadDot(workout, () => 75);
	let at = 0;
	return {
		dot,
		/** Seconds at 250 W; what the record keeps of each. */
		ride: (seconds: number) =>
			Array.from({ length: seconds }, () => {
				dot.second(250, (at += 1000));
				return dot.fields()!;
			}),
	};
};
/** Rides until the lap changes; the last of the old lap and the first of the new. */
function toNextLap(ride: ReturnType<typeof dotOn>['ride']) {
	let [was] = ride(1);
	for (let i = 0; i < 1000; i++) {
		const [now] = ride(1);
		if (now.lap !== was.lap) return { was, now };
		was = now;
	}
	throw new Error('the lap never ended');
}

describe('the dot of a workout on a road', () => {
	it('keeps every metre on the owner’s road, not on the cut', () => {
		const { dot, ride } = dotOn(on());
		expect(dot.m).toBe(500);
		const kept = ride(60).at(-1)!;
		expect(kept.m).toBeGreaterThan(600);
		expect(kept.m).toBeCloseTo(dot.m);
		expect(dot.summary!.along).toBeCloseTo(dot.m - 500);
	});

	it('counts the metres climbed, and none for a turn at the end', () => {
		const { dot, ride } = dotOn(on());
		ride(60);
		expect(dot.summary!.climbed).toBeCloseTo((dot.m - 500) * 0.02, 0);
		toNextLap(ride);
		ride(30);
		// Up once, and downhill since.
		expect(dot.summary!.climbed).toBeLessThanOrEqual(40.01);
		expect(dot.summary!.climbed).toBeGreaterThan(39);
	});

	it('turns back at the end of an open road, and says so once', () => {
		const { dot, ride } = dotOn(on());
		const { now } = toNextLap(ride);
		expect(now).toMatchObject({ lap: 1, m: 2500, reverse: true });
		expect(dot.summary!.reverse).toBe(true);
		const [next] = ride(1);
		expect(next.m).toBeLessThan(2500);
		expect(next).not.toHaveProperty('reverse');
	});

	it('rolls over the line of a loop, and rides on forwards', () => {
		const { dot, ride } = dotOn(on({ loop: true }));
		const { now } = toNextLap(ride);
		expect(now).toMatchObject({ lap: 1, m: 500 });
		expect(now).not.toHaveProperty('reverse');
		expect(dot.summary!.reverse).toBe(false);
	});

	it('stands at the last pin of a road that ends its blocks, loop or not', () => {
		for (const loop of [false, true]) {
			const { dot, ride } = dotOn(on({ loop, stepEndM: [2500] }));
			const kept = ride(900);
			expect(dot.m).toBe(2500);
			expect(kept.some((s) => s.lap)).toBe(false);
			expect(dot.summary!.reverse).toBe(false);
		}
	});
});

describe('a workout changed mid-ride (#4257)', () => {
	it('rides the same road on from where the dot stands, and laps it', () => {
		const { dot, ride } = dotOn(on({ loop: true, stepEndM: [2500] }));
		ride(60);
		const stood = dot.m;
		dot.follow(on({ fromM: 700 }));
		expect(dot.m).toBe(stood);
		expect(dot.summary!.pinned).toBe(false);
		expect(dot.position).toBeUndefined();
		expect(toNextLap(ride).now).toMatchObject({ lap: 1, m: 500 });
	});

	it('leaves the dot on its road for a workout on another', () => {
		const { dot, ride } = dotOn(on({ stepEndM: [2500] }));
		ride(10);
		dot.follow(on({ routeId: 'two' }));
		expect(dot.summary).toMatchObject({ routeId: 'one', pinned: true });
	});
});
