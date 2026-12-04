/**
 * What the calendar puts in the room (moments.ts): Easter's eggs hidden
 * where a rider has to look for them, Samichlaus's bread man and sack, the
 * lanterns and the flag of the first of August, and confetti. All of it is
 * drawn with the room, but for what falls and the fondue's steam.
 */
import { LOUNGE as C } from '#lib/lounge/palette.ts';
import {
	dot,
	ellipse,
	line,
	outlined,
	pool,
	rect,
	type Ctx,
} from '#lib/lounge/pixel.ts';
import type { SceneInput } from '#lib/lounge/scene.ts';
import {
	BITES,
	giftOf,
	type Breakfast,
	type Moment,
} from '#lib/lounge/moments.ts';
import { hash3 } from '#lib/lounge/hash.ts';

/** Tucked behind and under things: none of them in the open. */
const EGGS = [
	[28, 80, 'heart'],
	[99, 81, 'teal'],
	[217, 83, 'amber'],
	[284, 25, 'lilac'],
	[188, 106, 'heart'],
	[71, 42, 'amber'],
] as const;

function eggs(g: Ctx) {
	for (const [x, y, hue] of EGGS) {
		outlined(
			g,
			[
				[x + 1, y, 2, 1, C[hue]],
				[x, y + 1, 4, 3, C[hue]],
			],
			C.ink,
		);
		rect(g, x, y + 2, 4, 1, C.paper);
	}
}

/** The bread man on the table, mandarins beside him, a red sack by the desk. */
function samichlaus(g: Ctx) {
	outlined(
		g,
		[
			[158, 102, 4, 4, C.amberDark],
			[156, 106, 8, 3, C.amberDark],
			[157, 109, 6, 2, C.amberDark],
		],
		C.ink,
	);
	dot(g, 159, 103, C.ink);
	dot(g, 160, 103, C.ink);
	for (const x of [150, 167]) {
		outlined(g, [[x, 108, 3, 2, C.amber]], C.ink);
		dot(g, x + 1, 108, C.paper);
	}
	ellipse(g, 96, 96, 11, 2, C.floorDark);
	ellipse(g, 96, 89, 9, 7, C.ink);
	ellipse(g, 96, 89, 8, 6, C.red);
	ellipse(g, 93, 86, 3, 2, C.redLight);
	rect(g, 94, 81, 4, 2, C.amberDark);
}

/** The first of August: paper lanterns on the curtain rod, a flag on the table. */
function august(g: Ctx) {
	for (const [x, hue] of [
		[108, C.red],
		[212, C.paper],
		[236, C.red],
	] as const) {
		rect(g, x, 6, 1, 3, C.ink);
		outlined(g, [[x - 2, 9, 5, 5, hue]], C.ink);
		rect(g, x - 2, 11, 5, 1, C.amber);
	}
	line(g, 150, 110, 150, 96, C.woodLight);
	outlined(g, [[151, 96, 9, 7, C.red]], C.ink);
	rect(g, 154, 97, 3, 5, C.paper);
	rect(g, 152, 98, 7, 1, C.paper);
	rect(g, 152, 99, 7, 1, C.paper);
}

export function momentDressing(g: Ctx, moment: Moment) {
	if (moment === 'easter') eggs(g);
	else if (moment === 'samichlaus') samichlaus(g);
	else if (moment === 'august') august(g);
}

/**
 * Halloween week: a lit pumpkin on the floor in front of the cabinet, clear
 * of the sofa, the trainer and its rider's numbers, its glow on the boards.
 */
export const PUMPKIN = { x: 271, y: 91 } as const;

export function drawPumpkin(g: Ctx, s: SceneInput) {
	const { x, y } = PUMPKIN;
	const lit = s.still || Math.sin(s.t * 3) > -0.7;
	if (lit) pool(g, x, y + 4, 10, 3, C.litFloor, 0.8);
	ellipse(g, x, y + 4, 7, 1, C.floorDark);
	ellipse(g, x, y, 6, 4, C.ink);
	ellipse(g, x, y, 5, 3, C.amberDark);
	rect(g, x - 4, y - 2, 3, 1, C.amber);
	dot(g, x - 5, y - 1, C.amber);
	rect(g, x, y - 6, 2, 2, C.leafDark);
	dot(g, x + 2, y - 6, C.leaf);
	const eye = lit ? C.bulb : C.ink;
	rect(g, x - 3, y - 1, 2, 1, eye);
	rect(g, x + 2, y - 1, 2, 1, eye);
	rect(g, x - 2, y + 1, 5, 1, eye);
	dot(g, x, y + 2, eye);
}

