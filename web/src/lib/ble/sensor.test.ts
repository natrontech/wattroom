// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ATTEMPT_MS } from './link';
import { SENSOR_FIRST_WAIT_MS } from './reattach';
import { createBleSensor } from './sensor';
import type { SensorReading, SensorStatus } from './sensor';

/**
 * The smallest GATT stack that can drop a link and hear it reconnect.
 *
 * A strap slipping is the ordinary case and it fails silently — nothing
 * throws, no promise rejects, the readings simply stop — so it is exactly the
 * failure a fake has to be able to stage (#1716).
 */
class FakeCharacteristic {
	listeners: { cb: (event: Event) => void; signal?: AbortSignal }[] = [];
	notifications = 0;
	async startNotifications() {
		this.notifications++;
	}
	addEventListener(
		_type: string,
		cb: (event: Event) => void,
		options?: { signal?: AbortSignal },
	) {
		this.listeners.push({ cb, signal: options?.signal });
	}
	/** One packet, delivered the way Chromium delivers it. */
	notify(bytes: number[]) {
		const value = new DataView(Uint8Array.of(...bytes).buffer);
		for (const { cb, signal } of this.listeners) {
			if (signal?.aborted) continue;
			cb({ target: { value } } as unknown as Event);
		}
	}
	/** Listeners still wired to the live attach. */
	get live() {
		return this.listeners.filter(({ signal }) => !signal?.aborted).length;
	}
}

class FakeDevice {
	name = 'Polar H10';
	characteristic = new FakeCharacteristic();
	connects = 0;
	disconnects = 0;
	/** Fails this many gatt.connect() calls before letting one through. */
	failConnects = 0;
	#dropped: (() => void)[] = [];
	gatt = {
		connect: async () => {
			this.connects++;
			if (this.failConnects > 0) {
				this.failConnects--;
				throw new Error('GATT connect failed');
			}
			return {
				getPrimaryService: async () => ({
					getCharacteristic: async () => this.characteristic,
				}),
			};
		},
		disconnect: () => {
			this.disconnects++;
		},
	};
	addEventListener(type: string, cb: () => void) {
		if (type === 'gattserverdisconnected') this.#dropped.push(cb);
	}
	/** The strap loses contact. Nothing throws; the packets just stop. */
	drop() {
		for (const cb of this.#dropped) cb();
	}
}

let device: FakeDevice;

function makeSensor(service = 0x180d) {
	const readings: SensorReading[] = [];
	const statuses: SensorStatus[] = [];
	const sensor = createBleSensor({
		kind: 'heart-rate',
		service,
		characteristic: 0x2a37,
		defaultName: 'Heart rate strap',
		createParser: () => (view) => ({ heartRate: view.getUint8(1) }),
	});
	sensor.onReading((r) => readings.push(r));
	sensor.onStatus((s) => statuses.push(s));
	return { sensor, readings, statuses };
}

beforeEach(() => {
	vi.useFakeTimers();
	device = new FakeDevice();
	Object.defineProperty(navigator, 'bluetooth', {
		configurable: true,
		value: { requestDevice: async () => device },
	});
});

afterEach(() => {
	vi.useRealTimers();
});

describe('a BLE sensor that drops (#1716)', () => {
	it('reattaches with backoff instead of going quietly idle', async () => {
		const { sensor, readings, statuses } = makeSensor();
		await sensor.connect();

		expect(sensor.status).toBe('connected');
		device.characteristic.notify([0x00, 142]);
		expect(readings.at(-1)?.heartRate).toBe(142);

		device.drop();
		// Not 'disconnected': the card would read that as never paired, and a
		// strap losing contact is a fault the rider is told about.
		expect(sensor.status).toBe('connecting');

		await vi.advanceTimersByTimeAsync(1000);
		expect(sensor.status).toBe('connected');
		expect(statuses).toEqual([
			'connecting',
			'connected',
			'connecting',
			'connected',
		]);

		device.characteristic.notify([0x00, 138]);
		expect(readings.at(-1)?.heartRate).toBe(138);
	});

	it('delivers one reading per packet after reattaching, not two', async () => {
		const { sensor, readings } = makeSensor();
		await sensor.connect();
		device.drop();
		await vi.advanceTimersByTimeAsync(1000);

		device.characteristic.notify([0x00, 150]);
		expect(readings).toHaveLength(1);
		// The previous attach's listener is dropped, not merely outnumbered.
		expect(device.characteristic.live).toBe(1);
	});

	// Not at once, as a trainer does: on a Mac that can end the whole page's
	// Bluetooth, and the trainer's link with it (bluetooth.ts).
	it('waits a second when the link drops, and keeps trying when that fails', async () => {
		const { sensor } = makeSensor();
		await sensor.connect();
		device.failConnects = 1;
		device.drop();

		await vi.advanceTimersByTimeAsync(999);
		expect(device.connects).toBe(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(device.connects).toBe(2);
		expect(sensor.status).toBe('connecting');
		// Refused; then +1 s more, and back.
		await vi.advanceTimersByTimeAsync(1000);
		expect(sensor.status).toBe('connected');
	});

	it('stands the retry loop down when the rider unpairs', async () => {
		const { sensor } = makeSensor();
		await sensor.connect();

		await sensor.disconnect();
		expect(sensor.status).toBe('disconnected');
		expect(device.disconnects).toBe(1);

		// The stack fires the drop event on a deliberate hang-up too.
		device.drop();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(sensor.status).toBe('disconnected');
		expect(device.connects).toBe(1);
	});

	it('drops the previous attach when reattaching, so packets stop once', async () => {
		const { sensor, readings } = makeSensor();
		await sensor.connect();
		device.drop();
		await vi.advanceTimersByTimeAsync(1000);
		await sensor.disconnect();

		device.characteristic.notify([0x00, 99]);
		expect(readings).toHaveLength(0);
	});

	it('gives up an attempt that never answers, and that one stays quiet if it comes late', async () => {
		const { sensor, statuses } = makeSensor();
		await sensor.connect();
		const connect = device.gatt.connect;
		let late!: () => void;
		device.gatt.connect = () =>
			new Promise((resolve) => (late = () => resolve(connect())));
		device.drop();
		await vi.advanceTimersByTimeAsync(SENSOR_FIRST_WAIT_MS + ATTEMPT_MS - 1);
		device.gatt.connect = connect;
		await vi.advanceTimersByTimeAsync(1_001);
		expect(sensor.status).toBe('connected');

		const hungUp = device.disconnects;
		const said = statuses.length;
		late();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(device.disconnects).toBe(hungUp);
		expect(statuses).toHaveLength(said);
		expect(device.characteristic.live).toBe(1);
	});

	// One power meter picked for watts and for cadence is one link.
	it('leaves the link up for the other sensor on the same unit', async () => {
		const watts = makeSensor(0x1818);
		const cadence = makeSensor(0x1816);
		await watts.sensor.connect();
		await cadence.sensor.connect();
		await cadence.sensor.disconnect();
		expect(device.disconnects).toBe(0);
		await watts.sensor.disconnect();
		expect(device.disconnects).toBe(1);
	});
});
