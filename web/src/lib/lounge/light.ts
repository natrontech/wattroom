/**
 * How the lounge is lit: baked into the still picture whenever the lamp, the
 * stove, the sky or the room changes. Every pixel steps its colour up toward
 * the warm or cool light that reaches it, or down into the dark, by whole
 * bands split by an ordered dither. So light falls on the things it reaches,
 * with no blend between pixels and a few extra colours for each material.
 */
import { BAYER } from '#lib/lounge/pixel.ts';
import type { Sky } from '#lib/lounge/palette.ts';

/** A light's reach: an ellipse, on the wall, on the floor, or on both. */
export interface Light {
	x: number;
	y: number;
	rx: number;
	ry: number;
	power: number;
	/** The window at night: moonlight, against the room's amber. */
	cool?: boolean;
	on?: 'wall' | 'floor';
}

/** How far a colour may step either way, and how far each step takes it. */
export const BANDS = 3;
const LIT_STEP = 0.13;
const DARK_STEP = 0.17;

/**
 * The dark the lights lift, toward the room's edges only: a dither spread over
 * the middle reads as grain on a pale wall. Day has none, for the same reason.
 */
export const DARKNESS: Record<Sky, { base: number; edge: number }> = {
	night: { base: 0, edge: 0.8 },
	dusk: { base: 0, edge: 0.55 },
	day: { base: 0, edge: 0 },
};

/**
 * The dark with the lamp off: the edges go down, so the stove, the window
 * and the lanterns keep their pools of light. The middle stays readable: the
 * shade it falls to is a night blue (draw-room.ts), not black.
 */
export function darknessOf(sky: Sky, lampOn: boolean, neon = false) {
	if (neon) return { base: -0.2, edge: 0.45 };
	if (lampOn) return DARKNESS[sky];
	if (sky === 'night') return { base: -0.15, edge: 0.75 };
	if (sky === 'dusk') return { base: -0.1, edge: 0.6 };
	return DARKNESS.day;
}

function reach(l: Light, x: number, y: number, floorRow: number): number {
	if (l.on === 'wall' && y >= floorRow) return 0;
	if (l.on === 'floor' && y < floorRow) return 0;
	const dx = (x - l.x) / l.rx;
	const dy = (y - l.y) / l.ry;
	const d = dx * dx + dy * dy;
	return d >= 1 ? 0 : l.power * (1 - d) * (1 - d);
}

/** The light on one pixel: its step, -BANDS to BANDS, and whether the moon gave most of it. */
export function stepAt(
	x: number,
	y: number,
	lights: readonly Light[],
	dark: { base: number; edge: number },
	room: { w: number; h: number; floorRow: number },
): { step: number; cool: boolean } {
	let warm = 0;
	let cool = 0;
	for (const l of lights) {
		const r = reach(l, x, y, room.floorRow);
		if (l.cool) cool += r;
		else warm += r;
	}
	const ex = Math.abs(x / room.w - 0.5) * 2;
	const ey = Math.abs(y / room.h - 0.5) * 2;
	const edge = Math.max(ex, ey);
	const level = dark.base - dark.edge * edge * edge + warm + cool;
	const threshold = BAYER[(y & 3) * 4 + (x & 3)] / 16;
	const step = Math.floor(level * BANDS + threshold);
	return {
		step: Math.max(-BANDS, Math.min(BANDS, step)),
		cool: cool > warm,
	};
}

/**
 * Every pixel's step and whether the moon lit it, as stepAt gives them, for
 * a whole room at once: each light adds its reach over its own box only,
 * warm and cool summed apart in the order stepAt sums them, so the picture
 * comes out the same to the bit, with no light visiting a pixel it misses.
 */
export function lightField(
	lights: readonly Light[],
	dark: { base: number; edge: number },
	room: { w: number; h: number; floorRow: number },
): { step: Int8Array; moon: Uint8Array } {
	const { w, h, floorRow } = room;
	const warm = new Float64Array(w * h);
	const cool = new Float64Array(w * h);
	for (const l of lights) {
		const sum = l.cool ? cool : warm;
		const top = l.on === 'floor' ? floorRow : 0;
		const bottom = l.on === 'wall' ? floorRow - 1 : h - 1;
		const y0 = Math.max(top, Math.ceil(l.y - l.ry));
		const y1 = Math.min(bottom, Math.floor(l.y + l.ry));
		const x0 = Math.max(0, Math.ceil(l.x - l.rx));
		const x1 = Math.min(w - 1, Math.floor(l.x + l.rx));
		for (let y = y0; y <= y1; y++) {
			const dy = (y - l.y) / l.ry;
			const dy2 = dy * dy;
			for (let x = x0, i = y * w + x0; x <= x1; x++, i++) {
				const dx = (x - l.x) / l.rx;
				const d = dx * dx + dy2;
				if (d < 1) sum[i] += l.power * (1 - d) * (1 - d);
			}
		}
	}
	const step = new Int8Array(w * h);
	const moon = new Uint8Array(w * h);
	for (let y = 0, i = 0; y < h; y++) {
		const ey = Math.abs(y / h - 0.5) * 2;
		for (let x = 0; x < w; x++, i++) {
			const ex = Math.abs(x / w - 0.5) * 2;
			const edge = Math.max(ex, ey);
			const level = dark.base - dark.edge * edge * edge + warm[i] + cool[i];
			const threshold = BAYER[(y & 3) * 4 + (x & 3)] / 16;
			const at = Math.floor(level * BANDS + threshold);
			step[i] = Math.max(-BANDS, Math.min(BANDS, at));
			moon[i] = cool[i] > warm[i] ? 1 : 0;
		}
	}
	return { step, moon };
}

const rgb = (hex: string) => [
	parseInt(hex.slice(1, 3), 16),
	parseInt(hex.slice(3, 5), 16),
	parseInt(hex.slice(5, 7), 16),
];

/** Bake `lights` into what is on `g`, in place. */
export function bakeLight(
	g: CanvasRenderingContext2D,
	lights: readonly Light[],
	dark: { base: number; edge: number },
	room: { w: number; h: number; floorRow: number },
	colours: { warm: string; cool: string; shade: string },
) {
	const picture = g.getImageData(0, 0, room.w, room.h);
	const px = picture.data;
	const warm = rgb(colours.warm);
	const cool = rgb(colours.cool);
	const shade = rgb(colours.shade);
	const toned = new Map<number, number>();
	const field = lightField(lights, dark, room);
	for (let p = 0, i = 0; p < field.step.length; p++, i += 4) {
		const step = field.step[p];
		if (!step) continue;
		const moon = field.moon[p];
		const was = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2];
		const key = was * 16 + (step + BANDS) * 2 + moon;
		let now = toned.get(key);
		if (now === undefined) {
			const to = step < 0 ? shade : moon ? cool : warm;
			const k = step < 0 ? -step * DARK_STEP : step * LIT_STEP;
			const mix = (v: number, c: number) => Math.round(v + (c - v) * k);
			now =
				(mix(px[i], to[0]) << 16) |
				(mix(px[i + 1], to[1]) << 8) |
				mix(px[i + 2], to[2]);
			toned.set(key, now);
		}
		px[i] = now >> 16;
		px[i + 1] = (now >> 8) & 255;
		px[i + 2] = now & 255;
	}
	g.putImageData(picture, 0, 0);
}
