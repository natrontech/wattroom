// What stands close by the road in Diorama 3D, in the cozy room's art:
// spruces and leafy trees, bushes, cows in the meadows and people at the
// verge in the villages. All of it is one sheet: an instanced quad per
// thing, each upright at its own size (SPRITE_M an art pixel, the riders'
// scale), sharp at any distance (rider-sprite.ts), with a patch of shade
// laid on the ground under it. Where each thing stands is roadside-place.ts's.
import * as THREE from 'three';
import { drawWatcher } from '#lib/lounge/draw-rider.ts';
import { dress } from '#lib/lounge/figures.ts';
import { LOUNGE as C } from '#lib/lounge/palette.ts';
import { disc, rect } from '#lib/lounge/pixel.ts';
import type { Route } from '#lib/road/route.ts';
import {
	SPRITE_FRAGMENT,
	SPRITE_LIGHT,
	SPRITE_M,
	SPRITE_SCREEN,
	STEP_GLSL,
	stepped,
} from './rider-sprite';
import type { Line } from './lines';
import { MOTION } from './pixel';
import {
	ART,
	type ArtName,
	REACH_M,
	roadsidePlacer,
	stretchesFor,
	type Spot,
} from './roadside-place';
import type { World } from './world';

type Ctx = CanvasRenderingContext2D;
type Cell = { x: number; y: number; w: number; h: number };

/** The sheet's whole-size columns and rows; the half and quarter copies sit to the right. */
const COLS = 1024;
const ROWS = 512;

/** Every transparent pixel next to a drawn one becomes ink: the room's one-pixel outline. */
function ink(g: Ctx, { x, y, w, h }: Cell) {
	const img = g.getImageData(x, y, w, h);
	const a = (i: number, j: number) =>
		i >= 0 && j >= 0 && i < w && j < h && img.data[(j * w + i) * 4 + 3] > 128;
	const out = new Uint8ClampedArray(img.data);
	const hex = parseInt(C.ink.slice(1), 16);
	for (let j = 0; j < h; j++)
		for (let i = 0; i < w; i++) {
			if (a(i, j)) continue;
			if (a(i - 1, j) || a(i + 1, j) || a(i, j - 1) || a(i, j + 1)) {
				const o = (j * w + i) * 4;
				out[o] = hex >> 16;
				out[o + 1] = (hex >> 8) & 255;
				out[o + 2] = hex & 255;
				out[o + 3] = 255;
			}
		}
	g.putImageData(new ImageData(out, w, h), x, y);
}

const noise = (n: number) => {
	const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
	return s - Math.floor(s);
};

/** A spruce in tiers, lit from the right: dark, then its colour, then the light catching each tier's tips. */
function spruce(g: Ctx, c: Cell, seed: number) {
	const cx = c.x + Math.floor(c.w / 2);
	const base = c.y + c.h - 2;
	const tall = c.h - 4;
	rect(g, cx - 2, base - 12, 5, 12, C.woodDark);
	rect(g, cx + 1, base - 12, 1, 12, C.wood);
	const tiers = 7;
	for (let t = 0; t < tiers; t++) {
		const top = base - tall + Math.round((t * (tall - 14)) / tiers);
		const th = Math.round((tall - 8) / tiers) + 8;
		const wide = 5 + Math.round(((t + 1) / tiers) * (c.w / 2 - 7));
		for (let r = 0; r < th; r++) {
			const hw = Math.round((r / th) * wide) + 1;
			const jag = r === th - 1 ? Math.round(noise(seed + t * 7 + r) * 3) : 0;
			rect(g, cx - hw + jag, top + r, hw * 2 + 1 - jag, 1, C.leafDark);
			// The light starts where the boughs turn to it, ragged, two rows a bough: a straight line cut the tree in half.
			const lit = Math.round(
				(noise(seed + t * 11 + (r >> 1)) - 0.6) * hw * 0.5,
			);
			rect(
				g,
				cx + lit,
				top + r,
				Math.max(1, Math.round(hw * 0.7) - lit),
				1,
				C.leaf,
			);
			if (r > th - 4) rect(g, cx + hw - 3, top + r, 3, 1, C.leafLight);
		}
	}
	rect(g, cx, base - tall - 2, 1, 4, C.leafDark);
	ink(g, c);
}

