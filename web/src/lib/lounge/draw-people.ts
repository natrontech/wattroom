/**
 * Who is in the voice channel: on the sofa, on a cushion around the rug once
 * the sofa is full, on the bike when they ride. What can be told from across
 * the room is drawn on the figure: a speech bubble and a moving mouth while
 * they talk, headphones while their mic is off, asleep under a blanket while
 * they are away, a dithered figure while their link is down.
 * Their names and the quieter marks hang under them in the page
 * (LoungeScene). The watts above the bike are the picture's one live number,
 * in the theme's watt hue, and the only thing that glows (ADR-0005).
 */
import { PEDAL_FRAMES, drawCyclist } from '#lib/lounge/draw-rider.ts';
import { hash3 } from '#lib/lounge/hash.ts';
import { LOUNGE as C, mixed, shadeOf } from '#lib/lounge/palette.ts';
import {
	GLYPHS,
	ellipse,
	inkedSprite,
	line,
	outlined,
	rect,
	sprite,
	text,
	textWidth,
	type Ctx,
	type Part,
} from '#lib/lounge/pixel.ts';
import {
	BIKE_GROUND,
	SEAT_BASE,
	SEAT_XS,
	TOEGGELI_Y,
	hasFront,
	pulseOf,
	type Bike,
	type Figure,
	type SceneInput,
} from '#lib/lounge/scene.ts';
import { drawToeggeliTable } from '#lib/lounge/draw-toeggeli-table.ts';

const NOTE = ['011', '010', '110'];
const HEART = ['01010', '11111', '01110', '00100'];
const BUBBLE = [
	'01111110',
	'11111111',
	'11111111',
	'11111111',
	'01111110',
	'01100000',
	'01000000',
];
/** A small z: a sleeper's breath before it grows into the font's Z. */
const SMALL_Z = ['111', '010', '111'];
/** The cloud a sleeper's thought hangs in, and its trail down to their head. */
const THOUGHT = [
	'001111111100',
	'011111111110',
	'111111111111',
	'111111111111',
	'111111111111',
	'111111111111',
	'011111111110',
	'001111111100',
];
/**
 * What someone away went for, by $lib/away's named reasons: letters as
 * dream() colours them. Plain away has none, and sleeps in Zs.
 */
const DREAMS: Record<string, readonly string[]> = {
	// A burger.
	food: [
		'.aaaaaa.',
		'aaaaaaaa',
		'gggggggg',
		'wwwwwwww',
		'aaaaaaaa',
		'.aaaaaa.',
	],
	// A toilet from the side: the cistern, the seat, the bowl and its foot.
	nature: [
		'ccc.....',
		'ccc.....',
		'ccckkkkk',
		'.cccccc.',
		'...ccc..',
		'..cccc..',
	],
	// A shower head with its water.
	shower: [
		'...cc...',
		'.cccccc.',
		'........',
		'.b.b.b..',
		'..b.b.b.',
		'.b.b.b..',
	],
};

export type Pose = 'sofa' | 'floor' | 'stand';

/** A standing figure's legs, hip to sole: its base is this far above its feet. */
export const LEG = 9;

/** How someone stands: which way they face, a walking step, hands on the rods. */
export interface Stance {
	/** -1 left, 1 right; 0 or absent faces the room. */
	face?: number;
	/** A walk's step, 0 to 3: on 1 the left foot is up, on 3 the right. */
	step?: number;
	/** Both hands forward on the Töggeli rods, the way they face. */
	hold?: boolean;
	/** The hands pushed a pixel further: a kick. */
	kick?: boolean;
	/** Rows into a squat: the legs fold, the feet stay. */
	crouch?: number;
}

/** Seat n of the sofa, or a cushion: everyone sits facing the room. */
export function drawSofaCrew(g: Ctx, s: SceneInput) {
	s.crew.seated.forEach((f, i) => {
		if (!f) return;
		const x = SEAT_XS[i];
		sitter(g, s, f, x, SEAT_BASE, i, 'sofa');
	});
}

/** The cushions around the rug and the bike, back to front so the nearer covers the farther. */
export function drawFloorCrew(g: Ctx, s: SceneInput) {
	const n0 = s.crew.seated.length;
	const items: { y: number; draw: () => void }[] = s.crew.floor.map(
		({ f, x, y }, i) => ({
			y,
			draw: () => {
				cushion(g, f.cushion, x, y);
				sitter(g, s, f, x, y - 1, n0 + i, 'floor');
			},
		}),
	);
	s.crew.placed.forEach(({ f, x, y }, i) =>
		items.push({
			y,
			draw: () => sitter(g, s, f, x, y - 1, n0 + 40 + i, 'floor'),
		}),
	);
	// The table before its players, who stand on its row.
	if (hasFront(s.w, s.h, s.cinema))
		items.push({ y: TOEGGELI_Y, draw: () => drawToeggeliTable(g, s) });
	const match = s.toeggeli && s.toeggeli.phase !== 'over' ? s.toeggeli : null;
	(s.crew.standing ?? []).forEach(({ f, x, y, face }, i) =>
		items.push({
			y,
			draw: () =>
				sitter(g, s, f, x, y - LEG, n0 + 60 + i, 'stand', {
					face,
					hold: !!match,
					kick: !!match && (face > 0 ? match.leftKick : match.rightKick),
				}),
		}),
	);
	(s.crew.walking ?? []).forEach(({ f, x, y, face, step, crouch }, i) =>
		items.push({
			y,
			draw: () =>
				sitter(g, s, f, x, y - LEG, n0 + 80 + i, 'stand', {
					face,
					step,
					crouch,
				}),
		}),
	);
	// A cushion waits for whoever walks to it, under them when they get there.
	for (const c of s.crew.cushions ?? [])
		items.push({ y: c.y - 0.5, draw: () => cushion(g, c.colour, c.x, c.y) });
	for (const b of s.crew.bikes)
		items.push({ y: b.y, draw: () => bike(g, s, b) });
	items.sort((a, b) => a.y - b.y);
	for (const item of items) item.draw();
	if (!s.crew.more || !s.crew.floor.length) return;
	const last = s.crew.floor[s.crew.floor.length - 1];
	text(g, `+${s.crew.more}`, last.x + 10, last.y - 9, C.lilac);
}

function cushion(g: Ctx, colour: string, x: number, y: number) {
	ellipse(g, x, y, 9, 3, C.ink);
	ellipse(g, x, y, 8, 2, colour);
	rect(g, x - 5, y + 2, 11, 1, shadeOf(colour));
}

/** Whether seat n has its arms up: the wave runs along the crew in order. */
function waving(s: SceneInput, n: number): boolean {
	const into = s.t - s.waveAt - n * 0.18;
	return !s.still && into >= 0 && into < 0.6;
}

/** Seconds between blinks, give or take: each one comes at an uneven moment in its slot. */
const BLINK_SEC = 3.2;

/** A blink every few seconds on an uneven beat, now and then a double. */
function blinking(s: SceneInput, n: number): boolean {
	if (s.still) return false;
	const t = s.t + n * 1.37;
	const slot = Math.floor(t / BLINK_SEC);
	const into = t - slot * BLINK_SEC - hash3(n, slot, 7) * (BLINK_SEC - 0.6);
	const twice = hash3(n, slot, 11) < 0.2;
	return (into >= 0 && into < 0.12) || (twice && into >= 0.3 && into < 0.42);
}