/**
 * A weekend morning's breakfast on the table, over the bowl: Sunday's Zopf on
 * its board, a bite shorter for every bite this screen took, or Saturday's
 * basket of Gipfeli, one fewer for each taken.
 */
export function drawBreakfast(
	g: Ctx,
	kind: Exclude<Breakfast, ''>,
	bites: number,
) {
	const left = Math.max(0, BITES[kind] - bites);
	if (kind === 'zopf') {
		outlined(g, [[151, 108, 20, 2, C.woodLight]], C.ink);
		rect(g, 151, 108, 20, 1, C.woodTop);
		const w = left * 3;
		for (let i = 0; i < BITES.zopf - left; i++)
			dot(g, 154 + w + i * 3, 107, C.amberDark);
		if (!w) return;
		// The plait: a lobe every three pixels, a crease between, a glaze on each.
		rect(g, 152, 103, w + 2, 4, C.ink);
		for (let x = 0; x < w; x++) {
			const c = x % 3;
			if (c) dot(g, 153 + x, 102, C.ink);
			dot(g, 153 + x, 103, c === 0 ? C.ink : c === 1 ? C.bulb : C.amber);
			dot(g, 153 + x, 104, c === 2 ? C.amberDark : C.amber);
			dot(g, 153 + x, 105, c === 0 ? C.amberDark : C.amber);
			dot(g, 153 + x, 106, C.amberDark);
		}
		dot(g, 153, 103, C.ink);
		dot(g, 152 + w, 106, C.ink);
		return;
	}
	outlined(g, [[152, 106, 16, 3, C.woodLight]], C.ink);
	for (let x = 152; x < 168; x += 2) dot(g, x, 107, C.wood);
	rect(g, 152, 106, 16, 1, C.woodTop);
	for (let i = 0; i < left; i++) {
		const x = 153 + i * 4;
		rect(g, x, 104, 3, 2, C.amber);
		dot(g, x - 1, 105, C.amberDark);
		dot(g, x + 3, 105, C.amberDark);
		dot(g, x + 1, 104, C.bulb);
	}
}

/**
 * Räbeliechtli on the window sill from 1 to 15 November, between the
 * sitters' heads, their carved stars lit from five in the evening.
 */
export const RAEBELI_XS = [134, 157, 180] as const;
/** The sill's top row: the lanterns stand on it. */
const SILL = 56;

export function drawRaebeli(g: Ctx, s: SceneInput) {
	const lit = !!s.day?.raebeli?.lit;
	RAEBELI_XS.forEach((x, i) => {
		const flicker = s.still ? 0 : hash3(Math.floor(s.t * 5), i, 9);
		if (lit) pool(g, x + 2, SILL - 3, 6, 4, C.bulb, 0.25 + flicker * 0.1);
		dot(g, x + 1, SILL - 7, C.cable);
		dot(g, x + 2, SILL - 8, C.cable);
		dot(g, x + 3, SILL - 7, C.cable);
		// Lit, the turnip glows through its thin walls and its star burns bright.
		const body = lit ? C.bulb : C.paper;
		outlined(
			g,
			[
				[x + 1, SILL - 6, 3, 1, C.lilac],
				[x, SILL - 5, 5, 3, body],
				[x + 1, SILL - 2, 3, 1, body],
			],
			C.ink,
		);
		const carved = lit ? (flicker > 0.8 ? C.amber : C.star) : C.cable;
		for (const [dx, dy] of [
			[1, 5],
			[3, 5],
			[2, 4],
			[1, 3],
			[3, 3],
		])
			dot(g, x + dx, SILL - dy, carved);
	});
}

/**
 * Christmas Eve: a present for each of the first eight in the call, in their
 * shirt's colour, round the tree's pot and under the desk. Left, top,
 * width, height; drawn back to front.
 */
export const PRESENTS = [
	[3, 80, 6, 5],
	[24, 79, 6, 6],
	[39, 81, 5, 4],
	[31, 82, 6, 3],
	[8, 84, 5, 3],
	[16, 85, 6, 4],
	[27, 86, 5, 3],
	[4, 88, 5, 3],
] as const;

