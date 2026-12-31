// What lives over the road, Diorama 3D only: balloons hanging over the
// valley, a pair of kites circling, and small flocks on the verge that take
// off as you ride up to them. One draw each, set out by the world's seed so
// every screen has the same, and nothing here is ever in your way.
import * as THREE from 'three';
import { at, leftOf } from '#lib/road/along.ts';
import type { Route } from '#lib/road/route.ts';
import { Biome } from './biome';
import { yOf } from './geometry';
import { tag } from './family';
import { prng } from './rand';
import { SPRITE_LIGHT } from './rider-sprite';
import type { Style } from './styles';
import { FORMATION } from './terrain/road-profile';
import type { World } from './world';

/** Metres of road to a balloon, to a pair of kites and to a flock. */
const EVERY = { balloon: 1600, kite: 1900, flock: 900 } as const;
/** Balloons drawn at a time: the one you are at, the one before and the next. */
const BALLOONS = 3;
/** Places along its stretch a flock looks for open ground at. */
const FLOCK_TRIES = 10;
type Place = {
	x: number;
	y: number;
	z: number;
	own: readonly [number, number, number];
};

/** A flock's birds, how long they are in the air, and how far ahead of you they go: a rider's own noise reaches them sooner the faster it comes. */
const BIRDS = 9;
const FLIGHT_S = 9;
export const startleM = (v: number) => 9 + 1.1 * v;

const BIRD_VERTEX = /* glsl */ `
	attribute vec4 aSeed;
	attribute float aWing; // how far along a wing, 0 on the body
	uniform float uAge; // seconds since they took off, below 0 on the ground
	uniform float uTime;
	uniform float uAway; // the side they stand on: they leave over it
	uniform float uGrade;
	varying float vShade;
	varying float vTip;
	varying float vDepth;
	void main() {
		float t = max(uAge - aSeed.w * 0.7, 0.0);
		float up = smoothstep(0.0, 0.35, t);
		// Off the ground at a beat, then away and round, each on its own line.
		float gone = t - (1.0 - exp(-2.2 * t)) / 2.2;
		float bend = (0.95 - 0.13 * t) * uAway + (aSeed.x - 0.5) * 0.5;
		vec3 way = vec3(sin(bend), 0.0, cos(bend));
		vec3 at = vec3((aSeed.x - 0.5) * 6.0, 0.2, (aSeed.y - 0.5) * 10.0);
		at += way * gone * (7.0 + 3.0 * aSeed.z);
		at.y += at.z * uGrade * (1.0 - up) + gone * (2.0 + 1.3 * aSeed.y);
		// On the ground each looks its own way and pecks; in the air it looks where it goes.
		float face = mix(aSeed.z * 6.28, bend, up);
		float beat = uAge < 0.0 ? 0.0 : sin(t * (30.0 + 6.0 * aSeed.x) + aSeed.y * 6.28);
		// Now and then a glide between beats.
		beat = mix(beat, 0.25, smoothstep(0.55, 0.9, sin(t * 2.1 + aSeed.z * 6.28)) * step(2.0, t));
		// Until it goes its wings lie folded along its back, the dark tips over the tail.
		vec3 fold = aWing > 0.0 ? vec3(sign(position.x) * (0.14 - 0.1 * aWing), 0.2 - 0.12 * aWing, 0.12 - 0.68 * aWing) : position;
		vec3 p = mix(fold * 1.25 + vec3(0.0, 0.2, 0.0), position, up);
		p.y += aWing * (0.85 * beat * up) * 0.75;
		p.x *= 1.0 - 0.28 * abs(beat) * aWing;
		float peck = (1.0 - up) * smoothstep(0.2, 0.7, sin(uTime * (2.0 + 2.0 * aSeed.x) + aSeed.w * 6.28));
		p.y -= peck * 0.7 * max(p.z, 0.0);
		float s = sin(face), c = cos(face);
		p = vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s);
		// Gone into the distance, not cut off in the air.
		p *= 1.0 - smoothstep(${(FLIGHT_S - 1.5).toFixed(1)}, ${FLIGHT_S.toFixed(1)}, uAge);
		vTip = aWing;
		vShade = 0.8 + 0.5 * aWing * max(beat, 0.0) - 0.22 * (1.0 - up) * step(0.01, aWing);
		vec4 mv = modelViewMatrix * vec4(at + p, 1.0);
		vDepth = -mv.z;
		gl_Position = projectionMatrix * mv;
	}`;
