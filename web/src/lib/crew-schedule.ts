import { api, loadApi, type ApiResult } from '#lib/api.ts';
import { joinSessionPath } from '#lib/channel/address.ts';
import { voiceChannelPath } from '#lib/channels.ts';
import { toLocalInput } from '#lib/components/when.ts';
import { serverNow } from '#lib/server-clock.ts';
import type { CrewRole } from '#lib/crew.ts';
import type { PlanAnswers, RsvpAnswer } from '#lib/session/rsvp.ts';
import { askToShareRoute } from '#lib/road/share.ts';

/**
 * The crew's schedule (#2440, #2452): one calendar for the crew, a plan naming
 * the voice channel it will run in or none yet. The server's roles matrix:
 * any member plans and answers; the owner and admins move and cancel any
 * plan, a member their own; any member who may enter the channel starts one.
 */

/**
 * One of the crew's planned sessions (#2440) as you may see it: a plan in a
 * private channel that does not name you is not in the list.
 */
export interface CrewPlan extends PlanAnswers {
	id: string;
	workoutName: string;
	workoutJson: string;
	startsAt: string;
	createdBy: string;
	/** The voice channel it will run in; absent while it names none. */
	channelId?: string;
	channelName?: string;
	/** You planned it, so you may move or cancel it. */
	mine?: boolean;
}

/** The crew's calendar, soonest first. */
export function fetchCrewSchedule(
	crewId: string,
	fetcher: typeof fetch = fetch,
): Promise<ApiResult<{ sessions: CrewPlan[] }>> {
	return loadApi(fetcher, `/api/crews/${crewId}/schedule`);
}

/**
 * Plan a session. A road into a crew listed in the directory is refused on
 * `consent` until its owner says yes for that crew (#4149, ADR-0063): the
 * planner is asked here, and a yes plans it again.
 */
export async function planCrewSession(
	crewId: string,
	plan: {
		workoutName: string;
		workoutJson: string;
		startsAt: string;
		channelId?: string;
	},
): Promise<ApiResult<CrewPlan>> {
	const post = () =>
		api<CrewPlan>(`/api/crews/${crewId}/schedule`, {
			method: 'POST',
			json: plan,
		});
	const res = await post();
	if (res.ok || res.error.field !== 'consent') return res;
	const routeId: string = JSON.parse(plan.workoutJson).road.routeId;
	const shared = await askToShareRoute(routeId, crewId, res.error.message);
	if (!shared)
		return {
			ok: false,
			error: {
				error: 'forbidden',
				message: 'The route stays with you, so nothing was planned.',
			},
		};
	return shared.ok ? post() : shared;
}

export function moveCrewPlan(
	crewId: string,
	planId: string,
	startsAt: string,
): Promise<ApiResult<void>> {
	return api(`/api/crews/${crewId}/schedule/${planId}`, {
		method: 'PATCH',
		json: { startsAt },
	});
}

export function cancelCrewPlan(
	crewId: string,
	planId: string,
): Promise<ApiResult<void>> {
	return api(`/api/crews/${crewId}/schedule/${planId}`, { method: 'DELETE' });
}

/** In, out, or `null` to take your answer back (docs/SPEC.md: no maybe). */
export function answerCrewPlan(
	crewId: string,
	planId: string,
	answer: RsvpAnswer | null,
): Promise<ApiResult<void>> {
	const path = `/api/crews/${crewId}/schedule/${planId}/rsvp`;
	return answer === null
		? api<void>(path, { method: 'DELETE' })
		: api<void>(path, { method: 'PUT', json: { going: answer === 'in' } });
}

/** A tap on "I'm in" or "I'm out": your own answer again takes it back, the
 *  other one changes your mind. Neither asks — a second tap undoes it
 *  (errors.md). */
export const pressAnswer = (
	crewId: string,
	plan: Pick<CrewPlan, 'id' | 'yourAnswer'>,
	pressed: RsvpAnswer,
) =>
	answerCrewPlan(crewId, plan.id, plan.yourAnswer === pressed ? null : pressed);

/** Where a started plan runs: its channel, and the session it opened. */
export interface StartedPlan {
	channelId: string;
	sessionId?: string;
}

/** Where the rider who started a plan goes (#2599): the ride, at the session's
 *  own address — not the channel's lobby with the count-in already running.
 *  The channel when the server named no session. */
export const startedPath = (crewId: string, started: StartedPlan) =>
	started.sessionId
		? joinSessionPath(crewId, started.sessionId)
		: voiceChannelPath(crewId, started.channelId);

/** Opens the plan's session, one of the crew's own (docs/SESSIONS.md), with
 *  you as coach (#2440). */
export function startCrewPlan(
	crewId: string,
	planId: string,
): Promise<ApiResult<StartedPlan>> {
	return api(`/api/crews/${crewId}/schedule/${planId}/started`, {
		method: 'POST',
		json: {},
	});
}

/** The crew's calendar feed (#2441): no sign-in, the token is the key. */
export const crewCalendarLink = (
	origin: string,
	crewId: string,
	token: string,
) => `${origin}/api/crews/${crewId}/calendar/${token}.ics`;

export function rotateCrewCalendar(
	crewId: string,
): Promise<ApiResult<{ icsToken: string }>> {
	return api(`/api/crews/${crewId}/calendar/rotate`, { method: 'POST' });
}

/** The time of day (HH:MM, the rider's own zone) the crew last planned for:
 *  what the next plan starts on. Undefined while nothing is planned. */
export const crewTime = (
	plans: Pick<CrewPlan, 'startsAt'>[],
): string | undefined => {
	const last = plans.at(-1);
	return last && toLocalInput(new Date(last.startsAt)).slice(11);
};

/** Due enough to offer Start now: fifteen minutes out, on the server's clock
 *  (#1909) — the Schedule's row and the voice channel's card ask the same. */
export const planDue = (startsAt: string, now = serverNow()): boolean =>
	Date.parse(startsAt) - now < 15 * 60_000;

/** A plan's own place (#2608): its row on the crew's Schedule, which scrolls
 *  to and marks it. Every surface that shows a plan links here — the crew's
 *  Home showed only the next one, so a plan opened from elsewhere was lost. */
export const planPath = (crewId: string, planId: string) =>
	`/crew/${crewId}/schedule#plan-${planId}`;

/** Where a plan runs, as its row says it. Nothing for most: a session is the
 *  crew's own, in no voice channel (docs/SESSIONS.md). */
export const planPlace = (plan: Pick<CrewPlan, 'channelName'>) =>
	plan.channelName ? `in ${plan.channelName}` : '';

/** The matrix's "move / cancel": the owner and admins any plan, a member
 *  their own. */
export const mayRearrange = (plan: Pick<CrewPlan, 'mine'>, role: CrewRole) =>
	role === 'owner' || role === 'admin' || !!plan.mine;
