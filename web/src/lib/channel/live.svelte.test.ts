import { channelAddress } from '#lib/channel/address.ts';
// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MaxBackfillBatch } from '#lib/protocol.ts';

const buffered = vi.hoisted(() => ({
	rows: [] as { watts: number }[],
	since: [] as number[],
	/** What since() hands back: the rows the hub never acknowledged. */
	tail: [] as { watts: number }[],
	opened: [] as { workoutName: string; startedAt: number }[],
	ended: 0,
	/** Let go without a save: offered back from here (#2617). */
	released: 0,
	// Whether the store opens at all — the test flips it to stand for a
	// private window or blocked site data (#1466 finding 4).
	crashSafe: true,
}));
vi.mock('#lib/ride/buffer.ts', () => ({
	openRideBuffer: async (meta: { workoutName: string; startedAt: number }) => {
		buffered.opened.push(meta);
		return {
			crashSafe: buffered.crashSafe,
			append(row: { watts: number }) {
				buffered.rows.push(row);
			},
			end() {
				buffered.ended++;
			},
			release() {
				buffered.released++;
			},
			since: async (seq: number) => {
				buffered.since.push(seq);
				return buffered.tail;
			},
		};
	},
}));
vi.mock('#lib/account.svelte', () => ({ account: { me: { id: 'u1' } } }));

/** A channel socket that is dialled but never answers until the test says so. */
class FakeSocket {
	static readonly CONNECTING = 0;
	static readonly OPEN = 1;
	static readonly CLOSING = 2;
	static readonly CLOSED = 3;
	static last: FakeSocket | null = null;
	readyState = FakeSocket.CONNECTING;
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
	open() {
		this.readyState = FakeSocket.OPEN;
		this.onopen?.();
	}
}
globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;

const { createChannelLive, SETTLED_ATTEMPTS, SILENCE_MS } =
	await import('./live.svelte');

const QUEUE = 16;

/** A tick that says the timeline is running — what opens the ride buffer. */
function running(socket: FakeSocket, elapsed = 5, workoutName = 'Openers') {
	socket.onmessage?.({
		data: JSON.stringify({
			tick: {
				at: Date.now(),
				state: { phase: 'running', elapsed, workoutName },
			},
		}),
	});
}

describe('channel live workout definition', () => {
	beforeEach(() => {
		FakeSocket.last = null;
	});

	// #1710: the server sends the JSON on the tick that changes it and names
	// it by hash on every other; the store fills it back in from the last one
	// heard, so the session's parsed workout never blinks.
	it('fills the workout back in from the last tick that carried it', () => {
		const live = createChannelLive(channelAddress('c', 'lean', 'lean'));
		const socket = FakeSocket.last!;
		socket.open();
		const say = (state: Record<string, unknown>) =>
			socket.onmessage?.({
				data: JSON.stringify({ tick: { at: Date.now(), state } }),
			});
		say({ phase: 'idle', workoutHash: 'h1', workoutJson: '{"steps":[]}' });
		expect(live.tick?.state.workoutJson).toBe('{"steps":[]}');
		say({ phase: 'idle', workoutHash: 'h1' });
		expect(live.tick?.state.workoutJson).toBe('{"steps":[]}');
		// A new pick arrives in full, and is what later ticks fill in.
		say({ phase: 'idle', workoutHash: 'h2', workoutJson: '{"steps":[1]}' });
		say({ phase: 'countdown', workoutHash: 'h2' });
		expect(live.tick?.state.workoutJson).toBe('{"steps":[1]}');
		// No workout, no definition.
		say({ phase: 'idle' });
		expect(live.tick?.state.workoutJson).toBeUndefined();
	});
});

