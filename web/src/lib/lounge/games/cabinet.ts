/**
 * What the cabinet draws over every game: the call-outs that rise off a
 * grab or a hit, a jolt on a miss, the start screen's prompt and the card a
 * run ends on. The game draws the world; this draws the arcade.
 */
import { LOUNGE as C } from '#lib/lounge/palette.ts';
import {
	bigGlyph,
	rect,
	text,
	textWidth,
	type Ctx,
} from '#lib/lounge/pixel.ts';
import { SCREEN_H as H, SCREEN_W as W, type Pop } from './game';

/** How long a call-out rises, and how far. */
export const POP_SEC = 0.8;
const POP_RISE = 8;
/** How long a miss jolts the screen. */
export const SHAKE_SEC = 0.25;

/** Text with a one-pixel ink edge, so it reads on any game's picture. */
export function inkText(g: Ctx, s: string, x: number, y: number, c: string) {
	for (const [dx, dy] of [
		[-1, 0],
		[1, 0],
		[0, -1],
		[0, 1],
		[1, 1],
	])
		text(g, s, x + dx, y + dy, C.ink);
	text(g, s, x, y, c);
}

/** A live call-out: what it says and how long it has been up. */
export interface Rising extends Pop {
	age: number;
}

export function drawPops(g: Ctx, pops: readonly Rising[]) {
	for (const p of pops) {
		const k = Math.min(1, p.age / POP_SEC);
		// Out fast, then hanging: the rise eases out over its life.
		const y = Math.round(p.y - POP_RISE * (1 - (1 - k) * (1 - k)));
		if (k > 0.8 && Math.floor(p.age * 20) % 2) continue;
		const w = textWidth(p.text);
		const x = Math.max(2, Math.min(W - w - 2, Math.round(p.x - w / 2)));
		inkText(g, p.text, x, y, p.bad ? C.redLight : C.amber);
	}
}

/** The screen's offset this frame, `left` seconds into a jolt. */
export function shakeAt(left: number): [number, number] {
	if (left <= 0) return [0, 0];
	const n = Math.floor(left * 60);
	return [n % 2 ? 2 : -2, n % 3 === 0 ? 1 : 0];
}

/** A word twice the font's size, centred on a row. */
function big(g: Ctx, s: string, y: number, c: string) {
	let x = Math.round((W - textWidth(s) * 2) / 2);
	for (const ch of s) {
		bigGlyph(g, ch, x + 1, y + 1, 2, C.ink);
		bigGlyph(g, ch, x, y, 2, c);
		x += (textWidth(ch) + 1) * 2;
	}
}

/** A band across the screen's middle, inked top and bottom. */
function band(g: Ctx, y: number, h: number) {
	rect(g, 0, y - 1, W, h + 2, C.ink);
	rect(g, 0, y, W, h, C.screen);
	rect(g, 0, y, W, 1, C.frame);
	rect(g, 0, y + h - 1, W, 1, C.frame);
}

/** The start screen: the game's first frame, and a prompt that blinks. */
export function drawReady(g: Ctx, t: number) {
	band(g, 36, 17);
	if (Math.floor(t * 2) % 2 === 0) {
		const s = 'TAP OR SPACE';
		inkText(g, s, Math.round((W - textWidth(s)) / 2), 42, C.paper);
	}
}

/** The card a run ends on: the game's word, the score, and a new best. */
export function drawOver(
	g: Ctx,
	word: string,
	score: number,
	best: boolean,
	t: number,
) {
	band(g, 26, 38);
	big(g, word, 31, C.amber);
	const s = String(score);
	inkText(g, s, Math.round((W - textWidth(s)) / 2), 47, C.paper);
	if (best && Math.floor(t * 3) % 2 === 0) {
		const b = 'NEW BEST';
		inkText(g, b, Math.round((W - textWidth(b)) / 2), 56, C.teal);
	}
}

/**
 * Sizes a 160-wide screen to the biggest whole multiple of itself its box
 * holds, so every pixel of the game is the same number of screen pixels. A
 * box under twice the width takes the screen at its own width.
 */
export function wholeScale(canvas: HTMLCanvasElement) {
	const box = canvas.parentElement!;
	const fit = () => {
		const room = box.clientWidth;
		const k = Math.floor(room / W);
		canvas.style.width = `${k >= 2 ? k * W : room}px`;
		canvas.style.height = `${((k >= 2 ? k * W : room) * H) / W}px`;
	};
	const watch = new ResizeObserver(fit);
	watch.observe(box);
	fit();
	return () => watch.disconnect();
}
