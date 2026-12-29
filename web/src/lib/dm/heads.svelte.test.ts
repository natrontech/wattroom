// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const announced: { tag: string; reading: boolean; title: string }[] = [];
vi.mock('#lib/messages/announce.ts', () => ({
	announce: (a: { tag: string; reading: boolean; title: string }) =>
		announced.push(a),
}));
vi.mock('#lib/notify.svelte.ts', () => ({
	// The real rule (ADR-0042): hidden, or not the front window.
	away: () => document.hidden || !document.hasFocus(),
}));
let open: { id: string; name: string } | null = null;
vi.mock('#lib/dm/dm.svelte.ts', () => ({
	dm: {
		get open() {
			return open;
		},
	},
}));
vi.mock('#lib/people.svelte.ts', () => ({ people: { learn: () => {} } }));
let conversations: unknown[] = [];
const outage = vi.hoisted(() => ({ on: false }));
vi.mock('#lib/api.ts', () => ({
	api: async () =>
		outage.on
			? {
					ok: false,
					error: {
						error: 'internal_error',
						message: 'Messages could not be loaded.',
					},
				}
			: { ok: true, data: { conversations } },
}));

const { dmHeads, headPreview, FALLBACK_MS } = await import('./heads.svelte');

const line = (at: number) => ({
	peerId: 'mara',
	peerName: 'Mara',
	text: 'hi',
	mine: false,
	at,
});

