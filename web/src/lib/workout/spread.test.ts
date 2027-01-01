import { expect, it } from 'vitest';
import { spread } from './spread';

it('takes the first, the last and even steps between, each once', () => {
	const ten = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
	expect(spread(ten, 4)).toEqual([0, 3, 6, 9]);
	expect(spread(ten, 10)).toEqual(ten);
	expect(spread([1, 2], 4)).toEqual([1, 2]);
	expect(spread(ten, 1)).toEqual([0]);
	for (let n = 2; n < 10; n++) expect(new Set(spread(ten, n)).size).toBe(n);
});
