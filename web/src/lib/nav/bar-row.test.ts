import { describe, expect, it } from 'vitest';
import { barRow } from './bar-row.ts';

// A 375 px phone: 359 inside the padding, the ☰ button 44 plus a 4 px gap.
const phone = { inner: 359, more: 50, others: 1, nav: true };

describe('barRow', () => {
	it('keeps one line when the kept controls fit beside the rest', () => {
		expect(barRow({ ...phone, beside: 311, kept: 250, extra: true })).toBe(
			'line',
		);
	});

	it('folds the navigation under More rather than leave it alone on a line', () => {
		expect(barRow({ ...phone, beside: 311, kept: 306, extra: true })).toBe(
			'fold',
		);
	});

	it('stacks when the kept controls and More outgrow the bar', () => {
		expect(barRow({ ...phone, beside: 311, kept: 320, extra: true })).toBe(
			'stack',
		);
	});

	it('stacks beside a call: there is more than the navigation to keep', () => {
		expect(
			barRow({ ...phone, others: 3, beside: 120, kept: 306, extra: true }),
		).toBe('stack');
	});

	it('never folds a bar without the navigation button', () => {
		expect(
			barRow({ ...phone, nav: false, beside: 200, kept: 306, extra: true }),
		).toBe('stack');
	});

	it('has nothing to make room for when the row is alone', () => {
		expect(
			barRow({ ...phone, others: 0, beside: 359, kept: 400, extra: true }),
		).toBe('line');
	});
});
