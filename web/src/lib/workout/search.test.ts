import { describe, expect, it } from 'vitest';
import { library } from './library';
import { workoutFound } from './search';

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
