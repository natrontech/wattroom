import { describe, expect, it, vi } from 'vitest';

const hud = vi.hoisted(() => ({
	published: [] as Array<{ watts: number; fault?: string }>,
}));
vi.mock('#lib/hud/feed.ts', () => ({
	publishHud: (s: { watts: number; fault?: string }) => {
		hud.published.push(s);
	},
}));
import { FakeDevice } from '#lib/ble/fake-gatt.test-helper.ts';
import { FtmsTrainer } from '#lib/ble/ftms.ts';
import { SimulatedTrainer } from '#lib/ble/simulated.ts';
import { createRideSession } from './session.svelte';
import { soloRide } from './ride-life.svelte';
import { DEFAULTS, toleranceBand } from './guards';
import { COUNTDOWN_SECONDS, SIGNAL_LOST_MS } from './ride-state';
import { SPRINT_LEAD_SECONDS } from './sprint-window.svelte';
import type { Workout } from './types';

const workout: Workout = {
	name: 'test',
	steps: [
		{ type: 'steady', seconds: 60, target: 1.0 },
		{ type: 'steady', seconds: 60, target: 0.5 },
	],
};

function ride() {
	const trainer = new SimulatedTrainer();
	const session = createRideSession({ trainer, workout, ftp: 200 });
	return session;
}

/**
 * Start and count in (#1800): every ride now spends COUNTDOWN_SECONDS in
 * `countdown` before its clock moves, and every test below is about the
 * riding. The count-in's own behaviour has its own describe block.
 */
async function startRiding(session: {
	start: () => Promise<void>;
	tick: (seconds?: number) => void;
}) {
	await session.start();
	session.tick(COUNTDOWN_SECONDS);
}

/** Feed one second of rider behaviour without waiting on a real clock. */
function pedal(
	session: ReturnType<typeof ride>,
	watts: number,
	cadence: number,
	seconds = 1,
) {
	for (let i = 0; i < seconds; i++) {
		session.onSample({ watts, cadence, at: i * 1000 });
		session.tick();
	}
}

describe('createRideSession startedAt', () => {
	it('takes the stamp the buffer was opened with, so a retry finds the same ride', () => {
		const trainer = new SimulatedTrainer();
		const session = createRideSession({
			trainer,
			workout,
			ftp: 200,
			startedAt: 5_000,
		});
		expect(session.startedAt.getTime()).toBe(5_000);
	});
});

/** A sprint first, so the window is live the moment the ride starts. */
const sprintWorkout: Workout = {
	name: 'sprint then steady',
	steps: [
		{ type: 'sprint', seconds: 15 },
		{ type: 'steady', seconds: 60, target: 0.6 },
	],
};

describe('the recovery (#1847)', () => {
	it('carries the ride over to another trainer and lets the first go', async () => {
		const first = new SimulatedTrainer();
		const session = createRideSession({ trainer: first, workout, ftp: 200 });
		await startRiding(session);
		expect(session.trainerStatus).toBe('connected');
		pedal(session, 200, 90, 3);

		const next = new SimulatedTrainer();
		await next.connect();
		const erg = vi.spyOn(next, 'setTargetPower');
		const gone = vi.spyOn(first, 'disconnect');
		session.repair(next);
		expect(session.trainerName).toBe(next.name);
		expect(erg).toHaveBeenLastCalledWith(200);
		expect(gone).toHaveBeenCalled();
		// The clock and the record carried on: repair is not a restart.
		expect(session.recording).toHaveLength(3);
		expect(session.state).toBe('running');
		session.stop();
	});

	it('keeps the link when the unit picked is the one it is on', async () => {
		const device = new FakeDevice();
		vi.stubGlobal('navigator', {
			bluetooth: { requestDevice: async () => device },
		});
		const hungUp = vi.spyOn(device.gatt, 'disconnect');
		const first = new FtmsTrainer();
		const session = createRideSession({ trainer: first, workout, ftp: 200 });
		await startRiding(session);
		const next = new FtmsTrainer();
		await next.connect();
		device.control.writes = [];
		session.repair(next);
		await vi.waitFor(() => expect(device.control.writes).toHaveLength(1));
		// 200 W on the new one, and no 0 W after it from the old.
		expect([...device.control.writes[0]]).toEqual([0x05, 200, 0]);
		expect(session.trainerStatus).toBe('connected');
		expect(hungUp).not.toHaveBeenCalled();

		// Paired after the ride ended, it is nobody's, so it is let go.
		session.stop();
		await vi.waitFor(() => expect(hungUp).toHaveBeenCalledTimes(1));
		const late = new FtmsTrainer();
		await late.connect();
		session.repair(late);
		await vi.waitFor(() => expect(hungUp).toHaveBeenCalledTimes(2));
		vi.unstubAllGlobals();
	});

	// #3515: the group ride has said its target again on a reconnect since
	// #1846; the solo ride only noted the status, and a SIM hold dedupes, so
	// the trainer that came back held nothing until the target moved.
	it('says the held road again when the trainer link comes back', async () => {
		const trainer = new SimulatedTrainer();
		const session = createRideSession({ trainer, workout, ftp: 200 });
		await startRiding(session);
		const sim = vi.spyOn(trainer, 'setSimulation');
		pedal(session, 0, 0, DEFAULTS.pauseAfterSeconds);
		expect(session.state).toBe('autopaused');
		expect(sim).toHaveBeenCalledWith({ gradePct: 0 });
		sim.mockClear();
		trainer.simulateDropout(5);
		await new Promise((resolve) => setTimeout(resolve, 30));
		expect(session.trainerStatus).toBe('connected');
		expect(sim).toHaveBeenCalled();
		session.stop();
	});
});

