import { channelAddress, crewSessionAddress } from '#lib/channel/address.ts';
// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushSync, tick } from 'svelte';
import type { Trainer, TrainerStatus } from '#lib/ble/trainer.ts';

vi.mock('#lib/api.ts', () => ({ api: async () => ({ ok: false }) }));
// Spread the real module: the mixer imports more of it than the connection
// does, and only the two calls that would make noise need silencing.
const played: string[] = [];
vi.mock('#lib/sound/cues.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/sound/cues.ts')>()),
	play: (id: string) => played.push(id),
}));
vi.mock('#lib/notify.svelte.ts', () => ({ notify: { push: () => {} } }));
// A signed-in test fakes `me` without $state, and the profile pull that wakes
// on it would loop on its own writes.
vi.mock('#lib/profile-sync.svelte.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/profile-sync.svelte.ts')>()),
	pullProfile: () => {},
}));
// A hand-driven socket: the tick is what the ride and the channel both read,
// and the test needs to move it. $state, so a derived that fails to track it
// is caught rather than papered over by lazy first evaluation.
let fakeTick = $state<unknown>(null);
const fakeLive = {
	get tick() {
		return fakeTick;
	},
	sent: [] as { seq: number }[],
	sendMetrics(m: { seq: number }) {
		this.sent.push(m);
	},
	finish() {},
	close() {},
	status: 'live',
	refusal: null,
	// The connection claims this tab's sensors whenever the set changes
	// (#610); recorded so a test can assert what the hub would be told.
	claims: [] as { held: string[] }[],
	pairing: {},
	claimSensors(claim: { held: string[] }) {
		this.claims.push(claim);
	},
	jukebox() {},
	control() {},
	cheer() {},
	setDrive() {},
	// The road this tab free-rides, as the hub would be told it (#3117).
	roads: [] as { key: string; reverse?: boolean }[],
	rideRoad(road: { key: string; reverse?: boolean }) {
		this.roads.push(road);
	},
	onRemote: () => () => {},
	sendPause: () => {},
	sendView: () => {},
	sendGear: () => {},
	// One rider, one voice (ADR-0089): this screen always carries it here.
	claimVoice: async () => true,
	releaseVoice() {},
};
vi.mock('#lib/channel/live.svelte.ts', () => ({
	// One socket per place, sharing the fake's tick and its records: the
	// device's ride is told apart by its socket (docs/SESSIONS.md).
	createChannelLive: () => Object.create(fakeLive),
}));
vi.mock('livekit-client', () => ({
	Room: class {
		remoteParticipants = new Map();
		on() {
			return this;
		}
		async connect() {}
		disconnect() {}
	},
	RoomEvent: new Proxy({}, { get: (_, key) => key }),
	Track: { Source: new Proxy({}, { get: (_, key) => key }) },
}));

import {
	prepareChannelAv,
	channelConnection,
} from '#lib/channel/connection.svelte.ts';
import { listening } from '#lib/channel/listening.svelte.ts';
import { account } from '#lib/account.svelte.ts';
import { toasts } from '#lib/toast.svelte.ts';
import { roadHash } from '#lib/road/road.ts';
import { channelRide } from '#lib/ride/channel-ride.svelte.ts';

// The channel layouts' load does this before the shell joins (#1514).
await prepareChannelAv();

class FakeTrainer implements Trainer {
	name = 'Fake';
	status: TrainerStatus = 'disconnected';
	mode = 'erg' as const;
	targets: number[] = [];
	disconnected = false;
	connects = 0;
	async connect() {
		this.connects++;
		this.status = 'connected';
	}
	async disconnect() {
		this.disconnected = true;
	}
	async setTargetPower(watts: number) {
		this.targets.push(watts);
	}
	async setSimulation() {}
	onSample() {
		return () => {};
	}
	onStatus() {
		return () => {};
	}
}

/**
 * #521/#522: the trainer is a property of standing in the channel, so it hangs
 * off the connection — not off whichever page happens to be rendering it.
 * A per-page ride disconnected the trainer on the way to /workouts and reset
 * the metrics seq, which the server's ride record then dropped as duplicates.
 */
