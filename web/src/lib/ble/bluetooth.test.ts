// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from './fake-gatt.test-helper';
import { pairError } from './pair-error';

const never = () => new Promise<never>(() => {});

/** One document's Bluetooth: `dead` once the browser stopped answering on it. */
function fakeBluetooth(device: FakeDevice) {
	const bluetooth = {
		dead: false,
		getAvailability: vi.fn(() =>
			bluetooth.dead ? never() : Promise.resolve(true),
		),
		requestDevice: vi.fn(() =>
			bluetooth.dead ? never() : Promise.resolve(device),
		),
	};
	const connect = device.gatt.connect;
	device.gatt.connect = () => (bluetooth.dead ? never() : connect());
	return bluetooth;
}

/**
 * Chrome on a Mac dropping a reconnect unanswered, seen on a real trainer: the
 * page's Bluetooth then answers nothing, and only another document gets a new
 * one. "Pair again" stood on "Pairing…" for ten minutes.
 */
describe('a page whose Bluetooth stopped answering', () => {
	let own: FakeDevice;
	let again: FakeDevice;
	let page: ReturnType<typeof fakeBluetooth>;
	let frame: ReturnType<typeof fakeBluetooth>;
	let FtmsTrainer: typeof import('./ftms').FtmsTrainer;

	beforeEach(async () => {
		vi.useFakeTimers();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		own = new FakeDevice();
		again = new FakeDevice();
		page = fakeBluetooth(own);
		frame = fakeBluetooth(again);
		vi.stubGlobal('navigator', { bluetooth: page });
		vi.spyOn(
			HTMLIFrameElement.prototype,
			'contentWindow',
			'get',
		).mockReturnValue({ navigator: { bluetooth: frame } } as never);
		// The module holds the page's one connection, so each test gets its own.
		vi.resetModules();
		({ FtmsTrainer } = await import('./ftms'));
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		document.body.replaceChildren();
	});

	const frames = () => document.querySelectorAll('iframe').length;

	it('gives the trainer up, and has a fresh one ready before the next press', async () => {
		const lost = new FtmsTrainer();
		await lost.connect();
		page.dead = true;
		own.drop();
		expect(lost.status).toBe('connecting');
		await vi.advanceTimersByTimeAsync(10_000);
		expect(lost.status).toBe('disconnected');
		expect(frames()).toBe(1);

		const next = new FtmsTrainer();
		await next.connect();
		expect(next.status).toBe('connected');
		expect(frame.requestDevice).toHaveBeenCalledOnce();
		expect(page.requestDevice).toHaveBeenCalledOnce();
	});

	it('gives up a trainer still linked when another device ended it', async () => {
		const trainer = new FtmsTrainer();
		await trainer.connect();
		const { createHeartRateSensor } = await import('./heartrate');
		const strapDevice = new FakeDevice();
		page.requestDevice.mockResolvedValueOnce(strapDevice);
		const strap = createHeartRateSensor();
		await strap.connect().catch(() => {});
		page.dead = true;
		own.drop();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(trainer.status).toBe('disconnected');
		expect(strap.status).toBe('disconnected');
	});

	it('is told of it too when it was let go and connected again', async () => {
		const trainer = new FtmsTrainer();
		await trainer.connect();
		await trainer.disconnect();
		await trainer.connect();
		page.dead = true;
		own.drop();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(trainer.status).toBe('disconnected');
	});

	it('hangs up a link that opens after it was given up as lost', async () => {
		const trainer = new FtmsTrainer();
		await trainer.connect();
		const connect = own.gatt.connect;
		let late!: () => void;
		own.gatt.connect = () =>
			new Promise((resolve) => (late = () => resolve(connect())));
		page.dead = true;
		own.drop();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(trainer.status).toBe('disconnected');
		page.dead = false;
		const hungUp = vi.spyOn(own.gatt, 'disconnect');
		late();
		await vi.advanceTimersByTimeAsync(0);
		expect(hungUp).toHaveBeenCalledOnce();
		expect(trainer.status).toBe('disconnected');
	});

	it('fails a press that came too early, instead of waiting for ever', async () => {
		const held = new FtmsTrainer();
		await held.connect();
		page.dead = true;
		const early = new FtmsTrainer();
		const said = early.connect().then(
			() => 'connected',
			(cause) => pairError(cause),
		);
		await vi.advanceTimersByTimeAsync(3_000);
		expect(await said).toBe(
			'Bluetooth had stopped on this page. Try again now.',
		);
		expect(held.status).toBe('disconnected');
		await new FtmsTrainer().connect();
		expect(frame.requestDevice).toHaveBeenCalledOnce();
	});

	it('knows it too when the old trainer was let go first', async () => {
		const held = new FtmsTrainer();
		await held.connect();
		own.drop();
		page.dead = true;
		await vi.advanceTimersByTimeAsync(1_000);
		await held.disconnect();
		await vi.advanceTimersByTimeAsync(30_000);
		const said = new FtmsTrainer().connect().catch(pairError);
		await vi.advanceTimersByTimeAsync(3_000);
		expect(await said).toMatch(/^Bluetooth had stopped/);
		expect(frames()).toBe(1);
	});

	it('fails a pairing that was still connecting', async () => {
		own.gatt.connect = never;
		const said = new FtmsTrainer().connect().catch(pairError);
		await vi.advanceTimersByTimeAsync(5_000);
		page.dead = true;
		await vi.advanceTimersByTimeAsync(5_000);
		expect(await said).toMatch(/^Bluetooth had stopped/);
		expect(frames()).toBe(1);
	});

	it('leaves a trainer alone that is only out of range', async () => {
		const trainer = new FtmsTrainer();
		await trainer.connect();
		const connect = own.gatt.connect;
		own.gatt.connect = () => Promise.reject(new Error('out of range'));
		own.drop();
		await vi.advanceTimersByTimeAsync(300_000);
		expect(trainer.status).toBe('connecting');
		own.gatt.connect = connect;
		await vi.advanceTimersByTimeAsync(5_000);
		expect(trainer.status).toBe('connected');
		expect(frames()).toBe(0);
	});

	it('does not doubt the first pairing, however long the chooser is open', async () => {
		page.requestDevice.mockImplementationOnce(never);
		void new FtmsTrainer().connect();
		await vi.advanceTimersByTimeAsync(120_000);
		expect(page.getAvailability).not.toHaveBeenCalled();
		expect(frames()).toBe(0);
	});

	it('writes no target while the link is down', async () => {
		const trainer = new FtmsTrainer();
		await trainer.connect();
		own.gatt.connect = () => Promise.reject(new Error('out of range'));
		own.drop();
		own.control.writes = [];
		await expect(trainer.setTargetPower(0)).resolves.toBeUndefined();
		expect(own.control.writes).toEqual([]);
	});
});

describe('an error out of another document', () => {
	it('is read by its name, not by this page’s classes', () => {
		expect(
			pairError({ name: 'NotFoundError', message: 'User cancelled' }),
		).toMatch(/^No device picked/);
		expect(pairError({ name: 'NetworkError', message: 'Gone.' })).toBe('Gone.');
	});
});
