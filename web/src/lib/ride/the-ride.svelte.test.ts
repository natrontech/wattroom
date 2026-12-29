// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Trainer } from '#lib/ble/trainer.ts';
import type { Workout } from '#lib/workout/types.ts';

const fake = vi.hoisted(() => ({
	state: 'countdown',
	lost: false,
	hear: (_: unknown) => {},
	clear: vi.fn(),
	sent: [] as unknown[],
	workout: null as unknown,
	ask: undefined as undefined | (() => number),
}));
vi.mock('#lib/rider-lane.svelte.ts', () => ({
	riderLane: {
		sendGame: (control: unknown) => void fake.sent.push(control),
		onGame: (hear: (frame: unknown) => void) => {
			fake.hear = hear;
			return () => {};
		},
	},
}));
vi.mock('#lib/channel/connection.svelte.ts', () => ({
	channelConnection: { current: null },
}));
vi.mock('#lib/profile.svelte.ts', () => ({
	createProfileStore: () => ({ current: { ftp: 200, kg: 75 } }),
}));
vi.mock('#lib/ride/solo-trainer.svelte.ts', () => ({
	soloTrainer: () => ({ trainer: null, forget() {}, adopt() {} }),
}));
vi.mock('#lib/ride/road-alone.svelte.ts', () => ({ holdRoadAlone: vi.fn() }));
vi.mock('#lib/ride/ride-alone-save.ts', () => ({ saveRideAlone: vi.fn() }));
vi.mock('#lib/ride/ramp-alone.svelte.ts', () => ({
	holdRampAlone: () => ({ dispose() {} }),
}));
vi.mock('#lib/ride/ride-alone-effects.svelte.ts', () => ({
	holdRideAloneEffects: () => ({
		flags: { riding() {}, flush() {}, recorder: { event() {}, tick() {} } },
		signal: {
			get lost() {
				return fake.lost;
			},
		},
	}),
}));
vi.mock('#lib/ride/ride-alone-session.ts', () => ({
	openWorkoutBuffer: async () => ({ crashSafe: true, end() {} }),
	createWorkoutAlone: (deps: { workout: unknown; ask?: () => number }) => {
		fake.workout = deps.workout;
		fake.ask = deps.ask;
		return {
			get state() {
				return fake.state;
			},
			sample: { watts: 190 },
			async start() {},
			abort() {},
		};
	},
}));
vi.mock('#lib/world/picture.svelte.ts', () => ({
	worldPicture: { clear: fake.clear },
}));

import { saveRideAlone } from '#lib/ride/ride-alone-save.ts';
import { theRide } from './the-ride.svelte';

const trainer = { name: 'Simulated Trainer' } as Trainer;
const workout: Workout = {
	name: 'Leg 1 of 2',
	steps: [{ type: 'steady', seconds: 600, target: 0.6 }],
};

describe('theRide (ADR-0093)', () => {
	beforeEach(() => {
		// The ride before is over, so the next Start is offered.
		fake.state = 'done';
		fake.clear.mockClear();
	});

	it('keeps the way on its setup chose, so a page opened again still offers it', async () => {
		const next = { label: 'Ride leg 2 of 2', href: '/ride?road=r1&leg=2' };
		await theRide.begin(trainer, workout, { borrowed: false, next });
		expect(theRide.next).toEqual(next);

		await theRide.begin(trainer, workout, { borrowed: false });
		expect(theRide.next, 'a ride with no next leg kept the last').toBeNull();
	});

	// #4539: a game picked on the solo ride ran as a session in the rider's
	// crew, started at once. It runs on this ride now: counted in, then
	// started on the rider's own lane, with no request to any crew.
	it('runs a game alone on the ride, after its count-in, never in a crew session', async () => {
		vi.useFakeTimers();
		const fetch = vi.spyOn(globalThis, 'fetch');
		try {
			fake.sent = [];
			await theRide.beginGame(trainer, 'floor-is-lava');
			fake.state = 'countdown';
			expect(theRide.game?.mode).toBe('floor-is-lava');
			expect(fake.workout).toMatchObject({
				name: 'Floor is Lava',
				unscored: true,
			});
			vi.advanceTimersByTime(3000);
			expect(fake.sent, 'the game started before the count-in ended').toEqual(
				[],
			);

			fake.state = 'running';
			vi.advanceTimersByTime(1000);
			expect(fake.sent).toEqual([
				expect.objectContaining({ action: 'start', mode: 'floor-is-lava' }),
			]);
			expect(fake.ask?.()).toBe(0);
			expect(fetch, 'the game reached for a crew').not.toHaveBeenCalled();

			// End game leaves the ride riding.
			theRide.endGame();
			expect(fake.sent.at(-1)).toMatchObject({ action: 'end' });
			expect(theRide.game).toBeNull();
			expect(theRide.session?.state).toBe('running');
		} finally {
			theRide.cancelCountdown();
			fetch.mockRestore();
			vi.useRealTimers();
		}
	});

	// The session keeps the last sample it heard, so a trainer that dropped out
	// went on riding the game at its last watts.
	it('holds a game while the trainer is gone, until the ride runs again', async () => {
		vi.useFakeTimers();
		try {
			await theRide.beginGame(trainer, 'floor-is-lava');
			fake.state = 'running';
			fake.sent = [];
			vi.advanceTimersByTime(1000);
			const { id } = fake.sent[0] as { id: string };
			fake.hear({ id, state: { mode: 'floor-is-lava', phase: 'running' } });
			const next = () => {
				vi.advanceTimersByTime(1000);
				return fake.sent.at(-1);
			};
			expect(next()).toEqual({ action: 'sample', id, watts: 190 });
			fake.lost = true;
			expect(next()).toEqual({ action: 'wait', id });
			// The trainer is back, the ride not yet: its 3 s are not judged.
			fake.lost = false;
			fake.state = 'resuming';
			expect(next()).toEqual({ action: 'wait', id });
			fake.state = 'running';
			expect(next()).toEqual({ action: 'sample', id, watts: 190 });
			// A rider who only stopped pedalling still plays.
			fake.state = 'autopaused';
			expect(next()).toEqual({ action: 'sample', id, watts: 190 });
		} finally {
			fake.lost = false;
			theRide.cancelCountdown();
			vi.useRealTimers();
		}
	});

	// BUG-05: Test again in the ramp's cool-down ended the ride and let it go
	// in one tick, before the effect that saves a finished ride ran.
	it('saves a ride ended and let go in the same tick, once', async () => {
		vi.mocked(saveRideAlone).mockClear();
		await theRide.beginRamp(trainer);
		const ridden = theRide.session;
		expect(theRide.ramp).not.toBeNull();
		// Test again: the cool-down stopped, then the summary let go.
		theRide.dismiss();
		expect(theRide.session).toBeNull();
		expect(saveRideAlone).toHaveBeenCalledTimes(1);
		expect(vi.mocked(saveRideAlone).mock.calls[0]?.[0]).toBe(ridden);
		theRide.dismiss();
		expect(saveRideAlone).toHaveBeenCalledTimes(1);
	});

	it('lets the last ride’s world picture go at the ride’s start', async () => {
		await theRide.begin(trainer, workout, { borrowed: false });
		expect(fake.clear).toHaveBeenCalledTimes(1);
	});
});
