import { account } from '#lib/account.svelte.ts';
import { apiBlob } from '#lib/api.ts';
import { homeRoad } from '#lib/ride/home-roads.ts';
import type { RidePlace } from '../road-route';
import { readPlace, type RealPlace } from './data';

/** The route a ride's road comes from, which is what the server knows a place by. */
export type RouteRef = {
	id: string;
	/** The road is the crew's cut of it (Workout road `originM`), which its owner rides with the crew. */
	cut?: boolean;
	/** And is ridden from its end to its start. */
	turned?: boolean;
};

/** A ride waits this long for its place, then sets off through an invented country: a server builds one in under two seconds. */
const WAIT_MS = 8000;

/**
 * The last place read, for the world and the map beside it to share. In this
 * page's memory and for this rider only: the answer is `no-store`, as it says
 * where a route runs, and a sign-out reloads nothing.
 */
let last: { key: string; place: Promise<RealPlace | undefined> } | null = null;

async function read(path: string): Promise<RealPlace | undefined> {
	const res = await apiBlob(path, { signal: AbortSignal.timeout(WAIT_MS) });
	if (!res.ok) return undefined;
	try {
		return readPlace(await res.data.blob.arrayBuffer());
	} catch (err) {
		console.warn('world: this place did not read', err);
		return undefined;
	}
}

/**
 * What stands along a route, for the world to be built from and the map to be
 * drawn from; undefined where there is none to have: WattRoom's own roads,
 * another rider's route, one outside the server's map, a server with no map,
 * or one that did not answer in time. The ride goes on all the same.
 */
export async function loadPlace(
	route: RouteRef | undefined,
): Promise<RidePlace | undefined> {
	if (!route || homeRoad(route.id)) return undefined;
	const path = `/api/routes/${encodeURIComponent(route.id)}/place${route.cut ? '?cut=1' : ''}`;
	const key = `${account.me?.id} ${path}`;
	if (last?.key !== key) {
		const asked = { key, place: read(path) };
		last = asked;
		// One that did not come is asked for again next time.
		void asked.place.then((place) => {
			if (!place && last === asked) last = null;
		});
	}
	const place = await last.place;
	return place && { place, turned: route.turned };
}
