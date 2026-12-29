// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/presence.svelte.ts', () => ({ presence: { reload: () => {} } }));

type Pending = {
	path: string;
	method?: string;
	json?: unknown;
	resolve: (v: unknown) => void;
};
const calls: Pending[] = [];
vi.mock('#lib/api.ts', () => ({
	api: (path: string, init?: { method?: string; json?: unknown }) =>
		new Promise((resolve) =>
			calls.push({ path, method: init?.method, json: init?.json, resolve }),
		),
}));

const { createChatThread, RETRY_MS } = await import('./chat-thread.svelte');

const line = (id: string, text: string) => ({ id, from: 'Ana', text, at: 1 });
const backlog = (messages: unknown[], extra: Record<string, unknown> = {}) => ({
	ok: true,
	data: { messages, readAt: 0, ...extra },
});
const settle = () => new Promise((r) => setTimeout(r, 0));
/** The newest pending GET of the backlog, answered. */
const answer = (at: number, value: unknown) => {
	const reads = calls.filter((c) => c.path.includes('/chat?'));
	reads[at].resolve(value);
};

describe('a chat thread over HTTP (#2448)', () => {
	it('lets only the newest read land — an older answer cannot bring a deleted line back', async () => {
		calls.length = 0;
		const thread = createChatThread('/api/channels/c1');
		thread.start();
		thread.reload();
		// The second read answers first, without the line somebody deleted…
		answer(1, backlog([line('a', 'kept')]));
		await settle();
		// …then the first, older read arrives still holding it.
		answer(0, backlog([line('a', 'kept'), line('b', 'deleted')]));
		await settle();
		expect(thread.messages.map((m) => m.id)).toEqual(['a']);
		thread.close();
	});

	it('marks read up to the newest line it showed, not "now" (#2755)', async () => {
		calls.length = 0;
		const thread = createChatThread('/api/channels/c1');
		thread.start();
		answer(0, backlog([line('a', 'warm-up at 7?'), line('b', 'make it 7:30')]));
		await settle();
		const reads = calls.filter((c) => c.path.endsWith('/read'));
		expect(reads.map((c) => [c.path, c.json])).toEqual([
			['/api/channels/c1/read', { upTo: 'b' }],
		]);
		thread.close();
	});

	it('reads its paths under the base it was given', async () => {
		calls.length = 0;
		const thread = createChatThread('/api/channels/c2');
		thread.start();
		expect(calls[0].path).toBe('/api/channels/c2/chat?limit=100');
		thread.close();
	});

	it('carries the channel’s marked line, and none once it is taken down', async () => {
		calls.length = 0;
		const thread = createChatThread('/api/channels/c1');
		thread.start();
		const put = { messageId: 'a', text: 'kept', from: 'Ana', at: '' };
		answer(0, backlog([line('a', 'kept')], { announcement: put }));
		await settle();
		expect(thread.announcement).toEqual(put);
		thread.reload();
		answer(1, backlog([line('a', 'kept')]));
		await settle();
		expect(thread.announcement).toBeNull();
		thread.close();
	});

	it('opens on the newest page and brings in the rest of the log on request', async () => {
		calls.length = 0;
		const log = (n: number) =>
			Array.from({ length: n }, (_, i) => line(`m${i}`, `line ${i}`));
		const thread = createChatThread('/api/channels/c1');
		thread.start();
		expect(calls[0].path).toBe('/api/channels/c1/chat?limit=100');
		answer(0, backlog(log(100)));
		await settle();
		expect(thread.hasEarlier).toBe(true);
		thread.earlier();
		const [, second] = calls.filter((c) => c.path.includes('/chat?'));
		expect(second.path).toBe('/api/channels/c1/chat?limit=500');
		answer(1, backlog(log(500)));
		await settle();
		expect(thread.messages).toHaveLength(500);
		// The whole log is here: nothing earlier to ask for.
		expect(thread.hasEarlier).toBe(false);
		thread.close();
	});

	it('a read asked before my line was stored does not take it out again', async () => {
		calls.length = 0;
		const thread = createChatThread('/api/channels/c1');
		thread.start();
		answer(0, backlog([line('a', 'warm-up at 7?')]));
		await settle();
		thread.reload();
		const sent = thread.send({ text: 'make it 7:30' });
		calls
			.find((c) => c.method === 'POST' && c.path.endsWith('/chat'))!
			.resolve({ ok: true, data: line('b', 'make it 7:30') });
		expect(await sent).toBeNull();
		answer(1, backlog([line('a', 'warm-up at 7?')]));
		await settle();
		expect(thread.messages.map((m) => m.id)).toEqual(['a', 'b']);
		answer(2, backlog([line('a', 'warm-up at 7?'), line('b', 'make it 7:30')]));
		await settle();
		expect(thread.messages.map((m) => m.id)).toEqual(['a', 'b']);
		thread.close();
	});

	it('keeps its oldest line when new ones come in below', async () => {
		// The window was "the newest hundred", so each new line took one off
		// the top and moved everything under it.
		calls.length = 0;
		const log = (from: number, to: number) =>
			Array.from({ length: to - from + 1 }, (_, i) => ({
				...line(`m${from + i}`, `line ${from + i}`),
				at: from + i,
			}));
		const thread = createChatThread('/api/channels/c1');
		thread.start();
		answer(0, backlog(log(101, 200)));
		await settle();
		thread.reload();
		const [, again] = calls.filter((c) => c.path.includes('/chat?'));
		expect(again.path).toBe('/api/channels/c1/chat?limit=150');
		answer(1, backlog(log(52, 201)));
		await settle();
		expect(thread.messages[0].id).toBe('m101');
		expect(thread.messages.at(-1)?.id).toBe('m201');
		expect(thread.hasEarlier).toBe(true);
		thread.close();
	});

	it('asks again by itself after a read that failed, and not after a no', async () => {
		vi.useFakeTimers();
		calls.length = 0;
		const reads = () => calls.filter((c) => c.path.includes('/chat?'));
		const thread = createChatThread('/api/channels/c1');
		thread.start();
		answer(0, { ok: false, error: { error: 'network', message: 'Away.' } });
		await vi.advanceTimersByTimeAsync(0);
		expect([thread.error, thread.trying]).toEqual(['Away.', true]);
		await vi.advanceTimersByTimeAsync(RETRY_MS);
		answer(1, backlog([line('a', 'kept')]));
		await vi.advanceTimersByTimeAsync(0);
		expect([thread.error, thread.trying]).toEqual([null, false]);
		thread.reload();
		answer(2, { ok: false, error: { error: 'forbidden', message: 'No.' } });
		await vi.advanceTimersByTimeAsync(RETRY_MS * 3);
		expect(reads()).toHaveLength(3);
		expect(thread.trying).toBe(false);
		thread.close();
		vi.useRealTimers();
	});
});
