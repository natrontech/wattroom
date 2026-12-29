import { describe, expect, it } from 'vitest';
import { durationSeconds } from './engine';
import { library } from './library';
import { fitsIn, TIME_LIMITS, workoutFound } from './search';

const names = (query: string) =>
	library
		.filter((e) => workoutFound(query, e.workout.name, e.focus))
		.map((e) => e.workout.name);

describe('workoutFound', () => {
	it('finds every curated workout by what a keyboard can type', () => {
		for (const { workout } of library) {
			const typed = workout.name.replace('₂', '2').replace('×', 'x');
			expect(typed, workout.name).toMatch(/^[\x20-\x7e]+$/);
			expect(names(typed.toLowerCase())).toContain(workout.name);
		}
	});

	it.each([
		['vo2', 'VO₂ 5×3'],
		['2x20', 'Threshold 2×20'],
		['2 x 20', 'Threshold 2×20'],
		['2×20', 'Threshold 2×20'],
		['sweetspot', 'Sweet Spot 3×12'],
		['  tempo ', 'Tempo 3×10'],
	])('“%s” finds %s', (query, name) => {
		expect(names(query)).toContain(name);
	});

	it('takes accents either way, and an empty query for everything', () => {
		expect(workoutFound('zurich', 'Zürich hills')).toBe(true);
		expect(workoutFound('zürich', 'Zurich hills')).toBe(true);
		expect(workoutFound('  ', undefined)).toBe(true);
	});

	it('finds nothing that is not there', () => {
		expect(workoutFound('zzz', 'Openers', undefined)).toBe(false);
	});
});

describe('fitsIn', () => {
	it('takes a workout to the minute, the limit included', () => {
		expect(fitsIn(45 * 60, 45)).toBe(true);
		expect(fitsIn(45 * 60 + 29, 45)).toBe(true);
		expect(fitsIn(45 * 60 + 30, 45)).toBe(false);
		expect(fitsIn(60 * 60, 45)).toBe(false);
	});

	it('takes everything at any time', () => {
		expect(fitsIn(4 * 60 * 60, null)).toBe(true);
	});

	it('offers no time the curated library cannot fill better than a shorter one', () => {
		const fits = TIME_LIMITS.map(
			({ minutes }) =>
				library.filter((e) => fitsIn(durationSeconds(e.workout), minutes))
					.length,
		);
		expect(fits[0]).toBeGreaterThan(0);
		expect(fits[1]).toBeGreaterThan(fits[0]);
		expect(fits[2]).toBeGreaterThan(fits[1]);
	});
});