/** A round clump of leaves, tufted round its edge: its foot in shade, a rim of light along its shoulder. */
function clump(g: Ctx, x: number, y: number, r: number, seed: number) {
	const ball = (ox: number, oy: number, k: number, tone: string) =>
		disc(
			g,
			Math.round(x + r * ox),
			Math.round(y + r * oy),
			Math.round(r * k),
			tone,
		);
	const tufts = (n: number, out: number, k: number, tone: string) => {
		for (let i = 0; i < n; i++) {
			const t = (i / n) * 2 * Math.PI + noise(seed + i) * 0.5;
			ball(0.06 + out * Math.cos(t), -0.08 + out * Math.sin(t), k, tone);
		}
	};
	ball(0, 0, 0.92, C.leafDark);
	tufts(9, 0.78, 0.3, C.leafDark);
	ball(0.08, -0.12, 0.72, C.leaf);
	tufts(8, 0.62, 0.24, C.leaf);
	ball(0.2, -0.26, 0.56, C.leafLight);
	ball(0.1, -0.14, 0.58, C.leaf);
}

/** A leafy tree: a crown of round clumps on a trunk, shade low and left, light high and right. */
function leafy(g: Ctx, c: Cell, seed: number) {
	const cx = c.x + Math.floor(c.w / 2);
	const base = c.y + c.h - 2;
	rect(g, cx - 3, base - 40, 7, 40, C.woodDark);
	rect(g, cx + 1, base - 40, 2, 40, C.wood);
	// The crown inside its cell, a tuft past each side and the trunk's foot under it: wider, the sheet cut its side flat.
	const r = Math.floor(Math.min(c.w / 4.6, c.h / 6));
	const clumps = [
		[0, -c.h + r * 2 + 4, r + 2],
		[-r, -c.h + r * 3 + 2, r],
		[r, -c.h + r * 3, r],
		// Its heart: the round of clumps left a hole there, the sky seen through it.
		[0, -c.h + r * 3, r],
		[-r * 0.4, -c.h + r * 4, r + 1],
		[r * 0.6, -c.h + r * 4.2, r - 1],
	];
	// Each clump over the ones behind it: a light disc on each made the crown polka dots.
	for (const [dx, dy, rr] of clumps)
		clump(g, cx + dx, base + dy, rr, seed + dx);
	// Leaves catching the light and leaves in shade, on the crown only: past its edge they hung in the air beside it.
	g.globalCompositeOperation = 'source-atop';
	for (let i = 0; i < 34; i++)
		rect(
			g,
			cx - r * 2 + Math.floor(noise(seed + i) * r * 4),
			base - c.h + r + Math.floor(noise(seed + i * 3) * r * 3.4),
			2,
			1,
			i % 3 ? C.leafDark : C.leafLight,
		);
	g.globalCompositeOperation = 'source-over';
	ink(g, c);
}

/** A bush: the tree's clumps, low and cut off level where it meets the grass. */
function bush(g: Ctx, c: Cell) {
	const cx = c.x + Math.floor(c.w / 2);
	const base = c.y + c.h - 2;
	g.save();
	g.beginPath();
	g.rect(c.x, c.y, c.w, c.h - 2);
	g.clip();
	clump(g, cx - 6, base - 5, 6, 3);
	clump(g, cx + 5, base - 5, 6, 8);
	clump(g, cx, base - 8, 8, 1);
	rect(g, cx - 8, base - 2, 16, 2, C.leafDark);
	for (const [dx, dy, w] of [
		[1, 14, 4],
		[4, 12, 2],
		[8, 8, 3],
		[-7, 8, 3],
	])
		rect(g, cx + dx, base - dy, w, 1, C.leafLight);
	g.restore();
	ink(g, c);
}

/**
 * A cow's coat: its body, the light along its back and the shade under it,
 * its patches, blaze and muzzle. The patched white of the lowlands, the
 * brown of the Alps with its pale muzzle, and the black of the Valais.
 */