describe('the sprint window (#1793)', () => {
	it('is on from the first tick of a sprint block and gone after it', async () => {
		const session = createRideSession({
			trainer: new SimulatedTrainer(),
			workout: sprintWorkout,
			ftp: 200,
		});
		await startRiding(session);
		const window = session.sprint;
		expect(window).not.toBeNull();
		expect(window!.endsAtMs - window!.startsAtMs).toBe(15_000);
		// The same object all window long: "left" runs down on one anchor.
		session.tick(5);
		expect(session.sprint).toBe(window);
		pedal(session, 300, 100, 11);
		expect(session.sprint).toBeNull();
		session.stop();
	});

	it('runs a minute longer when +1 min lengthens the sprint (#4445)', async () => {
		const session = createRideSession({
			trainer: new SimulatedTrainer(),
			workout: sprintWorkout,
			ftp: 200,
		});
		await startRiding(session);
		session.tick(5);
		session.extend(60);
		const window = session.sprint!;
		expect(window.endsAtMs - window.startsAtMs).toBe(75_000);
		pedal(session, 300, 100, 11);
		expect(session.sprint).toBe(window);
		session.stop();
	});

	it('counts the next sprint in before it starts', async () => {
		const session = createRideSession({
			trainer: new SimulatedTrainer(),
			workout: {
				name: 'steady then sprint',
				steps: [
					{ type: 'steady', seconds: 60, target: 0.6 },
					{ type: 'sprint', seconds: 15 },
				],
			},
			ftp: 200,
		});
		await startRiding(session);
		expect(session.sprint).toBeNull();
		session.tick(60 - SPRINT_LEAD_SECONDS - 1);
		expect(session.sprint).toBeNull();
		session.tick();
		const window = session.sprint;
		expect(window).not.toBeNull();
		expect(window!.startsAtMs).toBeGreaterThan(Date.now() + 1_000);
		session.stop();
		expect(session.sprint).toBeNull();
	});
});

describe('a sprint block', () => {
	function sprintRide(singleSpeed = false) {
		const trainer = new SimulatedTrainer();
		const slope = vi.spyOn(trainer, 'setSimulation');
		const erg = vi.spyOn(trainer, 'setTargetPower');
		const session = createRideSession({
			trainer,
			workout: sprintWorkout,
			ftp: 200,
			sprint: () => ({ grade: 6, singleSpeed }),
		});
		return { session, slope, erg };
	}

	it('releases the trainer to slope instead of commanding ERG 0 W (#1529)', async () => {
		const { session, slope, erg } = sprintRide();
		await startRiding(session);
		pedal(session, 700, 110, 3);
		expect(slope).toHaveBeenCalledWith({ gradePct: 0 });
		// The bug: `info.targetWatts ?? 0` made a sprint indistinguishable from
		// a guard's zero, and zero in ERG is a freewheel.
		expect(erg).not.toHaveBeenCalledWith(0);
	});

	it('holds ftp × 2 on a single-speed setup, where slope has no range', async () => {
		const { session, slope, erg } = sprintRide(true);
		await startRiding(session);
		pedal(session, 700, 110, 3);
		expect(erg).toHaveBeenCalledWith(400);
		expect(slope).not.toHaveBeenCalled();
	});

	it('ending inside the flat-then-hill gap never writes the hill', async () => {
		// #1852: the grade is a second write 500 ms after the flat; a ride
		// that ends in between used to put the hill on a released trainer.
		vi.useFakeTimers();
		try {
			const { session, slope } = sprintRide();
			await startRiding(session);
			pedal(session, 700, 110, 3);
			expect(slope).toHaveBeenCalledWith({ gradePct: 0 });
			session.stop();
			await vi.advanceTimersByTimeAsync(600);
			// The hill is composed now (ADR-0084), so match its grade, not its shape.
			const hills = slope.mock.calls.filter(
				([road]) => Math.abs(road.gradePct - 6) < 0.01,
			);
			expect(hills).toEqual([]);
		} finally {
			vi.useRealTimers();
		}
	});

	it('goes back to the workout target when the window closes', async () => {
		const { session, erg } = sprintRide();
		await startRiding(session);
		pedal(session, 700, 110, 20);
		expect(erg).toHaveBeenCalledWith(120);
	});
});

