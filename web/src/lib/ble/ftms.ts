import { letGo, onBluetoothLost, requestDevice, untilLost } from './bluetooth';
import { createReattach } from './reattach';
import { capped, hangUp, leaveLink, linkHolder, takeLink } from './link';
import { CPS_SERVICE } from './cyclingpower';
import { createPlausible } from './plausible';
import { begin, endAfterFlush } from '#lib/perf/trace.ts';
import {
	resolveSim,
	type ControlMode,
	type SimParams,
	type Trainer,
	type TrainerSample,
	type TrainerStatus,
} from './trainer';

/**
 * FTMS trainer driver (Kickr Core and every other post-2021 conformant unit).
 *
 * Protocol facts and the parsing traps come from docs/RESEARCH.md §1 and §11 —
 * read those before changing the parser, several of them are counter-intuitive.
 */
const FTMS_SERVICE = 0x1826;
const INDOOR_BIKE_DATA = 0x2ad2;
const CONTROL_POINT = 0x2ad9;
const SUPPORTED_POWER_RANGE = 0x2ad8;
const MACHINE_STATUS = 0x2ada;

const OP_REQUEST_CONTROL = 0x00;
const OP_SET_TARGET_POWER = 0x05;
const OP_SET_SIMULATION = 0x11;
const OP_SET_WHEEL_CIRCUMFERENCE = 0x12;
const OP_RESPONSE = 0x80;
const RESULT_SUCCESS = 0x01;
const RESULT_CONTROL_NOT_PERMITTED = 0x05;
/** Fitness Machine Status: control permission lost — we have to ask again. */
const STATUS_CONTROL_LOST = 0xff;
/** A unit that has not indicated by now is not going to; give the queue back. */
const CONTROL_POINT_TIMEOUT_MS = 3000;

export interface PowerRange {
	minWatts: number;
	maxWatts: number;
	incrementWatts: number;
}

/**
 * When the range characteristic is missing or malformed. 3000 W matches the
 * bound the server already puts on rider metrics — effectively no clamp, while
 * still refusing numbers no trainer on earth accepts.
 */
export const DEFAULT_POWER_RANGE: PowerRange = {
	minWatts: 0,
	maxWatts: 3000,
	incrementWatts: 1,
};

/**
 * Parse Supported Power Range (0x2AD8): sint16 min, sint16 max, uint16 increment.
 *
 * Defensive about width because the Kickr Core taught us to be (#59): its CPS
 * Feature characteristic returns 2 bytes where the spec says 4, so no capability
 * read gets to assume its advertised length. A short or nonsensical value falls
 * back to the default rather than clamping every target to garbage.
 */
export function parsePowerRange(view: DataView): PowerRange {
	if (view.byteLength < 6) return DEFAULT_POWER_RANGE;
	const range: PowerRange = {
		minWatts: view.getInt16(0, true),
		maxWatts: view.getInt16(2, true),
		incrementWatts: view.getUint16(4, true) || 1,
	};
	if (range.maxWatts <= range.minWatts) return DEFAULT_POWER_RANGE;
	return range;
}

/**
 * Clamp an ERG target to what the trainer advertises. A target outside the range
 * is rejected at the control point, and our writes serialize behind the 0x80
 * indication — so an unclamped target is not a wrong number, it is a stall on a
 * ride-critical path. Also rounds onto the trainer's increment grid.
 */
export function clampTarget(watts: number, range: PowerRange): number {
	const stepped =
		Math.round(watts / range.incrementWatts) * range.incrementWatts;
	return Math.min(range.maxWatts, Math.max(range.minWatts, stepped));
}

/** A notification's bytes as sent, space-separated hex. */
function toHex(view: DataView): string {
	return Array.from(
		new Uint8Array(view.buffer, view.byteOffset, view.byteLength),
		(byte) => byte.toString(16).padStart(2, '0'),
	).join(' ');
}