const COATS = [
	{
		body: C.paper,
		light: C.paper,
		shade: '#c3b6d6',
		patch: '#3a2b3f',
		dark: false,
		blaze: C.paper,
		muzzle: C.heart,
	},
	{
		body: '#a9764f',
		light: '#c39268',
		shade: '#7d5236',
		patch: null,
		dark: false,
		blaze: '#b98660',
		muzzle: '#f0dcc4',
	},
	{
		body: '#332d3b',
		light: '#54403f',
		shade: '#201b27',
		patch: null,
		dark: true,
		blaze: '#332d3b',
		muzzle: '#b58a86',
	},
] as const;
type Coat = (typeof COATS)[number];
/** Hooves, eyes and a tail's tuft: a step off the ink, so the half copy keeps them (rider-sprite.ts halved). */
const HOOF = '#1b1020';

/**
 * A cow's face turned to the rider, and its head down in the grass from the
 * side: a letter a colour, a dot nothing (cowColours).
 */
const FACE = [
	'.h..........h.',
	'.hh........hh.',
	'..hhbbbbbbhh..',
	'ee.bbbffppp.ee',
	'eeebbbffpppeee',
	'.eebbbffpppee.',
	'...bvkffwkp...',
	'...bkkffkkp...',
	'...bbbffppp...',
	'...bbffffpp...',
	'..mmmmmmmmmm..',
	'..mnnmmmmnnm..',
	'..mmmmmmmmmm..',
	'...mmmmmmmm...',
] as const;
const GRAZING = [
	'......hh.......',
	'.....hh........',
	'....hhbbbb.....',
	'...bbbbbbeee...',
	'...bbbbbbbeee..',
	'..bbvkbbbbee...',
	'..bbkkbbbb.....',
	'.bbbbbbbbb.....',
	'.ffbbbbbb......',
	'mmmfbbbb.......',
	'mmmmmbb........',
	'mnmmmb.........',
	'mmmmm..........',
	'.mmm...........',
] as const;

const cowColours = (coat: Coat): Record<string, string> => ({
	b: coat.body,
	e: coat.patch ?? coat.shade,
	f: coat.blaze,
	h: C.bulb,
	k: HOOF,
	m: coat.muzzle,
	n: '#7a4450',
	p: coat.patch ?? coat.body,
	// The light in an eye, only where the eye is dark on dark: on a pale face it left the eye a scowl.
	v: coat.dark ? C.star : HOOF,
	w: coat.dark || coat.patch ? C.star : HOOF,
});

/** Rows of letters over whatever is behind them, a one-pixel ink edge all round. */
function stamp(
	g: Ctx,
	rows: readonly string[],
	x: number,
	y: number,
	colour: Record<string, string>,
) {
	const each = (draw: (i: number, j: number, c: string) => void) =>
		rows.forEach((row, j) =>
			[...row].forEach((c, i) => c !== '.' && draw(x + i, y + j, colour[c])),
		);
	each((i, j) => {
		rect(g, i - 1, j, 3, 1, C.ink);
		rect(g, i, j - 1, 1, 3, C.ink);
	});
	each((i, j, c) => rect(g, i, j, 1, 1, c));
}

/** A cow's barrel, a row of it from its back down: where it starts and ends, a deep chest and a square rump. */
const BARREL = [
	[15, 45],
	[13, 47],
	[12, 48],
	[11, 48],
	...Array.from({ length: 8 }, () => [11, 49]),
	[12, 49],
	[12, 48],
	[13, 48],
	[15, 47],
	[18, 45],
] as const;

/** The patched coat's patches: how far down the barrel each begins, and where its rows start and end. */
const PATCHES = [
	{
		down: 0,
		rows: [
			[22, 31],
			[21, 32],
			[20, 33],
			[20, 34],
			[20, 35],
			[21, 35],
			[22, 35],
			[24, 35],
			[26, 34],
			[28, 33],
		],
	},
	{
		down: 0,
		rows: [
			[42, 45],
			[41, 47],
			[40, 48],
			[40, 48],
			[40, 49],
			[41, 49],
			[42, 49],
			[44, 49],
		],
	},
	{
		down: 10,
		rows: [
			[17, 19],
			[16, 21],
			[16, 22],
			[17, 21],
		],
	},
];

