/**
 * How a real place's streets are drawn (docs/spec/world.md "Real scenery"):
 * streets.ts's surfaces in one batch, a tile of them at a time round the eye.
 * The lines on a main road are painted by the material as the ridden road's
 * are (geometry.ts), a pixel wide at the least, so they never shimmer.
 */
import * as THREE from 'three';
import type { Route } from '#lib/road/route.ts';
import { POOL, type Lights } from '../lights';
import { piecePool } from '../piece-pool';
import { TILE_M, tileCentre, tileKey } from '../props/tiles';
import { ROAD_LIFT, yOf } from '../road-surface';
import type { Style } from '../styles';
import type { World } from '../world';
import { streetsOf, type Laid, type V3 } from './streets';

/** Metres round the eye within which streets are drawn: farther off one is a pixel wide, and the houses beside it hide it. */
const REACH_M = 1100;
/** A tile is let go this much farther out than it is asked for, so an eye that turns back finds it. */
const LEAVE = 1.2;
/** The most of a frame spent laying them as the ride goes on, milliseconds. */
const LAY_MS = 2;
/** A tile's vertices are filled up to one of these sizes, half as many again each, so the batch has a slot for the next tile where the last one lay. */
const sized = (n: number) => {
	let size = 384;
	while (size < n) size = Math.ceil(size / 2) * 3;
	return size;
};

/** A tile's surfaces as the batch takes them. */
function geometryOf({ pos, up, color, lane }: Laid): THREE.BufferGeometry {
	const g = new THREE.BufferGeometry();
	const n = sized(pos.length / 3);
	for (const [name, from] of [
		['position', pos],
		['normal', up],
		['color', color],
		['lane', lane],
	] as const) {
		const array = new Float32Array(3 * n);
		array.set(from);
		// What is left over lies folded up in the first point, no surface at all.
		if (name === 'position')
			for (let i = from.length; i < array.length; i++) array[i] = pos[i % 3];
		g.setAttribute(name, new THREE.BufferAttribute(array, 3));
	}
	return g;
}

/** The centre line's dashes, and a motorway's lines along its edges. */
const LINES = { half: 0.06, dash: 3, every: 9, motorway: 5, in: 0.5 };

function pavingMaterial(line: string, lights: Lights) {
	const m = new THREE.MeshLambertMaterial({ vertexColors: true });
	m.userData.softLight = true;
	// Over the ground it lies on, from any distance.
	m.polygonOffset = true;
	m.polygonOffsetFactor = -2;
	m.polygonOffsetUnits = -8;
	m.onBeforeCompile = (s) => {
		Object.assign(s.uniforms, lights);
		s.uniforms.uLine = { value: new THREE.Color(line) };
		s.vertexShader = s.vertexShader
			.replace(
				'#include <common>',
				'#include <common>\nattribute vec3 lane;\nvarying vec3 vLane;\nvarying vec3 vAt;',
			)
			.replace(
				'#include <begin_vertex>',
				'#include <begin_vertex>\nvLane = lane;\nvAt = (modelMatrix * vec4(transformed, 1.0)).xyz;',
			);
		s.fragmentShader = s.fragmentShader
			.replace(
				'#include <common>',
				`#include <common>
				varying vec3 vLane;
				varying vec3 vAt;
				uniform vec3 uLine;
				${POOL}
				float paint(float d, float h, float fw) {
					float w = max(h, 0.5 * fw);
					return (1.0 - smoothstep(w - 0.5 * fw, w + 0.5 * fw, d)) * h / w;
				}`,
			)
			.replace(
				'#include <color_fragment>',
				`#include <color_fragment>
				float fw = max(fwidth(vLane.x), 1e-4), fs = max(fwidth(vLane.y), 1e-4);
				if (vLane.z > 0.5) {
					float along = abs(mod(vLane.y, ${LINES.every.toFixed(1)}) - ${(LINES.every / 2).toFixed(1)});
					float dash = mix(paint(along, ${(LINES.dash / 2).toFixed(1)}, fs), ${(LINES.dash / LINES.every).toFixed(2)}, smoothstep(0.15, 0.5, fs / ${LINES.every.toFixed(1)}));
					float line = paint(abs(vLane.x), ${LINES.half.toFixed(3)}, fw) * dash;
					if (vLane.z > ${LINES.motorway.toFixed(1)}) line = max(line, paint(abs(abs(vLane.x) - vLane.z + ${LINES.in.toFixed(1)}), ${LINES.half.toFixed(3)}, fw));
					diffuseColor.rgb = mix(diffuseColor.rgb, uLine, line);
				}`,
			)
			.replace(
				'#include <opaque_fragment>',
				`outgoingLight = mix(outgoingLight, uAmber, lampPool(vAt) / 3.0);
				#include <opaque_fragment>`,
			)
			.replace(
				'#include <dithering_fragment>',
				`#include <dithering_fragment>
				#ifdef PIXEL_RAMP
					if (uDiorama > 0.5) gl_FragColor.a = 0.5; // the land, for the ink pass (diorama.ts)
				#endif`,
			);
	};
	m.customProgramCacheKey = () => `paving-${line}`;
	return m;
}