describe('the recording', () => {
	// The live meter bands the BIASED target; the server re-scores the saved
	// ride and bands whatever bias each sample carries. A recording that keeps
	// no trim is scored against the workout as written, and the rider is handed
	// an execution they never saw (#1530).
	it('keeps the trim each second was ridden at', async () => {
		const session = ride();
		await startRiding(session);
		for (let i = 0; i < 4; i++) {
			if (i === 2) session.nudgeBias(-DEFAULTS.biasStep);
			session.onSample({ watts: 200, cadence: 90, at: i * 1000 });
			session.tick();
		}
		const biases = session.recording.map((sample) => sample.bias);
		expect(biases).toHaveLength(4);
		expect(biases[0]).toBe(1);
		expect(biases.at(-1)).toBeCloseTo(1 - DEFAULTS.biasStep, 5);
	});
});

describe('toleranceBand', () => {
	it('is ±5 % of target with a ±10 W floor', () => {
		expect(toleranceBand(300)).toBe(15);
		expect(toleranceBand(100)).toBe(10); // 5 % would be 5; the floor wins
	});
});

describe('createRideSession', () => {
	it('holds the workout target, scaled by FTP', async () => {
		const session = ride();
		await startRiding(session);
		expect(session.target).toBe(200); // 100 % of a 200 W FTP
		session.stop();
	});

	it('scales the target by bias, clamped to the allowed range', async () => {
		const session = ride();
		await startRiding(session);
		session.nudgeBias(0.05);
		expect(session.target).toBe(210);
		for (let i = 0; i < 100; i++) session.nudgeBias(0.05);
		expect(session.bias).toBe(DEFAULTS.biasMax);
		session.stop();
	});

	it('auto-pauses after the rider stops, and releases the target', async () => {
		const session = ride();
		await startRiding(session);
		pedal(session, 0, 0, DEFAULTS.pauseAfterSeconds);
		expect(session.state).toBe('autopaused');
		expect(session.target).toBe(0);
		session.stop();
	});

	it('a rider pause holds the clock and the target while pedalling, until Resume (#3217)', async () => {
		const session = ride();
		await startRiding(session);
		pedal(session, 200, 90, 3);
		const at = session.elapsed;
		session.pause();
		expect(session.held).toBe(true);
		expect(session.state).toBe('autopaused');
		expect(session.target).toBe(0);
		pedal(session, 200, 90, 5);
		expect(session.state).toBe('autopaused');
		expect(session.elapsed).toBe(at);
		session.resume();
		expect(session.held).toBe(false);
		expect(session.state).toBe('resuming');
		for (let i = 0; i < DEFAULTS.resumeCountdown; i++) session.tick();
		expect(session.state).toBe('running');
		session.stop();
	});

	it('counts down before resuming rather than snapping back to target', async () => {
		const session = ride();
		await startRiding(session);
		pedal(session, 0, 0, DEFAULTS.pauseAfterSeconds);
		session.onSample({ watts: 100, cadence: 85, at: 0 });
		expect(session.state).toBe('resuming');
		expect(session.resumeIn).toBe(DEFAULTS.resumeCountdown);
		for (let i = 0; i < DEFAULTS.resumeCountdown; i++) session.tick();
		expect(session.state).toBe('running');
		session.stop();
	});

	it('trips the spiral guard on collapsing cadence and releases the target to a flat road', async () => {
		const trainer = new SimulatedTrainer();
		const slope = vi.spyOn(trainer, 'setSimulation');
		const erg = vi.spyOn(trainer, 'setTargetPower');
		const session = createRideSession({ trainer, workout, ftp: 200 });
		await startRiding(session);
		pedal(session, 190, 40, DEFAULTS.spiralAfterSeconds);
		expect(session.spiralActive).toBe(true);
		expect(session.target).toBe(0);
		// Zero in ERG is a freewheel (#2658): ten seconds against nothing.
		expect(slope).toHaveBeenLastCalledWith({ gradePct: 0 });
		expect(erg).not.toHaveBeenCalledWith(0);
		pedal(session, 190, 90, DEFAULTS.spiralReleaseSeconds);
		expect(session.spiralActive).toBe(false);
		expect(erg).toHaveBeenLastCalledWith(200);
		session.stop();
	});

	it('auto-pauses onto a flat road and takes the target back on resume (#2658)', async () => {
		const trainer = new SimulatedTrainer();
		const slope = vi.spyOn(trainer, 'setSimulation');
		const erg = vi.spyOn(trainer, 'setTargetPower');
		const session = createRideSession({ trainer, workout, ftp: 200 });
		await startRiding(session);
		pedal(session, 0, 0, DEFAULTS.pauseAfterSeconds);
		expect(session.state).toBe('autopaused');
		expect(slope).toHaveBeenLastCalledWith({ gradePct: 0 });
		expect(erg).not.toHaveBeenCalledWith(0);
		erg.mockClear();
		pedal(session, 200, 90, DEFAULTS.resumeCountdown + 1);
		expect(session.state).toBe('running');
		expect(erg).toHaveBeenLastCalledWith(200);
		session.stop();
	});

	it('falls back to power collapse when there is no cadence source at all', async () => {
		// The Kickr v2 case: cadence is absent, not merely low (RESEARCH.md §9).
		const session = ride();
		await startRiding(session);
		pedal(session, 60, 0, DEFAULTS.spiralAfterSeconds);
		expect(session.spiralActive).toBe(true);
		session.stop();
	});

	it('excludes auto-paused time from the execution score', async () => {
		const session = ride();
		await startRiding(session);
		pedal(session, 200, 90, 5); // five seconds dead on target
		expect(session.execution).toBe(1);
		pedal(session, 0, 0, 10); // stopped: must not count as missed seconds
		expect(session.execution).toBe(1);
		// And the record says which seconds the guard took (#1796), so the
		// saved ride leaves them out the way this meter did.
		// pedal() restarts its clock, so of the ten stopped samples only the
		// last five are new seconds; the pause engages on the third of them
		// and that second is already the guard's.
		const released = session.recording.map((sample) => sample.released);
		expect(released).toEqual([
			false,
			false,
			false,
			false,
			false,
			false,
			false,
			true,
			true,
			true,
		]);
		session.stop();
	});

	it('stamps each recorded sample with the workout second, which stops while auto-paused', async () => {
		// #1733: the record counts wall seconds; the score is keyed on the
		// workout clock, so a stop mid-block must not shift what follows.
		const session = ride();
		await startRiding(session);
		for (let at = 0; at < 15; at++) {
			const riding = at < 5;
			session.onSample({
				watts: riding ? 200 : 0,
				cadence: riding ? 90 : 0,
				at: at * 1000,
			});
			session.tick();
		}
		expect(session.state).toBe('autopaused');
		const seconds = session.recording.map((sample) => sample.second);
		const clocks = session.recording.map((sample) => sample.clock);
		expect(seconds).toEqual([...Array(15).keys()]);
		expect(clocks.slice(0, 5)).toEqual([0, 1, 2, 3, 4]);
		// The wall clock reached 14; the workout clock stopped with the rider
		// and held there for every stopped second after the pause engaged.
		expect(clocks.at(-1)).toBeLessThan(seconds.at(-1)!);
		expect(new Set(clocks.slice(-5)).size).toBe(1);
		session.stop();
	});

	it('skip jumps to the next block', async () => {
		const session = ride();
		await startRiding(session);
		expect(session.target).toBe(200);
		session.skip();
		expect(session.target).toBe(100); // second block is 50 % FTP
		session.stop();
	});

	it('a Skip taken back holds the block it left again', async () => {
		const session = ride();
		await startRiding(session);
		pedal(session, 200, 90, 10);
		session.skip();
		pedal(session, 100, 90, 3);
		expect(session.target).toBe(100);
		session.undoSkip();
		expect(session.target).toBe(200);
		expect(session.elapsed).toBe(13);
		expect(session.skipped).toBe(false);
		session.stop();
	});

	it('a Skip cannot be taken back once the ride has ended', async () => {
		const session = ride();
		await startRiding(session);
		pedal(session, 200, 90, 10);
		session.skip();
		expect(session.skipped).toBe(true);
		session.stop();
		expect(session.skipped).toBe(false);
		session.undoSkip();
		expect(session.elapsed).toBe(60);
	});

	it('extend keeps the current block going', async () => {
		const session = ride();
		await startRiding(session);
		pedal(session, 200, 90, 59);
		session.extend(30);
		expect(session.target).toBe(200); // still in block one rather than block two
		session.stop();
	});

	it('extend after a skip keeps the new block and saves it a minute longer (#4445)', async () => {
		const plans: Workout[] = [];
		const session = createRideSession({
			trainer: new SimulatedTrainer(),
			workout,
			ftp: 200,
			onPlan: (planned) => plans.push(planned),
		});
		await startRiding(session);
		pedal(session, 200, 90, 5);
		session.skip();
		pedal(session, 100, 90, 2);
		session.extend(60);
		// Block two, not block one again: its target and a minute more of it.
		expect(session.target).toBe(100);
		expect(session.info.segmentIndex).toBe(1);
		expect(session.info.secondsRemainingInSegment).toBe(118);
		expect(session.total).toBe(180);
		pedal(session, 100, 90, 3);
		// The clock never ran back: each second is recorded where it was ridden.
		const clocks = session.recording.map((s) => s.clock);
		expect(clocks).toEqual([...clocks].sort((a, b) => a - b));
		// What it saves, and what the crash buffer is told, is the workout as ridden.
		const steps = [
			{ type: 'steady', seconds: 60, target: 1.0 },
			{ type: 'steady', seconds: 120, target: 0.5 },
		];
		expect(session.ridden.steps).toEqual(steps);
		expect(plans.at(-1)?.steps).toEqual(steps);
		session.stop();
	});
});

