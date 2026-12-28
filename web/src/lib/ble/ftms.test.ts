import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	parseIndoorBikeData,
	clampTarget,
	DEFAULT_POWER_RANGE,
	encodeSimulation,
	encodeWheelCircumference,
	FtmsTrainer,
	parsePowerRange,
} from './ftms';
import { ATTEMPT_MS } from './link';
import type { TrainerSample } from './trainer';
import { FakeCharacteristic, FakeDevice } from './fake-gatt.test-helper';

/** Little-endian byte builder, so the cases read like the spec's field order. */
function packet(flags: number, ...bytes: number[]): DataView {
	return new DataView(
		Uint8Array.from([flags & 0xff, (flags >> 8) & 0xff, ...bytes]).buffer,
	);
}

describe('parseIndoorBikeData', () => {
	it('reads instantaneous power (bit 6, SINT16)', () => {
		// bit0 set = More Data = speed absent; bit6 = power.
		expect(parseIndoorBikeData(packet(0x0041, 0xfa, 0x00)).watts).toBe(250);
	});

	it('treats bit 0 as INVERTED — clear means speed IS present', () => {
		// RESEARCH.md §11. Getting this backwards shifts every later field by two bytes.
		const withSpeed = parseIndoorBikeData(
			packet(0x0040, 0xb8, 0x0b, 0xfa, 0x00),
		);
		expect(withSpeed.speedKph).toBeCloseTo(30);
		expect(withSpeed.watts).toBe(250);
	});

	it('reads cadence at half-rpm resolution (bit 2 normal, despite the spec typo)', () => {
		const data = parseIndoorBikeData(packet(0x0045, 0xb4, 0x00, 0xfa, 0x00));
		expect(data.cadence).toBe(90); // 180 half-rpm
		expect(data.watts).toBe(250);
	});

	it('skips average power before heart rate', () => {
		// flags: no speed | power | average power | heart rate
		const data = parseIndoorBikeData(
			packet(0x02c1, 0xfa, 0x00, 0x2c, 0x01, 0x9b),
		);
		expect(data.watts).toBe(250);
		expect(data.heartRate).toBe(155);
	});

	it('handles a full Kickr-style frame: speed, cadence, power', () => {
		const data = parseIndoorBikeData(
			packet(0x0044, 0xb8, 0x0b, 0xb4, 0x00, 0x2c, 0x01),
		);
		expect(data.speedKph).toBeCloseTo(30);
		expect(data.cadence).toBe(90);
		expect(data.watts).toBe(300);
	});

	it('reads a spec-derived Kickr Core frame (not captured): every field its features allow (#3567)', () => {
		// Spec-derived, not captured: no Kickr has sent raw Indoor Bike Data
		// back (#3350 replaced by ADR-0088). The #43 dump's Fitness Machine
		// Features 0x00004003 allow average speed, cadence and power, so
		// flags 0x00ce add each average beside its instantaneous field.
		// Values are the #10 reading (15.03 km/h, 40 rpm, 78 W); the averages
		// differ, so a misplaced offset reads one of them instead.
		const data = parseIndoorBikeData(
			packet(
				0x00ce,
				...[0xdf, 0x05], // speed 1503 × 0.01 km/h
				...[0x8c, 0x05], // average speed 1420
				...[0x50, 0x00], // cadence 80 half-rpm
				...[0x4c, 0x00], // average cadence 76
				...[0x4e, 0x00], // power 78 W
				...[0x47, 0x00], // average power 71 W
			),
		);
		expect(data.speedKph).toBeCloseTo(15.03, 6);
		expect(data.cadence).toBe(40);
		expect(data.watts).toBe(78);
		expect(data.heartRate).toBeUndefined();
	});

	it('reads negative power without wrapping', () => {
		// SINT16: coasting on some units reports slightly negative rather than zero.
		expect(parseIndoorBikeData(packet(0x0041, 0xf6, 0xff)).watts).toBe(-10);
	});
});

describe('encodeWheelCircumference (#3331)', () => {
	it('writes op 0x12 with the circumference at 0.1 mm, little-endian', () => {
		// 2096 mm = 20960 = 0x51e0 | 4192 mm = 41920 = 0xa3c0
		expect([...new Uint8Array(encodeWheelCircumference(2096))]).toEqual([
			0x12, 0xe0, 0x51,
		]);
		expect([...new Uint8Array(encodeWheelCircumference(4192))]).toEqual([
			0x12, 0xc0, 0xa3,
		]);
	});
});

