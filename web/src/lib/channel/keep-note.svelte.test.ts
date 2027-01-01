// @vitest-environment happy-dom
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { account } from '#lib/account.svelte.ts';
import { channelAddress } from '#lib/channel/address.ts';
import { listening } from '#lib/channel/listening.svelte.ts';
import { keepNote } from './keep-note.svelte';
import { leftBehind, tabId } from './rejoin';

/** localStorage and sessionStorage, which outlive a page. */
const disk = new Map<string, string>();
const lounge = channelAddress('c', 'lounge', 'Lounge');

/** One page of the tab: its call, and the note it keeps. */
async function openPage(address = lounge) {
	const av = $state({
		status: 'off',
		micOn: false,
		micStarting: false,
		micFault: null,
		away: false,
		micBeforeAway: false,
		dropped: 0,
		left: 0,
		joins: [] as { mic?: boolean }[],
		async join(how: { mic?: boolean }) {
			this.joins.push(how);
			this.status = 'live';
			this.micOn = !!how.mic && !this.away;
			if (this.away) this.micBeforeAway = !!how.mic;
		},
	});
	let reason = '';
	const setAway = (next: boolean, why: string) => {
		av.away = next;
		if (next) {
			av.micBeforeAway = av.micOn;
			av.micOn = false;
		}
		reason = why;
	};
	const leave = $effect.root(() =>
		keepNote({
			address,
			av: av as never,
			setAway,
			awayReason: () => reason,
		}),
	);
	await tick();
	return {
		av,
		setAway,
		leave,
		reason: () => reason,
		/** The page dies: nothing of it runs again. */
		async unload() {
			await tick();
			window.dispatchEvent(new Event('pagehide'));
			// Ending its effects here tears its note up, which a dead page cannot.
			const stored = new Map(disk);
			leave();
			for (const [key, value] of stored) disk.set(key, value);
		},
	};
}

describe('a reload keeps you where you were (#480)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		disk.clear();
		for (const name of ['localStorage', 'sessionStorage'])
			vi.stubGlobal(name, {
				getItem: (key: string) => disk.get(key) ?? null,
				setItem: (key: string, value: string) => void disk.set(key, value),
			});
		vi.spyOn(account, 'me', 'get').mockReturnValue({
			id: 'me',
			avEnabled: true,
		} as never);
	});
	afterEach(() => {
		listening.rejoin();
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('comes back into voice with the mic as it was', async () => {
		const before = await openPage();
		await before.av.join({ mic: true });
		await before.unload();
		expect((await openPage()).av.joins).toEqual([{ mic: true }]);
	});

	it('comes back away, for the same reason, with the mic shut until then', async () => {
		const before = await openPage();
		await before.av.join({ mic: true });
		await tick();
		before.setAway(true, 'shower');
		await before.unload();

		const after = await openPage();
		expect(after.av.away).toBe(true);
		expect(after.reason()).toBe('shower');
		expect(after.av.micOn).toBe(false);
		// What I'm back opens.
		expect(after.av.joins).toEqual([{ mic: true }]);

		// And a second reload on top of it loses nothing.
		await after.unload();
		const again = await openPage();
		expect(again.reason()).toBe('shower');
		expect(again.av.joins).toEqual([{ mic: true }]);
	});

	it('keeps away without voice, and joins none', async () => {
		const before = await openPage();
		before.setAway(true, 'food');
		await before.unload();
		const after = await openPage();
		expect(after.av.away).toBe(true);
		expect(after.av.joins).toEqual([]);
	});

	it('keeps sitting the music out', async () => {
		const before = await openPage();
		listening.stepOut('skip', 'song#0#x');
		await before.unload();
		listening.rejoin();
		await openPage();
		expect(listening.mode).toBe('skip');
		// The deck moved on meanwhile: back in, as ever.
		listening.sees('next#0#y');
		expect(listening.out).toBe(false);
	});

	it('a drop is still in voice, a hang-up is not', async () => {
		const dropped = await openPage();
		await dropped.av.join({ mic: true });
		await tick();
		Object.assign(dropped.av, { status: 'off', micOn: false, dropped: 1 });
		await dropped.unload();
		const back = await openPage();
		expect(back.av.joins).toEqual([{ mic: true }]);

		await tick();
		Object.assign(back.av, { status: 'off', micOn: false, left: 1 });
		await back.unload();
		expect((await openPage()).av.joins).toEqual([]);
	});

	it('leaving, another channel, and a duplicated tab bring nothing back', async () => {
		const page = await openPage();
		await page.av.join({ mic: true });
		await tick();
		// The duplicate copies the tab id while this page lives on.
		expect(leftBehind(tabId())).toBe(null);
		page.leave();
		expect((await openPage()).av.joins).toEqual([]);

		const other = await openPage();
		await other.av.join({ mic: true });
		await other.unload();
		expect(
			(await openPage(channelAddress('c', 'other', 'Other'))).av.joins,
		).toEqual([]);
	});
});
