import type {
	ClientMessage,
	ControlRoute,
	Moved,
	Poke,
	RemoteCommand,
	RiderMetrics,
	FreeRoad,
	GearState,
	LoungeState,
	RoomAct,
	PauseState,
	ViewState,
	SensorClaim,
	SensorPairing,
	ServerMessage,
	ToeggeliCommand,
	ToeggeliInvite,
	ToeggeliState,
	ServerTick,
	SessionRecap,
} from '#lib/protocol.ts';
import {
	MinRideSamples,
	PokeKindBottle,
	ToeggeliCleared,
	RoadsideKindPaint,
	type RoadsideStamp,
} from '#lib/protocol.ts';
import type { PlaceAddress } from '#lib/channel/address.ts';
import { reconnectDelay } from '#lib/reconnect.ts';
import { answerer } from '#lib/ride/answer-gap.ts';
import { begin, endAfterFlush } from '#lib/perf/trace.ts';
import { fillDeck, type DeckHeard } from '#lib/channel/deck-heard.ts';
import { deckSays } from '#lib/channel/deck-says.ts';
import { toasts } from '#lib/toast.svelte.ts';
import { account } from '#lib/account.svelte.ts';
import { deviceWord } from '#lib/device.svelte.ts';
import { createVoiceSeat } from '#lib/channel/voice-seat.ts';
import { tabId } from '#lib/channel/rejoin.ts';
import { openRideBuffer, type RideBuffer } from '#lib/ride/buffer.ts';
import {
	observeServerTime,
	resetServerClock,
	serverNow,
} from '#lib/server-clock.ts';
import {
	REPLAY_SPACING_MS,
	replayFrames,
	timelineOrigin,
	timelineSecond,
} from '#lib/channel/replay.ts';
import { isLivePhase } from '#lib/channel/tick-session.ts';
import { roadOf, type LostRoad } from '#lib/channel/lost-road.ts';
import { askToShareRoute } from '#lib/road/share.ts';

/**
 * The live side of one voice channel (#18): a WebSocket to the hub, the
 * latest tick, and reconnect that never needs a button. The server owns
 * shared truth — this store renders it and forwards commands, deciding
 * nothing itself.
 */
export type LiveStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

/**
 * How long an open socket may hear nothing before it counts as dropped
 * (#2135): ten of the hub's 1 Hz ticks (docs/SPEC.md). A network path that
 * dies under an open socket — wifi traded for ethernet, a NAT forgetting the
 * flow — sends no close, so the browser keeps the socket OPEN for as long as
 * TCP takes to give up. The hub lets a rider go who leaves its ping unanswered
 * for 10 s, so without this the rider left everyone's roster while their own
 * tab still said live, and voice carried on underneath on its own connection.
 *
 * Not five (#4090): a lossy link that retransmits one segment three times
 * stalls the socket 1+2+4 s while voice carries on over UDP, and five seconds
 * dropped and redialled that rider forty times in a ride.
 */
export const SILENCE_MS = 10_000;

/**
 * Reconnects failed before the banner turns from "reconnecting" to "lost".
 * The backoff (reconnect.ts) dials at once, then after about 1, 2, 5 and 5 s:
 * the sixth redial is about the same 15 s the roster waits before announcing
 * the rider gone (docs/spec/voice.md). Past it the channel has said goodbye,
 * and the rider gets the one big button (#1500) while the automatic retry
 * keeps running underneath.
 */
export const SETTLED_ATTEMPTS = 6;