describe('a throttled tick', () => {
	/**
	 * Chrome throttles a hidden tab's timers to about once a minute (#51). The ride
	 * has to absorb that: the clock advances by the seconds that really passed, so a
	 * rider who switched tabs comes back to the right place in the workout rather
	 * than a minute behind it.
	 */
	it('advances the ride by the seconds it covers, not by one', async () => {
		const session = ride();
		await startRiding(session);

		session.tick(45);

		expect(session.elapsed).toBe(45);
		session.stop();
	});

	it('crosses a block boundary and lands on the new target', async () => {
		const session = ride();
		await startRiding(session);
		expect(session.target).toBe(200);

		// One fire covering the whole first block plus a second of the next.
		session.tick(61);

		expect(session.target).toBe(100); // 50 % of a 200 W FTP
		session.stop();
	});

	// #1795: the natural end used to set `done` and nothing else — the GATT
	// link, the wake lock and the recorder all outlived the ride under the
	// summary, and an Export pressed later was longer than the saved ride.
	it('lets go of the trainer and the recorder when the clock runs out', async () => {
		const trainer = new SimulatedTrainer();
		const session = createRideSession({ trainer, workout, ftp: 200 });
		await startRiding(session);
		expect(trainer.status).toBe('connected');
		pedal(session, 200, 90, 120);
		expect(session.state).toBe('done');
		expect(trainer.status).toBe('disconnected');
		const recorded = session.recording.length;
		session.onSample({ watts: 200, cadence: 90, at: 500_000 });
		expect(session.recording.length).toBe(recorded);
	});

	// #1798, at the session: two notifications a second reach auto-pause
	// after SPEC's seconds, not half of them.
	it('auto-pauses after SPEC seconds on a trainer notifying twice a second', async () => {
		const session = ride();
		await startRiding(session);
		for (let s = 0; s < DEFAULTS.pauseAfterSeconds; s++) {
			session.onSample({ watts: 0, cadence: 0, at: s * 1000 });
			if (s < DEFAULTS.pauseAfterSeconds - 1)
				expect(session.state).toBe('running');
			session.onSample({ watts: 0, cadence: 0, at: s * 1000 + 500 });
			session.tick();
		}
		expect(session.state).toBe('autopaused');
		session.stop();
	});

	it('finishes a workout that ended inside the gap', async () => {
		const session = ride();
		await startRiding(session);

		session.tick(600);

		expect(session.state).toBe('done');
		session.stop();
	});

	it('does not leave the spiral guard held open past its release', async () => {
		const session = ride();
		await startRiding(session);
		pedal(session, 40, 40, DEFAULTS.spiralAfterSeconds);
		expect(session.spiralActive).toBe(true);

		session.tick(DEFAULTS.spiralReleaseSeconds + 30);

		expect(session.spiralActive).toBe(false);
		session.stop();
	});
});

