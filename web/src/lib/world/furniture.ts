// Signs and the arches: their painted faces and the arch's shape. The ride
// draws its signs batched (boards.ts); the set pieces batch with the props (props/batch.ts).
import * as THREE from 'three';
import { yOf } from './geometry';
import { at } from '#lib/road/along.ts';
import { type Route } from '#lib/road/route.ts';
import { gradeStep } from '#lib/road/skyline.ts';
import { cloth, flat, makeSight, type Sight } from './materials';
import { merge, tint } from './model';
import { MOTION } from './pixel';
import type { Arch, Sign } from './setpieces';
import type { Style } from './styles';

export const FONT = 'Barlow, system-ui, sans-serif';

export type Painting = {
	cv: OffscreenCanvas | HTMLCanvasElement;
	x: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
};

// An OffscreenCanvas where the browser has one (Safari only since 16.4), a
// detached DOM canvas where it does not: a sign is never why the world fails.
function canvas2d(w: number, h: number): Painting {
	if (typeof OffscreenCanvas === 'function') {
		const cv = new OffscreenCanvas(w, h);
		return { cv, x: cv.getContext('2d') };
	}
	const cv = document.createElement('canvas');
	cv.width = w;
	cv.height = h;
	return { cv, x: cv.getContext('2d') };
}

export function paintedTexture(
	w: number,
	h: number,
	draw: (x: NonNullable<Painting['x']>) => void,
): THREE.CanvasTexture<Painting['cv']> {
	const { cv, x } = canvas2d(w, h);
	if (x) draw(x);
	const tex = new THREE.CanvasTexture(cv);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.anisotropy = 4;
	return tex;
}

/** Bold words centred at (at, y), as large as `size` and no wider than `most`. */
function words(
	x: NonNullable<Painting['x']>,
	text: string,
	at: number,
	y: number,
	size: number,
	most: number,
) {
	x.textAlign = 'center';
	x.textBaseline = 'middle';
	x.font = `bold ${size}px ${FONT}`;
	const wide = x.measureText(text).width;
	if (wide > most) x.font = `bold ${(size * most) / wide}px ${FONT}`;
	x.fillText(text, at, y);
}

/** A climb's board: how long and how steep, over its profile, each bar in its grade's step as the Skyline draws it. */
function paintClimb(
	x: NonNullable<Painting['x']>,
	sign: Sign,
	heights: readonly number[],
	stripe: string,
	W: number,
	H: number,
) {
	words(x, sign.lines[0], W * 0.27, H * 0.24, H * 0.24, W * 0.42);
	words(x, sign.lines[1], W * 0.74, H * 0.24, H * 0.24, W * 0.4);
	const bars = heights.length - 1;
	const lo = Math.min(...heights);
	const span = Math.max(...heights) - lo || 1;
	const run = Number.parseFloat(sign.lines[0]) * 1000;
	const [left, foot, wide, tall] = [W * 0.07, H * 0.9, W * 0.86, H * 0.46];
	const up = (h: number) => foot - tall * (0.1 + (0.9 * (h - lo)) / span);
	x.fillStyle = stripe;
	for (let i = 0; i < bars; i++) {
		const pct = ((heights[i + 1] - heights[i]) / (run / bars)) * 100;
		x.globalAlpha = 0.28 + 0.18 * gradeStep(pct);
		x.beginPath();
		x.moveTo(left + (wide * i) / bars, foot);
		x.lineTo(left + (wide * i) / bars, up(heights[i]));
		x.lineTo(left + (wide * (i + 1)) / bars, up(heights[i + 1]));
		x.lineTo(left + (wide * (i + 1)) / bars, foot);
		x.fill();
	}
	x.globalAlpha = 1;
	x.lineWidth = 6;
	x.beginPath();
	heights.forEach((h, i) => x.lineTo(left + (wide * i) / bars, up(h)));
	x.stroke();
}

/**
 * What a painted board is drawn in, words and arches: its face takes the sun
 * whichever way it looks, as a road sign throws light back. Turned away from
 * a low sun, white on blue went to blue on black.
 */
export function boardMaterial(map: THREE.Texture) {
	const m = new THREE.MeshLambertMaterial({ map });
	m.onBeforeCompile = (s) => {
		s.fragmentShader = s.fragmentShader.replace(
			'#include <normal_fragment_begin>',
			`#include <normal_fragment_begin>
			#if NUM_DIR_LIGHTS > 0
				normal = directionalLights[0].direction;
			#endif`,
		);
	};
	return m;
}