describe('channel live send while reconnecting', () => {
	beforeEach(() => {
		FakeSocket.last = null;
	});

	it('queues commands until the socket opens, then flushes them in order', () => {
		const live = createChannelLive(channelAddress('c', 'flush', 'flush'));
		const socket = FakeSocket.last!;
		live.cheer('one');
		live.cheer('two');
		expect(socket.sent).toEqual([]);
		socket.open();
		const cheers = socket.sent.map((raw) => JSON.parse(raw).cheer?.emoji);
		expect(cheers.slice(0, 2)).toEqual(['one', 'two']);
	});

	it('holds no more than the bound while the wire is down', () => {
		const live = createChannelLive(channelAddress('c', 'full', 'full'));
		const socket = FakeSocket.last!;
		for (let i = 0; i < QUEUE + 1; i++) live.cheer(`c${i}`);
		socket.open();
		const cheers = socket.sent
			.map((raw) => JSON.parse(raw).cheer?.emoji)
			.filter(Boolean);
		expect(cheers).toHaveLength(QUEUE);
		expect(cheers).not.toContain(`c${QUEUE}`);
		// The wire is back: the next one goes straight out.
		live.cheer('after');
		expect(JSON.parse(socket.sent.at(-1)!).cheer.emoji).toBe('after');
	});

	it('drops metrics without queueing — stale watts help nobody', () => {
		const live = createChannelLive(channelAddress('c', 'metrics', 'metrics'));
		const socket = FakeSocket.last!;
		live.sendMetrics({ watts: 200, cadence: 90 });
		socket.open();
		expect(socket.sent.some((raw) => 'metrics' in JSON.parse(raw))).toBe(false);
	});

	it('keeps jukebox refusals separate for the add surface', () => {
		const live = createChannelLive(
			channelAddress('c', 'jukebox-refusal', 'jukebox-refusal'),
		);
		const socket = FakeSocket.last!;
		socket.open();
		socket.onmessage?.({
			data: JSON.stringify({
				error: {
					code: 'jukebox_validation_error',
					message: 'That video link is not playable here.',
				},
			}),
		});
		expect(live.jukeboxRefusal).toBe('That video link is not playable here.');
		expect(live.refusal).toBeNull();
		live.jukebox({ action: 'add', videoId: 'dQw4w9WgXcQ' });
		expect(live.jukeboxRefusal).toBeNull();
	});

	it('forgets the holder’s gear when it says no ride runs there (#3334)', () => {
		const live = createChannelLive(channelAddress('c', 'remote', 'remote'));
		const socket = FakeSocket.last!;
		socket.open();
		const hear = (msg: object) =>
			socket.onmessage?.({ data: JSON.stringify(msg) });
		hear({ gear: { label: 'Gear 15', atEnd: false } });
		expect(live.gear?.label).toBe('Gear 15');
		hear({
			error: {
				code: 'remote_conflict',
				message: 'Start riding to shift from here.',
			},
		});
		expect(live.gear).toBeNull();
		expect(live.remoteRefusal).toBe('Start riding to shift from here.');
		expect(live.refusal).toBeNull();
	});
});

describe('channel live ride buffer', () => {
	it('buffers one row a second however fast the trainer notifies (audit 2026-09-09)', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(1_000_000);
		buffered.rows.length = 0;
		const live = createChannelLive(channelAddress('c', 'buffer', 'buffer'));
		FakeSocket.last!.open();
		running(FakeSocket.last!);
		await vi.advanceTimersByTimeAsync(0);
		live.sendMetrics({ watts: 200 });
		live.sendMetrics({ watts: 210 });
		await vi.advanceTimersByTimeAsync(500);
		live.sendMetrics({ watts: 220 });
		await vi.advanceTimersByTimeAsync(500);
		live.sendMetrics({ watts: 230 });
		expect(buffered.rows.map((r) => r.watts)).toEqual([200, 230]);
		vi.useRealTimers();
	});

	it('replays from the last seq the hub said it received, not the last one stamped (#1467)', async () => {
		vi.useFakeTimers();
		buffered.since.length = 0;
		const live = createChannelLive(channelAddress('c', 'floor', 'floor'));
		const socket = FakeSocket.last!;
		socket.open();
		running(socket);
		await vi.advanceTimersByTimeAsync(0);
		for (let i = 0; i < 5; i++) live.sendMetrics({ watts: 200 });
		// The hub's last word before the drop: it has seq 3.
		socket.onmessage?.({
			data: JSON.stringify({
				tick: {
					at: Date.now(),
					state: { phase: 'running', elapsed: 6 },
					riders: { u1: { watts: 200, seq: 3 } },
				},
			}),
		});
		// Stamped and "sent" into a pipe that never drained.
		live.sendMetrics({ watts: 200 });
		socket.close();
		socket.onclose?.();
		await vi.advanceTimersByTimeAsync(2_500);
		FakeSocket.last!.open();
		await vi.advanceTimersByTimeAsync(0);
		expect(buffered.since).toEqual([3]);
		vi.useRealTimers();
	});
});