describe('dm heads', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		announced.length = 0;
	});
	afterEach(() => {
		// The poller is module state: one test's interval used to outlive it.
		dmHeads.stop();
		vi.useRealTimers();
		document.hasFocus = () => true;
	});

	// The open thread counts as reading only while the window is in front
	// (ADR-0042, #1440): behind another app a DM must announce like any other.
	it('treats an open thread as read only while the window is in front', async () => {
		conversations = [line(1)];
		dmHeads.start(); // the first answer is the state of the world, not an arrival
		await vi.advanceTimersByTimeAsync(0);
		expect(announced).toEqual([]);

		open = { id: 'mara', name: 'Mara' };
		document.hasFocus = () => false;
		conversations = [line(2)];
		await vi.advanceTimersByTimeAsync(FALLBACK_MS);
		expect(announced.map((a) => a.reading)).toEqual([false]);

		document.hasFocus = () => true;
		conversations = [line(3)];
		await vi.advanceTimersByTimeAsync(FALLBACK_MS);
		expect(announced.map((a) => a.reading)).toEqual([false, true]);
	});

	// A poke line is announced as a poke (#2721), under the key the hub's
	// live tap uses, so the two find each other and it sounds once.
	it('announces a poke line as a poke from its sender', async () => {
		conversations = [line(1)];
		dmHeads.start();
		await vi.advanceTimersByTimeAsync(0);
		conversations = [{ ...line(2), text: '', poke: true }];
		await vi.advanceTimersByTimeAsync(FALLBACK_MS);
		expect(announced).toMatchObject([
			{ kind: 'poke', tag: 'poke-mara', at: 2, title: 'Mara poked you' },
		]);
	});

	it('previews a poke by who poked whom', () => {
		const poke = { ...line(1), text: '', poke: true };
		expect(headPreview(poke)).toBe('poked you');
		expect(headPreview({ ...poke, mine: true })).toBe('poked Mara');
		expect(headPreview({ ...poke, text: 'ride?' })).toBe('poked you — ride?');
	});

	// The notification says who, and wears their status emoji (#2744).
	it("titles a DM's notification with the sender's status emoji", async () => {
		open = null;
		conversations = [line(1)];
		dmHeads.start();
		await vi.advanceTimersByTimeAsync(0);
		conversations = [
			{ ...line(2), peerStatusLine: { emoji: '\u{1F912}', text: 'Out sick' } },
		];
		await vi.advanceTimersByTimeAsync(FALLBACK_MS);
		expect(announced.map((a) => a.title)).toEqual(['Mara \u{1F912}']);
	});

	// A refused poll is a state the list can show (#1816), not a silent
	// "no conversations"; the retry is a poll.
	it('says when the poll was refused, and clears it on the next good answer', async () => {
		outage.on = true;
		conversations = [line(1)];
		dmHeads.start();
		await vi.advanceTimersByTimeAsync(0);
		expect(dmHeads.loaded).toBe(true);
		expect(dmHeads.error).toBe('Messages could not be loaded.');
		expect(dmHeads.heads).toEqual([]);
		outage.on = false;
		dmHeads.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(dmHeads.error).toBeNull();
		expect(dmHeads.heads).toHaveLength(1);
	});

	// The badge is the server's answer (#2711): a read on another device
	// clears it here on the next poll, a read here clears it at once.
	it('shows unread as the server says, and asks again on refresh', async () => {
		conversations = [{ ...line(1), unread: true }];
		dmHeads.start();
		await vi.advanceTimersByTimeAsync(0);
		expect(dmHeads.unread('mara')).toBe(true);

		conversations = [{ ...line(1), unread: false }];
		dmHeads.refresh();
		await vi.advanceTimersByTimeAsync(0);
		expect(dmHeads.unread('mara')).toBe(false);
	});

	// Sign-out stops the poll (#1515): it used to run for the life of the tab
	// with a stale session, and a badge from the last account stayed lit.
	it('stops polling and forgets the heads on stop', async () => {
		conversations = [line(1)];
		dmHeads.start();
		await vi.advanceTimersByTimeAsync(0);
		expect(dmHeads.heads).toHaveLength(1);

		dmHeads.stop();
		expect(dmHeads.heads).toEqual([]);
		conversations = [line(2)];
		await vi.advanceTimersByTimeAsync(30_000);
		expect(dmHeads.heads).toEqual([]);
		expect(announced).toEqual([]);

		// And starts again for the next rider, first answer silent as ever.
		dmHeads.start();
		await vi.advanceTimersByTimeAsync(0);
		expect(dmHeads.heads).toHaveLength(1);
		expect(announced).toEqual([]);
	});

	// The list follows the lobby ping (#2937), not a 10 s poll: a new ping
	// count asks again, the count start() already answered does not, and the
	// fallback stays quiet while pings keep the list fresh.
	it('asks again on each lobby ping, and polls only when the pings go quiet', async () => {
		conversations = [line(1)];
		dmHeads.start();
		dmHeads.follow(4);
		await vi.advanceTimersByTimeAsync(0);
		expect(dmHeads.heads[0].at).toBe(1);

		conversations = [line(2)];
		dmHeads.follow(4); // the same count: nothing new
		await vi.advanceTimersByTimeAsync(0);
		expect(dmHeads.heads[0].at).toBe(1);
		dmHeads.follow(5); // a ping
		await vi.advanceTimersByTimeAsync(0);
		expect(dmHeads.heads[0].at).toBe(2);
		expect(announced.map((a) => a.tag)).toEqual(['dm-mara']);

		// Pinged every 40 s, the fallback never adds a read of its own.
		conversations = [line(3)];
		await vi.advanceTimersByTimeAsync(40_000);
		expect(dmHeads.heads[0].at).toBe(2);
		dmHeads.follow(6);
		await vi.advanceTimersByTimeAsync(40_000);
		expect(dmHeads.heads[0].at).toBe(3);
		// With no ping for a minute, it reads anyway.
		conversations = [line(4)];
		await vi.advanceTimersByTimeAsync(FALLBACK_MS);
		expect(dmHeads.heads[0].at).toBe(4);
	});

	it('lets an answer still out at sign-out land for nobody', async () => {
		// It used to land in the next rider's list, names and badges and all.
		conversations = [line(1)];
		dmHeads.start();
		dmHeads.stop();
		await vi.advanceTimersByTimeAsync(0);
		expect(dmHeads.heads).toEqual([]);
		expect(dmHeads.loaded).toBe(false);
	});
});
