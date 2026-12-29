import { describe, expect, it, vi } from 'vitest';
import { nextHourInput, pickDay, toLocalInput } from './when';

// Asserted as a round trip, not against a fixed string: the helper's whole job
// is the local/UTC shift, so a test that hard-codes an hour only passes in the
// zone it was written in.
describe('toLocalInput', () => {
	it('round-trips to the same wall-clock minute', () => {
		const when = new Date(2026, 8, 3, 19, 30);
		const back = new Date(toLocalInput(when));
		expect(back.getHours()).toBe(19);
		expect(back.getMinutes()).toBe(30);
		expect(back.getDate()).toBe(3);
	});

	it('formats exactly as datetime-local wants it', () => {
		expect(toLocalInput(new Date(2026, 0, 5, 7, 4))).toBe('2026-01-05T07:04');
	});

	it.each([
		// The clocks go forward at 02:00 that Sunday, back at 03:00 in Zurich.
		['America/Los_Angeles', '2026-03-08T16:00:00Z', '2026-03-08T09:00'],
		['America/New_York', '2026-03-08T09:00:00Z', '2026-03-08T05:00'],
		['Europe/Zurich', '2026-10-24T23:30:00Z', '2026-10-25T01:30'],
		['Asia/Kolkata', '2026-03-08T16:00:00Z', '2026-03-08T21:30'],
	])('keeps the hour near a clock change in %s', (zone, iso, wall) => {
		vi.stubEnv('TZ', zone);
		expect(toLocalInput(new Date(iso))).toBe(wall);
		vi.unstubAllEnvs();
	});

	it('does not mutate the date it is given', () => {
		const when = new Date(2026, 8, 3, 19, 30);
		toLocalInput(when);
		expect(when.getHours()).toBe(19);
	});
});

describe('nextHourInput', () => {
	it('lands on a full hour in the future', () => {
		const value = nextHourInput();
		const when = new Date(value);
		expect(when.getMinutes()).toBe(0);
		expect(when.getTime()).toBeGreaterThan(Date.now());
	});

	it('opens on the usual time tomorrow in the last hour of a day', () => {
		const late = new Date(2026, 8, 3, 23, 20);
		expect(nextHourInput('18:30', late)).toBe('2026-09-04T18:30');
	});
});

describe('pickDay', () => {
	const night = new Date(2026, 8, 3, 2, 30);

	it('starts another day on the usual time, not on the hour it is now', () => {
		expect(pickDay('2026-09-09', {}, night)).toBe('2026-09-09T19:00');
		expect(pickDay('2026-09-09', { usual: '18:30' }, night)).toBe(
			'2026-09-09T18:30',
		);
	});

	it('goes back to the next full hour on today', () => {
		expect(pickDay('2026-09-03', { usual: '18:30' }, night)).toBe(
			'2026-09-03T03:00',
		);
	});

	it('stays on today in its last hour', () => {
		const late = new Date(2026, 8, 3, 23, 20);
		expect(pickDay('2026-09-03', {}, late)).toBe('2026-09-03T23:59');
	});

	it('never changes a time the rider set, on any day', () => {
		const set = { setTime: '20:15', usual: '18:30' };
		expect(pickDay('2026-09-09', set, night)).toBe('2026-09-09T20:15');
		expect(pickDay('2026-09-03', set, night)).toBe('2026-09-03T20:15');
	});
});
