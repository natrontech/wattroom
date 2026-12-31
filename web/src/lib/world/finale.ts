// What makes a line worth riding to (lines.ts): the chequers or the dots on
// the asphalt under its arch, and the paper its posts fire over you as you
// ride through. One draw each, the paper's only while it is in the air.
import * as THREE from 'three';
import { at } from '#lib/road/along.ts';
import type { Route } from '#lib/road/route.ts';
import { surfaceOf, yOf } from './geometry';
import type { Line } from './lines';
import { prng } from './rand';
import { SPRITE_LIGHT } from './rider-sprite';
import { PAINT_LIFT } from './scenery';
import type { Style } from './styles';
import { ROAD_W } from './terrain/road-profile';

/** The painted band across the road: chequers in rows, or a white strip with the mountains jersey's dots. */
const CHECK = { rows: 4, cols: 10 };
const STRIP_M = 1.5;
const DOTS = { across: 7, r: 0.27, sides: 10 };
/** The band stops at the edge lines. */
const HALF = ROAD_W / 2 - 0.3;

/** Every line's paint on `route`, one geometry laid on the drawn surface. */
export function paintLines(
	route: Route,
	lines: readonly Line[],
	style: Style,
): THREE.BufferGeometry {
	const surface = surfaceOf(route);
	const pos: number[] = [];
	const col: number[] = [];
	const white = new THREE.Color(style.road.line);
	const black = new THREE.Color(style.arch.panel);
	const red = new THREE.Color(style.props.warning);
	for (const line of lines) {
		const cell = (2 * HALF) / CHECK.cols;
		const long = line.kind === 'kom' ? STRIP_M : CHECK.rows * cell;
		// Under the arch's middle, or as near it as the road goes.
		const from = Math.min(
			Math.max(line.m - long / 2, 0),
			Math.max(0, route.length - long),
		);
		const spot = (along: number, u: number, up = 0) => {
			const p = surface(from + along, u);
			return [p.x, p.y + PAINT_LIFT + up, p.z];
		};
		const tri = (c: THREE.Color, ...corners: number[][]) => {
			for (const p of corners) {
				pos.push(...p);
				col.push(c.r, c.g, c.b);
			}
		};
		const rows = line.kind === 'kom' ? 2 : CHECK.rows;
		for (let r = 0; r < rows; r++)
			for (let k = 0; k < CHECK.cols; k++) {
				const [a0, a1] = [(r * long) / rows, ((r + 1) * long) / rows];
				const [u0, u1] = [-HALF + k * cell, -HALF + (k + 1) * cell];
				const c = line.kind === 'kom' || (r + k) % 2 === 0 ? white : black;
				tri(c, spot(a0, u0), spot(a0, u1), spot(a1, u1));
				tri(c, spot(a0, u0), spot(a1, u1), spot(a1, u0));
			}
		if (line.kind !== 'kom') continue;
		for (let k = 0; k < DOTS.across * 2 - 1; k++) {
			const u = -HALF + ((k + 1) * HALF) / DOTS.across;
			const a = long / 2 + (k % 2 ? -1 : 1) * long * 0.24;
			const rim = (s: number) => {
				const t = (s / DOTS.sides) * 2 * Math.PI;
				return spot(a + DOTS.r * Math.cos(t), u + DOTS.r * Math.sin(t), 0.01);
			};
			for (let s = 0; s < DOTS.sides; s++)
				tri(red, spot(a, u, 0.01), rim(s), rim(s + 1));
		}
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
	g.computeVertexNormals();
	return g;
}

/** Pieces of paper a line fires, half from each post, and how long they are in the air and then on the road, seconds. */
const PAPER = 720;
const FLIGHT_S = 7;
/** The first shot and its answer half a second on. */
const VOLLEYS_S = [0, 0.55];

const PAPER_VERTEX = /* glsl */ `
	attribute vec4 aSeed;
	attribute vec3 aPost;
	attribute vec3 aTone;
	uniform float uAge;
	uniform float uCarry;
	uniform float uGrade;
	varying vec3 vTone;
	varying float vDepth;
	const float DRAG = 1.9;
	void main() {
		float t = uAge - aPost.z - aSeed.w * 0.12;
		// Out fast and stopped by the air, then falling at a flutter.
		float out1 = (1.0 - exp(-DRAG * max(t, 0.0))) / DRAG;
		vec3 v = vec3(
			-aPost.x * (0.2 + 2.1 * aSeed.x),
			2.0 + 11.0 * aSeed.y,
			(aSeed.z - 0.12) * (6.0 + uCarry * 3.0)
		);
		vec3 at = vec3(aPost.x, aPost.y, 0.0) + v * out1;
		at.y -= (1.1 + 1.0 * aSeed.w) * (max(t, 0.0) - out1);
		float ground = at.z * uGrade + 0.04;
		float down = step(at.y, ground);
		float turn = aSeed.x * 6.28 + (3.0 + 6.0 * aSeed.z) * t;
		at.x += (1.0 - down) * 0.22 * sin(turn * 0.6);
		// A piece turns over as it falls; on the road it lies flat and is gone.
		vec3 across = vec3(cos(aSeed.y * 6.28), 0.0, sin(aSeed.y * 6.28));
		vec3 up = down > 0.5
			? vec3(-across.z, 0.0, across.x)
			: vec3(-across.z * cos(turn), sin(turn), across.x * cos(turn));
		at.y = max(at.y, ground);
		float size = step(0.0, t) * (1.0 - smoothstep(${(FLIGHT_S - 1.2).toFixed(1)}, ${FLIGHT_S.toFixed(1)}, uAge));
		// None fills the lens as it goes by.
		size *= smoothstep(2.0, 6.0, -(modelViewMatrix * vec4(at, 1.0)).z);
		at += (across * position.x + up * position.y) * size;
		vTone = aTone * (down > 0.5 ? 0.95 : 0.8 + 0.25 * abs(sin(turn)));
		vec4 mv = modelViewMatrix * vec4(at, 1.0);
		vDepth = -mv.z;
		gl_Position = projectionMatrix * mv;
	}`;
// A quarter alpha: no ink line round a piece, which would be all line (diorama.ts).
const PAPER_FRAGMENT = /* glsl */ `
	uniform vec3 uLight;
	uniform vec3 uFog;
	uniform float uFogK;
	varying vec3 vTone;
	varying float vDepth;
	void main() {
		gl_FragColor = vec4(mix(vTone * uLight, uFog, 1.0 - exp(-vDepth * uFogK)), 0.25);
		#include <colorspace_fragment>
	}`;

function paper(tones: readonly string[]): THREE.BufferGeometry {
	const g = new THREE.BufferGeometry();
	const pos: number[] = [];
	const seed: number[] = [];
	const post: number[] = [];
	const tone: number[] = [];
	const index: number[] = [];
	const c = new THREE.Color();
	const random = prng(7);
	for (let i = 0; i < PAPER; i++) {
		const s = [random(), random(), random(), random()];
		// By the pair, so both posts fire every tone.
		c.set(tones[(i >> 1) % tones.length]);
		// One volley from each post in turn, the first the larger.
		const p = [i % 2 ? 4.2 : -4.2, 5.2, VOLLEYS_S[i % 6 < 4 ? 0 : 1]];
		for (const [x, y] of [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1],
		]) {
			pos.push(x * 0.1, y * 0.065, 0);
			seed.push(...s);
			post.push(...p);
			tone.push(c.r, c.g, c.b);
		}
		const k = i * 4;
		index.push(k, k + 1, k + 2, k, k + 2, k + 3);
	}
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4));
	g.setAttribute('aPost', new THREE.Float32BufferAttribute(post, 3));
	g.setAttribute('aTone', new THREE.Float32BufferAttribute(tone, 3));
	g.setIndex(index);
	return g;
}

