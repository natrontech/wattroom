import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
	canPutBack,
	dayLabel,
	localDay,
	type PlannedRide,
	weekFrom,
} from './plan.svelte.ts';

// The server as the session cookie has it: the plan of whoever is signed in
// when the read is asked. `hold` keeps answers until the test lets them go.
const server = vi.hoisted(() => ({
	me: null as { id: string } | null,
	plans: {} as Record<string, unknown[]>,
	hold: false,
	held: [] as (() => void)[],
}));
vi.mock('#lib/account.svelte.ts', () => ({
	account: {
		get me() {
			return server.me;
		},
	},
}));
vi.mock('#lib/api.ts', () => ({
	api: async () => {
		const answer = {
			ok: true,
			data: { plans: server.plans[server.me?.id ?? ''] ?? [] },
		};
		if (!server.hold) return answer;
		return new Promise((resolve) => server.held.push(() => resolve(answer)));
	},
}));

// A plan is the rider's own date (#4615): late evening must not roll into
// tomorrow the way an ISO string in UTC would, and the week walks month ends.
describe('the plan’s days', () => {
	it('puts a ride back from the server’s yesterday on, as the server takes it', () => {
		const now = Date.UTC(2026, 10, 19, 23, 30);
		expect(canPutBack('2026-11-19', now)).toBe(true);
		expect(canPutBack('2026-11-18', now)).toBe(true);
		expect(canPutBack('2026-11-17', now)).toBe(false);
	});

	it('names the local date, not the UTC one', () => {
		expect(localDay(new Date(2026, 10, 16, 23, 30))).toBe('2026-11-16');
	});

	it('walks seven days across a month end, today first', () => {
		expect(weekFrom(new Date(2026, 10, 28, 8))).toEqual([
			'2026-11-28',
			'2026-11-29',
			'2026-11-30',
			'2026-12-01',
			'2026-12-02',
			'2026-12-03',
			'2026-12-04',
		]);
	});

	it('says today and tomorrow, then the weekday and date', () => {
		const now = new Date(2026, 10, 16, 8);
		expect(dayLabel('2026-11-16', now)).toBe('Today');
		expect(dayLabel('2026-11-17', now)).toBe('Tomorrow');
		expect(dayLabel('2026-11-19', now)).toMatch(/19$/);
	});
});

// The plan is the signed-in rider's own (#4615). A sign-out reloads nothing,
// and a passkey or the desktop shell's hand-off signs the next rider in
// without a reload either: they saw the last rider's week on Home until
// their own read answered, or for ten seconds if it had just been read.
describe('the plan belongs to who is signed in', () => {
	const ana: PlannedRide = {
		id: 'p1',
		day: localDay(new Date()),
		workoutId: 'w1',
		workoutName: 'Sweet Spot 3×12',
	};
	const ben: PlannedRide = { ...ana, id: 'p2', workoutName: 'Recovery' };

	beforeEach(() => {
		vi.resetModules();
		server.me = { id: 'ana' };
		server.plans = { ana: [ana], ben: [ben] };
		server.hold = false;
		server.held = [];
	});

	it('shows the next rider none of the last one’s, then their own', async () => {
		const { myPlan } = await import('./plan.svelte.ts');
		const plan = myPlan();
		await plan.fresh();
		expect(plan.on(ana.day)).toEqual([ana]);

		server.me = null;
		expect(plan.rides, 'signed out, the plan stayed').toEqual([]);
		await plan.fresh();
		expect(plan.rides).toEqual([]);

		server.me = { id: 'ben' };
		server.hold = true;
		const reading = plan.fresh();
		expect(plan.on(ana.day), 'Ben saw Ana’s plan').toEqual([]);
		expect(plan.loaded).toBe(false);
		server.held.shift()?.();
		await reading;
		expect(plan.on(ana.day)).toEqual([ben]);
	});

	it('keeps an answer from the one who asked', async () => {
		const { myPlan } = await import('./plan.svelte.ts');
		server.hold = true;
		const plan = myPlan();
		server.me = { id: 'ben' };
		server.held.shift()?.();
		await new Promise((resolve) => setTimeout(resolve));
		expect(plan.rides, 'Ana’s answer reached Ben').toEqual([]);
		const reading = plan.fresh();
		server.held.shift()?.();
		await reading;
		expect(plan.rides).toEqual([ben]);
	});
});
