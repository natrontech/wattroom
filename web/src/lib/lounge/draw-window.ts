/**
 * The window: a synthwave horizon under the viewer's own sky, the crew's
 * weather over it, and whatever the clock flies past it (moments.ts).
 * Everything that moves here is a function of the clock, so the scene keeps
 * no particles of its own.
 */
import {
	LOUNGE as C,
	SUNS,
	mixed,
	skyBands,
	type Sky,
} from '#lib/lounge/palette.ts';
import { disc, dot, line, rect, type Ctx } from '#lib/lounge/pixel.ts';
import type { SceneInput } from '#lib/lounge/scene.ts';
import type { Flyby, Procession } from '#lib/lounge/moments.ts';
import type { Weather } from '#lib/lounge/state.ts';
import { hash3 } from '#lib/lounge/hash.ts';
import {
	drawSillVisitor,
	drawWindowVisitor,
} from '#lib/lounge/draw-visitors.ts';

/** The glass, in the stage's coordinates; its frame and sill are drawn with the room. */
export const WINDOW = { X: 118, Y: 10, W: 84, H: 44 } as const;
const { X, Y, W, H } = WINDOW;
const HORIZON = Y + 30;
const SUN_X = 160;

export function drawWindow(g: Ctx, s: SceneInput) {
	g.save();
	g.beginPath();
	g.rect(X, Y, W, H);
	g.clip();
	g.drawImage(backdrop(s.sky, s.weather), X, Y, W, H, X, Y, W, H);
	stars(g, s);
	buildings(g, s);
	ground(g, s);
	if (s.day?.booegg) booegg(g, s, s.day.booegg);
	if (s.day?.procession) procession(g, s, s.day.procession);
	if (s.flyby) flyby(g, s, s.flyby);
	weather(g, s);
	pastTheWindow(g, s);
	drawWindowVisitor(g, s);
	g.restore();
	drawSillVisitor(g, s);
}

/** What the calendar sends past the glass: blossom, leaves, or fireworks. */
function pastTheWindow(g: Ctx, s: SceneInput) {
	if (s.moment === 'blossom' || s.moment === 'leaves') {
		const blossom = s.moment === 'blossom';
		const hues = blossom
			? [C.heart, C.paper]
			: [C.amber, C.amberDark, C.redLight];
		for (let i = 0; i < 26; i++) {
			const fall = (hash3(i, 5, 1) * H + (s.still ? 0 : s.t * 7)) % H;
			const sway = s.still ? 0 : Math.sin(s.t * 1.2 + i) * 4;
			rect(
				g,
				X + hash3(i, 5, 2) * W + sway - fall * 0.3,
				Y + fall,
				blossom ? 1 : 2,
				1,
				hues[i % hues.length],
			);
		}
	}
	if (s.moment !== 'newyear' && s.moment !== 'august') return;
	const hues =
		s.moment === 'august'
			? [C.redLight, C.paper, C.red]
			: [C.amber, C.teal, C.heart, C.lilac];
	const BURST_SEC = 2.6;
	for (let b = 0; b < 3; b++) {
		const clock = (s.still ? 1.3 : s.t) / BURST_SEC + b / 3;
		const slot = Math.floor(clock) + b * 40;
		const age = clock - Math.floor(clock);
		const cx = X + 10 + hash3(slot, b, 1) * (W - 20);
		const cy = Y + 6 + hash3(slot, b, 2) * 18;
		const hue = hues[Math.floor(hash3(slot, b, 3) * hues.length)];
		if (age < 0.2) {
			rect(g, cx, cy + (0.2 - age) * 60, 1, 2, C.bulb);
			continue;
		}
		const r = (age - 0.2) * 16;
		for (let i = 0; i < 12; i++) {
			if (age > 0.75 && i % 2) continue;
			const a = (i / 12) * Math.PI * 2;
			dot(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r + age * 3, hue);
		}
	}
}

