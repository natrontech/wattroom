import { api } from '#lib/api.ts';
import { base64Of } from '#lib/workout/import/index.ts';
import { packRoad } from './road';
import type { Route } from './route';

/**
 * Keeps a route on the rider's account, under their own name for it where
 * they gave one. A rename refused after the route was stored is said beside
 * it: saving again would store a second copy.
 */
export async function keepRoute(
	route: Route,
	from: { src: string; eleSource: string },
	name: string,
): Promise<
	| { ok: true; id: string; name: string; renameError: string | null }
	| { ok: false; error: string }
> {
	const created = await api<{ id: string }>('/api/routes', {
		method: 'POST',
		json: {
			...from,
			road: base64Of(packRoad(route.road)),
			shape: route.shape,
			climbs: route.climbs,
			loop: route.loop,
		},
	});
	if (!created.ok) return { ok: false, error: created.error.message };
	const { id } = created.data;
	const own = name.trim();
	if (!own || own === route.name)
		return { ok: true, id, name: route.name, renameError: null };
	const renamed = await api(`/api/routes/${id}`, {
		method: 'PATCH',
		json: { name: own },
	});
	return renamed.ok
		? { ok: true, id, name: own, renameError: null }
		: { ok: true, id, name: route.name, renameError: renamed.error.message };
}
