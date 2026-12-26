import { describe, expect, it } from 'vitest';
import { createPlausible } from './plausible';

describe('plausible', () => {
	it('holds the reading before over a packet no rider can produce', () => {
		const plausible = createPlausible();
		plausible({ watts: 210, cadence: 90 });
		expect(plausible({ watts: 4437, cadence: 300 })).toEqual({
			watts: 210,
			cadence: 90,
		});
		expect(plausible({ watts: 220, cadence: 91 })).toEqual({
			watts: 220,
			cadence: 91,
		});
	});

	it('reads a reverse stroke as no power, and does not hold it as a glitch', () => {
		const plausible = createPlausible();
		plausible({ watts: 210 });
		expect(plausible({ watts: -7 }).watts).toBe(0);
	});

	it('keeps a hard sprint and leaves what a source does not report absent', () => {
		const plausible = createPlausible();
		expect(plausible({ watts: 1900 })).toEqual({ watts: 1900 });
		expect(plausible({ heartRate: 300 }).heartRate).toBeUndefined();
	});
});
