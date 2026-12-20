/**
 * Cadence: thirty seconds on the velodrome's boards, on one button. Tap as
 * each pedal stroke passes the bottom of the crank; the cadence climbs from
 * 60 to about 120 rpm, in surges the day's seed sets. Right on the stroke is
 * worth more than near it, a stroke let go by or a tap on nothing breaks
 * the streak, and every ten in a row multiply what each is worth.
 */
import { hash3 } from '#lib/lounge/hash.ts';
import { LOUNGE as C } from '#lib/lounge/palette.ts';
import {
	disc,
	line,
	outlined,
	rect,
	ring,
	text,
	textWidth,
	type Ctx,
} from '#lib/lounge/pixel.ts';
import {
	SCREEN_H as H,
	SCREEN_W as W,
	type Game,
	type Pop,
	type Sound,
} from './game';
import { drawRacer } from './racer';

export const RUN_SEC = 30;
/** How far off a stroke a tap may land, in seconds, for each call. */
export const PERFECT_SEC = 0.06;
export const GOOD_SEC = 0.13;
export const POINTS = { perfect: 50, good: 20 } as const;
export const MAX_MULT = 4;
/** The crank on screen: its middle and its radius. */
const CX = 34;
const CY = 44;
const CR = 20;
const RIDER_X = 112;
const TRACK_Y = 82;

export interface Run {
	t: number;
	/** Turns of the cranks so far; stroke k passes the bottom at k turns. */
	revs: number;
	/** The first stroke not yet hit or let go by. */
	next: number;
	wasHeld: boolean;
	streak: number;
	best: number;
	points: number;
	/** Seconds since the last stroke hit right on it, for the crank's flash. */
	flash: number;
	seed: number;
	/** What this step did, for the cabinet's sound and call-out. */
	last?: Sound;
	call?: 'perfect' | 'good' | 'miss';
}

export const newRun = (seed = 0): Run => ({
	t: 0,
	revs: 0,
	next: 1,
	wasHeld: false,
	streak: 0,
	best: 0,
	points: 0,
	flash: 1,
	seed,
});

/** Turns a second at a moment: one to two over the run, a seeded surge on top. */
export function rateAt(t: number, seed = 0): number {
	const a = seed ? hash3(seed, 5, 1) * 6.283 : 0;
	const f = 0.35 + (seed ? hash3(seed, 5, 2) : 0.5) * 0.3;
	return 1 + t / RUN_SEC + 0.15 * Math.sin(t * f + a);
}

export const over = (r: Run): boolean => r.t >= RUN_SEC;
export const scoreOf = (r: Run): number => r.points;
export const multOf = (streak: number): number =>
	Math.min(MAX_MULT, 1 + Math.floor(streak / 10));

export function step(r: Run, dt: number, held: boolean): Run {
	if (over(r)) return r;
	const rate = rateAt(r.t, r.seed);
	const next: Run = {
		...r,
		t: Math.min(RUN_SEC, r.t + dt),
		revs: r.revs + rate * dt,
		flash: r.flash + dt,
		wasHeld: held,
		last: undefined,
		call: undefined,
	};
	const miss = () => {
		next.streak = 0;
		next.last = 'miss';
		next.call = 'miss';
	};
	// A stroke gone by further than a good tap could reach is let go.
	if ((next.revs - next.next) / rate > GOOD_SEC) {
		next.next += 1;
		miss();
	}
	if (held && !r.wasHeld) {
		const k = Math.max(next.next, Math.round(next.revs));
		const off = Math.abs(next.revs - k) / rate;
		if (off > GOOD_SEC) miss();
		else {
			const call = off <= PERFECT_SEC ? 'perfect' : 'good';
			next.next = k + 1;
			next.points += POINTS[call] * multOf(next.streak);
			next.streak += 1;
			next.best = Math.max(next.best, next.streak);
			next.call = call;
			next.last =
				next.streak % 10 === 0 && next.streak / 10 < MAX_MULT
					? 'attack'
					: call === 'perfect'
						? 'bull'
						: 'hit';
			if (call === 'perfect') next.flash = 0;
		}
	}
	return next;
}

/** The pedal's angle at a number of turns: at the bottom on every whole turn. */
const pedalAt = (revs: number) => 2 * Math.PI * revs + Math.PI / 2;

