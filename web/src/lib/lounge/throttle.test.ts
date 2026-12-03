import { afterEach, describe, expect, it, vi } from 'vitest';
import { throttle } from './throttle';

describe('a throttled read', () => {
	afterEach(() => vi.useRealTimers());

	it('reads at once, folds a burst into one more, and never drops the last', () => {
		vi.useFakeTimers();
		const fn = vi.fn();
		const t = throttle(fn, 5000);
		t.call();
		expect(fn).toHaveBeenCalledTimes(1);
		for (let i = 0; i < 10; i++) {
			vi.advanceTimersByTime(300);
			t.call();
		}
		expect(fn).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(5000);
		expect(fn).toHaveBeenCalledTimes(2);
		vi.advanceTimersByTime(60_000);
		expect(fn).toHaveBeenCalledTimes(2);
	});

	it('stops a read still waiting', () => {
		vi.useFakeTimers();
		const fn = vi.fn();
		const t = throttle(fn, 5000);
		t.call();
		t.call();
		t.stop();
		vi.advanceTimersByTime(10_000);
		expect(fn).toHaveBeenCalledTimes(1);
	});
});