/** A bun, a mohawk, an afro, a top knot and spikes: hair a hat cuts short. */
const UNDER_A_CAP = [2, 4, 8, 11, 14];
/** look.ts's HATS by name, as the drawing needs them. */
export const HAT = {
	cap: 0,
	beanie: 1,
	headband: 2,
	bucket: 3,
	cycling: 4,
	party: 5,
	wizard: 6,
	halo: 7,
};

/** Whether their hair goes under their hat cut short: every hat but a headband, and a halo over it. */
export const hatCuts = (f: Figure): boolean =>
	!!f.cap &&
	f.hat !== HAT.headband &&
	f.hat !== HAT.halo &&
	UNDER_A_CAP.includes(f.hairStyle);

/** The hats a level opens (unlocks.ts), the same from the front and the side. */
export function levelHat(f: Figure, hx: number, ht: number): Part[] {
	const c = f.cap!;
	const shade = shadeOf(c);
	if (f.hat === HAT.party)
		// A paper cone with a pom-pom and a band of dots.
		return [
			[hx + 4, ht - 9, 2, 2, lit(c)],
			[hx + 4, ht - 7, 2, 2, c],
			[hx + 3, ht - 5, 4, 2, c],
			[hx + 2, ht - 3, 6, 2, c],
			[hx + 1, ht - 1, 8, 2, shade],
			[hx + 4, ht - 4, 1, 1, lit(c)],
			[hx + 6, ht - 2, 1, 1, lit(c)],
			[hx + 2, ht - 2, 1, 1, lit(c)],
		];
	if (f.hat === HAT.wizard)
		// Tall and bent at the tip, a wide brim and a star.
		return [
			[hx + 6, ht - 11, 3, 2, c],
			[hx + 4, ht - 9, 4, 3, c],
			[hx + 2, ht - 6, 6, 3, c],
			[hx + 1, ht - 3, 8, 3, c],
			[hx + 1, ht - 1, 8, 1, shade],
			[hx - 3, ht, 16, 2, c],
			[hx - 3, ht + 1, 16, 1, shade],
			[hx + 4, ht - 4, 2, 2, C.amber],
		];
	// A ring of light a hand over the head: gold, whatever the hat's colour.
	return [
		[hx + 1, ht - 8, 8, 1, C.amber],
		[hx - 1, ht - 7, 2, 1, C.amber],
		[hx + 9, ht - 7, 2, 1, C.amber],
		[hx + 1, ht - 6, 8, 1, C.amberDark],
	];
}

/** The band down a cycling cap: the top's pattern colour, or red. */
export const capBand = (f: Figure): string =>
	f.accent && f.accent !== f.cap ? f.accent : '#d8404a';

/** A pom-pom's or a band's lighter colour on a hat. */
const lit = (c: string) => mixed(c, '#ffffff', 0.45);

/** Their hat from the front, over a head whose left edge is hx and top row ht. */
function hatFront(f: Figure, hx: number, ht: number): Part[] {
	const c = f.cap;
	if (!c) return [];
	const shade = shadeOf(c);
	switch (f.hat) {
		case HAT.beanie:
			return [
				[hx + 4, ht - 5, 2, 2, lit(c)],
				[hx, ht - 3, 10, 1, c],
				[hx - 1, ht - 2, 12, 3, c],
				[hx - 1, ht + 1, 12, 2, shade],
			];
		case HAT.headband:
			return [[hx - 1, ht + 1, 12, 2, c]];
		case HAT.bucket:
			return [
				[hx, ht - 2, 10, 3, c],
				[hx - 2, ht + 1, 14, 1, c],
				[hx - 2, ht + 2, 14, 1, shade],
			];
		case HAT.cycling:
			// A cotton cap: a band down the middle, the short peak flipped up.
			return [
				[hx + 3, ht - 3, 4, 2, shade],
				[hx - 1, ht - 1, 12, 3, c],
				[hx + 4, ht - 1, 2, 3, capBand(f)],
				[hx - 1, ht + 2, 12, 1, shade],
			];
		case HAT.party:
		case HAT.wizard:
		case HAT.halo:
			return levelHat(f, hx, ht);
		default:
			return [
				[hx - 1, ht - 1, 12, 3, c],
				[hx - 1, ht + 2, 12, 1, shade],
			];
	}
}

/**
 * Hair by style, over a head whose left edge is hx and top row ht, and the
 * hat over it. Under a hat a bun or a mohawk is cut to short hair.
 */
export function hair(f: Figure, hx: number, ht: number): Part[] {
	const style = hatCuts(f) ? 0 : f.hairStyle;
	return [...locks(f, f.hair, style, hx, ht), ...hatFront(f, hx, ht)];
}

function locks(
	f: Figure,
	h: string,
	style: number,
	hx: number,
	ht: number,
): Part[] {
	switch (style) {
		case 1:
			return [
				[hx - 1, ht, 12, 3, h],
				[hx - 1, ht + 3, 2, 9, h],
				[hx + 9, ht + 3, 2, 9, h],
			];
		case 2:
			return [
				[hx + 3, ht - 3, 4, 3, h],
				[hx, ht, 10, 3, h],
				[hx, ht + 3, 1, 2, h],
				[hx + 9, ht + 3, 1, 2, h],
			];
		case 3:
			return [
				[hx - 1, ht - 1, 12, 4, f.shirtShade],
				[hx, ht + 3, 1, 2, h],
				[hx + 9, ht + 3, 1, 2, h],
			];
		case 4:
			return [[hx + 4, ht - 4, 2, 6, h]];
		case 5:
			return [
				[hx - 2, ht - 2, 14, 5, h],
				[hx - 2, ht + 3, 2, 5, h],
				[hx + 10, ht + 3, 2, 5, h],
			];
		case 6:
			return [
				[hx, ht, 10, 3, h],
				[hx, ht + 3, 1, 2, h],
				[hx + 10, ht + 1, 2, 3, h],
				[hx + 11, ht + 4, 2, 5, h],
			];
		case 7:
			return [];
		case 8:
			return [
				[hx - 3, ht - 4, 16, 7, h],
				[hx - 3, ht + 3, 3, 4, h],
				[hx + 10, ht + 3, 3, 4, h],
			];
		case 9:
			return [
				[hx, ht, 10, 3, h],
				[hx - 1, ht + 3, 2, 10, h],
				[hx + 9, ht + 3, 2, 10, h],
			];
		case 10:
			return [
				[hx, ht, 10, 2, h],
				[hx + 3, ht + 2, 7, 1, h],
				[hx, ht + 2, 1, 3, h],
				[hx + 9, ht + 3, 1, 2, h],
			];
		case 11:
			return [
				[hx + 3, ht - 4, 4, 2, h],
				[hx + 4, ht - 2, 2, 2, h],
				[hx, ht, 10, 2, h],
				[hx, ht + 2, 1, 3, h],
				[hx + 9, ht + 2, 1, 3, h],
			];
		case 12:
			// A mullet: short on top, down to the shoulders behind the ears.
			return [
				[hx, ht, 10, 3, h],
				[hx, ht + 3, 1, 2, h],
				[hx + 9, ht + 3, 1, 2, h],
				[hx - 1, ht + 5, 2, 6, h],
				[hx + 9, ht + 5, 2, 6, h],
			];
		case 13:
			// Pigtails out at both sides.
			return [
				[hx, ht, 10, 3, h],
				[hx, ht + 3, 1, 2, h],
				[hx + 9, ht + 3, 1, 2, h],
				[hx - 2, ht + 2, 2, 2, h],
				[hx - 3, ht + 4, 2, 4, h],
				[hx + 10, ht + 2, 2, 2, h],
				[hx + 11, ht + 4, 2, 4, h],
			];
		case 14:
			// Spikes standing up off a short cut.
			return [
				[hx, ht - 2, 2, 2, h],
				[hx + 3, ht - 3, 2, 3, h],
				[hx + 6, ht - 2, 2, 2, h],
				[hx + 8, ht - 3, 2, 3, h],
				[hx, ht, 10, 2, h],
				[hx, ht + 2, 1, 2, h],
				[hx + 9, ht + 2, 1, 2, h],
			];
		default:
			return [
				[hx, ht, 10, 3, h],
				[hx, ht + 3, 1, 2, h],
				[hx + 9, ht + 3, 1, 2, h],
			];
	}
}

