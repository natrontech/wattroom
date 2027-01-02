import { describe, expect, it } from 'vitest';
import type { Suggestion, TrendRide } from '#lib/progression.ts';
import { effortOf } from './effort';
import { durationSeconds } from './engine';
import { library } from './library';
import { suggestWorkouts, tooMuch, usualSeconds } from './suggest';

const rides = (...minutes: number[]) =>
	minutes.map((m) => ({ seconds: m * 60 })) as TrendRide[];
const asks = (intent: string): Suggestion => ({ intent, why: 'because' });
const on = (day: number) => new Date(2027, 0, day, 12);

describe('suggested workouts', () => {
	it('takes the rider’s usual length from their last rides, not their longest', () => {
		expect(usualSeconds(rides(300, 60, 65, 45, 60))).toBe(3600);
		expect(usualSeconds([])).toBe(3600);
	});

	it('stays near that length, across the focuses the day calls for', () => {
		const list = suggestWorkouts(
			library,
			asks('intensity'),
			rides(60, 60, 60),
			250,
			4,
			on(1),
		);
		expect(list.map((e) => e.focus)).toEqual([
			'Sweet spot',
			'Threshold',
			'VO₂ max',
			'Sweet spot',
		]);
		for (const e of list)
			expect(
				Math.abs(durationSeconds(e.workout) / 60 - 60),
				e.id,
			).toBeLessThanOrEqual(15);
	});

	it('suggests something else tomorrow', () => {
		const pick = (day: number) =>
			suggestWorkouts(library, asks('endurance'), [], 250, 1, on(day))[0].id;
		expect(pick(1)).not.toBe(pick(2));
	});

	it('leads with one of about that length, whatever the day', () => {
		for (let day = 1; day <= 7; day++) {
			const [first] = suggestWorkouts(
				library,
				asks('recover'),
				rides(60),
				250,
				1,
				on(day),
			);
			expect(
				durationSeconds(first.workout) / 60,
				first.id,
			).toBeGreaterThanOrEqual(30);
		}
	});

	it('keeps an easy day easy', () => {
		for (const intent of ['recover', 'endurance', 'restart'])
			for (const e of suggestWorkouts(
				library,
				asks(intent),
				rides(60),
				250,
				12,
				on(1),
			))
				expect(effortOf(e.workout, 250), e.id).toBeLessThanOrEqual(
					intent === 'recover' ? 1 : 3,
				);
	});

	it('has nothing for a day with nothing to say', () => {
		expect(suggestWorkouts(library, null, [], 250, 4)).toEqual([]);
	});
});

it('offers an easier ride only where the day asks for less', () => {
	expect(tooMuch(4, asks('endurance'))).toBe(true);
	expect(tooMuch(3, asks('endurance'))).toBe(false);
	expect(tooMuch(3, asks('recover'))).toBe(true);
	expect(tooMuch(2, asks('recover'))).toBe(false);
	expect(tooMuch(5, asks('intensity'))).toBe(false);
	expect(tooMuch(5, null)).toBe(false);
	expect(tooMuch(null, asks('recover'))).toBe(false);
});
