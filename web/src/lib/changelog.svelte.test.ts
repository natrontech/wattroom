// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Starting reads the newest release alone (PERF-06); the 433 KB file waits
// for What's new.
const running = '2026.11.41';
vi.mock('#lib/version-watch.svelte.ts', () => ({
	loadedVersion: async () => running,
}));

const MD = `# Changelog

## [2026.11.41] - 2026-11-28

### Added

- Captions for every sound.

## [2026.11.40] - 2026-11-27

### Fixed

- A fix.

## [2026.11.39] - 2026-11-26

### Fixed

- An older fix.
`;
const NEWEST = {
	version: '2026.11.41',
	date: '2026-11-28',
	sections: [{ heading: 'Added', items: ['Captions for every sound.'] }],
};

let asked: string[] = [];
function serve(files: Record<string, string>) {
	asked = [];
	vi.stubGlobal('fetch', async (url: string) => {
		asked.push(url);
		// Like the Go server: an unknown path is the SPA shell, with 200.
		return new Response(files[url] ?? '<!doctype html><html></html>');
	});
}

async function fresh() {
	vi.resetModules();
	return (await import('#lib/changelog.svelte.ts')).changelog;
}

beforeEach(() => {
	localStorage.clear();
	localStorage.setItem('wattroom.seen-version.v1', '2026.11.39');
});

describe('what the update row needs at start', () => {
	it('comes from the newest release alone', async () => {
		serve({ '/changelog-latest.json': JSON.stringify(NEWEST) });
		const changelog = await fresh();
		await changelog.peek();
		expect(asked).toEqual(['/changelog-latest.json']);
		expect(changelog.unseen?.version).toBe(running);
		expect(changelog.releases).toBeNull();
	});

	it('falls back to the whole file when the build wrote none', async () => {
		serve({ '/changelog.md': MD });
		const changelog = await fresh();
		await changelog.peek();
		expect(asked).toEqual(['/changelog-latest.json', '/changelog.md']);
		expect(changelog.unseen?.version).toBe(running);
		expect(changelog.skipped.map((r) => r.version)).toEqual(['2026.11.40']);
	});

	it('leaves what was skipped to the full read, which still finds it', async () => {
		serve({
			'/changelog-latest.json': JSON.stringify(NEWEST),
			'/changelog.md': MD,
		});
		const changelog = await fresh();
		await changelog.peek();
		expect(changelog.skipped).toEqual([]);
		await changelog.load();
		expect(changelog.unseen?.version).toBe(running);
		expect(changelog.skipped.map((r) => r.version)).toEqual(['2026.11.40']);
		expect(changelog.releases).toHaveLength(3);
	});

	it('stays silent on a first visit, and remembers where the rider came in', async () => {
		localStorage.clear();
		serve({ '/changelog-latest.json': JSON.stringify(NEWEST) });
		const changelog = await fresh();
		await changelog.peek();
		expect(changelog.unseen).toBeNull();
		expect(localStorage.getItem('wattroom.seen-version.v1')).toBe(running);
	});
});
