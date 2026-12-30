import { describe, expect, it } from 'vitest';
import { splitTrace } from '#lib/components/trace.ts';
import { zoneOfSegment } from '#lib/components/zones.ts';
import type { RideTraceSample } from './detail';
import { bodyNumbers, graphTop, minuteTicks, traceOf } from './trace-of';

const BLOCKS = [
	{ s: 0, n: 60, f: 100, t: 150 },
	{ s: 60, n: 10, f: 0, t: 0 },
	{ s: 70, n: 60, f: 200, t: 200 },
];

/** Seconds of the workout ridden at `watts`, one sample each. */
const ridden = (from: number, to: number, watts = 200): RideTraceSample[] =>
	Array.from({ length: to - from }, (_, i) => ({
		watts,
		clock: from + i,
	}));

describe('traceOf', () => {
	it('turns the blocks into segments, and leaves out one that asks for no watts', () => {
		const { segments, total } = traceOf({
			samples: ridden(0, 40),
			blocks: BLOCKS,
			ftp: 250,
		});
		expect(segments).toEqual([
			{
				kind: 'ramp',
				startSeconds: 0,
				seconds: 60,
				fromFraction: 0.4,
				toFraction: 0.6,
				stepPath: [0],
			},
			{
				kind: 'steady',
				startSeconds: 70,
				seconds: 60,
				watts: 200,
				stepPath: [2],
			},
		]);
		// Ended early: the rest of the workout still shows.
		expect(total).toBe(130);
	});

	it('keeps a block at the top of its zone in that zone', () => {
		// 55, 75 and 105 % of 250 W are all half watts, as the server stores them.
		const zones = [0.55, 0.75, 1.05].map((fraction) => {
			const watts = fraction * 250;
			const { segments } = traceOf({
				samples: ridden(0, 60),
				blocks: [{ s: 0, n: 60, f: watts, t: watts }],
				ftp: 250,
			});
			return zoneOfSegment(segments[0], 250);
		});
		expect(zones).toEqual([1, 2, 4]);
	});

	it('takes no room for a pause, so what follows stays under its block', () => {
		const pause = Array.from({ length: 300 }, () => ({ watts: 0, clock: 39 }));
		const { trace, total } = traceOf({
			samples: [...ridden(0, 40), ...pause, ...ridden(40, 130)],
			blocks: BLOCKS,
			ftp: 250,
		});
		expect(total).toBe(130);
		expect(trace).toHaveLength(130);
		expect(trace[100].t).toBe(100);
		expect(splitTrace(trace)).toHaveLength(1);
	});

	it('leaves a gap where the rider skipped ahead', () => {
		const { trace } = traceOf({
			samples: [...ridden(0, 20), ...ridden(70, 130)],
			blocks: BLOCKS,
			ftp: 250,
		});
		const runs = splitTrace(trace);
		expect(runs.map((run) => [run[0].t, run[run.length - 1].t])).toEqual([
			[0, 19],
			[70, 129],
		]);
	});

	it('starts a late joiner at the second they joined', () => {
		const { trace, total } = traceOf({
			samples: ridden(70, 100),
			blocks: BLOCKS,
			ftp: 250,
		});
		expect(trace[0].t).toBe(70);
		expect(total).toBe(130);
	});

	it('runs second by second where the ride stamped no clock', () => {
		const samples = Array.from({ length: 90 }, () => ({ watts: 200 }));
		const { trace } = traceOf({ samples, blocks: BLOCKS, ftp: 250 });
		expect([trace[0].t, trace[89].t]).toEqual([0, 89]);
	});

	it('runs second by second where the ride has no blocks to line up with', () => {
		const { segments, trace, total } = traceOf({
			samples: ridden(600, 720),
			ftp: 250,
		});
		expect(segments).toEqual([]);
		expect(trace[0].t).toBe(0);
		expect(total).toBe(120);
	});

	it('raises its top only for a workout that asks past 1.5 of FTP', () => {
		const at = (watts: number) =>
			traceOf({
				samples: ridden(0, 60),
				blocks: [{ s: 0, n: 60, f: watts, t: watts }],
				ftp: 200,
			}).ceiling;
		expect(at(300)).toBe(1.5);
		expect(at(500)).toBe(2.5);
	});

	it('survives a ride with no samples', () => {
		expect(traceOf({ samples: [], ftp: 200 })).toMatchObject({
			trace: [],
			total: 0,
		});
	});
});

describe('graphTop', () => {
	const top = (watts: number, asked: number, hr?: number) =>
		graphTop(
			traceOf({
				samples: Array.from({ length: 60 }, () => ({ watts, hr })),
				blocks: [{ s: 0, n: 60, f: asked, t: asked }],
				ftp: 200,
			}),
			200,
			160,
		);

	it('goes a little past FTP for an easy ride, and over whatever stands higher', () => {
		expect(top(100, 110)).toBeCloseTo(1.155);
		expect(top(100, 240)).toBeCloseTo(1.26);
		expect(top(260, 110)).toBeCloseTo(1.365);
		// 184 bpm on an LTHR of 160 stands at 1.3 of the graph's FTP line.
		expect(top(100, 110, 184)).toBeCloseTo(1.365);
	});

	it('cuts a sprint at 1.5 of FTP, unless the workout asked for more', () => {
		expect(top(900, 110)).toBe(1.5);
		expect(top(900, 500)).toBe(2.5);
	});
});

describe('minuteTicks', () => {
	it.each([
		[90, [1]],
		[1800, [5, 10, 15, 20, 25, 30]],
		[3600, [10, 20, 30, 40, 50, 60]],
		[5400, [15, 30, 45, 60, 75, 90]],
		[21600, [60, 120, 180, 240, 300, 360]],
		[28800, [120, 240, 360, 480]],
		[86400, [240, 480, 720, 960, 1200, 1440]],
	])('marks %i s at %j', (seconds, ticks) => {
		expect(minuteTicks(seconds)).toEqual(ticks);
	});
});

describe('bodyNumbers', () => {
	it('leaves out the seconds with no reading', () => {
		expect(
			bodyNumbers([
				{ watts: 200, hr: 140, cadence: 90 },
				{ watts: 200, hr: 151, cadence: 80 },
				{ watts: 0, hr: 0, cadence: 0 },
				{ watts: 0 },
			]),
		).toEqual({ avgHr: 146, maxHr: 151, avgCadence: 85 });
	});

	it('says nothing of a ride without a strap or a cadence', () => {
		expect(bodyNumbers([{ watts: 200 }])).toEqual({});
	});
});