/**
 * Someone sitting, centred at x, their seat at row base: a 12 × 19 figure
 * outlined in ink, lit from the top left. Above the hips they breathe: the
 * chest and head rise a row on each breath in, on their own beat.
 */
function sitter(
	g: Ctx,
	s: SceneInput,
	f: Figure,
	x: number,
	base: number,
	n: number,
	pose: Pose,
	how: Stance = {},
) {
	const face = how.face ?? 0;
	const walking = how.step !== undefined;
	const crouch = how.crouch ?? 0;
	const asleep = f.away !== undefined;
	const up = breathing(s, f, n, walking || crouch > 0);
	const draw = (g: Ctx, x: number, base: number) => {
		// Hips down stays at base; the chest and the head ride the breath.
		const top = base - up;
		const hx = x - 5;
		const ht = top - 19 + (asleep ? 1 : 0);
		const leg = LEG - crouch;
		// Arms up go out in a V and end in open hands, never straight up as
		// sticks: a 2-pixel arm with a skin tip read as a finger. A wave and a
		// toast raise one arm; the crew's wave, a stretch and the beat raise both.
		const both =
			(waving(s, n) && !asleep) ||
			f.emote === 'stretch' ||
			(f.doing === 'stretch' && stretching(s, n)) ||
			(f.emote === 'dance' && Math.floor(s.t * 4 + n) % 4 === 0);
		const right =
			!how.hold && (both || f.emote === 'wave' || f.emote === 'cheers');
		const left = !how.hold && both;
		// A walking step lifts one foot a row; a standing leg runs hip to sole.
		const lift = (side: number) =>
			(how.step === 1 && side < 0) || (how.step === 3 && side > 0) ? 1 : 0;
		// Hands on the rods: both arms out the way they face, a row apart.
		const reach = how.kick ? 1 : 0;
		const ax = face > 0 ? x + 6 : x - 10 - reach;
		// A wave sways its hand out and back.
		const sway =
			f.emote === 'wave' && !both && !s.still && Math.floor(s.t * 4) % 2 === 0
				? 1
				: 0;
		const parts: Part[] = [
			// A hood lies on the shoulders, behind the head.
			...(f.top === 1
				? ([[x - 6, top - 12, 12, 3, f.shirtShade]] as Part[])
				: []),
			[hx, ht, 10, 9, f.skin],
			[x - 6, top - 10, 12, 7 + up, f.shirt],
			...legParts(f, x, base, pose, lift, leg),
			...(how.hold && face
				? ([
						[ax, top - 9, 4 + reach, 2, f.shirt],
						[ax, top - 6, 4 + reach, 2, f.shirtShade],
					] as Part[])
				: []),
			...(left ? raisedArm(x, top, -1, 0, f) : []),
			...(right ? raisedArm(x, top, 1, sway, f) : []),
			...hair(f, hx, ht),
		];
		if (f.muted)
			parts.push(
				[hx - 2, ht + 3, 2, 4, C.lilac],
				[hx + 10, ht + 3, 2, 4, C.lilac],
			);
		outlined(g, parts, C.ink);
		// Shade on the right and under the chin; the top's own marks; the arms and hands.
		rect(g, hx + 9, ht + 3, 1, 6, f.skinShade);
		rect(g, hx + 1, ht + 8, 8, 1, f.skinShade);
		rect(g, x + 4, top - 10, 2, 7 + up, f.shirtShade);
		drawPattern(g, f, x - 6, top - 10, 12, 7);
		topMarks(g, f, x, top);
		// The scarf over all of the top, its end hanging down the front. Asleep,
		// it and the towel would lie over the shut eyes.
		if (f.scarf && !asleep)
			outlined(
				g,
				[
					[x - 5, top - 11, 10, 2, f.scarf],
					[x + 1, top - 9, 2, 4, f.scarf],
				],
				C.ink,
			);
		// Just off the bike: a towel over the top of everything, ends down the front.
		if (f.cooling && !asleep)
			outlined(
				g,
				[
					[x - 5, top - 11, 10, 2, C.paper],
					[x - 4, top - 9, 2, 3, C.paper],
					[x + 2, top - 9, 2, 3, C.paper],
				],
				C.ink,
			);
		// Hands at the sleeves' ends, on the rods.
		if (how.hold && face) {
			const hand = face > 0 ? ax + 4 + reach : ax - 2;
			rect(g, hand, top - 9, 2, 2, f.skin);
			rect(g, hand, top - 6, 2, 2, f.skinShade);
		}
		// The arms that stay down, each on its own side. Walking, the hands
		// swing against the feet: forward with the other side's step.
		const swing = how.step === 1 ? 1 : how.step === 3 ? -1 : 0;
		for (const [raised, ax, hx2, side] of [
			[left, x - 4, x - 5, -1],
			[right, x + 3, x + 3, 1],
		] as const) {
			if (raised || (how.hold && face)) continue;
			rect(g, ax, top - 9, 1, 5, f.top === 7 ? C.paper : f.shirtShade);
			// A tee's sleeves end at the elbow, and a vest has none.
			if (shortSleeves(f)) rect(g, ax, top - 6, 1, 2, f.skin);
			if (f.top === 4) rect(g, ax, top - 9, 1, 3, f.skin);
			rect(g, hx2 + swing * side * (face || 1), top - 4, 2, 1, f.skin);
		}
		if (pose === 'sofa') {
			if (f.socks) {
				rect(g, x - 4, base + 3, 3, 2, f.socks);
				rect(g, x + 1, base + 3, 3, 2, f.socks);
			}
			rect(g, x - 4, base + 5, 3, 1, f.shoes);
			rect(g, x + 1, base + 5, 3, 1, f.shoes);
			lap(g, f, x, base - 3, 12);
		} else if (pose === 'stand') {
			for (const side of [-1, 1]) {
				const lx = side < 0 ? x - 4 : x + 1;
				const sole = base + leg - 1 - lift(side);
				if (f.socks && leg > 3) rect(g, lx, sole - 2, 3, 2, f.socks);
				// A shoe points the way they face, a pixel past the leg; a
				// squat spreads them a pixel each way.
				const out = leg <= LEG - 3 ? side : 0;
				rect(g, (face < 0 ? lx - 1 : lx) + out, sole, face ? 4 : 3, 1, f.shoes);
			}
		} else {
			// Cross-legged: the knees out past the hips, each foot tucked
			// under the other knee, the shins crossed between.
			lap(g, f, x, base - 3, 14);
			rect(g, x - 5, base - 1, 10, 1, f.legs ? f.skin : f.pantsShade);
			if (f.legs) rect(g, x - 4, base - 1, 8, 1, f.skinShade);
			rect(g, x - 6, base - 1, 2, 1, f.shoes);
			rect(g, x + 4, base - 1, 2, 1, f.shoes);
		}
		// Eyes, a blink now and then, and a mouth that moves while they talk.
		const ey = ht + 5;
		const shut = asleep || blinking(s, n);
		const [lx, ly] = shut ? [0, 0] : gaze(s, f, x, n, face);
		rect(
			g,
			hx + 2 + lx,
			(shut ? ey + 1 : ey) + ly,
			asleep ? 2 : 1,
			shut ? 1 : 2 - ly,
			C.ink,
		);
		rect(
			g,
			hx + (asleep ? 6 : 7) + lx,
			(shut ? ey + 1 : ey) + ly,
			asleep ? 2 : 1,
			shut ? 1 : 2 - ly,
			C.ink,
		);
		const open = talking(s, f, n);
		rect(g, hx + 4, ht + 7, 2, open, open ? C.ink : f.skinShade);
		if (!open) rect(g, hx + 4, ht + 7, 2, 1, f.skinShade);
		cheeks(g, f, hx, ht);
		beard(g, f, hx, ht, open > 0);
		specs(g, f, hx, ey);
		badge(g, f, x, top);
		if (f.muted) {
			rect(g, hx - 1, ht - 2, 12, 1, C.cable);
			rect(g, hx - 2, ht - 1, 1, 4, C.cable);
			rect(g, hx + 11, ht - 1, 1, 4, C.cable);
		}
		if (s.club.crowns.includes(f.id)) crown(g, hx, f.muted ? ht - 3 : ht);
		if (asleep) blanket(g, f, x, top, base, pose);
	};
	// Dancing steps side to side on the beat; nodding along dips with the kick;
	// a walk rises a row as each foot passes; landing on a seat sinks a row.
	const dancing = f.emote === 'dance' && !s.still;
	const dx = dancing ? (Math.floor(s.t * 2 + n) % 2 ? 1 : -1) : 0;
	const dy =
		(dancing && Math.floor(s.t * 4 + n) % 2 ? 1 : 0) +
		(f.doing === 'nod' && !s.still && pulseOf(s) > 0.6 ? -1 : 0) +
		(walking && how.step! % 2 === 1 ? 1 : 0) -
		(f.plop ? 1 : 0);
	// Feet on the floor cast a little shadow there, whatever the body does.
	if (pose === 'stand') ground(g, x, base + LEG);
	if (pose === 'sofa') ground(g, x, base - 2, 7);
	const at = base - dy + crouch;
	if (f.faded) faded(g, x, at, draw);
	else draw(g, x + dx, at);
	drawDoing(g, s, f, x + dx, at - up, n);
	if (asleep) dream(g, s, f, x, at, n);
	drawPet(g, s, f, x + dx, at, pose, n, up);
	// Just off the bike, a drop of sweat runs now and then; the towel says the rest.
	if (f.cooling && !asleep && !s.still && Math.floor(s.t + n) % 4 === 0)
		rect(g, x - 7, at - up - 16 + Math.floor((s.t % 1) * 6), 1, 1, C.tealLight);
	if (f.speaking) bubble(g, x + 4, at - up - 29, s);
	if (f.sounding)
		sprite(g, NOTE, f.speaking ? x - 8 : x + 6, at - up - 27, C.lilac);
}

