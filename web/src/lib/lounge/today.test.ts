// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import {
	GOLD_TAPS,
	bitesOn,
	feed,
	gild,
	goldOn,
	newPlate,
	newPolaroid,
	takeBite,
} from '#lib/lounge/today.ts';

describe('what this screen did in the lounge today', () => {
	beforeEach(() => localStorage.clear());

	it('counts the bites of today’s breakfast and forgets them the next day', () => {
		expect(bitesOn('2026-12-06')).toBe(0);
		takeBite('2026-12-06');
		expect(takeBite('2026-12-06')).toBe(2);
		expect(bitesOn('2026-12-06')).toBe(2);
		expect(bitesOn('2026-12-13')).toBe(0);
	});

	it('turns the fish gold on the fifth tap within three seconds, for the day', () => {
		let taps: number[] = [];
		for (const at of [0, 1, 2, 3.5, 4]) taps = feed(taps, at);
		expect(taps.length).toBeLessThan(GOLD_TAPS);
		for (const at of [4.2, 4.4, 4.6]) taps = feed(taps, at);
		expect(taps.length).toBeGreaterThanOrEqual(GOLD_TAPS);
		gild('2026-04-01');
		expect(goldOn('2026-04-01')).toBe(true);
		expect(goldOn('2026-04-02')).toBe(false);
	});

	it('slides a new polaroid in once, and never on a first look', () => {
		expect(newPolaroid('crew', 4)).toBe(false);
		expect(newPolaroid('crew', 4)).toBe(false);
		expect(newPolaroid('crew', 5)).toBe(true);
		expect(newPolaroid('crew', 5)).toBe(false);
		expect(newPolaroid('other', 9)).toBe(false);
	});

	it('celebrates a plate on the km stone once, and never on a first look', () => {
		expect(newPlate('crew', 1)).toBe(false);
		expect(newPlate('crew', 1)).toBe(false);
		expect(newPlate('crew', 2)).toBe(true);
		expect(newPlate('crew', 2)).toBe(false);
		expect(newPlate('other', 3)).toBe(false);
	});
});
