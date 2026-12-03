import { describe, expect, it } from 'vitest';
import { sighted } from './album';

describe('what the album keeps', () => {
	it('keeps a shooting star only while it streaks', () => {
		expect(sighted({ kind: 'star', f: 0.1 }, false)).toBe(true);
		expect(sighted({ kind: 'star', f: 0.5 }, false)).toBe(false);
	});

	it('keeps nothing at the window while a picture hides it', () => {
		expect(sighted({ kind: 'fox', f: 0.5 }, false)).toBe(true);
		expect(sighted({ kind: 'fox', f: 0.5 }, true)).toBe(false);
		expect(sighted({ kind: 'mouse', f: 0.5 }, true)).toBe(true);
	});
});
