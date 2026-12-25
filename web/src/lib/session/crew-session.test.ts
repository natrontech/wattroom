import { afterEach, describe, expect, it, vi } from 'vitest';
import { confirm } from '#lib/confirm.svelte.ts';
import type { Workout } from '#lib/workout/types.ts';
import { startCrewGame, startCrewSession } from './crew-session';

vi.mock('#lib/confirm.svelte.ts', () => ({ confirm: vi.fn() }));

// A crew listed in the directory asks first (#4149, ADR-0063): the server
// holds the coach's own route back until they say yes for that crew.
describe('opening a crew session on a route the crew may not see yet', () => {
	const ask = 'Anyone who joins Velvet will see this route.';
	const workout = { name: 'Tempo', steps: [] } as unknown as Workout;
	const open = {
		'a workout': () =>
			startCrewSession('c1', workout, { id: 'r1', fromM: 500 }),
		'a game': () =>
			startCrewGame('c1', { gameMode: 'last-light', route: { id: 'r1' } }),
	};
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.mocked(confirm).mockReset();
	});

	function serve(code = 'consent_forbidden') {
		const calls: { what: string; body: unknown }[] = [];
		vi.stubGlobal(
			'fetch',
			vi.fn(async (url: string, init: RequestInit) => {
				calls.push({
					what: `${init.method} ${url}`,
					body: JSON.parse(String(init.body)),
				});
				if (init.method === 'PUT') return new Response(null, { status: 204 });
				return calls.some((c) => c.what.startsWith('PUT'))
					? Response.json({ id: 's1' }, { status: 201 })
					: Response.json({ error: code, message: ask }, { status: 403 });
			}),
		);
		return calls;
	}

	it.each(Object.entries(open))(
		'asks, shares on a yes and opens %s again',
		async (_, start) => {
			const calls = serve();
			vi.mocked(confirm).mockResolvedValueOnce(true);
			expect(await start()).toMatchObject({ ok: true, data: { id: 's1' } });
			expect(vi.mocked(confirm)).toHaveBeenCalledWith(
				expect.objectContaining({ body: ask }),
			);
			expect(calls.map((c) => c.what)).toEqual([
				'POST /api/crews/c1/sessions',
				'PUT /api/routes/r1/crews/c1',
				'POST /api/crews/c1/sessions',
			]);
			expect(calls[2].body).toEqual(calls[0].body);
		},
	);

	it('opens and shares nothing on a no', async () => {
		const calls = serve();
		vi.mocked(confirm).mockResolvedValueOnce(false);
		const res = await open['a workout']();
		expect(res.ok).toBe(false);
		expect(!res.ok && res.error.message).not.toBe(ask);
		expect(calls).toHaveLength(1);
	});

	it('asks nothing about any other refusal', async () => {
		const calls = serve('forbidden');
		const res = await open['a workout']();
		expect(!res.ok && res.error.message).toBe(ask);
		expect(vi.mocked(confirm)).not.toHaveBeenCalled();
		expect(calls).toHaveLength(1);
	});
});