describe('sensor arbitration inside a ride', () => {
	/**
	 * The ranking itself is tested in ble/arbitrate.test.ts. What matters here is
	 * that the ride actually goes through it — targets, auto-pause, execution and
	 * the .fit must all read the same agreed numbers rather than the raw trainer.
	 */
	function rideWith(
		readings: () => Record<
			string,
			{ at: number; watts?: number; cadence?: number; heartRate?: number }
		>,
	) {
		const trainer = new SimulatedTrainer();
		return createRideSession({ trainer, workout, ftp: 200, readings });
	}

	it('shows the power meter rather than the trainer', async () => {
		const session = rideWith(() => ({
			'power-meter': { watts: 213, at: 0 },
		}));
		await startRiding(session);
		session.onSample({ watts: 200, cadence: 85, at: 0 });

		expect(session.sample?.watts).toBe(213);
		session.stop();
	});

	it('records heart rate so it reaches the .fit export', async () => {
		const session = rideWith(() => ({
			'heart-rate': { heartRate: 148, at: 0 },
		}));
		await startRiding(session);
		session.onSample({ watts: 200, cadence: 85, at: 0 });

		expect(session.recording.at(-1)?.heartRate).toBe(148);
		// And the graph's heart line (#4426).
		expect(session.trace.at(-1)?.h).toBe(148);
		session.stop();
	});

	it('records zero heart rate when nothing reports it, which the encoder omits', async () => {
		const session = ride();
		await startRiding(session);
		session.onSample({ watts: 200, cadence: 85, at: 0 });

		expect(session.recording.at(-1)?.heartRate).toBe(0);
		// No strap, no heart line (#4426).
		expect(session.trace.at(-1)).not.toHaveProperty('h');
		session.stop();
	});

	it('loses an HR hold when the strap goes silent, though samples keep coming (#3517)', async () => {
		let t = 0;
		const session = createRideSession({
			trainer: new SimulatedTrainer(),
			workout: {
				name: 'hold',
				steps: [
					{
						type: 'steady',
						seconds: 120,
						target: 0.65,
						hrHigh: 145,
						hrHold: true,
					},
				],
			},
			ftp: 200,
			now: () => t,
			// The strap's last reading, at 0: it went out of range after that.
			readings: () => ({ 'heart-rate': { heartRate: 140, at: 0 } }),
		});
		await startRiding(session);
		for (; t <= 4000; t += 1000) {
			session.onSample({ watts: 130, cadence: 90, at: t });
			session.tick();
		}
		expect(session.hrHoldLost).toBe(true);
		session.stop();
	});

	it('auto-pauses on the cadence sensor, not the trainer estimate', async () => {
		// Kickr cadence is firmware-estimated and drops out on sprint-to-easy
		// transitions (RESEARCH.md §11); a real sensor saying 0 is the truth.
		const session = rideWith(() => ({ cadence: { cadence: 0, at: 0 } }));
		await startRiding(session);
		for (let i = 0; i < DEFAULTS.pauseAfterSeconds; i++) {
			session.onSample({ watts: 0, cadence: 80, at: i * 1000 });
			session.tick();
		}

		expect(session.state).toBe('autopaused');
		session.stop();
	});
});

