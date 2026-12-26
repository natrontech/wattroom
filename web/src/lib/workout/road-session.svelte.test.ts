import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/hud/feed.ts', () => ({ publishHud: () => {} }));

import { SimulatedTrainer } from '#lib/ble/simulated.ts';
import { climbsOf } from '#lib/road/climbs.ts';
import { compileRoad } from '#lib/road/compile.ts';
import { packRoad, type Road } from '#lib/road/road.ts';
import { recordingUpload } from '#lib/ride/save.ts';
import { createRideSession } from './session.svelte';
import { COUNTDOWN_SECONDS } from './ride-state';
import type { Workout } from './types';

// A hand-written road, 2 km climbing a steady 2 % (#3054): nobody's route.
const road: Road = {
	length: 2000,
	heights: Array.from({ length: 101 }, (_, i) => 100 + 0.4 * i),
	turns: Array<number>(100).fill(0),
};
const workout: Workout = {
	name: 'Road · 2.0 km',
	steps: [
		{ type: 'steady', seconds: 150, target: 0.7 },
		{ type: 'steady', seconds: 200, target: 0.8 },
	],
	road: {
		routeId: '00000000-0000-0000-0000-000000000001',
		fromM: 0,
		toM: 2000,
		stepEndM: [800, 2000],
		profile: btoa(String.fromCharCode(...packRoad(road))),
		originM: 0,
	},
};
const FTP = 250;

/**
 * Ride the workout to its end, a sample a second at `watts(target)`; the
 * seconds it took, and where each block ended by the clock.
 */
async function rideIt(bias: number, watts: (target: number) => number) {
	const session = createRideSession({
		trainer: new SimulatedTrainer(),
		workout,
		ftp: FTP,
		kg: () => 75,
	});
	await session.start();
	session.tick(COUNTDOWN_SECONDS);
	session.nudgeBias(bias - 1);
	let s = 0;
	let blockTwoAtM: number | null = null;
	for (; s < 3600 && session.state !== 'done'; s++) {
		session.onSample({
			watts: watts(session.target),
			cadence: 85,
			at: s * 1000,
		});
		if (blockTwoAtM === null && session.info.segmentIndex === 1)
			blockTwoAtM = session.road!.m;
		session.tick();
	}
	return { session, seconds: s, blockTwoAtM };
}

describe('the engine rides a road workout (#3499)', () => {
	it('ends a block when the dot reaches its metre, and the ride at the last', async () => {
		const { session, blockTwoAtM } = await rideIt(1, (t) => t);
		expect(blockTwoAtM).toBeGreaterThanOrEqual(800);
		expect(blockTwoAtM! - 800).toBeLessThan(10); // within a second's travel
		expect(session.state).toBe('done');
		expect(session.road!.m).toBeGreaterThanOrEqual(2000 - 10);
		// Nothing to skip to, or hold longer: the road decides.
		const before = session.info.segmentIndex;
		session.skip();
		expect(session.info.segmentIndex).toBe(before);
	});

	it('takes longer over the same metres at a 0.8 bias', async () => {
		const full = await rideIt(1, (t) => t);
		const eased = await rideIt(0.8, (t) => t);
		expect(eased.seconds).toBeGreaterThan(full.seconds * 1.1);
		expect(eased.session.road!.m).toBeGreaterThanOrEqual(2000 - 10);
	});

	it('weights execution by the seconds actually spent in each block', async () => {
		// On target through the first block, half its watts through the second.
		const { session } = await rideIt(1, (t) =>
			t === Math.round(0.8 * FTP) ? t / 2 : t,
		);
		const splitAt = session.segments[1].startSeconds;
		const inOne = session.recording.filter(
			(r) => !r.released && r.clock < splitAt,
		).length;
		const inTwo = session.recording.filter(
			(r) => !r.released && r.clock >= splitAt,
		).length;
		// The slow block took longer, so it weighs more than its 200 s estimate.
		expect(inTwo).toBeGreaterThan(200);
		const expected = (inOne * 0.7) / (inOne * 0.7 + inTwo * 0.8);
		expect(session.execution).toBeCloseTo(expected, 1);
	});

	it('rides what the compiler makes of a route, to its end', async () => {
		const [leg] = compileRoad(
			{
				id: workout.road!.routeId,
				genName: 'Road · 2.0 km',
				road,
				climbs: climbsOf(road),
			},
			FTP,
			75 + 9,
		);
		const compiled: Workout = {
			...leg,
			road: { ...leg.road!, profile: workout.road!.profile, originM: 0 },
		};
		const session = createRideSession({
			trainer: new SimulatedTrainer(),
			workout: compiled,
			ftp: FTP,
			kg: () => 75,
		});
		await session.start();
		session.tick(COUNTDOWN_SECONDS);
		for (let s = 0; s < 3600 && session.state !== 'done'; s++) {
			session.onSample({ watts: session.target, cadence: 85, at: s * 1000 });
			session.tick();
		}
		expect(session.state).toBe('done');
		expect(session.road!.m).toBeGreaterThanOrEqual(leg.road!.toM - 10);
	});

	it('saves against its route, by reference, with its metres', async () => {
		const { session } = await rideIt(1, (t) => t);
		const upload = recordingUpload(
			workout,
			session.startedAt,
			session.recording,
		);
		expect(upload.routeId).toBe(workout.road!.routeId);
		expect(upload.drive).toBe('ergByRoad');
		expect(JSON.parse(upload.workoutJson).road).not.toHaveProperty('profile');
		const ms = upload.samples.map((s) => s.m!);
		for (let i = 1; i < ms.length; i++)
			expect(ms[i]).toBeGreaterThanOrEqual(ms[i - 1]);
	});
});

