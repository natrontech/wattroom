// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tick } from 'svelte';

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
	uploadRide: async () => ({ saved: { id: 'r1' } }),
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