describe('channel live replay is scored as it was ridden (#2814, #2839)', () => {
	beforeEach(() => {
		FakeSocket.last = null;
		buffered.rows.length = 0;
		buffered.since.length = 0;
		buffered.tail = [];
	});

	it('stamps each buffered row with its timeline second, trim and guard', async () => {
		vi.useFakeTimers();
		const live = createChannelLive(channelAddress('c', 'stamp', 'stamp'));
		const socket = FakeSocket.last!;
		socket.open();
		running(socket, 600);
		await vi.advanceTimersByTimeAsync(1_000);
		live.sendMetrics({ watts: 200, bias: 0.9, released: true });
		// Thirty silent seconds are a drop, and no tick arrives through one:
		// the count carries on from the last.
		await vi.advanceTimersByTimeAsync(30_000);
		live.sendMetrics({ watts: 210, bias: 0.9 });
		const back = FakeSocket.last!;
		expect(back).not.toBe(socket);
		back.open();
		back.onmessage?.({
			data: JSON.stringify({
				tick: { at: Date.now(), state: { phase: 'paused', elapsed: 631 } },
			}),
		});
		await vi.advanceTimersByTimeAsync(1_000);
		live.sendMetrics({ watts: 0 });
		const rows = buffered.rows as unknown as {
			clock?: number;
			bias?: number;
			released?: boolean;
		}[];
		expect(rows.map((r) => r.clock)).toEqual([601, 631, undefined]);
		expect(rows[0]).toMatchObject({ bias: 0.9, released: true });
		vi.useRealTimers();
	});

	it('sends a long replay a frame at a time, and a drop resumes it where it stopped', async () => {
		vi.useFakeTimers();
		const live = createChannelLive(channelAddress('c', 'long', 'long'));
		let socket = FakeSocket.last!;
		socket.open();
		running(socket);
		await vi.advanceTimersByTimeAsync(0);
		live.sendMetrics({ watts: 200 });
		buffered.tail = Array.from({ length: MaxBackfillBatch * 3 }, (_, i) => ({
			seq: i + 1,
			watts: 200,
			cadence: 90,
			heartRate: 0,
			clock: i,
			at: i,
		}));
		const frames = () =>
			FakeSocket.last!.sent.map((m) => JSON.parse(m))
				.filter((m) => m.backfill)
				.map((m) => m.backfill.samples as { seq: number; clock: number }[]);
		socket.close();
		socket.onclose?.();
		await vi.advanceTimersByTimeAsync(2_500);
		socket = FakeSocket.last!;
		socket.open();
		await vi.advanceTimersByTimeAsync(0);
		expect(frames().map((f) => f.length)).toEqual([MaxBackfillBatch]);
		expect(frames()[0][0]).toMatchObject({ seq: 1, clock: 0 });
		await vi.advanceTimersByTimeAsync(1_500);
		expect(frames().map((f) => f.length)).toEqual([
			MaxBackfillBatch,
			MaxBackfillBatch,
		]);
		// The live stream has resumed past every replayed row.
		socket.onmessage?.({
			data: JSON.stringify({
				tick: {
					at: Date.now(),
					state: { phase: 'running', elapsed: 20_000 },
					riders: { u1: { watts: 200, seq: 50_000 } },
				},
			}),
		});
		// Dropped again before the third frame: the next replay starts there.
		socket.close();
		socket.onclose?.();
		await vi.advanceTimersByTimeAsync(5_000);
		FakeSocket.last!.open();
		await vi.advanceTimersByTimeAsync(0);
		expect(buffered.since.at(-1)).toBe(MaxBackfillBatch * 2);
		vi.useRealTimers();
	});
});

