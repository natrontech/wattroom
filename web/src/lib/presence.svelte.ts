import { api } from '#lib/api.ts';
import { reconnectDelay } from '#lib/reconnect.ts';
import { STALE_AFTER, latestRead, readOrder } from '#lib/stale.ts';
import type { CrewRef } from '#lib/crew-types.ts';
import type { LobbyClientMessage, LobbyLane } from '#lib/protocol.ts';
import { isLaneFrame, riderLane } from '#lib/rider-lane.svelte.ts';

/**
 * The one shared presence feed (#251), replacing three 10 s pollers: a lobby
 * socket to /ws/presence that the hub pings on ANY presence change — join,
 * leave, voice, camera, phase, riding, a friend coming online. The socket
 * carries no data; a ping means "re-fetch what you show". Holding it is what
 * makes YOU read as online to your friends. It also carries the rider's own
 * lane (rider-lane.svelte.ts, #4425): a ride alone's phone remote.
 */
let crews = $state<CrewRef[]>([]);
// The last read's failure. A failed read used to become an empty list, and
// Home told a rider with ten rooms to open their first (audit 2026-09-09);
// now the list you had stays and the page can say what happened.
let error = $state<string | null>(null);
// How many reads in a row have failed. The socket dropping is not the frozen
// case — the fallback poll below and the visibility re-fetch bound that — but
// a read that keeps failing with a list already on screen is unbounded: the
// crews, the dots and "32 min in" keep their last values with full confidence
// for as long as it lasts (#1743).
let failures = $state(0);
const order = readOrder();
let version = $state(0);
let socket: WebSocket | null = null;
let fallback: ReturnType<typeof setInterval> | null = null;
let reconnect: ReturnType<typeof setTimeout> | null = null;
let attempts = 0;
let stopped = true;
// #912: the hub pings EVERY signed-in rider on every chat line, and the ping
// is contentless by design, so each one used to be its own fetch — a fast
// exchange of N messages cost N round trips per rider online anywhere. The
// server's own ping channel only coalesces when a writer falls behind, which
// it normally does not.
const PING_WINDOW_MS = 250;
let pingWindow: ReturnType<typeof setTimeout> | null = null;
let pingedDuringWindow = false;
// PERF-07: start() reads, then the socket opens and the hub pings for your own
// arrival, and the read that catches up on those used to bump `version` a
// second time. Every follower then re-read what it had read on mount: five
// endpoints asked twice on every page load. Until the window after the first
// open closes, a catch-up refreshes the feed and leaves `version` alone.
// ponytail: a real change inside those few hundred ms reaches the followers
// with the next ping or the 60 s poll; the feed itself still has it.
let starting = false;
let opened = false;
let quiet = false;

async function read() {
	const catchUp = quiet;
	quiet = false;
	const mine = order.begin();
	const res = await api<{ crews: CrewRef[] }>('/api/crews');
	if (!order.lands(mine)) return;
	if (res.ok) {
		error = null;
		failures = 0;
		crews = res.data.crews;
	} else {
		error = res.error.message;
		failures += 1;
	}
	if (!catchUp || version === 0) version += 1;
	// Arrivals are the crew read's to announce (crew-arrivals.ts, #2457).
}
// One read at a time (#4565): starting, the socket opening and the hub's ping
// for your own arrival come within a few ms of each other.
const refresh = latestRead(read);
/** A read every follower re-reads on. */
function loud() {
	quiet = false;
	return refresh();
}

/**
 * A ping-driven refresh, at most one per window. Leading edge on purpose: the
 * badge for the first message of a conversation must not wait 250 ms, and it
 * is the burst behind it that is worth collapsing. A ping that lands inside
 * the window is not dropped — it refreshes once when the window closes, so
 * the last state of a burst is always fetched.
 */
function refreshCoalesced() {
	if (pingWindow) {
		pingedDuringWindow = true;
		return;
	}
	quiet = starting;
	void refresh();
	pingWindow = setTimeout(() => {
		pingWindow = null;
		const startedAndOpen = opened;
		if (pingedDuringWindow) {
			pingedDuringWindow = false;
			refreshCoalesced();
		}
		if (startedAndOpen) starting = false;
	}, PING_WINDOW_MS);
}