/** Across the window at the moment the slot gives, the same on every screen. */
function flyby(g: Ctx, s: SceneInput, { kind, f, dir, riders = 5 }: Flyby) {
	const along = dir > 0 ? f : 1 - f;
	const x = Math.round(X - 12 + along * (W + 24));
	const blink = s.still || Math.floor(s.t * 2) % 2 === 0;
	if (kind === 'plane') {
		rect(g, x - 4, Y + 8, 9, 1, C.lilac);
		rect(g, x - dir * 3, Y + 6, 1, 2, C.lilac);
		if (blink) dot(g, x + dir * 4, Y + 8, C.heart);
	} else if (kind === 'birds')
		for (let i = 0; i < 4; i++) {
			const bx = x - dir * i * 6;
			const by = Y + 12 + (i % 2) * 3;
			const up = !s.still && Math.floor(s.t * 6 + i) % 2 === 0;
			dot(g, bx - 1, by - (up ? 1 : 0), C.ink);
			dot(g, bx, by, C.ink);
			dot(g, bx + 1, by - (up ? 1 : 0), C.ink);
		}
	else if (kind === 'balloon') {
		const y = Y + 16 + Math.round(Math.sin(f * 6) * 2);
		disc(g, x, y, 5, C.bookC);
		rect(g, x - 1, y - 5, 2, 11, C.amber);
		line(g, x - 3, y + 4, x - 1, y + 8, C.ink);
		line(g, x + 3, y + 4, x + 1, y + 8, C.ink);
		rect(g, x - 1, y + 8, 3, 2, C.wood);
	} else if (kind === 'peloton')
		// A bunch on the road at the horizon, very far off: the crew's own
		// riders while its session runs.
		for (let i = 0; i < riders; i++) {
			const rx = x - dir * i * 4;
			const bob = !s.still && Math.floor(s.t * 6 + i) % 2 === 0 ? 1 : 0;
			rect(g, rx, HORIZON + 3 - bob, 1, 2, [C.teal, C.amber, C.heart][i % 3]);
			dot(g, rx - 1, HORIZON + 5, C.lilac);
			dot(g, rx + 1, HORIZON + 5, C.lilac);
		}
	else {
		const y = Y + 9 + Math.round(Math.sin(f * 9) * 3);
		rect(g, x - 4, y, 9, 2, C.lilac);
		rect(g, x - 2, y - 2, 5, 2, C.tealLight);
		if (blink) {
			g.globalAlpha = 0.4;
			g.fillStyle = C.tealLight;
			g.beginPath();
			g.moveTo(x - 2, y + 2);
			g.lineTo(x + 2, y + 2);
			g.lineTo(x + 6, HORIZON);
			g.lineTo(x - 6, HORIZON);
			g.closePath();
			g.fill();
			g.globalAlpha = 1;
		}
	}
}

/** The Böögg's place on the horizon, right of the sun. */
const BOOEGG_X = X + 64;
const BOOEGG_GONE_SEC = 7200;

/**
 * Sechseläuten: the Böögg on its pyre from noon; at six the pyre burns, the
 * flames climb until its head bursts, then they sink to embers by eight.
 */
function booegg(
	g: Ctx,
	s: SceneInput,
	{ since, boom }: { since: number; boom: number },
) {
	const cx = BOOEGG_X;
	const top = HORIZON - 4;
	rect(g, cx - 4, top, 9, 4, C.woodDark);
	rect(g, cx - 3, top + 1, 7, 1, C.wood);
	rect(g, cx - 4, top + 3, 9, 1, C.wood);
	const burst = since >= boom;
	// Once its head goes, the rest of it goes with the fire: a stake is left.
	if (burst) rect(g, cx, top - 6, 1, 6, C.ink);
	else {
		rect(g, cx - 2, top - 6, 5, 6, C.snow);
		dot(g, cx, top - 4, C.ink);
		dot(g, cx, top - 2, C.ink);
		rect(g, cx - 1, top - 9, 3, 3, C.snow);
		dot(g, cx + 1, top - 8, C.amber);
		rect(g, cx - 2, top - 10, 5, 1, C.ink);
		rect(g, cx - 1, top - 12, 3, 2, C.ink);
	}
	if (since < 0) return;
	const k = s.still ? 0 : Math.floor(s.t * 8);
	// The flames climb to the head, then sink to embers.
	const climb = burst
		? Math.max(0, 1 - (since - boom) / (BOOEGG_GONE_SEC - boom))
		: Math.min(1, 0.3 + since / boom);
	for (let c = -4; c <= 4; c++) {
		const tall = Math.round(
			climb * (10 - Math.abs(c) * 1.6) * (0.7 + hash3(k, c, 13) * 0.5),
		);
		for (let r = 0; r < tall; r++)
			dot(
				g,
				cx + c,
				top + 2 - r,
				r < tall * 0.35 ? C.bulb : r < tall * 0.7 ? C.amber : C.redLight,
			);
	}
	if (climb < 0.2)
		for (let c = -3; c <= 3; c += 2) dot(g, cx + c, top + 2, C.redLight);
	// The bang: the head's pieces fly for three seconds.
	const age = since - boom;
	if (age >= 0 && age < 3)
		for (let i = 0; i < 10; i++) {
			const a = (i / 10) * Math.PI * 2;
			const r = 2 + age * 5;
			dot(
				g,
				cx + Math.cos(a) * r,
				top - 9 + Math.sin(a) * r + age * age,
				i % 2 ? C.snow : C.amber,
			);
		}
	// Smoke drifts off to the left.
	for (let i = 0; i < 4; i++) {
		const rise = ((s.still ? 0 : s.t * 3) + i * 4) % 16;
		dot(g, cx - Math.round(rise / 3), top - 10 - rise, C.cable);
	}
}

