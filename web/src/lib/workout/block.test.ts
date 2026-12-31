import { describe, expect, it } from 'vitest';
import {
	bandHits,
	blockWords,
	cadenceBand,
	describeBlock,
	hudBlock,
	leadIn,
	ridesTheRoad,
} from './block';
import { flatten, targetAt } from './engine';
import type { Segment, Workout, WorkoutStep } from './types';

// A trimmed rider is told the watts the trainer will hold (#2835): the
// target is the prescribed fraction × their bias (docs/SPEC.md), and the
// next block read the prescribed number beside a biased current one.
describe('describeBlock under a trim', () => {
	const workout: Workout = {
		name: 'Two',
		author: 'test',
		steps: [
			{ type: 'steady', seconds: 60, target: 0.6 },
			{ type: 'steady', seconds: 60, target: 1.0 },
			{ type: 'steady', seconds: 60, watts: 300 },
		],
	};
	const segments = flatten(workout);
	const ftp = 250;

	it('says the next block as the trainer will hold it', () => {
		for (const bias of [0.9, 1, 1.1]) {
			const now = targetAt(segments, ftp, 10, { bias });
			const next = targetAt(segments, ftp, 70, { bias });
			const block = describeBlock(now, segments, workout, ftp);
			expect(block.watts).toBe(now.targetWatts);
			expect(block.next?.watts).toBe(next.targetWatts);
		}
	});

	it('says how much of the block is behind the rider', () => {
		const at = (t: number) =>
			describeBlock(targetAt(segments, ftp, t), segments, workout, ftp).done;
		expect(at(60)).toBe(0);
		expect(at(75)).toBe(0.25);
	});

	it('sends the HUD the block, what is left of it and what comes', () => {
		const block = describeBlock(
			targetAt(segments, ftp, 75),
			segments,
			workout,
			ftp,
		);
		expect(hudBlock(block)).toEqual({
			label: block.label,
			left: block.secondsLeft,
			done: 0.25,
			// How long first: a narrow HUD cuts the name, never the length.
			next: `1 min · ${block.next!.watts} W · ${block.next!.label}`,
		});
		expect(hudBlock({ ...block, next: null })?.next).toBeUndefined();
		expect(hudBlock(null)).toBeUndefined();
	});

	it('trims a block given in absolute watts too, as targetAt does', () => {
		const now = targetAt(segments, ftp, 70, { bias: 0.9 });
		expect(describeBlock(now, segments, workout, ftp).next?.watts).toBe(270);
	});

	// A ramp test's 220 W step read "Active recovery" at any FTP.
	it('names a block in absolute watts by the zone those watts are in', () => {
		const at = (ftp: number) =>
			describeBlock(targetAt(segments, ftp, 70), segments, workout, ftp).next
				?.label;
		expect(at(300)).toBe('Threshold');
		expect(at(600)).toBe('Active recovery');
	});
});

// Slot 1 (#3090): the target with its band, where you are in a repeat, and
// for a few seconds after a block, how that block went.
describe('describeBlock for slot 1', () => {
	const workout: Workout = {
		name: 'Reps',
		author: 'test',
		steps: [
			{ type: 'steady', seconds: 60, target: 0.5 },
			{
				type: 'repeat',
				times: 3,
				steps: [
					{ type: 'steady', seconds: 60, target: 1.0 },
					{ type: 'steady', seconds: 30, target: 0.5 },
				],
			},
		],
	};
	const segments = flatten(workout);
	const ftp = 200;
	const at = (t: number, trace: { t: number; w: number }[] = []) =>
		describeBlock(targetAt(segments, ftp, t), segments, workout, ftp, trace);

	it('carries how the trainer rides the block, ERG unless told (#3485)', () => {
		expect(at(70).trainer).toEqual({ kind: 'erg' });
		const info = targetAt(segments, ftp, 70);
		expect(
			describeBlock(info, segments, workout, ftp, [], { kind: 'scenery' })
				.trainer,
		).toEqual({ kind: 'scenery' });
		expect(
			describeBlock(info, segments, workout, ftp, [], {
				kind: 'road',
				grade: 8.9,
				felt: 4.5,
			}).trainer,
		).toEqual({ kind: 'road', grade: 8.9, felt: 4.5 });
	});

	it('gives the target its tolerance band', () => {
		const block = at(70);
		expect(block.watts).toBe(200);
		expect(block.band).toEqual({ low: 190, high: 210 });
	});

	it('counts the passes of a repeated step, and none outside a repeat', () => {
		expect(at(10).rep).toBeUndefined();
		expect(at(70).rep).toEqual({ index: 1, count: 3 });
		expect(at(60 + 90 + 10).rep).toEqual({ index: 2, count: 3 });
		expect(at(60 + 90 * 2 + 70).rep).toEqual({ index: 3, count: 3 });
	});

	it('says how the last block went, for its first seconds only', () => {
		// The warm-up held 100 W for 60 s, the last 15 of them at 150.
		const trace = Array.from({ length: 60 }, (_, t) => ({
			t,
			w: t < 45 ? 100 : 150,
		}));
		expect(at(62, trace).last).toEqual({ watts: 113, onTarget: 75 });
		expect(at(60 + 6, trace).last).toBeNull();
		expect(at(62).last).toBeNull();
	});
});

