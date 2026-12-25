import { api, type ApiResult } from '#lib/api.ts';
import type { ControlRoute } from '#lib/protocol.ts';
import { askToShareRoute } from '#lib/road/share.ts';
import type { GameStart } from '#lib/session/modes.ts';
import { flatten } from '#lib/workout/engine.ts';
import type { Workout } from '#lib/workout/types.ts';

/**
 * Opens a session of the crew's own. Its coach's route into a crew listed in
 * the directory is held back until they say yes for that crew (#4149,
 * ADR-0063): they are asked here, and a yes opens it again.
 */
async function open(
	crew: string,
	json: { route?: ControlRoute; [field: string]: unknown },
): Promise<ApiResult<{ id: string }>> {
	const post = () =>
		api<{ id: string }>(`/api/crews/${crew}/sessions`, {
			method: 'POST',
			json,
		});
	const res = await post();
	if (res.ok || res.error.error !== 'consent_forbidden' || !json.route)
		return res;
	const shared = await askToShareRoute(json.route.id, crew, res.error.message);
	if (!shared)
		return {
			ok: false,
			error: {
				error: 'forbidden',
				message: 'The route stays with you, so no session was started.',
			},
		};
	return shared.ok ? post() : shared;
}

/**
 * Starts a session of the crew's own (docs/SESSIONS.md): the picked workout,
 * on a road if one came with it, opened on the server with the caller
 * coaching. The answer is its id, which is its address.
 */
export function startCrewSession(
	crew: string,
	picked: Workout,
	route?: ControlRoute,
): Promise<ApiResult<{ id: string }>> {
	const total = flatten(picked).reduce(
		(t, s) => Math.max(t, s.startSeconds + s.seconds),
		0,
	);
	return open(crew, {
		workoutName: picked.name,
		workoutJson: JSON.stringify(picked),
		totalSeconds: total,
		route,
	});
}

/** Starts a session with no workout (docs/SESSIONS.md): everyone rides their own free ride. */
export function startRideTogether(
	crew: string,
): Promise<ApiResult<{ id: string }>> {
	return open(crew, { together: true });
}

/** Starts a game as a session of the crew's own (docs/SESSIONS.md). */
export function startCrewGame(
	crew: string,
	game: GameStart,
): Promise<ApiResult<{ id: string }>> {
	return open(crew, { action: 'game', ...game });
}