/** The paper, waiting: `fire` at a line, `step` each frame. */
export function makeFinale(route: Route, style: Style) {
	const group = new THREE.Group();
	const uniforms = {
		uAge: { value: FLIGHT_S },
		uCarry: { value: 0 },
		uGrade: { value: 0 },
		uLight: SPRITE_LIGHT.light,
		uFog: SPRITE_LIGHT.fog,
		uFogK: SPRITE_LIGHT.fogK,
	};
	const material = new THREE.ShaderMaterial({
		uniforms,
		vertexShader: PAPER_VERTEX,
		fragmentShader: PAPER_FRAGMENT,
		side: THREE.DoubleSide,
	});
	const { arch, props } = style;
	// The mountains jersey's red and white at a top, the arch's own flags at a finish.
	const looks = {
		kom: paper([arch.text, props.warning]),
		finish: paper([arch.text, ...props.flags]),
	};
	const mesh = new THREE.Mesh(looks.finish, material);
	mesh.frustumCulled = false;
	mesh.visible = false;
	group.add(mesh);
	return {
		group,
		/** `v` is how fast you come: the paper is thrown on ahead of you by it. */
		fire(line: Line, v: number) {
			const p = at(route, line.m);
			mesh.geometry = line.kind === 'kom' ? looks.kom : looks.finish;
			mesh.position.set(p.x, yOf(route, p.ele), p.z);
			mesh.rotation.y = p.heading;
			uniforms.uGrade.value =
				(yOf(route, at(route, line.m + 4).ele) -
					yOf(route, at(route, line.m - 4).ele)) /
				8;
			uniforms.uCarry.value = v;
			uniforms.uAge.value = 0;
			mesh.visible = true;
		},
		step(seconds: number) {
			if (!mesh.visible) return;
			uniforms.uAge.value += seconds;
			mesh.visible = uniforms.uAge.value < FLIGHT_S;
		},
		get flying() {
			return mesh.visible;
		},
		dispose() {
			looks.kom.dispose();
			looks.finish.dispose();
		},
	};
}