// A quarter alpha: no ink round a thing this small, which would be all line (diorama.ts).
const BIRD_FRAGMENT = /* glsl */ `
	uniform vec3 uTone;
	uniform vec3 uInk;
	varying float vTip;
	uniform vec3 uLight;
	uniform vec3 uFog;
	uniform float uFogK;
	varying float vShade;
	varying float vDepth;
	void main() {
		gl_FragColor = vec4(mix(mix(uTone, uInk, step(0.72, vTip)) * uLight * vShade, uFog, 1.0 - exp(-vDepth * uFogK)), 0.25);
		#include <colorspace_fragment>
	}`;

/** A bird from above, its nose along +z: a body and two wings of two faces each, `span` tip to tip. */
function bird(span: number, long: number, fork = 0) {
	const w = span / 2;
	const [n, t] = [long * 0.5, -long * 0.5];
	const tri: [x: number, y: number, z: number, wing: number][] = [];
	const body = span * 0.07;
	tri.push([0, 0, n, 0], [body, 0, 0, 0], [-body, 0, 0, 0]);
	tri.push([-body, 0, 0, 0], [body, 0, 0, 0], [0, 0, t, 0]);
	// The tail, notched on a kite.
	for (const s of [1, -1])
		tri.push(
			[0, 0, t * 0.55, 0],
			[s * body * 1.7, 0, t * (1.1 + fork), 0],
			[0, 0, t * 1.05, 0],
		);
	for (const s of [1, -1]) {
		const root: (typeof tri)[number] = [s * body * 0.4, 0, n * 0.45, 0];
		const back: (typeof tri)[number] = [s * body * 0.4, 0, t * 0.35, 0];
		const wrist: (typeof tri)[number] = [s * w * 0.5, 0, n * 0.6, 0.45];
		const inner: (typeof tri)[number] = [s * w * 0.55, 0, t * 0.3, 0.45];
		const tip: (typeof tri)[number] = [s * w, 0, n * 0.02, 1];
		tri.push(root, wrist, back, back, wrist, inner, inner, wrist, tip);
	}
	return tri;
}

function flockGeometry(random: () => number): THREE.BufferGeometry {
	const one = bird(1.5, 0.85);
	// Its body upright as well, as one stands: a breast, a back sloping to the
	// tail and a head, cut out along it and once across it.
	const fan = (...p: [number, number, number][]) => {
		for (let i = 1; i < p.length - 1; i++)
			one.push([...p[0], 0], [...p[i], 0], [...p[i + 1], 0]);
	};
	fan(
		[0, -0.12, 0.02],
		[0, 0, 0.24],
		[0, 0.2, 0.26],
		[0, 0.2, 0.08],
		[0, -0.02, -0.5],
	);
	fan(
		[0, 0.16, 0.12],
		[0, 0.17, 0.3],
		[0, 0.27, 0.44],
		[0, 0.36, 0.28],
		[0, 0.33, 0.15],
	);
	fan(
		[0, -0.12, 0.1],
		[0.13, 0.04, 0.1],
		[0.07, 0.34, 0.16],
		[-0.07, 0.34, 0.16],
		[-0.13, 0.04, 0.1],
	);
	const pos: number[] = [];
	const wing: number[] = [];
	const seed: number[] = [];
	for (const [x, y, z, k] of one) {
		pos.push(x, y, z);
		wing.push(k);
	}
	// Three by three, each somewhere in its own square: none stands in another.
	for (let i = 0; i < BIRDS; i++)
		seed.push(
			((i % 3) + 0.15 + 0.7 * random()) / 3,
			(Math.floor(i / 3) + 0.15 + 0.7 * random()) / 3,
			random(),
			random(),
		);
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 1));
	g.setAttribute(
		'aSeed',
		new THREE.InstancedBufferAttribute(new Float32Array(seed), 4),
	);
	return g;
}

function kiteGeometry(): THREE.BufferGeometry {
	const g = new THREE.BufferGeometry();
	// Its wings held a little up, as a kite soars.
	const pos = bird(4.2, 2, 0.35).flatMap(([x, , z, k]) => [x, k * 0.5, z]);
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.computeVertexNormals();
	return g;
}

