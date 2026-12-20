/**
 * Pump: five tyres on the workshop's floor pump, one hold each. Hold to
 * pump and the needle climbs in a surge on every stroke; let go and the
 * tyre scores by how close it came to the pressure it wants. Hold on too
 * long and it bursts. The day's seed sets the tyres and what each wants.
 */
import { hash3 } from '#lib/lounge/hash.ts';
import { LOUNGE as C } from '#lib/lounge/palette.ts';
import {
	bigGlyph,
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

export const TYRES = 5;
/** One stroke of the pump's handle. */
export const STROKE_SEC = 0.36;
/** Each kind of tyre: the pressures it wants, in bar, and how fast the needle climbs. */
export const KINDS = {
	road: { from: 5.5, to: 7.5, rate: 2.2 },
	gravel: { from: 2.6, to: 3.8, rate: 1.3 },
	mtb: { from: 1.6, to: 2.4, rate: 0.9 },
} as const;
export type Kind = keyof typeof KINDS;
/** This far over what it wants, a tyre bursts. */
export const BURST_BAR = 1.5;
/** A tyre right on its pressure, and what each tenth of a bar off costs. */
export const PERFECT = 100;
const PER_TENTH = 12;
/** How long a tyre waits for its first stroke, and the pause after it. */
export const WAIT_SEC = 6;
export const PAUSE_SEC = 1.1;
/** The gauge's top, in bar. */
const GAUGE_BAR = 10;

export interface Tyre {
	kind: Kind;
	want: number;
	bar: number;
	/** Scored, once it is done; a burst or a tyre never pumped scores nothing. */
	points?: number;
	burst?: boolean;
}

export interface Run {
	/** The tyre on the pump, TYRES once they are all done. */
	i: number;
	/** Seconds since this tyre came on, and of pumping it. */
	since: number;
	pumped: number;
	pumping: boolean;
	wasHeld: boolean;
	tyres: Tyre[];
	last?: Sound;
}

/** The day's five tyres: a road tyre in every two, then gravel and mountain bike. */
export function tyresOf(seed: number): Tyre[] {
	return Array.from({ length: TYRES }, (_, i) => {
		const r = hash3(seed, i, 23);
		const kind: Kind = r < 0.45 ? 'road' : r < 0.75 ? 'gravel' : 'mtb';
		const { from, to } = KINDS[kind];
		const want =
			Math.round((from + (to - from) * hash3(seed, i, 29)) * 10) / 10;
		return { kind, want, bar: 0 };
	});
}

export const newRun = (seed = 0): Run => ({
	i: 0,
	since: 0,
	pumped: 0,
	pumping: false,
	wasHeld: false,
	tyres: tyresOf(seed),
});

export const over = (r: Run): boolean => r.i >= TYRES;
export const scoreOf = (r: Run): number =>
	r.tyres.reduce((sum, t) => sum + (t.points ?? 0), 0);

/** What a tyre at `bar` scores when it wants `want`. */
export const pointsOf = (bar: number, want: number): number =>
	Math.max(0, PERFECT - Math.round(Math.abs(bar - want) * 10 * PER_TENTH));

/** The needle's climb a second, `held` seconds into pumping: a surge on each down-stroke. */
export const rateAt = (kind: Kind, held: number): number =>
	KINDS[kind].rate * (1 + 0.8 * Math.sin((2 * Math.PI * held) / STROKE_SEC));

const done = (t: Tyre) => t.points !== undefined;

export function step(r: Run, dt: number, held: boolean): Run {
	if (over(r)) return r;
	const next: Run = {
		...r,
		since: r.since + dt,
		wasHeld: held,
		last: undefined,
	};
	const tyre = r.tyres[r.i];
	const settle = (t: Tyre, last: Sound) => {
		next.tyres = r.tyres.map((x, k) => (k === r.i ? t : x));
		next.pumping = false;
		next.since = 0;
		next.last = last;
	};
	if (done(tyre)) {
		// The pause after a tyre, then the next one on the pump.
		if (next.since >= PAUSE_SEC) {
			next.i = r.i + 1;
			next.since = 0;
			next.pumped = 0;
		}
		return next;
	}
	if (!r.pumping) {
		if (held && !r.wasHeld) {
			next.pumping = true;
			next.pumped = 0;
		} else if (next.since >= WAIT_SEC) settle({ ...tyre, points: 0 }, 'miss');
		return next;
	}
	if (!held) {
		const points = pointsOf(tyre.bar, tyre.want);
		settle(
			{ ...tyre, points },
			points >= 90 ? 'bull' : points >= 50 ? 'hit' : 'miss',
		);
		return next;
	}
	next.pumped = r.pumped + dt;
	const bar = tyre.bar + Math.max(0, rateAt(tyre.kind, r.pumped)) * dt;
	if (bar > tyre.want + BURST_BAR) {
		settle({ ...tyre, bar, points: 0, burst: true }, 'burst');
		return next;
	}
	next.tyres = r.tyres.map((x, k) => (k === r.i ? { ...tyre, bar } : x));
	if (Math.floor(next.pumped / STROKE_SEC) > Math.floor(r.pumped / STROKE_SEC))
		next.last = 'pump';
	return next;
}

/** A pressure as the readout shows it: one decimal. */
const barText = (bar: number) => (Math.round(bar * 10) / 10).toFixed(1);

/** The wheel in the stand: a tyre that fills out as it takes air, or hangs burst. */
function wheel(g: Ctx, t: Tyre | undefined, t0: number) {
	const cx = 38;
	const cy = 55;
	// The stand's clamp and its legs on the floor.
	rect(g, cx - 1, cy, 3, 26, C.cable);
	rect(g, cx - 8, 80, 17, 2, C.ink);
	rect(g, cx - 3, cy - 2, 7, 4, C.ink);
	if (!t) return;
	const full = Math.min(1, t.bar / t.want);
	const tyreC = t.burst ? C.pants : C.ink;
	for (let r = 19; r <= 21; r++) ring(g, cx, cy, r, tyreC);
	if (!t.burst && full > 0.6) ring(g, cx, cy, 22, C.ink);
	ring(g, cx, cy, 18, C.slate);
	ring(g, cx, cy, 17, C.cable);
	ring(g, cx, cy, 16, C.lilac);
	for (let k = 0; k < 8; k++) {
		const a = (k * Math.PI) / 4 + t0;
		line(g, cx, cy, cx + Math.cos(a) * 15, cy + Math.sin(a) * 15, C.cable);
	}
	disc(g, cx, cy, 2, C.paper);
	rect(g, cx, cy, 1, 1, C.ink);
	// The tyre's sidewall label and, burst, the split in it.
	text(g, t.kind.toUpperCase(), cx - textWidth(t.kind) / 2, cy - 30, C.paper);
	if (t.burst) {
		rect(g, cx + 14, cy - 16, 4, 3, C.amber);
		rect(g, cx + 15, cy - 15, 2, 1, C.ink);
	}
}

/** The floor pump: its barrel, the handle up or down the stroke, and its gauge. */
function pump(g: Ctx, r: Run, t: Tyre | undefined) {
	const x = 128;
	const travel = r.pumping
		? Math.round(5 + 5 * Math.cos((2 * Math.PI * r.pumped) / STROKE_SEC))
		: 0;
	// The hose from the foot round to the valve.
	line(g, x - 2, 80, 90, 84, C.ink);
	line(g, 90, 84, 66, 76, C.ink);
	line(g, 66, 76, 56, 60, C.ink);
	rect(g, 55, 58, 2, 3, C.cable);
	outlined(
		g,
		[
			[x - 9, 80, 19, 2, C.cable],
			[x - 2, 30, 5, 50, C.red],
		],
		C.ink,
	);
	rect(g, x - 2, 30, 1, 50, C.redLight);
	rect(g, x, 20 + travel, 1, 10, C.cable);
	outlined(g, [[x - 8, 18 + travel, 17, 3, C.woodLight]], C.ink);
	rect(g, x - 8, 18 + travel, 17, 1, C.woodTop);
	// The gauge on the barrel: ten bar round three quarters of its face.
	const gx = x;
	const gy = 62;
	disc(g, gx, gy, 10, C.ink);
	disc(g, gx, gy, 9, C.paper);
	const angle = (bar: number) =>
		Math.PI * 0.75 + (Math.min(bar, GAUGE_BAR) / GAUGE_BAR) * Math.PI * 1.5;
	for (let b = 0; b <= GAUGE_BAR; b++) {
		const a = angle(b);
		rect(
			g,
			gx + Math.round(Math.cos(a) * 8),
			gy + Math.round(Math.sin(a) * 8),
			1,
			1,
			C.ink,
		);
	}
	if (!t) return;
	const want = angle(t.want);
	line(
		g,
		gx + Math.cos(want) * 6,
		gy + Math.sin(want) * 6,
		gx + Math.cos(want) * 9,
		gy + Math.sin(want) * 9,
		C.teal,
	);
	const a = angle(t.bar);
	line(g, gx, gy, gx + Math.cos(a) * 7, gy + Math.sin(a) * 7, C.red);
	rect(g, gx, gy, 1, 1, C.ink);
}

function draw(g: Ctx, r: Run) {
	// The workshop: a pegboard with its tools, and the floor's boards.
	rect(g, 0, 0, W, H, C.wallDark);
	rect(g, 4, 4, W - 8, 70, C.cork);
	for (let y = 7; y < 72; y += 4)
		for (let x = 7; x < W - 6; x += 4) rect(g, x, y, 1, 1, C.corkDark);
	// A spanner, open at the top, and a screwdriver on their hooks.
	outlined(
		g,
		[
			[71, 10, 2, 13, C.cable],
			[69, 7, 6, 4, C.cable],
			[70, 22, 4, 3, C.cable],
		],
		C.ink,
	);
	rect(g, 71, 7, 2, 2, C.cork);
	rect(g, 71, 10, 1, 12, C.lilac);
	outlined(
		g,
		[
			[90, 8, 3, 8, C.red],
			[91, 16, 1, 9, C.cable],
		],
		C.ink,
	);
	rect(g, 90, 8, 1, 8, C.redLight);
	rect(g, 0, 78, W, 12, C.floor);
	for (let x = 0; x < W; x += 26) rect(g, x, 78, 1, 12, C.floorDark);
	rect(g, 0, 78, W, 1, C.floorLight);
	const tyre = r.tyres[Math.min(r.i, TYRES - 1)];
	const on = over(r) ? undefined : tyre;
	wheel(g, on, r.since * (on?.points === undefined ? 0 : 1));
	pump(g, r, on);
	// The readout between them: the pressure now, big, and what the tyre wants.
	if (on) {
		const now = barText(on.bar);
		let x = Math.round(80 - (textWidth(now) * 2 + 2) / 2);
		for (const ch of now) {
			bigGlyph(g, ch, x + 1, 37, 2, C.ink);
			bigGlyph(g, ch, x, 36, 2, on.burst ? C.redLight : C.paper);
			x += (textWidth(ch) + 1) * 2;
		}
		const aim = `AIM ${barText(on.want)}`;
		text(g, aim, Math.round(80 - textWidth(aim) / 2), 50, C.teal);
	}
	// The five tyres along the top: a ring each, filled by how well it went.
	r.tyres.forEach((t, k) => {
		const x = 8 + k * 9;
		ring(g, x, 9, 3, k === r.i ? C.paper : C.ink);
		if (t.points !== undefined)
			disc(
				g,
				x,
				9,
				2,
				t.points >= 90 ? C.amber : t.points >= 50 ? C.teal : C.red,
			);
	});
	const score = String(scoreOf(r));
	text(g, score, W - textWidth(score) - 3, 3, C.amber);
}

/** A tyre's points over the readout, or what went wrong with it. */
function pop(before: Run, after: Run): Pop | undefined {
	const was = before.tyres[before.i];
	const now = after.tyres[before.i];
	if (!now || done(was) || !done(now)) return;
	const at = { x: 80, y: 62 };
	if (now.burst) return { ...at, text: 'BANG', bad: true };
	if (!before.pumping) return { ...at, text: 'FLAT', bad: true };
	if (!now.points)
		return { ...at, text: now.bar < now.want ? 'SOFT' : 'HARD', bad: true };
	return { ...at, text: `+${now.points}`, bad: now.points < 50 };
}

export const PUMP: Game<Run> = {
	id: 'pump',
	name: 'Pump',
	how: 'Five tyres on the floor pump. Hold to pump, let go at the pressure the tyre wants, and don’t hold on so long it bursts.',
	most: TYRES * PERFECT,
	button: 'Hold to pump, let go to stop',
	done: 'PUMPED',
	start: newRun,
	step,
	over,
	score: scoreOf,
	sound: (_before, after) => after.last,
	pop,
	draw,
};