/** A procession's children: how many, and how far apart. */
const CHILDREN = 6;
const CHILD_GAP = 7;
/** The row their feet walk on, on the near ground. */
const LANE = Y + H - 5;

/**
 * Children crossing the near ground: on 1 March, Chalandamarz, in blue
 * smocks and red caps ringing cowbells; in early November, at dusk, with
 * their Räbeliechtli on sticks.
 */
function procession(g: Ctx, s: SceneInput, { kind, f }: Procession) {
	const span = W + CHILDREN * CHILD_GAP + 8;
	const lead = Math.round(X - 4 + f * span);
	for (let i = 0; i < CHILDREN; i++) {
		const x = lead - i * CHILD_GAP;
		const step = !s.still && Math.floor(s.t * 5 + i) % 2 === 0;
		rect(g, x, LANE - 1, 1, step ? 2 : 1, C.pantsDark);
		rect(g, x + 2, LANE - 1, 1, step ? 1 : 2, C.pantsDark);
		rect(g, x, LANE - 4, 3, 3, kind === 'bells' ? C.bookB : C.cable);
		rect(g, x, LANE - 6, 3, 2, C.heart);
		if (kind === 'bells') {
			rect(g, x, LANE - 7, 3, 1, C.red);
			rect(g, x + 3, LANE - 3 + (step ? 0 : 1), 2, 2, C.amber);
		} else {
			dot(g, x + 3, LANE - 4, C.woodLight);
			dot(g, x + 4, LANE - 5, C.woodLight);
			rect(
				g,
				x + 4,
				LANE - 8,
				2,
				2,
				s.still || hash3(i, Math.floor(s.t * 4), 5) > 0.2 ? C.bulb : C.amber,
			);
		}
	}
}

/**
 * The sky, its sun and the mountains change only with the sky itself, and
 * drawn pixel by pixel they were most of a frame: each sky is drawn once.
 */
const backdrops = new Map<string, HTMLCanvasElement>();

/** The theme changed: every sky is drawn again in its colours. */
export function forgetBackdrops() {
	backdrops.clear();
}

function backdrop(kind: Sky, over: Weather): HTMLCanvasElement {
	const key = `${kind}:${over}`;
	let made = backdrops.get(key);
	if (made) return made;
	made = document.createElement('canvas');
	made.width = X + W;
	made.height = Y + H;
	const g = made.getContext('2d')!;
	sky(g, kind, over === 'clear');
	mountains(g, over === 'snow');
	backdrops.set(key, made);
	return made;
}

function sky(g: Ctx, kind: Sky, clear: boolean) {
	const bands = skyBands(kind, clear);
	const rows = HORIZON - Y;
	for (let y = 0; y < rows; y++) {
		const f = (y / rows) * bands.length;
		const b = Math.min(bands.length - 1, Math.floor(f));
		// A checker row where two bands meet: pixel art's gradient.
		if (f - b > 0.78 && b < bands.length - 1)
			for (let x = 0; x < W; x++)
				dot(g, X + x, Y + y, (x + y) & 1 ? bands[b + 1] : bands[b]);
		else rect(g, X, Y + y, W, 1, bands[b]);
	}
	if (kind === 'day') {
		// High over the roofs, where the night's sits on the horizon.
		if (!clear) return;
		disc(g, SUN_X + 24, Y + 9, 6, SUNS.day[0]);
		disc(g, SUN_X + 24, Y + 9, 4, C.paper);
		return;
	}
	const [top, bottom] = SUNS[kind];
	const r = 13;
	for (let dy = 1; dy <= r; dy++) {
		if (dy <= 7 && dy % 3 === 0) continue;
		const w = Math.floor(Math.sqrt(r * r - dy * dy));
		rect(g, SUN_X - w, HORIZON - dy, w * 2 + 1, 1, dy > r / 2 ? top : bottom);
	}
}

