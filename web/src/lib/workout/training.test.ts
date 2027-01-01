import { describe, expect, it, vi } from 'vitest';
import type { LoadSummary } from '#lib/progression.ts';
import type { ServerRide } from '#lib/ride/list.ts';
import { byId } from './library';
import {
	fitOf,
	layOut,
	planRide,
	progressOf,
	RAMP_TEST,
	startMondays,
	trainingPlans,
	usualDays,
	weekHours,
	weekSums,
} from './training';

vi.mock('#lib/account.svelte.ts', () => ({ account: { me: null } }));

const FTP = 250;

// docs/spec/workouts.md "Training plans": what every plan promises.
describe.each(trainingPlans)('$name', (plan) => {
	const sums = weekSums(plan, FTP);

	it('rides workouts the library holds, as many each week', () => {
		for (const { rides } of plan.weeks) {
			expect(rides).toHaveLength(plan.weeks[0].rides.length);
			for (const id of rides)
				expect(id === RAMP_TEST.id || byId(id), id).toBeTruthy();
		}
		expect(plan.weeks.length).toBeLessThanOrEqual(12);
	});

	it('puts a hard ride only in a week it is made for, and two at most', () => {
		for (const { phase, rides } of plan.weeks) {
			const list = rides.map((id) => planRide(id, FTP));
			for (const ride of list)
				if (phase === 'recovery' || (ride.effort ?? 1) >= 3)
					if (ride.id !== RAMP_TEST.id)
						expect(byId(ride.id)!.phases, `${ride.id} in ${phase}`).toContain(
							phase,
						);
			const hard = list.map((r) => (r.effort ?? 1) >= 4);
			expect(hard.filter(Boolean).length).toBeLessThanOrEqual(2);
			// Four rides leave two of them on neighbouring days.
			if (list.length === 4)
				expect(hard.some((h, i) => h && hard[i + 1])).toBe(false);
		}
	});

	it('goes easy at least every fourth week, and means it', () => {
		const easy = plan.weeks.map(
			({ phase }) => phase === 'recovery' || phase === 'taper',
		);
		for (let i = 0; i + 3 < easy.length; i++)
			expect(easy.slice(i, i + 4)).toContain(true);
		easy.forEach((is, i) => {
			if (is && i > 0)
				expect(sums[i].load).toBeLessThan(sums[i - 1].load * 0.7);
		});
	});

	it('grows from one week of work to the next by a third at most', () => {
		// A plan for someone starting from nothing may double a very small week.
		const work = sums.filter(
			(s) => s.phase !== 'recovery' && s.phase !== 'taper',
		);
		for (let i = 1; i < work.length; i++)
			if (work[i - 1].load > 100)
				expect(work[i].load).toBeLessThanOrEqual(work[i - 1].load * 1.35);
	});
});

describe('a plan on the calendar', () => {
	it('starts on a Monday, today when it is one', () => {
		const days = (at: Date) => startMondays(at, 2).map((d) => d.getDate());
		expect(days(new Date(2027, 0, 4, 22))).toEqual([4, 11]); // a Monday night
		expect(days(new Date(2027, 0, 5))).toEqual([11, 18]);
		expect(days(new Date(2027, 0, 10))).toEqual([11, 18]); // a Sunday
	});

	it('puts each ride on its day, across a month end and the clock change', () => {
		const plan = trainingPlans.find((p) => p.id === 'raise-your-ftp')!;
		const laid = layOut(plan, new Date(2027, 2, 15), [5, 1, 3], FTP);
		expect(laid.startDay).toBe('2027-03-15');
		expect(laid.endDay).toBe('2027-04-25');
		expect(laid.rides).toHaveLength(18);
		expect(laid.rides.slice(0, 3)).toEqual([
			{
				day: '2027-03-16',
				libraryId: 'ramp-test',
				name: 'Ramp test',
				minutes: 28,
			},
			expect.objectContaining({
				day: '2027-03-18',
				libraryId: 'sweet-spot-3x12',
			}),
			expect.objectContaining({ day: '2027-03-20', libraryId: 'endurance-90' }),
		]);
		// Two weeks on, past the night the clocks moved.
		expect(laid.rides[6].day).toBe('2027-03-30');
	});

	it('has a day for every ride of every plan', () => {
		for (const plan of trainingPlans)
			expect(usualDays(plan.weeks[0].rides.length)).toHaveLength(
				plan.weeks[0].rides.length,
			);
	});
});

describe('how far along a plan is', () => {
	const following = {
		id: 't1',
		plan: 'raise-your-ftp',
		startDay: '2027-03-15',
		endDay: '2027-04-25',
		ftp: FTP,
	};
	const laid = layOut(
		trainingPlans.find((p) => p.id === 'raise-your-ftp')!,
		new Date(2027, 2, 15),
		[1, 3, 5],
		FTP,
	);
	const planned = laid.rides.map((r, i) => ({
		id: `p${i}`,
		day: r.day,
		libraryId: r.libraryId,
		workoutName: r.name,
		minutes: r.minutes,
		trainingId: 't1',
	}));
	const rode = (day: string, workoutName: string) =>
		({ id: day, workoutName, startedAt: `${day}T18:00:00` }) as ServerRide;
	const at = (day: Date, ...rides: ServerRide[]) =>
		progressOf(following, planned, rides, FTP, day);

	it('counts the rides ridden on their day, by name', () => {
		const p = at(
			new Date(2027, 2, 24, 20),
			rode('2027-03-16', 'Ramp test'),
			rode('2027-03-18', 'Something else'),
			rode('2027-03-19', planned[1].workoutName), // a day late
		);
		expect(p).toMatchObject({ week: 2, total: 18, done: 1 });
		expect(p.weeks).toHaveLength(6);
		expect(p.weeks[0]).toBeGreaterThan(0);
		expect(p.weeks[0]).toBeLessThan(0.3);
		expect(p.weeks[1]).toBe(0);
	});

	it('knows its week before, across the clock change, and after', () => {
		expect(at(new Date(2027, 2, 14)).week).toBe(0);
		expect(at(new Date(2027, 2, 28, 23)).week).toBe(2); // the night they move
		expect(at(new Date(2027, 2, 29)).week).toBe(3);
		expect(at(new Date(2027, 3, 25, 23)).week).toBe(6);
		expect(at(new Date(2027, 3, 26)).week).toBe(7);
	});
});

describe('how a plan fits', () => {
	const load = (fitness: number, building = false) =>
		({ fitness, building }) as LoadSummary;
	const sums = [
		{ phase: 'base' as const, minutes: 150, load: 150 },
		{ phase: 'base' as const, minutes: 245, load: 210 },
	];

	it('sets its biggest week beside the rider’s usual one', () => {
		expect(fitOf(sums, load(30))).toBe('fits');
		expect(fitOf(sums, load(15))).toBe('more');
		expect(fitOf(sums, load(45))).toBe('less');
	});

	it('says nothing before there is a usual week', () => {
		expect(fitOf(sums, undefined)).toBeUndefined();
		expect(fitOf(sums, load(0))).toBeUndefined();
		expect(fitOf(sums, load(30, true))).toBeUndefined();
	});

	it('says its hours to the half', () => {
		expect(weekHours(sums)).toBe('2.5–4 h');
	});
});