/**
 * Thighs seen from the front, row y down: as wide as the hips on the sofa,
 * out past them cross-legged. Their tops catch the light, the knees part.
 */
function lap(g: Ctx, f: Figure, x: number, y: number, w: number) {
	rect(g, x - w / 2, y, w, 1, mixed(f.pants, C.paper, 0.18));
	if (f.legs !== 2) rect(g, x - 1, y + 1, 2, 1, f.pantsShade);
}

/** A soft shadow on whatever is under someone: the floor, or the sofa's seat. */
function ground(g: Ctx, x: number, y: number, rx = 5) {
	g.globalAlpha = 0.28;
	ellipse(g, x, y, rx, 1, C.ink);
	g.globalAlpha = 1;
}

/**
 * A blanket over someone asleep, in their cushion's colour: tucked under the
 * chin, over the lap and down to the shins, its top edge folded back.
 */
function blanket(
	g: Ctx,
	f: Figure,
	x: number,
	top: number,
	base: number,
	pose: Pose,
) {
	const c = f.cushion;
	const shade = shadeOf(c);
	const half = pose === 'sofa' ? 8 : 9;
	const hem = base + (pose === 'sofa' ? 3 : 0);
	outlined(
		g,
		[
			[x - 7, top - 9, 14, base - top + 6, c],
			[x - half, base - 4, half * 2, hem - base + 4, c],
		],
		C.ink,
	);
	rect(g, x + 5, top - 7, 2, base - top + 3, shade);
	rect(g, x + half - 2, base - 4, 2, hem - base + 4, shade);
	rect(g, x - half, hem - 1, half * 2, 1, shade);
	rect(g, x - 7, top - 4, 14, 1, mixed(c, C.paper, 0.35));
	rect(g, x - half, base - 2, half * 2, 1, mixed(c, C.paper, 0.35));
	rect(g, x - 7, top - 9, 14, 2, mixed(c, C.paper, 0.7));
}

/** Seconds a Z takes to rise off a sleeper and go; two are up at a time. */
const Z_SEC = 4.2;

/** What rises off someone asleep: Zs, or a thought of what they went for. */
function dream(
	g: Ctx,
	s: SceneInput,
	f: Figure,
	x: number,
	base: number,
	n: number,
) {
	const rows = DREAMS[f.away ?? ''];
	if (!rows) {
		const from = s.still ? 0.2 : s.t / Z_SEC + n * 0.37;
		for (let i = 0; i < 2; i++) {
			const k = (from + i / 2) % 1;
			inkedSprite(
				g,
				k < 0.4 ? SMALL_Z : GLYPHS.Z,
				x + 6 + Math.round(k * 8),
				base - 21 - Math.round(k * 16),
				C.paper,
				C.ink,
			);
		}
		return;
	}
	const colour: Record<string, string> = {
		a: C.amber,
		b: C.teal,
		c: C.cable,
		g: C.leafLight,
		k: C.ink,
		w: C.woodDark,
	};
	const bob = s.still ? 0 : Math.floor(s.t * 0.8 + n * 0.5) % 2;
	inkedSprite(g, ['1'], x + 7, base - 20, C.paper, C.ink);
	inkedSprite(g, ['11', '11'], x + 9, base - 24, C.paper, C.ink);
	const left = x + 7;
	const y = base - 35 - bob;
	inkedSprite(g, THOUGHT, left, y, C.paper, C.ink);
	rows.forEach((row, j) => {
		for (let i = 0; i < row.length; i++)
			if (row[i] !== '.')
				rect(g, left + 2 + i, y + 1 + j, 1, 1, colour[row[i]]);
	});
}

/** Idle stretching: arms up for a couple of seconds, then down a while. */
function stretching(s: SceneInput, n: number): boolean {
	return s.still || (s.t + n * 2.3) % 9 < 2.2;
}

/** Seconds a breath takes, in and out; someone asleep breathes slower. */
const BREATH_SEC = 3.4;

/**
 * Whether their chest is up a row: in on about two fifths of each breath,
 * each figure on its own beat. Talking, the head bobs with the words
 * instead; walking and a squat leave it alone.
 */
