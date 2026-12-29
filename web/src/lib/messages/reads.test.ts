import { describe, expect, it } from 'vitest';
import { readOrder } from './reads';

describe('readOrder', () => {
	it('lets answers land in the order they were asked, and none backwards', () => {
		const order = readOrder();
		const [first, second, third] = [
			order.begin(),
			order.begin(),
			order.begin(),
		];
		expect(order.lands(second)).toBe(true);
		expect(order.lands(first)).toBe(false);
		expect(order.lands(third)).toBe(true);
	});

	it('lets every answer land that is newer than the last, however many are out', () => {
		// Only the newest question used to count, so a channel pinged faster
		// than it was answered never moved.
		const order = readOrder();
		const landed = [];
		for (let i = 0; i < 5; i++) {
			const read = order.begin();
			order.begin();
			landed.push(order.lands(read));
		}
		expect(landed).toEqual([true, true, true, true, true]);
	});

	it('drops a read asked before my own write, and says to ask again', () => {
		const order = readOrder();
		const before = order.begin();
		expect(order.wrote()).toBe(true);
		expect(order.lands(before)).toBe(false);
		expect(order.lands(order.begin())).toBe(true);
		expect(order.wrote()).toBe(false);
	});
});
