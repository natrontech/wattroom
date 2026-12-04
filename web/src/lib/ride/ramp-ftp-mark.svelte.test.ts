// @vitest-environment happy-dom
import { flushSync } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Trainer } from '#lib/ble/trainer.ts';
import { buildRampTest } from '#lib/workout/ramp.ts';
import { flatten, targetAt } from '#lib/workout/engine.ts';

// The save as far as the server: each upload waits for the test to answer it.
const server = vi.hoisted(() => ({
	uploads: [] as ((id: string) => void)[],
	stamps: [] as [string, number][],
}));
vi.mock('#lib/ride/save.ts', () => ({
	recordingUpload: () => ({ samples: [] }),
	uploadRide: () =>
		new Promise((resolve) =>
			server.uploads.push((id) => resolve({ saved: { id } })),
		),
	toastSaved: () => {},
	stampFtpAfter: async (rideId: string, ftp: number) => {
		server.stamps.push([rideId, ftp]);
		return null;
	},
}));
vi.mock('#lib/history.svelte.ts', () => ({
	createHistoryStore: () => ({ remove() {}, add() {} }),
	summarise: () => ({ seconds: 900 }),
}));
vi.mock('#lib/ride/outbox.svelte.ts', () => ({
	outbox: { claim: () => () => {}, kick() {} },
}));
vi.mock('#lib/account.svelte.ts', () => ({ account: { me: { id: 'u1' } } }));
vi.mock('#lib/sound/cues.ts', () => ({ play: () => {} }));
vi.mock('#lib/toast.svelte.ts', () => ({ toasts: { push: () => {} } }));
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
vi.mock('#lib/ride/ride-alone-effects.svelte.ts', () => ({
	holdRideAloneEffects: () => ({
		flags: { riding() {}, flush() {}, recorder: { event() {}, tick() {} } },
		signal: { lost: false },
	}),
}));
vi.mock('#lib/world/picture.svelte.ts', () => ({
	worldPicture: { clear() {} },
}));
// The ramp's workout session: in its cool-down until Test again stops it.
vi.mock('#lib/ride/ride-alone-session.ts', () => ({
	openWorkoutBuffer: async () => ({ crashSafe: true, end() {} }),
	createWorkoutAlone: () => {
		const segments = flatten(buildRampTest());
		let state = $state('running');
		return {
			segments,
			spiralActive: false,
			startedAt: new Date(2026, 11, 3, 7),
			ridden: { name: 'Ramp test' },
			recording: [],
			elapsed: segments.at(-1)!.startSeconds,
			get info() {
				return targetAt(segments, 200, segments.at(-1)!.startSeconds);
			},
			get state() {
				return state;
			},
			sample: undefined,
			async start() {},
			abort() {},
			stop() {
				state = 'done';
			},
		};
	},
}));

const { theRide } = await import('./the-ride.svelte.ts');
const trainer = { name: 'Simulated Trainer' } as Trainer;

/** Test again from the cool-down, as RampRiding's restart does it. */
function testAgain() {
	(theRide.session as unknown as { stop(): void }).stop();
	theRide.dismiss();
}

// #1572: the FTP the rider keeps goes on the ramp's own ride as a chart mark.
// Accepted in the cool-down, the ride is not saved yet, and Test again let
// the test go before the save answered, so the mark never went on.
describe('the ramp’s FTP mark', () => {
	beforeEach(() => {
		server.uploads = [];
		server.stamps = [];
	});

	it('goes on its ride after Test again let the test go', async () => {
		await theRide.beginRamp(trainer);
		flushSync();
		theRide.ramp!.accept(262);
		testAgain();
		expect(theRide.ramp).toBeNull();
		expect(server.uploads).toHaveLength(1);
		server.uploads[0]('ramp-ride');
		await vi.waitFor(() => expect(server.stamps).toEqual([['ramp-ride', 262]]));
	});

	it('goes on the test’s ride, not the next one, when the next starts first', async () => {
		await theRide.beginRamp(trainer);
		flushSync();
		theRide.ramp!.accept(262);
		testAgain();
		await theRide.beginRamp(trainer);
		flushSync();
		server.uploads[0]('first-ramp');
		await vi.waitFor(() =>
			expect(server.stamps).toEqual([['first-ramp', 262]]),
		);
		testAgain();
		server.uploads[1]('second-ramp');
		await new Promise((r) => setTimeout(r, 10));
		expect(server.stamps, 'a test nobody accepted got a mark').toEqual([
			['first-ramp', 262],
		]);
	});
});