describe('channel live ride buffer follows the session (#1541)', () => {
	beforeEach(() => {
		FakeSocket.last = null;
		buffered.opened.length = 0;
		buffered.rows.length = 0;
		buffered.tail.length = 0;
		buffered.ended = 0;
		buffered.released = 0;
		buffered.crashSafe = true;
		vi.useFakeTimers();
		vi.setSystemTime(2_000_000);
	});

	const phase = (socket: FakeSocket, phase: string, seq?: number) =>
		socket.onmessage?.({
			data: JSON.stringify({
				tick: {
					at: Date.now(),
					state: { phase, elapsed: 0 },
					riders: seq === undefined ? undefined : { u1: { seq } },
				},
			}),
		});

	it('opens no buffer in the lounge, one per session, ended when it closes', async () => {
		const live = createChannelLive(channelAddress('c', 'follow', 'follow'));
		const socket = FakeSocket.last!;
		socket.open();
		phase(socket, 'idle');
		await vi.advanceTimersByTimeAsync(0);
		live.sendMetrics({ watts: 150 });
		expect(buffered.opened).toEqual([]);
		expect(buffered.rows).toEqual([]);

		running(socket, 5, 'Openers');
		await vi.advanceTimersByTimeAsync(0);
		expect(buffered.opened).toEqual([
			// Named and dated by the tick, not the join: the recovered .fit
			// is what these become.
			expect.objectContaining({
				workoutName: 'Openers',
				startedAt: 2_000_000 - 5_000,
			}),
		]);
		live.sendMetrics({ watts: 200 });
		expect(buffered.rows).toHaveLength(1);

		phase(socket, 'done');
		await vi.advanceTimersByTimeAsync(0);
		expect(buffered.ended).toBe(1);
		// The next session gets its own.
		running(socket, 0, 'Main set');
		await vi.advanceTimersByTimeAsync(0);
		expect(buffered.opened).toHaveLength(2);
		vi.useRealTimers();
	});

	// #1466 finding 4: the buffer degrades to a working-looking object whose
	// append is a no-op, which is right mid-ride and wrong at the open — a
	// ride with no crash safety at all used to look exactly like one with it.
	it('says so when nothing is writing the ride down (#1466 finding 4)', async () => {
		buffered.crashSafe = false;
		const live = createChannelLive(channelAddress('c', 'nostore', 'nostore'));
		const socket = FakeSocket.last!;
		socket.open();
		expect(live.noCrashSafety).toBe(false);

		running(socket, 5, 'Openers');
		await vi.advanceTimersByTimeAsync(0);
		expect(live.noCrashSafety).toBe(true);

		// It is about the ride being recorded, so it goes when the session
		// does — a lounge is not a place with a ride to lose.
		phase(socket, 'done');
		await vi.advanceTimersByTimeAsync(0);
		expect(live.noCrashSafety).toBe(false);

		// And a store that opens says nothing at all.
		buffered.crashSafe = true;
		running(socket, 0, 'Main set');
		await vi.advanceTimersByTimeAsync(0);
		expect(live.noCrashSafety).toBe(false);
		vi.useRealTimers();
	});

	it('keeps the buffer unfinished when the hub never heard a minute of it (#1536)', async () => {
		const live = createChannelLive(channelAddress('c', 'tail', 'tail'));
		const socket = FakeSocket.last!;
		socket.open();
		running(socket, 5, 'Openers');
		await vi.advanceTimersByTimeAsync(0);
		for (let i = 0; i < 70; i++) live.sendMetrics({ watts: 200 });
		// The hub acknowledged nothing past the tenth sample; the rest is the
		// tail a dropped socket replayed into a session that had already saved.
		buffered.tail = Array.from({ length: 60 }, () => ({ watts: 200 }));
		phase(socket, 'done', 10);
		await vi.advanceTimersByTimeAsync(0);
		expect(buffered.since).toContain(10);
		expect(buffered.ended).toBe(0);
		// And no longer held as being recorded, or nothing offers it (#2617).
		expect(buffered.released).toBe(1);

		// Under a minute unheard is the last second of a clean close, not a
		// lost ride: the buffer ends as before.
		buffered.tail = [{ watts: 200 }];
		running(socket, 0, 'Main set');
		await vi.advanceTimersByTimeAsync(0);
		live.sendMetrics({ watts: 210 });
		phase(socket, 'done', 70);
		await vi.advanceTimersByTimeAsync(0);
		expect(buffered.ended).toBe(1);
		vi.useRealTimers();
	});

	// A server that restarts mid-session comes back with no session at all:
	// the phase goes from running straight to idle, never through done. The
	// hub's per-rider ack says it HEARD the samples, never that it saved
	// them, and a fresh process acks the live stream while holding nothing
	// to save — so the empty tail used to stamp the last copy finished
	// (#1466, ADR-0052).
	it('keeps the ride, and says so, when the server comes back without the session (#1466)', async () => {
		const live = createChannelLive(channelAddress('c', 'restart', 'restart'));
		const socket = FakeSocket.last!;
		socket.open();
		running(socket, 5, 'Openers');
		await vi.advanceTimersByTimeAsync(0);
		for (let i = 0; i < 70; i++) {
			live.sendMetrics({ watts: 200 });
			// The hub ticks every second; a socket left silent for 70 s is
			// one the store rightly gives up on (#2135).
			running(socket, 5 + i, 'Openers');
			await vi.advanceTimersByTimeAsync(1000);
		}
		expect(buffered.rows).toHaveLength(70);
		buffered.tail = [];
		phase(socket, 'idle', 70);
		await vi.advanceTimersByTimeAsync(0);
		expect(buffered.ended).toBe(0);
		expect(buffered.released).toBe(1);
		expect(live.lostSession).toEqual({ workoutName: 'Openers', minutes: 1 });
		// The next session clears the status; /ride's recovery card still
		// holds the ride.
		running(socket, 0, 'Main set');
		await vi.advanceTimersByTimeAsync(0);
		expect(live.lostSession).toBeNull();
		vi.useRealTimers();
	});

	// A socket that missed the closing tick comes back to an idle channel too —
	// but one that can still name its workout, because a session that closed
	// keeps it and a new pick replaces it. The hub saved that ride; saying
	// the server lost it would be a lie.
	it('does not blame the server for an idle channel that still names its workout', async () => {
		const live = createChannelLive(
			channelAddress('c', 'reconnected', 'reconnected'),
		);
		const socket = FakeSocket.last!;
		socket.open();
		running(socket, 5, 'Openers');
		await vi.advanceTimersByTimeAsync(0);
		for (let i = 0; i < 70; i++) {
			live.sendMetrics({ watts: 200 });
			// The hub ticks every second; a socket left silent for 70 s is
			// one the store rightly gives up on (#2135).
			running(socket, 5 + i, 'Openers');
			await vi.advanceTimersByTimeAsync(1000);
		}
		socket.onmessage?.({
			data: JSON.stringify({
				tick: {
					at: Date.now(),
					state: { phase: 'idle', elapsed: 0, workoutName: 'Openers' },
					riders: { u1: { seq: 70 } },
				},
			}),
		});
		await vi.advanceTimersByTimeAsync(0);
		expect(live.lostSession).toBeNull();
		vi.useRealTimers();
	});

	// The same restart, to someone watching from a phone: nothing of theirs
	// was recording, so there is nothing to recover and nothing to say.
	it('says nothing about a lost session to a rider who buffered nothing', async () => {
		const live = createChannelLive(
			channelAddress('c', 'spectator', 'spectator'),
		);
		const socket = FakeSocket.last!;
		socket.open();
		running(socket, 5, 'Openers');
		await vi.advanceTimersByTimeAsync(0);
		phase(socket, 'idle', 0);
		await vi.advanceTimersByTimeAsync(0);
		expect(buffered.ended).toBe(0);
		expect(live.lostSession).toBeNull();
		vi.useRealTimers();
	});

	it('opens one on a reload mid-session too', async () => {
		createChannelLive(channelAddress('c', 'reload', 'reload'));
		const socket = FakeSocket.last!;
		socket.open();
		running(socket, 600, 'Openers');
		await vi.advanceTimersByTimeAsync(0);
		expect(buffered.opened[0]?.startedAt).toBe(2_000_000 - 600_000);
		vi.useRealTimers();
	});
});

