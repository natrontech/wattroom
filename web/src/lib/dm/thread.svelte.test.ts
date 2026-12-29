// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

const reads: { path: string; json: unknown }[] = [];
let refreshed = 0;

vi.mock('#lib/dm/heads.svelte.ts', () => ({
	dmHeads: { refresh: () => refreshed++ },
}));
vi.mock('#lib/account.svelte', () => ({ account: { me: { id: 'me-1' } } }));

let responses: unknown[] = [];
let postResponses: unknown[] = [];
const posted: unknown[] = [];
const asked: string[] = [];
vi.mock('#lib/api.ts', () => ({
	api: async (path: string, init?: { method?: string; json?: unknown }) => {
		if (init?.method === 'POST' && path.endsWith('/read')) {
			reads.push({ path, json: init.json });
			return { ok: true, data: null };
		}
		if (init?.method === 'POST') {
			posted.push({ path, json: init.json });
			return postResponses.shift() ?? { ok: true, data: { id: 'sent-1' } };
		}
		if (!init?.method) asked.push(path);
		const next = responses.shift();
		return next ?? { ok: false, error: { error: 'network', message: 'down' } };
	},
}));

const { createDmThread, POLL_MS } = await import('./thread.svelte');

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
	responses = [];
	postResponses = [];
	posted.length = 0;
	asked.length = 0;
	reads.length = 0;
	refreshed = 0;
});

describe('createDmThread (#672)', () => {
	// The cursor is the server's (#2711), so a read on another device moves
	// it — but only the first page places the "N new" line, which must not
	// creep down while you read.
	it('takes readAt from the first page and keeps it there', async () => {
		responses.push(
			{ ok: true, data: { messages: [], readAt: 111 } },
			{ ok: true, data: { messages: [], readAt: 999 } },
		);
		const thread = createDmThread('sven', () => 'Sven');
		expect(thread.readAt).toBeNull();
		thread.start();
		await flush();
		expect(thread.readAt).toBe(111);
		thread.retry();
		await flush();
		expect(thread.readAt).toBe(111);
		thread.close();
	});

	it('loads the backlog into the shared timeline shape', async () => {
		responses.push({
			ok: true,
			data: {
				messages: [
					{ id: 'a', mine: false, text: 'hey', at: 1 },
					{ id: 'b', mine: true, text: 'hi back', at: 2 },
				],
			},
		});
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await Promise.resolve();
		await Promise.resolve();
		expect(thread.loading).toBe(false);
		const messages = thread.timeline.map((e) => e.message);
		expect(messages).toEqual([
			{
				id: 'a',
				from: 'Sven',
				fromId: 'sven',
				text: 'hey',
				imageId: undefined,
				at: 1,
			},
			{
				id: 'b',
				from: 'You',
				fromId: 'me-1',
				text: 'hi back',
				imageId: undefined,
				at: 2,
			},
		]);
		await flush();
		// Up to the newest line it showed, not "now" (#2750).
		expect(reads).toEqual([
			{ path: '/api/dms/sven/read', json: { upTo: 'b' } },
		]);
		expect(refreshed).toBe(1);
		thread.close();
	});

	it('merges a later poll by id instead of duplicating the boundary line', async () => {
		responses.push({
			ok: true,
			data: { messages: [{ id: 'a', mine: false, text: 'hey', at: 1 }] },
		});
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await Promise.resolve();
		await Promise.resolve();

		responses.push({
			ok: true,
			data: {
				messages: [
					{ id: 'a', mine: false, text: 'hey', at: 1 }, // boundary re-sent
					{ id: 'c', mine: false, text: 'you there?', at: 5 },
				],
			},
		});
		await thread.retry();
		await Promise.resolve();
		await Promise.resolve();
		const ids = thread.timeline.map((e) => e.message.id);
		// retry() reloads from 0, so this proves the merge-by-id path used in
		// the poll timer (same `load` function) doesn't duplicate the boundary.
		expect(new Set(ids).size).toBe(ids.length);
		thread.close();
	});

	it('does not mark it read while the tab is hidden (audit #219)', async () => {
		Object.defineProperty(document, 'hidden', {
			value: true,
			configurable: true,
		});
		responses.push({
			ok: true,
			data: { messages: [{ id: 'a', mine: false, text: 'hey', at: 1 }] },
		});
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await Promise.resolve();
		await Promise.resolve();
		await flush();
		expect(reads).toEqual([]);
		expect(refreshed).toBe(0);
		thread.close();
		Object.defineProperty(document, 'hidden', {
			value: false,
			configurable: true,
		});
	});

	it('send() posts the draft, uploading an image first when there is one', async () => {
		responses.push({ ok: true, data: { messages: [] } });
		const thread = createDmThread('sven', () => 'Sven');
		const refusal = await thread.send({ text: 'yo' });
		expect(refusal).toBeNull();
		expect(posted).toEqual([
			{ path: '/api/dms/sven', json: { text: 'yo', imageId: undefined } },
		]);
		thread.close();
	});
});

