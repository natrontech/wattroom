import { afterEach, expect, it, vi } from 'vitest';
vi.mock('#lib/hud/feed.ts', () => ({ publishHud: () => {} }));
import { SimulatedTrainer } from '#lib/ble/simulated.ts';
import { packRoad } from '#lib/road/road.ts';
import { ROAD } from '#lib/ride/ride-grade.ts';
import { createRideSession } from './session.svelte';
import { COUNTDOWN_SECONDS } from './ride-state';
import type { Workout } from './types';

const workout: Workout = {
	name: 'Road steps',
	steps: [
		{ type: 'steady', seconds: 5, target: 0.8 },
		{ type: 'road', seconds: 10, fromM: 500 },
		{ type: 'road', seconds: 10 },
		{ type: 'steady', seconds: 5, target: 0.6 },
	],
	road: {
		routeId: '00000000-0000-0000-0000-000000000001',
		fromM: 100,
		toM: 2100,
		originM: 100,
		profile: btoa(
			String.fromCharCode(
				...packRoad({
					length: 2000,
					heights: Array.from({ length: 101 }, (_, i) => 100 + 0.8 * i),
					turns: Array<number>(100).fill(0),
				}),
			),
		),
	},
};
afterEach(() => vi.useRealTimers());

it('rides road steps at the felt grade, carries the dot and returns to ERG', async () => {
	vi.useFakeTimers();
	const trainer = new SimulatedTrainer({ replay: [] });
	const ride = createRideSession({ trainer, workout, ftp: 250, kg: () => 75 });
	try {
		await ride.start();
		expect(trainer.writes).toEqual([]);
		ride.tick(COUNTDOWN_SECONDS);
		expect(trainer.writes.at(-1)).toMatchObject({ op: 'erg', watts: 200 });
		ride.skip();
		expect(ride.road!.m).toBe(500);
		expect(ride.info.targetWatts).toBeNull();
		expect(trainer.writes.at(-1)).toMatchObject({ op: 'sim', gradePct: 0 });
		ride.onSample({ watts: 300, cadence: 90, at: 1000 });
		ride.tick();
		await vi.advanceTimersByTimeAsync(ROAD.entryFlatMs);
		expect(trainer.mode).toBe('sim');
		expect(trainer.road.gradePct).toBeGreaterThan(0);
		expect(trainer.road.gradePct).toBeLessThanOrEqual(2);
		expect(ride.scored).toBe(false);
		const before = ride.road!.m;
		ride.skip();
		expect(ride.road!.m).toBe(before);
		ride.onSample({ watts: 300, cadence: 90, at: 2000 });
		ride.tick();
		expect(ride.road!.m).toBeGreaterThan(before);
		expect(trainer.road.gradePct).toBeCloseTo(2);
		expect(ride.scored).toBe(false);
		ride.pause();
		expect(trainer.road.gradePct).toBe(0);
	} finally {
		ride.stop();
	}
});

it('returns to ERG at the following targeted block', async () => {
	vi.useFakeTimers();
	const trainer = new SimulatedTrainer({ replay: [] });
	const ride = createRideSession({ trainer, workout, ftp: 250, kg: () => 75 });
	try {
		await ride.start();
		ride.tick(COUNTDOWN_SECONDS);
		ride.skip();
		ride.skip();
		ride.skip();
		expect(trainer.writes.at(-1)).toMatchObject({ op: 'erg', watts: 150 });
		await vi.advanceTimersByTimeAsync(ROAD.entryFlatMs);
		expect(trainer.mode).toBe('erg');
	} finally {
		ride.stop();
	}
});

it('runs an all-road workout for its written seconds without scoring it', async () => {
	vi.useFakeTimers();
	const trainer = new SimulatedTrainer({ replay: [] });
	const ride = createRideSession({
		trainer,
		workout: { ...workout, steps: [{ type: 'road', seconds: 10 }] },
		ftp: 250,
		kg: () => 75,
	});
	try {
		await ride.start();
		ride.tick(COUNTDOWN_SECONDS);
		for (let s = 0; s < 10; s++) {
			expect(ride.state).toBe('running');
			expect(ride.info.targetWatts).toBeNull();
			ride.onSample({ watts: 300, cadence: 90, at: s * 1000 });
			ride.tick();
		}
		expect(ride.state).toBe('done');
		expect(ride.elapsed).toBe(10);
		expect(ride.scored).toBe(false);
		expect(ride.road!.m).toBeGreaterThan(workout.road!.fromM);
	} finally {
		ride.stop();
	}
});

it('puts the dot back where it stood when a Skip that moved it is taken back', async () => {
	vi.useFakeTimers();
	const trainer = new SimulatedTrainer({ replay: [] });
	const ride = createRideSession({
		trainer,
		workout: {
			...workout,
			steps: [
				{ type: 'road', seconds: 60, fromM: 300 },
				{ type: 'road', seconds: 60, fromM: 1200 },
				{ type: 'steady', seconds: 60, target: 0.6 },
			],
		},
		ftp: 250,
		kg: () => 75,
	});
	let at = 0;
	const seconds = (n: number) => {
		for (let i = 0; i < n; i++) {
			ride.onSample({ watts: 300, cadence: 90, at: ++at * 1000 });
			ride.tick();
		}
	};
	try {
		await ride.start();
		ride.tick(COUNTDOWN_SECONDS);
		seconds(20);
		const left = ride.road!.m;
		expect(left).toBeGreaterThan(300);
		ride.skip();
		expect(ride.road!.m).toBe(1200);
		seconds(3);
		ride.undoSkip();
		// Back on its metre, not at the block's own start again.
		expect(ride.road!.m).toBeCloseTo(left);
		seconds(1);
		expect(ride.road!.m).toBeGreaterThan(left);
		expect(ride.road!.m).toBeLessThan(left + 20);
	} finally {
		ride.stop();
	}
});

it('keeps the dot rolling through a Skip into a block with no metre, and its Undo', async () => {
	vi.useFakeTimers();
	const trainer = new SimulatedTrainer({ replay: [] });
	const ride = createRideSession({ trainer, workout, ftp: 250, kg: () => 75 });
	let at = 0;
	const seconds = (n: number) => {
		for (let i = 0; i < n; i++) {
			ride.onSample({ watts: 300, cadence: 90, at: ++at * 1000 });
			ride.tick();
		}
	};
	try {
		await ride.start();
		ride.tick(COUNTDOWN_SECONDS);
		ride.skip(); // the road block at 500 m
		seconds(3);
		ride.skip();
		seconds(3);
		const rolled = ride.road!.m;
		expect(rolled).toBeGreaterThan(500);
		ride.undoSkip();
		expect(ride.info.segmentIndex).toBe(1);
		seconds(1);
		expect(ride.road!.m).toBeGreaterThan(rolled);
	} finally {
		ride.stop();
	}
});