describe('channelConnection', () => {
	afterEach(() => {
		channelConnection.leave();
		// The tick is module state: a roster left behind here is the next
		// test's opening observation.
		fakeTick = null;
		vi.restoreAllMocks();
	});

	it('comes back after a reload from any page but another channel (#480)', async () => {
		const note = { key: 'v:lounge', crew: 'c', name: 'Lounge', mic: false };
		const tab = { 'wattroom.tab.v1': 'tab-a' } as Record<string, string>;
		const store = {
			getItem: (key: string) =>
				tab[key] ??
				JSON.stringify({ 'tab-a': { ...note, at: Date.now(), left: true } }),
			setItem() {},
		};
		vi.stubGlobal('sessionStorage', store);
		vi.stubGlobal('localStorage', store);
		try {
			await channelConnection.comeBack('/crew/c/v/other');
			expect(channelConnection.call).toBe(null);
			await channelConnection.comeBack('/workouts');
			expect(channelConnection.call?.address.home).toBe('/crew/c/v/lounge');
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('rides a live session only once you joined it (ADR-0059)', () => {
		vi.spyOn(account, 'me', 'get').mockReturnValue({ id: 'me' } as never);
		const connection = channelConnection.join(
			channelAddress('c', 'lounge', 'Lounge'),
		);
		// A spectator stays at the desk: no ride frame, no riding sizes, no HUD.
		fakeTick = { state: { phase: 'running' }, roster: [{ id: 'me' }] };
		expect(connection.riding()).toBe(false);
		fakeTick = {
			state: { phase: 'running' },
			roster: [{ id: 'me', inSession: true }],
		};
		expect(connection.riding()).toBe(true);
	});

	it('tells the hub which road a free ride rides, by its key, and when it leaves it (#3117)', async () => {
		const connection = channelConnection.join(
			channelAddress('c', 'lounge', 'Lounge'),
		);
		const road = {
			length: 2000,
			heights: Array.from({ length: 101 }, (_, i) => 100 + 0.8 * i),
			turns: Array<number>(100).fill(0),
		};
		connection.freeRide.arm();
		connection.freeRide.ride({ id: 'route-1', name: 'Test climb', road });
		flushSync();
		await vi.waitFor(() =>
			expect(fakeLive.roads.at(-1)?.key).toMatch(/^[0-9a-f]{64}$/),
		);
		const key = await roadHash(road);
		expect(fakeLive.roads.at(-1)).toEqual({ key });
		// Ride with a mate riding it back (#3117): the hub hears the new way.
		connection.freeRide.rideWith(1500, true);
		flushSync();
		await vi.waitFor(() =>
			expect(fakeLive.roads.at(-1)).toEqual({ key, reverse: true }),
		);
		connection.freeRide.leaveRoad();
		await vi.waitFor(() => expect(fakeLive.roads.at(-1)).toEqual({ key: '' }));
	});

	it('keeps one ride and one recording across repeated joins', () => {
		const first = channelConnection.join(
			channelAddress('c', 'lounge', 'Lounge'),
		);
		const again = channelConnection.join(
			channelAddress('c', 'lounge', 'Lounge'),
		);
		expect(again).toBe(first);
		expect(again.ride).toBe(first.ride);
		expect(again.recording).toBe(first.recording);
	});

	it('puts you back in the music when you leave (#1898)', async () => {
		channelConnection.join(channelAddress('c', 'lounge', 'Lounge'));
		listening.stepOut('stop', null);
		expect(listening.out).toBe(true);
		channelConnection.leave();
		expect(listening.out).toBe(false);
	});

	it('rides a crew session beside the call, and hands the ride back (docs/SESSIONS.md)', async () => {
		const call = channelConnection.join(
			channelAddress('c', 'lounge', 'Lounge'),
		);
		const trainer = new FakeTrainer();
		await call.ride.ride(trainer);
		const session = channelConnection.join(
			crewSessionAddress('c', 's1', 'Tempo'),
		);
		// The session takes the call's trainer, still connected.
		await vi.waitFor(() => expect(session.ride.trainer).toBe(trainer));
		expect(trainer.connects).toBe(1);
		// The call stays; the session is where the ride is, and holds it.
		expect(channelConnection.call).toBe(call);
		expect(channelConnection.current).toBe(session);
		expect(channelRide.current?.live).toBe(session.live);

		channelConnection.leave();
		// Leaving the session ends its ride and keeps the call, which holds
		// a ride of its own again, on the same trainer, never paired again.
		expect(trainer.disconnected).toBe(false);
		await vi.waitFor(() =>
			expect(channelConnection.call?.ride.trainer).toBe(trainer),
		);
		expect(channelConnection.session).toBeNull();
		expect(channelConnection.call?.address.key).toBe(call.address.key);
		expect(channelConnection.call?.live).toBe(call.live);
		expect(channelRide.current?.live).toBe(call.live);
	});

	it('keeps the ride riding when you switch voice channels (#4259)', async () => {
		const first = channelConnection.join(
			channelAddress('c', 'lounge', 'Lounge'),
		);
		const trainer = new FakeTrainer();
		await first.ride.ride(trainer);
		first.freeRide.arm();
		const next = channelConnection.join(
			channelAddress('c', 'garage', 'Garage'),
		);
		// One ride, moved: the trainer never let go, the free ride still on.
		expect(next.ride).toBe(first.ride);
		expect(next.ride.trainer).toBe(trainer);
		expect(trainer.disconnected).toBe(false);
		expect(next.freeRide.armed).toBe(true);
		// Its numbers go to the call you are in now.
		expect(channelRide.current?.live).toBe(next.live);
	});

	it('keeps your free ride when a crew session opens, and after you leave it (#4469)', async () => {
		const call = channelConnection.join(
			channelAddress('c', 'lounge', 'Lounge'),
		);
		await call.ride.ride(new FakeTrainer());
		call.freeRide.arm();
		const session = channelConnection.join(
			crewSessionAddress('c', 's1', 'Tempo'),
		);
		// Opening the session is not joining it: the free ride goes on.
		expect(session.freeRide).toBe(call.freeRide);
		expect(session.freeRide.armed).toBe(true);
		channelConnection.leave();
		expect(channelConnection.call?.freeRide.armed).toBe(true);
		expect(channelRide.current?.live).toBe(call.live);
	});

	it("finds each place's own connection, beside a session as well (#4504)", () => {
		const callAt = channelAddress('c', 'lounge', 'Lounge');
		const sessionAt = crewSessionAddress('c', 's1', 'Tempo');
		const call = channelConnection.join(callAt);
		expect(channelConnection.at(callAt)).toBe(call);
		expect(channelConnection.at(sessionAt)).toBeNull();
		const session = channelConnection.join(sessionAt);
		// `current` is the session now; the call's page still reads the call.
		expect(channelConnection.current).toBe(session);
		expect(channelConnection.at(callAt)).toBe(call);
		expect(channelConnection.at(sessionAt)).toBe(session);
	});

	it('releases the trainer when you leave, not when a page unmounts', async () => {
		const connection = channelConnection.join(
			channelAddress('c', 'lounge', 'Lounge'),
		);
		const trainer = new FakeTrainer();
		await connection.ride.ride(trainer);
		expect(connection.ride.trainer).toBe(trainer);

		channelConnection.leave();
		expect(trainer.disconnected).toBe(true);
		// Never left holding resistance on a trainer nobody is riding.
		expect(trainer.targets.at(-1)).toBe(0);

		// A fresh join is a fresh ride — another channel is another session.
		expect(
			channelConnection.join(channelAddress('c', 'lounge', 'Lounge')).ride,
		).not.toBe(connection.ride);
	});

	// #850, a rider report: they clicked through Home and settings, dropped out
	// of the channel, and heard nothing. A rider three metres from the screen
	// learns about a state change by ear or not at all (ux.md), and losing the
	// channel takes the socket, the call and the trainer with it.
	it('says so out loud when the channel ends under the rider', () => {
		played.length = 0;
		channelConnection.join(channelAddress('c', 'lounge', 'Lounge'));

		channelConnection.leave('signedOut');

		expect(played).toContain('leave');
		expect(toasts.items.at(-1)?.text).toContain('Lounge');
		// The way back in, on the toast itself.
		expect(toasts.items.at(-1)?.href).toBe('/crew/c/v/lounge');
	});

	// Their own Leave needs no announcement: they just pressed it.
	it('goes quietly when the rider is the one leaving', () => {
		played.length = 0;
		const before = toasts.items.length;
		channelConnection.join(channelAddress('c', 'lounge', 'Lounge'));

		channelConnection.leave();

		expect(played).not.toContain('leave');
		expect(toasts.items).toHaveLength(before);
	});

	it('takes a trainer handed over live without connecting it again', async () => {
		// #1851: the solo slot's trainer walks into the channel as it is.
		const connection = channelConnection.join(
			channelAddress('c', 'lounge', 'Lounge'),
		);
		const trainer = new FakeTrainer();
		trainer.status = 'connected';
		await connection.ride.ride(trainer);
		expect(connection.ride.trainer).toBe(trainer);
		expect(trainer.connects).toBe(0);
	});

	it('calls a paired trainer silent on the local second, without a server tick', async () => {
		// #1852: judged off the tick, losing the socket froze the check.
		vi.useFakeTimers();
		try {
			const connection = channelConnection.join(
				channelAddress('c', 'lounge', 'Lounge'),
			);
			await connection.ride.ride(new FakeTrainer());
			flushSync();
			expect(connection.ride.fault).toBeNull();
			vi.advanceTimersByTime(11_000);
			flushSync();
			expect(connection.ride.fault).toBe('silent');
			// Frames without watts are the other quiet (#1849).
			connection.ride.unpair();
			const reporting = new FakeTrainer();
			(reporting as { frames?: number }).frames = 3;
			(reporting as { poweredFrames?: number }).poweredFrames = 0;
			await connection.ride.ride(reporting);
			flushSync();
			vi.advanceTimersByTime(11_000);
			flushSync();
			expect(connection.ride.fault).toBe('no-power');
		} finally {
			vi.useRealTimers();
		}
	});

	// #2885: the ride's status lives in the place's shell, so a rider who
	// pedals on into a chat channel lost every word of a dropped connection.
	// #2986: and on the place's own path when its page failed to load, where
	// no shell mounted — which is why it is counted, not read off the path.
	it("says a held ride's status is unshown exactly while no page draws it", () => {
		const connection = channelConnection.join(
			channelAddress('c', 'lounge', 'Lounge'),
		);
		expect(channelConnection.rideStatusUnshown()).toBe(false); // no ride held

		connection.freeRide.arm();
		connection.freeRide.second({ watts: 150, cadence: 90, hr: 0 });
		// The chat channel, or the lounge's own page that would not load.
		expect(channelConnection.rideStatusUnshown()).toBe(true);

		const shell = channelConnection.showingStatus();
		const layers = channelConnection.showingStatus();
		expect(channelConnection.rideStatusUnshown()).toBe(false);
		shell();
		expect(channelConnection.rideStatusUnshown()).toBe(false); // the layers still draw it
		layers();
		expect(channelConnection.rideStatusUnshown()).toBe(true);
	});

	it('claims the trainer for this tab, and releases it on unpair', async () => {
		// The claim is what stops a second screen pairing the same trainer and
		// feeding a second stream of watts into one ride record (#610).
		fakeLive.claims = [];
		const connection = channelConnection.join(
			channelAddress('c', 'lounge', 'Lounge'),
		);
		await connection.ride.ride(new FakeTrainer());
		await tick();
		expect(fakeLive.claims.at(-1)?.held).toContain('trainer');

		connection.ride.unpair();
		await tick();
		expect(fakeLive.claims.at(-1)?.held).not.toContain('trainer');
	});
});

/**
 * The same lesson av.svelte.test.ts records for screenshares (#173/#284), for
 * the ride: a value derived in a page's scope freezes at its last reading the
 * moment that page unmounts. The session and its workout drive the trainer's
 * targets, so they belong to the connection's scope, not to whichever
 * channel page happened to open it.
 */
describe('the connection keeps deriving the session after a page dies', () => {
	afterEach(() => channelConnection.leave());

	it('still follows the tick once the opening scope is disposed', () => {
		let connection!: ReturnType<typeof channelConnection.join>;
		const dispose = $effect.root(() => {
			connection = channelConnection.join(
				channelAddress('c', 'lounge', 'Lounge'),
			);
		});
		dispose();

		// Read before the change, so a derived that caches instead of tracking
		// fails here rather than passing on its first lazy evaluation.
		expect(connection.shared()).toBeUndefined();

		fakeTick = {
			state: {
				phase: 'running',
				elapsed: 12,
				workoutJson: JSON.stringify({
					name: 'Threshold',
					steps: [{ type: 'steady', seconds: 300, target: 0.95 }],
				}),
			},
			roster: [],
		};
		expect(connection.shared()?.phase).toBe('running');
		expect(connection.segments()).toHaveLength(1);
		expect(connection.workout()?.name).toBe('Threshold');
	});
});
