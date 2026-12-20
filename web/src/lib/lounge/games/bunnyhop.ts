/**
 * Bunny hop: thirty seconds down a farm road on one button. Tap to hop the
 * potholes, logs, cow pats and cattle grids in the way; land on one and you
 * stumble and lose your speed. Every clean hop in a row is worth more. The
 * road gets faster, and the day's seed sets what lies where.
 */
import { hash3 } from '#lib/lounge/hash.ts';
import { LOUNGE as C, SKIES } from '#lib/lounge/palette.ts';
import {
	ellipse,
	outlined,
	rect,
	text,
	textWidth,
	type Ctx,
} from '#lib/lounge/pixel.ts';
import { SCREEN_W as W, type Game, type Pop, type Sound } from './game';
import { drawRacer } from './racer';

export const RUN_SEC = 30;
/** Metres a second at the start and at the end. */
const SPEED_FROM = 8;
const SPEED_TO = 13;
/** A stumble drops you to this, and the road brings you back over this long. */
const STUMBLE_SPEED = 3;
export const STUMBLE_SEC = 1.2;
/** A hop's time in the air and its height; the wheels' time down before the next. */
export const AIR_SEC = 0.55;
const PEAK_PX = 12;
export const LAND_SEC = 0.3;
/** A press this early still hops, the moment the wheels are ready. */
const EARLY_SEC = 0.12;
/** Metres either side of the bottom bracket that must clear a thing. */
export const CLEAR_M = 0.75;
/** Points for a clean hop, and the most a streak multiplies them by. */
export const CLEAN = 20;
export const MAX_MULT = 4;
/** Metres a pixel of road is worth, and where the rider stands on screen. */
const PX_PER_M = 4;
const RIDER_X = 40;
const ROAD_Y = 80;

export type Thing = 'pothole' | 'log' | 'pat' | 'grid';
export const LENGTH_M: Record<Thing, number> = {
	pothole: 1.5,
	log: 1,
	pat: 1,
	grid: 2.5,
};

export interface Bump {
	/** Metres along the road to its near edge. */
	at: number;
	is: Thing;
	done?: 'clean' | 'hit';
}

export interface Run {
	t: number;
	metres: number;
	bumps: Bump[];
	/** Seconds into the hop, or -1 with the wheels down; seconds since they landed. */
	air: number;
	down: number;
	/** Seconds left of a press waiting for the wheels to be ready. */
	early: number;
	wasHeld: boolean;
	/** Seconds left of a stumble. */
	stumble: number;
	streak: number;
	best: number;
	points: number;
	/** What happened this step, for the cabinet's sound. */
	last?: Sound;
}

/** What lies on the road on a day: 8 to 17 m of clear road after each thing. */
export function bumpsOf(seed: number): Bump[] {
	const out: Bump[] = [];
	let at = 25;
	for (let i = 0; at < 450; i++) {
		const r = hash3(seed, i, 13);
		const is: Thing =
			r < 0.3 ? 'pothole' : r < 0.55 ? 'log' : r < 0.8 ? 'pat' : 'grid';
		out.push({ at, is });
		at += LENGTH_M[is] + 8 + Math.floor(hash3(seed, i, 17) * 10);
	}
	return out;
}

export const newRun = (seed = 0): Run => ({
	t: 0,
	metres: 0,
	bumps: bumpsOf(seed),
	air: -1,
	down: LAND_SEC,
	early: 0,
	wasHeld: false,
	stumble: 0,
	streak: 0,
	best: 0,
	points: 0,
});

export const over = (r: Run): boolean => r.t >= RUN_SEC;
export const scoreOf = (r: Run): number => Math.floor(r.metres) + r.points;
export const multOf = (streak: number): number =>
	Math.min(MAX_MULT, 1 + Math.floor(streak / 4));

/** The wheels' height off the road, in pixels: a parabola through the hop. */
export const heightOf = (r: Run): number =>
	r.air < 0 ? 0 : (4 * PEAK_PX * r.air * (AIR_SEC - r.air)) / AIR_SEC ** 2;

