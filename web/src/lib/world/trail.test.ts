// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { switchback, windingRoad } from '#lib/road/fixtures.ts';
import { toRoute } from '#lib/road/route.ts';
import { road } from './geometry';
import { syntheticPoints } from './synthetic';
import { ROAD_W } from './terrain/road-profile';
import { makeTrail } from './trail';

/** Metres between the ribbon's rows, and its vertices in each: left edge, middle, right edge. */
const STEP = 2;
const COLS = 3;
const LANE = 1.2;

it.each([
	['a winding road', toRoute(windingRoad())],
	// Its ends meet on the map, 122 m over each other: no road to lap.
	['a hairpin', { ...toRoute(switchback()), loop: false }],
	['a pass ridden in laps', toRoute(syntheticPoints())],
	[
		'a road ridden in laps whose ends lie apart',
		{ ...toRoute(windingRoad()), loop: true },
	],
])(
	'lies a hair above the asphalt as it is drawn, from the start line on, on %s',
	(_, route) => {
		// Drawn as the road it is, whether the ride laps it or not (compose.ts).
		const ribbon = road({ ...route, loop: false }).getAttribute('position');
		const trail = makeTrail('#fff');
		const line = trail.mesh.geometry.getAttribute('position');
		let low = Infinity;
		let high = -Infinity;
		for (const lap of route.loop ? [0, 1] : [0])
			for (let r = 0; r * STEP < route.length - STEP; r++)
				for (const lane of [-LANE, LANE]) {
					trail.follow(route, lap * route.length + r * STEP, lane);
					const middle = ribbon.getY(r * COLS + 1);
					const edge = ribbon.getY(r * COLS + (lane > 0 ? 0 : 2));
					const asphalt = middle + ((edge - middle) * LANE) / (ROAD_W / 2);
					low = Math.min(low, line.getY(0) - asphalt);
					high = Math.max(high, line.getY(0) - asphalt);
				}
		expect(low).toBeGreaterThan(0.02);
		expect(high).toBeLessThan(0.04);
	},
);
