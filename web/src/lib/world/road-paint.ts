// What is painted on the road lies on it as it is drawn: every corner a hair
// above the asphalt, up the grade, banked and round the bend.
import * as THREE from 'three';
import { lastMetre } from '#lib/road/along.ts';
import type { Route } from '#lib/road/route.ts';
import { surfaceOf } from './road-surface';
import { ringOf } from './terrain/road-profile';

/** Metres between the drawn road's rows (geometry.ts road). */
const ROW_M = 2;

/** The road as it is drawn: round only where it goes round, whether the ride laps it or not (ribbonRows). */
export const asDrawn = (route: Route): Route => ({
	...route,
	loop: ringOf(route),
});

/**
 * Lays `mesh` on `road` (asDrawn), its origin at metre `m` and `left` of the
 * road's middle. `plane` is its shape before it is laid: x to the road's
 * right, y up the road. So its texture reads the right way up to the riders
 * coming at it. On a road with two ends nothing is laid past them.
 */
export function layPaint(
	mesh: THREE.Mesh,
	plane: THREE.PlaneGeometry,
	road: Route,
	m: number,
	left = 0,
) {
	const surface = surfaceOf(road);
	const L = road.length;
	/** The asphalt as it is drawn, straight from row to row. */
	const drawn = (metre: number, u: number) => {
		const d = road.loop
			? ((metre % L) + L) % L
			: Math.min(Math.max(metre, 0), lastMetre(road));
		const from = Math.floor(d / ROW_M) * ROW_M;
		const to = Math.min(from + ROW_M, L);
		return new THREE.Vector3()
			.copy(surface(from, u))
			.lerp(surface(to, u), (d - from) / (to - from));
	};
	const origin = drawn(m, left);
	const flat = plane.getAttribute('position');
	const corners = mesh.geometry.getAttribute('position');
	for (let i = 0; i < flat.count; i++) {
		const p = drawn(m + flat.getY(i), left - flat.getX(i)).sub(origin);
		corners.setXYZ(i, p.x, p.y, p.z);
	}
	corners.needsUpdate = true;
	mesh.geometry.computeVertexNormals();
	mesh.geometry.computeBoundingSphere();
	mesh.position.set(origin.x, origin.y + 0.03, origin.z);
}