describe("the count-in (#1800, docs/SPEC.md's session lifecycle)", () => {
	it('holds the clock for COUNTDOWN_SECONDS before the ride runs', async () => {
		const session = ride();
		await session.start();
		expect(session.state).toBe('countdown');
		expect(session.countdownRemaining).toBe(COUNTDOWN_SECONDS);

		// The seconds a rider is climbing back onto the bike: the workout
		// clock stays at zero and the record stays empty through all of them.
		for (let second = 1; second <= COUNTDOWN_SECONDS - 1; second++) {
			session.onSample({ watts: 0, cadence: 0, at: second * 1000 });
			session.tick();
			expect(session.state).toBe('countdown');
			expect(session.countdownRemaining).toBe(COUNTDOWN_SECONDS - second);
			expect(session.elapsed).toBe(0);
			expect(session.recording).toHaveLength(0);
		}

		session.tick();
		expect(session.state).toBe('running');
		expect(session.countdownRemaining).toBe(0);
		expect(session.elapsed).toBe(0);
		session.stop();
	});

	it("writes the first block's target only once the count-in ends", async () => {
		const trainer = new SimulatedTrainer();
		const erg = vi.spyOn(trainer, 'setTargetPower');
		const session = createRideSession({ trainer, workout, ftp: 200 });
		await session.start();
		// Half the bug: the target used to land at Start, so the trainer was
		// already holding 200 W while the rider walked back to the bike.
		expect(erg).not.toHaveBeenCalled();
		expect(session.target).toBe(0);

		session.tick(COUNTDOWN_SECONDS);
		expect(erg).toHaveBeenCalledWith(200);
		expect(session.target).toBe(200);
		session.stop();
	});

	it('cannot be started twice', async () => {
		const trainer = new SimulatedTrainer();
		const connect = vi.spyOn(trainer, 'connect');
		const session = createRideSession({ trainer, workout, ftp: 200 });
		// Both taps in flight before either resolves — the count-in leaves the
		// Start button on screen for three seconds.
		await Promise.all([session.start(), session.start(), session.start()]);
		expect(connect).toHaveBeenCalledTimes(1);
		expect(session.countdownRemaining).toBe(COUNTDOWN_SECONDS);

		session.tick(COUNTDOWN_SECONDS);
		expect(session.state).toBe('running');
		// And not from a ride already under way: a second start would rewind
		// the clock and re-subscribe to the same trainer.
		pedal(session, 200, 90, 4);
		await session.start();
		expect(session.state).toBe('running');
		expect(session.elapsed).toBe(4);
		session.stop();
	});

	it('goes back to idle when the rider aborts it, trainer still paired', async () => {
		const trainer = new SimulatedTrainer();
		const gone = vi.spyOn(trainer, 'disconnect');
		const session = createRideSession({ trainer, workout, ftp: 200 });
		await session.start();
		expect(session.state).toBe('countdown');
		session.tick();

		// Not an End: nothing was ridden, so the connection survives and goes
		// back to the caller, whose pairing grid holds it again (#2615).
		expect(session.abort()).toBe(trainer);
		expect(session.state).toBe('idle');
		expect(session.countdownRemaining).toBe(0);
		expect(soloRide.active).toBe(false);
		expect(gone).not.toHaveBeenCalled();
		// And the session is not wedged half-started: a stale tick moves
		// nothing.
		session.tick();
		expect(session.elapsed).toBe(0);
		expect(session.recording).toHaveLength(0);
	});

	it('aborts nothing once the ride is running', async () => {
		const session = ride();
		await startRiding(session);
		pedal(session, 200, 90, 2);
		session.abort();
		expect(session.state).toBe('running');
		session.stop();
	});
});

describe('soloRide', () => {
	it('is active from start until the ride ends, by stop or by the clock', async () => {
		const stopped = ride();
		await startRiding(stopped);
		expect(soloRide.active).toBe(true);
		stopped.stop();
		expect(soloRide.active).toBe(false);

		const finished = ride();
		await startRiding(finished);
		expect(soloRide.active).toBe(true);
		pedal(finished, 200, 90, 120);
		expect(finished.state).toBe('done');
		expect(soloRide.active).toBe(false);
	});
});