export function createChannelLive(address: PlaceAddress) {
	let status = $state<LiveStatus>('connecting');
	let tick = $state<ServerTick | null>(null);
	// The last session's recap (#2600): it rides the one tick its row lands
	// on, and the ended state draws it after. Let go when the next goes live.
	let recap = $state<SessionRecap | null>(null);
	// The last workout definition heard, by hash (#1710): the server sends
	// the JSON only on the tick that changes it and names it on every other.
	let workoutHeard: { hash: string; json: string } | null = null;
	// The last deck heard, by revision (#2838): the same pattern for the
	// jukebox, which only a command changes.
	let deckHeard: DeckHeard | null = null;
	let refusal = $state<string | null>(null);
	let refusalAt = 0;
	// The pick this tab means to start once the tick shows it landed, and
	// whether this tab follows the session it starts to its own address
	// (#2599); a refusal lets go of both.
	let startAfterPick: string | null = null;
	// Whether the last pick starts once it lands, or waits on its start line
	// (#3228): what a pick asked again after a share goes on to do.
	let pickStarts = true;
	let following = $state(false);
	// The last pick or game on a road, sent again once its owner shares the
	// route with a crew listed in the directory (#4149, ADR-0063).
	let roadAsk: ClientMessage | null = null;
	// A refusal a surface shows beside its own control, by its code's prefix
	// (errors.md): the jukebox's, the roadside's. Each stays six seconds.
	const routed = $state<
		Record<
			'jukebox' | 'roadside' | 'remote' | 'voice',
			{ message: string; at: number } | null
		>
	>({ jukebox: null, roadside: null, remote: null, voice: null });
	// Who wants a phone remote's press, off the tick like pairing (#3217).
	const remoteListeners = new Set<(cmd: RemoteCommand) => void>();
	// The holding tab's gear, as it last said it to this rider's other screens.
	let gear = $state<GearState | null>(null);
	// Whether the holding tab rides solo, and whether it is paused (#3217).
	let pause = $state<PauseState | null>(null);
	// The holding tab's page and view (#4223), as it last said them.
	let view = $state<ViewState | null>(null);
	// What the hub says this tab holds, and where the rider's other screens
	// hold the rest (#610). Server truth: a tab learns here that its claim
	// was refused, so nothing renders "paired" off its own click alone.
	let pairing = $state<SensorPairing>({});
	// Which of the rider's screens carries their voice (ADR-0089), asked
	// before this one joins the call.
	const voiceSeat = createVoiceSeat(
		(message) => send(message),
		() => (tabId() === 'no-storage' ? '' : tabId()),
		deviceWord,
		() => socket?.readyState === WebSocket.OPEN,
	);
	// Addressed off the tick like pairing: every update is one new request for
	// this rider's attention, carrying the authenticated sender and server time.
	let lastPoke = $state<Poke | null>(null);
	// A bottle handed up (#3022) arrives the same way and waits for the
	// rider's valley rather than announcing now — its own slot, so the poke's
	// path never has to know one exists.
	let lastBottle = $state<Poke | null>(null);
	// The table football (toeggeli.go): the match while it runs, and the
	// challenges standing between this rider and others, by who sent them.
	let table = $state<ToeggeliState | null>(null);
	let invites = $state<ToeggeliInvite[]>([]);
	// The crew's owner or an admin moved this rider elsewhere (#2730).
	let lastMove = $state<Moved | null>(null);
	// This socket's own public address (#2131), addressed off the tick for a
	// stronger reason than either of the two above: the tick goes to the whole
	// channel, and this is the one fact in the channel a rider may see about
	// themselves and about nobody else. It arrives once, on join. Null until
	// then, and null again on a socket that never got one.
	let ownIp = $state<string | null>(null);
	// The last claim sent, replayed on every reconnect — a fresh socket is a
	// fresh claim as far as the hub is concerned, and a trainer that stays
	// connected through a drop must not come back as somebody else's.
	let claim: SensorClaim | null = null;
	let socket: WebSocket | null = null;
	let closed = false;
	let attempts = $state(0);
	let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

	// Crash safety (#19): metrics buffer locally as well as streaming. When the
	// socket comes back, everything since the drop replays as a backfill — the
	// server dedupes by seq, so the overlap costs nothing.
	let buffer: RideBuffer | null = null;
	// The seq stream belongs HERE, beside the buffer that replays it and the
	// gap marker the replay starts from (#522) — not to whoever happens to
	// hold the trainer. One socket session, one stream: that is the unit the
	// server's ride record dedupes against, and the client's counter must not
	// be able to restart inside it.
	let seq = 0;
	// The last seq the hub said it received from this rider — every tick
	// carries the latest metrics per rider, seq included. The replay starts
	// there, not at the last one this tab stamped: on a silent drop the socket
	// reports success for tens of seconds of samples it never delivered, and
	// starting past them lost them for good (#1467). The overlap dedupes by
	// seq on the server, so over-replaying costs nothing.
	let acked = 0;
	let gapSeq: number | null = null;
	// The replay in flight (#2839): the seq of the first row it has not sent,
	// so a drop in the middle of it starts the next replay there, and which
	// replay it is, so the one a drop cut short stops.
	let replayFrom: number | null = null;
	let replayRun = 0;
	// Where the running timeline's second 0 sits on the server's clock, from
	// the last tick (#2814): what a buffered row is stamped with.
	let timelineAt: number | null = null;
	// One row a second (#791, audit 2026-09-09): the buffer is what a replay
	// sends and what a recovered .fit reads as one row per second, and a
	// trainer notifying at 2 Hz used to double both.
	let bufferedSecond = -1;
	// One buffer per SESSION, not per join (#1541): opened when the timeline
	// starts and ended when it closes, so the tab closed after a ride the
	// hub saved does not come back as "an unfinished ride" on /ride. Stamped
	// with server truth — the workout's name and the start the tick implies
	// — because that is what a recovered .fit is named and dated by.
	let riding = false;
	let openedFor = 0;
	let openedName = '';
	// How many seconds of this rider's own ride the buffer holds. The floor
	// the recovery card uses is the floor for saying anything about it: a
	// phone watching from the sofa buffers nothing and has nothing to lose.
	let bufferedRows = 0;
	// The session the server came back without (#1466, ADR-0052). A session
	// that ends leaves a `done` tick and a saved ride; a process that
	// restarted leaves an idle channel, because session.go only ever exits a
	// riding phase through done. Persistent status, not a toast: the ride is
	// the rider's to rescue and they are three metres from the screen
	// (AGENTS.md).
	let lostSession = $state<{ workoutName: string; minutes: number } | null>(
		null,
	);
	// The session is riding and nothing is being written down (#1466 finding
	// 4). Distinct from lostSession above, which is a ride that WAS buffered
	// and cannot be saved: this one has no buffer at all, so a restart or a
	// browser crash leaves not even a .fit. Known at the open, so the rider
	// hears it while they can still act on it (ADR-0052 rule 3).
	let noCrashSafety = $state(false);
	// The road this rider is coaching a session along, as the last live tick
	// left it, and the one a restart took with it (#3103): the coach's way
	// back is a new session picked from the bunch's last metre. Kept apart
	// from lostSession, which is about samples — a coach with no trainer
	// has none to lose and still has a bunch to put back.
	let lastRoad: LostRoad | null = null;
	let lostRoad = $state<LostRoad | null>(null);
	// And the one a session that closed rode, for its closing card's next
	// leg (#3103) — until the next session goes live.
	let endedRoad = $state<LostRoad | null>(null);
	function followSession(t: ServerTick) {
		const phase = t.state?.phase;
		const now = isLivePhase(phase);
		if (now === riding) return;
		riding = now;
		if (!now) {
			// `done` is the hub saying it closed the session and handed the
			// ride to the saver. Anything else is the channel re-forming around
			// a session nothing remembers, and the buffer is then the only
			// copy: settling it would stamp that copy finished, because the
			// fresh process acks the live stream it hears while holding
			// nothing to save.
			if (phase === 'done') {
				settle(buffer);
				endedRoad = lastRoad;
				lastRoad = null;
			} else {
				if (!t.state?.workoutName) lostRoad = lastRoad;
				// Nothing saved it, and nothing records it now (#2617).
				buffer?.release();
				if (bufferedRows >= MinRideSamples && !t.state?.workoutName)
					// No workout at all is the fresh process: a session that
					// closed keeps its workout named on every later tick, and a
					// new pick names the next one, so an idle channel that can
					// name nothing is one that remembers nothing. Only the
					// banner hangs on this — the buffer is kept on the `done`
					// test alone, which cannot be fooled by a coach who picks
					// the next workout before this tick arrives.
					lostSession = {
						workoutName: openedName,
						minutes: Math.round(bufferedRows / 60),
					};
			}
			buffer = null;
			noCrashSafety = false;
			return;
		}
		lostSession = null;
		lostRoad = null;
		endedRoad = null;
		const startedAt = t.at - (t.state.elapsed ?? 0) * 1000;
		openedFor = startedAt;
		openedName = t.state.workoutName || 'Session ride';
		bufferedSecond = -1;
		bufferedRows = 0;
		void openRideBuffer({
			rideId: `room-${address.key}-${startedAt}`,
			ownerId: account.me?.id,
			startedAt,
			workoutName: openedName,
		}).then((opened) => {
			if (!riding || openedFor !== startedAt) return opened.release();
			buffer = opened;
			noCrashSafety = !opened.crashSafe;
		});
	}

	// The close is the hub saying it saved what it heard — not that it heard
	// everything (#1536). A socket down when the timeline ran out replays its
	// tail into a session that has already saved, and nothing reads it again.
	// So a tail the hub never acknowledged, a minute or more of it, keeps the
	// buffer unfinished: /ride offers the .fit back. Export only — a session
	// buffer carries no workoutJson, so the card shows no Save that would
	// mint a second ride beside the hub's.
	function settle(opened: RideBuffer | null) {
		if (!opened) return;
		void opened.since(acked).then((tail) => {
			if (tail.length < MinRideSamples) opened.end();
			// The hub never heard its tail: offered back from here (#2617).
			else opened.release();
		});
	}

	// Rearmed by everything the hub sends. Running out means the socket is
	// dead, whatever its readyState says (SILENCE_MS).
	let silenceTimer: ReturnType<typeof setTimeout> | null = null;
	function heard() {
		if (silenceTimer !== null) clearTimeout(silenceTimer);
		silenceTimer = setTimeout(abandon, SILENCE_MS);
	}

	/** Give up on the current socket now. Its handlers go first: a close
	 * handshake over a dead path waits as long as the silence did, and its
	 * late onclose would start a second backoff beside this one. */
	function abandon() {
		const dead = socket;
		if (!dead) return;
		dead.onopen = null;
		dead.onmessage = null;
		dead.onclose = null;
		dead.close();
		onDrop();
	}

	function onDrop() {
		if (silenceTimer !== null) clearTimeout(silenceTimer);
		silenceTimer = null;
		if (closed) return;
		// Remember where the stream broke; the replay starts there — or where
		// a replay this drop cut short had got to, if that is further back.
		if (gapSeq === null) gapSeq = acked;
		if (replayFrom !== null) gapSeq = Math.min(gapSeq, replayFrom - 1);
		replayFrom = null;
		replayRun++;
		// Ride-critical errors are persistent status, never toasts
		// (AGENTS.md) — and recovery is automatic. Offline says
		// whose problem it is (#2121), but the backoff runs on either way:
		// navigator.onLine can call a working network offline, and a client
		// that believed it would never come back.
		status = navigator.onLine ? 'reconnecting' : 'offline';
		if (reconnectTimer !== null) clearTimeout(reconnectTimer);
		reconnectTimer = null;
		// Offline, an at-once dial only fails: 'online' dials the moment the
		// network is back, and the timer stays as the fallback.
		const wait = reconnectDelay(
			status === 'offline' ? Math.max(1, attempts) : attempts,
		);
		attempts += 1;
		// The first redial runs in this task, not on a timer: a background
		// tab's timers run late, and a blip is often over by the time it dials.
		if (wait === 0) connect();
		else reconnectTimer = setTimeout(connect, wait);
	}

	/** Dial now instead of waiting out the backoff. */
	function dialNow() {
		if (reconnectTimer !== null) clearTimeout(reconnectTimer);
		reconnectTimer = null;
		connect();
	}

	// The device's own network (#2121). Losing it drops the socket at once
	// instead of after the silence; getting it back dials at once instead of
	// at the backoff's next turn, which may be ten seconds out.
	function wentOffline() {
		if (socket && socket.readyState <= WebSocket.OPEN) abandon();
		else if (status === 'reconnecting') status = 'offline';
	}
	function cameOnline() {
		if (status === 'live') return;
		status = 'reconnecting';
		dialNow();
	}
	// A tab coming back to the front dials at once too: in the background
	// its timers ran late or not at all (a frozen tab runs none), so the
	// backoff's next turn may be long overdue.
	function cameBack() {
		if (document.visibilityState !== 'visible') return;
		if (status === 'reconnecting' || status === 'offline') dialNow();
	}

	function connect() {
		// Never dial while a socket is already in flight or open — an extra dial
		// is a second presence the server counts and leave() can't reach.
		if (closed || (socket && socket.readyState <= WebSocket.OPEN)) return;
		const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
		socket = new WebSocket(`${scheme}://${location.host}${address.ws}`);
		socket.onopen = () => {
			if (closed) {
				socket?.close();
				return;
			}
			// A fresh socket may have reached a restarted server; the old
			// clock window would hold a stale offset for eight seconds.
			resetServerClock();
			// A match may have ended, or a challenge lapsed, with nobody to
			// tell this screen: the hub sends again what still stands.
			table = null;
			invites = [];
			status = 'live';
			attempts = 0;
			heard();
			const queued = pending;
			pending = [];
			for (const message of queued) send(message);
			// What screen this is (#2131). Resent on every reconnect for the
			// reason the claim below is: a fresh socket is a fresh socket to
			// the hub, and a rider whose phone reconnected would otherwise go
			// blank on everyone's panel. The same coarse word the sensor claim
			// uses — it just no longer waits for a trainer nobody on a phone
			// has paired.
			send({ device: { kind: deviceWord() } });
			// Before the backfill: the replay below is metrics, and the hub
			// only takes metrics from the screen holding the trainer.
			if (claim) send({ sensors: claim });
			voiceSeat.replay();
			// The hub drops away with the rider's last socket (#706), and a
			// reconnect is a new socket. Re-declare it, or a rider who stepped
			// out quietly comes back on everyone else's screen but their own.
			if (away) send({ away: { away, reason: awayReason } });
			if (ergByRoad) send({ drive: { ergByRoad } });
			if (freeRoad.key) send({ freeRoad });
			if (gapSeq !== null && buffer) {
				const since = gapSeq;
				gapSeq = null;
				const run = ++replayRun;
				replayFrom = since + 1;
				void buffer
					.since(since)
					.then((rows) => replay(replayFrames(rows), run));
			}
		};
		socket.onmessage = (event) => {
			// `?perf` (#4541): the message and the Svelte update it causes.
			endAfterFlush('channel-message', begin());
			heard();
			const msg = JSON.parse(event.data) as ServerMessage;
			if (msg.poke?.kind === PokeKindBottle) lastBottle = msg.poke;
			else if (msg.poke) lastPoke = msg.poke;
			if (msg.moved) lastMove = msg.moved;
			if (msg.toeggeli)
				table = msg.toeggeli.phase === ToeggeliCleared ? null : msg.toeggeli;
			if (msg.invite) {
				const inv = msg.invite;
				invites = [
					...invites.filter((i) => !(i.from === inv.from && i.to === inv.to)),
					...(inv.gone ? [] : [inv]),
				];
			}
			if (msg.gear) gear = msg.gear;
			if (msg.pause) pause = msg.pause;
			if (msg.view) view = msg.view;
			if (msg.remote) for (const hear of remoteListeners) hear(msg.remote);
			if (msg.pairing) {
				// Off the tick by design (#610) — it is addressed to this
				// rider's sockets, not to the channel.
				pairing = msg.pairing;
			}
			voiceSeat.heard(msg);
			if (msg.connection) ownIp = msg.connection.ip;
			if (msg.tick) {
				// Before anything reads it: the tick's own timestamp is what
				// keeps the jukebox playhead on server time (#286).
				observeServerTime(msg.tick.at);
				// Filled back in before anything reads it, so nothing
				// downstream knows the definition stopped riding every tick.
				const state = msg.tick.state;
				if (state?.workoutJson) {
					workoutHeard = {
						hash: state.workoutHash ?? '',
						json: state.workoutJson,
					};
				} else if (
					state?.workoutHash &&
					state.workoutHash === workoutHeard?.hash
				) {
					state.workoutJson = workoutHeard.json;
				}
				deckHeard = fillDeck(msg.tick, deckHeard);
				tick = msg.tick;
				for (const event of msg.tick.events ?? []) {
					const said = deckSays(event, account.me?.displayName ?? '');
					if (said) toasts.push(said);
				}
				if (msg.tick.recap) recap = msg.tick.recap;
				else if (isLivePhase(state?.phase)) recap = null;
				// The ack before the session follows it: the closing tick's
				// own seq is what says whether the tail was heard (#1536).
				const me = account.me?.id;
				const mine = me ? msg.tick.riders?.[me] : undefined;
				if (mine) acked = mine.seq;
				timelineAt = timelineOrigin(msg.tick);
				if (isLivePhase(state?.phase)) lastRoad = roadOf(msg.tick, me);
				followSession(msg.tick);
				// Start follows the tick that shows the pick landed (#1764):
				// sent blind, a refused pick's reason was overwritten by
				// start's own refusal, and a refused pick after a good one
				// started the old one.
				if (
					startAfterPick &&
					state?.phase === 'idle' &&
					state.workoutName === startAfterPick
				) {
					startAfterPick = null;
					send({ control: { action: 'start' } });
				}
			}
			// A refused command is feedback, not a fault — it stays up long
			// enough to read (ticks arrive every second; clearing on each one
			// made refusals subliminal — audit #219).
			if (msg.error?.code === 'consent_forbidden' && roadAsk) {
				// A crew listed in the directory asks first (#4149, ADR-0063).
				startAfterPick = null;
				following = false;
				void shareThenSend(msg.error.message, roadAsk);
			} else if (msg.error) {
				const surface = (
					['jukebox', 'roadside', 'remote', 'voice'] as const
				).find((s) => msg.error!.code.startsWith(`${s}_`));
				// No ride runs on the holder: the last gear it said is gone (#3334).
				if (msg.error.code === 'remote_conflict') gear = null;
				if (surface)
					routed[surface] = { message: msg.error.message, at: Date.now() };
				else {
					refusal = msg.error.message;
					refusalAt = Date.now();
					startAfterPick = null;
					following = false;
				}
			} else {
				const now = Date.now();
				if (refusal && now - refusalAt > 6_000) refusal = null;
				for (const s of ['jukebox', 'roadside', 'remote', 'voice'] as const)
					if (routed[s] && now - routed[s].at > 6_000) routed[s] = null;
			}
		};
		socket.onclose = onDrop;
	}
	connect();
	window.addEventListener('offline', wentOffline);
	window.addEventListener('online', cameOnline);
	document.addEventListener('visibilitychange', cameBack);

	// Commands sent during a reconnect wait here and flush on reopen (audit
	// #219). Metrics are continuous and never queued; stale watts help nobody.
	let pending: ClientMessage[] = [];
	// Bounded: a long reconnect under a busy rider must not grow it forever.
	// Chat, the one command whose refusal a rider needed to hear (#650), goes
	// over HTTP now (#2437) and answers for itself.
	const PENDING_LIMIT = 16;
	// This socket's view of its rider being away (#706), kept so a reconnect
	// can re-declare it. Not $state: nothing renders from here — the roster
	// on the tick is what every screen draws, this rider's tile included.
	let away = false;
	let awayReason = '';
	// "Don't make me shift" (#3658), kept for the same reason: a race reads
	// it off the socket at its flag, and a reconnect is a new socket.
	let ergByRoad = false;
	// The road a free ride here rides (#3117), its key and its way; kept for
	// the same reason.
	let freeRoad: FreeRoad = { key: '' };
	/** On the wire, or waiting for it; past the bound, dropped. Metrics are
	 * never queued: the next sample supersedes a lost one. */
	// One frame a replay, a frame at a time — the hub takes one a second — and
	// only on an open socket: a frame queued for the next one would land beside
	// that one's own replay and be dropped as the second inside a second.
	function replay(frames: RiderMetrics[][], run: number) {
		if (run !== replayRun || socket?.readyState !== WebSocket.OPEN) return;
		const [frame, ...rest] = frames;
		if (frame) send({ backfill: { samples: frame } });
		replayFrom = rest[0]?.[0]?.seq ?? null;
		if (rest.length > 0) setTimeout(() => replay(rest, run), REPLAY_SPACING_MS);
	}

	/**
	 * Pick a workout — on a road, from where the route says — and start it
	 * once the tick shows the pick landed; this tab then follows the session
	 * to its address. `toLine` stops on the start line instead (#3228): a new
	 * ride on a road, which the coach starts from there once the riders are
	 * ready. A bunch resumed after a restart starts at once.
	 */
	function pickAndStart(
		workout: { name: string; json: string; totalSeconds: number },
		route?: ControlRoute,
		toLine = false,
	) {
		send({
			control: {
				action: 'pick',
				workoutName: workout.name,
				workoutJson: workout.json,
				totalSeconds: workout.totalSeconds,
				route,
			},
		});
		startAfterPick = toLine ? null : workout.name;
		pickStarts = !toLine;
		following = true;
	}

	async function shareThenSend(ask: string, again: ClientMessage) {
		const control = again.control!;
		const shared = await askToShareRoute(control.route!.id, address.crew, ask);
		if (!shared) return;
		if (!shared.ok) {
			refusal = shared.error.message;
			refusalAt = Date.now();
			return;
		}
		send(again);
		if (control.action === 'pick' && pickStarts)
			startAfterPick = control.workoutName ?? null;
		following = true;
	}

	function send(message: ClientMessage) {
		if (message.control?.route) roadAsk = message;
		if (socket?.readyState === WebSocket.OPEN) {
			socket.send(JSON.stringify(message));
			return;
		}
		if (message.metrics) return;
		if (pending.length >= PENDING_LIMIT) return;
		pending.push(message);
	}
	// The holder's answers, each past the hub's gap (answer-gap.ts).
	const answerPause = answerer((pause: PauseState) => send({ pause }));
	const answerGear = answerer((gear: GearState) => send({ gear }));
	const answerView = answerer((view: ViewState) => send({ view }));

	return {
		get status() {
			return status;
		},
		/** Dropped out of the channel for now, reconnecting or offline — never
		 * the first connect of an entry, which must not read as a fault (#1411). */
		get down() {
			return status === 'reconnecting' || status === 'offline';
		},
		/** Reconnecting past the backoff's settling point: time for the button. */
		get lost() {
			return status === 'reconnecting' && attempts >= SETTLED_ATTEMPTS;
		},
		/** The one big button. */
		retry: dialNow,
		get tick() {
			return tick;
		},
		get recap() {
			return recap;
		},
		get refusal() {
			return refusal;
		},
		/** The ride the server came back without, for the shell's status
		 * banner (#1466) — null unless a session vanished with a minute or
		 * more of this rider's own samples buffered. */
		get lostSession() {
			return lostSession;
		},
		/** This session ride is being recorded with no crash safety at all
		 * (#1466) — the browser's storage would not open, so there is no
		 * copy to recover from and nothing to replay a dropped socket with. */
		get noCrashSafety() {
			return noCrashSafety;
		},
		get jukeboxRefusal() {
			return routed.jukebox?.message ?? null;
		},
		/** Why the phone remote's last press was refused (#3217). */
		get remoteRefusal() {
			return routed.remote?.message ?? null;
		},
		get roadsideRefusal() {
			return routed.roadside?.message ?? null;
		},
		/** What this tab holds and what its rider's other screens hold (#610). */
		get pairing() {
			return pairing;
		},
		/**
		 * Ask to carry this rider's voice here before joining the call
		 * (ADR-0089); `take` moves it from another of their screens.
		 */
		claimVoice: (take: boolean) => voiceSeat.claim(take, pairing),
		voiceClaimTimedOut: () => voiceSeat.timedOut(),
		/** This screen left the call. */
		releaseVoice: () => voiceSeat.release(),
		/** The match at the room's table, while one runs. */
		get table() {
			return table;
		},
		/** Challenges to the table this rider sent or was sent, still standing. */
		get invites() {
			return invites;
		},
		/** A move at the table: a challenge, an answer, the rods, walking away. */
		toeggeli(cmd: ToeggeliCommand) {
			send({ toeggeli: cmd });
		},
		get lastPoke() {
			return lastPoke;
		},
		get lastBottle() {
			return lastBottle;
		},
		/** The gear the holding tab last reported (#3217), or null. */
		get gear() {
			return gear;
		},
		/** One press on the phone remote, for the tab holding the trainer. */
		sendRemote(action: string) {
			send({ remote: { action } });
		},
		/** The holding tab's pause state (#3217), or null before it has said. */
		get pause() {
			return pause;
		},
		sendPause(state: PauseState) {
			answerPause(state);
		},
		/** The holder's gear, for the rider's other screens. */
		sendGear(state: GearState) {
			answerGear(state);
		},
		/** The holding tab's page and view (#4223), or null before it has said. */
		get view() {
			return view;
		},
		/** The holder's page and view, for the rider's other screens. */
		sendView(state: ViewState) {
			answerView(state);
		},
		/** Hear every remote press addressed to this tab; returns the way out. */
		onRemote(hear: (cmd: RemoteCommand) => void) {
			remoteListeners.add(hear);
			return () => void remoteListeners.delete(hear);
		},
		get lastMove() {
			return lastMove;
		},
		/**
		 * The address this socket reached the server from (#2131). Yours and
		 * only ever yours — the server sends it to the socket it belongs to
		 * and puts it nowhere near the roster.
		 */
		get ownIp() {
			return ownIp;
		},
		/**
		 * Tell the hub which sensors this tab has connected. Idempotent: the
		 * whole set every time, so a release is just a shorter list, and the
		 * same set twice sends nothing.
		 */
		claimSensors(next: SensorClaim) {
			const same =
				claim !== null &&
				claim.tab === next.tab &&
				claim.device === next.device &&
				claim.held.length === next.held.length &&
				claim.held.every((kind, i) => kind === next.held[i]);
			claim = next;
			if (!same) send({ sensors: next });
		},
		/** Stamps the sample with this session's next seq, then sends it. */
		sendMetrics(sample: Omit<RiderMetrics, 'seq'>) {
			const metrics: RiderMetrics = { ...sample, seq: ++seq };
			const at = Date.now();
			const second = Math.floor(at / 1000);
			if (second > bufferedSecond) {
				bufferedSecond = second;
				if (buffer) {
					// Counted where it is written, so the count is what the
					// recovery card will actually find (#1466).
					bufferedRows++;
					buffer.append({
						seq: metrics.seq,
						watts: metrics.watts,
						cadence: metrics.cadence ?? 0,
						heartRate: metrics.hr ?? 0,
						// What a replay needs to be scored as it was ridden
						// (#2814, #2839); the live frame lets the hub stamp
						// the second itself.
						bias: metrics.bias,
						released: metrics.released,
						clock: timelineSecond(timelineAt, serverNow()),
						at,
					});
				}
			}
			send({ metrics });
		},
		/** The session ride ended on this screen: the buffer is not a crash to
		 * recover, unless the hub never heard its tail (#1536). */
		finish() {
			settle(buffer);
			buffer = null;
		},
		/** Fire a soundboard pad (#877): only the clip id crosses the wire —
		 * the hub fills in who fired it, and every listener fetches the audio. */
		fireClip(clipId: string) {
			send({ board: { clipId } });
		},
		/** Stop your own clip (#1321): a fire with no clip, so every listener
		 * ends your voice. */
		stopClip() {
			send({ board: { clipId: '' } });
		},
		/** A cheer for everyone, or for one rider in the channel (#3116). */
		cheer(emoji: string, to?: string) {
			send({ cheer: to ? { emoji, to } : { emoji } });
		},
		poke(to: string) {
			send({ poke: { to } });
		},
		/** Hand a rider in the session a bottle from the roadside (#3022). */
		bottle(to: string) {
			send({ poke: { to, kind: PokeKindBottle } });
		},
		/** Chalk a stamp on the road (#3029); an initial names its rider. */
		paint(
			stamp: RoadsideStamp,
			at: { atM: number; lap: number },
			forRider?: string,
		) {
			routed.roadside = null;
			send({
				roadside: {
					kind: RoadsideKindPaint,
					stamp,
					atM: at.atM,
					lap: at.lap,
					...(forRider ? { for: forRider } : {}),
				},
			});
		},
		/**
		 * Step out, or come back (#706). The whole state, never a toggle: the
		 * hub cannot then be left holding the opposite of what the rider sees
		 * because one message went missing.
		 */
		setAway(next: boolean, reason = '') {
			away = next;
			awayReason = next ? reason : '';
			send({ away: { away, reason: awayReason } });
		},
		/**
		 * The lounge's lamp and weather for everyone here (ADR-0094). The
		 * whole state, like away.
		 */
		setLounge(next: LoungeState) {
			send({ lounge: next });
		},
		/** A rider's move in the cozy room: a seat, an emote, a heart. */
		room(act: RoomAct) {
			send({ room: act });
		},
		/**
		 * Whether WattRoom holds the watts on a road for this rider — "Don't
		 * make me shift" — which a race rides unranked (ADR-0084, #3658).
		 */
		setDrive(next: boolean) {
			if (next === ergByRoad) return;
			ergByRoad = next;
			send({ drive: { ergByRoad } });
		},
		/**
		 * The road this screen free-rides, by key, '' off one, and its way
		 * along it (#3117).
		 */
		rideRoad(road: FreeRoad) {
			if (road.key === freeRoad.key && !!road.reverse === !!freeRoad.reverse)
				return;
			freeRoad = road;
			send({ freeRoad });
		},
		/** One jukebox command. The wire shape IS the argument (#286) — six
		 * positional optionals were a bug waiting to be passed in the wrong
		 * order, and two of them already had been. */
		jukebox(command: import('#lib/protocol.ts').JukeboxCommand) {
			// The dock's own end-of-track report is not the rider acting: it
			// must not wipe a refusal they are still reading (#824).
			if (command.action !== 'ended' && command.action !== 'unplayable')
				routed.jukebox = null;
			send({ jukebox: command });
		},
		control(
			action: string,
			workout?: {
				name: string;
				json: string;
				totalSeconds: number;
				/** The road the pick rides, when it rides one (#3095, #3105). */
				route?: import('#lib/protocol.ts').ControlRoute;
			},
			/** For "game": the mode, and a race's road and minutes (#3777). */
			game?: Pick<
				import('#lib/protocol.ts').Control,
				'gameMode' | 'route' | 'minutes'
			>,
		) {
			send({
				control: {
					action,
					workoutName: workout?.name,
					workoutJson: workout?.json,
					totalSeconds: workout?.totalSeconds,
					route: workout?.route ?? game?.route,
					gameMode: game?.gameMode,
					minutes: game?.minutes,
				},
			});
		},
		pickAndStart,
		/** Follow the next session this tab starts, however it started it. */
		follow() {
			following = true;
		},
		/** Whether this tab goes to the next session's address when it opens. */
		get following() {
			return following;
		},
		/** It went. */
		followed() {
			following = false;
		},
		/** The road a restart took from this rider's session (#3103), or null. */
		get lostRoad() {
			return lostRoad;
		},
		/** The road the session this rider coached rode, once it closed (#3103). */
		get endedRoad() {
			return endedRoad;
		},
		/** Put the bunch back where it was: the same workout, a new session. */
		resumeRoad() {
			if (!lostRoad) return;
			const { workoutName, workoutJson, totalSeconds, route } = lostRoad;
			pickAndStart(
				{ name: workoutName, json: workoutJson, totalSeconds },
				route,
			);
		},
		/** The coach gives the session to someone in the channel (#2636). */
		handOff(rider: string) {
			send({ control: { action: 'handoff', rider } });
		},
		close() {
			closed = true;
			// Left mid-session: this tab records no more of it (#2617).
			buffer?.release();
			if (reconnectTimer !== null) clearTimeout(reconnectTimer);
			if (silenceTimer !== null) clearTimeout(silenceTimer);
			window.removeEventListener('offline', wentOffline);
			window.removeEventListener('online', cameOnline);
			document.removeEventListener('visibilitychange', cameBack);
			socket?.close();
		},
	};
}
