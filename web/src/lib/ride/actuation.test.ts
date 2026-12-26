import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FtmsTrainer } from '#lib/ble/ftms.ts';
import { FakeDevice } from '#lib/ble/fake-gatt.test-helper.ts';
import type {
	ControlMode,
	SimParams,
	Trainer,
	TrainerSample,
	TrainerStatus,
} from '#lib/ble/trainer.ts';
import { DEFAULTS, nudgedBias } from '#lib/workout/guards.ts';
import { createActuator, simulate } from './actuation.svelte';
import { EASIER_HARDER_OFF, ergPress } from './easier-harder';
import { nudged } from './free-ride-controls';

/** A trainer that remembers every write and switches mode as a real one does. */
class Recorder implements Trainer {
	name = 'recorder';
	status: TrainerStatus = 'connected';
	mode: ControlMode = 'erg';
	writes: string[] = [];
	/** Refuse writes, as a control point that times out or answers 0x05. */
	refuse = false;
	async connect() {}
	async disconnect() {}
	async setTargetPower(watts: number) {
		this.mode = 'erg';
		this.writes.push(`erg:${watts}`);
		if (this.refuse) throw new Error('FTMS control point timed out');
	}
	async setSimulation(road: SimParams) {
		this.mode = 'sim';
		// At FTMS resolution: a composed grade is 4.000000000000001 on the way.
		this.writes.push(`sim:${Math.round(road.gradePct * 100) / 100}`);
		if (this.refuse) throw new Error('FTMS control point timed out');
	}
	onSample(_: (s: TrainerSample) => void) {
		return () => {};
	}
	onStatus(_: (s: TrainerStatus) => void) {
		return () => {};
	}
}

describe('the actuator', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('writes flat first only on entering SIM from ERG', async () => {
		const trainer = new Recorder();
		const act = createActuator(() => trainer);
		act.road(4);
		expect(trainer.writes).toEqual(['sim:0']);
		await vi.advanceTimersByTimeAsync(500);
		expect(trainer.writes).toEqual(['sim:0', 'sim:4']);
		// Already in SIM: no flat.
		act.road(5);
		expect(trainer.writes).toEqual(['sim:0', 'sim:4', 'sim:5']);
	});

	it('lands the grade asked for inside the flat, read when it ends', async () => {
		const trainer = new Recorder();
		const act = createActuator(() => trainer);
		act.road(4);
		await vi.advanceTimersByTimeAsync(200);
		act.road(4.5);
		await vi.advanceTimersByTimeAsync(300);
		expect(trainer.writes).toEqual(['sim:0', 'sim:4.5']);
	});

	it('never lands a grade after a release inside the flat', async () => {
		const trainer = new Recorder();
		const act = createActuator(() => trainer);
		act.road(4);
		act.release();
		await vi.advanceTimersByTimeAsync(1000);
		expect(trainer.writes).toEqual(['sim:0']);
	});

	it('gives a sprint from SIM its hill at once', async () => {
		const trainer = new Recorder();
		const act = createActuator(() => trainer);
		act.road(2);
		await vi.advanceTimersByTimeAsync(500);
		act.sprint({ grade: 6, singleSpeed: false }, 250);
		expect(trainer.writes).toEqual(['sim:0', 'sim:2', 'sim:6']);
	});
});

// #3515: the dedupe marked a SIM write held before it landed, so a write
// the trainer refused was never tried again while the road stayed the same —
// the spiral guard's release could sit unwritten for its whole ten seconds.
describe('a SIM write that fails', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('is written again by the next hold, the entry flat included', async () => {
		const trainer = new Recorder();
		trainer.refuse = true;
		const act = createActuator(() => trainer);
		act.hold(0);
		// The flat's own timed write is the first retry, and is refused too.
		await vi.advanceTimersByTimeAsync(500);
		expect(trainer.writes).toEqual(['sim:0', 'sim:0']);
		trainer.refuse = false;
		act.hold(0);
		expect(trainer.writes).toEqual(['sim:0', 'sim:0', 'sim:0']);
	});

	it('is written again by the next hold of the same road', async () => {
		const trainer = new Recorder();
		trainer.mode = 'sim';
		const act = createActuator(() => trainer);
		trainer.refuse = true;
		act.road(4);
		await vi.advanceTimersByTimeAsync(0);
		trainer.refuse = false;
		act.road(4);
		expect(trainer.writes).toEqual(['sim:4', 'sim:4']);
	});

	it('is forgotten only while it is still the last write', async () => {
		const trainer = new Recorder();
		trainer.mode = 'sim';
		const act = createActuator(() => trainer);
		trainer.refuse = true;
		act.road(4);
		trainer.refuse = false;
		act.road(5);
		await vi.advanceTimersByTimeAsync(0);
		act.road(5);
		expect(trainer.writes).toEqual(['sim:4', 'sim:5']);
	});
});

