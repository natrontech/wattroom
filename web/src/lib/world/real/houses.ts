/**
 * How a real place's houses are drawn (docs/spec/world.md "Real scenery"):
 * a handful of low-poly bodies, one metre wide, long and high to the eaves,
 * each sized to the house the map has. What a metre decides — how many
 * windows a wall takes, how tall a storey is, where the plaster ends and the
 * timber starts — is painted on by the material, in metres, so a wide house
 * has more windows and never wider ones, and a town of thousands is a few
 * dozen triangles a house in one draw.
 */
import * as THREE from 'three';
import type { Lights } from '../lights';
import { ON } from '../lights';
import { flat, type Sight } from '../materials';
import { box, merge, tint } from '../model';
import type { PropColors } from '../styles';
import type { Stand } from './town';

/** The bodies a house is drawn with. */
export const BODIES = [
	'real:home',
	'real:hip',
	'real:timber',
	'real:block',
	'real:old',
	'real:works',
	'real:stall',
	'real:hutch',
] as const;
export type Body = (typeof BODIES)[number];

/** What a face of a body is, for the material: as its colours have it, a wall, a wall with the door in it, or a roof. */
const PLAIN = 0;
const WALL = 1;
const DOOR = 2;
const ROOF = 3;
/** How a body's walls are finished: none, a home's shuttered windows, a block's wide ones, a hall's strip under its roof, a stall's boards. A roof's: pitched tiles or flat. */
const BARE = 0;
const HOME = 1;
const BLOCK = 2;
const WORKS = 3;
const STALL = 4;
const TIMBER = 5;
const TILES = 0;
const FLAT = 1;

/** A roof's ridge over its eaves, as a share of the eaves' height: the map's own heights are split so (server/internal/geo/houses.go). */
const RISE = 0.47;
/** How far a body reaches into the ground under its floor, in eaves' heights. */
const SUNK = 1;

/** Marks every vertex of `g` with the face it is, the way its wall runs (0 along the ridge, 1 across it) and its finish. */
function face(
	g: THREE.BufferGeometry,
	part: number,
	way = 0,
	finish = 0,
): THREE.BufferGeometry {
	const n = g.attributes.position.count;
	const v = new Float32Array(3 * n);
	for (let i = 0; i < n; i++) v.set([part, way, finish], 3 * i);
	return g.setAttribute('face', new THREE.BufferAttribute(v, 3));
}

/** Flat faces from their corners, each listed round as seen from outside. */
function faces(
	polygons: readonly (readonly [number, number, number][])[],
): THREE.BufferGeometry {
	const pos: number[] = [];
	for (const p of polygons)
		for (let k = 1; k + 1 < p.length; k++)
			pos.push(...p[0], ...p[k], ...p[k + 1]);
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.computeVertexNormals();
	return tint(g, '#fff');
}

/** Four walls from under the ground to the eaves, `gable` up to the ridge at either end. */
function walls(finish: number, gable: number): THREE.BufferGeometry[] {
	const [a, lo] = [0.5, -SUNK];
	const side = (s: number): [number, number, number][] => [
		[s * a, lo, s * a],
		[s * a, lo, -s * a],
		[s * a, 1, -s * a],
		[s * a, 1, s * a],
	];
	const end = (s: number): [number, number, number][] => [
		[-s * a, lo, s * a],
		[s * a, lo, s * a],
		[s * a, 1, s * a],
		...(gable > 0
			? ([[0, 1 + gable, s * a]] as [number, number, number][])
			: []),
		[-s * a, 1, s * a],
	];
	return [
		face(faces([side(1)]), DOOR, 0, finish),
		face(faces([side(-1)]), WALL, 0, finish),
		face(faces([end(1)]), DOOR, 1, finish),
		face(faces([end(-1)]), WALL, 1, finish),
	];
}

