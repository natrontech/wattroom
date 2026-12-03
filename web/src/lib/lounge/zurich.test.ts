import { describe, expect, it } from 'vitest';
import { zurichDate } from './zurich';

describe('the room’s clock', () => {
	it('reads Zurich’s day and hour, summer and winter', () => {
		const winter = zurichDate(Date.UTC(2026, 11, 3, 23, 30));
		expect([winter.getDate(), winter.getHours(), winter.getMinutes()]).toEqual([
			4, 0, 30,
		]);
		const summer = zurichDate(Date.UTC(2026, 6, 31, 16, 5));
		expect([summer.getMonth(), summer.getDate(), summer.getHours()]).toEqual([
			6, 31, 18,
		]);
	});
});
