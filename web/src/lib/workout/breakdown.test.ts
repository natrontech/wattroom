import { describe, expect, it } from 'vitest';
import { breakdown } from './breakdown';
import { byId } from './library';

describe('breakdown', () => {
	it('says each step in the rider’s watts, and a repeat once', () => {
		const lines = breakdown(byId('sweet-spot-over-unders')!.workout, 200);
		expect(lines).toEqual([
			{
				zone: 2,
				label: 'Warm-up',
				length: '10 min',
				target: '90–140 W',
				bands: [],
			},
			{
				times: 3,
				lines: [
					{
						times: 4,
						lines: [
							{
								zone: 3,
								label: 'Tempo',
								length: '2 min',
								target: '176 W',
								bands: ['85–95 rpm'],
							},
							{
								zone: 4,
								label: 'Threshold',
								length: '1 min',
								target: '200 W',
								bands: ['85–95 rpm'],
							},
						],
					},
					{
						zone: 1,
						label: 'Active recovery',
						length: '5 min',
						target: '110 W',
						bands: [],
					},
				],
			},
			{
				zone: 1,
				label: 'Cool-down',
				length: '5 min',
				target: '120–80 W',
				bands: [],
			},
		]);
	});

	it('asks a sprint for no watts, and a heart-rate hold for its bpm', () => {
		const sprint = breakdown(byId('sprints-30')!.workout, 200)[1];
		expect(sprint).toMatchObject({
			times: 5,
			lines: [{ label: 'Sprint', target: '', length: '15 s', zone: 7 }, {}],
		});
		const held = breakdown(byId('heart-zone-2-60', 170)!.workout, 200)[1];
		expect(held).toMatchObject({ target: expect.stringMatching(/bpm$/) });
	});

	it('shows a heart band that is not held beside the watts', () => {
		const [line] = breakdown(
			{
				name: 'x',
				steps: [{ type: 'steady', seconds: 600, watts: 150, hrHigh: 145 }],
			},
			200,
		);
		expect(line).toMatchObject({ target: '150 W', bands: ['under 145 bpm'] });
	});
});