it('describes road steps as unscored SIM blocks, including the previous and next blocks', () => {
	const workout: Workout = {
		name: 'Road steps',
		steps: [
			{ type: 'road', seconds: 10 },
			{ type: 'steady', seconds: 10, target: 0.7 },
			{ type: 'road', seconds: 10 },
		],
	};
	const segments = flatten(workout);
	const road = describeBlock(
		targetAt(segments, 250, 0),
		segments,
		workout,
		250,
	);
	expect(road.label).toBe('Road');
	expect(road.trainer.kind).toBe('road');
	expect(road.band).toBeNull();
	const next = describeBlock(
		targetAt(segments, 250, 11),
		segments,
		workout,
		250,
		[{ t: 5, w: 200 }],
	);
	expect(next.last).toBeNull();
	expect(next.next).toEqual({ label: 'Road', watts: 0, seconds: 10 });
});

// #4159: each block on the ride's graph says its target and its length, the
// target trimmed as slot 1's is, a ramp's from both ends.
describe('cadenceBand', () => {
	const side = (rpm: number, low?: number, high?: number) => {
		const band = cadenceBand({ cadenceLow: low, cadenceHigh: high }, rpm);
		return band && [band.side, band.inBand];
	};
	it('says which way back into the band', () => {
		expect(side(84, 85, 95)).toEqual([-1, false]);
		expect(side(85, 85, 95)).toEqual([0, true]);
		expect(side(96, 85, 95)).toEqual([1, false]);
		expect(side(70, undefined, 60)).toEqual([1, false]);
	});
	it('blames nobody while nothing is measured, and is absent without a band', () => {
		expect(side(0, 85, 95)).toEqual([0, false]);
		expect(side(90)).toBeNull();
	});
});

describe('blockWords', () => {
	const seg = (s: Partial<Segment>): Segment => ({
		kind: 'steady',
		startSeconds: 0,
		seconds: 600,
		stepPath: [0],
		...s,
	});
	it('reads a steady block, a ramp, absolute watts, a sprint and a road block', () => {
		const at = (s: Partial<Segment>) => blockWords(seg(s), 250);
		expect(at({ fromFraction: 0.6, toFraction: 0.6 })).toEqual([
			'150 W',
			'10 min',
		]);
		expect(
			at({ kind: 'ramp', fromFraction: 0.4, toFraction: 0.8, seconds: 300 }),
		).toEqual(['100–200 W', '5 min']);
		expect(at({ watts: 300, seconds: 45 })).toEqual(['300 W', '45 s']);
		expect(at({ kind: 'sprint', seconds: 15 })).toEqual(['Sprint', '15 s']);
		expect(at({ kind: 'road' })).toEqual(['Road', '10 min']);
	});
	it('says a length to the second, and the cadence or heart rate asked for', () => {
		const at = (s: Partial<Segment>) =>
			blockWords(seg({ fromFraction: 0.6, toFraction: 0.6, ...s }), 250);
		expect(at({ seconds: 285 })).toEqual(['150 W', '4:45 min']);
		expect(at({ cadenceLow: 85, cadenceHigh: 95 })[2]).toBe('85–95 rpm');
		expect(at({ hrLow: 120, hrHigh: 140, hrHold: true })[0]).toBe(
			'120–140 bpm',
		);
	});
	it('trims the target by the bias, as slot 1 does', () => {
		const steady = seg({ fromFraction: 0.6, toFraction: 0.6 });
		expect(blockWords(steady, 250, 0.85)[0]).toBe('128 W');
	});
});