/** A sign's face, painted at W × H, the board's own proportions at 512 wide. */
export function paintSign(
	x: NonNullable<Painting['x']>,
	sign: Sign,
	look: Style['signs'][Sign['look']],
	W: number,
	H: number,
	stripe: string,
) {
	x.fillStyle = look.bg;
	x.fillRect(0, 0, W, H);
	if (sign.look === 'stone') {
		x.fillStyle = look.post;
		x.fillRect(0, 0, W, H * 0.24);
		x.fillStyle = look.fg;
		words(x, sign.lines[0], W / 2, H * 0.46, H * 0.3, W * 0.88);
		words(x, sign.lines[1], W / 2, H * 0.78, H * 0.24, W * 0.88);
		return;
	}
	x.strokeStyle = look.fg;
	x.lineWidth = 8;
	x.strokeRect(10, 10, W - 20, H - 20);
	x.fillStyle = look.fg;
	if (sign.heights) return paintClimb(x, sign, sign.heights, stripe, W, H);
	x.textAlign = 'center';
	x.textBaseline = 'middle';
	if (sign.look === 'distance') {
		// The finish's own chequers either end: what the metres count down to.
		const cell = H / 6;
		for (const left of [0, W - 2 * cell])
			for (let r = 0; r < 6; r++)
				x.fillRect(left + (r % 2) * cell, r * cell, cell, cell);
		words(x, sign.lines[0], W / 2, H / 2, H * 0.5, W - 5 * cell);
		return;
	}
	if (sign.look === 'tunnel') {
		// The pictogram: a hill's mouth with the road running into it.
		const r = H * 0.3;
		const cx = H * 0.55;
		const foot = H * 0.8;
		x.beginPath();
		x.arc(cx, H * 0.48, r, Math.PI, 0);
		x.lineTo(cx + r, foot);
		x.lineTo(cx - r, foot);
		x.fill();
		x.fillStyle = look.bg;
		x.beginPath();
		x.moveTo(cx - r * 0.7, foot);
		x.lineTo(cx - r * 0.12, H * 0.42);
		x.lineTo(cx + r * 0.12, H * 0.42);
		x.lineTo(cx + r * 0.7, foot);
		x.fill();
		x.fillStyle = look.fg;
		const mid = (W + H) / 2;
		words(x, sign.lines[0], mid, H * 0.36, H * 0.3, W - H * 1.25);
		words(x, sign.lines[1], mid, H * 0.7, H * 0.26, W - H * 1.25);
		return;
	}
	const lh = H / (sign.lines.length + 0.6);
	sign.lines.forEach((l, i) => {
		const size = Math.min(lh * 0.72, (W * 1.6) / Math.max(4, l.length));
		x.font = `bold ${size}px ${FONT}`;
		x.fillText(l, W / 2, lh * (i + 0.8));
	});
}

/** The arch's banner, painted at ARCH_PAINT's size. */
export const ARCH_PAINT = [1024, 160] as const;
/** Pixels of the banner's 1,024 its text keeps clear of: the posts stand over its ends, and beside them its checks or dots. */
const BANNER_MARGIN = 340;
/** Where the banner's checks or dots begin, clear of the post, and how wide they run. */
const TRIM_X = 64;
const TRIM_W = 96;

/** What an arch stands for, by its words: a finish carries the chequered flag's squares, a KOM the mountains jersey's red dots. */
const isFinish = (label: string) => label.includes('FINISH');
export const isKom = (label: string) => label.startsWith('KOM');

export function paintArch(
	x: NonNullable<Painting['x']>,
	text: string,
	style: Style,
) {
	const [W, H] = ARCH_PAINT;
	x.fillStyle = style.arch.panel;
	x.fillRect(0, 0, W, H);
	for (const left of [TRIM_X, W - TRIM_X - TRIM_W]) {
		if (isFinish(text)) {
			const cell = TRIM_W / 3;
			x.fillStyle = style.arch.text;
			for (let r = 0; r * cell < H; r++)
				for (let c = 0; c < 3; c++)
					if ((r + c) % 2 === 0)
						x.fillRect(left + c * cell, r * cell, cell, cell);
		} else if (isKom(text)) {
			x.fillStyle = style.arch.text;
			x.fillRect(left, 0, TRIM_W, H);
			x.fillStyle = style.props.warning;
			for (let r = 0; r < 5; r++)
				for (const c of r % 2 ? [0.5] : [0, 1]) {
					x.beginPath();
					x.arc(left + 20 + c * (TRIM_W - 40), 16 + r * 32, 13, 0, Math.PI * 2);
					x.fill();
				}
		}
	}
	x.fillStyle = style.arch.stripe;
	x.fillRect(0, 0, W, 10);
	x.fillRect(0, H - 10, W, 10);
	x.fillStyle = style.arch.text;
	// As large as the banner holds: a long pass's name is set smaller, never cut.
	let size = 96;
	do x.font = `bold ${size}px "Chakra Petch", ${FONT}`;
	while (x.measureText(text).width > W - BANNER_MARGIN && (size -= 6) > 40);
	x.textAlign = 'center';
	x.textBaseline = 'middle';
	x.fillText(text, W / 2, 84);
}

