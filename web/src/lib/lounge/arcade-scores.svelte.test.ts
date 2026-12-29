// @vitest-environment happy-dom
import { tick } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createArcadeScores } from './arcade-scores.svelte.ts';

/** A server with one board: whether it answers, and what it has been sent. */
function server(best = 0) {
	const it = { up: true, best, sent: [] as number[] };
	vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
		if (!it.up) throw new TypeError('no network');
		if (init?.method !== 'POST')
			return Response.json({
				day: '2026-12-28',
				seed: 1,
				cup: [],
				games: { darts: { top: [], today: [], best: it.best } },
			});
		const { score } = JSON.parse(String(init.body));
		it.sent.push(score);
		it.best = Math.max(it.best, score);
		return new Response(null, { status: 204 });
	});
	return it;
}

afterEach(() => vi.unstubAllGlobals());

describe('the arcade’s scores', () => {
	it('keeps a run the server did not take, with why, until it does', async () => {
		const net = server(40);
		const scores = createArcadeScores('c');
		await scores.load();
		net.up = false;
		expect(await scores.save('darts', 90)).toBe(false);
		// A worse one does not take its place.
		await scores.save('darts', 60);
		expect(scores.unsaved('darts')).toEqual({
			score: 90,
			message: 'The server is not reachable.',
		});

		net.up = true;
		// Nor does a worse one that lands clear it.
		await scores.save('darts', 50);
		expect(scores.unsaved('darts')?.score).toBe(90);
		expect(await scores.save('darts', 90)).toBe(true);
		expect(scores.unsaved('darts')).toBeUndefined();
		expect(net.sent).toEqual([50, 90]);
	});

	it('counts this visit’s runs in your best, saved or not', async () => {
		const net = server(40);
		const scores = createArcadeScores('c');
		expect(scores.best('darts')).toBeUndefined();
		await scores.load();
		expect(scores.best('darts')).toBe(40);
		net.up = false;
		await scores.save('darts', 90);
		expect(scores.best('darts')).toBe(90);
	});

	// The arcade reads your best through a $derived: a run the server did not
	// take has to reach it, or a worse next run is called a new best.
	it('tells the page of an unsaved run', async () => {
		const net = server(40);
		const scores = createArcadeScores('c');
		await scores.load();
		const seen: (number | undefined)[] = [];
		const stop = $effect.root(() => {
			const best = $derived(scores.best('darts'));
			$effect(() => void seen.push(best));
		});
		await tick();
		net.up = false;
		await scores.save('darts', 90);
		await tick();
		stop();
		expect(seen).toEqual([40, 90]);
	});

	it('shows the boards once a later read works', async () => {
		const net = server();
		net.up = false;
		const scores = createArcadeScores('c');
		await scores.load();
		expect(scores.failed).toBe(true);
		net.up = true;
		await scores.load();
		expect(scores.failed).toBe(false);
		expect(scores.view?.seed).toBe(1);
	});
});
