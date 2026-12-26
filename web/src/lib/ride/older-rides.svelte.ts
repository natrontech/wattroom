import { api } from '#lib/api.ts';
import {
	rideCursorOf,
	rideCursorQuery,
	type RideCursor,
	type RidesPage,
	type ServerRide,
} from '#lib/ride/list.ts';

/**
 * The account's rides, a page at a time (#1549): the server says whether
 * older rides exist, and the next page begins where it says this one ends.
 */
export function createRideList(seed: {
	rides: ServerRide[] | null;
	more: boolean;
	cursor: RideCursor | null;
}) {
	let rides = $state(seed.rides);
	// Null once there is nothing older. The cursor alone says so: a list that
	// claimed older rides without one would ask for the same rows for ever.
	let cursor = $state.raw(seed.more ? seed.cursor : null);
	let error = $state<string | null>(null);
	let running = $state<Promise<void> | null>(null);

	function follow(page: RidesPage) {
		cursor = page.more ? rideCursorOf(page) : null;
	}

	async function next(from: RideCursor) {
		error = null;
		const res = await api<RidesPage>(`/api/rides?${rideCursorQuery(from)}`);
		// The list was read afresh meanwhile: this page follows the old one.
		if (cursor !== from) return;
		if (!res.ok) {
			error = res.error.message;
			return;
		}
		rides = [...(rides ?? []), ...res.data.rides];
		follow(res.data);
	}

	/**
	 * Adds the next page. Whoever asks while one is on its way waits for that
	 * same page: answered at once, `find` asked again without ever letting the
	 * page arrive, and the tab froze.
	 */
	function loadMore(): Promise<void> {
		if (!cursor) return Promise.resolve();
		return (running ??= next(cursor).finally(() => (running = null)));
	}

	return {
		get rides() {
			return rides;
		},
		get more() {
			return cursor !== null;
		},
		get loading() {
			return running !== null;
		},
		/** Why the last older page did not come; its own line beside the button. */
		get error() {
			return error;
		},
		/** Starts over from a first page just read, its cursor with it. */
		restart(page: RidesPage) {
			rides = page.rides;
			// The old list's failure: kept, it would stop `find` in the new one.
			error = null;
			follow(page);
		},
		remove(id: string) {
			rides = rides?.filter((ride) => ride.id !== id) ?? null;
		},
		loadMore,
		/**
		 * Pages forward until the ride is in the list, or the history runs out
		 * (#1687): a chart plots a year, the list holds one page, and a click
		 * on an older dot used to do nothing at all.
		 */
		async find(id: string): Promise<boolean> {
			while (!rides?.some((ride) => ride.id === id)) {
				if (!cursor || error) return false;
				await loadMore();
			}
			return true;
		},
	};
}