// A session cut off from the server holds a target once, when it changes: a
// write the trainer missed left the rider on the block before's watts.
describe('a write the trainer did not take', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	/** An actuator whose last write, `ask`, was refused; the next are taken. */
	async function refused(
		ask: (act: ReturnType<typeof createActuator>) => void,
		mode: ControlMode = 'erg',
	) {
		const trainer = new Recorder();
		trainer.mode = mode;
		const act = createActuator(() => trainer);
		trainer.refuse = true;
		ask(act);
		await vi.advanceTimersByTimeAsync(0);
		trainer.refuse = false;
		trainer.writes = [];
		return { trainer, act };
	}

	it('is written again a second later, a target and a road', async () => {
		const erg = await refused((act) => act.hold(300));
		await vi.advanceTimersByTimeAsync(900);
		expect(erg.trainer.writes).toEqual([]);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(erg.trainer.writes).toEqual(['erg:300']);

		const sim = await refused((act) => act.road(4), 'sim');
		await vi.advanceTimersByTimeAsync(60_000);
		expect(sim.trainer.writes).toEqual(['sim:4']);
	});

	it('is asked again for as long as it is refused, at most every 5 s', async () => {
		const trainer = new Recorder();
		trainer.refuse = true;
		const act = createActuator(() => trainer);
		act.hold(300);
		await vi.advanceTimersByTimeAsync(13_500);
		// At once, then after 1, 2, 5 and 5 s.
		expect(trainer.writes).toHaveLength(5);
	});

	it('gives way to what the ride wants next', async () => {
		const { trainer, act } = await refused((act) => act.hold(300));
		act.hold(150);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(trainer.writes).toEqual(['erg:150']);
	});

	it('is let go with the ride, and when another screen takes the trainer', async () => {
		for (const letGo of [
			(act: ReturnType<typeof createActuator>) => act.release(),
			(act: ReturnType<typeof createActuator>) => act.grant(false),
		]) {
			const { trainer, act } = await refused((act) => act.hold(300));
			letGo(act);
			await vi.advanceTimersByTimeAsync(60_000);
			expect(trainer.writes).toEqual([]);
		}
	});

	it('is let go too when it fails only after the ride has', async () => {
		const trainer = new Recorder();
		trainer.refuse = true;
		const act = createActuator(() => trainer);
		act.hold(300);
		act.release();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(trainer.writes).toEqual(['erg:300']);
	});

	it('never lands on a trainer paired since', async () => {
		const old = new Recorder();
		old.refuse = true;
		let trainer = old;
		const act = createActuator(() => trainer);
		act.hold(300);
		await vi.advanceTimersByTimeAsync(0);
		trainer = new Recorder();
		await vi.advanceTimersByTimeAsync(60_000);
		expect([old.writes, trainer.writes]).toEqual([['erg:300'], []]);
	});

	it('writes nothing while the link is down, then what the ride wants by then', async () => {
		const trainer = new Recorder();
		const act = createActuator(() => trainer);
		act.hold(300);
		trainer.status = 'connecting';
		trainer.writes = [];
		act.hold(150);
		act.hold(0);
		act.shift(1);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(trainer.writes).toEqual([]);
		trainer.status = 'connected';
		act.reissue();
		await vi.advanceTimersByTimeAsync(10_000);
		// Into SIM from the 300 W the trainer still holds: the flat first.
		expect(trainer.writes[0]).toBe('sim:0');
		expect(trainer.writes).toHaveLength(2);
	});

	it('reaches a real driver whose trainer never answered the first', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const device = new FakeDevice();
		vi.stubGlobal('navigator', {
			bluetooth: { requestDevice: async () => device },
		});
		const trainer = new FtmsTrainer();
		await trainer.connect();
		let deaf = 1;
		device.control.answer = (f) =>
			f[0] === 0x05 && deaf-- > 0 ? 'silent' : 'ack';
		device.control.writes = [];
		createActuator(() => trainer).hold(300);
		await vi.advanceTimersByTimeAsync(60_000);
		// 300 W twice: the 3 s timeout, a second, and taken.
		expect(device.control.writes.map((f) => [...f])).toEqual([
			[0x05, 0x2c, 0x01],
			[0x05, 0x2c, 0x01],
		]);
	});
});