/** Round onto a field's integer grid and clamp to its width. */
function toField(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Indoor Bike Simulation Parameters (op 0x11), each field at its FTMS
 * resolution and clamped to its width: wind SINT16 at 0.001 m/s, grade
 * SINT16 at 0.01 %, Crr UINT8 at 0.0001, Cw UINT8 at 0.01 kg/m — so Crr tops
 * out at 0.0255 and Cw at 2.55 kg/m.
 */
export function encodeSimulation(road: SimParams): ArrayBuffer {
	const { gradePct, crr, cw, windMps } = resolveSim(road);
	const payload = new DataView(new ArrayBuffer(7));
	payload.setUint8(0, OP_SET_SIMULATION);
	payload.setInt16(1, toField(windMps * 1000, -0x8000, 0x7fff), true);
	payload.setInt16(3, toField(gradePct * 100, -0x8000, 0x7fff), true);
	payload.setUint8(5, toField(crr * 10000, 0, 0xff));
	payload.setUint8(6, toField(cw * 100, 0, 0xff));
	return payload.buffer;
}

/**
 * Set Wheel Circumference (op 0x12): UINT16 at 0.1 mm. Only the Gears
 * probe sends it (#3331, P5). FTMS says nothing of what it changes, and on a
 * Kickr it moves the speed and distance reported (#3351), so no ride does.
 */
export function encodeWheelCircumference(mm: number): ArrayBuffer {
	const payload = new DataView(new ArrayBuffer(3));
	payload.setUint8(0, OP_SET_WHEEL_CIRCUMFERENCE);
	payload.setUint16(1, toField(mm * 10, 0, 0xffff), true);
	return payload.buffer;
}

export interface IndoorBikeData {
	watts?: number;
	cadence?: number;
	speedKph?: number;
	heartRate?: number;
}

/**
 * Parse Indoor Bike Data (0x2AD2).
 *
 * Two traps, both from RESEARCH.md §11:
 *  - bit 0 is INVERTED: More Data = 0 means instantaneous speed IS present.
 *  - the spec's Table 4.10 prints bit 2 inverted as well, but that is a known
 *    spec typo — real trainers set bit 2 = 1 when cadence is included.
 * Exported for unit tests: this is the one function worth pinning down.
 */
export function parseIndoorBikeData(view: DataView): IndoorBikeData {
	const flags = view.getUint16(0, true);
	let offset = 2;
	const out: IndoorBikeData = {};

	if (!(flags & 0x0001)) {
		out.speedKph = view.getUint16(offset, true) * 0.01;
		offset += 2;
	}
	if (flags & 0x0002) offset += 2; // average speed
	if (flags & 0x0004) {
		out.cadence = view.getUint16(offset, true) * 0.5; // half-rpm resolution
		offset += 2;
	}
	if (flags & 0x0008) offset += 2; // average cadence
	if (flags & 0x0010) offset += 3; // total distance, uint24
	if (flags & 0x0020) offset += 2; // resistance level
	if (flags & 0x0040) {
		out.watts = view.getInt16(offset, true);
		offset += 2;
	}
	if (flags & 0x0080) offset += 2; // average power
	if (flags & 0x0100) offset += 5; // energy trio
	if (flags & 0x0200) {
		out.heartRate = view.getUint8(offset);
		offset += 1;
	}
	return out;
}

/** The trainer answered, and not with success. */
class OpRejected extends Error {
	constructor(readonly result: number) {
		super(`FTMS op rejected, result 0x${result.toString(16)}`);
	}
}

export class FtmsTrainer implements Trainer {
	name = 'FTMS trainer';

	#status: TrainerStatus = 'disconnected';
	#mode: ControlMode = 'erg';
	#device?: BluetoothDevice;
	#control?: BluetoothRemoteGATTCharacteristic;

	#sampleCbs = new Set<(s: TrainerSample) => void>();
	#logCbs = new Set<(text: string, ms?: number) => void>();
	/** Latest full frame, including fields the Trainer interface does not carry. */
	lastFrame: IndoorBikeData = {};
	#heartRateAt?: number;
	/**
	 * Raw Indoor Bike Data notifications seen, and how many carried instantaneous
	 * power (#520). A unit that streams frames with no power field delivers no
	 * samples at all — indistinguishable from a silent one unless both are counted.
	 */
	frames = 0;
	poweredFrames = 0;
	/**
	 * The Indoor Bike Data notifications the latest sample was read from, as
	 * hex (#3377): one on most units, several on one that splits a frame
	 * (More Data, #1849). A captured set is how a parser test pins a real
	 * unit's flag layout rather than a re-encoded reading.
	 */
	lastRaw: string[] = [];
	/** Notifications since the last sample: all of them, on a unit that never sends power. */
	pendingRaw: string[] = [];
	#statusCbs = new Set<(s: TrainerStatus) => void>();

	/**
	 * A control-point write during an in-progress procedure is rejected at the ATT
	 * layer ("Procedure Already In Progress"), so every write waits for its 0x80
	 * indication before the next one starts (RESEARCH.md §1).
	 */
	#queue: Promise<void> = Promise.resolve();
	/**
	 * Target writes are absolutely superseded by later ones: nobody wants the
	 * watts from two seconds ago. Each carries the sequence it was queued with
	 * and is dropped at its turn if a newer one has been queued since, so a
	 * release — Stop, auto-pause, the spiral guard — waits for the procedure in
	 * flight and nothing else (#790). Serialization itself is untouched.
	 */
	#targetSeq = 0;
	/** The last target or road asked for, to say again once control is back. */
	#latest?: ArrayBuffer;
	/**
	 * The ask for control under way, and the target it says again: a 0xFF and
	 * the 0x05 beside it are one loss.
	 */
	#regaining?: { seq: number; done: Promise<void> };
	/**
	 * Bumped by every attach. A write queued against the previous connection is
	 * addressed to a control grant that no longer exists.
	 */
	#generation = 0;
	#pending?: {
		op: number;
		resolve: () => void;
		reject: (e: Error) => void;
		timer: number;
	};
	#range: PowerRange = DEFAULT_POWER_RANGE;
	/** Scopes one attach's characteristic listeners, so a reattach drops them. */
	#attachment?: AbortController;

	get status() {
		return this.#status;
	}
	get mode() {
		return this.#mode;
	}

	/** Set on rider-initiated disconnect, so the retry loop stands down. */
	#closed = false;
	#stopWatching?: () => void;
	/** One reattach loop at a time, on reattach.ts's waits. */
	#retry = createReattach(
		() => this.#attach(),
		() => this.#closed || this.#status === 'connected',
	);

	async connect(): Promise<void> {
		if (!navigator.bluetooth)
			throw new Error('This browser has no Web Bluetooth');
		this.#setStatus('connecting');
		this.#closed = false;

		// A device already granted is kept (#1851): connect() on an instance
		// that has one — a start pressed mid-reattach — used to open a second
		// chooser and add a second disconnect listener, doubling the reattach
		// chains on every drop after.
		if (this.#device) {
			this.#watch();
			takeLink(this.#device, FTMS_SERVICE, this);
			await untilLost(this.#attach());
			return;
		}
		// Web Bluetooth only exposes services declared up front.
		const device = (this.#device = await requestDevice({
			filters: [{ services: [FTMS_SERVICE] }],
			optionalServices: [FTMS_SERVICE, CPS_SERVICE],
		}));
		this.#watch();
		this.name = device.name ?? 'FTMS trainer';
		// Recovery is automatic (#37): the granted device persists in-page, so a
		// dropout re-attaches at once, then every few seconds (reattach.ts) — the rider is three meters away and
		// mid-interval, not at the keyboard. One listener per device, for life.
		device.addEventListener('gattserverdisconnected', () => {
			if (this.#device !== device) return;
			this.#settlePending(new Error('trainer disconnected'));
			// The control grant died with the link, so everything still queued
			// for it is addressed to nothing. Left to run, each stale write
			// spends its own control-point timeout before the reattach's
			// request-control write gets a turn (#790).
			this.#generation++;
			if (this.#closed) {
				this.#setStatus('disconnected');
				return;
			}
			// Into the ⚑'s report too (#2657): a gap in its ticks says samples
			// stopped, this says why.
			console.error('[ftms] trainer link lost — reattaching');
			this.#setStatus('connecting');
			this.#retry.schedule();
		});

		const before = linkHolder(device, FTMS_SERVICE);
		takeLink(device, FTMS_SERVICE, this);
		try {
			await untilLost(this.#attach());
		} catch (cause) {
			// Nobody holds a trainer that failed to pair, so it must not go on
			// reattaching. The one the ride is on gets its unit back, and tries on.
			this.#closed = true;
			if (
				before &&
				before.status !== 'disconnected' &&
				linkHolder(device, FTMS_SERVICE) === this
			)
				takeLink(device, FTMS_SERVICE, before);
			leaveLink(device, FTMS_SERVICE, this);
			this.#setStatus('disconnected');
			throw cause;
		}
	}

	/** Told when the page's Bluetooth is gone, from each connect to its disconnect. */
	#watch(): void {
		this.#stopWatching?.();
		this.#stopWatching = onBluetoothLost(() => this.#lost());
	}

	/**
	 * The browser gave up on this page's Bluetooth: the device cannot be
	 * reached again, so it is let go and the next connect() asks for it anew.
	 */
	#lost(): void {
		this.#closed = true;
		const device = this.#device;
		this.#device = undefined;
		this.#control = undefined;
		this.#latest = undefined;
		this.#attachment?.abort();
		this.#generation++;
		this.#settlePending(new Error('Bluetooth stopped on this page'));
		this.#setStatus('disconnected');
		letGo(device);
	}

	/**
	 * The unit is being paired again through another instance: two attaches at
	 * once refuse each other's writes, so this one waits for how that goes.
	 */
	#standsBy(): boolean {
		const holder = linkHolder(this.#device!, FTMS_SERVICE);
		return !!holder && holder !== this && holder.status === 'connecting';
	}

	async #attach(): Promise<void> {
		if (this.#standsBy()) return;
		if (!linkHolder(this.#device!, FTMS_SERVICE))
			takeLink(this.#device!, FTMS_SERVICE, this);
		// A reattach resolves the same characteristic objects again, so without
		// dropping the previous pass's listeners every retry stacks another copy
		// of each handler and one frame arrives as two samples, then three.
		this.#attachment?.abort();
		this.#generation++;
		const mine = (this.#attachment = new AbortController());
		await capped(
			(linked) => this.#open(mine.signal, linked),
			mine,
			() => hangUp(this.#device, FTMS_SERVICE, this),
		);
	}

	async #open(signal: AbortSignal, linked: () => void): Promise<void> {
		const device = this.#device!;
		const server = await device.gatt!.connect();
		// Given up as lost while the browser was only slow: the link it opened
		// late is nobody's.
		if (this.#device !== device) return letGo(device);
		linked();
		// Forget while the link was opening (#1852): the GATT connect resolves
		// after disconnect() ran, and announcing it would leave a link open
		// that nothing owns. Checked here and again before the announcement.
		if (this.#abandoned(signal)) return;
		const service = await server.getPrimaryService(FTMS_SERVICE);

		const bikeData = await service.getCharacteristic(INDOOR_BIKE_DATA);
		const plausible = createPlausible();
		await bikeData.startNotifications();
		bikeData.addEventListener(
			'characteristicvaluechanged',
			(event) => {
				const view = (event.target as BluetoothRemoteGATTCharacteristic).value;
				if (!view) return;
				// ponytail: the last 8 unpowered notifications, a few seconds of a
				// unit that never sends power (#520); enough to see its layout.
				this.pendingRaw = [...this.pendingRaw, toHex(view)].slice(-8);
				const data = parseIndoorBikeData(view);
				// A conformant unit may split Indoor Bike Data across notifications
				// (More Data, #1849): cadence in one frame, power in the next. Read
				// from the frame alone, cadence was 0 on every sample and the spiral
				// guard fell back to its power-collapse rule. Merged field by field,
				// the sample goes out on the frame that carries power, with cadence
				// and heart rate from the merged view.
				// ponytail: a field the unit stops reporting stays at its last value;
				// reset on the cycle's first frame (bit 0 clear) if that ever bites.
				// Heart rate carries the time it was last reported, so a relay that
				// stops goes stale in arbitration instead of holding (#3517).
				const now = Date.now();
				this.lastFrame = { ...this.lastFrame, ...data };
				if (data.heartRate !== undefined) this.#heartRateAt = now;
				this.frames += 1;
				if (data.watts === undefined) return;
				this.poweredFrames += 1;
				this.lastRaw = this.pendingRaw;
				this.pendingRaw = [];
				const merged = this.lastFrame;
				const numbers = plausible({
					watts: data.watts,
					cadence: Math.round(merged.cadence ?? 0),
					// Already parsed out of Indoor Bike Data; it used to stop here (#44).
					heartRate: merged.heartRate,
				});
				// `?perf` (#4541): the sample, everything it feeds and the HUD's update.
				endAfterFlush('trainer-sample', begin());
				for (const cb of this.#sampleCbs) {
					cb({
						...numbers,
						heartRateAt: this.#heartRateAt,
						speedMps:
							merged.speedKph === undefined ? undefined : merged.speedKph / 3.6,
						at: now,
					});
				}
			},
			{ signal },
		);

		const control = await service.getCharacteristic(CONTROL_POINT);
		if (this.#abandoned(signal)) return;
		this.#control = control;
		await this.#control.startNotifications();
		this.#control.addEventListener(
			'characteristicvaluechanged',
			(event) => {
				const view = (event.target as BluetoothRemoteGATTCharacteristic).value;
				if (!view || view.getUint8(0) !== OP_RESPONSE) return;
				// Matched to the op in flight (#1850): past the timeout the queue has
				// moved on, and the previous op's late indication must not settle
				// the next write's slot — a rejected target read as applied.
				// ponytail: two targets in a row share op 0x05 and cannot be told
				// apart; the indication carries no sequence.
				if (view.getUint8(1) !== this.#pending?.op) return;
				const result = view.getUint8(2);
				this.#settlePending(
					result === RESULT_SUCCESS ? undefined : new OpRejected(result),
				);
			},
			{ signal },
		);

		// Machine Status tells us when the trainer takes control back (0xFF).
		try {
			const status = await service.getCharacteristic(MACHINE_STATUS);
			await status.startNotifications();
			status.addEventListener(
				'characteristicvaluechanged',
				(event) => {
					const view = (event.target as BluetoothRemoteGATTCharacteristic)
						.value;
					if (view?.getUint8(0) === STATUS_CONTROL_LOST) {
						void this.#regain().catch(() => {}); // logged by the queue
					}
				},
				{ signal },
			);
		} catch {
			// Optional characteristic; a unit without it just cannot report lost control.
		}

		// Optional read; a unit without it just gets the permissive default.
		try {
			const rangeChar = await service.getCharacteristic(SUPPORTED_POWER_RANGE);
			this.#range = parsePowerRange(await rangeChar.readValue());
		} catch {
			this.#range = DEFAULT_POWER_RANGE;
		}

		if (this.#abandoned(signal)) return;
		// One grant covers every procedure until disconnect.
		await this.#write(Uint8Array.of(OP_REQUEST_CONTROL).buffer);
		if (this.#abandoned(signal)) return;
		this.#retry.reset();
		this.#setStatus('connected');
	}

	/**
	 * Nobody waits for this attach any more. A Forget that landed while it was
	 * in flight drops the link it opened; one given up or overtaken goes
	 * quietly, since the link is the next attach's by now.
	 */
	#abandoned(signal: AbortSignal): boolean {
		if (this.#closed) hangUp(this.#device, FTMS_SERVICE, this);
		return this.#closed || signal.aborted || this.#standsBy();
	}

	async disconnect(next?: Trainer): Promise<void> {
		this.#closed = true;
		this.#stopWatching?.();
		const handedOver =
			!!this.#device &&
			next instanceof FtmsTrainer &&
			next.#device === this.#device;
		// Hand the hardware back with no target (#1848). Every caller wrote
		// 0 W right before this, but a write sits on the queue for a later
		// microtask while gatt.disconnect() is synchronous — so the release
		// went to a dead characteristic and a Kickr kept the last target it
		// was told. The round trip is awaited here, indication or the 3 s
		// timeout, and a refusal is not a reason to keep the link.
		if (handedOver) {
			// What is still queued here would land over the next one's target.
			this.#generation++;
			this.#settlePending();
		} else if (this.#control && this.#status === 'connected') {
			const payload = new DataView(new ArrayBuffer(3));
			payload.setUint8(0, OP_SET_TARGET_POWER);
			payload.setInt16(1, 0, true);
			await this.#writeTarget(payload.buffer).catch(() => {});
		}
		if (this.#device) leaveLink(this.#device, FTMS_SERVICE, this);
		this.#attachment?.abort();
		this.#setStatus('disconnected');
	}

	async setTargetPower(watts: number): Promise<void> {
		const payload = new DataView(new ArrayBuffer(3));
		payload.setUint8(0, OP_SET_TARGET_POWER);
		payload.setInt16(1, clampTarget(Math.max(0, watts), this.#range), true);
		this.#mode = 'erg';
		await this.#writeTarget(payload.buffer);
	}

	async setSimulation(road: SimParams): Promise<void> {
		this.#mode = 'sim';
		await this.#writeTarget(encodeSimulation(road));
	}

	/** Not a target: nothing later supersedes it in the queue. */
	async setWheelCircumference(mm: number): Promise<void> {
		await this.#write(encodeWheelCircumference(mm));
	}

	onSample(cb: (s: TrainerSample) => void): () => void {
		this.#sampleCbs.add(cb);
		return () => this.#sampleCbs.delete(cb);
	}

	/** Instrumentation for the hardware session: every control-point round trip. */
	onLog(cb: (text: string, ms?: number) => void): () => void {
		this.#logCbs.add(cb);
		return () => this.#logCbs.delete(cb);
	}

	onStatus(cb: (s: TrainerStatus) => void): () => void {
		this.#statusCbs.add(cb);
		return () => this.#statusCbs.delete(cb);
	}

	/**
	 * Serialised: each write resolves only once its indication lands.
	 *
	 * The promise the queue keeps is deliberately NOT the one the caller gets. A
	 * rejected promise's `.then(cb)` never runs `cb` and stays rejected, so
	 * chaining the next write onto a failed one poisons the tail for the rest of
	 * the session: after a single timeout no ERG target ever reaches the trainer
	 * again, and a dropout can never re-grant control (#518). So the tail only
	 * ever carries a caught, always-settling promise, while the rejection goes to
	 * the caller alone. Do not collapse these two back into one.
	 */
	#write(bytes: ArrayBuffer, wanted?: () => boolean): Promise<void> {
		const generation = this.#generation;
		const run = this.#queue.then(() => {
			// Checked at the head of the queue, not when it was appended: what
			// makes a write obsolete happens while it waits.
			if (generation !== this.#generation || wanted?.() === false) return;
			return this.#send(bytes);
		});
		this.#queue = run.catch((err: unknown) => {
			// Most callers void this promise (ride.svelte.ts), so without a word
			// here a dying control point is invisible until #520 gives it a status.
			// An error, not a warning: the ⚑'s flight recorder keeps errors, and
			// a command the trainer never took is what a report needs (#2657).
			console.error('[ftms] control-point write failed', err);
		});
		return run;
	}

	/**
	 * A target write, obsolete the moment a later one is queued. Refused for
	 * want of control (0x05), it is said once more with control asked for: the
	 * grant can go without a 0xFF. Not once let go: control is another app's
	 * by then.
	 */
	async #writeTarget(bytes: ArrayBuffer): Promise<void> {
		// Nothing to write to while the link is down. Whoever holds the ride
		// says its target again once it is back (#1846, #3515).
		if (this.#status !== 'connected') return;
		const seq = ++this.#targetSeq;
		this.#latest = bytes;
		try {
			await this.#write(bytes, () => seq === this.#targetSeq);
		} catch (err) {
			const refused =
				err instanceof OpRejected &&
				err.result === RESULT_CONTROL_NOT_PERMITTED;
			if (!refused || this.#closed) throw err;
			// A newer target is queued already, and asks for itself.
			if (seq !== this.#targetSeq) return;
			// Refused behind an ask already made, which will not say this one.
			if (this.#regaining && this.#regaining.seq !== seq) throw err;
			await this.#regain();
		}
	}

	/**
	 * Control permission lost: ask for it once, then say the latest target
	 * again, which the trainer may have dropped or another app replaced. One
	 * try: a refusal goes to the caller, never round again from here.
	 */
	#regain(): Promise<void> {
		if (this.#closed) return Promise.resolve();
		if (this.#regaining) return this.#regaining.done;
		const seq = this.#targetSeq;
		const done = (async () => {
			const generation = this.#generation;
			await this.#write(Uint8Array.of(OP_REQUEST_CONTROL).buffer);
			// A target queued since went out behind the ask, and a link that
			// dropped since is asked again by its reattach.
			const latest = this.#latest;
			if (!latest || generation !== this.#generation) return;
			await this.#write(latest, () => seq === this.#targetSeq);
		})().finally(() => (this.#regaining = undefined));
		this.#regaining = { seq, done };
		return done;
	}

	standDown(): void {
		this.#targetSeq++;
		this.#latest = undefined;
	}

	/** One control-point round trip: the write, then its 0x80 indication. */
	async #send(bytes: ArrayBuffer): Promise<void> {
		if (!this.#control) throw new Error('not connected');
		const sentAt = performance.now();
		const op = new Uint8Array(bytes)[0];
		const done = new Promise<void>((resolve, reject) => {
			// A trainer that never indicates would otherwise wedge the queue forever.
			const timer = setTimeout(
				() => this.#settlePending(new Error('FTMS control point timed out')),
				CONTROL_POINT_TIMEOUT_MS,
			) as unknown as number;
			this.#pending = { op, resolve, reject, timer };
		});
		// A failed write reports through `done` too, so the slot and its timer are
		// always cleared — a stale timer would otherwise fire into the *next*
		// write's slot and fail a round trip that had actually succeeded.
		void this.#control
			.writeValueWithResponse(bytes)
			.catch((err: unknown) => this.#settlePending(err as Error));
		await done;
		const ms = Math.round(performance.now() - sentAt);
		for (const cb of this.#logCbs) cb('control point acknowledged', ms);
	}

	/** Settle the in-flight write exactly once, and disarm its timeout. */
	#settlePending(err?: Error): void {
		const pending = this.#pending;
		if (!pending) return;
		this.#pending = undefined;
		clearTimeout(pending.timer);
		if (err) pending.reject(err);
		else pending.resolve();
	}

	#setStatus(next: TrainerStatus): void {
		this.#status = next;
		for (const cb of this.#statusCbs) cb(next);
	}
}