export function speedOf(r: Run): number {
	const road =
		SPEED_FROM + (SPEED_TO - SPEED_FROM) * Math.min(1, r.t / RUN_SEC);
	const k = r.stumble / STUMBLE_SEC;
	return road + (STUMBLE_SPEED - road) * k;
}

export function step(r: Run, dt: number, held: boolean): Run {
	if (over(r)) return r;
	const next: Run = {
		...r,
		t: Math.min(RUN_SEC, r.t + dt),
		metres: r.metres + speedOf(r) * dt,
		stumble: Math.max(0, r.stumble - dt),
		early: Math.max(0, r.early - dt),
		wasHeld: held,
		last: undefined,
	};
	if (r.air >= 0) {
		next.air = r.air + dt;
		if (next.air >= AIR_SEC) {
			next.air = -1;
			next.down = 0;
		}
	} else next.down = r.down + dt;
	if (held && !r.wasHeld) next.early = EARLY_SEC;
	if (next.early > 0 && next.air < 0 && next.down >= LAND_SEC) {
		next.air = 0;
		next.early = 0;
		next.last = 'hop';
	}
	const low = heightOf(next) < 2;
	let changed = false;
	const bumps = r.bumps.map((b) => {
		if (b.done) return b;
		const from = b.at - CLEAR_M;
		const to = b.at + LENGTH_M[b.is] + CLEAR_M;
		if (low && next.metres >= from && next.metres <= to) {
			changed = true;
			next.stumble = STUMBLE_SEC;
			next.streak = 0;
			next.last = 'miss';
			return { ...b, done: 'hit' as const };
		}
		if (next.metres > to) {
			changed = true;
			next.streak += 1;
			next.best = Math.max(next.best, next.streak);
			next.points += CLEAN * multOf(next.streak - 1);
			if (next.last !== 'miss') next.last = 'hit';
			return { ...b, done: 'clean' as const };
		}
		return b;
	});
	if (changed) next.bumps = bumps;
	return next;
}

const screenX = (r: Run, at: number) =>
	Math.round(RIDER_X + (at - r.metres) * PX_PER_M);

/** A thing on the road, its near edge at `x`. */
function bump(g: Ctx, x: number, b: Bump) {
	const w = Math.round(LENGTH_M[b.is] * PX_PER_M);
	const y = ROAD_Y;
	if (b.is === 'pothole') {
		ellipse(g, x + w / 2, y, w / 2 + 1, 1, C.woodDark);
		ellipse(g, x + w / 2, y, w / 2, 1, C.ink);
		rect(g, x + 1, y - 1, w - 1, 1, C.woodLight);
	} else if (b.is === 'log') {
		outlined(g, [[x, y - 3, w + 2, 3, C.wood]], C.ink);
		rect(g, x, y - 3, w + 2, 1, C.woodLight);
		rect(g, x + w + 1, y - 3, 1, 3, C.woodTop);
	} else if (b.is === 'pat') {
		ellipse(g, x + w / 2, y - 1, w / 2 + 1, 1, C.woodDark);
		rect(g, x + 1, y - 2, w - 1, 1, C.woodDark);
		rect(g, x + 1, y - 2, 1, 1, C.wood);
	} else {
		rect(g, x - 1, y - 1, w + 2, 2, C.ink);
		for (let i = 0; i < w; i += 2) rect(g, x + i, y - 1, 1, 2, C.cable);
		rect(g, x - 2, y - 4, 1, 5, C.woodDark);
		rect(g, x + w + 1, y - 4, 1, 5, C.woodDark);
	}
}

