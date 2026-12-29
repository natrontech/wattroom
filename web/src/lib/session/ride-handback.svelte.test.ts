// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '#lib/ble/fake-gatt.test-helper.ts';
import { FtmsTrainer } from '#lib/ble/ftms.ts';
import { createRide } from './ride.svelte';

/** A trainer given to the channel by a ride that ended, on the real driver. */
describe("the channel's trainer, handed over at a bad moment", () => {
	let device: FakeDevice;
	let trainer: FtmsTrainer;
	let ride: ReturnType<typeof createRide>;
	let linked: boolean;
	let inRange: boolean;
	let choose: (picked: Promise<unknown>) => void;
	let dispose = () => {};

	beforeEach(async () => {
		vi.useFakeTimers();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		device = new FakeDevice();
		linked = false;
		inRange = true;
		const connect = device.gatt.connect;
		device.gatt.connect = async () => {
			await new Promise((resolve) => setTimeout(resolve, 300));
			if (!inRange) throw new Error('out of range');
			linked = true;
			return connect();
		};
		device.gatt.disconnect = () => {
			if (linked) drop();
		};
		const requestDevice = vi.fn(
			() => new Promise((resolve) => (choose = resolve)),
		);
		requestDevice.mockResolvedValueOnce(device);
		vi.stubGlobal('navigator', { bluetooth: { requestDevice } });
		trainer = new FtmsTrainer();
		const paired = trainer.connect();
		await vi.advanceTimersByTimeAsync(1_000);
		await paired;
		dispose = $effect.root(() => {
			ride = createRide({
				live: { tick: undefined, finish() {}, sendMetrics() {} },
				profile: { current: { ftp: 200, shareHr: false } },
				recording: { record() {} },
				myId: () => 'me',
				shared: () => undefined,
				joined: () => false,
				free: { armed: false, second() {} },
				segments: () => [],
			} as never);
		});
	});
	afterEach(() => {
		dispose();
		vi.useRealTimers();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	function drop() {
		linked = false;
		device.drop();
	}

	it('is held while it reconnects, and comes back by itself', async () => {
		inRange = false;
		drop();
		void ride.ride(trainer);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(ride.trainer).toBe(trainer);
		inRange = true;
		await vi.advanceTimersByTimeAsync(30_000);
		expect(trainer.status).toBe('connected');
		expect(ride.trainer).toBe(trainer);
		expect(ride.error).toBeNull();
	});

	it('is let go when the rider leaves while it reconnects', async () => {
		inRange = false;
		drop();
		void ride.ride(trainer);
		await vi.advanceTimersByTimeAsync(1_000);
		ride.stop();
		inRange = true;
		await vi.advanceTimersByTimeAsync(60_000);
		expect(linked).toBe(false);
	});

	it('is hung up when the chooser is open for another', async () => {
		void ride.ride(new FtmsTrainer());
		void ride.ride(trainer);
		choose(Promise.reject(new Error('cancelled')));
		await vi.advanceTimersByTimeAsync(10_000);
		expect(linked).toBe(false);
		expect(ride.trainer).toBeNull();
	});

	it('lets go of one still pairing when the rider leaves', async () => {
		await trainer.disconnect();
		const next = new FtmsTrainer();
		void ride.ride(next);
		choose(Promise.resolve(device));
		await vi.advanceTimersByTimeAsync(100);
		ride.stop();
		await vi.advanceTimersByTimeAsync(30_000);
		expect(linked).toBe(false);
		expect(ride.trainer).toBeNull();
		expect(ride.pairing).toBe(false);
		expect(ride.error).toBeNull();
	});
});
