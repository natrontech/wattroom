import { faultCopy } from '#lib/channel/fault-copy.ts';
import type { TrainerStatus } from '#lib/ble/trainer.ts';
import { DEFAULTS } from '#lib/workout/guards.ts';

/**
 * Slot 1's persistent lines over the world (#3212, TARGETS G3): one line per
 * state, with the one button that mends it. Ride-critical, so status and
 * never a toast (errors.md). The trainer faults keep their words in
 * channel/fault-copy.ts; this is the rest of the ride's own states.
 */
export interface StatusLine {
	text: string;
	/** The one button that mends it; absent where the state mends itself. */
	action?: string;
	/** Needs the rider now (alert) rather than waiting politely (status). */
	alert?: boolean;
}

export type StatusState =
	| 'trainer-quiet'
	| 'guard-released'
	| 'socket-down'
	| 'voice-down'
	| 'road-removed'
	| 'map-not-yours'
	| 'server-restarted'
	| 'no-crash-copy';

const LINES: Record<StatusState, StatusLine> = {
	'trainer-quiet': {
		text: 'Your trainer went quiet.',
		action: 'Reconnect trainer',
		alert: true,
	},
	'guard-released': {
		text: `Trainer released for ${DEFAULTS.spiralReleaseSeconds} s, spin up.`,
	},
	'socket-down': { text: 'Reconnecting, your ride is still recording.' },
	'voice-down': { text: 'Voice reconnecting' },
	'road-removed': {
		text: 'This road was removed by its owner, riding on without it.',
	},
	'map-not-yours': {
		text: "You ride this road's heights; its map is its owner's.",
	},
	'server-restarted': {
		text: 'The server restarted, your ride came back from this browser.',
	},
	// The ride buffer would not open (#1466 finding 4): nothing to press.
	'no-crash-copy': { text: 'Not keeping its own copy of this ride' },
};

export function statusLine(state: StatusState): StatusLine {
	return LINES[state];
}

/**
 * A trainer gone quiet as one line (#3212): fault-copy's words where it has a
 * line for the state, else the quiet line's, each with its one button and
 * that button's full name.
 */
export function trainerLine(
	state: 'silent' | 'reconnecting' | 'lost',
	/** The ride waits for it (docs/spec/riding.md). */
	paused = false,
): {
	text: string;
	action: string;
	name: string;
} {
	const fault = faultCopy({ kind: 'trainer', state, paused });
	const quiet = LINES['trainer-quiet'];
	return fault.line && fault.lineAction && fault.action
		? { text: fault.line, action: fault.lineAction, name: fault.action }
		: { text: quiet.text, action: quiet.action!, name: quiet.action! };
}

/** What a ride without samples says of its trainer, by the link's own status. */
export const quietTrainer = (
	status: TrainerStatus | undefined,
): 'silent' | 'reconnecting' | 'lost' =>
	status === 'connected'
		? 'silent'
		: status === 'disconnected'
			? 'lost'
			: 'reconnecting';

/** Build slow: the Skyline shows at once, with how far the road is. */
export function buildingLine(percent: number): StatusLine {
	const shown = Math.round(Math.min(100, Math.max(0, percent)));
	return { text: `Building the road... ${shown} %` };
}
