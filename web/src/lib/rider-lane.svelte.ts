import type {
	GearState,
	LobbyClientMessage,
	LobbyLane,
	PauseState,
	RemoteCommand,
	SoloGameControl,
	SoloGameFrame,
	ViewState,
	XpNews,
} from '#lib/protocol.ts';
import { answerer } from '#lib/ride/answer-gap.ts';

/**
 * The rider's own lane on the lobby socket (#4425): the phone remote of a ride
 * alone, which has no voice channel socket to travel on (ADR-0093). Every
 * framed screen holds the lobby socket on every page (presence.svelte.ts), so
 * the screen riding alone and the rider's phone meet here. The hub sends a
 * screen's frames to its own rider's other screens only.
 *
 * The shape is a voice channel's remote (live.svelte.ts, #3217): the phone
 * sends presses, the riding screen hears them and answers with its gear,
 * pause and view.
 */
let send: ((msg: LobbyClientMessage) => void) | null = null;
let dialAgain: (() => void) | null = null;
// Not $state: nothing renders it, and the effect that claims must not
// depend on what it writes.
let claim: { riding: boolean; tab: string; device: string } = {
	riding: false,
	tab: '',
	device: '',
};
let elsewhere = $state('');
let gear = $state.raw<GearState | null>(null);
let pause = $state.raw<PauseState | null>(null);
let view = $state.raw<ViewState | null>(null);
let refusal = $state<string | null>(null);
let refusalOver: ReturnType<typeof setTimeout> | undefined;
/** How long a refusal stays up, as a voice channel's does (live.svelte.ts). */
export const REFUSAL_MS = 6_000;
// Dropped, not merely unopened: the first dial of a page is no fault.
let down = $state(false);
const listeners = new Set<(cmd: RemoteCommand) => void>();
const games = new Set<(frame: SoloGameFrame) => void>();
const earners = new Set<(news: XpNews) => void>();

/** Whether a lobby frame is the lane's rather than a presence ping. */
export function isLaneFrame(frame: LobbyLane): boolean {
	return !!(
		frame.ride ||
		frame.remote ||
		frame.gear ||
		frame.pause ||
		frame.view ||
		frame.game ||
		frame.error ||
		frame.xp
	);
}

function say(msg: LobbyClientMessage) {
	send?.(msg);
}
// The riding screen's answers, each past the hub's gap (answer-gap.ts).
const answerGear = answerer((gear: GearState) => say({ gear }));
const answerPause = answerer((pause: PauseState) => say({ pause }));
const answerView = answerer((view: ViewState) => say({ view }));

export const riderLane = {
	/**
	 * The lobby socket opened: say what this screen rides, which also asks
	 * where the rider's ride is. Resent on every open, as a sensor claim is.
	 */
	opened(next: (msg: LobbyClientMessage) => void, redial?: () => void) {
		send = next;
		dialAgain = redial ?? null;
		down = false;
		say({ ride: claim });
	},
	/** The socket closed: nothing sends until it opens again. */
	closed() {
		send = dialAgain = null;
		down = true;
	},
	/** The socket stopped for good (signed out): forget the ride elsewhere. */
	reset() {
		send = dialAgain = null;
		clearTimeout(refusalOver);
		down = false;
		elsewhere = '';
		gear = pause = view = null;
		refusal = null;
	},
	/** A frame the hub sent on the lane. */
	heard(frame: LobbyLane) {
		if (frame.xp) {
			for (const hear of earners) hear(frame.xp);
			return;
		}
		if (frame.ride) {
			elsewhere = frame.ride.device;
			if (!elsewhere) gear = pause = view = null;
		}
		if (frame.gear) gear = frame.gear;
		if (frame.pause) pause = frame.pause;
		if (frame.view) view = frame.view;
		// Its own time up: an answer to the press before it took a refusal down
		// in the same instant, and nobody read it.
		if (frame.error) {
			refusal = frame.error.message;
			clearTimeout(refusalOver);
			refusalOver = setTimeout(() => (refusal = null), REFUSAL_MS);
		}
		if (frame.remote) for (const hear of listeners) hear(frame.remote);
		if (frame.game) for (const hear of games) hear(frame.game);
	},

	/** This screen runs the rider's ride alone, or stopped. The whole state. */
	claimRide(riding: boolean, tab: string, device: string) {
		if (claim.riding === riding && claim.tab === tab && claim.device === device)
			return;
		claim = { riding, tab, device };
		say({ ride: claim });
	},
	/** The device word of another screen riding alone, or '' when none does. */
	get elsewhere() {
		return elsewhere;
	},

	// The remote's half, the shape PhoneRemote reads (remote-link.ts).
	sendRemote(action: string) {
		say({ remote: { action } });
	},
	get gear() {
		return gear;
	},
	get pause() {
		return pause;
	},
	get view() {
		return view;
	},
	get remoteRefusal() {
		return refusal;
	},
	get down() {
		return down;
	},
	redial() {
		dialAgain?.();
	},

	/** XP this rider just earned, whatever page they are on. */
	onXp(hear: (news: XpNews) => void) {
		earners.add(hear);
		return () => void earners.delete(hear);
	},

	// The riding screen's half.
	onRemote(hear: (cmd: RemoteCommand) => void) {
		listeners.add(hear);
		return () => void listeners.delete(hear);
	},
	sendGear(state: GearState) {
		answerGear(state);
	},
	sendPause(state: PauseState) {
		answerPause(state);
	},
	sendView(state: ViewState) {
		answerView(state);
	},

	// A game alone (#4539): the hub keeps its score on this lane, and answers
	// the screen riding it only.
	sendGame(control: SoloGameControl) {
		say({ game: control });
	},
	onGame(hear: (frame: SoloGameFrame) => void) {
		games.add(hear);
		return () => void games.delete(hear);
	},
};