/** A Swiss cow from the side, grazing or looking at you, in one of the coats, its bell on a strap at its throat. */
function cow(g: Ctx, c: Cell, grazing: boolean, coat: Coat) {
	const base = c.y + c.h - 2;
	const back = base - 27;
	const leg = (x: number, tone: string) => {
		rect(g, c.x + x, base - 12, 4, 10, tone);
		rect(g, c.x + x, base - 2, 4, 2, HOOF);
	};
	// The far pair in shade, the udder between the legs, then the near pair.
	leg(20, coat.shade);
	leg(38, coat.shade);
	rect(g, c.x + 33, base - 11, 7, 4, C.heart);
	rect(g, c.x + 34, base - 7, 1, 1, C.heart);
	rect(g, c.x + 37, base - 7, 1, 1, C.heart);
	leg(14, coat.body);
	leg(44, coat.body);
	BARREL.forEach(([from, to], j) => {
		const tone = j < 2 ? coat.light : j > 13 ? coat.shade : coat.body;
		rect(g, c.x + from, back + j, to - from + 1, 1, tone);
	});
	// The thigh comes down over the belly's shade.
	rect(g, c.x + 42, back + 12, 6, 5, coat.body);
	if (coat.patch)
		for (const { down, rows } of PATCHES)
			rows.forEach(([from, to], j) =>
				rect(g, c.x + from, back + down + j, to - from + 1, 1, coat.patch!),
			);
	// Its tail hangs from the rump, a tuft at its end.
	rect(g, c.x + 50, back + 2, 1, 11, coat.shade);
	rect(g, c.x + 49, back + 12, 2, 5, coat.patch ?? HOOF);
	if (grazing) {
		// The neck reaches down to the grass.
		for (let j = 0; j < 12; j++)
			rect(g, c.x + 13 - Math.round(j * 0.5), back + 3 + j, 7, 1, coat.body);
	}
	ink(g, c);
	const bell = (x: number, y: number) =>
		stamp(g, ['.aa.', 'aaaa', 'addd'], x, y, { a: C.amber, d: C.amberDark });
	if (grazing) {
		bell(c.x + 13, back + 19);
		stamp(g, GRAZING, c.x + 1, base - 14, cowColours(coat));
	} else {
		bell(c.x + 6, back + 11);
		stamp(g, FACE, c.x + 1, back - 4, cowColours(coat));
	}
}

/** A person's frames side by side, this far apart: arms down, then a wave's two sways. */
const WAVE_STEP = 28;
/** Screen pixels an art pixel takes where a wave still shows: the half copy's threshold (rider-sprite.ts STEP_GLSL). */
const WAVE_PX = 0.45;

/** Someone at the verge, facing the road: the room's watcher, arms down and waving (draw-rider.ts). */
function person(g: Ctx, c: Cell, id: number) {
	const figure = dress({ id: `roadside-${id}`, name: '' });
	[2, 0, 1].forEach((frame, k) => {
		g.save();
		g.translate(c.x + k * WAVE_STEP + 12 - 30, c.y + c.h - 1 - 55);
		drawWatcher(g, figure, frame);
		g.restore();
	});
}

/** `wave`: how far along the sheet a person's waving frames are, 0 for anything that does not wave. */
type Kind = { cell: Cell; draw: (g: Ctx, c: Cell) => void; wave: number };

/** The sheet: every ART at whole size, in its order, then halved twice beside it. */
function sheet() {
	let x = 0;
	let y = 0;
	let row = 0;
	const seen: Record<string, number> = {};
	const draws: Record<string, (g: Ctx, c: Cell, i: number) => void> = {
		spruce: (g, c, i) => spruce(g, c, i * 31),
		leafy: (g, c, i) => leafy(g, c, i * 17),
		bush: (g, c) => bush(g, c),
		cow: (g, c, i) => cow(g, c, i % 2 === 0, COATS[(i >> 1) % COATS.length]),
		person: (g, c, i) => person(g, c, i),
	};
	const kinds: Kind[] = ART.map((art) => {
		const i = (seen[art.name] = (seen[art.name] ?? -1) + 1);
		// Three frames to a person, side by side; the kind is the first, arms down.
		const wave = art.name === 'person' ? WAVE_STEP : 0;
		const w = art.w + wave * 2;
		if (x + w > COLS) {
			x = 0;
			y += row;
			row = 0;
		}
		// Even edges, so the half and quarter copies line up with the whole.
		const cell = {
			x,
			y,
			w: art.w + (art.w % 4 ? 4 - (art.w % 4) : 0),
			h: art.h + (art.h % 4 ? 4 - (art.h % 4) : 0),
		};
		x += cell.w + wave * 2 + 4;
		row = Math.max(row, cell.h + 4);
		return { cell, draw: (g, c) => draws[art.name](g, c, i), wave };
	});
	const canvas = document.createElement('canvas');
	canvas.width = COLS * 1.75;
	canvas.height = ROWS;
	const g = canvas.getContext('2d', { willReadFrequently: true })!;
	for (const k of kinds) {
		g.save();
		g.beginPath();
		g.rect(k.cell.x, k.cell.y, k.cell.w + k.wave * 2, k.cell.h);
		g.clip();
		k.draw(g, k.cell);
		g.restore();
	}
	return { texture: stepped(canvas, COLS, ROWS), kinds };
}