function breathing(s: SceneInput, f: Figure, n: number, busy: boolean): number {
	if (s.still || busy || f.faded) return 0;
	if (f.speaking) return hash3(n, Math.floor(s.t * 2.5), 3) < 0.4 ? 1 : 0;
	const sec = f.away !== undefined ? BREATH_SEC * 1.6 : BREATH_SEC;
	return (s.t + n * 0.83) % sec < sec * 0.4 ? 1 : 0;
}

/** How many rows their mouth is open: talking runs in uneven syllables. */
function talking(s: SceneInput, f: Figure, n: number): number {
	if (!f.speaking || s.still) return 0;
	const h = hash3(n, Math.floor(s.t * 7), 5);
	return h < 0.35 ? 0 : h < 0.85 ? 1 : 2;
}

/**
 * Where their eyes go, as a column and row off straight ahead: the way they
 * walk or play; at the window's visitor; down at a book or a phone; at
 * whoever talks, most of the time; and now and then off to one side.
 */
function gaze(
	s: SceneInput,
	f: Figure,
	x: number,
	n: number,
	face: number,
): [number, number] {
	if (face) return [face, 0];
	if (s.still) return [0, 0];
	if (s.looking && !f.emote && !f.speaking) return [Math.sign(160 - x), -1];
	if (f.doing && ['read', 'phone', 'type', 'play'].includes(f.doing))
		return [0, 1];
	const slot = Math.floor((s.t + n * 0.7) / 2.4);
	const near = f.speaking ? undefined : nearestTalker(s, x);
	if (near !== undefined && hash3(n, slot, 13) < 0.8)
		return [Math.abs(near - x) < 3 ? 0 : Math.sign(near - x), 0];
	const h = hash3(n, slot, 17);
	return [h < 0.15 ? -1 : h > 0.85 ? 1 : 0, 0];
}

const talkers = new WeakMap<SceneInput, number[]>();

/** The nearest other person talking, by column, within a sofa's width or so. */
function nearestTalker(s: SceneInput, x: number): number | undefined {
	let xs = talkers.get(s);
	if (!xs) {
		xs = [
			...s.crew.seated.flatMap((f, i) => (f?.speaking ? [SEAT_XS[i]] : [])),
			...[...s.crew.floor, ...s.crew.placed, ...(s.crew.standing ?? [])]
				.filter((p) => p.f.speaking)
				.map((p) => p.x),
		];
		talkers.set(s, xs);
	}
	let best: number | undefined;
	for (const t of xs)
		if (t !== x && Math.abs(t - x) < 90)
			if (best === undefined || Math.abs(t - x) < Math.abs(best - x)) best = t;
	return best;
}

/** Stubble, a moustache or a beard, with the mouth left to move through it. */
export function beard(
	g: Ctx,
	f: Figure,
	hx: number,
	ht: number,
	open: boolean,
) {
	if (f.beard === 1)
		for (let i = 1; i < 9; i += 2) rect(g, hx + i, ht + 8, 1, 1, f.skinShade);
	else if (f.beard === 2) rect(g, hx + 3, ht + 6, 4, 1, f.hair);
	else if (f.beard === 3) {
		rect(g, hx + 1, ht + 6, 8, 3, f.hair);
		rect(g, hx + 3, ht + 7, 4, open ? 2 : 1, open ? C.ink : f.skinShade);
	} else if (f.beard === 4) {
		// A handlebar: out from under the nose, down, and curled up at the tips.
		rect(g, hx + 3, ht + 6, 4, 1, f.hair);
		rect(g, hx + 1, ht + 7, 2, 1, f.hair);
		rect(g, hx + 7, ht + 7, 2, 1, f.hair);
		rect(g, hx, ht + 6, 1, 1, f.hair);
		rect(g, hx + 9, ht + 6, 1, 1, f.hair);
	} else if (f.beard === 5) {
		// A goatee: a moustache and the chin under the mouth.
		rect(g, hx + 3, ht + 6, 4, 1, f.hair);
		rect(g, hx + 3, ht + 8, 4, 1, f.hair);
		rect(g, hx + 4, ht + 9, 2, 1, f.hair);
	}
}

/** Blush on both cheeks, or freckles under the eyes. */
export function cheeks(g: Ctx, f: Figure, hx: number, ht: number) {
	if (f.cheeks === 1) {
		const blush = mixed(f.skin, '#ff4f7a', 0.45);
		rect(g, hx + 1, ht + 7, 2, 1, blush);
		rect(g, hx + 7, ht + 7, 2, 1, blush);
	} else if (f.cheeks === 2) {
		const freckle = mixed(f.skin, '#8a3a1a', 0.55);
		for (const [dx, dy] of [
			[0, 6],
			[1, 7],
			[9, 6],
			[8, 7],
		])
			rect(g, hx + dx, ht + dy, 1, 1, freckle);
	}
}

/** A record holder's crown at the arcade, over the hair of a head whose top row is ht. */
export function crown(g: Ctx, hx: number, ht: number) {
	outlined(
		g,
		[
			[hx + 2, ht - 2, 6, 2, C.amber],
			[hx + 2, ht - 4, 1, 2, C.amber],
			[hx + 4, ht - 5, 2, 3, C.amber],
			[hx + 7, ht - 4, 1, 2, C.amber],
		],
		C.ink,
	);
	rect(g, hx + 4, ht - 2, 2, 1, C.red);
	rect(g, hx + 2, ht - 1, 6, 1, C.amberDark);
}

/** A small badge on the chest: a star, a heart or a bolt. */
export function badge(g: Ctx, f: Figure, x: number, base: number) {
	const bx = x - 5;
	const by = base - 9;
	if (f.badge === 1) {
		rect(g, bx + 1, by, 1, 3, C.amber);
		rect(g, bx, by + 1, 3, 1, C.amber);
	} else if (f.badge === 2) {
		rect(g, bx, by, 1, 1, C.heart);
		rect(g, bx + 2, by, 1, 1, C.heart);
		rect(g, bx, by + 1, 3, 1, C.heart);
		rect(g, bx + 1, by + 2, 1, 1, C.heart);
	} else if (f.badge === 3) {
		rect(g, bx + 1, by, 2, 1, C.amber);
		rect(g, bx, by + 1, 3, 1, C.amber);
		rect(g, bx, by + 2, 2, 1, C.amber);
	} else if (f.badge === 4) {
		// A race number pinned on the front: a 1 and a 7.
		rect(g, x - 3, base - 9, 6, 4, C.paper);
		rect(g, x - 2, base - 8, 1, 2, C.ink);
		rect(g, x, base - 8, 2, 1, C.ink);
		rect(g, x + 1, base - 7, 1, 1, C.ink);
	} else if (f.badge === 5) {
		rect(g, bx + 1, by, 1, 1, ROSE);
		rect(g, bx, by + 1, 3, 1, ROSE);
		rect(g, bx + 1, by + 2, 1, 1, ROSE);
		rect(g, bx + 1, by + 1, 1, 1, C.amber);
	}
}

const ROSE = '#e86aa8';

/**
 * Pets as rows of letters: b its body, k its eye and nose, t and r a
 * parrot's, o a duck's beak, s and h a snail's shell.
 */
