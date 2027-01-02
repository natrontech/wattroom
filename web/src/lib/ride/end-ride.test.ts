import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const heard = vi.hoisted(() => [] as string[]);
vi.mock('#lib/sound/cues.ts', () => ({
	play: (id: string) => void heard.push(id),
}));

import { toasts } from '#lib/toast.svelte.ts';
import { createEndWindow, END_UNDO_SECONDS } from './end-ride';

function ride() {
	const calls: string[] = [];
	const ending = createEndWindow({
		stop: () => void calls.push('stop'),
		resume: () => void calls.push('resume'),
		settle: () => void calls.push('settle'),
	});
	return { calls, ending };
}

// UX-07: End on a free ride alone ended at once, with nothing to take back.
// It still ends at once; the save, which cannot be taken back, waits.
describe("a free ride's End and its undo (UX-07)", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		heard.length = 0;
		for (const toast of toasts.items) toasts.dismiss(toast.id);
	});
	afterEach(() => vi.useRealTimers());

	it('stops at once, with an Undo toast, and saves once the window closes', () => {
		const { calls, ending } = ride();
		ending.end();
		expect(calls).toEqual(['stop']);
		expect(ending.open).toBe(true);
		expect(heard).toEqual(['pause']);
		expect(toasts.items.map((t) => [t.text, !!t.undo])).toEqual([
			['Ride ended', true],
		]);

		vi.advanceTimersByTime(END_UNDO_SECONDS * 1000 - 1);
		expect(calls, 'saved before Undo had its time').toEqual(['stop']);
		vi.advanceTimersByTime(1);
		expect(calls).toEqual(['stop', 'settle']);
		expect(ending.open).toBe(false);
		expect(toasts.items, 'an Undo that can no longer undo').toEqual([]);

		vi.advanceTimersByTime(60_000);
		ending.undo();
		expect(calls, 'saved twice, or undone after the save').toEqual([
			'stop',
			'settle',
		]);
	});

	it("rides on from the toast's Undo, and never saves that End", () => {
		const { calls, ending } = ride();
		ending.end();
		vi.advanceTimersByTime(3000);
		toasts.items[0].undo?.();
		expect(calls).toEqual(['stop', 'resume']);
		expect(heard).toEqual(['pause', 'resume']);
		expect(toasts.items).toEqual([]);
		vi.advanceTimersByTime(60_000);
		expect(calls).toEqual(['stop', 'resume']);

		// The next End is a window of its own.
		ending.end();
		vi.advanceTimersByTime(END_UNDO_SECONDS * 1000);
		expect(calls).toEqual(['stop', 'resume', 'stop', 'settle']);
	});

	it('saves at once when the rider walks away, and only once', () => {
		const { calls, ending } = ride();
		ending.end();
		ending.end();
		ending.settle();
		expect(calls).toEqual(['stop', 'settle']);
		expect(toasts.items).toEqual([]);
		vi.advanceTimersByTime(60_000);
		ending.settle();
		expect(calls).toEqual(['stop', 'settle']);
	});
});