export function drawPresents(g: Ctx, s: SceneInput) {
	const { crew } = s;
	const all = [
		...crew.seated.flatMap((f) => (f ? [f] : [])),
		...crew.bikes.flatMap((b) => (b.rider ? [b.rider] : [])),
		...crew.placed.map((p) => p.f),
		...crew.floor.map((p) => p.f),
	];
	all.slice(0, PRESENTS.length).forEach((f, i) => {
		const [x, y, w, h] = PRESENTS[i];
		outlined(g, [[x, y, w, h, f.shirt]], C.ink);
		rect(g, x + w - 1, y, 1, h, f.shirtShade);
		const mid = x + Math.floor(w / 2);
		rect(g, mid, y, 1, h, C.paper);
		rect(g, x, y + Math.floor(h / 2), w, 1, C.paper);
		dot(g, mid - 1, y - 1, C.paper);
		dot(g, mid + 1, y - 1, C.paper);
	});
}

/**
 * The advent calendar: 24 pouches on a string along the curtain rod, red,
 * white and green in turn. A door opened shows its gift; today's, still shut,
 * glints until someone opens it for everyone.
 */
export const ADVENT_X = 106;
export const ADVENT_GAP = 4.5;

export function drawAdvent(g: Ctx, s: SceneInput) {
	const today = s.day?.advent ?? 0;
	const open = Math.min(today, s.opened ?? 0);
	const hues = [C.red, C.paper, C.leaf];
	const gifts = [
		C.bulb,
		C.woodLight,
		C.amber,
		C.wood,
		C.woodDark,
		C.paper,
		C.amber,
		C.redLight,
	];
	rect(g, ADVENT_X - 2, 6, Math.ceil(24 * ADVENT_GAP) + 2, 1, C.cable);
	for (let n = 1; n <= 24; n++) {
		const x = Math.floor(ADVENT_X + (n - 1) * ADVENT_GAP);
		const hue = hues[(n - 1) % 3];
		outlined(g, [[x, 7, 3, 3, hue]], C.ink);
		if (n <= open) {
			rect(g, x, 7, 3, 1, C.ink);
			dot(g, x + 1, 6, gifts[giftOf(n)]);
		} else if (n === today && (s.still || Math.floor(s.t * 2) % 2 === 0))
			dot(g, x + 1, 8, C.bulb);
	}
}

/**
 * The Escalade's chocolate marmite on the table, ribboned in Geneva's red
 * and gold. Someone's smash cracks it; two at once break it, and the
 * marzipan vegetables roll out.
 */
export function drawMarmite(g: Ctx, s: SceneInput) {
	if (s.smashed) {
		outlined(
			g,
			[
				[150, 106, 7, 3, C.woodDark],
				[164, 106, 7, 3, C.woodDark],
			],
			C.ink,
		);
		rect(g, 151, 106, 5, 1, C.wood);
		rect(g, 165, 106, 5, 1, C.wood);
		const veg = [C.amberDark, C.leaf, C.heart, C.amber, C.leafLight];
		veg.forEach((c, i) => dot(g, 158 + (i % 3) * 2, 106 + (i > 2 ? 2 : 0), c));
		return;
	}
	outlined(
		g,
		[
			[153, 101, 15, 8, C.woodDark],
			[151, 103, 2, 2, C.woodDark],
			[168, 103, 2, 2, C.woodDark],
		],
		C.ink,
	);
	rect(g, 154, 101, 13, 1, C.wood);
	rect(g, 153, 105, 15, 1, C.red);
	rect(g, 153, 106, 15, 1, C.amber);
	dot(g, 155, 102, C.woodLight);
	const cracked = [
		...s.crew.seated,
		...s.crew.floor.map((p) => p.f),
		...s.crew.placed.map((p) => p.f),
	].some((f) => f?.emote === 'smash');
	if (cracked) {
		dot(g, 160, 101, C.ink);
		dot(g, 161, 102, C.ink);
		dot(g, 160, 103, C.ink);
		dot(g, 161, 104, C.ink);
	}
}

/**
 * Someone's dip into the fondue: a fork goes in and comes out with its
 * bread, or without it, the bread sinking with a ring where it went.
 */
