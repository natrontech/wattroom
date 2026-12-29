import { describe, expect, it } from 'vitest';
import { byWeek, weekBars, weekLabel, weekStart } from './weeks';

// Wednesday 30 December 2026, 18:00 local.
const now = new Date(2026, 11, 30, 18).getTime();
const ride = (month: number, day: number, seconds = 3600, hour = 18) => ({
	startedAt: new Date(2026, month, day, hour).toISOString(),
	seconds,
});

describe('byWeek', () => {
	it('runs a week from Monday midnight to Sunday night', () => {
		const weeks = byWeek([
			ride(11, 28, 600, 0),
			ride(11, 27, 1200, 23),
			ride(11, 21),
		]);
		expect(weeks.map((w) => [w.at, w.rides.length, w.seconds])).toEqual([
			[new Date(2026, 11, 28).getTime(), 1, 600],
			[new Date(2026, 11, 21).getTime(), 2, 4800],
		]);
	});

	it('keeps its Mondays across a clock change', () => {
		// Europe turns its clocks back on 25 October 2026.
		expect(weekStart(new Date(2026, 9, 26, 1).getTime(), -1)).toBe(
			new Date(2026, 9, 19).getTime(),
		);
	});
});

describe('weekLabel', () => {
	it('names this week and the last, dates the rest, and says another year', () => {
		expect(weekLabel(weekStart(now), now)).toBe('This week');
		expect(weekLabel(weekStart(now, -1), now)).toBe('Last week');
		expect(weekLabel(weekStart(now, -2), now)).toMatch(/^Week of .*14/);
		expect(weekLabel(weekStart(now, -2), now)).not.toContain('2026');
		expect(weekLabel(weekStart(now, -60), now)).toContain('2025');
	});
});

describe('weekBars', () => {
	it('draws ten weeks, the empty ones too, this one last', () => {
		const bars = weekBars(byWeek([ride(11, 29), ride(11, 15)]), false, now);
		expect(bars.map((b) => b.seconds)).toEqual([
			0, 0, 0, 0, 0, 0, 0, 3600, 0, 3600,
		]);
	});

	it('leaves out a week the list may hold only half of', () => {
		const weeks = byWeek([ride(11, 29), ride(11, 22), ride(11, 15)]);
		expect(weekBars(weeks, true, now).map((b) => b.at)).toEqual([
			weekStart(now, -1),
			weekStart(now),
		]);
	});
});