describe('createDmThread reactions (#777)', () => {
	it('loads the pair-wide reaction map alongside the backlog', async () => {
		responses.push({
			ok: true,
			data: {
				messages: [{ id: 'a', mine: false, text: 'hey', at: 1 }],
				reactions: { a: { '🔥': 2 } },
				myReacts: { a: ['🔥'] },
			},
		});
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await Promise.resolve();
		await Promise.resolve();
		expect(thread.reactions).toEqual({ a: { '🔥': 2 } });
		expect(thread.myReacts).toEqual({ 'a:🔥': true });
		thread.close();
	});

	it('react() is optimistic and corrects from the server answer', async () => {
		responses.push({ ok: true, data: { messages: [] } });
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await Promise.resolve();
		await Promise.resolve();

		postResponses.push({
			ok: true,
			data: { messageId: 'a', emoji: '🔥', count: 1, added: true },
		});
		const reactPromise = thread.react('a', '🔥');
		// Optimistic flip lands before the response resolves.
		expect(thread.myReacts['a:🔥']).toBe(true);
		const refusal = await reactPromise;
		expect(refusal).toBeNull();
		expect(thread.reactions).toEqual({ a: { '🔥': 1 } });
		expect(posted).toContainEqual({
			path: '/api/dms/sven/reactions',
			json: { messageId: 'a', emoji: '🔥' },
		});
		thread.close();
	});

	it('react() rolls back the optimistic flip on failure', async () => {
		responses.push({ ok: true, data: { messages: [] } });
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await Promise.resolve();
		await Promise.resolve();

		postResponses.push({
			ok: false,
			error: { error: 'not_found', message: 'No such message.' },
		});
		const refusal = await thread.react('a', '🔥');
		expect(refusal).toBe('No such message.');
		expect(thread.myReacts['a:🔥']).toBeFalsy();
		thread.close();
	});
	it('applies an edit to a line the incremental poll can never bring back (#865)', async () => {
		// `after` filters on created_at, which an edit leaves alone: the second
		// poll returns no messages at all, and the new text has to arrive in
		// the edits map or the reader keeps staring at the old words.
		vi.useFakeTimers();
		responses.push({
			ok: true,
			data: { messages: [{ id: 'a', mine: true, text: 'ride at 6?', at: 5 }] },
		});
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await Promise.resolve();
		await Promise.resolve();
		expect(thread.timeline[0]).toMatchObject({
			message: { text: 'ride at 6?', editedAt: undefined },
		});

		responses.push({
			ok: true,
			data: {
				messages: [],
				edits: { a: { messageId: 'a', text: 'ride at 7?', editedAt: 9 } },
			},
		});
		await vi.advanceTimersByTimeAsync(POLL_MS);
		expect(thread.timeline[0]).toMatchObject({
			message: { text: 'ride at 7?', editedAt: 9 },
		});
		thread.close();
		vi.useRealTimers();
	});

	it('marks what arrived behind a hidden tab as read once you are back', async () => {
		vi.useFakeTimers();
		const page = (...ids: string[]) => ({
			ok: true,
			data: {
				messages: ids.map((id, at) => ({
					id,
					mine: false,
					text: id,
					at: at + 1,
				})),
			},
		});
		const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
		responses.push(page('a'), page(), page(), page());
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await vi.advanceTimersByTimeAsync(POLL_MS);
		expect(reads).toEqual([]);

		// Back, with nothing new since: the badge has to go all the same.
		hidden.mockReturnValue(false);
		await vi.advanceTimersByTimeAsync(POLL_MS);
		expect(reads.map((r) => r.json)).toEqual([{ upTo: 'a' }]);
		// Once: the next quiet poll has nothing to say.
		await vi.advanceTimersByTimeAsync(POLL_MS);
		expect(reads).toHaveLength(1);
		thread.close();
		hidden.mockRestore();
		vi.useRealTimers();
	});

	it('edit() PATCHes the message and shows the new words at once', async () => {
		responses.push({
			ok: true,
			data: { messages: [{ id: 'a', mine: true, text: 'ride at 6?', at: 5 }] },
		});
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await Promise.resolve();
		await Promise.resolve();

		responses.push({
			ok: true,
			data: { messageId: 'a', text: 'ride at 7?', editedAt: 9 },
		});
		expect(await thread.edit('a', 'ride at 7?')).toBeNull();
		expect(thread.timeline[0]).toMatchObject({
			message: { text: 'ride at 7?', editedAt: 9 },
		});
		thread.close();
	});

	it('edit() hands the refusal back and leaves the line alone', async () => {
		responses.push({
			ok: true,
			data: { messages: [{ id: 'a', mine: true, text: 'ride at 6?', at: 5 }] },
		});
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await Promise.resolve();
		await Promise.resolve();

		responses.push({
			ok: false,
			error: {
				error: 'forbidden',
				message: 'You can only edit your own messages.',
			},
		});
		expect(await thread.edit('a', 'mine now')).toBe(
			'You can only edit your own messages.',
		);
		expect(thread.timeline[0]).toMatchObject({
			message: { text: 'ride at 6?' },
		});
		thread.close();
	});
});

