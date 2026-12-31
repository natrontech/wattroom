import { describe, expect, it } from 'vitest';
import {
	recapEyebrow,
	recapTiles,
	rideFigures,
	rideKind,
} from '#lib/ride/recap-frame.ts';

describe('recapTiles (#3686)', () => {
	const full = {
		seconds: 3900,
		kj: 812,
		avgWatts: 208,
		normWatts: 221,
		execution: 0.94,
		xp: 959,
	};

	it("is the ride page's six, in the ride page's order", () => {
		expect(recapTiles(full)).toEqual([
			{ label: 'duration', value: '65:00' },
			{ label: 'work', value: '812', unit: 'kJ' },
			{ label: 'average', value: '208', unit: 'W' },
			{ label: 'normalised', value: '221', unit: 'W' },
			{ label: 'execution', value: '94', unit: '%' },
			{ label: 'earned', value: '959', unit: 'XP' },
		]);
	});

	it('drops a tile the ride has no answer for, and never shows 0', () => {
		const tiles = recapTiles({
			seconds: 40,
			kj: 0,
			avgWatts: 0,
			normWatts: undefined,
			execution: undefined,
			xp: undefined,
		});
		expect(tiles.map((tile) => tile.label)).toEqual(['duration']);
		expect(tiles.some((tile) => tile.value === '0')).toBe(false);
	});

	it('keeps an execution of zero: nothing on target is still an answer', () => {
		const labels = recapTiles({ ...full, execution: 0 }).map((t) => t.label);
		expect(labels).toContain('execution');
	});
});

describe('rideFigures', () => {
	const ride = { seconds: 2835, kj: 566, avgWatts: 200, normWatts: 220 };
	const labels = (tiles: { label: string }[]) => tiles.map((t) => t.label);

	it('leads with how much was on target, the length and average beside it', () => {
		const { lead, beside, rest } = rideFigures({
			...ride,
			execution: 0.734,
			xp: 602,
			avgHr: 150,
		});
		expect(lead).toEqual({ label: 'on target', value: '73', unit: '%' });
		expect(labels(beside)).toEqual(['duration', 'average']);
		expect(labels(rest)).toEqual([
			'work',
			'normalised',
			'earned',
			'heart rate',
		]);
	});

	it('leads with the heart on a ride that held it, and says a cadence kept', () => {
		const { lead, rest } = rideFigures({
			...ride,
			onCadence: 0.5,
			onHeart: 0.812,
		});
		expect(lead).toEqual({
			label: 'heart rate on target',
			value: '81',
			unit: '%',
		});
		expect(labels(rest)).toContain('cadence on target');
	});

	it('leads with the length of a ride that was not scored, and says it once', () => {
		const { lead, beside, rest } = rideFigures(ride);
		expect(lead?.label).toBe('duration');
		expect(labels([...beside, ...rest])).toEqual([
			'average',
			'work',
			'normalised',
		]);
	});
});

describe('recapEyebrow (#3686)', () => {
	const saturday = new Date(2026, 9, 3, 18, 0);
	const weekday = saturday.toLocaleDateString(undefined, { weekday: 'long' });

	it('says Solo on a ride alone', () => {
		expect(recapEyebrow(saturday, 'Workout')).toBe(
			`${weekday} · Workout · Solo`,
		);
	});

	it('names the crew a session rode with', () => {
		expect(recapEyebrow(saturday, 'Bunch ride', 'Hill Rats')).toBe(
			`${weekday} · Bunch ride · Hill Rats`,
		);
	});
});

describe('rideKind (#3687)', () => {
	it('names a ride by the mode it was saved with', () => {
		expect(rideKind({ rideMode: 'free', distanceM: 12000 })).toBe('Free ride');
		expect(rideKind({ rideMode: 'workout', distanceM: 12000 })).toBe('Workout');
		expect(rideKind({ rideMode: 'game', inSession: true })).toBe('Game');
		expect(rideKind({ rideMode: 'race', inSession: true })).toBe('Race');
	});

	it('calls a session on a road a bunch ride, as the closing card does', () => {
		expect(
			rideKind({ rideMode: 'workout', inSession: true, distanceM: 12000 }),
		).toBe('Bunch ride');
		expect(rideKind({ rideMode: 'workout', inSession: true })).toBe('Workout');
	});

	it('reads a ride older than its mode as a workout', () => {
		expect(rideKind({})).toBe('Workout');
	});
});