describe('the execution score (#795)', () => {
	// SPEC: "% of riding seconds inside the band, weighted by step intensity
	// (each second weighs target/FTP) ... Warmup/cooldown/freeride excluded."
	// The server has always scored it that way; this side counted samples
	// equally and included the warmup, so one ride produced two numbers.
	const workout: Workout = {
		name: 'weighted',
		steps: [
			{ type: 'warmup', seconds: 10, from: 0.4, to: 0.4 },
			{ type: 'steady', seconds: 10, target: 1.0 }, // 200 W, weight 1.0
			{ type: 'steady', seconds: 10, target: 0.5 }, //100 W, weight 0.5
		],
	};

	function scored(watts: (second: number) => number, bias = 1) {
		const trainer = new SimulatedTrainer();
		const session = createRideSession({ trainer, workout, ftp: 200 });
		return { session, trainer, watts, bias };
	}

	async function ride(
		setup: ReturnType<typeof scored>,
		seconds = 30,
	): Promise<number> {
		await startRiding(setup.session);
		for (let i = 0; i < Math.round((setup.bias - 1) / DEFAULTS.biasStep); i++)
			setup.session.nudgeBias(DEFAULTS.biasStep);
		for (let i = 0; i > Math.round((setup.bias - 1) / DEFAULTS.biasStep); i--)
			setup.session.nudgeBias(-DEFAULTS.biasStep);
		for (let second = 0; second < seconds; second++) {
			setup.session.onSample({
				watts: setup.watts(second),
				cadence: 90,
				at: second * 1000,
			});
			setup.session.tick();
		}
		const value = setup.session.execution;
		setup.session.stop();
		return value;
	}

	it('ignores the warmup, whatever the rider does in it', async () => {
		// Nothing at all in the warmup, then both blocks exactly on target.
		const on = (second: number) => (second < 10 ? 30 : second < 20 ? 200 : 100);
		expect(await ride(scored(on))).toBeCloseTo(1, 5);
	});

	it('weighs a hard block more than an easy one', async () => {
		// Nail the hard block (weight 1.0), miss the easy one (weight 0.5):
		// 1.0 / 1.5 = 2/3, not the unweighted 1/2.
		const half = (second: number) =>
			second < 10 ? 80 : second < 20 ? 200 : 300;
		expect(await ride(scored(half))).toBeCloseTo(2 / 3, 5);
	});

	it("scores against the rider's own biased target", async () => {
		// At −20 % the blocks want 160 W and 80 W. Riding those is a perfect
		// ride; riding the prescribed 200/100 is not.
		const own = (second: number) => (second < 10 ? 80 : second < 20 ? 160 : 80);
		expect(await ride(scored(own, 0.8))).toBeCloseTo(1, 5);
		const prescribed = (second: number) =>
			second < 10 ? 80 : second < 20 ? 200 : 100;
		expect(await ride(scored(prescribed, 0.8))).toBeCloseTo(0, 5);
	});
});

// A trainer notifying four times inside one second is one second of riding
// (audit 2026-09-09): the record is read as one entry per second by the
// summary, the .fit and the server's XP.
describe('the ride record', () => {
	it('admits one sample per ride second however often the trainer notifies', async () => {
		const session = ride();
		await startRiding(session);
		for (let i = 0; i < 4; i++)
			session.onSample({ watts: 200, cadence: 90, at: i * 250 });
		expect(session.recording.length).toBe(1);
		session.tick();
		session.onSample({ watts: 210, cadence: 90, at: 1000 });
		expect(session.recording.length).toBe(2);
		session.stop();
	});
});

// The HUD feed comes from the session, not the screen (#1665): it follows
// the ride off /ride, and it says when the trainer has gone quiet instead
// of showing a confident 0.
describe('the HUD feed (#1665)', () => {
	it('publishes each tick, with the fault the screen would show', async () => {
		vi.useFakeTimers();
		let t = 0;
		const trainer = new SimulatedTrainer();
		const session = createRideSession({
			trainer,
			workout,
			ftp: 200,
			now: () => t,
		});
		await startRiding(session);
		hud.published.length = 0;
		session.onSample({ watts: 150, cadence: 90, at: 0 });
		session.tick();
		expect(hud.published.at(-1)).toMatchObject({ watts: 150 });
		expect(hud.published.at(-1)?.fault).toBeUndefined();

		t = SIGNAL_LOST_MS + 1000;
		session.tick();
		expect(hud.published.at(-1)).toMatchObject({
			watts: 150,
			fault: 'trainer',
		});
		vi.useRealTimers();
	});

	// The rider who alt-tabbed away from a trainer that reports cadence or
	// speed and never watts (#1849): it delivers no first sample at all, so a
	// fault rule of the shape `sample && …` never fires and the one surface
	// they are looking at says nothing (#2200). Silence counts from the clock.
	it('says the trainer is quiet when no sample ever arrives', async () => {
		vi.useFakeTimers();
		let t = 0;
		const trainer = new SimulatedTrainer();
		const session = createRideSession({
			trainer,
			workout,
			ftp: 200,
			now: () => t,
		});
		await startRiding(session);
		hud.published.length = 0;

		session.tick();
		expect(hud.published.at(-1)?.fault).toBeUndefined();

		t = SIGNAL_LOST_MS + 1000;
		session.tick();
		expect(hud.published.at(-1)).toMatchObject({ watts: 0, fault: 'trainer' });
		vi.useRealTimers();
	});
});