function connect() {
	// This dial is the pending one's: two timers would each keep redialling.
	if (reconnect) clearTimeout(reconnect);
	reconnect = null;
	// Never dial while a socket is in flight or open (same rule as the voice
	// channel's WS).
	if (stopped || (socket && socket.readyState <= WebSocket.OPEN)) return;
	const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
	socket = new WebSocket(`${scheme}://${location.host}/ws/presence`);
	// On (re)open, catch up on whatever the gap missed.
	const open = socket;
	socket.onopen = () => {
		attempts = 0;
		opened = true;
		// Through the window: the first open comes a few ms after start()'s
		// read, and the hub's ping for your own arrival right behind it.
		refreshCoalesced();
		sayLooking();
		riderLane.opened(
			(msg) => {
				if (open.readyState === WebSocket.OPEN) open.send(JSON.stringify(msg));
			},
			() => {
				if (socket !== open) return;
				abandon();
				dropped();
			},
		);
	};
	socket.onmessage = (event) => {
		let frame: LobbyLane = {};
		try {
			frame = (JSON.parse(event.data) as LobbyLane | null) ?? {};
		} catch {
			// Not JSON: a ping all the same.
		}
		if (isLaneFrame(frame)) riderLane.heard(frame);
		else refreshCoalesced();
	};
	socket.onclose = () => {
		if (socket === open) dropped();
	};
}

function dropped() {
	if (stopped) return;
	riderLane.closed();
	// At once, then jittered (reconnect.ts, #1741): a server restart
	// brought the whole fleet back in lockstep at 2 s, 4 s, 8 s.
	// Offline, an at-once dial only hangs or fails: 'online' dials.
	const wait = reconnectDelay(
		navigator.onLine ? attempts : Math.max(1, attempts),
	);
	attempts++;
	if (wait === 0) connect();
	else reconnect = setTimeout(connect, wait);
}

/**
 * The device lost its network: the socket is dead now, though its close can
 * take a minute to say so, as in live.svelte.ts. A phone remote's press sent
 * into it would land whenever the network is back.
 */
function onOffline() {
	if (!socket || socket.readyState > WebSocket.OPEN) return;
	abandon();
	dropped();
}

/** The network is back: a dial from before it may hang for a minute more. */
function onOnline() {
	if (socket?.readyState === WebSocket.CONNECTING) abandon();
	connect();
}

/** Lets go of the socket now, its late close with it. */
function abandon() {
	if (!socket) return;
	socket.onopen = socket.onmessage = socket.onclose = null;
	socket.close();
	socket = null;
}

// Whether this screen has WattRoom in view: while any of a rider's screens
// does, the server pushes them nothing (WATTROOM.md "Notifications").
function sayLooking() {
	if (socket?.readyState !== WebSocket.OPEN) return;
	const msg: LobbyClientMessage = {
		looking: document.visibilityState === 'visible',
	};
	socket.send(JSON.stringify(msg));
}

function onVisible() {
	sayLooking();
	if (document.visibilityState !== 'visible' || stopped) return;
	void loud();
	connect();
}

export const presence = {
	/** Every crew you are in (#1476), live. */
	get crews() {
		return crews;
	},
	/** False until the first answer lands — a skeleton, not an empty list. */
	get loaded() {
		return version > 0;
	},
	/** The server's message when the last read failed; null when it answered. */
	get error() {
		return error;
	},
	/**
	 * What is on screen is older than it looks: two reads in a row have
	 * failed, so the crew list, the presence dots and "32 min in" are frozen
	 * at whatever they last were. The sidebar marks its crew header with it —
	 * the populated half of errors.md's four states, which only the empty half
	 * used to have.
	 */
	get stale() {
		return failures >= STALE_AFTER;
	},
	/** Bumps on every change ping — pages re-fetch what they show off this. */
	get version() {
		return version;
	},
	/** Re-fetch now — after leaving or joining a crew, ahead of the next ping. */
	reload() {
		void loud();
	},
	/** Idempotent; the layout starts it once signed-in and framed. */
	start() {
		if (!stopped) return;
		stopped = false;
		refreshCoalesced();
		starting = true;
		connect();
		// A tab that wakes from sleep has a socket the browser may not report
		// dead for a while and dots drawn with full confidence (#1741): on
		// becoming visible, re-fetch and re-dial — a live socket makes the
		// dial a no-op.
		document.addEventListener('visibilitychange', onVisible);
		window.addEventListener('offline', onOffline);
		window.addEventListener('online', onOnline);
		// ponytail: 60 s fallback poll behind the push — covers a dead socket
		// and keeps "32 min in" from freezing when nothing else changes.
		fallback = setInterval(() => void loud(), 60_000);
	},
	stop() {
		stopped = true;
		document.removeEventListener('visibilitychange', onVisible);
		window.removeEventListener('offline', onOffline);
		window.removeEventListener('online', onOnline);
		if (fallback) clearInterval(fallback);
		if (reconnect) clearTimeout(reconnect);
		order.reset();
		refresh.reset();
		failures = 0;
		if (pingWindow) clearTimeout(pingWindow);
		pingWindow = null;
		pingedDuringWindow = false;
		starting = opened = quiet = false;
		socket?.close();
		socket = null;
		riderLane.reset();
		crews = [];
		error = null;
	},
};