// A workout ridden on a road (#4426): the grade, the climb line and the climb
// cues are for a rider the road drives, never for one an ERG block holds.
describe('ridesTheRoad', () => {
	it('is the road with no block, or in a block the trainer rides in SIM', () => {
		expect(ridesTheRoad(null)).toBe(true);
		expect(ridesTheRoad({ trainer: { kind: 'road', grade: 4, felt: 2 } })).toBe(
			true,
		);
	});

	it('is not in ERG, on a road or off one', () => {
		expect(ridesTheRoad({ trainer: { kind: 'erg' } })).toBe(false);
		expect(ridesTheRoad({ trainer: { kind: 'scenery' } })).toBe(false);
	});
});

// The 3-2-1 before a harder block (docs/spec/workouts.md).
describe('leadIn', () => {
	const steady = (seconds: number, target: number): WorkoutStep => ({
		type: 'steady',
		seconds,
		target,
	});
	/** What `left` seconds before the end of the first block says. */
	const before = (
		steps: WorkoutStep[],
		left = 3,
		{ byMetre = false, unscored = false, ftp = 200 } = {},
	) => {
		const workout: Workout = { name: 'Lead-in', steps, unscored };
		const segments = flatten(workout);
		const info = targetAt(segments, ftp, segments[0].seconds - left);
		return leadIn({ ...info, byMetre }, segments, workout, ftp);
	};

	it('counts the last three seconds, and nothing before them', () => {
		const steps = [steady(60, 0.5), steady(60, 1)];
		expect([60, 4, 3, 2, 1].map((left) => before(steps, left))).toEqual([
			0, 0, 3, 2, 1,
		]);
	});

	it('counts in a rise of 15 % of FTP or more, and no smaller one', () => {
		expect(before([steady(60, 0.7), steady(60, 0.85)])).toBe(3);
		expect(before([steady(60, 0.7), steady(60, 0.84)])).toBe(0);
		expect(before([steady(60, 1), steady(60, 0.5)])).toBe(0);
	});

	it('reads a ramp where it meets the next block, and absolute watts by FTP', () => {
		const warmup: WorkoutStep = {
			type: 'warmup',
			seconds: 60,
			from: 0.4,
			to: 0.8,
		};
		expect(before([warmup, steady(60, 0.9)])).toBe(0);
		expect(before([warmup, steady(60, 0.95)])).toBe(3);
		const watts: WorkoutStep = { type: 'steady', seconds: 60, watts: 200 };
		expect(before([steady(60, 0.8), watts])).toBe(3);
		expect(before([steady(60, 0.8), watts], 3, { ftp: 250 })).toBe(0);
	});

	it('stays quiet out of a block shorter than 20 s, as 15/15s are', () => {
		expect(before([steady(19, 0.5), steady(60, 1)])).toBe(0);
		expect(before([steady(20, 0.5), steady(60, 1)])).toBe(3);
	});

	it('leaves sprints, road blocks, the ramp test and a road that ends blocks alone', () => {
		const sprint: WorkoutStep = { type: 'sprint', seconds: 30 };
		const road: WorkoutStep = { type: 'road', seconds: 60 };
		expect(before([steady(60, 0.5), sprint])).toBe(0);
		expect(before([sprint, steady(60, 1)])).toBe(0);
		expect(before([steady(60, 0.5), road])).toBe(0);
		expect(before([road, steady(60, 1)])).toBe(0);
		const harder = [steady(60, 0.5), steady(60, 1)];
		expect(before(harder, 3, { unscored: true })).toBe(0);
		expect(before(harder, 3, { byMetre: true })).toBe(0);
		expect(before([steady(60, 0.5)])).toBe(0);
	});
});

describe('bandHits', () => {
	const block = { cadenceLow: 85, cadenceHigh: 95, hrHigh: 140 };
	it('says in or out for each band asked, and nothing where none is measured', () => {
		expect(bandHits(block, 90, 150)).toEqual({
			inCadence: true,
			inHeart: false,
		});
		expect(bandHits(block, 0, 0)).toEqual({});
		expect(bandHits({}, 90, 150)).toEqual({});
	});
});
