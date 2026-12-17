import { describe, expect, it } from 'vitest';
import { hexToOklch, hueDistance } from '#lib/color.ts';
import { themeFor } from '#lib/themes.ts';
import { LOUNGE, applyLoungeTheme } from '#lib/lounge/palette.ts';

describe('the lounge in the rider’s theme', () => {
	it('is a pale room by day and a dark one by night, in either scheme', () => {
		for (const scheme of ['light', 'dark'] as const) {
			applyLoungeTheme(themeFor('outrun', scheme), 'day');
			expect(hexToOklch(LOUNGE.wall).l).toBeGreaterThan(0.75);
			expect(hexToOklch(LOUNGE.ink).l).toBeLessThan(0.35);
			applyLoungeTheme(themeFor('outrun', scheme), 'night');
			expect(hexToOklch(LOUNGE.wall).l).toBeLessThan(0.3);
		}
	});

	it('keeps the sky it was lit for when a caller names none', () => {
		applyLoungeTheme(themeFor('outrun', 'dark'), 'day');
		expect(applyLoungeTheme(themeFor('outrun', 'dark'))).toBe(false);
		expect(hexToOklch(LOUNGE.wall).l).toBeGreaterThan(0.75);
	});

	it('turns its walls to the theme’s hue and takes its accents', () => {
		const theme = themeFor('tron', 'dark');
		applyLoungeTheme(theme, 'night');
		const neon = hexToOklch(theme.tokens.neon).h;
		expect(hueDistance(hexToOklch(LOUNGE.wall).h, neon)).toBeLessThan(25);
		expect(LOUNGE.frame).toBe(theme.tokens.neon);
		expect(LOUNGE.watt).toBe(theme.tokens.watt);
	});
});
