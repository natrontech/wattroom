import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const preloaded = vi.hoisted(() => [] as string[]);
vi.mock('$app/navigation', () => ({
	preloadCode: async (id: string) => void preloaded.push(id),
}));

// One fetch per window, so each test is a window of its own.
const opened = async () => {
	vi.resetModules();
	return import('./keep-pages');
};

// #4600: a deploy mid-ride turned the next link into a reload that ended the ride.
describe('keepPages', () => {
	beforeEach(() => {
		preloaded.length = 0;
	});
	afterEach(() => vi.unstubAllGlobals());

	it('fetches every page by its route id, once', async () => {
		const { keepPages } = await opened();
		keepPages();
		keepPages();
		expect(preloaded).toContain('/(app)/ride');
		expect(preloaded).toContain('/(app)/history');
		expect(preloaded).toContain('/(app)/crew/[id]/v/[channel]/training');
		// A page that resets its layouts is the same route.
		expect(preloaded).toContain('/(app)/dev/perf');
		expect(new Set(preloaded).size).toBe(preloaded.length);
		for (const id of preloaded) expect(id).not.toMatch(/\+page/);
	});

	// A window opened before a deploy and ridden after it fetched at the
	// ride's start, from a server that no longer had its code: the first
	// link mid-ride reloaded the window all the same.
	it('fetches every page once the window is idle, with no ride', async () => {
		const idle: (() => void)[] = [];
		vi.stubGlobal('requestIdleCallback', (run: () => void) => idle.push(run));
		const { keepPages, keepPagesWhenIdle } = await opened();
		keepPagesWhenIdle();
		keepPagesWhenIdle();
		expect(preloaded, 'fetched before the window was idle').toEqual([]);
		expect(idle).toHaveLength(1);
		idle[0]();
		expect(preloaded).toContain('/(app)/history');
		const all = preloaded.length;
		keepPages();
		expect(preloaded, 'the ride fetched it all again').toHaveLength(all);
	});
});
