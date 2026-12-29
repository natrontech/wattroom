import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/hud/feed.ts', () => ({ publishHud: () => {} }));
import { SimulatedTrainer } from '#lib/ble/simulated.ts';
import { packRoad, type Road } from '#lib/road/road.ts';
import { followMetre } from '#lib/world/sim.ts';
import { createRideSession } from './session.svelte';
import { COUNTDOWN_SECONDS } from './ride-state';
import type { Workout } from './types';

// A hand-written flat road, 20 km: nobody's route.
const road: Road = {
	length: 20_000,
	heights: Array<number>(1001).fill(100),
	turns: Array<number>(1000).fill(0),
};
const SECONDS = 1200;
const workout = (stepEndM?: number[]): Workout => ({
	name: 'on a road',
	steps: [{ type: 'steady', seconds: SECONDS, target: 0.7 }],
	road: {
		routeId: '00000000-0000-0000-0000-000000000001',
		fromM: 0,
		toM: 20_000,
		...(stepEndM && { stepEndM }),
		profile: btoa(String.fromCharCode(...packRoad(road))),
		originM: 0,
	},
});

const FRAME_MS = 20;

/**
 * Ride `seconds` on a trainer whose readings land `period` ms apart, each up
 * to `late` ms late, with the figure drawn at 50 fps beside it.
 */
async function ride(
	period: number,
	late: number,
	{
		stepEndM,
		seconds = SECONDS,
	}: { stepEndM?: number[]; seconds?: number } = {},
) {
	const session = createRideSession({
		trainer: new SimulatedTrainer(),
		workout: workout(stepEndM),
		ftp: 200,
		kg: () => 70,
		readings: () => ({}),
	});
	await session.start();
	session.tick(COUNTDOWN_SECONDS);
	const base = 1_000_000_000;
	const follow = followMetre();
	const figure = { d: 0, at: 0, v: 0 };
	// Speed over the dot's, once the rider is up to speed.
	let slowest = Infinity;
	let fastest = 0;
	let seed = 7;
	const lateness = () =>
		((seed = (seed * 16807) % 2147483647) / 2147483647) * late;
	let n = 1;
	let next = period + lateness();
	for (let ms = FRAME_MS; ms <= seconds * 1000; ms += FRAME_MS) {
		vi.setSystemTime(base + ms);
		while (next <= ms) {
			session.onSample({ watts: 140, cadence: 85, at: base + ms });
			next = ++n * period + lateness();
		}
		if (ms % 1000 === 0) session.tick();
		const on = session.road!;
		const was = figure.d;
		follow(figure, { m: on.along, mps: on.mps, at: on.at }, FRAME_MS / 1000);
		if (ms > 300_000) {
			const pace = (figure.d - was) / (FRAME_MS / 1000) / on.mps;
			slowest = Math.min(slowest, pace);
			fastest = Math.max(fastest, pace);
		}
	}
	return { session, slowest, fastest };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('a ride on a road, whenever its readings land (#4831)', () => {
	const even = () => ride(1000, 0);

	it.each([
		[500, 0],
		[980, 0],
		[1000, 300],
		[1130, 0],
		[1130, 400],
		[2400, 900],
	])('every %d ms, up to %d ms late', async (period, late) => {
		const steady = await even();
		const { session, slowest, fastest } = await ride(period, late);
		// Its length and its distance are the time ridden.
		expect(Math.abs(SECONDS - session.live.seconds)).toBeLessThanOrEqual(4);
		const metres = steady.session.road!.m;
		expect(Math.abs(session.road!.m - metres)).toBeLessThan(metres * 0.005);
		// The rider on the road neither stops nor leaps.
		expect(slowest).toBeGreaterThan(0.9);
		expect(fastest).toBeLessThan(1.1);
	});

	it('keeps a second for every metre the server steps again', async () => {
		const { session } = await ride(1130, 400);
		const kept = session.recording;
		expect(kept.every((s) => s.m !== undefined)).toBe(true);
		// Up to speed, no second moves more than one second does.
		const steps = kept.slice(300).map((s, i) => s.m! - kept[299 + i].m!);
		expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.01);
	});

	it('where the road ends the blocks, the bridged seconds read its clock', async () => {
		const { session } = await ride(1130, 0, {
			stepEndM: [20_000],
			seconds: 600,
		});
		expect(Math.abs(600 - session.recording.length)).toBeLessThanOrEqual(3);
		const clocks = session.recording.map((s) => s.clock);
		expect(clocks).toEqual([...clocks].sort((a, b) => a - b));
		expect(new Set(clocks).size).toBe(clocks.length);
	});

	it('leaves a dropout a gap', async () => {
		const { session } = await ride(8000, 0, { seconds: 400 });
		expect(session.recording.length).toBeLessThanOrEqual(50);
	});
});