describe('encodeSimulation', () => {
	const bytes = (road: Parameters<typeof encodeSimulation>[0]) => [
		...new Uint8Array(encodeSimulation(road)),
	];

	it('sends a grade alone on the default road, Cw the pace model’s ρ·CdA', () => {
		// Pinned as literals, not computed from SIM_DEFAULTS: changing a
		// default changes what every current caller writes (#3324). Cw is
		// 1.225 × 0.32 = 0.392 kg/m, FE-C's convention (#3351).
		// op 0x11 | wind 0 | grade 2.5 % = 250 | Crr 0.0040 = 40 | Cw 0.39 = 39
		expect(bytes({ gradePct: 2.5 })).toEqual([
			0x11, 0x00, 0x00, 0xfa, 0x00, 0x28, 0x27,
		]);
		expect(bytes({ gradePct: -3 })).toEqual([
			0x11, 0x00, 0x00, 0xd4, 0xfe, 0x28, 0x27,
		]);
	});

	it('writes each field at its FTMS resolution', () => {
		// wind −2.5 m/s = −2500 | grade 8 % = 800 | Crr 0.005 = 50 | Cw 0.33 = 33
		expect(bytes({ gradePct: 8, crr: 0.005, cw: 0.33, windMps: -2.5 })).toEqual(
			[0x11, 0x3c, 0xf6, 0x20, 0x03, 0x32, 0x21],
		);
	});

	it('clamps Cw at 2.55 kg/m and Crr at 0.0255, the width of their UINT8 fields', () => {
		const [, , , , , crr, cw] = bytes({ gradePct: 0, crr: 0.05, cw: 3 });
		expect(crr).toBe(255);
		expect(cw).toBe(255);
		const [, , , , , noCrr, noCw] = bytes({ gradePct: 0, crr: -1, cw: -1 });
		expect(noCrr).toBe(0);
		expect(noCw).toBe(0);
	});

	it('clamps grade and wind to SINT16 rather than wrapping', () => {
		const road = new DataView(
			encodeSimulation({ gradePct: 400, windMps: -40 }),
		);
		expect(road.getInt16(3, true)).toBe(0x7fff);
		expect(road.getInt16(1, true)).toBe(-0x8000);
	});
});

describe('parsePowerRange', () => {
	const view = (...bytes: number[]) =>
		new DataView(Uint8Array.of(...bytes).buffer);

	it('parses the Kickr Core bytes from the #43 dump', () => {
		// 0x2AD8 read on real hardware: min 0, max 2000 W, 1 W increment.
		expect(parsePowerRange(view(0x00, 0x00, 0xd0, 0x07, 0x01, 0x00))).toEqual({
			minWatts: 0,
			maxWatts: 2000,
			incrementWatts: 1,
		});
	});

	it('falls back on a short read — the 0x2A65 lesson applied here', () => {
		expect(parsePowerRange(view(0x0e, 0x12))).toEqual(DEFAULT_POWER_RANGE);
	});

	it('falls back on a nonsensical range rather than clamping to garbage', () => {
		// max <= min would turn every target into one number.
		expect(parsePowerRange(view(0xd0, 0x07, 0x00, 0x00, 0x01, 0x00))).toEqual(
			DEFAULT_POWER_RANGE,
		);
	});

	it('treats a zero increment as one rather than dividing by it', () => {
		const range = parsePowerRange(view(0x00, 0x00, 0xd0, 0x07, 0x00, 0x00));
		expect(range.incrementWatts).toBe(1);
	});
});

describe('clampTarget', () => {
	const core = { minWatts: 0, maxWatts: 2000, incrementWatts: 1 };

	it('passes normal targets through untouched', () => {
		expect(clampTarget(250, core)).toBe(250);
	});

	it('caps at the advertised maximum instead of stalling the write queue', () => {
		expect(clampTarget(2500, core)).toBe(2000);
	});

	it('floors at the advertised minimum', () => {
		expect(clampTarget(-50, core)).toBe(0);
		expect(clampTarget(30, { ...core, minWatts: 50 })).toBe(50);
	});

	it('rounds onto a coarser increment grid', () => {
		// A trainer advertising 10 W steps: 253 is not a writable target.
		expect(clampTarget(253, { ...core, incrementWatts: 10 })).toBe(250);
	});
});

const view = (frame: Uint8Array) =>
	new DataView(frame.buffer, frame.byteOffset, frame.byteLength);

/** Watts of every Set Target Power (0x05) frame the device received. */
const targetsWritten = (control: FakeCharacteristic): number[] =>
	control.writes
		.filter((f) => f[0] === 0x05)
		.map((f) => view(f).getInt16(1, true));

const targetWatts = (frame: Uint8Array) => view(frame).getInt16(1, true);