describe('createDmThread earlier lines (#4767)', () => {
	const page = (first: number, last: number) => ({
		ok: true,
		data: {
			messages: Array.from({ length: last - first + 1 }, (_, i) => ({
				id: `l${first + i}`,
				mine: false,
				text: `line ${first + i}`,
				at: first + i,
			})),
		},
	});
	const ids = (thread: { timeline: { message: { id?: string } }[] }) =>
		thread.timeline.map((e) => e.message.id);

	it('offers them on a full first page, and brings in the whole log', async () => {
		responses.push(page(61, 260), page(1, 260));
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await flush();
		expect(asked).toEqual(['/api/dms/sven?limit=200']);
		expect(thread.hasEarlier).toBe(true);

		thread.earlier();
		await flush();
		expect(asked.at(-1)).toBe('/api/dms/sven?limit=500');
		expect(ids(thread)).toEqual(
			Array.from({ length: 260 }, (_, i) => `l${i + 1}`),
		);
		expect(thread.hasEarlier).toBe(false);
		// The newest line was read already; older ones are no news.
		expect(reads).toHaveLength(1);
		thread.close();
	});

	it('a short thread has nothing earlier to offer', async () => {
		responses.push(page(1, 199));
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await flush();
		expect(thread.hasEarlier).toBe(false);
		thread.close();
	});

	it('a read of them that failed is made good by the next poll', async () => {
		vi.useFakeTimers();
		const down = {
			ok: false,
			error: { error: 'internal_error', message: 'down' },
		};
		responses.push(page(61, 260), down, page(1, 260), page(260, 261));
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await vi.advanceTimersByTimeAsync(0);
		thread.earlier();
		await vi.advanceTimersByTimeAsync(0);
		expect(thread.error).toBe('down');
		expect(thread.timeline).toHaveLength(200);

		await vi.advanceTimersByTimeAsync(POLL_MS);
		expect(thread.error).toBeNull();
		expect(thread.timeline).toHaveLength(260);
		// And polling goes back to what is new.
		await vi.advanceTimersByTimeAsync(POLL_MS);
		expect(asked.at(-1)).toBe('/api/dms/sven?limit=500&after=260');
		expect(ids(thread).slice(-2)).toEqual(['l260', 'l261']);
		thread.close();
		vi.useRealTimers();
	});

	it('keeps a line I sent while they were loading', async () => {
		responses.push(page(61, 260));
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await flush();
		// The whole log was read before my line was stored, and lands after it.
		let land = (_: unknown) => {};
		responses.push(new Promise((resolve) => (land = resolve)), page(260, 261));
		thread.earlier();
		await thread.send({ text: 'yo' });
		land(page(1, 260));
		await flush();
		expect(ids(thread)).toHaveLength(261);
		expect(ids(thread).at(-1)).toBe('l261');
		thread.close();
	});

	it('a line I send does not carry the next read past one of theirs', async () => {
		responses.push(page(1, 2));
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await flush();
		// Sven wrote l3 a moment before mine, l4, was stored: nobody has read
		// it in yet, and a read "after l4" would never bring it.
		postResponses.push({ ok: true, data: { id: 'l4', at: 4 } });
		responses.push(page(2, 4));
		await thread.send({ text: 'line 4' });
		await flush();
		expect(asked.at(-1)).toBe('/api/dms/sven?limit=200&after=2');
		expect(ids(thread)).toEqual(['l1', 'l2', 'l3', 'l4']);
		thread.close();
	});

	it('an overtaken poll brings its lines, and not its old reactions', async () => {
		responses.push(page(1, 1));
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await flush();
		const land: ((v: unknown) => void)[] = [];
		for (let i = 0; i < 2; i++)
			responses.push(new Promise((resolve) => land.push(resolve)));
		thread.reload();
		thread.reload();
		const said = (reactions: unknown) => ({
			ok: true,
			data: { ...page(1, 2).data, reactions },
		});
		land[1](said({ l1: { '🔥': 1 } }));
		await flush();
		land[0](said({}));
		await flush();
		expect(thread.reactions).toEqual({ l1: { '🔥': 1 } });
		expect(ids(thread)).toEqual(['l1', 'l2']);
		thread.close();
	});

	it('asks for nothing while nobody can see it, and at once when they can', async () => {
		vi.useFakeTimers();
		responses.push(page(1, 1));
		const thread = createDmThread('sven', () => 'Sven');
		thread.start();
		await vi.advanceTimersByTimeAsync(0);
		const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
		await vi.advanceTimersByTimeAsync(POLL_MS * 5);
		expect(asked).toHaveLength(1);
		hidden.mockRestore();
		responses.push(page(1, 2));
		document.dispatchEvent(new Event('visibilitychange'));
		await vi.advanceTimersByTimeAsync(0);
		expect(ids(thread)).toEqual(['l1', 'l2']);
		thread.close();
		vi.useRealTimers();
	});
});