describe('channel live lost (#1500)', () => {
	beforeEach(() => {
		FakeSocket.last = null;
		vi.useFakeTimers();
	});

	/** One failed reconnect: the dialled socket closes without opening. */
	async function drop() {
		const socket = FakeSocket.last!;
		socket.close();
		socket.onclose?.();
		await vi.advanceTimersByTimeAsync(10_000);
	}

	it('turns to lost once the backoff has settled, and only then', async () => {
		const live = createChannelLive(channelAddress('c', 'lost', 'lost'));
		await vi.advanceTimersByTimeAsync(0);
		FakeSocket.last!.open();
		expect(live.lost).toBe(false);
		for (let i = 1; i < SETTLED_ATTEMPTS; i++) {
			await drop();
			expect(live.status).toBe('reconnecting');
			expect(live.lost).toBe(false);
		}
		await drop();
		expect(live.lost).toBe(true);
		// Back: the reading clears with the status, and the count starts over.
		FakeSocket.last!.open();
		expect(live.lost).toBe(false);
		expect(live.status).toBe('live');
		vi.useRealTimers();
	});

	it('redials at once, then after about 1, 2 and 5 s, never longer (docs/spec/voice.md)', async () => {
		vi.spyOn(Math, 'random').mockReturnValue(0.5); // no spread: the waits as written
		createChannelLive(channelAddress('c', 'backoff', 'backoff'));
		await vi.advanceTimersByTimeAsync(0);
		FakeSocket.last!.open();
		// The live socket drops: the first redial is in the same task.
		const live = FakeSocket.last!;
		live.close();
		live.onclose?.();
		expect(FakeSocket.last).not.toBe(live);
		for (const wait of [1_000, 2_000, 5_000, 5_000]) {
			const socket = FakeSocket.last!;
			socket.close();
			socket.onclose?.();
			await vi.advanceTimersByTimeAsync(wait - 1);
			expect(FakeSocket.last).toBe(socket);
			await vi.advanceTimersByTimeAsync(1);
			expect(FakeSocket.last).not.toBe(socket);
		}
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	it('redials at once when the tab comes back to the front', async () => {
		vi.spyOn(Math, 'random').mockReturnValue(0.5);
		const live = createChannelLive(channelAddress('c', 'front', 'front'));
		await vi.advanceTimersByTimeAsync(0);
		FakeSocket.last!.open();
		for (let i = 0; i < 4; i++) {
			const s = FakeSocket.last!;
			s.close();
			s.onclose?.();
		}
		// Waiting out a 5 s turn, the timer late in a background tab.
		const waiting = FakeSocket.last!;
		expect(live.status).toBe('reconnecting');
		document.dispatchEvent(new Event('visibilitychange'));
		expect(FakeSocket.last).not.toBe(waiting);
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	it('retry() dials now instead of waiting out the backoff', async () => {
		const live = createChannelLive(channelAddress('c', 'retry', 'retry'));
		await vi.advanceTimersByTimeAsync(0);
		FakeSocket.last!.open();
		for (let i = 0; i < SETTLED_ATTEMPTS; i++) await drop();
		const waiting = FakeSocket.last!;
		waiting.close();
		waiting.onclose?.();
		// The backoff is at its 5 s ceiling; the button does not wait for it.
		live.retry();
		expect(FakeSocket.last).not.toBe(waiting);
		// And the timer it cancelled dials nothing on top of the new socket.
		const dialled = FakeSocket.last;
		await vi.advanceTimersByTimeAsync(10_000);
		expect(FakeSocket.last).toBe(dialled);
		vi.useRealTimers();
	});
});

describe('channel live silence and offline (#2135, #2121)', () => {
	let online = true;
	beforeEach(() => {
		FakeSocket.last = null;
		online = true;
		Object.defineProperty(navigator, 'onLine', {
			configurable: true,
			get: () => online,
		});
		vi.useFakeTimers();
	});

	const tick = (socket: FakeSocket) =>
		socket.onmessage?.({ data: JSON.stringify({ tick: { at: Date.now() } }) });

	// The report: wifi swapped for ethernet under an open socket. The browser
	// kept it OPEN with nothing arriving, the hub dropped the rider, and the
	// tab said live until a refresh.
	it('drops a socket that stays open but stops hearing ticks', async () => {
		const live = createChannelLive(channelAddress('c', 'silent', 'silent'));
		const socket = FakeSocket.last!;
		socket.open();
		tick(socket);
		await vi.advanceTimersByTimeAsync(SILENCE_MS - 1);
		expect(live.status).toBe('live');
		await vi.advanceTimersByTimeAsync(1);
		expect(live.status).toBe('reconnecting');
		expect(socket.readyState).toBe(FakeSocket.CLOSED);
		// Through the ordinary backoff, without waiting for an onclose a dead
		// path may not deliver for minutes.
		await vi.advanceTimersByTimeAsync(1_000);
		expect(FakeSocket.last).not.toBe(socket);
		// The abandoned socket's close arrives late, after its replacement is
		// already live, and must not report that replacement as dropped.
		FakeSocket.last!.open();
		socket.onclose?.();
		expect(live.status).toBe('live');
		vi.useRealTimers();
	});

	it('keeps a socket that goes on hearing ticks', async () => {
		const live = createChannelLive(channelAddress('c', 'ticking', 'ticking'));
		const socket = FakeSocket.last!;
		socket.open();
		for (let second = 0; second < 30; second++) {
			tick(socket);
			await vi.advanceTimersByTimeAsync(1_000);
		}
		expect(live.status).toBe('live');
		expect(FakeSocket.last).toBe(socket);
		vi.useRealTimers();
	});

	// The report (#4090): a lossy link stalls TCP through three retransmits,
	// 1+2+4 s, then delivers the late ticks, while voice carries on over UDP.
	it('rides out a stall of three TCP retransmits', async () => {
		const live = createChannelLive(channelAddress('c', 'stall', 'stall'));
		const socket = FakeSocket.last!;
		socket.open();
		tick(socket);
		await vi.advanceTimersByTimeAsync(7_000);
		tick(socket);
		expect(live.status).toBe('live');
		expect(FakeSocket.last).toBe(socket);
		vi.useRealTimers();
	});

	it('says offline when the device is, and dials the moment it is back', async () => {
		const live = createChannelLive(channelAddress('c', 'offline', 'offline'));
		const socket = FakeSocket.last!;
		socket.open();
		online = false;
		window.dispatchEvent(new Event('offline'));
		expect(live.status).toBe('offline');
		expect(live.lost).toBe(false);
		const waiting = FakeSocket.last;
		online = true;
		window.dispatchEvent(new Event('online'));
		// Not the backoff's timer: the network is back now.
		expect(FakeSocket.last).not.toBe(waiting);
		FakeSocket.last!.open();
		expect(live.status).toBe('live');
		vi.useRealTimers();
	});
});

// #3103: a restart takes the session, never the road. The coach's screen
// keeps where the bunch last was, and one tap picks the same workout again
// from that metre — started, like any pick, once the tick shows it landed.
describe('channel live resumes the bunch after a restart', () => {
	beforeEach(() => {
		FakeSocket.last = null;
	});

	const route = {
		id: 'r1',
		hash: 'h',
		genName: 'Road · 30.0 km · 400 m',
		fromM: 0,
		lengthM: 30_000,
	};
	const onTheRoad = (socket: FakeSocket, coach: string, bunchM: number) =>
		socket.onmessage?.({
			data: JSON.stringify({
				tick: {
					at: Date.now(),
					state: {
						phase: 'running',
						elapsed: 600,
						coach,
						workoutName: 'Openers',
						totalSeconds: 3600,
						workoutJson:
							'{"name":"Openers","road":{"routeId":"r1","fromM":0,"toM":30000,"profile":"cut","originM":400},"steps":[]}',
						route,
					},
					world: { bunchM, speedMps: 9 },
				},
			}),
		});
	const restarted = (socket: FakeSocket) =>
		socket.onmessage?.({
			data: JSON.stringify({
				tick: { at: Date.now(), state: { phase: 'idle', elapsed: 0 } },
			}),
		});
	const sent = (socket: FakeSocket) =>
		socket.sent.map((m) => JSON.parse(m)).filter((m) => m.control);

	it('offers the coach the bunch back at its last metre, and starts it once the pick lands', () => {
		const live = createChannelLive(channelAddress('c', 'road', 'road'));
		const socket = FakeSocket.last!;
		socket.open();
		onTheRoad(socket, 'u1', 14_150);
		onTheRoad(socket, 'u1', 14_210);
		restarted(socket);
		expect(live.lostRoad?.route).toEqual({ id: 'r1', fromM: 14_210 });
		live.resumeRoad();
		const [pick] = sent(socket);
		expect(pick.control).toMatchObject({
			action: 'pick',
			workoutName: 'Openers',
			totalSeconds: 3600,
			route: { id: 'r1', fromM: 14_210 },
		});
		// The pick carries the road by reference, never the crew's cut.
		expect(JSON.parse(pick.control.workoutJson).road).toEqual({
			routeId: 'r1',
			fromM: 0,
			toM: 30_000,
		});
		expect(live.following).toBe(true);
		// Not yet: start waits for the tick that shows the pick.
		expect(sent(socket)).toHaveLength(1);
		socket.onmessage?.({
			data: JSON.stringify({
				tick: {
					at: Date.now(),
					state: { phase: 'idle', elapsed: 0, workoutName: 'Openers' },
				},
			}),
		});
		expect(sent(socket).at(-1)?.control).toEqual({ action: 'start' });
		// The new session clears the offer.
		onTheRoad(socket, 'u1', 14_210);
		expect(live.lostRoad).toBeNull();
	});

	// A new ride on a road waits on its start line (#3228): the pick lands
	// and nothing starts it but the coach's Start the ride.
	it('leaves a new pick on a road on its start line', () => {
		const live = createChannelLive(channelAddress('c', 'line', 'line'));
		const socket = FakeSocket.last!;
		socket.open();
		live.pickAndStart(
			{
				name: 'Openers',
				json: '{"name":"Openers","steps":[]}',
				totalSeconds: 600,
			},
			{ id: 'r1', fromM: 0 },
			true,
		);
		socket.onmessage?.({
			data: JSON.stringify({
				tick: {
					at: Date.now(),
					state: { phase: 'idle', elapsed: 0, workoutName: 'Openers', route },
				},
			}),
		});
		expect(sent(socket).map((m) => m.control.action)).toEqual(['pick']);
		expect(live.following).toBe(true);
	});

	it('keeps the road a session closed on, for its next leg, until the next goes live', () => {
		const live = createChannelLive(channelAddress('c', 'road4', 'road4'));
		const socket = FakeSocket.last!;
		socket.open();
		onTheRoad(socket, 'u1', 21_300);
		socket.onmessage?.({
			data: JSON.stringify({
				tick: {
					at: Date.now(),
					state: { phase: 'done', elapsed: 600, workoutName: 'Openers' },
				},
			}),
		});
		expect(live.endedRoad?.route).toEqual({ id: 'r1', fromM: 21_300 });
		expect(live.lostRoad).toBeNull();
		onTheRoad(socket, 'u1', 0);
		expect(live.endedRoad).toBeNull();
	});

	it('offers nothing to a rider who was not coaching, or after a session that closed', () => {
		const live = createChannelLive(channelAddress('c', 'road2', 'road2'));
		const socket = FakeSocket.last!;
		socket.open();
		onTheRoad(socket, 'someone-else', 9_000);
		restarted(socket);
		expect(live.lostRoad).toBeNull();

		onTheRoad(socket, 'u1', 9_000);
		socket.onmessage?.({
			data: JSON.stringify({
				tick: {
					at: Date.now(),
					state: { phase: 'done', elapsed: 600, workoutName: 'Openers' },
				},
			}),
		});
		restarted(socket);
		expect(live.lostRoad).toBeNull();
	});

	it('lets a refused pick go without starting anything', () => {
		const live = createChannelLive(channelAddress('c', 'road3', 'road3'));
		const socket = FakeSocket.last!;
		socket.open();
		onTheRoad(socket, 'u1', 5_000);
		restarted(socket);
		live.resumeRoad();
		socket.onmessage?.({
			data: JSON.stringify({
				error: {
					code: 'not_found',
					message: 'That route is not one of yours.',
				},
			}),
		});
		expect(live.following).toBe(false);
		socket.onmessage?.({
			data: JSON.stringify({
				tick: {
					at: Date.now(),
					state: { phase: 'idle', elapsed: 0, workoutName: 'Openers' },
				},
			}),
		});
		expect(sent(socket).map((m) => m.control.action)).toEqual(['pick']);
	});
});

describe('channel live drive', () => {
	beforeEach(() => {
		FakeSocket.last = null;
		vi.useFakeTimers();
	});

	// A race reads "Don't make me shift" off the socket at its flag (#3658),
	// so a reconnect — a new socket to the hub — says it again.
	it('tells the hub when WattRoom holds the watts, and again on a reconnect', async () => {
		const live = createChannelLive(channelAddress('c', 'drive', 'drive'));
		const first = FakeSocket.last!;
		first.open();
		live.setDrive(true);
		const drives = (s: FakeSocket) =>
			s.sent.map((raw) => JSON.parse(raw).drive).filter(Boolean);
		expect(drives(first)).toEqual([{ ergByRoad: true }]);
		first.close();
		first.onclose?.();
		await vi.advanceTimersByTimeAsync(2_500);
		const second = FakeSocket.last!;
		expect(second).not.toBe(first);
		second.open();
		expect(drives(second)).toEqual([{ ergByRoad: true }]);
	});
});

describe('channel live away', () => {
	beforeEach(() => {
		FakeSocket.last = null;
		vi.useFakeTimers();
	});

	it('says why the rider stepped out again on a reconnect', async () => {
		const live = createChannelLive(channelAddress('c', 'away', 'away'));
		const first = FakeSocket.last!;
		first.open();
		live.setAway(true, 'shower');
		first.close();
		first.onclose?.();
		await vi.advanceTimersByTimeAsync(2_500);
		const second = FakeSocket.last!;
		expect(second).not.toBe(first);
		second.open();
		expect(
			second.sent.map((raw) => JSON.parse(raw).away).filter(Boolean),
		).toEqual([{ away: true, reason: 'shower' }]);
	});
});

// The hub sends a match's frames as it runs and says once when it is over, so
// a screen that was away then heard neither.
describe('the table football over a reconnect', () => {
	it('keeps no match and no challenge from before, and takes what still stands', () => {
		const live = createChannelLive(channelAddress('c', 'table', 'table'));
		const first = FakeSocket.last!;
		first.open();
		const say = (socket: FakeSocket, message: object) =>
			socket.onmessage?.({ data: JSON.stringify(message) });
		const invite = {
			from: 'u2',
			fromName: 'Zita',
			to: 'u1',
			until: Date.now() + 30_000,
		};
		say(first, { toeggeli: { left: 'u1', right: 'u2', phase: 'play' } });
		say(first, { invite });
		expect(live.table?.left).toBe('u1');
		expect(live.invites).toHaveLength(1);

		first.close();
		first.onclose?.();
		const second = FakeSocket.last!;
		expect(second).not.toBe(first);
		second.open();
		expect(live.table).toBeNull();
		expect(live.invites).toEqual([]);
		say(second, { invite });
		expect(live.invites).toHaveLength(1);
	});
});