// The arch: ≥ 6 m clear, posts a metre outside the road edge, structural chrome — never glowing.
/** Metres from the road's centre to each post. */
const POST_M = 4.4;
/** The banner's middle over the road, its width, height and depth. */
const BANNER = { y: 7.0, w: 9.4, h: 1.4, d: 0.3 };
/** The flags along its top, metres from its middle. */
const ARCH_FLAGS = [-4.4, -2.2, 0, 2.2, 4.4];

/** Everything of an arch but its words, one model: feet, posts with a stripe down them, braces, the banner's box, and the flags on top. */
function archFrame(style: Style): THREE.BufferGeometry {
	const { chrome, stripe } = style.arch;
	const { stone, pole, flags } = style.props;
	const box = (w: number, h: number, d: number) =>
		new THREE.BoxGeometry(w, h, d);
	return merge([
		...[-1, 1].flatMap((side) => [
			tint(box(1.1, 0.5, 1.4).translate(side * POST_M, 0.05, 0), stone),
			tint(box(0.5, 7.6, 0.5).translate(side * POST_M, 3.8, 0), chrome),
			tint(box(0.16, 5.4, 0.56).translate(side * POST_M, 3.3, 0), stripe),
			tint(
				box(1.7, 0.16, 0.24)
					.rotateZ((side * -Math.PI) / 4)
					.translate(side * (POST_M - 0.7), 5.75, 0),
				chrome,
			),
		]),
		tint(box(BANNER.w, BANNER.h, BANNER.d).translate(0, BANNER.y, 0), chrome),
		tint(box(BANNER.w + 0.5, 0.18, 0.62).translate(0, 7.78, 0), chrome),
		...ARCH_FLAGS.flatMap((x, i) => [
			tint(
				new THREE.CylinderGeometry(0.035, 0.035, 1.5, 5).translate(x, 8.55, 0),
				pole,
			),
			cloth(x + 0.03, 9.25, 1.15, 0.7, flags[i % flags.length]),
		]),
	]);
}

/** The clock an arch's flags wave on where no stage gives it one: a game's round, a sprint's banner. */
const CLOCK: Sight = { ...makeSight(), uTime: MOTION.time };

/** An arch in two draws: its frame, and its words on the banner's two faces. */
export function arch(
	route: Route,
	a: Arch,
	style: Style,
	sight = CLOCK,
): THREE.Group {
	const g = new THREE.Group();
	g.add(new THREE.Mesh(archFrame(style), flat(sight, { cloth: true })));
	const tex = paintedTexture(...ARCH_PAINT, (x) =>
		paintArch(x, a.label, style),
	);
	const off = BANNER.d / 2 + 0.01;
	const front = new THREE.PlaneGeometry(BANNER.w, BANNER.h);
	const back = front.clone().rotateY(Math.PI).translate(0, BANNER.y, -off);
	const faces = merge([front.translate(0, BANNER.y, off), back]);
	g.add(new THREE.Mesh(faces, boardMaterial(tex)));
	g.position.set(a.x, yOf(route, a.y) + 0.1, a.z);
	g.rotation.y = Math.atan2(a.turn[1], a.turn[0]) + Math.PI;
	return g;
}

/** An arch across the road at metre `m`, square to it, facing the rider coming up to it. */
export function archOnRoad(
	route: Route,
	m: number,
	label: string,
	style: Style,
	sight?: Sight,
): THREE.Group {
	const p = at(route, m);
	return arch(
		route,
		{
			x: p.x,
			y: p.ele,
			z: p.z,
			turn: [-Math.cos(p.heading), -Math.sin(p.heading)],
			label,
		},
		style,
		sight,
	);
}
