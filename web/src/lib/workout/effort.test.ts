import { describe, expect, it } from 'vitest';
import { effortOf, plannedLoad } from './effort';
import type { Workout } from './types';

const FTP = 250;
const of = (...steps: Workout['steps']): Workout => ({
	name: 'x',
	author: 'x',
	steps,
});
const steady = (minutes: number, target: number) => ({
	type: 'steady' as const,
	seconds: minutes * 60,
	target,
});
const level = (...steps: Workout['steps']) => effortOf(of(...steps), FTP);

describe('effortOf', () => {
	it('puts hard intervals over a longer easy ride, which Load does not', () => {
		const long = of(steady(180, 0.65));
		const vo2 = of({
			type: 'repeat',
			times: 5,
			steps: [steady(3, 1.15), steady(3, 0.5)],
		});
		expect(plannedLoad(long, FTP)).toBeGreaterThan(plannedLoad(vo2, FTP));
		expect(effortOf(vo2, FTP)).toBeGreaterThan(1);
		expect(effortOf(vo2, FTP)!).toBeGreaterThanOrEqual(effortOf(long, FTP)!);
	});

	it('rises with the time spent at one intensity', () => {
		const levels = [5, 20, 40, 60, 80].map((m) => level(steady(m, 1)));
		expect(levels).toEqual([...levels].sort());
		expect(levels[0]).toBeLessThan(levels.at(-1)!);
	});

	it('reads absolute watts against the rider, and caps a sprint', () => {
		const watts = of({ type: 'steady', seconds: 3600, watts: 250 });
		expect(effortOf(watts, 250)).toBe(level(steady(60, 1)));
		expect(effortOf(watts, 400)!).toBeLessThan(effortOf(watts, 250)!);
		expect(level(steady(30, 0.5), { type: 'sprint', seconds: 15 })).toBe(1);
	});

	it('does not rate a road, nor an empty workout', () => {
		expect(level()).toBeNull();
	});
});

describe('plannedLoad', () => {
	it('is 100 for an hour at FTP', () => {
		expect(plannedLoad(of(steady(60, 1)), FTP)).toBe(100);
	});
});
