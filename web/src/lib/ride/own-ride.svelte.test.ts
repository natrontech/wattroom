// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tick } from 'svelte';
import type { Trainer } from '#lib/ble/trainer.ts';
import type { Workout } from '#lib/workout/types.ts';

const upload = vi.hoisted(() => vi.fn());
vi.mock('#lib/ride/save.ts', () => ({
	recordingUpload: () => ({}),
	uploadRide: () => upload(),
}));
const outbox = vi.hoisted(() => ({
	kicks: 0,
	claims: new Set<(rideId: string, saved: { id: string }) => boolean>(),
}));
vi.mock('#lib/ride/outbox.svelte.ts', () => ({
	outbox: {
		kick: () => void outbox.kicks++,
		claim: (fn: (rideId: string, saved: { id: string }) => boolean) => {
			outbox.claims.add(fn);
			return () => outbox.claims.delete(fn);
		},
	},
}));
/** The device store: whether it keeps the ride, and what it was told. */
const store = vi.hoisted(() => ({
	keeps: true,
	kept: [] as unknown[][],
	calls: [] as string[],
}));
vi.mock('#lib/ride/buffer.ts', () => ({
	openRideBuffer: async () => ({
		crashSafe: true,
		append() {},
		keep: async (samples: unknown[]) => {
			store.kept.push(samples);
			return store.keeps;
		},
		end: () => void store.calls.push('end'),
		release: () => void store.calls.push('release'),
		since: async () => [],
		retitle() {},
	}),
}));
// The ride itself: two seconds ridden, then done when the test says so.
const ride = vi.hoisted(() => ({
	state: { current: 'running' },
	/** The trainer it ended on, and its link then. */
	on: { name: 'Paired mid-ride' },
	link: 'connected',
}));
vi.mock('#lib/workout/session.svelte.ts', () => ({
	createRideSession: (opts: { startedAt: number }) => ({
		get state() {
			return ride.state.current;
		},
		startedAt: new Date(opts.startedAt),
		recording: [0, 1].map((second) => ({
			second,
			clock: second,
			watts: 200,
			cadence: 90,
			heartRate: 0,
			bias: 1,
			released: false,
		})),
		async start() {},
		stop() {},
		abort: () => null,
		trainer: ride.on,
		get trainerStatus() {
			return ride.link;
		},
	}),
}));

import { createOwnRide, ownNotSavedLine } from './own-ride.svelte';

const state = $state({ current: 'running' });
ride.state = state;

const workout: Workout = {
	name: 'Openers',
	steps: [{ type: 'steady', seconds: 600, target: 0.6 }],
};

/** The trainers the channel was given back. */
const given: string[] = [];

/** Your own workout, ridden to its end, with its save answered by `answer`. */
async function rideToTheEnd(answer: unknown) {
	upload.mockResolvedValue(answer);
	let own!: ReturnType<typeof createOwnRide>;
	const dispose = $effect.root(() => {
		own = createOwnRide({
			ride: {
				handOff: () => ({ name: 'Fake' }) as Trainer,
				ride: async (trainer) => void given.push(trainer.name),
			},
			live: { sendMetrics() {} },
			profile: {
				current: {
					ftp: 200,
					shareHr: false,
					sprintGrade: 0,
					singleSpeed: false,
					kg: 75,
				},
			},
			joined: () => false,
			endFreeRide: async () => {},
		});
	});
	await own.start(workout);
	ride.state.current = 'done';
	await tick();
	await new Promise((resolve) => setTimeout(resolve));
	return { own, dispose };
}

const offline = { failure: { message: 'Offline.', final: false } };

// BUG-08: a failed save kept nothing it was not already appending, no
// outbox sent it, there was no Try again, and the card said "kept" always.
describe('your own workout beside a session, when its save fails', () => {
	let dispose = () => {};
	beforeEach(() => {
		ride.state.current = 'running';
		store.keeps = true;
		store.kept = [];
		store.calls = [];
		outbox.kicks = 0;
		outbox.claims.clear();
	});
	afterEach(() => dispose());

	it('keeps every second on the device, sends it again on its own, and says so', async () => {
		const done = await rideToTheEnd(offline);
		dispose = done.dispose;
		expect(store.kept[0]).toHaveLength(2);
		expect(store.calls).toEqual(['release']);
		expect(outbox.kicks).toBe(1);
		expect(done.own.outcome).toEqual({ failure: offline.failure, kept: true });
		expect(ownNotSavedLine(offline.failure, true)).toContain(
			'saves on its own',
		);
	});

	it('says plainly when this browser could not keep it, and sends nothing on its own', async () => {
		store.keeps = false;
		const done = await rideToTheEnd(offline);
		dispose = done.dispose;
		expect(outbox.kicks).toBe(0);
		expect(done.own.outcome).toEqual({ failure: offline.failure, kept: false });
		expect(ownNotSavedLine(offline.failure, false)).toContain(
			'press Try again',
		);
	});

	it('gives the channel the trainer it ended on, and none that was lost', async () => {
		given.length = 0;
		dispose = (await rideToTheEnd(offline)).dispose;
		expect(given).toEqual(['Paired mid-ride']);
		dispose();
		given.length = 0;
		ride.state.current = 'running';
		ride.link = 'disconnected';
		dispose = (await rideToTheEnd(offline)).dispose;
		ride.link = 'connected';
		expect(given).toEqual([]);
	});

	it('saves on Try again', async () => {
		const done = await rideToTheEnd(offline);
		dispose = done.dispose;
		upload.mockResolvedValue({ saved: { id: 'r1', xp: 9 } });
		await done.own.retry();
		expect(done.own.outcome).toEqual({ saved: 'r1', xp: 9, batzen: undefined });
		expect(store.calls.at(-1)).toBe('end');
	});

	it('says Saved when the outbox saves it first', async () => {
		const done = await rideToTheEnd(offline);
		dispose = done.dispose;
		const startedAt = String(done.own.session!.startedAt.getTime());
		const answered = [...outbox.claims].map((claim) =>
			claim(startedAt, { id: 'r2' }),
		);
		expect(answered).toEqual([true]);
		expect(done.own.outcome).toMatchObject({ saved: 'r2' });
		expect(await done.own.retry(), 'Try again after Saved').toBeNull();
	});

	it('lets a refusal go, with nothing to try again', async () => {
		const refused = { failure: { message: 'Under a minute.', final: true } };
		const done = await rideToTheEnd(refused);
		dispose = done.dispose;
		expect(store.calls).toEqual(['end']);
		expect(outbox.kicks).toBe(0);
		expect(done.own.outcome).toEqual({ failure: refused.failure, kept: false });
		expect(ownNotSavedLine(refused.failure, false)).toBe('');
		expect(await done.own.retry()).toBeNull();
	});
});
