import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/hud/feed.ts', () => ({ publishHud: () => {} }));
import { SimulatedTrainer } from '#lib/ble/simulated.ts';
import { packRoad } from '#lib/road/road.ts';
import { DEFAULTS } from './guards';
import { COUNTDOWN_SECONDS } from './ride-state';
import { createRideSession } from './session.svelte';
import type { Workout } from './types';

const twoBlocks: Workout = {
	name: 'two blocks',
	steps: [
		{ type: 'steady', seconds: 60, target: 0.5 },
		{ type: 'steady', seconds: 3000, target: 1 },
	],
};

describe('a workout alone whose trainer is gone', () => {
	let at: number;
	let trainer: SimulatedTrainer;
	let session: ReturnType<typeof createRideSession>;

	/** One second of the ride; `watts` undefined is a trainer not heard. */
	function second(watts?: number, cadence = 90) {
		at += 1000;
		if (watts !== undefined) session.onSample({ watts, cadence, at });
		session.tick();
	}
	const seconds = (n: number, watts?: number, cadence?: number) => {
		for (let i = 0; i < n; i++) second(watts, cadence);
	};

	async function start(workout = twoBlocks) {
		at = 1_800_000_000_000;
		trainer = new SimulatedTrainer();
		session = createRideSession({ trainer, workout, ftp: 200, now: () => at });
		await session.start();
		session.tick(COUNTDOWN_SECONDS);
	}
	beforeEach(() => start());

	it('waits, and goes on where it stopped', () => {
		seconds(30, 100);
		seconds(120);
		expect(session.trainerGone).toBe(true);
		expect(session.elapsed).toBeLessThanOrEqual(34);
		expect(session.info.segmentIndex).toBe(0);
		expect(session.target).toBe(0);
		const stood = session.elapsed;

		second(100);
		expect(session.trainerGone).toBe(false);
		expect(session.state).toBe('resuming');
		seconds(DEFAULTS.resumeCountdown, 100);
		expect(session.state).toBe('running');
		expect(session.target).toBe(100);
		expect(session.elapsed - stood).toBeLessThanOrEqual(1);
		// The clock and the record agree on the ride's length, the pause's
		// first seconds and the count back in aside.
		expect(session.recording.length).toBe(30 + 1 + DEFAULTS.resumeCountdown);
	});

	it('rides through a silence the record bridges', () => {
		seconds(30, 100);
		seconds(3);
		second(100);
		expect(session.state).toBe('running');
		expect(session.elapsed).toBe(34);
		expect(session.recording.length).toBe(34);
	});

	it('waits for the pedals once the trainer is back', () => {
		seconds(30, 100);
		seconds(10);
		seconds(5, 0, 0);
		expect(session.state).toBe('autopaused');
		expect(session.trainerGone).toBe(false);
		second(100);
		expect(session.state).toBe('resuming');
	});

	it('pauses again when the trainer goes while it counts back in', () => {
		seconds(30, 100);
		seconds(10);
		second(100);
		seconds(6);
		expect(session.trainerGone).toBe(true);
	});

	it('waits for a trainer that never sends a sample', () => {
		seconds(20);
		expect(session.trainerGone).toBe(true);
		expect(session.elapsed).toBeLessThanOrEqual(4);
	});

	it("keeps the rider's own pause until Resume", () => {
		seconds(30, 100);
		session.pause();
		seconds(20);
		seconds(5, 100);
		expect(session.held).toBe(true);
		expect(session.state).toBe('autopaused');
		session.resume();
		seconds(3, 100);
		expect(session.state).toBe('running');
	});

	it('ends itself after ten minutes, with every second ridden', () => {
		seconds(30, 100);
		seconds(DEFAULTS.stoppedEndsAfterSeconds + 10);
		expect(session.state).toBe('done');
		expect(session.recording.length).toBe(30);
	});

	it('takes a page that slept for asleep, not for a trainer gone', () => {
		seconds(30, 100);
		at += 20_000;
		session.tick(20);
		expect(session.state).toBe('running');
		expect(session.elapsed).toBe(30);
		second(100);
		expect(session.state).toBe('running');
		expect(session.elapsed).toBe(31);

		// The sample that waited comes before the late tick.
		at += 300_000;
		session.onSample({ watts: 100, cadence: 90, at });
		session.onSample({ watts: 100, cadence: 90, at: at + 250 });
		session.tick(300);
		seconds(1, 100);
		expect(session.state).toBe('running');
		expect(session.elapsed).toBe(32);

		at += 1_800_000;
		session.tick(1_800);
		seconds(6);
		expect(session.trainerGone).toBe(true);
		expect(session.elapsed).toBeLessThanOrEqual(37);
	});

	it('pauses on a page whose every tick is late', () => {
		seconds(30, 100);
		for (let i = 0; i < 3; i++) {
			at += 60_000;
			session.tick(60);
		}
		expect(session.trainerGone).toBe(true);
		expect(session.elapsed).toBe(30);
	});

	it('keeps the sprint on screen with the trainer across a page asleep', async () => {
		vi.useFakeTimers({ now: 1_800_000_000_000 });
		await start({
			name: 'sprint',
			steps: [{ type: 'sprint', seconds: 60 }],
		} as Workout);
		seconds(5, 300);
		at += 20_000;
		vi.setSystemTime(Date.now() + 20_000);
		session.tick(20);
		second(300);
		const left = (session.sprint!.endsAtMs - Date.now()) / 1000;
		vi.useRealTimers();
		expect(Math.abs(left - 55)).toBeLessThanOrEqual(1);
	});

	it('is off the target in a sprint too, for a trainer paired meanwhile', async () => {
		await start({
			name: 'sprint',
			steps: [
				{ type: 'sprint', seconds: 60 },
				{ type: 'steady', seconds: 60, target: 0.5 },
			],
		} as Workout);
		seconds(5, 300);
		seconds(30);
		const next = new SimulatedTrainer();
		await next.connect();
		const road = vi.spyOn(next, 'setSimulation');
		const watts = vi.spyOn(next, 'setTargetPower');
		session.repair(next);
		seconds(5, 0, 0);
		expect(road.mock.calls.every(([sim]) => sim.gradePct === 0)).toBe(true);
		expect(watts.mock.calls.every(([w]) => w === 0)).toBe(true);
	});

	it('counts what is left of a sprint once it goes on', async () => {
		await start({
			name: 'sprint',
			steps: [
				{ type: 'steady', seconds: 10, target: 0.5 },
				{ type: 'sprint', seconds: 20 },
				{ type: 'steady', seconds: 60, target: 0.5 },
			],
		} as Workout);
		seconds(15, 300);
		expect(session.sprint).not.toBeNull();
		seconds(30);
		expect(session.sprint).toBeNull();
		seconds(6, 300);
		const window = session.sprint!;
		const left = 30 - session.elapsed;
		expect(left).toBeGreaterThan(5);
		expect(Math.abs(window.endsAtMs - Date.now() - left * 1000)).toBeLessThan(
			2_500,
		);
	});

	it('waits for the pedals on a descent the dot was rolling down', async () => {
		// 4 km down a steady 3 %: nobody's route.
		const heights = Array.from({ length: 201 }, (_, i) => 300 - 0.6 * i);
		const road = { length: 4000, heights, turns: Array<number>(200).fill(0) };
		await start({
			name: 'down',
			steps: [{ type: 'steady', seconds: 900, target: 0.7 }],
			road: {
				routeId: '00000000-0000-0000-0000-000000000001',
				fromM: 0,
				toM: 4000,
				stepEndM: [4000],
				profile: btoa(String.fromCharCode(...packRoad(road))),
				originM: 0,
			},
		});
		seconds(30, 140);
		seconds(20);
		const stood = session.road!.m;
		expect(session.road!.mps).toBeGreaterThan(DEFAULTS.ridingMps);
		seconds(30, 0, 0);
		expect(session.state).toBe('autopaused');
		expect(session.road!.m).toBe(stood);
		seconds(6, 140);
		expect(session.state).toBe('running');
		expect(session.road!.m).toBeGreaterThan(stood);
		// Not by the minute away: a few seconds' ride at most.
		expect(session.road!.m - stood).toBeLessThan(120);
	});
});