/** Colour `a`, `t` of the way to `b`. */
const mixed = (a: string, b: string, t: number) =>
	new THREE.Color(a).lerp(new THREE.Color(b), t).toArray() as V3;

/** A real place's streets, following the eye. */
export function paving(
	route: Route,
	world: World,
	town: NonNullable<World['town']>,
	style: Style,
	lights: Lights,
) {
	const { road, props } = style;
	const streets = streetsOf({
		streets: town.streets,
		mouths: town.mouths,
		heightAt: world.heightAt,
		waterAt: world.waterAt,
		channelAt: world.channelAt,
		nearest: town.nearest,
		surfaceAt: world.roadSurfaceAt,
		road: town.road,
		level: world.level,
		yOf: (ele) => yOf(route, ele),
		ribbon: ROAD_LIFT,
		colors: {
			asphalt: mixed(road.asphalt, road.asphalt, 0),
			// Older asphalt, paler; a farm track's gravel, worn into its field.
			lane: mixed(road.asphalt, road.shoulder ?? road.verge, 0.25),
			track: mixed(road.shoulder ?? road.asphalt, road.verge, 0.2),
			stone: mixed(props.stone, props.wall, 0.35),
			earth: mixed(road.verge, road.verge, 0),
		},
	});
	const pool = piecePool(pavingMaterial(road.line, lights), {
		pieces: 96,
		vertices: 400_000,
		indices: 0,
	});
	/** Every tile looked at, whether it has a street or none, by its middle. */
	const drawn = new Map<string, [number, number]>();
	let here = '';
	let wanted: [number, number][] = [];
	/** The tile being laid. */
	let laying: { id: string; steps: ReturnType<typeof streets.tile> } | null =
		null;
	return {
		mesh: pool.mesh,
		/** Brings the streets to where the eye is: all in reach when `whole`, else for LAY_MS a call, nearest first. */
		update(eye: THREE.Vector3, whole: boolean) {
			const at = `${Math.floor(eye.x / (TILE_M / 2))}:${Math.floor(eye.z / (TILE_M / 2))}`;
			if (at !== here) {
				here = at;
				for (const [id, [x, z]] of drawn)
					if (Math.hypot(x - eye.x, z - eye.z) > REACH_M * LEAVE) {
						pool.drop(id);
						drawn.delete(id);
					}
				wanted = world
					.tilesWithin(eye.x, eye.z, REACH_M)
					.filter(([ti, tj]) => !drawn.has(tileKey(ti, tj)));
			}
			const until = performance.now() + (whole ? Infinity : LAY_MS);
			while (performance.now() < until) {
				if (!laying) {
					const next = wanted.shift();
					if (!next) return;
					const id = tileKey(...next);
					drawn.set(id, tileCentre(...next));
					laying = { id, steps: streets.tile(...next) };
				}
				const step = laying.steps.next();
				if (!step.done) continue;
				if (step.value.pos.length > 0)
					pool.add(laying.id, geometryOf(step.value));
				laying = null;
			}
		},
		filling: () => laying !== null || wanted.length > 0,
	};
}
