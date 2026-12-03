import type { LiveSession } from '#lib/protocol.ts';
import { rideName } from '#lib/road/profile.ts';

/**
 * The sessions a call offers its rider (WATTROOM.md: a call shows who in it
 * rides a session and which one, with Join): every one whose coach is in
 * this call, from its start to its end, that the rider is not riding.
 */
export function calledOut(
	sessions: readonly LiveSession[],
	inCall: ReadonlySet<string>,
	me: string,
): LiveSession[] {
	return sessions.filter(
		(session) => inCall.has(session.coach) && !session.riderIds.includes(me),
	);
}

/** "Ana rides Sweet Spot 2×20": the coach and what they ride. */
export function calloutLine(session: LiveSession): string {
	const what = session.workout ? rideName(session.workout) : 'a session';
	return `${session.coachName} rides ${what}`;
}

/**
 * The sessions not announced yet, marked announced: each is heard once per
 * tab, however often the lounge mounts.
 */
export function firstHeard(
	sessions: readonly LiveSession[],
	heard: Set<string>,
): LiveSession[] {
	const fresh = sessions.filter((session) => !heard.has(session.id));
	for (const session of fresh) heard.add(session.id);
	return fresh;
}