// #3594: any workout on a route (#3100) — no pins, so its blocks end by the
// clock exactly as written, while the dot rides the road by the rider's watts.
describe('any workout on a route, alone (#3594)', () => {
	const onRoute: Workout = {
		...workout,
		road: { ...workout.road!, stepEndM: undefined },
	};
	const offRoute: Workout = { name: workout.name, steps: workout.steps };

	async function ride(w: Workout) {
		const session = createRideSession({
			trainer: new SimulatedTrainer(),
			workout: w,
			ftp: FTP,
			kg: () => 75,
		});
		await session.start();
		session.tick(COUNTDOWN_SECONDS);
		let s = 0;
		for (; s < 3600 && session.state !== 'done'; s++) {
			// A little under target in the second block, so the score has work.
			const t = session.target;
			session.onSample({
				watts: session.info.segmentIndex === 1 ? t * 0.9 : t,
				cadence: 85,
				at: s * 1000,
			});
			session.tick();
		}
		return { session, seconds: s };
	}

	it('ends its blocks by the clock, moves the dot, and scores as off a road', async () => {
		const on = await ride(onRoute);
		const off = await ride(offRoute);
		// The workout's own 350 s, not the road's metres.
		expect(on.seconds).toBe(off.seconds);
		expect(on.session.road?.pinned).toBe(false);
		expect(on.session.road!.m).toBeGreaterThan(500);
		expect(on.session.execution).toBeCloseTo(off.session.execution, 9);
		const upload = recordingUpload(
			onRoute,
			on.session.startedAt,
			on.session.recording,
		);
		expect(upload.routeId).toBe(workout.road!.routeId);
		expect(upload.samples.at(-1)!.m).toBeGreaterThan(500);
		expect(
			recordingUpload(offRoute, off.session.startedAt, off.session.recording)
				.routeId,
		).toBeUndefined();
	});

	it('lets Skip block skip', async () => {
		const session = createRideSession({
			trainer: new SimulatedTrainer(),
			workout: onRoute,
			ftp: FTP,
			kg: () => 75,
		});
		await session.start();
		session.tick(COUNTDOWN_SECONDS);
		session.onSample({ watts: 175, cadence: 85, at: 0 });
		session.skip();
		expect(session.info.segmentIndex).toBe(1);
	});

	// Where the road ends a block, its seconds left are an estimate.
	it('counts a harder block in by the clock, and not where the road ends it', async () => {
		const said = async (road: Workout['road']) => {
			const session = createRideSession({
				trainer: new SimulatedTrainer(),
				workout: {
					...workout,
					steps: [
						{ type: 'steady', seconds: 150, target: 0.7 },
						{ type: 'steady', seconds: 200, target: 1 },
					],
					road,
				},
				ftp: FTP,
				kg: () => 75,
			});
			await session.start();
			session.tick(COUNTDOWN_SECONDS);
			const heard = new Set<number | undefined>();
			for (let s = 0; s < 600 && session.info.segmentIndex === 0; s++) {
				session.onSample({ watts: 175, cadence: 85, at: s * 1000 });
				heard.add(session.leadIn);
				session.tick();
			}
			expect(session.info.segmentIndex).toBe(1);
			return [...heard];
		};
		expect(await said(onRoute.road)).toEqual([0, 3, 2, 1]);
		expect(await said(workout.road)).toEqual([0]);
	});
});