// #3515: a screen that lost the trainer to another of the rider's screens
// (#1853) still wrote a shift or a new shelter to it.
describe('a lost grant', () => {
	it('writes neither a shift nor a shelter', () => {
		const trainer = new Recorder();
		trainer.mode = 'sim';
		const act = createActuator(() => trainer);
		act.grade(4);
		act.grant(false);
		expect(act.shift(1)).toBe(false);
		act.shelter(0.3, true);
		expect(trainer.writes).toEqual(['sim:4']);
	});

	// #3517: the rule is the actuator's, not each caller's to remember.
	it('writes nothing at all until the grant comes back', () => {
		const trainer = new Recorder();
		trainer.mode = 'sim';
		const act = createActuator(() => trainer);
		act.grade(4);
		act.grant(false);
		act.road(6);
		act.grade(7);
		act.hold(200);
		act.hold(0);
		act.sprint({ grade: 8, singleSpeed: false }, 250);
		act.sprint({ grade: 8, singleSpeed: true }, 250);
		act.reissue();
		expect(trainer.writes).toEqual(['sim:4']);

		act.grant(true);
		act.grade(5);
		expect(trainer.writes).toEqual(['sim:4', 'sim:5']);
	});
});

describe('simulate()', () => {
	it('holds every SIM write to MinTrainerGrade … MaxTrainerGrade', async () => {
		const trainer = new Recorder();
		await simulate(trainer, 30);
		await simulate(trainer, -20);
		await simulate(trainer, 3);
		expect(trainer.writes).toEqual(['sim:15', 'sim:-10', 'sim:3']);
	});
});

// Jan, 2026-09-28 (ADR-0084): one pair of controls in every mode — a gear in
// SIM, a workout's bias or the free ride's watts in ERG, and nothing, with a
// hint, anywhere else.
describe('Easier / Harder (#3328)', () => {
	/** A value a press moves, by the rule that moves it. */
	function held(start: number, step: (value: number, dir: 1 | -1) => number) {
		let value = start;
		return {
			get value() {
				return value;
			},
			press: ergPress(
				() => value,
				(dir) => (value = step(value, dir)),
			),
		};
	}
	const bias = (start: number) =>
		held(start, (b, dir) => nudgedBias(b, dir * DEFAULTS.biasStep));
	const watts = (start: number) =>
		held(start, (w, dir) => nudged('watts', w, dir));

	type Ride = 'sim' | 'erg' | 'no trainer' | 'lost' | 'not started';
	const table: {
		ride: Ride;
		erg?: ReturnType<typeof held>;
		dir: 1 | -1;
		answer: object;
		after?: number;
	}[] = [
		{ ride: 'sim', dir: 1, answer: { moved: true } },
		{ ride: 'sim', dir: -1, answer: { moved: true } },
		{ ride: 'erg', erg: bias(1), dir: 1, answer: { moved: true }, after: 1.01 },
		{
			ride: 'erg',
			erg: bias(1),
			dir: -1,
			answer: { moved: true },
			after: 0.99,
		},
		{
			ride: 'erg',
			erg: bias(1.2),
			dir: 1,
			answer: { moved: false },
			after: 1.2,
		},
		{
			ride: 'erg',
			erg: bias(0.8),
			dir: -1,
			answer: { moved: false },
			after: 0.8,
		},
		{
			ride: 'erg',
			erg: watts(200),
			dir: 1,
			answer: { moved: true },
			after: 210,
		},
		{
			ride: 'erg',
			erg: watts(200),
			dir: -1,
			answer: { moved: true },
			after: 190,
		},
		{
			ride: 'erg',
			erg: watts(1000),
			dir: 1,
			answer: { moved: false },
			after: 1000,
		},
		{
			ride: 'erg',
			erg: watts(50),
			dir: -1,
			answer: { moved: false },
			after: 50,
		},
		{ ride: 'erg', dir: 1, answer: { disabled: EASIER_HARDER_OFF.fixed } },
		{
			ride: 'no trainer',
			dir: 1,
			answer: { disabled: EASIER_HARDER_OFF.noTrainer },
		},
		{ ride: 'lost', dir: -1, answer: { disabled: EASIER_HARDER_OFF.lost } },
		{
			ride: 'not started',
			dir: 1,
			answer: { disabled: EASIER_HARDER_OFF.idle },
		},
	];

	it.each(table)(
		'$ride, $dir: $answer',
		({ ride, erg, dir, answer, after }) => {
			const trainer = new Recorder();
			const act = createActuator(() =>
				ride === 'no trainer' ? null : trainer,
			);
			if (ride === 'sim') act.grade(4);
			if (ride === 'erg' || ride === 'lost') act.hold(200);
			if (ride === 'lost') act.grant(false);
			expect(act.easierHarder(dir, erg?.press)).toEqual(answer);
			if (after !== undefined) expect(erg?.value).toBe(after);
			// A gear moves in SIM alone: an ERG press never changes k.
			expect(Math.sign(act.gear.k - 1)).toBe(ride === 'sim' ? dir : 0);
		},
	);
});