/** Ground under snow: white by day, as much of it as the night lets through. */
const snowed = (c: string) => mixed(c, C.snow, 0.8);

function mountains(g: Ctx, white: boolean) {
	const colour = white ? snowed(C.mountain) : C.mountain;
	for (let x = 0; x < W; x++) {
		const h = Math.round(
			5 + 3 * Math.sin(x * 0.11) + 2 * Math.sin(x * 0.27 + 1),
		);
		rect(g, X + x, HORIZON - h, 1, h, colour);
	}
}

/** Above the sun's top and the mountains, so drawing them after hides nothing. */
function stars(g: Ctx, s: SceneInput) {
	if (s.weather !== 'clear' || s.sky !== 'night') return;
	for (let i = 0; i < 26; i++) {
		const twinkle = s.still ? 1 : Math.sin(s.t * 1.3 + i * 4);
		if (twinkle > -0.6)
			dot(
				g,
				X + Math.floor(hash3(i, 1, 9) * W),
				Y + 1 + Math.floor(hash3(i, 2, 9) * 18),
				twinkle > 0.7 ? C.star : C.lilac,
			);
	}
}

function buildings(g: Ctx, s: SceneInput) {
	// Buildings are seeded; a lit window changes every few seconds.
	for (let x = 0, i = 0; x < W; i++) {
		const w = 3 + Math.floor(hash3(i, 7, 1) * 5);
		const h = 4 + Math.floor(hash3(i, 7, 2) * 11);
		rect(g, X + x, HORIZON - h, w, h, C.city);
		const era = s.still ? 0 : Math.floor(s.t / 5 + i * 0.37);
		for (let wy = HORIZON - h + 2; wy < HORIZON - 1; wy += 3)
			for (let wx = X + x + 1; wx < X + x + w - 1; wx += 2)
				if (hash3(wx, wy, era) > 0.74)
					dot(g, wx, wy, s.sky === 'day' ? C.paper : C.amber);
		x += w + (hash3(i, 7, 3) < 0.3 ? 1 : 0);
	}
}

function ground(g: Ctx, s: SceneInput) {
	const white = s.weather === 'snow';
	const [field, lines] = white
		? [snowed(C.ground), snowed(C.grid)]
		: [C.ground, C.grid];
	rect(g, X, HORIZON, W, Y + H - HORIZON, field);
	const scroll = s.still ? 0 : (s.t * 0.35) % 1;
	const deep = Y + H - HORIZON - 1;
	for (let n = 0; n < 5; n++) {
		const p = (n + scroll) / 5;
		rect(g, X, HORIZON + 1 + Math.floor(deep * p * p), W, 1, lines);
	}
	for (let k = -7; k <= 7; k++)
		line(g, SUN_X, HORIZON, SUN_X + k * 14, Y + H, lines);
}

function weather(g: Ctx, s: SceneInput) {
	if (s.weather === 'rain')
		for (let i = 0; i < 70; i++) {
			const fall =
				((hash3(i, 3, 1) * (H + 8) + (s.still ? 0 : s.t * 75)) % (H + 8)) - 4;
			const x =
				X + ((hash3(i, 3, 2) * (W + 24) - fall * 0.24 + W + 24) % (W + 24));
			rect(g, x, Y + fall, 1, 3, C.rain);
		}
	if (s.weather === 'snow')
		for (let i = 0; i < 50; i++) {
			const fall = (hash3(i, 4, 1) * H + (s.still ? 0 : s.t * 9)) % H;
			const x = X + hash3(i, 4, 2) * W + (s.still ? 0 : Math.sin(s.t + i) * 2);
			dot(g, x, Y + fall, C.snow);
		}
}
