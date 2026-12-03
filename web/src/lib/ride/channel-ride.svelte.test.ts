// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tick } from 'svelte';

const uploads = vi.hoisted(() => [] as { samples: unknown[] }[]);
vi.mock('#lib/sound/cues.ts', () => ({ play() {} }));

vi.mock('#lib/session/ride.svelte.ts', () => ({
	createRide: () => ({
		stop() {},
		handOff: () => null,
		ride: async () => {},
		watts: 0,
		fault: null,
	}),
}));
vi.mock('#lib/ride/save.ts', () => ({
	uploadRide: async (ride: { samples: unknown[] }) => {
		uploads.push(ride);
		return { saved: { id: 'r1' } };
	},
}));
vi.mock('#lib/ride/outbox.svelte.ts', () => ({
	outbox: { kick() {}, claim: () => () => {} },
}));
vi.mock('#lib/ride/buffer.ts', () => ({
	openRideBuffer: async () => ({
		crashSafe: true,
		append() {},
		keep: async () => true,
		end() {},
		release() {},
		since: async () => [],
	}),
}));

import { toasts } from '#lib/toast.svelte.ts';
import { END_UNDO_SECONDS } from './end-ride';
import { holdChannelRide, type ChannelRideDeps } from './channel-ride.svelte';

let joined = $state(false);
let together = $state(true);

const deps = {
	live: { finish() {}, sendMetrics() {} },
	profile: {
		current: {
			ftp: 200,
			kg: 75,
			singleSpeed: false,
			shareHr: false,
			sprintGrade: 0,
		},
	},
	recording: {},
	shared: () => ({ together }),
	segments: () => [],
	road: () => null,
	joined: () => joined,
} as unknown as ChannelRideDeps;

const pedal = { watts: 180, cadence: 85, hr: 0 };

describe('a Ride together’s free ride (docs/SESSIONS.md)', () => {
	let held: ReturnType<typeof holdChannelRide> | null = null;
	afterEach(() => {
		held?.end();
		held = null;
		joined = false;
		together = true;
	});

	// BUG-07: End ride inside the session disarmed the free ride, the effect
	// armed it again at once, and the next pedal stroke was a second ride
	// with no closing card.
	it('arms on the step in, and stays ended after End ride until Ride again', async () => {
		held = holdChannelRide(deps);
		const free = held.freeRide;
		await tick();
		expect(free.armed, 'armed before the rider joined').toBe(false);

		joined = true;
		await tick();
		expect(free.armed).toBe(true);
		free.second(pedal);
		expect(free.recording).toBe(true);

		await free.end();
		await tick();
		expect(free.armed, 'End ride armed a second ride').toBe(false);
		free.second(pedal);
		expect(free.recording, 'pedalling on started a second ride').toBe(false);
		expect(free.outcome).toEqual({ short: true });

		// Ride again.
		free.arm();
		free.second(pedal);
		expect(free.recording).toBe(true);
	});

	it('arms again on the next step in', async () => {
		held = holdChannelRide(deps);
		const free = held.freeRide;
		joined = true;
		await tick();
		await free.end();
		await tick();
		joined = false;
		await tick();
		joined = true;
		await tick();
		expect(free.armed).toBe(true);
	});

	it('arms nothing in a session with a workout', async () => {
		together = false;
		held = holdChannelRide(deps);
		joined = true;
		await tick();
		expect(held.freeRide.armed).toBe(false);
	});
});

// UX-07 in a voice channel: End ride ended at once with nothing to take
// back, as a free ride alone did before #4650.
describe("a voice channel's End ride and its undo (UX-07)", () => {
	let held: ReturnType<typeof holdChannelRide> | null = null;
	beforeEach(() => {
		vi.useFakeTimers();
		uploads.length = 0;
		together = false;
		for (const toast of toasts.items) toasts.dismiss(toast.id);
	});
	afterEach(() => {
		held?.end();
		held = null;
		joined = false;
		together = true;
		vi.useRealTimers();
	});

	function ride(from: number, to: number) {
		for (let s = from; s < to; s++)
			held!.freeRide.second({ ...pedal, at: s * 1000 });
	}

	it('ends at once, saves when the window runs out, and only once', async () => {
		held = holdChannelRide(deps);
		const free = held.freeRide;
		free.arm();
		ride(0, 70);
		held.endFree();
		held.endFree();
		expect(held.closing).toBe(true);
		expect(free.recording, 'the ride stopped being ridden').toBe(true);
		expect(toasts.items.map((t) => [t.text, !!t.undo])).toEqual([
			['Ride ended', true],
		]);
		ride(70, 74);
		expect(free.seconds, 'the window counted as ride').toBe(70);

		vi.advanceTimersByTime(END_UNDO_SECONDS * 1000 - 1);
		expect(uploads, 'saved before Undo had its time').toHaveLength(0);
		vi.advanceTimersByTime(1);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(held.closing).toBe(false);
		expect(free.recording).toBe(false);
		expect(uploads).toHaveLength(1);
		expect(uploads[0].samples).toHaveLength(70);
		expect(toasts.items.some((t) => t.undo)).toBe(false);
	});

	it('rides the same ride on from Undo, and saves it whole', async () => {
		held = holdChannelRide(deps);
		const free = held.freeRide;
		free.arm();
		ride(0, 40);
		held.endFree();
		// The trainer still sends while the window is open.
		ride(40, 43);
		vi.advanceTimersByTime(3000);
		toasts.items.find((t) => t.undo)?.undo?.();
		expect(held.closing).toBe(false);
		ride(43, 73);
		expect(free.seconds).toBe(70);
		held.endFree();
		vi.advanceTimersByTime(END_UNDO_SECONDS * 1000);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(uploads).toHaveLength(1);
		expect(uploads[0].samples).toHaveLength(70);
	});

	it('saves at once when the rider walks away or joins a session', async () => {
		held = holdChannelRide(deps);
		held.freeRide.arm();
		ride(0, 70);
		held.endFree();
		held.settleEnd();
		await vi.advanceTimersByTimeAsync(0);
		expect(uploads).toHaveLength(1);
		expect(held.closing).toBe(false);

		held.freeRide.arm();
		ride(100, 170);
		held.endFree();
		joined = true;
		await tick();
		await vi.advanceTimersByTimeAsync(0);
		expect(uploads, 'joining left the ended ride waiting').toHaveLength(2);
		expect(toasts.items.some((t) => t.undo)).toBe(false);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(uploads).toHaveLength(2);
	});

	// BUG-07 (#4654) holds through the window: End in Each on their own
	// stays ended, and pedalling on is no second ride.
	it('stays ended after the window in Each on their own', async () => {
		together = true;
		held = holdChannelRide(deps);
		const free = held.freeRide;
		joined = true;
		await tick();
		ride(0, 70);
		held.endFree();
		await vi.advanceTimersByTimeAsync(60_000);
		await tick();
		expect(uploads).toHaveLength(1);
		expect(free.armed).toBe(false);
		ride(80, 90);
		expect(free.recording, 'pedalling on started a second ride').toBe(false);
	});
});