function draw(g: Ctx, r: Run) {
	// A summer sky, a far red barn on green hills, the fence, the farm road.
	SKIES.day.forEach((c, i) => rect(g, 0, i * 8, W, 8, c));
	rect(g, 0, 40, W, 10, SKIES.day[4]);
	const far = r.metres * 0.6;
	for (let x = 0; x < W; x++) {
		const h =
			8 +
			Math.round(4 * Math.sin((x + far) / 19) + 2 * Math.sin((x + far) / 7));
		rect(g, x, 50 - h, 1, h, C.leafDark);
	}
	const barn = Math.round(W + 30 - ((r.metres * 1.2) % (W + 60)));
	outlined(
		g,
		[
			[barn, 36, 14, 9, C.red],
			[barn - 1, 34, 16, 2, C.woodDark],
			[barn + 1, 32, 12, 2, C.woodDark],
			[barn + 3, 30, 8, 2, C.woodDark],
			[barn + 5, 40, 4, 5, C.woodDark],
		],
		C.ink,
	);
	rect(g, barn + 6, 37, 2, 2, C.amber);
	rect(g, 0, 50, W, 18, C.leaf);
	const rows = Math.round(r.metres * 2) % 10;
	for (let x = -rows; x < W; x += 10) rect(g, x, 54, 5, 1, C.leafLight);
	// The fence: posts and two rails, passing a little slower than the road.
	const post = Math.round(r.metres * PX_PER_M * 0.85) % 14;
	rect(g, 0, 59, W, 1, C.woodLight);
	rect(g, 0, 63, W, 1, C.woodLight);
	for (let x = -post; x < W; x += 14) {
		rect(g, x, 57, 2, 11, C.wood);
		rect(g, x, 57, 2, 1, C.woodTop);
	}
	// The road: packed gravel, its grass edge and the stones going by.
	rect(g, 0, 68, W, 22, C.rugLine);
	rect(g, 0, 68, W, 1, C.leafDark);
	rect(g, 0, 69, W, 1, C.woodTop);
	const grit = Math.round(r.metres * PX_PER_M);
	for (let i = 0; i < 16; i++) {
		const x = (((i * 37 - grit) % W) + W) % W;
		rect(g, x, 72 + ((i * 5) % 15), 1, 1, C.woodTop);
		rect(g, (x + 11) % W, 71 + ((i * 7) % 16), 2, 1, C.woodLight);
	}
	for (const b of r.bumps) {
		const x = screenX(r, b.at);
		if (x > -16 && x < W + 4) bump(g, x, b);
	}
	// The rider, a shadow under the wheels while they are off the road.
	const lift = Math.round(heightOf(r));
	if (lift > 1) rect(g, RIDER_X - 9, ROAD_Y, 19, 1, C.woodLight);
	const wobble = r.stumble > 0 ? Math.sin(r.t * 40) * 0.12 : 0;
	drawRacer(g, RIDER_X, ROAD_Y - lift, {
		crank: r.metres * 0.9,
		tilt: r.air >= 0 ? 0.08 : wobble,
	});
	const score = String(scoreOf(r));
	text(g, score, W - textWidth(score) - 3, 3, C.amber);
	text(g, String(Math.ceil(RUN_SEC - r.t)), 3, 3, C.paper);
	if (r.streak >= 4) {
		const mult = `X${multOf(r.streak)}`;
		text(g, mult, Math.round((W - textWidth(mult)) / 2), 3, C.teal);
	}
}

/** A clean hop's points over the rider, or a stumble. */
function pop(before: Run, after: Run): Pop | undefined {
	const at = { x: RIDER_X + 2, y: ROAD_Y - 30 - Math.round(heightOf(after)) };
	if (after.last === 'miss') return { ...at, text: 'OUCH', bad: true };
	if (after.points > before.points)
		return { ...at, text: `+${after.points - before.points}` };
}

export const BUNNY_HOP: Game<Run> = {
	id: 'bunnyhop',
	name: 'Bunny hop',
	how: 'Thirty seconds down a farm road. Tap to hop the potholes, logs, cow pats and cattle grids before your wheels reach them.',
	most: 9999,
	button: 'Tap to hop',
	done: 'FINISH',
	start: newRun,
	step,
	over,
	score: scoreOf,
	sound: (_before, after) => after.last,
	pop,
	draw,
};