/** A balloon 26 m tall, its gores by turns its colour and a lighter one, a white band round it. */
function balloonGeometry(cloth: string, basket: string): THREE.BufferGeometry {
	const GORES = 12;
	const outline: [r: number, y: number][] = [
		[0.9, 0],
		[3.4, 3.6],
		[5.6, 7.4],
		[6.1, 10.2],
		[5, 13],
		[2.7, 14.8],
		[0, 15.4],
	];
	const pos: number[] = [];
	const col: number[] = [];
	const put = (c: THREE.Color, ...p: number[][]) => {
		for (const q of p) {
			pos.push(...q);
			col.push(c.r, c.g, c.b);
		}
	};
	const white = new THREE.Color('#ffffff');
	const own = new THREE.Color(cloth);
	const tones = [own, own.clone().lerp(white, 0.28)];
	const on = (k: number, [r, y]: [number, number]) => {
		const a = (k / GORES) * 2 * Math.PI;
		return [r * Math.cos(a), y, -r * Math.sin(a)];
	};
	for (let k = 0; k < GORES; k++)
		for (let i = 0; i < outline.length - 1; i++) {
			const [a, b] = [outline[i], outline[i + 1]];
			// A plain band round its widest, as a real one wears its name.
			const c = i === 2 ? white : tones[k % 2];
			put(c, on(k, a), on(k + 1, a), on(k + 1, b));
			if (b[0] > 0) put(c, on(k, a), on(k + 1, b), on(k, b));
		}
	const box = new THREE.BoxGeometry(1.7, 1.2, 1.7).toNonIndexed();
	const wicker = new THREE.Color(basket);
	const p = box.attributes.position;
	for (let i = 0; i < p.count; i++)
		put(wicker, [p.getX(i), p.getY(i) - 2, p.getZ(i)]);
	box.dispose();
	// Its four lines, thin blades from the basket to the mouth.
	for (const [x, z] of [
		[1, 1],
		[1, -1],
		[-1, 1],
		[-1, -1],
	])
		put(
			wicker,
			[x * 0.8, -1.5, z * 0.8],
			[x * 0.8 + 0.12, -1.5, z * 0.8 - 0.12],
			[x * 0.65, 0.1, z * 0.65],
		);
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.scale(1.5, 1.5, 1.5);
	g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
	g.computeVertexNormals();
	return g;
}

/** Whether a flock can stand on the verge round metre `m`, `side` of the road: open grass, off every road, under no roof, away from the lines' and the villages' people. Undefined where its ground is not drawn yet. */
export function flockAt(
	route: Route,
	world: World,
	lines: readonly { m: number }[],
	m: number,
	side: number,
): { x: number; z: number } | null | undefined {
	const crowded = [
		...lines.map((l) => l.m),
		...world.villageNames.map((v) => v.d),
	];
	if (crowded.some((d) => Math.abs(d - m) < 130)) return null;
	const p = at(route, m);
	const { lx, lz } = leftOf(p.heading);
	const off = side * (FORMATION + 4.5);
	const spot = (along: number, u: number) => ({
		x: p.x + lx * u + Math.sin(p.heading) * along,
		z: p.z + lz * u + Math.cos(p.heading) * along,
	});
	const ground = yOf(route, p.ele);
	if (world.biomeAt(p.x, p.z) === null) return undefined;
	// In a meadow's gap, where nothing stands between you and them (roadside-place.ts).
	if (
		[-25, 0, 25].some((a) => world.standAt(spot(a, off).x, spot(a, off).z) > 0)
	)
		return null;
	const stands = [-4, 0, 4].every((along) =>
		[-2.5, 2.5].every((by) => {
			const { x, z } = spot(along, off + by);
			const b = world.biomeAt(x, z);
			return (
				(b === Biome.Meadow || b === Biome.Alpine) &&
				world.clearOf(x, z, FORMATION + 0.5) &&
				!world.roofedAt(x, z, 1) &&
				world.waterAt(x, z) === null &&
				// Level with the road, near enough: they stand on one plane.
				Math.abs(yOf(route, world.heightAt(x, z)) - ground) < 1.6
			);
		}),
	);
	return stands ? spot(0, off) : null;
}