/** Each thing's quad stands where its instance does, at its size, facing the eye; the far ones are not drawn. */
/** How far its green may stray from the sheet's, by what it is: a wood of spruces less than a leafy tree. */
const GREENS: Partial<Record<ArtName, number>> = {
	spruce: 0.5,
	leafy: 1,
	bush: 1,
};

const VERTEX = /* glsl */ `
	attribute vec4 aCell;
	attribute float aFlip;
	attribute float aWave;
	attribute float aTree;
	uniform float uTime;
	uniform float uCols;
	uniform float uHalfH;
	uniform float uReach;
	uniform vec3 uYou;
	uniform float uCheer;
	varying vec2 vUv;
	varying float vDepth;
	varying vec2 vShade;
	varying float vTop;
	${STEP_GLSL}
	void main() {
		vec4 mv = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
		float depth = -mv.z;
		// No two trees one green: each a little warmer and lighter, or cooler and deeper, by where it stands.
		vec2 foot = instanceMatrix[3].xz;
		float own = fract(sin(dot(foot, vec2(39.3468, 11.135))) * 24634.6345);
		vShade = vec2(1.0 + aTree * 0.3 * (own - 0.5), aTree * 0.55 * max(0.0, own - 0.45));
		vTop = aTree > 0.0 ? position.y : -1.0;
		float px = ${SPRITE_M.toFixed(3)} * projectionMatrix[1][1] * uHalfH / max(depth, 0.1);
		float d = spriteStep(px);
		mv.xy += (position.xy - vec2(0.5, 0.0)) * aCell.zw * ${SPRITE_M.toFixed(3)};
		float u = aFlip > 0.5 ? 1.0 - position.x : position.x;
		// A person waves now and then: a few seconds in eleven, the arm swaying, each on their own beat. As you come by they wave the whole way, and at a line you ride through they jump.
		vec4 cell = aCell;
		if (aWave > 0.0) {
			vec3 at = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
			float beat = fract(sin(dot(at.xz, vec2(12.9898, 78.233))) * 43758.5453);
			bool near = distance(at.xz, uYou.xz) < 26.0;
			if (near) mv.y += uCheer * 0.28 * abs(sin(uTime * 7.0 + beat * 6.28));
			if (near || fract(uTime / 11.0 + beat) < 0.3)
				cell.x += aWave * (fract(uTime * 2.2 + beat) < 0.5 ? 1.0 : 2.0);
		}
		vUv = vec2(
			spriteLeft(d, uCols) + (cell.x + u * cell.z) / d,
			(cell.y + (1.0 - position.y) * cell.w) / d
		);
		vDepth = depth;
		gl_Position = depth > uReach ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
	}`;

const frustum = new THREE.Frustum();
const viewProjection = new THREE.Matrix4();
const body = new THREE.Sphere(new THREE.Vector3(), 1);

/**
 * One of `wavers` (where each stands) is in `camera`'s view, near enough
 * that an art pixel takes at least WAVE_PX screen pixels on a drawing
 * buffer `halfH` pixels half high. Farther, the sprite is its quarter copy
 * and the arm no pixel of its own. `camera`'s matrices as last drawn.
 */
