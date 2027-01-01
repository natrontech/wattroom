import { channelAddress } from '#lib/channel/address.ts';
// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';
import type { RiderMetrics } from '#lib/protocol.ts';
import type {
	SimParams,
	Trainer,
	TrainerSample,
	TrainerStatus,
} from '#lib/ble/trainer.ts';
import { SPRINT_LEAD_SECONDS } from '#lib/workout/sprint-window.svelte.ts';
import { SIGNAL_LOST_MS } from '#lib/workout/ride-state.ts';
import { effortOf, inRecoveryValley } from '#lib/roadside.ts';
import { createFreeRide } from '#lib/ride/free-ride.svelte.ts';

// The socket's own dependencies, silenced: IndexedDB, and the module the
// tick's clock window lives in stays real (it only does arithmetic).
const played = vi.hoisted(() => [] as string[]);
vi.mock('#lib/sound/cues.ts', () => ({
	play: (id: string) => played.push(id),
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

/** A voice channel's socket, opened but never dialled. */
class FakeSocket {
	static readonly CONNECTING = 0;
	static readonly OPEN = 1;
	static readonly CLOSING = 2;
	static readonly CLOSED = 3;
	static last: FakeSocket | null = null;
	readyState = FakeSocket.OPEN;
	onopen: (() => void) | null = null;
	onmessage: ((event: { data: string }) => void) | null = null;
	onclose: (() => void) | null = null;
	sent: string[] = [];
	constructor(public url: string) {
		FakeSocket.last = this;
	}
	send(data: string) {
		this.sent.push(data);
	}
	close() {
		this.readyState = FakeSocket.CLOSED;
	}
}
globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;

const { createChannelLive } = await import('#lib/channel/live.svelte.ts');
const { createRide } = await import('./ride.svelte');

/** A trainer that is only ever asked to hand over samples. */
class FakeTrainer implements Trainer {
	status: TrainerStatus = 'connected';
	// As a real trainer: in ERG until the first SIM write, and back on the next target.
	mode: 'erg' | 'sim' = 'erg';
	private listener: ((sample: TrainerSample) => void) | null = null;
	constructor(readonly name = 'Kickr') {}
	async connect() {}
	disconnected = false;
	async disconnect() {
		this.disconnected = true;
	}
	/** Every actuator command, in order — what the sprint effect is judged on. */
	commands: string[] = [];
	async setTargetPower(watts: number) {
		this.mode = 'erg';
		this.commands.push(`erg:${watts}`);
	}
	async setSimulation(road: SimParams) {
		this.mode = 'sim';
		// At FTMS resolution: a composed grade is 4.000000000000001 on the way.
		this.commands.push(`sim:${Math.round(road.gradePct * 100) / 100}`);
	}
	onSample(cb: (sample: TrainerSample) => void) {
		this.listener = cb;
		return () => (this.listener = null);
	}
	private statusListener: ((s: TrainerStatus) => void) | null = null;
	onStatus(cb: (s: TrainerStatus) => void) {
		this.statusListener = cb;
		return () => (this.statusListener = null);
	}
	giveUp() {
		this.status = 'disconnected';
		this.statusListener?.('disconnected');
	}
	/** The link dropping and coming back, as the driver reports it. */
	blip() {
		this.status = 'connecting';
		this.statusListener?.('connecting');
		this.status = 'connected';
		this.statusListener?.('connected');
	}
	/**
	 * One ~1 Hz reading, as the BLE layer would deliver it — a second apart,
	 * under fake timers too: the guards count seconds (#1798), and three
	 * readings stamped with one frozen Date.now() are one second, not three.
	 */
	#at = 0;
	pedal(watts: number, cadence = 90, heartRate?: number) {
		this.#at = Math.max(this.#at + 1000, Date.now());
		this.listener?.({ watts, cadence, heartRate, at: this.#at });
	}
}

/** A free ride nobody armed: the trainer sits on today's flat road. */
const idleFree = {
	armed: false,
	mode: 'grade' as 'grade' | 'watts',
	grade: 0,
	watts: 110,
	road: null,
	targetWatts: 0,
	second() {},
	nudge() {},
};

function seqsSentOn(socket: FakeSocket): number[] {
	return socket.sent
		.map((line) => JSON.parse(line) as { metrics?: RiderMetrics })
		.flatMap((message) => (message.metrics ? [message.metrics.seq] : []));
}

describe('the seq stream (#522)', () => {
	// The server dedupes the ride record by seq for the whole session, so a
	// counter that restarts inside one session makes every sample after the
	// restart collide with one already recorded and vanish. The live tiles
	// never consult the record, which is why this read as half working: the
	// numbers moved, the saved ride kept nothing. The seq belongs to the
	// socket session, so nothing shorter-lived can restart it.
	it('carries on across a rebuilt ride', async () => {
		const live = createChannelLive(channelAddress('c', 'mfw', 'MFW'));
		const socket = FakeSocket.last!;
		const deps = {
			live,
			profile: {
				current: {
					ftp: 200,
					shareHr: true,
					singleSpeed: false,
					sprintGrade: 5,
				},
			},
			recording: { record() {} } as never,
			myId: () => 'me',
			shared: () => undefined,
			joined: () => true,
			free: idleFree,
			segments: () => [],
		};

		let first!: ReturnType<typeof createRide>;
		const disposeFirst = $effect.root(() => {
			first = createRide(deps);
		});
		const one = new FakeTrainer('first');
		await first.ride(one);
		one.pedal(180);
		one.pedal(185);
		first.unpair();
		disposeFirst();

		let second!: ReturnType<typeof createRide>;
		const disposeSecond = $effect.root(() => {
			second = createRide(deps);
		});
		const two = new FakeTrainer('second');
		await second.ride(two);
		two.pedal(190);
		two.pedal(195);
		disposeSecond();

		expect(seqsSentOn(socket)).toEqual([1, 2, 3, 4]);
		live.close();
	});
});

describe('a sprint the ticks stop under (#789)', () => {
	/** Svelte settles its effects on a microtask; flushSync alone does not. */
	const settle = async () => {
		await Promise.resolve();
		flushSync();
	};

	afterEach(() => {
		vi.useRealTimers();
	});

	function rider() {
		const live = createChannelLive(channelAddress('c', 'mfw', 'MFW'));
		const socket = FakeSocket.last!;
		const deps = {
			live,
			profile: {
				current: {
					ftp: 200,
					shareHr: true,
					// The single-speed command is the loud one: 2xFTP held
					// against a rider who cannot shift out of it.
					singleSpeed: true,
					sprintGrade: 5,
				},
			},
			recording: { record() {} } as never,
			myId: () => 'me',
			shared: () => undefined,
			joined: () => true,
			free: idleFree,
			segments: () => [],
		};
		return { live, socket, deps };
	}

	/** One tick carrying a sprint window that opens now and runs 10 s. */
	function sprintTick(socket: FakeSocket, at: number) {
		socket.onmessage!({
			data: JSON.stringify({
				tick: { at, sprint: { startsAtMs: at, endsAtMs: at + 10_000 } },
			}),
		});
	}

	it('releases the sprint command when its window passes', async () => {
		vi.useFakeTimers();
		const { live, socket, deps } = rider();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();

		sprintTick(socket, Date.now());
		await settle();
		expect(trainer.commands.at(-1)).toBe('erg:400');

		// The socket drops here: no further ticks, so the last one's `at` sits
		// inside the window forever. The window still has to end.
		await vi.advanceTimersByTimeAsync(11_000);
		await settle();
		expect(trainer.commands.at(-1)).toBe('sim:0');

		dispose();
		live.close();
	});

	it('holds the sprint for as long as the window actually runs', async () => {
		vi.useFakeTimers();
		const { live, socket, deps } = rider();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();

		sprintTick(socket, Date.now());
		await settle();
		await vi.advanceTimersByTimeAsync(5_000);
		await settle();
		expect(trainer.commands.at(-1)).toBe('erg:400');

		dispose();
		live.close();
	});
});

/** A session mid-interval: the shared timeline is running and asks for 200 W. */
function inASession() {
	const live = createChannelLive(channelAddress('c', 'mfw', 'MFW'));
	const socket = FakeSocket.last!;
	const deps = {
		live,
		profile: {
			current: {
				ftp: 200,
				shareHr: true,
				singleSpeed: false,
				sprintGrade: 5,
			},
		},
		recording: { record() {} } as never,
		myId: () => 'me',
		shared: () => ({ phase: 'running', elapsed: 10 }),
		joined: () => true,
		free: idleFree,
		segments: () => [
			{
				kind: 'steady' as const,
				startSeconds: 0,
				seconds: 600,
				fromFraction: 1,
				toFraction: 1,
				stepPath: [0],
			},
		],
	};
	return { live, socket, deps };
}

describe('the personal guards in a group ride (#788)', () => {
	const settle = async () => {
		await Promise.resolve();
		flushSync();
	};

	it('knows its own reading, for the equipment screen (#1799)', async () => {
		const { deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();
		expect(ride.reading).toBeUndefined();
		trainer.pedal(210, 88);
		await settle();
		expect(ride.reading).toBe('210 W · 88 rpm');
		ride.unpair();
		expect(ride.reading).toBeUndefined();
		dispose();
	});

	// Every place that asks "is there a trainer?" then offers to pair one.
	it('counts a trainer its driver gave up on as none, and says why', async () => {
		const { deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		trainer.giveUp();
		await settle();
		expect(ride.fault).toBe('lost');
		expect(ride.trainer).toBeNull();
		expect(ride.error).toMatch(/pair it again/);
		expect(ride.handOff()).toBeNull();
		dispose();
	});

	// It would keep its own retry loop, and come back later beside the trainer
	// the rider paired since.
	it('lets go of a trainer that did not connect', async () => {
		const { deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		trainer.status = 'disconnected';
		trainer.connect = () => Promise.reject(new Error('No answer'));
		await ride.ride(trainer);
		expect(ride.error).toBe('No answer');
		expect(ride.trainer).toBeNull();
		expect(trainer.disconnected).toBe(true);
		dispose();
	});

	// A solo ride started from /ride takes the trainer a voice channel holds
	// (#2635): handed over still connected, not dropped and paired again.
	it('hands its trainer over connected, and stops reading it', async () => {
		const { deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();
		expect(ride.handOff()).toBe(trainer);
		expect(trainer.disconnected).toBe(false);
		expect(ride.trainer).toBeNull();
		trainer.pedal(210, 88);
		await settle();
		expect(ride.reading).toBeUndefined();
		expect(ride.handOff()).toBeNull();
		dispose();
	});

	// A reattach mid-block re-asserts the target (#1846): the driver re-took
	// control, the target had not changed, and the effect had nothing to
	// say — the trainer held no ERG for the rest of the block.
	it('says the target again when the link comes back', async () => {
		vi.useFakeTimers();
		const { deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();
		expect(ride.target).toBe(200);
		const before = trainer.commands.length;
		trainer.blip();
		await settle();
		expect(trainer.commands.slice(before)).toEqual(['erg:200']);
		dispose();
		vi.useRealTimers();
	});

	it('releases the target when the rider stops, leaving the session clock alone', async () => {
		vi.useFakeTimers();
		const { live, deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();
		expect(ride.target).toBe(200);

		for (let i = 0; i < 3; i++) trainer.pedal(0, 0);
		await settle();
		expect(ride.guard).toBe('autopaused');
		expect(ride.target).toBe(0);
		expect(trainer.commands.at(-1)).toBe('sim:0');
		// The session's own timeline is untouched: the shared clock still says
		// running, and this rider's guard is nobody else's business.
		expect(deps.shared().phase).toBe('running');

		// Pedalling again starts the countdown, not a snap back to target.
		trainer.pedal(180);
		await settle();
		expect(ride.guard).toBe('resuming');
		expect(ride.guardResumeIn).toBe(3);
		await vi.advanceTimersByTimeAsync(3000);
		await settle();
		expect(ride.guard).toBe('running');
		expect(ride.target).toBe(200);

		dispose();
		live.close();
		vi.useRealTimers();
	});

	it('releases the target when cadence collapses under it', async () => {
		vi.useFakeTimers();
		const { live, deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();

		// Five seconds grinding at 40 rpm against a 200 W target.
		for (let i = 0; i < 5; i++) trainer.pedal(120, 40);
		await settle();
		expect(ride.target).toBe(0);
		expect(trainer.commands.at(-1)).toBe('sim:0');

		dispose();
		live.close();
		vi.useRealTimers();
	});

	// The spiral's ten seconds are the middle of the interval (#3022): read
	// off the trainer's released 0, they were a recovery valley, and a bottle
	// held through the block popped in the rider's hardest moment.
	it('still asks the block of a rider the spiral released, and nothing of one who stopped', async () => {
		vi.useFakeTimers();
		const { live, deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();
		const valley = () =>
			inRecoveryValley(effortOf(ride.effort, undefined, 'me'));

		for (let i = 0; i < 5; i++) trainer.pedal(120, 40);
		await settle();
		expect(ride.spiralActive).toBe(true);
		expect(ride.target).toBe(0);
		expect(ride.effort.targetWatts).toBe(200);
		expect(valley()).toBe(false);

		for (let i = 0; i < 3; i++) trainer.pedal(0, 0);
		await settle();
		expect(ride.guard).toBe('autopaused');
		expect(valley()).toBe(true);

		dispose();
		live.close();
		vi.useRealTimers();
	});

	it('leaves a spectator’s trainer alone until they join (ADR-0059)', async () => {
		const { live, deps } = inASession();
		let joined = $state(false);
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide({ ...deps, joined: () => joined });
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		trainer.pedal(150, 90);
		await settle();
		expect(ride.target).toBe(0);
		expect(trainer.commands).not.toContain('erg:200');

		joined = true;
		await settle();
		expect(ride.target).toBe(200);
		expect(trainer.commands.at(-1)).toBe('erg:200');

		dispose();
		live.close();
	});

	// #3027: on a road, grade mode rides the road's felt grade, never a
	// hand-set one, and the dot moves by the watts the trainer reports.
	it('rides the road’s felt grade on a free ride on a road', async () => {
		const { live, deps, socket } = inASession();
		let free!: ReturnType<typeof createFreeRide>;
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			free = createFreeRide({ ftp: () => 250, kg: () => 75 });
			free.arm();
			free.ride({
				id: 'route-1',
				name: 'Test climb',
				road: {
					length: 2000,
					heights: Array.from({ length: 101 }, (_, i) => 100 + 0.8 * i),
					turns: Array<number>(100).fill(0),
				},
			});
			ride = createRide({ ...deps, joined: () => false, free });
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		trainer.pedal(250, 90);
		await settle();
		expect(trainer.commands.at(-1)).toBe('sim:0');
		await new Promise((resolve) => setTimeout(resolve, 600));
		// 4 % felt at half (docs/SPEC.md "Felt grade").
		expect(trainer.commands.at(-1)).toBe('sim:2');
		trainer.pedal(250, 90);
		await settle();
		expect(free.road!.m).toBeGreaterThan(0);
		// Each sample says where on the road its second began (#3117).
		const began = free.road!.m;
		trainer.pedal(250, 90);
		await settle();
		const m = socket.sent
			.map((s) => JSON.parse(s).metrics?.m)
			.filter((at) => at !== undefined);
		expect(m.at(-1)).toBeCloseTo(began, 1);

		dispose();
		live.close();
	});

	it('says no place on a road while the session rides the trainer (#3117)', async () => {
		const { live, deps, socket } = inASession();
		const free = { ...idleFree, armed: true, road: { m: 640 } as never };
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide({ ...deps, free });
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		trainer.pedal(250, 90);
		await settle();
		const sent = socket.sent.flatMap((s) => JSON.parse(s).metrics ?? []);
		expect(sent.length).toBeGreaterThan(0);
		expect(sent.every((s: { m?: number }) => s.m === undefined)).toBe(true);
		dispose();
		live.close();
	});

	// Everest together (#3193): riding together, each sample says the free
	// ride's metres climbed for the hub's crew sum; anywhere else, never.
	it.each([
		{ together: true, want: [12.3] },
		{ together: false, want: [] },
	])(
		'says its climb on a road only riding together: $together',
		async ({ together, want }) => {
			const { live, deps, socket } = inASession();
			const free = { ...idleFree, armed: true, road: { m: 640 } as never };
			let ride!: ReturnType<typeof createRide>;
			const dispose = $effect.root(() => {
				ride = createRide({
					...deps,
					joined: () => false,
					shared: () => ({ phase: 'running', elapsed: 10, together }),
					climbed: () => 12.34,
					free,
				});
			});
			const trainer = new FakeTrainer();
			await ride.ride(trainer);
			trainer.pedal(250, 90);
			await settle();
			const sent = socket.sent.flatMap((s) => JSON.parse(s).metrics ?? []);
			expect(sent.length).toBeGreaterThan(0);
			expect([
				...new Set(sent.flatMap((s: { climbed?: number }) => s.climbed ?? [])),
			]).toEqual(want);
			dispose();
			live.close();
		},
	);

	it('rides a spectator’s free ride on the grade or the watts they set (ADR-0059)', async () => {
		const { live, deps } = inASession();
		const free = { ...idleFree, armed: true, grade: 4 };
		const seconds: number[] = [];
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide({
				...deps,
				joined: () => false,
				free: { ...free, second: (s) => seconds.push(s.watts) },
			});
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		trainer.pedal(150, 90);
		await settle();
		// Out of ERG the flat comes first (ADR-0084), then the grade.
		expect(trainer.commands.at(-1)).toBe('sim:0');
		await new Promise((resolve) => setTimeout(resolve, 600));
		expect(trainer.commands.at(-1)).toBe('sim:4');
		expect(seconds).toEqual([150]);
		dispose();

		const watts = $effect.root(() => {
			ride = createRide({
				...deps,
				joined: () => false,
				free: {
					...idleFree,
					armed: true,
					mode: 'watts',
					watts: 130,
					targetWatts: 130,
				},
			});
		});
		const second = new FakeTrainer();
		await ride.ride(second);
		await settle();
		expect(ride.target).toBe(130);
		expect(second.commands.at(-1)).toBe('erg:130');
		watts();
		live.close();
	});

	// #3328/#3329: one pair of controls — the session's bias, the free
	// ride's watts, a gear on its grade — and the keys bind while it acts.
	it('makes a session, a free ride in watts and one on a grade easier or harder', async () => {
		const { live, deps } = inASession();
		let joined = $state(true);
		let mode = $state<'grade' | 'watts'>('watts');
		let watts = $state(130);
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide({
				...deps,
				joined: () => joined,
				free: {
					...idleFree,
					armed: true,
					grade: 4,
					get mode() {
						return mode;
					},
					get watts() {
						return watts;
					},
					get targetWatts() {
						return mode === 'watts' ? watts : 0;
					},
					nudge: (dir) => (watts += 10 * dir),
				},
			});
		});
		expect(ride.shifting).toBe(false);
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();
		expect(ride.shifting).toBe(true);

		expect(ride.easierHarder(1)).toEqual({ moved: true });
		expect(ride.bias).toBe(1.01);
		expect(watts).toBe(130);

		joined = false;
		await settle();
		expect(ride.easierHarder(-1)).toEqual({ moved: true });
		expect(watts).toBe(120);
		expect(ride.bias).toBe(1.01);

		mode = 'grade';
		await settle();
		expect(ride.easierHarder(1)).toEqual({ moved: true });
		expect(watts).toBe(120);

		dispose();
		live.close();
	});

	it('leaves a rider resting between sessions alone', async () => {
		// Nothing is being asked of them, so there is nothing to release — and
		// "Paused — you stopped pedalling" over a channel with no session running
		// is noise, not status.
		vi.useFakeTimers();
		const { live, deps } = inASession();
		deps.shared = () => ({ phase: 'idle', elapsed: 0 });
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();

		for (let i = 0; i < 10; i++) trainer.pedal(0, 0);
		await settle();
		expect(ride.guard).toBe('running');

		dispose();
		live.close();
		vi.useRealTimers();
	});

	it('still hands a sprint to a rider the guard had paused', async () => {
		// The guards infer that the rider left; the klaxon is an announced
		// event they are about to answer. A rider sitting at zero when it
		// sounds would otherwise never be given the hill.
		vi.useFakeTimers();
		const { live, socket, deps } = inASession();
		deps.profile.current.singleSpeed = true;
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();

		for (let i = 0; i < 3; i++) trainer.pedal(0, 0);
		await settle();
		expect(ride.guard).toBe('autopaused');

		const at = Date.now();
		socket.onmessage!({
			data: JSON.stringify({
				tick: { at, sprint: { startsAtMs: at, endsAtMs: at + 10_000 } },
			}),
		});
		await settle();
		expect(trainer.commands.at(-1)).toBe('erg:400');

		dispose();
		live.close();
		vi.useRealTimers();
	});
});

describe("a workout's own sprint block (#2014)", () => {
	/** Svelte settles its effects on a microtask; flushSync alone does not. */
	const settle = async () => {
		await Promise.resolve();
		flushSync();
	};

	afterEach(() => {
		vi.useRealTimers();
	});

	// 60 s at 60 %, then the sprint, then 60 % again — the shape of every
	// workout the report came off.
	const segments = [
		{
			kind: 'steady' as const,
			startSeconds: 0,
			seconds: 60,
			fromFraction: 0.6,
			toFraction: 0.6,
			stepPath: [0],
		},
		{
			kind: 'sprint' as const,
			startSeconds: 60,
			seconds: 15,
			stepPath: [1],
		},
		{
			kind: 'steady' as const,
			startSeconds: 75,
			seconds: 60,
			fromFraction: 0.6,
			toFraction: 0.6,
			stepPath: [2],
		},
	];

	/**
	 * A session ride whose shared clock the test moves. The clock is $state
	 * because that is what the session's own is: a tick moves it and everything
	 * downstream recomputes.
	 */
	function riding() {
		const live = createChannelLive(channelAddress('c', 'mfw', 'MFW'));
		let elapsed = $state(0);
		const deps = {
			live,
			profile: {
				current: {
					ftp: 200,
					shareHr: true,
					singleSpeed: false,
					sprintGrade: 5,
				},
			},
			recording: { record() {} } as never,
			myId: () => 'me',
			shared: () => ({ phase: 'running', elapsed }),
			joined: () => true,
			free: idleFree,
			segments: () => segments,
		};
		return {
			live,
			deps,
			seek(to: number) {
				elapsed = to;
			},
		};
	}

	// `targetAt` has no target for a sprint block, and a session folded that
	// null into 0 — which in ERG is a freewheel, not a sprint. The rider
	// pedalled against nothing for the whole block and reported exactly that.
	it('flips to slope rather than writing ERG 0', async () => {
		vi.useFakeTimers();
		const { live, deps, seek } = riding();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();
		expect(trainer.commands.at(-1)).toBe('erg:120');

		trainer.commands.length = 0;
		seek(61);
		await settle();
		// Flat first, then the hill 500 ms later — an FTMS trainer has to be
		// taken out of ERG before the grade lands.
		expect(trainer.commands).toEqual(['sim:0']);
		vi.advanceTimersByTime(500);
		expect(trainer.commands).toEqual(['sim:0', 'sim:5']);
		expect(trainer.commands).not.toContain('erg:0');

		// And back onto the target the block after it asks for.
		seek(80);
		await settle();
		expect(trainer.commands.at(-1)).toBe('erg:120');

		dispose();
		live.close();
	});

	it('counts the block in on the session screen', async () => {
		const { live, deps, seek } = riding();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		await settle();
		expect(ride.blockSprint).toBe(null);

		// Inside the klaxon lead: the window opens so SprintMoment and the
		// cue have something to count down, exactly as a coach's does.
		seek(60 - SPRINT_LEAD_SECONDS);
		await settle();
		const window = ride.blockSprint;
		expect(window).not.toBe(null);
		expect(window!.endsAtMs - window!.startsAtMs).toBe(15_000);

		seek(80);
		await settle();
		expect(ride.blockSprint).toBe(null);

		dispose();
		live.close();
	});
});

describe('a trainer claim the hub refused (#1853)', () => {
	const settle = async () => {
		await Promise.resolve();
		flushSync();
	};

	/** The hub's answer to this tab's claim, off the tick as it really is. */
	function answer(socket: FakeSocket, pairing: unknown) {
		socket.onmessage!({ data: JSON.stringify({ pairing }) });
	}

	// ADR-0025 arbitrated the sample stream and the pairing affordance and
	// stopped there, so both of a rider's tabs kept writing the control
	// point — the same watts until their per-tab bias differed, and then a
	// 1 Hz fight over the trainer of a ride in progress.
	it('writes no target while another screen holds the trainer', async () => {
		const { live, socket, deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		answer(socket, { elsewhere: { trainer: 'phone' } });
		await settle();

		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();
		expect(trainer.commands).toEqual([]);

		// Everything else the refused tab keeps: the link, the samples it
		// renders, and Forget — which must not zero a target the driving
		// screen is holding.
		trainer.pedal(210, 88);
		await settle();
		expect(ride.reading).toBe('210 W · 88 rpm');
		ride.unpair();
		expect(trainer.commands).toEqual([]);
		expect(trainer.disconnected).toBe(true);

		dispose();
		live.close();
	});

	it('re-asserts the current target the moment the grant comes back', async () => {
		// ERG holds the last value written, so a grant regained after a
		// reconnect is holding a target as stale as the gap was long. Waiting
		// for the next natural change would leave it there for the rest of
		// the block.
		const { live, socket, deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		answer(socket, { elsewhere: { trainer: 'phone' } });
		await settle();
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();
		expect(trainer.commands).toEqual([]);

		answer(socket, { held: ['trainer'] });
		await settle();
		expect(trainer.commands).toEqual(['erg:200']);

		dispose();
		live.close();
	});

	// #3330: the grant moving restarts the gear at k = 1 — said with a cue the
	// way it moved and on the gear field; a gear never shifted says nothing.
	it('says the gear is back to the real one when the grant returns', async () => {
		const { live, socket, deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide({
				...deps,
				joined: () => false,
				free: { ...idleFree, armed: true, grade: 4 },
			});
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();
		played.length = 0;

		answer(socket, { elsewhere: { trainer: 'phone' } });
		await settle();
		answer(socket, { held: ['trainer'] });
		await settle();
		expect(played).toEqual([]);
		expect(ride.gearResetAt).toBe(0);

		expect(ride.easierHarder(1)).toEqual({ moved: true });
		expect(ride.gear.k).toBeGreaterThan(1);
		answer(socket, { elsewhere: { trainer: 'phone' } });
		await settle();
		answer(socket, { held: ['trainer'] });
		await settle();
		expect(ride.gear.k).toBe(1);
		expect(played).toEqual(['shift-down']);
		expect(ride.gearResetAt).toBeGreaterThan(0);

		dispose();
		live.close();
	});

	it('rides as before while the hub has arbitrated nothing', async () => {
		// The hub's own rule (ownsTrainerLocked): no claim, no refusal. A tab
		// whose answer has not arrived, or whose socket is down, must not
		// lose its resistance — nothing is contending for the trainer.
		const { live, deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();
		expect(trainer.commands).toEqual(['erg:200']);

		dispose();
		live.close();
	});
});

describe('the bias trim on a screen that is not driving (#2075)', () => {
	const settle = async () => {
		await Promise.resolve();
		flushSync();
	};

	function answer(socket: FakeSocket, pairing: unknown) {
		socket.onmessage!({ data: JSON.stringify({ pairing }) });
	}

	/** Every `bias` this socket has put on the wire, in order. */
	function biasesSentOn(socket: FakeSocket): number[] {
		return socket.sent
			.map((line) => JSON.parse(line) as { metrics?: RiderMetrics })
			.flatMap((message) =>
				message.metrics ? [message.metrics.bias ?? 1] : [],
			);
	}

	// A trim that moves a number and changes no resistance is a control
	// failing on click (ux.md), and a bias that scores the ride while the
	// trainer holds someone else's target is the same lie one layer down.
	it('trims nothing, renders nothing trimmed and sends no trim', async () => {
		const { live, socket, deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		answer(socket, { elsewhere: { trainer: 'phone' } });
		await settle();
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();

		ride.nudgeBias(0.05);
		await settle();
		expect(ride.bias).toBe(1);
		expect(ride.target).toBe(200);
		expect(trainer.commands).toEqual([]);

		trainer.pedal(210, 88);
		await settle();
		expect(biasesSentOn(socket)).toEqual([1]);

		dispose();
		live.close();
	});

	it('keeps the rider’s own setting and hands it back with the grant', async () => {
		// Held, not reset: a trim dialled in before a reconnect lost the claim
		// is the rider's, and asking for it again is a second fault on top of
		// the first.
		const { live, socket, deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();
		ride.nudgeBias(0.05);
		await settle();
		expect(ride.bias).toBe(1.05);
		expect(trainer.commands).toEqual(['erg:200', 'erg:210']);

		answer(socket, { elsewhere: { trainer: 'phone' } });
		await settle();
		expect(ride.bias).toBe(1);
		expect(ride.target).toBe(200);

		answer(socket, { held: ['trainer'] });
		await settle();
		expect(ride.bias).toBe(1.05);
		expect(ride.target).toBe(210);
		expect(trainer.commands).toEqual(['erg:200', 'erg:210', 'erg:210']);

		dispose();
		live.close();
	});
});

describe("the trainer's silence, one number (#2161)", () => {
	/** Svelte settles its effects on a microtask; flushSync alone does not. */
	const settle = async () => {
		await Promise.resolve();
		flushSync();
	};

	afterEach(() => {
		vi.useRealTimers();
	});

	it('is the same three seconds the solo screens wait', async () => {
		vi.useFakeTimers();
		const live = createChannelLive(channelAddress('c', 'mfw', 'MFW'));
		const deps = {
			live,
			profile: {
				current: {
					ftp: 200,
					shareHr: true,
					singleSpeed: false,
					sprintGrade: 5,
				},
			},
			recording: { record() {} } as never,
			myId: () => 'me',
			shared: () => undefined,
			joined: () => true,
			free: idleFree,
			segments: () => [],
		};
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		trainer.pedal(180);
		await settle();
		expect(ride.fault).toBeNull();

		// Just under: a slow second is not a dropout.
		await vi.advanceTimersByTimeAsync(SIGNAL_LOST_MS - 500);
		await settle();
		expect(ride.fault, 'a gap shorter than the cap is not a fault').toBeNull();

		// Past it: the session says so, where it used to wait ten seconds for the
		// same rider's own trainer while /ride and /ramp waited three.
		await vi.advanceTimersByTimeAsync(1_500);
		await settle();
		expect(ride.fault).toBe('silent');

		dispose();
		live.close();
	});
});

describe("the ⚑'s ring, off the ride's own numbers (#2657)", () => {
	// The first session report from real hardware held 23 s, all of them
	// `running` at the prescribed target: a release could not have shown.
	async function riding(inSession: boolean) {
		const { live, deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(
				inSession ? deps : { ...deps, shared: () => undefined },
			);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		const lastTick = () => {
			ride.recorder.flag();
			return ride.recorder.flags.at(-1)?.snapshot.ticks.at(-1);
		};
		return {
			trainer,
			lastTick,
			done: () => {
				dispose();
				live.close();
			},
		};
	}

	it('ticks from pairing on, before any session runs', async () => {
		const { trainer, lastTick, done } = await riding(false);
		trainer.pedal(150, 85);
		expect(lastTick()).toMatchObject({
			watts: 150,
			cadence: 85,
			target: 0,
			state: 'no target',
		});
		done();
	});

	it('records a spiral release as the target the trainer was given', async () => {
		const { trainer, lastTick, done } = await riding(true);
		trainer.pedal(200, 90);
		expect(lastTick()).toMatchObject({ target: 200, state: 'running' });
		for (let i = 0; i < 5; i++) trainer.pedal(120, 40);
		expect(lastTick()).toMatchObject({ target: 0, state: 'spiral' });
		done();
	});

	it('records an auto-pause', async () => {
		const { trainer, lastTick, done } = await riding(true);
		for (let i = 0; i < 3; i++) trainer.pedal(0, 0);
		expect(lastTick()).toMatchObject({ target: 0, state: 'autopaused' });
		done();
	});
});

describe('heart rate a trainer relays (#2804, ADR-0008)', () => {
	/** Every `hr` this socket has put on the wire, in order. */
	function hrSentOn(socket: FakeSocket): number[] {
		return socket.sent
			.map((line) => JSON.parse(line) as { metrics?: RiderMetrics })
			.flatMap((message) => (message.metrics ? [message.metrics.hr ?? 0] : []));
	}

	// A strap bonded to the trainer in another app arrives with no pairing
	// step here, so the riding screen's "shared · Stop sharing" line is the
	// only place the rider learns of it — and it is drawn off this answer.
	it('names the trainer as the source, and forgets it with the trainer', async () => {
		const { live, deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		expect(ride.hrSource).toBeNull();
		trainer.pedal(200, 90, 142);
		expect(ride.hrSource).toBe('trainer');

		// Unpaired, nothing is sent at all: a line still saying "shared"
		// would be the one lie on the screen.
		ride.unpair();
		expect(ride.hrSource).toBeNull();

		dispose();
		live.close();
	});

	it('stops on the next sample, not on the next pairing', async () => {
		const { live, socket, deps } = inASession();
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide(deps);
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		trainer.pedal(200, 90, 142);
		deps.profile.current.shareHr = false;
		trainer.pedal(200, 90, 144);
		deps.profile.current.shareHr = true;
		trainer.pedal(200, 90, 146);
		expect(hrSentOn(socket)).toEqual([142, 0, 146]);
		// Not sharing is not "no heart rate": the line stays up, now offering
		// to share again.
		expect(ride.hrSource).toBe('trainer');

		dispose();
		live.close();
	});
});

describe('a KOM sprint on a session’s road (#3553)', () => {
	const settle = async () => {
		await Promise.resolve();
		flushSync();
	};
	afterEach(() => vi.useRealTimers());

	/** A 4 % climb: felt at half, 2 % (docs/SPEC.md "Felt grade"). */
	const climb = {
		length: 2000,
		heights: Array.from({ length: 101 }, (_, i) => 100 + 0.8 * i),
		turns: Array<number>(100).fill(0),
	};

	async function sprintOnRoad(singleSpeed: boolean) {
		vi.useFakeTimers();
		const { live, socket, deps } = inASession();
		const place = {
			road: climb,
			from: { id: 'r' },
			m: 500,
			mps: 8,
			at: Date.now(),
			loop: false,
		};
		let ride!: ReturnType<typeof createRide>;
		const dispose = $effect.root(() => {
			ride = createRide({
				...deps,
				profile: { current: { ...deps.profile.current, singleSpeed } },
				road: () => place,
			});
		});
		const trainer = new FakeTrainer();
		await ride.ride(trainer);
		await settle();
		// The hub arms the room's sprint at a KOM (#3102), for 30 s.
		socket.onmessage!({
			data: JSON.stringify({
				tick: {
					at: Date.now(),
					sprint: { startsAtMs: Date.now(), endsAtMs: Date.now() + 30_000 },
				},
			}),
		});
		await settle();
		await vi.advanceTimersByTimeAsync(1_000);
		await settle();
		return { trainer, live, dispose };
	}

	it('rides the road’s felt grade for a geared rider, not their own sprint grade', async () => {
		const { trainer, live, dispose } = await sprintOnRoad(false);
		// Flat first out of ERG, then the road: 2 %, never the 5 % sprint grade.
		expect(trainer.commands).toContain('sim:0');
		expect(trainer.commands.at(-1)).toBe('sim:2');
		expect(trainer.commands).not.toContain('sim:5');
		dispose();
		live.close();
	});

	it('holds 2 × FTP for a single-speed rider, as off a road', async () => {
		const { trainer, live, dispose } = await sprintOnRoad(true);
		expect(trainer.commands.at(-1)).toBe('erg:400');
		dispose();
		live.close();
	});

	it('relaxes to flat at 1 %/s once the ticks have stopped for 5 s', async () => {
		const { trainer, live, dispose } = await sprintOnRoad(false);
		// 1 s since the last tick: the road, 2 %.
		expect(trainer.commands.at(-1)).toBe('sim:2');
		// 5 s: dead reckoning still rides the road.
		await vi.advanceTimersByTimeAsync(4_000);
		await settle();
		expect(trainer.commands.at(-1)).toBe('sim:2');
		// Past 5 s it eases off, a percent a second, to flat.
		await vi.advanceTimersByTimeAsync(1_000);
		await settle();
		expect(trainer.commands.at(-1)).toBe('sim:1');
		await vi.advanceTimersByTimeAsync(1_000);
		await settle();
		expect(trainer.commands.at(-1)).toBe('sim:0');
		dispose();
		live.close();
	});
});
