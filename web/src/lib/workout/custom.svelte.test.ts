// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createCustomStore } from './custom.svelte';

/**
 * The shelf is paged (#1414). What matters here is that the client walks
 * every page: the server answers 100 at a time, and a client that reads one
 * page and stops has reinvented the silent `limit 1000` the paging replaced.
 */
const workout = (n: number) => ({
	id: `w${n}`,
	savedAt: 1_000_000 + n,
	workout: {
		name: `Workout ${n}`,
		steps: [{ type: 'steady', seconds: 600, target: 0.7 }],
	},
});

/** Serves `total` workouts, 100 to a page, and records what was asked for. */
function shelfOf(total: number, max = 200) {
	const asked: string[] = [];
	const fetcher = vi.fn(async (input: RequestInfo | URL) => {
		const url = new URL(String(input), 'https://wattroom.test');
		asked.push(url.search);
		const from = Number(url.searchParams.get('beforeId')?.slice(1) ?? -1) + 1;
		const page = [];
		for (let n = from; n < Math.min(from + 100, total); n++)
			page.push(workout(n));
		const more = from + 100 < total;
		return new Response(
			JSON.stringify({
				workouts: page,
				more,
				max,
				...(more && {
					nextBefore: '2026-09-10T10:00:00Z',
					nextBeforeId: page[page.length - 1]?.id,
				}),
			}),
			{ status: 200, headers: { 'content-type': 'application/json' } },
		);
	});
	return { asked, fetcher };
}

beforeEach(() => {
	localStorage.clear();
});
afterEach(() => {
	vi.unstubAllGlobals();
});

/** The store loads itself on construction; this waits for it to settle. */
async function settled(store: ReturnType<typeof createCustomStore>) {
	for (let i = 0; i < 50 && !store.loaded; i++) await Promise.resolve();
	await store.retry();
	return store;
}

describe('the saved-workout shelf', () => {
	it('reads every page, not just the first', async () => {
		const { asked, fetcher } = shelfOf(215);
		vi.stubGlobal('fetch', fetcher);
		const store = await settled(createCustomStore());

		expect(store.all).toHaveLength(215);
		expect(new Set(store.all.map((e) => e.id)).size).toBe(215);
		// Three pages: 100, 100, 15 — and the last two carried a cursor.
		expect(asked.filter((q) => q.includes('beforeId')).length).toBeGreaterThan(
			0,
		);
	});

	it('stops at one page when the server says there is no more', async () => {
		const { asked, fetcher } = shelfOf(40);
		vi.stubGlobal('fetch', fetcher);
		const store = await settled(createCustomStore());

		expect(store.all).toHaveLength(40);
		expect(asked.filter((q) => q.includes('beforeId'))).toHaveLength(0);
	});

	it('knows the shelf is full so a create surface can say so before the 429', async () => {
		const { fetcher } = shelfOf(200);
		vi.stubGlobal('fetch', fetcher);
		expect((await settled(createCustomStore())).full).toBe(true);
	});

	it('is not full below the ceiling, and not full before the ceiling is known', async () => {
		const { fetcher } = shelfOf(199);
		vi.stubGlobal('fetch', fetcher);
		expect((await settled(createCustomStore())).full).toBe(false);

		// A read that failed reports no ceiling: an unknown shelf must not
		// disable the button (errors.md — that is an error state, not a full
		// shelf, and it says so with its own retry).
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response('nope', { status: 500 })),
		);
		const broken = createCustomStore();
		await settled(broken);
		expect(broken.full).toBe(false);
		expect(broken.error).not.toBeNull();
	});

	it('shows a workout written elsewhere once the rider comes back to the window (#4614)', async () => {
		let total = 1;
		const fetcher = vi.fn(async (input: RequestInfo | URL) =>
			shelfOf(total).fetcher(input),
		);
		vi.stubGlobal('fetch', fetcher);
		const store = await settled(createCustomStore());
		expect(store.all).toHaveLength(1);

		total = 2; // an agent saved one over the API
		vi.useFakeTimers({ now: Date.now() + 11_000, toFake: ['Date'] });
		window.dispatchEvent(new Event('focus'));
		await store.fresh();
		vi.useRealTimers();
		expect(store.all).toHaveLength(2);
	});

	it('asks nothing again while the last read is still current', async () => {
		const { fetcher } = shelfOf(1);
		vi.stubGlobal('fetch', fetcher);
		const store = await settled(createCustomStore());
		const before = fetcher.mock.calls.length;
		await store.fresh();
		window.dispatchEvent(new Event('focus'));
		await store.fresh();
		expect(fetcher.mock.calls.length).toBe(before);
	});
});

describe('saving a workout on a road', () => {
	const steady = { type: 'steady' as const, seconds: 100, target: 0.7 };
	const road = {
		routeId: '00000000-0000-0000-0000-000000000001',
		fromM: 0,
		toM: 2000,
		stepEndM: [800, 2000],
		// Attached by the server on read, and refused if it comes back.
		profile: 'AAAA',
		originM: 0,
		loop: true,
	};
	const { routeId, fromM, toM, stepEndM } = road;
	const long = { ...steady, seconds: 600 };
	/** The road a save sends, with `steady, long` on the shelf on that road. */
	const sentRoad = async (steps: (typeof steady)[], id?: string) => {
		const saved = { name: 'Hills', steps: [steady, long], road };
		const fetcher = vi.fn(
			async (_: string, _init?: RequestInit) =>
				new Response(
					JSON.stringify({ workouts: [{ id: 'w1', workout: saved }] }),
					{ headers: { 'content-type': 'application/json' } },
				),
		);
		vi.stubGlobal('fetch', fetcher);
		const store = await settled(createCustomStore());
		fetcher.mockClear();
		await store.save({ ...saved, steps }, id);
		const body = String(fetcher.mock.calls[0][1]?.body);
		return JSON.parse(body).workout.road;
	};

	it('sends the reference alone, block ends included', async () => {
		const harder = [{ ...steady, target: 0.9 }, long];
		expect(await sentRoad(harder, 'w1')).toEqual({
			routeId,
			fromM,
			toM,
			stepEndM,
		});
	});

	it.each([
		['a step added', [steady, long, steady]],
		['two steps swapped', [long, steady]],
		['a step made longer', [long, long]],
	])('leaves the block ends behind after %s', async (_, steps) => {
		const clock = { routeId, fromM, toM };
		expect(await sentRoad(steps, 'w1')).toEqual(clock);
		expect(await sentRoad(steps)).toEqual(clock); // a copy of it
	});
});