export function wavesInSight(
	wavers: readonly THREE.Vector3[],
	camera: THREE.PerspectiveCamera,
	halfH: number,
): boolean {
	if (wavers.length === 0) return false;
	const reach =
		(SPRITE_M * camera.projectionMatrix.elements[5] * halfH) / WAVE_PX;
	viewProjection.multiplyMatrices(
		camera.projectionMatrix,
		camera.matrixWorldInverse,
	);
	frustum.setFromProjectionMatrix(viewProjection);
	for (const p of wavers) {
		if (p.distanceToSquared(camera.position) > reach * reach) continue;
		body.center.set(p.x, p.y + 0.9, p.z); // a person's middle, a metre round
		if (frustum.intersectsSphere(body)) return true;
	}
	return false;
}

/**
 * The roadside, built a stretch at a time round where you are (`update`):
 * a long road holds a few stretches, never the whole of it.
 */
export function makeRoadside(
	route: Route,
	world: World,
	lines: readonly Line[] = [],
) {
	const s = sheet();
	const material = new THREE.ShaderMaterial({
		uniforms: {
			uMap: { value: s.texture },
			uSheet: { value: new THREE.Vector2(COLS * 1.75, ROWS) },
			uCols: { value: COLS },
			uHalfH: SPRITE_SCREEN.halfH,
			uReach: { value: REACH_M },
			uTime: MOTION.time,
			uYou: { value: new THREE.Vector3() },
			uCheer: { value: 0 },
			uAlpha: { value: 1 },
			uGrey: { value: 0 },
			uLight: SPRITE_LIGHT.light,
			uFog: SPRITE_LIGHT.fog,
			uFogK: SPRITE_LIGHT.fogK,
			uSnow: SPRITE_LIGHT.snow,
		},
		vertexShader: VERTEX,
		fragmentShader: SPRITE_FRAGMENT.replace(
			'varying float vDepth;',
			'varying float vDepth;\n\tvarying vec2 vShade;\n\tvarying float vTop;\n\tuniform float uSnow;',
		).replace(
			'rgb *= uLight;',
			`rgb = rgb * vShade.x + vec3(rgb.g * vShade.y, 0.0, 0.0);
		// Snow lies on the lit side of a crown, more of it towards the top, and leaves the green under it.
		if (uSnow > 0.5 && vTop >= 0.0 && c.g > c.r * 1.2)
			rgb = mix(rgb, vec3(0.84, 0.88, 1.0), 0.9 * step(0.2, c.g + 0.06 * vTop));
		rgb *= uLight;`,
		),
		side: THREE.DoubleSide,
	});
	const shade = shadeMaterial();
	const group = new THREE.Group();
	/** Each stretch standing, by its index: what it stands. */
	const stretches = new Map<number, Spot[]>();
	const placer = roadsidePlacer(route, world, lines);
	let drawn: { dispose(): void } | null = null;
	/** Where the people who wave stand, for `waving`. */
	let wavers: THREE.Vector3[] = [];

	/** Everything standing, as one instanced draw and its shade as another, whatever the stretches. */
	function redraw() {
		drawn?.dispose();
		const places = [...stretches.values()].flat();
		wavers = places
			.filter((p) => s.kinds[p.art].wave > 0)
			.map((p) => new THREE.Vector3(p.x, p.y, p.z));
		const geometry = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0);
		const cells = new Float32Array(places.length * 4);
		const flips = new Float32Array(places.length);
		const waves = new Float32Array(places.length);
		const trees = new Float32Array(places.length);
		places.forEach((p, i) => {
			const c = s.kinds[p.art].cell;
			cells.set([c.x, c.y, c.w, c.h], i * 4);
			flips[i] = p.flip ? 1 : 0;
			waves[i] = s.kinds[p.art].wave;
			trees[i] = GREENS[ART[p.art].name] ?? 0;
		});
		geometry.setAttribute(
			'aCell',
			new THREE.InstancedBufferAttribute(cells, 4),
		);
		geometry.setAttribute(
			'aFlip',
			new THREE.InstancedBufferAttribute(flips, 1),
		);
		geometry.setAttribute(
			'aWave',
			new THREE.InstancedBufferAttribute(waves, 1),
		);
		geometry.setAttribute(
			'aTree',
			new THREE.InstancedBufferAttribute(trees, 1),
		);
		const mesh = new THREE.InstancedMesh(geometry, material, places.length);
		const m = new THREE.Matrix4();
		places.forEach((p, i) =>
			mesh.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)),
		);
		mesh.frustumCulled = false;
		const shadows = shadowsOf(places, s, shade);
		const held = new THREE.Group().add(shadows.mesh, mesh);
		group.add(held);
		drawn = {
			dispose() {
				group.remove(held);
				mesh.dispose(); // its instances' buffers
				geometry.dispose();
				shadows.dispose();
			},
		};
	}

	return {
		group,
		/** Things standing now. */
		count: () => [...stretches.values()].reduce((n, b) => n + b.length, 0),
		/**
		 * Someone who waves stands in `camera`'s view near enough to see the
		 * arm (wavesInSight). They wave a few seconds in eleven, each on their
		 * own beat (VERTEX), so a frame a second shows the arm jump.
		 */
		waving: (camera: THREE.PerspectiveCamera) =>
			wavesInSight(wavers, camera, SPRITE_SCREEN.halfH.value),
		/**
		 * You are `d` along the road: the stretches round you stand, the rest
		 * go. One is built a frame, the nearest first, once the stage has
		 * settled the tiles it keeps off; `all` builds every one now, for a
		 * first frame or a picture.
		 */
		update(d: number, all = false) {
			const want = stretchesFor(d, route.length, !!route.loop);
			let changed = false;
			for (const b of stretches.keys())
				if (!want.includes(b)) {
					stretches.delete(b);
					changed = true;
				}
			for (const b of want) {
				if (stretches.has(b)) continue;
				// The stage settles a tile a frame (stage.ts); settling them here would be a stall.
				if (!all && !placer.ready(b)) continue;
				stretches.set(b, placer.spots(b));
				changed = true;
				if (!all) break;
			}
			if (changed) redraw();
		},
		/** Where you are, and whether a line's paper is flying: who stands near waves, and jumps. */
		cheer(you: THREE.Vector3, up: boolean) {
			material.uniforms.uYou.value.copy(you);
			material.uniforms.uCheer.value = up ? 1 : 0;
		},
		dispose() {
			drawn?.dispose();
			stretches.clear();
			material.dispose();
			shade.dispose();
			s.texture.dispose();
		},
	};
}

