import { describe, expect, it } from 'vitest';
import { sighted } from './album';
import { VISITOR_SPRITES } from './draw-visitors';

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

	it('has a card every visitor fits on whole (Album.svelte: 16 × 10)', () => {
		for (const [kind, rows] of Object.entries(VISITOR_SPRITES)) {
			expect(rows.length, kind).toBeLessThanOrEqual(10);
			expect(new Set(rows.map((r) => r.length)).size, kind).toBe(1);
			expect(rows[0].length, kind).toBeLessThanOrEqual(16);
		}
	});
});
