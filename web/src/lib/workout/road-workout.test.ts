import { describe, expect, it } from 'vitest';
import { packRoad, type Road } from '#lib/road/road.ts';
import { flatten } from './engine';
import {
	bandOf,
	byReference,
	lengthLabel,
	roadOf,
	roadSecond,
	skylineOf,
} from './road-workout';
import type { Workout } from './types';
import { LIMITS } from './validate';

const road: Road = {
	length: 2000,
	heights: Array.from({ length: 101 }, (_, i) => 100 + 0.4 * i),
	turns: Array<number>(100).fill(0),
};
const profile = btoa(String.fromCharCode(...packRoad(road)));
const pinned: Workout = {
	name: 'Road · 2.0 km',
	steps: [
		{ type: 'steady', seconds: 200, target: 0.7 },
		{ type: 'steady', seconds: 300, target: 0.8 },
	],
	road: {
		routeId: '00000000-0000-0000-0000-000000000001',
		fromM: 0,
		toM: 2000,
		stepEndM: [800, 2000],
		profile,
		originM: 0,
		name: 'Test road',
	},
};

describe('a road workout (#3499)', () => {
	it('puts the rider through each block in step with its metres', () => {
		const segments = flatten(pinned);
		const road = pinned.road!;
		const at = (m: number) =>
			roadSecond(segments, { fromM: road.fromM, stepEndM: road.stepEndM! }, m);
		expect(at(0)).toBe(0);
		expect(at(400)).toBe(100); // half of the first block's 800 m
		expect(at(800)).toBe(200); // the second block's first metre
		expect(at(1400)).toBe(350); // half of the second block's 1200 m
		expect(at(2000)).toBe(500); // the end
		expect(at(9999)).toBe(500);
	});

	it('rides a road that came back with its profile, pinned or not (#3594)', () => {
		expect(roadOf(pinned)?.stepEndM).toEqual([800, 2000]);
		// Its name rides with it, for a free ride's slot 1 (#4283).
		expect(roadOf(pinned)?.name).toBe('Test road');
		const { profile: _, ...bare } = pinned.road!;
		expect(roadOf({ ...pinned, road: bare })).toBeNull();
		// Any workout on a route (#3100): ridden, with no pins to end its blocks.
		const unpinned = roadOf({
			...pinned,
			road: { ...pinned.road!, stepEndM: undefined },
		});
		expect(unpinned?.road.length).toBe(2000);
		expect(unpinned?.stepEndM).toBeUndefined();
		expect(roadOf({ name: 'x', steps: [] })).toBeNull();
	});

	it('goes back up by reference only', () => {
		const sent = byReference(pinned);
		expect(sent.road).toEqual({
			routeId: pinned.road!.routeId,
			fromM: 0,
			toM: 2000,
			stepEndM: [800, 2000],
		});
		expect(byReference({ name: 'x', steps: [] })).toEqual({
			name: 'x',
			steps: [],
		});
	});

	it('sends one of WattRoom’s roads up by the id the server names it by (#4248)', () => {
		const onKette = byReference({
			name: 'Sweet spot',
			steps: [],
			road: { routeId: 'kette', fromM: 0, toM: 20_000 },
		});
		expect(onKette.road?.routeId).toBe('7a77b0ad-0007-4000-8000-000000004248');
	});
});

describe('the Skyline on a road workout (#3641)', () => {
	const segments = flatten({
		name: 'three blocks',
		steps: [
			{ type: 'steady', seconds: 300, target: 0.5 },
			{ type: 'steady', seconds: 300, target: 1.0 },
			{ type: 'steady', seconds: 300, target: 0.6 },
		],
	});

	it("lays a pinned road's blocks along it, each in its graph zone", () => {
		expect(bandOf(segments, 100, [800, 1500, 2000], 200)).toEqual([
			{ fromM: 100, toM: 800, zone: 1 },
			{ fromM: 800, toM: 1500, zone: 4 },
			{ fromM: 1500, toM: 2000, zone: 2 },
		]);
	});

	it('has no band where the clock ends the blocks', () => {
		expect(bandOf(segments, 0, undefined, 200)).toEqual([]);
	});

	it('draws the road the dot rides, and nothing off a road', () => {
		expect(skylineOf(null, segments, 200)).toBeNull();
		const view = skylineOf(
			{ road, along: 420, mps: 7, startM: 0, blockEndsM: [800, 1500, 2000] },
			segments,
			200,
		);
		expect(view).toMatchObject({ road, m: 420, mps: 7 });
		expect(view?.band).toHaveLength(3);
	});
});

describe('lengthLabel', () => {
	const routeRide = (withProfile: boolean): Workout => ({
		name: 'Long hill loop',
		steps: [{ type: 'road', seconds: LIMITS.maxSeconds }],
		road: {
			routeId: '00000000-0000-0000-0000-000000000001',
			fromM: 0,
			toM: 2000,
			...(withProfile && { profile, originM: 0 }),
		},
	});

	it("reads a route ride as its road's km and climbing, not the step's ceiling", () => {
		// The test road rises 0.4 m a sample over 100 samples.
		expect(lengthLabel(routeRide(true))).toBe('2.0 km · 40 m');
	});

	it('reads km alone when the road did not come back with it', () => {
		expect(lengthLabel(routeRide(false))).toBe('2.0 km');
	});

	it('reads any other workout, a road workout included, by its clock', () => {
		expect(lengthLabel(pinned)).toBe('8:20');
		expect(
			lengthLabel({
				name: 'A stretch',
				steps: [{ type: 'road', seconds: 600 }],
				road: { routeId: pinned.road!.routeId, fromM: 0, toM: 2000 },
			}),
		).toBe('10:00');
	});
});