/** A soft patch of shade on the ground under each thing, so it stands on the land and not over it. */
function shadeMaterial() {
	return new THREE.ShaderMaterial({
		uniforms: {
			uShade: { value: new THREE.Color(C.shade) },
			uReach: { value: REACH_M },
		},
		vertexShader: /* glsl */ `
			varying vec2 vUv;
			varying float vDepth;
			void main() {
				vUv = uv;
				vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
				vDepth = -mv.z;
				gl_Position = projectionMatrix * mv;
			}`,
		fragmentShader: /* glsl */ `
			uniform vec3 uShade;
			uniform float uReach;
			varying vec2 vUv;
			varying float vDepth;
			void main() {
				float r = length(vUv - 0.5) * 2.0;
				float a = (1.0 - smoothstep(0.35, 1.0, r)) * 0.46 * (1.0 - smoothstep(uReach * 0.4, uReach * 0.8, vDepth));
				if (a < 0.01) discard;
				gl_FragColor = vec4(uShade, a);
				#include <colorspace_fragment>
			}`,
		transparent: true,
		depthWrite: false,
		polygonOffset: true,
		polygonOffsetFactor: -2,
		polygonOffsetUnits: -2,
	});
}

function shadowsOf(
	places: Spot[],
	s: ReturnType<typeof sheet>,
	material: THREE.ShaderMaterial,
) {
	const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
	const mesh = new THREE.InstancedMesh(geometry, material, places.length);
	const m = new THREE.Matrix4();
	const scale = new THREE.Vector3();
	const at = new THREE.Vector3();
	const q = new THREE.Quaternion();
	const up = new THREE.Vector3(0, 1, 0);
	const normal = new THREE.Vector3();
	places.forEach((p, i) => {
		const w = s.kinds[p.art].cell.w * SPRITE_M * 0.8;
		// Laid on the ground's own slope, so no half of it floats over a bank.
		q.setFromUnitVectors(up, normal.set(...p.normal));
		mesh.setMatrixAt(
			i,
			m.compose(at.set(p.x, p.y + 0.05, p.z), q, scale.set(w, 1, w * 0.5)),
		);
	});
	mesh.frustumCulled = false;
	mesh.renderOrder = 1;
	return {
		mesh,
		dispose() {
			mesh.dispose();
			geometry.dispose();
		},
	};
}