/** A pitched roof, out past the walls by `out` across and `over` along; `thick`, with its edge and its underside. `hip`: how much of its length the ridge keeps, 1 a gable's. */
function pitched(
	out: number,
	over: number,
	thick: number,
	hip = 1,
): THREE.BufferGeometry {
	const a = 0.5 + out;
	const b = 0.5 + over;
	const r = b * hip;
	const low = 1 - (out / 0.5) * RISE + thick;
	const top = 1 + RISE + thick;
	const list: [number, number, number][][] = [
		[
			[a, low, b],
			[a, low, -b],
			[0, top, -r],
			[0, top, r],
		],
		[
			[-a, low, -b],
			[-a, low, b],
			[0, top, r],
			[0, top, -r],
		],
	];
	if (hip < 1)
		list.push(
			[
				[-a, low, b],
				[a, low, b],
				[0, top, r],
			],
			[
				[a, low, -b],
				[-a, low, -b],
				[0, top, -r],
			],
		);
	if (thick > 0) {
		const under = low - thick;
		// Its edge along the eaves, and its underside from there in to the wall.
		for (const s of [1, -1])
			list.push(
				[
					[s * a, under, s * b],
					[s * a, under, -s * b],
					[s * a, low, -s * b],
					[s * a, low, s * b],
				],
				[
					[s * a, under, -s * b],
					[s * a, under, s * b],
					[0, top - thick, s * r],
					[0, top - thick, -s * r],
				],
			);
		// And up either gable, or along the eaves of a hipped end.
		for (const s of [1, -1])
			if (hip === 1)
				list.push(
					[
						[s * a, under, s * b],
						[s * a, low, s * b],
						[0, top, s * b],
						[0, top - thick, s * b],
					],
					[
						[-s * a, low, s * b],
						[-s * a, under, s * b],
						[0, top - thick, s * b],
						[0, top, s * b],
					],
				);
			else
				list.push(
					[
						[-s * a, under, s * b],
						[s * a, under, s * b],
						[s * a, low, s * b],
						[-s * a, low, s * b],
					],
					[
						[s * a, under, s * b],
						[-s * a, under, s * b],
						[0, top - thick, s * r],
					],
				);
	}
	return face(faces(list), ROOF, 0, TILES);
}

/** A flat roof with its rim. */
function level(out: number, high: number): THREE.BufferGeometry {
	const a = 0.5 + out;
	const top = 1 + high;
	const ring = (s: number): [number, number, number][][] => [
		[
			[s * a, 1, s * a],
			[s * a, 1, -s * a],
			[s * a, top, -s * a],
			[s * a, top, s * a],
		],
		[
			[-s * a, 1, s * a],
			[s * a, 1, s * a],
			[s * a, top, s * a],
			[-s * a, top, s * a],
		],
	];
	return face(
		faces([
			...ring(1),
			...ring(-1),
			[
				[-a, top, a],
				[a, top, a],
				[a, top, -a],
				[-a, top, -a],
			],
		]),
		ROOF,
		0,
		FLAT,
	);
}

/** A box in a body's own share of a metre, in one of the style's colours. */
const piece = (
	[w, h, d]: [number, number, number],
	[x, y, z]: [number, number, number],
	color: string,
) => face(tint(box(w, h, d).translate(x, y, z), color), PLAIN);

const chimney = (c: PropColors) =>
	piece([0.085, 0.5, 0.06], [0.2, 1.38, 0.16], c.stone);

type Model = (c: PropColors) => THREE.BufferGeometry;
/** Each body near by and far off: the same walls and roof, far off without its chimney, its balcony and the thickness of its eaves. */
export const BODY_MODELS: Record<Body, [near: Model, far: Model]> = {
	'real:home': [
		(c) => merge([...walls(HOME, RISE), pitched(0.07, 0.05, 0.04), chimney(c)]),
		() => merge([...walls(HOME, RISE), pitched(0.07, 0.05, 0)]),
	],
	'real:hip': [
		(c) =>
			merge([...walls(HOME, 0), pitched(0.08, 0.06, 0.04, 0.35), chimney(c)]),
		() => merge([...walls(HOME, 0), pitched(0.08, 0.06, 0, 0.35)]),
	],
	// Deep eaves, and a balcony of flowers across its front.
	'real:timber': [
		(c) =>
			merge([
				...walls(TIMBER, RISE),
				pitched(0.13, 0.11, 0.045),
				chimney(c),
				piece([0.86, 0.03, 0.09], [0, 0.53, 0.545], c.wood),
				piece([0.86, 0.14, 0.01], [0, 0.61, 0.585], c.wood),
				piece([0.82, 0.05, 0.03], [0, 0.7, 0.59], c.flower),
			]),
		() => merge([...walls(TIMBER, RISE), pitched(0.13, 0.11, 0)]),
	],
	'real:block': [
		(c) =>
			merge([
				...walls(BLOCK, 0),
				level(0.015, 0.05),
				piece([0.22, 0.16, 0.14], [0.12, 1.12, 0.1], c.stone),
			]),
		() => merge([...walls(BLOCK, 0), level(0.015, 0.05)]),
	],
	'real:old': [
		(c) =>
			merge([...walls(BLOCK, RISE), pitched(0.05, 0.04, 0.03), chimney(c)]),
		() => merge([...walls(BLOCK, RISE), pitched(0.05, 0.04, 0)]),
	],
	'real:works': [
		() => merge([...walls(WORKS, 0), level(0.008, 0.07)]),
		() => merge([...walls(WORKS, 0), level(0.008, 0.07)]),
	],
	'real:stall': [
		() => merge([...walls(STALL, RISE), pitched(0.07, 0.04, 0.04)]),
		() => merge([...walls(STALL, RISE), pitched(0.07, 0.04, 0)]),
	],
	'real:hutch': [
		() => merge([...walls(BARE, RISE), pitched(0.08, 0.06, 0)]),
		() => merge([...walls(BARE, RISE), pitched(0.08, 0.06, 0)]),
	],
};