export const PET_ROWS: Record<number, readonly string[]> = {
	1: ['.b..b....', '.bbbb...b', 'bkbkbbbbb', '.bbbbbbb.', '.b.b.b.b.'],
	2: ['.tt.', 'tkt.', 'ttr.', '.tt.', '.t..'],
	3: ['b..b', 'bbbb', 'kbkb', 'bbbb'],
	4: ['.bb...', 'okb..b', '.bbbbb', '..bbb.'],
	5: ['k...ss.', 'b..shhs', 'b..shss', 'bbbbbbb'],
	6: ['b.b.....', 'bbb....b', 'kbk...b.', 'bbbbbbb.', '.bbbbbb.', '.b.b.b.b'],
	7: ['.b..r..', 'kbb.rr.', 'obbbrrr', '..bbbb.', '..b.b.b'],
};
/** Where a pet sits: at their feet, on a shoulder, or on top of the head. */
export const PET_PLACE: Record<number, 'feet' | 'shoulder' | 'head'> = {
	1: 'feet',
	2: 'shoulder',
	3: 'head',
	4: 'head',
	5: 'feet',
	6: 'feet',
	7: 'shoulder',
};

/** A pet's letters' colours. */
export function petColours(pet: number): Record<string, string> {
	return {
		b: [
			C.woodLight,
			C.woodLight,
			C.teal,
			C.amber,
			C.bulb,
			C.leafLight,
			C.amber,
			C.leafLight,
		][pet],
		k: C.ink,
		t: C.teal,
		r: C.redLight,
		o: '#ff8a6a',
		s: C.amberDark,
		h: C.amber,
	};
}

/**
 * Their pet: a dog at their feet, a parrot on their shoulder, a hamster on
 * their head. The dog wags and the parrot shifts now and then.
 */
function drawPet(
	g: Ctx,
	s: SceneInput,
	f: Figure,
	x: number,
	base: number,
	pose: Pose,
	n: number,
	up = 0,
) {
	const rows = f.pet && PET_ROWS[f.pet];
	if (!rows) return;
	const colour = petColours(f.pet!);
	const place = PET_PLACE[f.pet!];
	const tick = s.still ? 0 : Math.floor(s.t * 3 + n) % 8;
	// On the head it sits on whatever is highest there: hair, a hat or a pom-pom.
	const top = Math.min(
		...hair(f, x - 5, base - up - 19).map((p) => p[1]),
		base - up - 19,
	);
	const w = Math.max(...rows.map((r) => r.length));
	const px =
		place === 'feet'
			? x + 7
			: place === 'shoulder'
				? x + 6 + (tick === 0 ? 1 : 0)
				: x - Math.floor(w / 2);
	const py =
		place === 'feet'
			? base +
				(pose === 'sofa' ? 17 : pose === 'stand' ? LEG + 1 : 7) -
				rows.length
			: place === 'shoulder'
				? base - up - 15
				: top - 1 - rows.length;
	rows.forEach((row, j) => {
		for (let i = 0; i < row.length; i++)
			if (row[i] !== '.') rect(g, px + i, py + j, 1, 1, colour[row[i]]);
	});
	if (f.pet === 1 && !s.still && tick < 2) rect(g, px + 8, py, 1, 1, colour.b);
}

/** What their hands are up to, over the figure. */
function drawDoing(
	g: Ctx,
	s: SceneInput,
	f: Figure,
	x: number,
	base: number,
	n: number,
) {
	if (f.emote === 'cheers') {
		// A mug of something in the raised hand: foam on top, a handle out.
		outlined(
			g,
			[
				[x + 7, base - 23, 4, 5, C.amber],
				[x + 11, base - 22, 1, 3, C.amber],
			],
			C.ink,
		);
		rect(g, x + 7, base - 23, 4, 1, C.paper);
		rect(g, x + 8, base - 21, 1, 2, C.bulb);
		return;
	}
	switch (f.doing) {
		case 'sip':
		case 'coffee': {
			const up = !s.still && (s.t + n * 1.3) % 6 < 1.4;
			outlined(g, [[x + 4, base - (up ? 13 : 9), 3, 3, C.lilac]], C.ink);
			if (f.doing === 'coffee' && !s.still && Math.floor(s.t + n) % 2 === 0)
				rect(g, x + 5, base - 13, 1, 2, C.paper);
			break;
		}
		case 'read':
			outlined(g, [[x - 5, base - 9, 10, 5, C.bookC]], C.ink);
			rect(g, x - 1, base - 9, 2, 5, C.paper);
			break;
		case 'phone':
			outlined(g, [[x - 2, base - 8, 4, 5, C.screen]], C.ink);
			rect(g, x - 1, base - 7, 2, 3, C.tealLight);
			break;
		case 'warm':
			rect(g, x - 7, base - 8, 2, 2, f.skin);
			rect(g, x + 5, base - 8, 2, 2, f.skin);
			break;
		case 'type':
			if (!s.still && Math.floor(s.t * 5 + n) % 2 === 0)
				rect(g, x - 3, base - 7, 6, 1, f.skin);
			break;
		case 'play':
			if (!s.still && Math.floor(s.t * 6 + n) % 2 === 0)
				rect(g, x + 4, base - 11, 2, 2, f.skin);
			break;
		case 'wrench': {
			const swing = s.still ? 0 : Math.round(Math.sin(s.t * 3 + n) * 2);
			line(g, x + 5, base - 8, x + 10, base - 12 + swing, C.cable);
			outlined(g, [[x + 10, base - 14 + swing, 3, 2, C.cable]], C.ink);
			rect(g, x + 11, base - 14 + swing, 1, 1, C.ink);
			break;
		}
	}
}

/**
 * One arm up and out from the shoulder, in two steps of sleeve, with an open
 * hand wider than the arm. `side` is -1 for their left, 1 for their right; the
 * right is the left mirrored about the figure's middle.
 */
function raisedArm(
	x: number,
	base: number,
	side: -1 | 1,
	sway: number,
	f: Figure,
): Part[] {
	const left: Part[] = [
		[x - 8, base - 12, 2, 4, f.shirt],
		[x - 9 - sway, base - 15, 2, 4, f.shirt],
		[x - 10 - sway, base - 18, 3, 3, f.skin],
	];
	return side < 0
		? left
		: left.map(([px, py, w, h, c]) => [2 * x - px - w, py, w, h, c] as Part);
}

/** Ink or paper, whichever reads on a colour: dark on a light one, light on a dark one. */
export function stripeOn(shirt: string): string {
	const n = parseInt(shirt.slice(1), 16);
	const light = 0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255);
	return light > 150 ? C.ink : C.paper;
}

/** The pattern's colour: theirs, or ink or paper as reads on the top. */
export const accentOf = (f: Figure): string => f.accent ?? stripeOn(f.shirt);
/** The world champion's bands, top to bottom. */
export const RAINBOW_BANDS = [
	'#3a6ee8',
	'#d8404a',
	'#1a1424',
	'#ffd27a',
	'#2a8a6a',
];

/** A tee's sleeves end at the elbow; overalls go over a tee. A vest has none. */
export const shortSleeves = (f: Figure): boolean =>
	f.top === 0 || f.top === 4 || f.top === 6;

/**
 * The top's pattern over the front of a torso w × h with its top left at
 * (x0, y0), its right two columns in shadow like the top under it.
 */
