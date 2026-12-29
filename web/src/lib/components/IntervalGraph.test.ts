import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import IntervalGraph from './IntervalGraph.svelte';
import { VIEW } from './graph-edit';

describe('the graph of a ride with no planned end', () => {
	it('draws a race or a game, whose total is 0, over the seconds ridden', () => {
		const { body } = render(IntervalGraph, {
			props: {
				segments: [],
				total: 0,
				elapsed: 60,
				ftp: 200,
				trace: Array.from({ length: 61 }, (_, t) => ({ t, w: 150 + t })),
			},
		});
		expect(body).not.toMatch(/NaN|Infinity/);
		const xs = body
			.match(/<polyline points="([^"]+)"/)![1]
			.split(' ')
			.map((p) => Number(p.split(',')[0]));
		expect(xs[0]).toBe(0);
		expect(xs.at(-1)).toBeCloseTo(VIEW.width);
	});
});