export function drawDip(g: Ctx, s: SceneInput) {
	const dip = s.today?.dip;
	if (!dip) return;
	const down = Math.sin(Math.min(1, dip.f) * Math.PI);
	const y = 98 + Math.round(down * 5);
	line(g, 166, y - 6, 161, y, C.cable);
	if (!dip.lost || dip.f < 0.5) rect(g, 160, y, 2, 2, C.amber);
	else {
		dot(g, 160, 105, C.amberDark);
		if (Math.floor(dip.f * 8) % 2) {
			dot(g, 157, 105, C.paper);
			dot(g, 163, 105, C.paper);
		}
	}
}

/** The Stammtisch plate, on its stand at the table's left end: a crew's 100 hours together. */
export const STAMMTISCH = { x: 141, y: 98 } as const;

export function drawStammtisch(g: Ctx) {
	const { x, y } = STAMMTISCH;
	rect(g, x + 2, y + 5, 1, 6, C.cable);
	rect(g, x + 1, y + 11, 3, 1, C.ink);
	outlined(g, [[x, y, 8, 4, C.amberDark]], C.ink);
	rect(g, x, y, 8, 1, C.amber);
	rect(g, x + 2, y + 2, 4, 1, C.woodDark);
}

/** Fasnacht and New Year: confetti, falling the whole height of the room. */
export function drawConfetti(g: Ctx, s: SceneInput) {
	if (s.moment !== 'fasnacht' && s.moment !== 'newyear') return;
	const hues = [C.heart, C.teal, C.amber, C.lilac, C.redLight];
	for (let i = 0; i < 80; i++) {
		const speed = 10 + hash3(i, 8, 3) * 12;
		const fall = (hash3(i, 8, 1) * s.h + (s.still ? 0 : s.t * speed)) % s.h;
		const sway = s.still ? 0 : Math.sin(s.t + i) * 3;
		const flip = !s.still && Math.floor(s.t * 3 + i) % 2 === 0;
		rect(
			g,
			hash3(i, 8, 2) * s.w + sway,
			fall,
			flip ? 1 : 2,
			flip ? 2 : 1,
			hues[i % hues.length],
		);
	}
}

/** The caquelon on its burner, bread forks in it, steam rising. */
export function drawFondue(g: Ctx, s: SceneInput) {
	outlined(g, [[154, 110, 12, 2, C.cable]], C.ink);
	dot(g, 160, 112, C.amber);
	ellipse(g, 160, 107, 8, 4, C.ink);
	ellipse(g, 160, 107, 7, 3, C.red);
	ellipse(g, 160, 105, 6, 1, C.bulb);
	line(g, 155, 104, 150, 99, C.cable);
	line(g, 165, 104, 170, 100, C.cable);
	dot(g, 150, 98, C.amberDark);
	dot(g, 170, 99, C.amberDark);
	for (let i = 0; i < 3; i++)
		dot(
			g,
			160 + (s.still ? 0 : Math.round(Math.sin(s.t * 2 + i * 1.7))),
			102 - i * 2,
			C.paper,
		);
}

/** How long a celebration's confetti flies, of the cheer's few seconds (standing.ts). */
const CHEER_FLIES = 3;
/** How fast the burst's air stops it, a second, and how fast it then flutters down. */
const CHEER_DRAG = 3;
const CHEER_FALL = 7;

/**
 * A level or a week of rider streak gained: confetti bursts up over the
 * rider's head in a fan, stops in the air and flutters down. Held still,
 * it hangs over them for the whole of it.
 */
export function drawCheers(g: Ctx, s: SceneInput) {
	const hues = [C.amber, C.teal, C.heart, C.lilac, C.paper];
	for (const c of s.cheers ?? []) {
		const age = s.t - c.born;
		if (age < 0 || age > CHEER_FLIES) continue;
		const t = s.still ? 1 : age;
		const out = 1 - Math.exp(-CHEER_DRAG * t);
		for (let i = 0; i < 36; i++) {
			const angle = Math.PI * (1 + hash3(i, 9, 1));
			const reach = (60 + hash3(i, 9, 2) * 60) / CHEER_DRAG;
			const sway = s.still ? 0 : Math.sin(s.t * 4 + i) * t;
			const x = c.x + Math.cos(angle) * reach * out + sway;
			const y = c.y + Math.sin(angle) * reach * out + CHEER_FALL * t;
			const flip = !s.still && Math.floor(s.t * 6 + i) % 2 === 0;
			rect(g, x, y, flip ? 1 : 2, flip ? 2 : 1, hues[i % hues.length]);
		}
	}
}