export function drawPattern(
	g: Ctx,
	f: Figure,
	x0: number,
	y0: number,
	w: number,
	h: number,
) {
	if (!f.pattern) return;
	const c = accentOf(f);
	const dye = (x: number, y: number, n: number, colour = c) => {
		for (let i = 0; i < n; i++)
			if (x + i >= x0 && x + i < x0 + w)
				rect(g, x + i, y, 1, 1, x + i >= x0 + w - 2 ? shadeOf(colour) : colour);
	};
	switch (f.pattern) {
		case 1:
			for (let r = 2; r < h - 1; r += h > 8 ? 3 : 2) dye(x0, y0 + r, w);
			break;
		case 2:
			for (let r = 1; r < h - 1; r += 2)
				for (let i = (r >> 1) % 2 ? 3 : 1; i < w; i += 4)
					dye(x0 + i, y0 + r, 1);
			break;
		case 3:
			for (let r = 0; r < h; r++)
				dye(x0 + Math.round((r * (w - 3)) / (h - 1)), y0 + r, 3);
			break;
		case 4: {
			const from = Math.max(0, Math.floor((h - RAINBOW_BANDS.length) / 2));
			RAINBOW_BANDS.forEach((band, i) => dye(x0, y0 + from + i, w, band));
			break;
		}
		case 5:
			dye(x0, y0, w);
			dye(x0, y0 + 1, w);
			break;
	}
}

/**
 * The legs below a sitter's top: trousers, shorts or a skirt, sat on the
 * sofa, standing, or crossed on a cushion.
 */
function legParts(
	f: Figure,
	x: number,
	base: number,
	pose: Pose,
	lift: (side: number) => number,
	leg = LEG,
): Part[] {
	// Cross-legged: thighs out to the knees, the crossed shins under them.
	if (pose === 'floor')
		return [
			[x - 7, base - 3, 14, 2, f.pants],
			[x - 6, base - 1, 12, 1, f.pantsShade],
		];
	const sofa = pose === 'sofa';
	const long = sofa ? 6 : leg;
	const shin = (side: number) => long - (sofa ? 0 : lift(side));
	// Deep in a squat the knees go out a pixel each way.
	const out = !sofa && leg <= LEG - 3 ? 1 : 0;
	const legs = (cover: number, c: string): Part[] => [
		[x - 4 - out, base, 3, Math.min(cover, shin(-1)), c],
		[x + 1 + out, base, 3, Math.min(cover, shin(1)), c],
	];
	const bare = (from: number): Part[] => [
		[x - 4 - out, base + from, 3, Math.max(0, shin(-1) - from), f.skin],
		[x + 1 + out, base + from, 3, Math.max(0, shin(1) - from), f.skin],
	];
	// Standing, the hips; sitting, a lap as wide as the chest, the thighs
	// coming at you.
	const hips: Part = sofa
		? [x - 6, base - 3, 12, 3, f.pants]
		: [x - 5 - out, base - 4, 10 + 2 * out, 4, f.pants];
	if (f.legs === 1)
		return [hips, ...bare(sofa ? 1 : 3), ...legs(sofa ? 1 : 3, f.pantsShade)];
	if (f.legs === 2)
		return [
			...bare(2),
			[x - 6, base - 4, 12, 4, f.pants],
			[x - 6, base, 12, 2, f.pantsShade],
		];
	return [hips, ...legs(long, f.pantsShade)];
}

/** What tells the tops apart: a hoodie's strings and pocket, a jersey's zip, a sweater's neck and hem. */
export function topMarks(g: Ctx, f: Figure, x: number, base: number) {
	if (f.top === 1) {
		rect(g, x - 2, base - 10, 1, 2, C.paper);
		rect(g, x + 1, base - 10, 1, 2, C.paper);
		rect(g, x - 3, base - 6, 6, 1, f.shirtShade);
	} else if (f.top === 2) {
		rect(g, x - 2, base - 10, 4, 1, f.shirtShade);
		rect(g, x, base - 9, 1, 5, f.shirtShade);
	} else if (f.top === 3) {
		rect(g, x - 2, base - 10, 4, 1, f.shirtShade);
		for (let i = -6; i < 6; i += 2)
			rect(g, x + i, base - 5, 1, 1, f.shirtShade);
	} else if (f.top === 4) {
		rect(g, x - 2, base - 10, 4, 2, f.skin);
		rect(g, x - 1, base - 9, 2, 2, f.skin);
	} else if (f.top === 5) {
		rect(g, x, base - 10, 1, 7, f.shirtShade);
		rect(g, x - 6, base - 6, 12, 1, C.paper);
		rect(g, x - 3, base - 11, 6, 1, f.shirtShade);
	} else if (f.top === 6) {
		// Overalls: a bib and its straps in the trousers' colour, two buttons.
		rect(g, x - 4, base - 10, 1, 3, f.pants);
		rect(g, x + 3, base - 10, 1, 3, f.pants);
		rect(g, x - 4, base - 7, 8, 4, f.pants);
		rect(g, x + 2, base - 7, 2, 4, f.pantsShade);
		rect(g, x - 4, base - 7, 1, 1, C.amber);
		rect(g, x + 3, base - 7, 1, 1, C.amber);
	} else if (f.top === 7) {
		// A track top: a high collar and a zip; its sleeves are striped below.
		rect(g, x - 2, base - 10, 4, 1, f.shirtShade);
		rect(g, x, base - 9, 1, 6, C.paper);
	}
}

/** Round frames over the eyes, or dark lenses on them, eye row ey. */
export function specs(g: Ctx, f: Figure, hx: number, ey: number) {
	if (f.glasses === 1) {
		for (const lx of [hx + 1, hx + 6]) {
			rect(g, lx, ey - 1, 3, 1, C.ink);
			rect(g, lx, ey + 2, 3, 1, C.ink);
			rect(g, lx, ey, 1, 1, C.paper);
		}
		rect(g, hx + 4, ey - 1, 2, 1, C.ink);
	} else if (f.glasses === 2) {
		rect(g, hx + 1, ey, 3, 2, C.ink);
		rect(g, hx + 6, ey, 3, 2, C.ink);
		rect(g, hx + 4, ey, 2, 1, C.ink);
	} else if (f.glasses === 3) {
		// Sport glasses: one mirrored lens wrapped round the face.
		rect(g, hx, ey - 1, 10, 1, C.ink);
		rect(g, hx, ey, 10, 2, C.teal);
		rect(g, hx + 1, ey, 3, 1, C.tealLight);
		rect(g, hx + 6, ey, 3, 1, C.tealLight);
	} else if (f.glasses === 4) {
		for (const lx of [hx + 1, hx + 6]) {
			rect(g, lx, ey - 1, 1, 1, ROSE);
			rect(g, lx + 2, ey - 1, 1, 1, ROSE);
			rect(g, lx, ey, 3, 1, ROSE);
			rect(g, lx + 1, ey + 1, 1, 1, ROSE);
		}
		rect(g, hx + 4, ey, 2, 1, C.ink);
	}
}

/**
 * One figure on its own, its seat (or hips, standing) at row base: the look
 * editor's preview. Given a clock it blinks and its pet moves.
 */
export function drawFigure(
	g: Ctx,
	f: Figure,
	x: number,
	base: number,
	pose: Pose = 'sofa',
	t?: number,
) {
	sitter(
		g,
		// Only what sitter reads; no club, so no crown on the preview.
		{
			t: t ?? 0,
			still: t === undefined,
			waveAt: -Infinity,
			club: { crowns: [] as string[] },
			crew: { seated: [], floor: [], placed: [], bikes: [], more: 0 },
		} as unknown as SceneInput,
		f,
		x,
		base,
		0,
		pose,
	);
}

