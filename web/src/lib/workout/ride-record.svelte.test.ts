import { describe, expect, it } from 'vitest';
import { MaxBridgedGap } from '#lib/protocol.ts';
import { createRideRecord } from './ride-record.svelte';

type Reading = { watts: number; cadence: number; heartRate?: number };
const STEADY: Reading = { watts: 200, cadence: 90, heartRate: 140 };

/** One second ridden at the wall second `at`, the workout clock with it. */
function ridden(
	reading: Reading = STEADY,
	{ at = 0, bias = 1, released = false } = {},
) {
	const record = createRideRecord(200);
	record.add(at * 1000, at, reading, bias, released);
	return record;
}
/** The silence closed by a reading at wall second `at`, workout second `clock`. */
const bridge = (
	record: ReturnType<typeof createRideRecord>,
	at: number,
	reading: Reading = STEADY,
	{ clock = at, released = false } = {},
) => record.bridge(at * 1000, clock, reading, released);

describe('the seconds a trainer left unheard (#4316)', () => {
	it('draws a straight line between the two readings it has', () => {
		const record = ridden({ watts: 100, cadence: 80, heartRate: 120 });
		const drawn = bridge(record, 4, {
			watts: 200,
			cadence: 92,
			heartRate: 128,
		});
		expect(drawn.map((s) => s.watts)).toEqual([125, 150, 175]);
		expect(drawn.map((s) => s.cadence)).toEqual([83, 86, 89]);
		expect(drawn.map((s) => s.heartRate)).toEqual([122, 124, 126]);
		expect(drawn.map((s) => [s.second, s.clock])).toEqual([
			[1, 1],
			[2, 2],
			[3, 3],
		]);
		expect(record.recording.slice(1)).toEqual(drawn);
		expect(record.trace).toHaveLength(4);
	});

	it('keeps them out of the score, at the trim they were ridden with', () => {
		const [drawn] = bridge(ridden(STEADY, { bias: 0.95 }), 2);
		expect(drawn).toMatchObject({ released: true, bias: 0.95 });
	});

	it('invents no cadence and no heart rate where one end has none', () => {
		const bare = { watts: 200, cadence: 0 };
		for (const [from, to] of [
			[STEADY, bare],
			[bare, STEADY],
		])
			expect(bridge(ridden(from), 2, to)[0]).toMatchObject({
				watts: 200,
				cadence: 0,
				heartRate: 0,
			});
	});

	it('never runs ahead of the workout clock, which may be a second short', () => {
		const drawn = bridge(ridden(), 3, STEADY, { clock: 2 });
		expect(drawn.map((s) => s.clock)).toEqual([1, 2]);
		const short = bridge(ridden(), 2, STEADY, { clock: 1 });
		expect(short.map((s) => s.clock)).toEqual([1]);
	});

	it('leaves a stop, a skip and a long silence as they were', () => {
		expect(bridge(ridden(), 1)).toEqual([]);
		expect(bridge(ridden(), MaxBridgedGap + 1)).toHaveLength(MaxBridgedGap);
		expect(bridge(ridden(), MaxBridgedGap + 2)).toEqual([]);
		// The workout stood still, or jumped: a pause or a skip.
		expect(bridge(ridden(), 3, STEADY, { clock: 1 })).toEqual([]);
		expect(bridge(ridden(), 4, STEADY, { clock: 60 })).toEqual([]);
		// The trainer was off the target on either side of it.
		expect(bridge(ridden(STEADY, { released: true }), 2)).toEqual([]);
		expect(bridge(ridden(), 2, STEADY, { released: true })).toEqual([]);
		// Nothing ridden yet to draw a line from.
		expect(bridge(createRideRecord(200), 3)).toEqual([]);
	});
});

describe('the live execution score (docs/SPEC.md)', () => {
	it('is unscored, and reads whole, until a target is asked', () => {
		const record = createRideRecord(200);
		expect([record.scored, record.execution]).toEqual([false, 1]);
	});

	it('weighs a second by what the workout asked of it', () => {
		const record = createRideRecord(200);
		// A minute on target at 200 W, a minute missed at 100 W: two thirds.
		for (let i = 0; i < 60; i++) record.score(200, 200, 1);
		for (let i = 0; i < 60; i++) record.score(0, 100, 1);
		expect(record.scored).toBe(true);
		expect(record.execution).toBeCloseTo(2 / 3);
	});

	it('bands the trimmed target, and weighs the one as written', () => {
		const record = createRideRecord(200);
		// 200 W trimmed to 160 W and held, then 200 W as written and missed:
		// both were asked at 200 W, so they count the same.
		record.score(160, 160, 0.8);
		record.score(0, 200, 1);
		expect(record.execution).toBeCloseTo(0.5);
	});
});