/** A church's own model (props.ts) is this long and wide, metres, its tower at one end. */
const CHURCH = { long: 20, wide: 10 };
/** Above this, metres over the sea, most houses are of timber; under `low` few are. */
const TIMBER_FROM = { low: 500, high: 950 };

/** A number of its own for a house, 0 to 1, by where it stands: the same on every screen. */
const unitOf = (h: { x: number; z: number }, n: number) => {
	const s = Math.sin(h.x * 12.9898 + h.z * 78.233 + n * 37.719) * 43758.5453;
	return s - Math.floor(s);
};

/** A house as the batch draws it (props/batch.ts): its body, and its metres long, wide and high. `datum`: what its heights count from, metres over the sea. */
export function drawnHouse(h: Stand, datum: number) {
	const at = {
		x: h.x,
		z: h.z,
		base: h.base,
		// Its ridge lies along the body's z.
		turn: [Math.sin(h.turn), Math.cos(h.turn)] as [number, number],
		scale: 1,
	};
	if (h.kind === 'church')
		return {
			...at,
			kind: 'church' as const,
			scale: Math.min(
				1.5,
				Math.max(0.7, h.long / CHURCH.long, h.wide / CHURCH.wide / 1.5),
			),
		};
	// A hand smaller than the map has it, each by its own: two halves of one building share a wall's line, and one of them must stand before the other.
	const trim = 0.05 + 0.2 * unitOf(h, 3);
	const size: [number, number, number] = [h.wide - trim, h.high, h.long - trim];
	const u = unitOf(h, 1);
	const up =
		(h.base + datum - TIMBER_FROM.low) / (TIMBER_FROM.high - TIMBER_FROM.low);
	const body: Body =
		h.kind === 'shed'
			? 'real:hutch'
			: h.kind === 'barn'
				? 'real:stall'
				: h.kind === 'hall'
					? 'real:works'
					: h.kind === 'flats'
						? u < (h.high > 11 ? 0.75 : 0.35)
							? 'real:block'
							: 'real:old'
						: u < 0.1 + 0.65 * Math.min(1, Math.max(0, up))
							? 'real:timber'
							: unitOf(h, 2) < 0.25
								? 'real:hip'
								: 'real:home';
	return { ...at, kind: body, size };
}

const mix = (a: string, b: string, t: number) =>
	new THREE.Color(a).lerp(new THREE.Color(b), t);

/** What the material paints a house with, in metres: see `housesMaterial`. */
const PAINT = /* glsl */ `
	float unit(float n) { return fract(sin(dot(floor(vHouse * 2.0), vec2(12.9898, 78.233)) + n * 37.719) * 43758.5453); }
	// How much of this pixel a rectangle of half sizes h, c from its middle, covers; w: a pixel's own size.
	float pane(vec2 c, vec2 h, vec2 w) {
		vec2 k = clamp((h - abs(c)) / w + 0.5, 0.0, 1.0);
		return k.x * k.y;
	}`;

/**
 * The houses' material: the dressing's own (materials.ts), which colours a
 * wall and a roof by the house they belong to and paints its storeys on in
 * metres. After dusk some of its windows light as a village's do (lights.ts).
 */