export function makeSkylife(
	route: Route,
	world: World,
	style: Style,
	lines: readonly { m: number }[],
	/** A flock took off beside you. */
	onFlock?: () => void,
) {
	const group = new THREE.Group();
	const { props, signs } = style;
	const seed = world.seed >>> 0;
	const flock = tag(
		'dressing',
		new THREE.InstancedMesh(
			flockGeometry(prng(seed)),
			new THREE.ShaderMaterial({
				uniforms: {
					uAge: { value: -1 },
					uTime: { value: 0 },
					uAway: { value: 1 },
					uGrade: { value: 0 },
					uTone: { value: new THREE.Color() },
					uInk: { value: new THREE.Color(signs.hairpin.fg) },
					uLight: SPRITE_LIGHT.light,
					uFog: SPRITE_LIGHT.fog,
					uFogK: SPRITE_LIGHT.fogK,
				},
				vertexShader: BIRD_VERTEX,
				fragmentShader: BIRD_FRAGMENT,
				side: THREE.DoubleSide,
			}),
			BIRDS,
		),
		'flock',
	);
	flock.frustumCulled = false;
	const kites = tag(
		'dressing',
		new THREE.InstancedMesh(
			kiteGeometry(),
			new THREE.MeshLambertMaterial({
				color: signs.hairpin.fg,
				side: THREE.DoubleSide,
			}),
			2,
		),
		'kites',
	);
	const liveries = [
		props.warning,
		signs.pass.bg,
		props.hiking,
		props.flags[0],
	].map((cloth) => balloonGeometry(cloth, props.wood));
	const size = liveries[0].attributes.position.count;
	const balloons = tag(
		'dressing',
		new THREE.BatchedMesh(
			BALLOONS,
			size * liveries.length,
			0,
			new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
		),
		'balloons',
	);
	const livery = liveries.map((g) => balloons.addGeometry(g));
	for (const g of liveries) g.dispose();
	const baskets = Array.from({ length: BALLOONS }, () =>
		balloons.addInstance(livery[0]),
	);
	// Its cloth lets the sun through: the side away from it is never dark.
	(balloons.material as THREE.Material).userData.sunFill = 0.9;
	for (const m of [kites, balloons]) m.frustumCulled = false;
	group.add(flock, kites, balloons);

	const pose = new THREE.Object3D();
	const { uniforms } = flock.material;
	const lap = (d: number) =>
		route.loop ? ((d % route.length) + route.length) % route.length : d;
	// Balloons and kites need a dry sky and the sun up; a flock only the light.
	const light = style.sun.elevation > 0;
	const fair = light && !style.weather;
	let time = 0;
	const places = new Map<string, Place | null>();
	/** Where the `n`th balloon or pair of kites hangs: beside the road, over whichever is higher, road or land. Null past the road's end, and where the road runs under a roof. */
	function hung(kind: 'balloon' | 'kite', n: number): Place | null {
		const key = `${kind}${n}`;
		const known = places.get(key);
		if (known !== undefined) return known;
		const random = prng((seed ^ (n * 2654435761) ^ EVERY[kind]) >>> 0);
		const m = (n + 0.25 + 0.5 * random()) * EVERY[kind];
		const side = random() < 0.5 ? -1 : 1;
		const own = [random(), random(), random()] as const;
		let place: Place | null = null;
		if (m <= route.length) {
			const p = at(route, m);
			const { lx, lz } = leftOf(p.heading);
			const off = side * (kind === 'kite' ? 12 : 75 + 110 * own[0]);
			const [x, z] = [p.x + lx * off, p.z + lz * off];
			// A kite's whole circle clears the slope, a balloon where it hangs.
			const over =
				kind === 'kite'
					? [
							[x - 16, z],
							[x + 16, z],
							[x, z - 16],
							[x, z + 16],
						]
					: [[x, z]];
			if (kind === 'balloon' || !world.roofedAt(p.x, p.z))
				place = {
					x,
					z,
					y: yOf(
						route,
						Math.max(p.ele, ...over.map(([a, b]) => world.groundAt(a, b))),
					),
					own,
				};
		}
		places.set(key, place);
		return place;
	}
	/** The flock ahead, `flying` once you startled it. */
	let near: { m: number; flying: boolean } | null = null;
	/** Numbers no flock can stand at, so each is asked once. */
	const none = new Set<number>();

	/** Where flock `n` stands: the first open spot in its stretch of road, from a start of its own; null for none, undefined while its ground is not drawn. */
	function standing(n: number) {
		const random = prng((seed ^ (n * 2654435761) ^ EVERY.flock) >>> 0);
		const from = random();
		for (let k = 0; k < FLOCK_TRIES; k++) {
			const m = (n + ((from + k / FLOCK_TRIES) % 1)) * EVERY.flock;
			if (m > route.length) continue;
			for (const side of random() < 0.5 ? [1, -1] : [-1, 1]) {
				const spot = flockAt(route, world, lines, m, side);
				if (spot === undefined) return undefined;
				if (spot) return { m, side, ...spot };
			}
		}
		return null;
	}

	function settle(d: number) {
		// From the stretch ahead of you: one you are in the middle of is behind you as often as not.
		const n = Math.floor((d + 60) / EVERY.flock);
		for (const next of [n, n + 1]) {
			if (none.has(next)) continue;
			const spot = standing(next);
			if (spot === undefined) return;
			if (!spot) {
				none.add(next);
				continue;
			}
			if (spot.m < d + 30) continue;
			const s = spot;
			const p = at(route, s.m);
			flock.position.set(
				spot.x,
				yOf(route, world.heightAt(spot.x, spot.z)),
				spot.z,
			);
			flock.rotation.y = p.heading;
			// White ones with black tips down on the farmland, choughs on the alp.
			uniforms.uTone.value.set(
				world.biomeAt(spot.x, spot.z) === Biome.Alpine
					? signs.hairpin.fg
					: signs.hairpin.bg,
			);
			uniforms.uAway.value = s.side;
			uniforms.uGrade.value =
				(yOf(route, at(route, s.m + 4).ele) -
					yOf(route, at(route, Math.max(0, s.m - 4)).ele)) /
				8;
			uniforms.uAge.value = -1;
			near = { m: s.m, flying: false };
			flock.visible = true;
			return;
		}
	}

	return {
		group,
		/** Each frame: where you are and how fast, `still` for the steady camera and reduced motion, where nothing flies. */
		update(metre: number, v: number, seconds: number, still: boolean) {
			const d = lap(metre);
			time += seconds;
			uniforms.uTime.value = time;
			kites.visible = !still && fair;
			balloons.visible = fair;

			if (near?.flying) {
				uniforms.uAge.value += seconds;
				if (uniforms.uAge.value >= FLIGHT_S) near = null;
			} else if (near) {
				const ahead = near.m - d;
				if (ahead < -5 || ahead > 2.5 * EVERY.flock) near = null;
				else if (v > 1 && ahead < startleM(v)) {
					near.flying = true;
					onFlock?.();
					uniforms.uAge.value = 0;
				}
			}
			if (!near) {
				flock.visible = false;
				if (!still && light) settle(d);
			}
			if (still) flock.visible = false;

			// The pair of the nearest numbers, across the circle from each other.
			const k = Math.max(0, Math.round(d / EVERY.kite - 0.5));
			const s = hung('kite', k);
			if (s && kites.visible) {
				const r = 11 + 5 * s.own[0];
				const y = s.y + 11 + 3 * s.own[1];
				for (let i = 0; i < 2; i++) {
					const a = (time * 7) / r + i * (2.4 + s.own[2]);
					const wide = r + i * 5;
					pose.position.set(
						s.x + wide * Math.cos(a),
						y + i * 3 + 1.2 * Math.sin(time * 0.23 + i),
						s.z - wide * Math.sin(a),
					);
					// Nose along the circle, banked into it.
					pose.rotation.set(0, a + Math.PI, -0.45, 'YXZ');
					pose.updateMatrix();
					kites.setMatrixAt(i, pose.matrix);
				}
				kites.instanceMatrix.needsUpdate = true;
			} else kites.visible = false;

			const b = Math.floor(d / EVERY.balloon);
			for (let k = 0; k < BALLOONS; k++) {
				const n = b - 1 + k;
				const s = n < 0 ? null : hung('balloon', n);
				balloons.setVisibleAt(baskets[k], !!s);
				if (!s) continue;
				const drift = still ? 0 : time;
				pose.position.set(
					s.x + 14 * Math.sin(drift * 0.02 + 6 * s.own[2]),
					s.y + 24 + 20 * s.own[1] + 3 * Math.sin(drift * 0.11 + 9 * s.own[2]),
					s.z + 14 * Math.cos(drift * 0.017),
				);
				pose.rotation.set(0, 6.28 * s.own[2] + drift * 0.015, 0);
				pose.updateMatrix();
				balloons.setMatrixAt(baskets[k], pose.matrix);
				balloons.setGeometryIdAt(baskets[k], livery[n % livery.length]);
			}
		},
		/** Birds are in the air: a rider who stops keeps the frames till they are gone. */
		get flying() {
			return !!near?.flying;
		},
	};
}
