import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { Road } from '#lib/road/road.ts';
import { toRoute } from '#lib/road/route.ts';
import { readPlace } from './data';

/**
 * The made-up country of the server's tests (server/internal/geo/geotest), as
 * the server sends it: a road with a bridge, a hamlet, a wood, a river and a
 * lake (`go test ./internal/geo -run TestAPlaceStands -update` writes it).
 */
const bytes = gunzipSync(
	readFileSync(
		join(
			import.meta.dirname,
			'../../../../../server/internal/protocol/testdata/place-golden.bin.gz',
		),
	),
);
export const goldenPlace = readPlace(new Uint8Array(bytes).buffer);

/** geotest.RoadZ: how far south of the country's middle the road runs, `x` metres east of it. */
export const roadZ = (x: number) => 250 * Math.sin(x / 900);

/** The ride down that road (geotest.Route): up to 4 m off it, its heights 12 m out. */
export const goldenRoad: Road = (() => {
	const perLat = 40_075_016.686 / 360;
	const points = Array.from({ length: 1001 }, (_, i) => {
		const x = -5000 + i * 10;
		const z = roadZ(x);
		const hill = Math.hypot(x - 600, z + 1900) / 900;
		return {
			lat: 10 - (z + 4 * Math.sin(x / 130)) / perLat,
			lon: -40 + x / (perLat * Math.cos((10 * Math.PI) / 180)),
			ele: 400 + 0.01 * x + 160 * Math.exp(-hill * hill) + 12,
		};
	});
	// The server measures a road on its own globe.
	return { ...toRoute(points).road, length: goldenPlace.roadM };
})();