/** A bubble with three dots that fill in turn, ink-edged so it reads on any wall. */
function bubble(g: Ctx, x: number, y: number, s: SceneInput) {
	inkedSprite(g, BUBBLE, x, y, C.paper, C.ink);
	const dots = s.still ? 3 : 1 + (Math.floor(s.t * 4) % 3);
	for (let i = 0; i < dots; i++) rect(g, x + 1 + i * 2, y + 2, 1, 1, C.ink);
}

let drawn: HTMLCanvasElement | undefined;
/** Everything of a figure its bike sprite shows. */
const LOOK_KEYS = [
	'skin',
	'skinShade',
	'hair',
	'hairStyle',
	'shirt',
	'shirtShade',
	'top',
	'pattern',
	'accent',
	'pants',
	'pantsShade',
	'legs',
	'shoes',
	'socks',
	'glasses',
	'cap',
	'hat',
	'scarf',
	'beard',
	'badge',
	'pet',
	'cheeks',
] as const satisfies readonly (keyof Figure)[];
let ghost: HTMLCanvasElement | undefined;
const FADE_W = 48;
const FADE_H = 64;

/**
 * A figure whose link dropped: every colour turned to one lilac, its shape,
 * outline and face kept, until it redials. A see-through figure or a dither
 * would lose the shape at this size.
 */
function faded(
	g: Ctx,
	x: number,
	base: number,
	draw: (g: Ctx, x: number, base: number) => void,
) {
	const make = () =>
		Object.assign(document.createElement('canvas'), {
			width: FADE_W,
			height: FADE_H,
		});
	drawn ??= make();
	ghost ??= make();
	const a = drawn.getContext('2d')!;
	const b = ghost.getContext('2d')!;
	const cx = FADE_W / 2;
	const cy = 40;
	a.clearRect(0, 0, FADE_W, FADE_H);
	draw(a, cx, cy);
	b.clearRect(0, 0, FADE_W, FADE_H);
	b.drawImage(drawn, 0, 0);
	b.globalCompositeOperation = 'color';
	rect(b, 0, 0, FADE_W, FADE_H, C.cable);
	b.globalCompositeOperation = 'destination-in';
	b.drawImage(drawn, 0, 0);
	b.globalCompositeOperation = 'source-over';
	g.drawImage(ghost, x - cx, base - cy);
}

/** The trainer drawn at the rug's right, facing left; the others are moved and turned from it. */
export const AT_X = 263;

/** A bike sprite's size, and where AT_X and BIKE_GROUND fall in it: room to spare round the cyclist. */
const BIKE_W = 80;
const BIKE_H = 72;
const BIKE_OX = 40;
const BIKE_OY = 62;
/** Sprites kept before the oldest go: two bikes at every stroke, talking or not, for a few riders. */
const BIKES_KEPT = 96;
const bikes = new Map<string, HTMLCanvasElement>();

/** The theme changed: every bike is drawn again in its colours. */
export function forgetBikes() {
	bikes.clear();
}

/**
 * The cyclist at AT_X on BIKE_GROUND as a sprite, drawn once for each look,
 * stroke and mouth: projecting the bike pixel by pixel was most of a frame.
 * Everything it reads of the figure is in the key.
 */
function bikeSprite(
	rider: Figure | null,
	stroke: number,
	talking: boolean,
): HTMLCanvasElement {
	const look = rider ? LOOK_KEYS.map((k) => rider[k]).join() : '';
	const key = `${look}:${stroke}:${talking}`;
	let made = bikes.get(key);
	if (made) {
		// Kept as the newest, so the bikes in use outlive the rest.
		bikes.delete(key);
		bikes.set(key, made);
		return made;
	}
	made = Object.assign(document.createElement('canvas'), {
		width: BIKE_W,
		height: BIKE_H,
	});
	const g = made.getContext('2d')!;
	g.translate(BIKE_OX - AT_X, BIKE_OY - BIKE_GROUND);
	drawCyclist(g, rider, 'side', stroke, AT_X, BIKE_GROUND, { talking });
	if (bikes.size >= BIKES_KEPT) bikes.delete(bikes.keys().next().value!);
	bikes.set(key, made);
	return made;
}

/**
 * A bike on its trainer, facing the rug, and its rider: the road's own cyclist
 * (draw-rider.ts). Unridden, a towel hangs over the bars.
 */
function bike(g: Ctx, s: SceneInput, b: Bike) {
	const dx = b.x - AT_X;
	const dy = b.y - BIKE_GROUND;
	const rider = b.rider;
	g.save();
	g.translate(dx, dy);
	// Turned about its own middle column, so it stays on whole pixels.
	if (b.face > 0) {
		g.translate(AT_X * 2 + 1, 0);
		g.scale(-1, 1);
	}
	ellipse(g, AT_X, BIKE_GROUND + 1, 20, 1, C.floorDark);
	outlined(
		g,
		[
			[AT_X + 9, BIKE_GROUND - 2, 10, 2, C.cable],
			[AT_X - 19, BIKE_GROUND - 1, 10, 1, C.cable],
		],
		C.ink,
	);
	const stroke = ((rider?.crank ?? 0.9) / (Math.PI * 2)) * PEDAL_FRAMES;
	// A crank is in whole eighths of a turn, so a stroke is one of eight.
	const eighth = stroke % PEDAL_FRAMES;
	const pic = bikeSprite(
		rider ?? null,
		Number.isInteger(eighth) ? eighth : stroke,
		!!rider?.speaking && !s.still && Math.floor(s.t * 6) % 2 === 0,
	);
	const draw = (f: Ctx) =>
		f.drawImage(pic, AT_X - BIKE_OX, BIKE_GROUND - BIKE_OY);
	if (rider?.faded)
		faded(g, AT_X, BIKE_GROUND - 18, (f, x, base) => {
			f.save();
			f.translate(x - AT_X, base - BIKE_GROUND + 18);
			draw(f);
			f.restore();
		});
	else draw(g);
	g.restore();
	if (!rider) return;
	// Words and marks are never turned: placed by hand on the turned side.
	const turn = (x: number, w: number) =>
		(b.face > 0 ? AT_X * 2 + 1 - x - w : x) + dx;
	if (rider.speaking) bubble(g, turn(AT_X - 8, 8), 83 + dy, s);
	if (rider.sounding)
		sprite(
			g,
			NOTE,
			turn(AT_X - 18, 3),
			(rider.speaking ? 79 : 87) + dy,
			C.lilac,
		);
	if (rider.watts <= 0) return;
	const label = `${Math.round(rider.watts)} W`;
	const x = turn(AT_X - 5, 1) - Math.round(textWidth(label) / 2);
	const y = (rider.speaking ? 75 : 85) + dy;
	g.globalAlpha = 0.35;
	for (const [ox, oy] of [
		[-1, 0],
		[1, 0],
		[0, -1],
		[0, 1],
	])
		text(g, label, x + ox, y + oy, C.watt);
	g.globalAlpha = 1;
	text(g, label, x, y, C.watt);
}

export function drawHearts(g: Ctx, s: SceneInput) {
	for (const h of s.hearts) {
		const age = s.t - h.born;
		if (age > 1.8) continue;
		const rise = s.still ? 0 : age;
		const x = h.x + Math.round(Math.sin(rise * 5) * 1.5);
		inkedSprite(g, HEART, x, Math.round(h.y - rise * 14), C.heart, C.ink);
	}
}