export function housesMaterial(sight: Sight, lights: Lights, c: PropColors) {
	const m = flat(sight, { fade: true });
	m.userData.sunFill = 0.35;
	const own = m.onBeforeCompile;
	m.onBeforeCompile = (s, renderer) => {
		own.call(m, s, renderer);
		Object.assign(s.uniforms, {
			uLitAt: lights.uLitAt,
			uAmber: lights.uAmber,
			uWalls: {
				value: [
					new THREE.Color(c.wall),
					mix(c.wall, c.bale, 0.4),
					mix(c.wall, c.stone, 0.35),
					mix(c.wall, c.roof, 0.14),
				],
			},
			uRoofs: {
				value: [
					new THREE.Color(c.roof),
					mix(c.roof, c.stone, 0.4),
					mix(c.roof, c.trunk, 0.5),
				],
			},
			uDeck: { value: mix(c.stone, c.pole, 0.5) },
			uSheet: { value: mix(c.wall, c.pole, 0.35) },
			uWood: { value: new THREE.Color(c.wood) },
			uDark: { value: new THREE.Color(c.trunk) },
			uStone: { value: new THREE.Color(c.stone) },
			uGlass: { value: new THREE.Color(c.band) },
			uFrame: { value: new THREE.Color(c.post) },
			uShutter: { value: new THREE.Color(c.shutter) },
		});
		s.vertexShader = s.vertexShader
			.replace(
				'void main() {',
				`${ON}
				attribute vec3 face;
				varying vec3 vFace;
				varying vec4 vWall;
				flat varying vec2 vHouse;
				flat varying float vOn;
				void main() {`,
			)
			.replace(
				'#include <begin_vertex>',
				`#include <begin_vertex>
				#ifdef USE_BATCHING
					mat4 body = batchingMatrix;
				#else
					mat4 body = modelMatrix;
				#endif
				vec3 size = vec3(length(body[0].xyz), length(body[1].xyz), length(body[2].xyz));
				vFace = face;
				// Metres along the wall from its middle and up from the floor, half the wall's length, and the eaves' height.
				vWall = vec4(face.y < 0.5 ? position.z * size.z : position.x * size.x, position.y * size.y, 0.5 * (face.y < 0.5 ? size.z : size.x), size.y);
				vHouse = body[3].xz;
				vOn = lightOn(body[3].xz);`,
			);
		s.fragmentShader = s.fragmentShader
			.replace(
				'#include <common>',
				`#include <common>
				uniform vec3 uAmber; uniform vec3 uWalls[4]; uniform vec3 uRoofs[3];
				uniform vec3 uDeck; uniform vec3 uSheet; uniform vec3 uWood; uniform vec3 uDark;
				uniform vec3 uStone; uniform vec3 uGlass; uniform vec3 uFrame; uniform vec3 uShutter;
				varying vec3 vFace;
				varying vec4 vWall;
				flat varying vec2 vHouse;
				flat varying float vOn;
				${PAINT}`,
			)
			.replace(
				'#include <color_fragment>',
				`#include <color_fragment>
				float glow = 0.0;
				float part = floor(vFace.x + 0.5), finish = floor(vFace.z + 0.5);
				float shade = 0.93 + 0.14 * unit(1.0);
				vec2 fw = max(fwidth(vWall.xy), vec2(1e-4));
				if (part > 2.5) {
					int k = int(unit(2.0) * 2.999);
					diffuseColor.rgb = (finish < 0.5 ? uRoofs[k] : uDeck) * shade;
				} else if (part > 0.5) {
					bool door = part > 1.5;
					float across = vWall.x, up = vWall.y, halfWall = vWall.z, eaves = vWall.w;
					vec3 wall = uWalls[int(unit(3.0) * 3.999)];
					float storeys = max(1.0, floor(eaves / 2.75 + 0.3));
					float tall = eaves / storeys;
					float storey = floor(up / tall);
					// The plaster's storey and the timber over it, a beam between them.
					float timber = 0.0;
					if (finish > 4.5) timber = tall;
					else if (finish > 3.5) timber = min(1.3, eaves * 0.4);
					else if (finish < 0.5) timber = unit(4.0) < 0.6 ? -100.0 : 100.0;
					else if (finish < 1.5 && unit(4.0) < 0.12) timber = tall;
					else timber = 1000.0;
					wall = mix(wall, uWood, clamp((up - timber) / fw.y + 0.5, 0.0, 1.0));
					if (finish > 2.5 && finish < 3.5) wall = mix(uSheet, wall, 0.35);
					if (finish > 3.5 && finish < 4.5) wall = mix(wall, uStone, 0.5 * (1.0 - step(timber, up)));
					wall *= shade;
					if (timber > 0.0 && timber < 50.0) wall = mix(wall, uDark, pane(vec2(0.0, up - timber), vec2(1e3, 0.1), fw));

					// How its openings repeat: a bay's width, half an opening's sizes, and its middle over the storey's floor.
					float pitch = 3.0; vec2 open = vec2(0.5, 0.62); float sill = 1.5;
					if (finish > 1.5 && finish < 2.5) { pitch = 3.4; open = door && vFace.y < 0.5 ? vec2(1.15, 1.02) : vec2(0.75, 0.7); sill = 1.42; }
					float bays = max(1.0, floor((2.0 * halfWall - 0.6) / pitch));
					float bay = 2.0 * halfWall / bays;
					float i = clamp(floor((across + halfWall) / bay), 0.0, bays - 1.0);
					vec2 at = vec2(across + halfWall - (i + 0.5) * bay, up - storey * tall - sill * tall / 2.75);
					bool windows = finish > 0.5 && (finish < 2.5 || finish > 4.5) && up > 0.0;
					// In the gable one window, in its middle, where the gable is wide enough.
					if (storey >= storeys) { at.x = across; i = 0.0; at.y += 0.25; windows = windows && halfWall > 2.6; }
					// Past the distance a window is a pixel wide, a wall is the shade it and its windows make.
					float far = smoothstep(0.22, 0.55, fw.x / bay);
					if (windows) {
						bool front = door && vFace.y < 0.5 && finish != 2.0 && storey < 0.5 && i == floor(unit(5.0) * bays);
						if (front) {
							float leaf = pane(vec2(at.x, up - 1.0), vec2(0.5, 1.1), fw);
							wall = mix(wall, uFrame * shade, pane(vec2(at.x, up - 1.0), vec2(0.62, 1.22), fw) * (1.0 - far));
							wall = mix(wall, unit(6.0) < 0.5 ? uDark : uShutter, leaf * (1.0 - far));
						} else {
							float glass = pane(at, open, fw);
							float frame = pane(at, open + 0.09, fw);
							float share = 4.0 * open.x * open.y / (bay * tall);
							if (finish < 1.5 || finish > 4.5) {
								float wing = pane(vec2(abs(at.x) - open.x - 0.34, at.y), vec2(0.22, open.y + 0.05), fw);
								vec3 leaf = unit(7.0) < 0.55 ? uShutter : unit(7.0) < 0.8 ? uDark : uFrame * 0.8;
								wall = mix(wall, leaf, wing * (1.0 - far));
							}
							wall = mix(wall, uFrame, frame * (1.0 - far));
							wall = mix(wall, uGlass, mix(glass, share, far));
							glow = mix(glass, share, far) * vOn * step(fract(sin(dot(vec3(i, storey, vFace.y + 2.0 * part), vec3(7.13, 3.71, 5.17)) + unit(8.0) * 6.28) * 4375.85), 0.42);
						}
					}
					// A hall: a strip of windows under its roof, and gates in the end that has them.
					if (finish > 2.5 && finish < 3.5) {
						float strip = pane(vec2(0.0, up - eaves + 1.5), vec2(1e3, 0.45), fw);
						float post = pane(vec2(at.x, 0.0), vec2(0.08, 1.0), fw);
						wall = mix(wall, uGlass, strip * (1.0 - post * (1.0 - far)));
						glow = strip * vOn * step(unit(8.0), 0.3);
						if (door) {
							float gates = max(1.0, floor(halfWall * 2.0 / 9.0));
							float each = 2.0 * halfWall / gates;
							float gx = mod(across + halfWall, each) - 0.5 * each;
							wall = mix(wall, uStone * shade, pane(vec2(gx, up - 1.0), vec2(1.9, 2.8), fw));
						}
					}
					// A stall's gate, a hutch's, in one end.
					if (door && vFace.y > 0.5) {
						if (finish > 3.5 && finish < 4.5) wall = mix(wall, uDark, pane(vec2(across, up - 1.0), vec2(min(2.1, halfWall * 0.6), 2.6), fw));
						if (finish < 0.5) wall = mix(wall, uDark, pane(vec2(across, up - 0.5), vec2(min(1.25, halfWall * 0.7), 1.6), fw));
					}
					// It stands on its footing, which the ground beside it may bare.
					wall = mix(uStone * shade, wall, clamp((up - 0.25) / fw.y + 0.5, 0.0, 1.0));
					diffuseColor.rgb = wall;
				}`,
			)
			.replace(
				'#include <emissivemap_fragment>',
				`#include <emissivemap_fragment>
				diffuseColor.rgb *= 1.0 - glow;
				totalEmissiveRadiance += uAmber * glow;`,
			);
	};
	m.customProgramCacheKey = () => 'houses';
	return m;
}
