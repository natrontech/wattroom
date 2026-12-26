// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const uploads: { routeId?: string; drive?: string; samples: unknown[] }[] = [];
vi.mock('#lib/ride/save.ts', () => ({
	uploadRide: vi.fn(async (ride: (typeof uploads)[number]) => {
		uploads.push(ride);
		return { saved: { id: 'r1' } };
	}),
}));
vi.mock('#lib/ride/buffer.ts', () => ({
	openRideBuffer: vi.fn(async () => ({
		crashSafe: true,
		append() {},
		end() {},
		release() {},
		since: async () => [],
	})),
}));

import { FakeDevice } from '#lib/ble/fake-gatt.test-helper.ts';
import { FtmsTrainer } from '#lib/ble/ftms.ts';
import { SimulatedTrainer } from '#lib/ble/simulated.ts';
import { createFreeRide } from './free-ride.svelte';
import { ergByRoad } from './ride-grade';
import type { RideableRoute } from './roads';
import { createSoloRoadRide } from './solo-road.svelte';

// A hand-written road, 3 km at a steady 4 % — nobody's route (#3054).
const climb: RideableRoute = {
	id: 'route-1',
	name: 'Test climb',
	road: {
		length: 3000,
		heights: Array.from({ length: 151 }, (_, i) => 100 + 0.8 * i),
		turns: Array<number>(150).fill(0),
	},
};

describe('a free ride on a road, alone at /ride?road= (#3027)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		uploads.length = 0;
	});
	afterEach(() => vi.useRealTimers());

	async function riding(mode: 'grade' | 'watts') {
		const trainer = new SimulatedTrainer({ baseWatts: 200, rng: () => 0.5 });
		await trainer.connect();
		let free!: ReturnType<typeof createFreeRide>;
		let solo!: ReturnType<typeof createSoloRoadRide>;
		const dispose = $effect.root(() => {
			free = createFreeRide({ ftp: () => 250, kg: () => 75 });
			free.setMode(mode);
			solo = createSoloRoadRide({ free, route: climb });
		});
		solo.start(trainer);
		return { trainer, free, solo, dispose };
	}

	it('rides the road’s felt grade, and moves along it', async () => {
		const { trainer, free, solo, dispose } = await riding('grade');
		await vi.advanceTimersByTimeAsync(90_000);
		const sims = trainer.writes.flatMap((w) =>
			w.op === 'sim' ? [w.gradePct] : [],
		);
		// The flat out of ERG first, then 4 % felt at half (docs/SPEC.md).
		expect(sims[0]).toBe(0);
		expect(sims.at(-1)).toBeCloseTo(2, 6);
		expect(free.road!.m).toBeGreaterThan(100);
		expect(free.seconds).toBeGreaterThan(60);
		await solo.end();
		expect(uploads[0].routeId).toBe('route-1');
		expect(trainer.status).toBe('disconnected');
		dispose();
	});

	it('rides on with another trainer, the road carrying on (#1847)', async () => {
		const { free, solo, dispose } = await riding('grade');
		await vi.advanceTimersByTimeAsync(5000);
		const next = new SimulatedTrainer({ baseWatts: 200, rng: () => 0.5 });
		await next.connect();
		solo.repair(next);
		expect(solo.trainer).toBe(next);
		const at = free.road!.m;
		await vi.advanceTimersByTimeAsync(5000);
		expect(free.road!.m).toBeGreaterThan(at);
		await solo.end();
		dispose();
	});

	it('keeps the link when the unit picked is the one it is on', async () => {
		const device = new FakeDevice();
		vi.stubGlobal('navigator', {
			bluetooth: { requestDevice: async () => device },
		});
		const { solo, dispose } = await riding('grade');
		const first = new FtmsTrainer();
		await first.connect();
		solo.repair(first);
		await vi.advanceTimersByTimeAsync(5000);
		const next = new FtmsTrainer();
		await next.connect();
		const hungUp = vi.spyOn(device.gatt, 'disconnect');
		device.control.writes = [];
		solo.repair(next);
		await vi.advanceTimersByTimeAsync(5000);
		expect(hungUp).not.toHaveBeenCalled();
		expect(next.status).toBe('connected');
		// The road (0x11), and no 0 W (0x05) from the one let go.
		const ops = new Set(device.control.writes.map((f) => f[0]));
		expect([...ops]).toEqual([0x11]);
		await solo.end();
		await vi.advanceTimersByTimeAsync(0);
		expect(hungUp).toHaveBeenCalledTimes(1);
		vi.unstubAllGlobals();
		dispose();
	});

	// On a steady grade nothing the ride wants has changed, so nothing else
	// writes the trainer that came back without its road.
	it('says the road again when the link comes back, on a trainer paired mid-ride too', async () => {
		const { trainer, solo, dispose } = await riding('grade');
		const comesBack = async (to: SimulatedTrainer) => {
			await vi.advanceTimersByTimeAsync(90_000);
			const before = to.writes.length;
			to.simulateDropout(2000);
			await vi.advanceTimersByTimeAsync(1900);
			expect(to.writes).toHaveLength(before);
			await vi.advanceTimersByTimeAsync(200);
			return to.writes.slice(before);
		};
		const again = [
			expect.objectContaining({ op: 'sim', gradePct: expect.closeTo(2, 6) }),
		];
		expect(await comesBack(trainer)).toEqual(again);

		const next = new SimulatedTrainer({ baseWatts: 200, rng: () => 0.5 });
		await next.connect();
		solo.repair(next);
		expect(await comesBack(next)).toEqual(again);
		await solo.end();
		dispose();
	});

	it('holds ERG by the road in watts mode', async () => {
		const { trainer, solo, dispose } = await riding('watts');
		await vi.advanceTimersByTimeAsync(10_000);
		const ergs = trainer.writes.flatMap((w) =>
			w.op === 'erg' ? [w.watts] : [],
		);
		expect(ergs.at(-1)).toBe(ergByRoad(250, 4));
		await solo.end();
		expect(uploads).toHaveLength(0); // under the minute: nothing to save
		dispose();
	});
});
