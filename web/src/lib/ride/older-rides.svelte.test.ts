import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiResult } from '#lib/api.ts';
import type { RidesPage, ServerRide } from './list';

const asked = vi.hoisted(
	() => [] as { path: string; answer: (res: unknown) => void }[],
);
vi.mock('#lib/api.ts', () => ({
	api: (path: string) =>
		new Promise((answer) => void asked.push({ path, answer })),
}));

const { createRideList } = await import('./older-rides.svelte');

const rows = (...ids: string[]) => ids.map((id) => ({ id }) as ServerRide);
/** A page, and the row older ones start after; none for the last. */
const page = (ids: string[], nextBeforeId?: string): RidesPage => ({
	rides: rows(...ids),
	more: !!nextBeforeId,
	nextBefore: nextBeforeId && '2026-09-01T18:30:00.123456Z',
	nextBeforeId,
});
const ok = (data: RidesPage): ApiResult<RidesPage> => ({ ok: true, data });
/** Answers the nth page asked for, and lets whoever waits on it run on. */
async function answer(n: number, res: ApiResult<RidesPage>) {
	asked[n].answer(res);
	await new Promise((done) => setTimeout(done));
}
const listOf = () =>
	createRideList({
		rides: rows('a'),
		more: true,
		cursor: { before: '2026-09-02T18:30:00Z', beforeId: 'a' },
	});
const ids = (list: ReturnType<typeof listOf>) => list.rides?.map((r) => r.id);

beforeEach(() => void (asked.length = 0));

describe('the rides list, a page at a time', () => {
	// The freeze: a second caller answered at once looped on microtasks, and
	// the page it waited for could never arrive. This test hangs on it.
	it('finds an older ride while a page is already on its way', async () => {
		const list = listOf();
		void list.loadMore();
		const first = list.find('c');
		const second = list.find('nowhere');
		expect(list.loading).toBe(true);

		await answer(0, ok(page(['b'], 'b')));
		await answer(1, ok(page(['c'])));

		expect(await first).toBe(true);
		expect(await second).toBe(false);
		// One read a page, whoever asked, and no row twice.
		expect(asked.map((a) => a.path.split('beforeId=')[1])).toEqual(['a', 'b']);
		expect(ids(list)).toEqual(['a', 'b', 'c']);
		expect(list.loading).toBe(false);
		expect(list.more).toBe(false);
		expect(list.error).toBeNull();
	});

	it('stops at a page that failed, says why, and goes on from it on Retry', async () => {
		const list = listOf();
		const hunt = list.find('nowhere');
		const other = list.find('b');
		await answer(0, {
			ok: false,
			error: { error: 'network', message: 'The server is not reachable.' },
		});

		expect(await hunt).toBe(false);
		expect(await other).toBe(false);
		expect(asked).toHaveLength(1);
		expect(list.error).toBe('The server is not reachable.');
		expect(list.more).toBe(true);

		void list.loadMore();
		expect(list.error).toBeNull();
		await answer(1, ok(page(['b'])));
		expect(ids(list)).toEqual(['a', 'b']);
	});

	it('ends on a page that says older rides exist but not where they start', async () => {
		const list = listOf();
		const hunt = list.find('nowhere');
		await answer(0, ok({ rides: rows('b'), more: true }));
		expect(await hunt).toBe(false);
		expect(list.more).toBe(false);
		expect(asked).toHaveLength(1);
	});

	// A ride just saved reads the list again; the old list's next page would
	// leave a gap in the new one.
	it('drops a page asked for before the list was read afresh', async () => {
		const list = listOf();
		const hunt = list.find('b');
		list.restart(page(['new'], 'new'));
		await answer(0, ok(page(['b'])));
		expect(ids(list)).toEqual(['new']);

		await answer(1, ok(page(['a', 'b'])));
		expect(await hunt).toBe(true);
		expect(ids(list)).toEqual(['new', 'a', 'b']);
	});

	// The outbox sends its ride once the server is back, which is when an older
	// page is most likely to have failed: that line is about the old list.
	it('pages on after a failed page once the list was read afresh', async () => {
		const list = listOf();
		void list.loadMore();
		await answer(0, {
			ok: false,
			error: { error: 'network', message: 'The server is not reachable.' },
		});
		list.restart(page(['new'], 'new'));
		expect(list.error).toBeNull();

		const hunt = list.find('a');
		await answer(1, ok(page(['a'])));
		expect(await hunt).toBe(true);
	});
});
