import { describe, expect, it } from 'vitest';
import type { ServerRide } from '#lib/ride/list.ts';
import type { PlannedRide } from '#lib/workout/plan.svelte.ts';
import { homeLead, todayRows } from './today';

const DAY = '2026-10-01';
// Local times, as the rider's own day is.
const at = (day: number, hour: number, minute = 0) =>
	new Date(2026, 9, day, hour, minute).toISOString();

const plan = (id: string, workoutName = 'Sweet Spot', day = DAY) =>
	({ id, day, workoutId: `w-${id}`, workoutName }) as PlannedRide;
const ride = (id: string, startedAt: string, more: Partial<ServerRide> = {}) =>
	({ id, workoutName: 'Sweet Spot', startedAt, ...more }) as ServerRide;

const ids = (plans: PlannedRide[], rides: ServerRide[]) =>
	todayRows(plans, rides, DAY).map((row) => row.ridden?.id ?? null);

describe('todayRows', () => {
	it('is the day’s plans, each with the ride that did it', () => {
		const rows = todayRows(
			[plan('a'), plan('b', 'Openers'), plan('c', 'Sweet Spot', '2026-10-02')],
			[ride('r1', at(1, 7))],
			DAY,
		);
		expect(rows.map((r) => [r.plan.id, r.ridden?.id])).toEqual([
			['a', 'r1'],
			['b', undefined],
		]);
	});

	it('takes the newest of the day, whatever order they come in', () => {
		expect(
			ids(
				[plan('a')],
				[ride('early', at(1, 7)), ride('late', at(1, 19)), ride('x', at(1, 8))],
			),
		).toEqual(['late']);
	});

	it('counts a ride on the day it started, by the rider’s clock', () => {
		expect(ids([plan('a')], [ride('r', at(1, 0, 5))])).toEqual(['r']);
		expect(ids([plan('a')], [ride('r', at(1, 23, 55))])).toEqual(['r']);
		expect(ids([plan('a')], [ride('r', at(0, 23, 55))])).toEqual([null]);
	});

	it('does one plan with one ride', () => {
		const twice = [plan('a'), plan('b')];
		expect(ids(twice, [ride('r1', at(1, 7))])).toEqual(['r1', null]);
		expect(ids(twice, [ride('r2', at(1, 19)), ride('r1', at(1, 7))])).toEqual([
			'r2',
			'r1',
		]);
	});

	it('knows a ride the rider renamed, and not another by its title', () => {
		expect(ids([plan('a')], [ride('r', at(1, 7), { title: 'Ow' })])).toEqual([
			'r',
		]);
		expect(
			ids(
				[plan('a')],
				[ride('r', at(1, 7), { workoutName: 'Other', title: 'Sweet Spot' })],
			),
		).toEqual([null]);
	});

	it('knows a workout ridden on a road, and a planned road by either name', () => {
		const road = { routeId: 'x', name: 'Home loop', genName: 'Road A' };
		const onRoad = ride('r', at(1, 7), {
			workoutName: 'Road A',
			workoutOwnName: 'Sweet Spot',
			road,
		});
		expect(ids([plan('a')], [onRoad])).toEqual(['r']);
		expect(ids([plan('a', 'Road A')], [onRoad])).toEqual([null]);

		const bare = ride('r', at(1, 7), { workoutName: 'Road A', road });
		expect(ids([plan('a', 'Road A')], [bare])).toEqual(['r']);
		expect(ids([plan('a', 'Home loop')], [bare])).toEqual(['r']);
	});
});

describe('homeLead', () => {
	const open = todayRows([plan('a')], [], DAY);
	const done = todayRows([plan('a')], [ride('r', at(1, 7))], DAY);
	const home = {
		riding: false,
		today: [],
		crewless: false,
		doors: true,
		ready: true,
	};

	it('fills the ride that is on, before the one planned for today', () => {
		expect(homeLead({ ...home, today: open, riding: true })).toBe('join');
	});

	it('fills today’s ride until it is ridden, then what led without it', () => {
		expect(homeLead({ ...home, today: open })).toBe('today');
		expect(homeLead({ ...home, today: open, crewless: true })).toBe('today');
		expect(homeLead({ ...home, today: [...done, ...open] })).toBe('today');
		expect(homeLead({ ...home, today: done })).toBe('door');
		expect(homeLead({ ...home, today: done, crewless: true })).toBe('crew');
	});

	it('fills the alone door only once the crews are read', () => {
		expect(homeLead({ ...home, doors: false })).toBe('alone');
		expect(homeLead({ ...home, doors: false, ready: false })).toBeNull();
	});
});