describe('FtmsTrainer control-point queue', () => {
	// What the ⚑'s flight recorder hears (#2657): it keeps console.error.
	let logged: ReturnType<typeof vi.spyOn>;
	const LINK_LOST = '[ftms] trainer link lost — reattaching';

	beforeEach(() => {
		vi.useFakeTimers();
		logged = vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	async function paired() {
		const device = new FakeDevice();
		vi.stubGlobal('navigator', {
			bluetooth: { requestDevice: async () => device },
		});
		const trainer = new FtmsTrainer();
		await trainer.connect();
		return { trainer, device, control: device.control };
	}

	// The release before the link drops (#1848): the caller's 0 W was queued
	// for a later microtask while gatt.disconnect() ran at once, so the last
	// thing a Kickr heard was the block's target, and it kept it.
	it('writes 0 W and waits for its indication before dropping the link', async () => {
		const { trainer, device, control } = await paired();
		await trainer.setTargetPower(250);
		const order: string[] = [];
		const drop = device.gatt.disconnect;
		device.gatt.disconnect = () => {
			order.push('gatt.disconnect');
			drop();
		};
		control.answer = (f) => {
			order.push(`write:${f[0] === 0x05 ? targetWatts(f) : f[0]}`);
			return 'ack';
		};
		await trainer.disconnect();
		expect(order).toEqual(['write:0', 'gatt.disconnect']);
		expect(trainer.status).toBe('disconnected');
		// The rider let go: nothing for a report to explain.
		expect(logged).not.toHaveBeenCalledWith(LINK_LOST);
	});

	it('still drops the link when the release is refused or never answered', async () => {
		const { trainer, control } = await paired();
		control.answer = () => 'silent';
		const done = trainer.disconnect();
		await vi.advanceTimersByTimeAsync(3_100);
		await done;
		expect(targetsWritten(control)).toEqual([0]);
		expect(trainer.status).toBe('disconnected');
	});

	// connect() on an instance that already holds a device (#1851) attaches
	// again without a second chooser, and a drop after it still schedules
	// exactly one reattach.
	it('keeps its device and its one listener across a second connect', async () => {
		const device = new FakeDevice();
		let choosers = 0;
		vi.stubGlobal('navigator', {
			bluetooth: {
				requestDevice: async () => {
					choosers++;
					return device;
				},
			},
		});
		const trainer = new FtmsTrainer();
		await trainer.connect();
		device.drop();
		await trainer.connect();
		expect(choosers).toBe(1);
		const attached = device.connects;
		device.drop();
		await vi.advanceTimersByTimeAsync(1_100);
		expect(device.connects).toBe(attached + 1);
	});

	it('reattaches at once after a dropout, and every few seconds while the trainer is gone', async () => {
		const { trainer, device } = await paired();
		const connect = device.gatt.connect;
		let away = true;
		device.gatt.connect = () =>
			away ? Promise.reject(new Error('out of range')) : connect();
		const before = device.connects;
		device.drop();
		await vi.advanceTimersByTimeAsync(0);
		// Tried at once: the attempt itself failed, out of range.
		expect(trainer.status).toBe('connecting');
		// A minute away: 0, 1, 2, then every 5 s, never a half-minute wait.
		away = true;
		const tried: number[] = [];
		device.gatt.connect = () => {
			tried.push(Date.now());
			return away ? Promise.reject(new Error('out of range')) : connect();
		};
		await vi.advanceTimersByTimeAsync(60_000);
		const gaps = tried.slice(1).map((t, i) => t - tried[i]);
		expect(Math.max(...gaps)).toBeLessThanOrEqual(5_000);
		// Back in range: the next try has it, at most five seconds on.
		away = false;
		await vi.advanceTimersByTimeAsync(5_000);
		expect(trainer.status).toBe('connected');
		expect(device.connects).toBeGreaterThan(before);
		// Up again, the next dropout starts at once again.
		const up = device.connects;
		device.drop();
		await vi.advanceTimersByTimeAsync(0);
		expect(device.connects).toBe(up + 1);
		expect(trainer.status).toBe('connected');
	});

	// A link that opens and dies again mid-attach fired a second dropout while
	// the first one's attach was still failing: two retry loops, then twice
	// the tries, each new attach cutting the other's link.
	it('runs one reattach loop when the link drops again mid-attach', async () => {
		const { trainer, device } = await paired();
		const connect = device.gatt.connect;
		let away = false;
		const tried: number[] = [];
		device.gatt.connect = async () => {
			tried.push(Date.now());
			if (away) throw new Error('out of range');
			await connect();
			// Open for a moment: the browser reports the drop, and the next
			// GATT call fails on the dead link.
			away = true;
			device.drop();
			return {
				getPrimaryService: () =>
					Promise.reject(new Error('GATT Server is disconnected')),
			};
		};
		const start = Date.now();
		device.drop();
		await vi.advanceTimersByTimeAsync(13_000);
		// One loop's waits: at once, then 1, 2 and 5 s.
		expect(tried.map((t) => t - start)).toEqual([0, 1000, 3000, 8000, 13000]);
		expect(trainer.status).toBe('connecting');
		// Back in range, it still gets there.
		away = false;
		device.gatt.connect = connect;
		await vi.advanceTimersByTimeAsync(5_000);
		expect(trainer.status).toBe('connected');
	});

	it('runs the next queued write after one has failed', async () => {
		// The issue's reduction: with target-200 failing, 250 and 300 never reached
		// the trainer again for the rest of the session. Written one at a time,
		// because a burst of targets now collapses to the newest (#790) — which
		// would hide the poisoned tail rather than prove it gone.
		const { trainer, control } = await paired();
		control.answer = (f) => (targetWatts(f) === 200 ? 'fail' : 'ack');

		await expect(trainer.setTargetPower(200)).rejects.toThrow();
		await trainer.setTargetPower(250);
		await trainer.setTargetPower(300);
		expect(targetsWritten(control)).toEqual([200, 250, 300]);
	});

	it('still rejects for the caller of the failing write', async () => {
		const { trainer, control } = await paired();
		control.answer = () => 'fail';
		await expect(trainer.setTargetPower(200)).rejects.toThrow(
			'GATT operation failed',
		);
	});

	it('reports a failed write, since most callers void the promise', async () => {
		const { trainer, control } = await paired();
		control.answer = () => 'fail';
		await expect(trainer.setTargetPower(200)).rejects.toThrow();
		expect(logged).toHaveBeenCalledWith(
			'[ftms] control-point write failed',
			expect.anything(),
		);
	});

	it('keeps ERG alive after a control-point timeout', async () => {
		const { trainer, control } = await paired();
		control.answer = (f) => (targetWatts(f) === 200 ? 'silent' : 'ack');

		const stalled = trainer.setTargetPower(200);
		const timedOut = expect(stalled).rejects.toThrow('timed out');
		await vi.advanceTimersByTimeAsync(3000);
		await timedOut;

		await trainer.setTargetPower(300);
		expect(targetsWritten(control)).toEqual([200, 300]);
	});

	it('reattaches all the way to connected after a dropout', async () => {
		const { trainer, device, control } = await paired();
		// A write is in flight when the link dies: its rejection used to poison the
		// queue, so the reattach's request-control write could never succeed and
		// the backoff climbed to its 30 s ceiling forever.
		control.answer = (f) => (f[0] === 0x05 ? 'silent' : 'ack');
		const stalled = trainer.setTargetPower(200);
		const dropped = expect(stalled).rejects.toThrow('disconnected');
		await vi.advanceTimersByTimeAsync(0); // let the write reach the device

		device.drop();
		await dropped;
		expect(trainer.status).toBe('connecting');
		expect(logged).toHaveBeenCalledWith(LINK_LOST);

		await vi.advanceTimersByTimeAsync(1000);
		expect(trainer.status).toBe('connected');
		expect(device.connects).toBe(2);
	});

	it('does not stack characteristic listeners across reattaches', async () => {
		const { trainer, device } = await paired();
		const samples: number[] = [];
		trainer.onSample((s) => samples.push(s.watts));

		device.drop();
		await vi.advanceTimersByTimeAsync(1000);

		// flags 0x0041: no speed, instantaneous power — one frame, one sample.
		device.bikeData.notify(Uint8Array.of(0x41, 0x00, 0xfa, 0x00));
		expect(samples).toEqual([250]);
	});

	it('merges a frame split across notifications and emits on the one with power', async () => {
		// #1849: cadence in the first frame (speed present, bit 0 clear), power
		// in the continuation (More Data set). One sample, with both.
		const { trainer, device } = await paired();
		const samples: { watts: number; cadence: number }[] = [];
		trainer.onSample((s) =>
			samples.push({ watts: s.watts, cadence: s.cadence }),
		);

		// flags 0x0004: speed 0.00 km/h, cadence 180 half-rpm = 90 rpm.
		device.bikeData.notify(Uint8Array.of(0x04, 0x00, 0x00, 0x00, 0xb4, 0x00));
		expect(samples).toEqual([]);
		// flags 0x0041: no speed, instantaneous power 250 W.
		device.bikeData.notify(Uint8Array.of(0x41, 0x00, 0xfa, 0x00));
		expect(samples).toEqual([{ watts: 250, cadence: 90 }]);
	});

	// #3377: the bytes as sent, so a captured Kickr frame can be pinned here.
	it('keeps the notifications each sample was read from, as hex', async () => {
		const { trainer, device } = await paired();
		const raw: string[][] = [];
		trainer.onSample(() => raw.push(trainer.lastRaw));

		device.bikeData.notify(Uint8Array.of(0x04, 0x00, 0x00, 0x00, 0xb4, 0x00));
		expect(trainer.pendingRaw).toEqual(['04 00 00 00 b4 00']);
		device.bikeData.notify(Uint8Array.of(0x41, 0x00, 0xfa, 0x00));
		expect(raw).toEqual([['04 00 00 00 b4 00', '41 00 fa 00']]);
		expect(trainer.pendingRaw).toEqual([]);

		device.bikeData.notify(Uint8Array.of(0x41, 0x00, 0x2c, 0x01));
		expect(raw.at(-1)).toEqual(['41 00 2c 01']);
	});

	it('stamps heart rate with the frame that carried it, not the one with power (#3517)', async () => {
		const { trainer, device } = await paired();
		const samples: TrainerSample[] = [];
		trainer.onSample((s) => samples.push(s));

		// flags 0x0200: speed 0.00 km/h, heart rate 140 — no power, no sample.
		device.bikeData.notify(Uint8Array.of(0x00, 0x02, 0x00, 0x00, 0x8c));
		const measured = Date.now();
		await vi.advanceTimersByTimeAsync(4000);
		// flags 0x0041: power only. The unit has stopped relaying heart rate.
		device.bikeData.notify(Uint8Array.of(0x41, 0x00, 0xfa, 0x00));
		expect(samples.at(-1)).toMatchObject({
			heartRate: 140,
			heartRateAt: measured,
		});
		expect(samples.at(-1)!.at - measured).toBe(4000);
	});

	it("carries a Kickr Core's speed in m/s, and none from a frame without it", async () => {
		// The Kickr Core of the #10 session (2026-08-29) read 78 W, 40 rpm and
		// 15.03 km/h in one Indoor Bike Data notification. Re-encoded from
		// those logged values — the session's log kept parsed fields, not the
		// bytes: flags 0x0044 (speed, cadence, power), 1503 × 0.01 km/h,
		// 80 half-rpm, 78 W.
		const { trainer, device } = await paired();
		const samples: TrainerSample[] = [];
		trainer.onSample((s) => samples.push(s));
		device.bikeData.notify(
			Uint8Array.of(0x44, 0x00, 0xdf, 0x05, 0x50, 0x00, 0x4e, 0x00),
		);
		expect(samples[0]).toMatchObject({ watts: 78, cadence: 40 });
		expect(samples[0].speedMps).toBeCloseTo(15.03 / 3.6, 6);

		const quiet = new FtmsTrainer();
		const other = new FakeDevice();
		vi.stubGlobal('navigator', {
			bluetooth: { requestDevice: async () => other },
		});
		await quiet.connect();
		const unsped: TrainerSample[] = [];
		quiet.onSample((s) => unsped.push(s));
		// flags 0x0041: More Data set, so no speed field — power only.
		other.bikeData.notify(Uint8Array.of(0x41, 0x00, 0xfa, 0x00));
		expect(unsped[0].speedMps).toBeUndefined();
	});

	it('ignores a late indication for an op that already timed out', async () => {
		// #1850: A times out, B is written, A's indication arrives — B stays
		// pending until its own answer.
		const { trainer, control } = await paired();
		control.answer = () => 'silent';
		// Caught before the clock moves: a rejection with no handler at the
		// moment it lands is an unhandled error to vitest, whatever awaits later.
		const a = trainer.setTargetPower(200).catch((e: Error) => e);
		await vi.advanceTimersByTimeAsync(3_100);
		expect(await a).toMatchObject({ message: /timed out/ });
		// A different op than A's, so the match is on the op and not on luck.
		let settled = false;
		const b = trainer
			.setSimulation({ gradePct: 2 })
			.then(() => (settled = true));
		await vi.advanceTimersByTimeAsync(0);
		control.indicate(0x05);
		await vi.advanceTimersByTimeAsync(0);
		expect(settled).toBe(false);
		control.indicate(0x11);
		await b;
		expect(settled).toBe(true);
	});

	it('leaves no link open when Forget lands mid-attach', async () => {
		// #1852: the reattach's GATT connect resolves after disconnect() ran.
		const { trainer, device } = await paired();
		const connect = device.gatt.connect;
		let open!: () => void;
		device.gatt.connect = () =>
			new Promise((resolve) => {
				open = () => resolve(connect());
			});
		device.drop();
		await vi.advanceTimersByTimeAsync(1_000);
		await trainer.disconnect();
		let dropped = 0;
		device.gatt.disconnect = () => dropped++;
		open();
		await vi.advanceTimersByTimeAsync(10);
		expect(trainer.status).toBe('disconnected');
		expect(dropped).toBeGreaterThan(0);
	});

	it('serializes writes behind the indication of the one before', async () => {
		const { trainer, control } = await paired();
		control.answer = () => 'silent';

		const first = trainer.setTargetPower(200);
		await vi.advanceTimersByTimeAsync(0);
		expect(targetsWritten(control)).toEqual([200]);

		// Queued while the first is still waiting for its indication.
		void trainer.setTargetPower(250).catch(() => {});
		await vi.advanceTimersByTimeAsync(0);
		expect(targetsWritten(control)).toEqual([200]);

		control.indicate(0x05);
		await first;
		await vi.advanceTimersByTimeAsync(0);
		expect(targetsWritten(control)).toEqual([200, 250]);
	});

	it('collapses a burst of targets to the newest', async () => {
		const { trainer, control } = await paired();
		const writes = [200, 250, 300].map((w) => trainer.setTargetPower(w));
		await Promise.all(writes);
		// Superseded writes resolve for their caller — they were obsolete, not
		// broken, and ride.svelte.ts voids the promise either way.
		expect(targetsWritten(control)).toEqual([300]);
	});

	it('puts a release in front of the targets it obsoletes', async () => {
		// The issue's scenario: slow acknowledgements, solo ticks piling targets
		// on, and then Stop. The release used to queue behind every one of them.
		const { trainer, control } = await paired();
		control.answer = (f) => (targetWatts(f) === 200 ? 'silent' : 'ack');

		const stalled = trainer.setTargetPower(200);
		await vi.advanceTimersByTimeAsync(0);
		for (const watts of [210, 220, 230])
			void trainer.setTargetPower(watts).catch(() => {});
		const release = trainer.setTargetPower(0);

		control.indicate(0x05);
		await stalled;
		await release;
		expect(targetsWritten(control)).toEqual([200, 0]);
	});

	const op = (f: Uint8Array) => f[0];
	/** Refuse the next `times` targets as "Control Not Permitted"; the rest are taken. */
	function refuseTargets(control: FakeCharacteristic, times: number) {
		control.answer = (f) => {
			if (f[0] !== 0x05 || times-- <= 0) return 'ack';
			control.indicate(0x05, 0x05);
			return 'silent';
		};
	}

	it('asks for control once and sends the target again when it is refused for want of it', async () => {
		const { trainer, control } = await paired();
		control.writes = [];
		refuseTargets(control, 1);
		await trainer.setTargetPower(280);
		expect(control.writes.map(op)).toEqual([0x05, 0x00, 0x05]);
		expect(targetsWritten(control)).toEqual([280, 280]);
	});

	it('tries once, not round and round, when control stays refused', async () => {
		const { trainer, control } = await paired();
		control.writes = [];
		refuseTargets(control, Infinity);
		await expect(trainer.setTargetPower(280)).rejects.toThrow('0x5');
		await vi.advanceTimersByTimeAsync(60_000);
		expect(control.writes.map(op)).toEqual([0x05, 0x00, 0x05]);
	});

	it('sends the latest target or road again after control is lost (0xFF)', async () => {
		const { trainer, device, control } = await paired();
		await trainer.setTargetPower(250);
		control.writes = [];
		device.machineStatus.notify(Uint8Array.of(0xff));
		await vi.advanceTimersByTimeAsync(0);
		expect(control.writes.map(op)).toEqual([0x00, 0x05]);
		expect(targetsWritten(control)).toEqual([250]);

		await trainer.setSimulation({ gradePct: 4 });
		control.writes = [];
		device.machineStatus.notify(Uint8Array.of(0xff));
		await vi.advanceTimersByTimeAsync(0);
		expect(control.writes.map((f) => [...f])).toEqual([
			[0x00],
			[...new Uint8Array(encodeSimulation({ gradePct: 4 }))],
		]);
	});

	it('takes a 0xFF and the 0x05 beside it as one loss', async () => {
		const { trainer, device, control } = await paired();
		control.writes = [];
		control.answer = (f) => (f[0] === 0x05 ? 'silent' : 'ack');
		const asked = trainer.setTargetPower(250);
		await vi.advanceTimersByTimeAsync(0);
		device.machineStatus.notify(Uint8Array.of(0xff));
		control.answer = () => 'ack';
		control.indicate(0x05, 0x05);
		await asked;
		await vi.advanceTimersByTimeAsync(0);
		expect(control.writes.map(op)).toEqual([0x05, 0x00, 0x05]);
	});

	it('sends a target asked for while control comes back, and not the old one', async () => {
		const { trainer, device, control } = await paired();
		await trainer.setTargetPower(250);
		control.writes = [];
		control.answer = (f) => (f[0] === 0x00 ? 'silent' : 'ack');
		device.machineStatus.notify(Uint8Array.of(0xff));
		await vi.advanceTimersByTimeAsync(0);
		const next = trainer.setTargetPower(150);
		control.indicate(0x00);
		await next;
		await vi.advanceTimersByTimeAsync(0);
		expect(targetsWritten(control)).toEqual([150]);
	});

	// It went out behind an ask for control already made, so nothing says it
	// again from here: read as taken, it would never be retried.
	it('reports a target refused right after control was asked for', async () => {
		const { trainer, device, control } = await paired();
		await trainer.setTargetPower(250);
		control.writes = [];
		control.answer = (f) => (f[0] === 0x00 ? 'silent' : 'ack');
		device.machineStatus.notify(Uint8Array.of(0xff));
		await vi.advanceTimersByTimeAsync(0);
		const next = trainer.setTargetPower(150);
		const refused = expect(next).rejects.toThrow('0x5');
		refuseTargets(control, 1);
		control.indicate(0x00);
		await refused;
		expect(control.writes.map(op)).toEqual([0x00, 0x05]);
	});

	// Another of the rider's screens drives (#1853): its target is on the
	// trainer, and this one's must not land over it.
	it('sends no target of its own after control is lost once it stands down', async () => {
		const { trainer, device, control } = await paired();
		await trainer.setTargetPower(250);
		trainer.standDown();
		control.writes = [];
		device.machineStatus.notify(Uint8Array.of(0xff));
		await vi.advanceTimersByTimeAsync(0);
		expect(control.writes.map(op)).toEqual([0x00]);
	});

	it('does not take control back for the release as it lets go', async () => {
		const { trainer, control } = await paired();
		await trainer.setTargetPower(250);
		control.writes = [];
		refuseTargets(control, 1);
		await trainer.disconnect();
		expect(control.writes.map(op)).toEqual([0x05]);
		expect(trainer.status).toBe('disconnected');
	});

	it('drops targets queued against the previous connection', async () => {
		const { trainer, device, control } = await paired();
		control.answer = (f) => (f[0] === 0x05 ? 'silent' : 'ack');

		const stalled = trainer.setTargetPower(200);
		const dropped = expect(stalled).rejects.toThrow('disconnected');
		await vi.advanceTimersByTimeAsync(0);
		// Behind the in-flight write when the link dies: addressed to a control
		// grant that no longer exists by the time the queue reaches them.
		void trainer.setTargetPower(250).catch(() => {});
		void trainer.setTargetPower(300).catch(() => {});

		device.drop();
		await dropped;
		await vi.advanceTimersByTimeAsync(1000);
		expect(trainer.status).toBe('connected');
		expect(targetsWritten(control)).toEqual([200]);
	});

	// One hung GATT connect was the last one: the loop waited on it for ever.
	it('gives up an attempt that never answers, and gets through on a later one', async () => {
		const { trainer, device } = await paired();
		const connect = device.gatt.connect;
		let hung = 0;
		device.gatt.connect = () => {
			hung++;
			return new Promise(() => {});
		};
		device.drop();
		await vi.advanceTimersByTimeAsync(ATTEMPT_MS - 1);
		expect(hung).toBe(1);
		device.gatt.connect = connect;
		await vi.advanceTimersByTimeAsync(1_001);
		expect(trainer.status).toBe('connected');
	});

	it('does not hang up on a trainer that answers late in an attempt', async () => {
		const { trainer, device } = await paired();
		const connect = device.gatt.connect;
		const after = (ms: number) =>
			new Promise<void>((resolve) => setTimeout(resolve, ms));
		// Back after 18 s, and 4 s more to set up.
		device.gatt.connect = async () => {
			await after(18_000);
			const server = await connect();
			return {
				getPrimaryService: async (uuid: number) => {
					await after(4_000);
					return server.getPrimaryService(uuid);
				},
			};
		};
		const hungUp = vi.spyOn(device.gatt, 'disconnect');
		device.drop();
		await vi.advanceTimersByTimeAsync(22_000);
		expect(trainer.status).toBe('connected');
		expect(hungUp).not.toHaveBeenCalled();
	});

	it('lets an attempt it gave up finish late without touching the newer link', async () => {
		const { trainer, device, control } = await paired();
		const connect = device.gatt.connect;
		let late!: () => void;
		device.gatt.connect = () =>
			new Promise((resolve) => (late = () => resolve(connect())));
		device.drop();
		await vi.advanceTimersByTimeAsync(ATTEMPT_MS - 1);
		device.gatt.connect = connect;
		await vi.advanceTimersByTimeAsync(1_001);
		expect(trainer.status).toBe('connected');

		const hungUp = vi.spyOn(device.gatt, 'disconnect');
		const said: string[] = [];
		trainer.onStatus((s) => said.push(s));
		control.writes = [];
		late();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(hungUp).not.toHaveBeenCalled();
		expect(said).toEqual([]);
		expect(control.writes).toEqual([]);
	});

	// A start pressed while the loop's own attempt hangs attaches beside it.
	it('does not hang up on a link that came up beside a hung attempt', async () => {
		const { trainer, device } = await paired();
		const connect = device.gatt.connect;
		device.gatt.connect = () => new Promise(() => {});
		device.drop();
		await vi.advanceTimersByTimeAsync(5_000);
		device.gatt.connect = connect;
		await trainer.connect();
		const hungUp = vi.spyOn(device.gatt, 'disconnect');
		await vi.advanceTimersByTimeAsync(60_000);
		expect(hungUp).not.toHaveBeenCalled();
		expect(trainer.status).toBe('connected');
	});

	it('does not call a start failed when the loop got the link back meanwhile', async () => {
		const { trainer, device } = await paired();
		const connect = device.gatt.connect;
		device.gatt.connect = () => new Promise(() => {});
		device.drop();
		await vi.advanceTimersByTimeAsync(5_000);
		const started = expect(trainer.connect()).resolves.toBeUndefined();
		device.gatt.connect = connect;
		// The loop's hung attempt is given up at 20 s, the start's at 25 s.
		await vi.advanceTimersByTimeAsync(17_000);
		expect(trainer.status).toBe('connected');
		await vi.advanceTimersByTimeAsync(ATTEMPT_MS);
		await started;
		expect(trainer.status).toBe('connected');
	});

	describe('the same unit paired again', () => {
		/** A trainer riding at 250 W, and a second instance about to pick its unit. */
		async function again() {
			const first = await paired();
			await first.trainer.setTargetPower(250);
			const next = new FtmsTrainer();
			const said: string[] = [];
			next.onStatus((s) => said.push(s));
			const hungUp = vi.spyOn(first.device.gatt, 'disconnect');
			return { ...first, next, said, hungUp };
		}

		it('hands the link over: no drop, no 0 W, and one trainer on it', async () => {
			const { trainer, next, device, control, said, hungUp } = await again();
			await next.connect();
			control.writes = [];
			await next.setTargetPower(260);
			await trainer.disconnect(next);
			await vi.advanceTimersByTimeAsync(60_000);
			expect(hungUp).not.toHaveBeenCalled();
			expect(said).toEqual(['connecting', 'connected']);
			expect(targetsWritten(control)).toEqual([260]);
			expect(trainer.status).toBe('disconnected');

			// The next dropout is the new one's alone.
			const before = device.connects;
			device.drop();
			await vi.advanceTimersByTimeAsync(60_000);
			expect(device.connects).toBe(before + 1);
			expect(next.status).toBe('connected');
			// And letting go of it does hang up.
			await next.disconnect();
			expect(targetsWritten(control).at(-1)).toBe(0);
			expect(hungUp).toHaveBeenCalledTimes(1);
		});

		it('drops what the old one still had queued', async () => {
			const { trainer, next, control } = await again();
			await next.connect();
			control.writes = [];
			control.answer = () => 'silent';
			void trainer.setTargetPower(200);
			await vi.advanceTimersByTimeAsync(0);
			void trainer.setTargetPower(210);
			await trainer.disconnect(next);
			control.answer = () => 'ack';
			await next.setTargetPower(260);
			await vi.advanceTimersByTimeAsync(5_000);
			expect(targetsWritten(control)).toEqual([200, 260]);
		});

		it('leaves the link alone when the old one was still attaching', async () => {
			const { trainer, next, device, said, hungUp } = await again();
			const connect = device.gatt.connect;
			let late!: () => void;
			device.gatt.connect = () =>
				new Promise((resolve) => (late = () => resolve(connect())));
			device.drop();
			await vi.advanceTimersByTimeAsync(0);
			device.gatt.connect = connect;
			await next.connect();
			await trainer.disconnect(next);
			late();
			await vi.advanceTimersByTimeAsync(60_000);
			expect(hungUp).not.toHaveBeenCalled();
			expect(said).toEqual(['connecting', 'connected']);
		});

		it('gives the unit back to the trainer the ride is on when it fails', async () => {
			const { trainer, next, device } = await again();
			const connect = device.gatt.connect;
			device.gatt.connect = () => new Promise(() => {});
			device.drop();
			const failed = expect(next.connect()).rejects.toThrow('No answer');
			await vi.advanceTimersByTimeAsync(ATTEMPT_MS);
			await failed;
			device.gatt.connect = connect;
			await vi.advanceTimersByTimeAsync(5_000);
			expect(trainer.status).toBe('connected');
			// The failed one is nobody's: it must not come back beside it.
			const before = device.connects;
			device.drop();
			await vi.advanceTimersByTimeAsync(60_000);
			expect(device.connects).toBe(before + 1);
			expect(next.status).toBe('disconnected');
		});

		it('frees the unit when the ride ended while it was being paired', async () => {
			const { trainer, next, device, control, hungUp } = await again();
			const connect = device.gatt.connect;
			let open!: () => void;
			device.gatt.connect = () =>
				new Promise((resolve) => (open = () => resolve(connect())));
			const pairing = next.connect();
			await vi.advanceTimersByTimeAsync(0);
			await trainer.disconnect();
			expect(targetsWritten(control).at(-1)).toBe(0);
			expect(hungUp).not.toHaveBeenCalled();
			open();
			await pairing;
			await next.disconnect();
			expect(hungUp).toHaveBeenCalledTimes(1);
		});

		it('still lets the old one go when another unit was picked', async () => {
			const { trainer, next, control, hungUp } = await again();
			const other = new FakeDevice();
			vi.stubGlobal('navigator', {
				bluetooth: { requestDevice: async () => other },
			});
			await next.connect();
			await trainer.disconnect(next);
			expect(targetsWritten(control)).toEqual([250, 0]);
			expect(hungUp).toHaveBeenCalledTimes(1);
			expect(next.status).toBe('connected');
		});
	});
});
