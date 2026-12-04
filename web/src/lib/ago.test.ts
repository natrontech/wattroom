import { describe, expect, it } from 'vitest';
import { agoLong, agoShort } from './ago.ts';

const now = Date.UTC(2026, 11, 4, 21, 0);
const before = (min: number) => now - min * 60_000;

describe('agoShort', () => {
	it.each([
		[0, 'now'],
		[0.9, 'now'],
		[1, '1m'],
		[59, '59m'],
		[60, '1h'],
		[23 * 60 + 59, '23h'],
		[24 * 60, '1d'],
		[-5, 'now'], // a clock a little ahead of the server's
	])('%d min → %s', (min, want) => {
		expect(agoShort(before(min), now)).toBe(want);
	});
});

describe('agoLong', () => {
	it.each([
		[0, 'just now'],
		[4, 'just now'],
		[5, '5 min ago'],
		[59, '59 min ago'],
		[60, '1 h ago'],
		[24 * 60, 'a day ago'],
		[47 * 60, 'a day ago'],
		[48 * 60, '2 days ago'],
		[30 * 24 * 60, '30 days ago'],
		[31 * 24 * 60, 'over a month ago'],
	])('%d min → %s', (min, want) => {
		expect(agoLong(before(min), now)).toBe(want);
	});
	it('counts the minutes of an exact time from one', () => {
		expect(agoLong(before(0.5), now, true)).toBe('just now');
		expect(agoLong(before(2), now, true)).toBe('2 min ago');
	});
});