describe('the trace the graph draws (#2017)', () => {
	// It is keyed on the workout clock and drawn across the whole ride, so
	// dropping the oldest entries erased the start of the line rather than
	// scrolling it. Past 15 minutes every surface reading it — the riding
	// screen, the TV mode, the saved summary — began at elapsed − 900.
	it('keeps the start of a ride longer than a quarter-hour', async () => {
		const session = createRideSession({
			trainer: new SimulatedTrainer(),
			workout: {
				name: 'an hour',
				steps: [{ type: 'steady', seconds: 3600, target: 0.7 }],
			},
			ftp: 200,
		});
		await startRiding(session);
		// Twenty minutes, past the 900 the trace used to keep.
		for (let i = 0; i < 1200; i++) {
			session.onSample({ watts: 140 + (i % 20), cadence: 90, at: i * 1000 });
			session.tick();
		}

		expect(session.trace.length).toBe(1200);
		expect(session.trace[0].t).toBe(0);
		expect(session.trace[0].w).toBe(140);
		await session.stop();
	});
});

// A rider who gets off during the cooldown and walks away (#2622): the ride
// sat auto-paused all night, recording 0 W, and End next morning filed a
// nine-hour ride the server refuses. Stopped for docs/SPEC.md's ten minutes,
// it ends itself, and the stopped run is not part of it.
describe('a solo ride left stopped', () => {
	/** Seconds of rider behaviour on one continuous wall clock, from `from`. */
	function feed(
		session: ReturnType<typeof ride>,
		watts: number,
		cadence: number,
		seconds: number,
		from: number,
	): number {
		for (let i = 0; i < seconds; i++) {
			session.onSample({ watts, cadence, at: (from + i) * 1000 });
			session.tick();
		}
		return from + seconds;
	}
	const stopped = DEFAULTS.pauseAfterSeconds + DEFAULTS.stoppedEndsAfterSeconds;

	it('ends itself once stopped long enough, with the stopped tail trimmed', async () => {
		const session = ride();
		await startRiding(session);
		const t = feed(session, 200, 90, 30, 0);
		expect(session.recording).toHaveLength(30);

		feed(session, 0, 0, stopped - 10, t);
		expect(session.state).toBe('autopaused');
		feed(session, 0, 0, 10, t + stopped - 10);
		expect(session.state).toBe('done');
		// Thirty seconds were ridden; the stop is not a part of the ride.
		expect(session.recording).toHaveLength(30);
		expect(session.recording.every((s) => s.watts === 200)).toBe(true);
	});

	it('counts each stop afresh, so a long ride with short stops rides on', async () => {
		const session = ride();
		await startRiding(session);
		let t = feed(session, 200, 90, 10, 0);
		t = feed(session, 0, 0, stopped - 30, t);
		expect(session.state).toBe('autopaused');
		// Back on the bike: the resume countdown, then riding again.
		t = feed(session, 200, 90, DEFAULTS.resumeCountdown + 5, t);
		expect(session.state).toBe('running');
		t = feed(session, 0, 0, stopped - 30, t);
		expect(session.state).toBe('autopaused');
		session.stop();
	});
});

describe('a heart-rate hold (#67, ADR-0008)', () => {
	it('carries no weight in execution', async () => {
		const session = createRideSession({
			trainer: new SimulatedTrainer(),
			workout: {
				name: 'hold',
				steps: [
					{
						type: 'steady',
						seconds: 120,
						target: 0.65,
						hrHigh: 145,
						hrHold: true,
					},
				],
			},
			ftp: 200,
		});
		await startRiding(session);
		for (let i = 0; i < 30; i++) {
			session.onSample({
				watts: 130,
				cadence: 90,
				heartRate: 140,
				at: i * 1000,
			});
			session.tick();
		}
		expect(session.target).toBe(130);
		expect(session.scored).toBe(false);
		session.stop();
	});
});

// The 3-2-1 before a harder block, off the ride's own clock: what the rider
// does in those seconds must neither repeat one nor lose the next count.
describe('leadIn', () => {
	const harder: Workout = {
		name: 'harder',
		steps: [
			{ type: 'steady', seconds: 30, target: 0.5 },
			{ type: 'steady', seconds: 30, target: 1 },
		],
	};
	async function threeBefore() {
		const session = createRideSession({
			trainer: new SimulatedTrainer(),
			workout: harder,
			ftp: 200,
		});
		await session.start();
		expect(session.leadIn).toBeUndefined();
		session.tick(COUNTDOWN_SECONDS);
		expect(session.leadIn).toBe(0);
		session.tick(27);
		return session;
	}

	it('counts to the block, and stands while the rider pauses', async () => {
		const session = await threeBefore();
		expect(session.leadIn).toBe(3);
		session.pause();
		expect(session.leadIn).toBeUndefined();
		session.stop();
		expect(session.leadIn).toBeUndefined();
	});

	it('lets go on Skip and on +1 min, and counts again where the block now ends', async () => {
		const skipped = await threeBefore();
		skipped.skip();
		expect(skipped.leadIn).toBe(0);
		const longer = await threeBefore();
		longer.extend(60);
		expect(longer.leadIn).toBe(0);
		longer.tick(60);
		expect(longer.leadIn).toBe(3);
	});
});
