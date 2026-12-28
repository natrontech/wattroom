// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '#lib/ble/fake-gatt.test-helper.ts';
import { FtmsTrainer } from '#lib/ble/ftms.ts';
import type { Trainer } from '#lib/ble/trainer.ts';

vi.mock('#lib/ride/save.ts', () => ({
	recordingUpload: () => ({}),
	uploadRide: async () => ({ saved: { id: 'r1' } }),
}));
vi.mock('#lib/ride/buffer.ts', () => ({
	openRideBuffer: async () => ({
		crashSafe: true,
		append() {},
		end() {},
		release() {},
		since: async () => [],
	}),
}));

import { createOwnRide } from './own-ride.svelte';

/**
 * The trainer a voice channel lends, on the real driver: its last write is
 * answered a moment later, and a hang-up waiting for that used to take the
 * link from the channel after it had the trainer back.
 */
describe('the trainer your own workout borrows', () => {
	let device: FakeDevice;
	let trainer: FtmsTrainer;
	let own: ReturnType<typeof createOwnRide>;
	let given: Trainer[];
	let dispose = () => {};

	beforeEach(async () => {
		vi.useFakeTimers();
		device = new FakeDevice();
		vi.stubGlobal('navigator', {
			bluetooth: { requestDevice: async () => device },
		});
		trainer = new FtmsTrainer();
		await trainer.connect();
		device.control.answer = (frame) => {
			setTimeout(() => device.control.indicate(frame[0]), 60);
			return 'silent';
		};
		given = [];
		dispose = $effect.root(() => {
			own = createOwnRide({
				ride: {
					handOff: () => trainer,
					ride: async (next) => void given.push(next),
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
		await own.start({
			name: 'Openers',
			steps: [{ type: 'steady', seconds: 600, target: 0.6 }],
		});
		await vi.advanceTimersByTimeAsync(10_000);
	});
	afterEach(() => {
		dispose();
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('goes back to the channel with its link up and no target', async () => {
		const hungUp = vi.spyOn(device.gatt, 'disconnect');
		own.session!.stop();
		await vi.advanceTimersByTimeAsync(5_000);
		expect(given).toEqual([trainer]);
		expect(trainer.status).toBe('connected');
		expect(hungUp).not.toHaveBeenCalled();
		expect([...device.control.writes.at(-1)!]).toEqual([0x05, 0, 0]);
	});

	it('is hung up when the rider leaves the channel', async () => {
		void own.leave();
		await vi.advanceTimersByTimeAsync(5_000);
		expect(given).toEqual([]);
		expect(trainer.status).toBe('disconnected');
	});
});