function draw(g: Ctx, r: Run) {
	// The velodrome at night: the crowd up in its tiers, the rail, the boards.
	rect(g, 0, 0, W, H, C.wallDark);
	const shirts = [
		C.cushionA,
		C.cushionB,
		C.cushionC,
		C.cushionD,
		C.heart,
		C.amber,
	];
	// The top row stays dark for the clock and the score.
	for (let row = 1; row < 5; row++) {
		rect(g, 0, 6 + row * 6, W, 1, C.wall);
		for (let x = (row % 2) * 3; x < W; x += 6) {
			const c = shirts[Math.floor(hash3(x, row, 31) * shirts.length)];
			const bob = Math.floor(r.t * 3 + x + row) % 7 === 0 ? 1 : 0;
			rect(g, x, 3 + row * 6 - bob, 2, 1, C.heart);
			rect(g, x, 4 + row * 6 - bob, 2, 2, c);
		}
	}
	rect(g, 0, 36, W, 2, C.ink);
	rect(g, 0, 37, W, 1, C.cable);
	// The boards, running by at the cadence, and the track's lines.
	rect(g, 0, 38, W, 52, C.wood);
	const run = Math.round(r.revs * 14);
	for (let y = 40; y < H; y += 3) {
		const off = (run + y * 7) % 24;
		for (let x = -off; x < W; x += 24) rect(g, x, y, 1, 2, C.woodDark);
		rect(g, 0, y + 2, W, 1, C.woodLight);
	}
	rect(g, 0, 58, W, 1, C.red);
	rect(g, 0, 66, W, 1, C.ink);
	rect(g, 0, 86, W, 4, C.sofa);
	drawRacer(g, RIDER_X, TRACK_Y, { crank: pedalAt(r.revs) });
	// The crank as a clock: the stroke's mark at the bottom, the pedal going round.
	disc(g, CX, CY, CR + 3, C.ink);
	disc(g, CX, CY, CR + 2, C.screen);
	const lit = r.flash < 0.12;
	ring(g, CX, CY, CR, lit ? C.amber : C.cable);
	// The stroke's window: a tap anywhere in the teal lands right on it.
	const window = PERFECT_SEC * rateAt(r.t, r.seed) * 2 * Math.PI;
	for (let a = -window; a <= window; a += 0.02) {
		const ang = Math.PI / 2 + a;
		for (const d of [0, 1])
			rect(
				g,
				CX + Math.round(Math.cos(ang) * (CR - d)),
				CY + Math.round(Math.sin(ang) * (CR - d)),
				1,
				1,
				C.teal,
			);
	}
	outlined(g, [[CX - 1, CY + CR - 3, 3, 7, lit ? C.amber : C.paper]], C.ink);
	const a = pedalAt(r.revs);
	const px = CX + Math.cos(a) * (CR - 6);
	const py = CY + Math.sin(a) * (CR - 6);
	line(g, CX, CY, px, py, C.lilac);
	disc(g, CX, CY, 2, C.lilac);
	outlined(g, [[Math.round(px) - 2, Math.round(py) - 1, 5, 3, C.amber]], C.ink);
	// The cadence under the crank, the clock and the score over the crowd.
	const rpm = `${Math.round(rateAt(r.t, r.seed) * 60)} RPM`;
	text(g, rpm, CX - Math.round(textWidth(rpm) / 2), CY + CR + 6, C.paper);
	const score = String(r.points);
	text(g, score, W - textWidth(score) - 3, 3, C.amber);
	text(g, String(Math.ceil(RUN_SEC - r.t)), 3, 3, C.paper);
	if (r.streak >= 10) {
		const mult = `X${multOf(r.streak)}`;
		text(g, mult, Math.round((W - textWidth(mult)) / 2), 3, C.teal);
	}
}

/** The call for a tap, on the boards beside the crank, clear of the pedal. */
function pop(_before: Run, after: Run): Pop | undefined {
	if (!after.call) return;
	return {
		x: 76,
		y: 46,
		text: after.call.toUpperCase(),
		bad: after.call === 'miss',
	};
}

export const CADENCE: Game<Run> = {
	id: 'cadence',
	name: 'Cadence',
	how: 'Thirty seconds on the boards. Tap as each pedal passes the mark at the bottom; the cadence climbs from 60 to about 120 rpm.',
	most: 9999,
	button: 'Tap on each pedal stroke',
	done: 'FINISH',
	start: newRun,
	step,
	over,
	score: scoreOf,
	sound: (_before, after) => after.last,
	pop,
	draw,
};
