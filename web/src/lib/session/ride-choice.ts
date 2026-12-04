import { calledOut } from '#lib/channel/session-callout.ts';
import { liveSessionId } from '#lib/channel/tick-session.ts';
import type { LiveSession, SessionState } from '#lib/protocol.ts';
import { rideName } from '#lib/road/profile.ts';

/** With whom (#4616): alone, joining the session here, or starting one. */
export type RideWho = 'alone' | 'join' | 'start';

/** The session the ride sheet offers to join: what and how many. */
export interface RideJoin {
	id: string;
	workout: string;
	riders: number;
}

/**
 * The session the ride sheet offers to join (#4616): one riding in the call
 * itself, else the crew's own that someone in the call started, the one the
 * Lounge's line offers with its Join. A session started from a call runs on
 * its own connection (docs/SESSIONS.md), so the call's state never holds it.
 * Nothing the rider already rides.
 */
export function sessionToJoin(
	call: {
		state: Pick<SessionState, 'phase' | 'id' | 'workoutName'> | undefined;
		roster: readonly { id: string; inSession?: boolean }[];
	},
	crewSessions: readonly LiveSession[],
	me: string,
): RideJoin | null {
	const here = liveSessionId(call.state);
	const inIt = call.roster.filter((rider) => rider.inSession);
	if (here && !inIt.some((rider) => rider.id === me))
		return {
			id: here,
			workout: call.state?.workoutName || 'the session',
			riders: inIt.length,
		};
	const inCall = new Set(call.roster.map((rider) => rider.id));
	const [crew] = calledOut(crewSessions, inCall, me);
	return crew
		? {
				id: crew.id,
				workout: crew.workout ? rideName(crew.workout) : 'the session',
				riders: crew.riders.length,
			}
		: null;
}
