/**
 * The lounge as one frame (ADR-0094), seen from above at an angle: the back
 * wall with the window, the sofa under it, the crew around one rug and
 * table, a trainer for everyone who rides. What the picture needs to know,
 * where its clickable things sit, and the order it is painted in.
 */
import { rect, type Ctx } from '#lib/lounge/pixel.ts';
import { LOUNGE as C } from '#lib/lounge/palette.ts';
import { hash3 } from '#lib/lounge/hash.ts';
import type { RadioPick, Weather } from '#lib/lounge/state.ts';
import type { Sky } from '#lib/lounge/palette.ts';
import {
	drawBack,
	drawLive,
	drawScreen,
	drawShade,
} from '#lib/lounge/draw-room.ts';
import { drawWindow } from '#lib/lounge/draw-window.ts';
import {
	drawFloorCrew,
	drawHearts,
	drawSofaCrew,
} from '#lib/lounge/draw-people.ts';
import { drawCat } from '#lib/lounge/draw-cat.ts';
import { drawDisco } from '#lib/lounge/draw-disco.ts';
import { drawDoor, drawLights } from '#lib/lounge/draw-sides.ts';
import { drawCheers, drawConfetti } from '#lib/lounge/draw-moments.ts';
import { drawFloorVisitor } from '#lib/lounge/draw-visitors.ts';
import type {
	Cat,
	Day,
	Flyby,
	Moment,
	Season,
	Visitor,
} from '#lib/lounge/moments.ts';
import type { ToeggeliState } from '#lib/protocol.ts';

/**
 * The stage: the room's middle, where everything you can click sits, at
 * 16:9 so whole multiples of it are the screen sizes (640 × 360 … 1920 ×
 * 1080). A bigger page shows more room around it.
 */
export const SCENE_W = 320;
export const SCENE_H = 180;
/** What of the stage must show: everything clickable and everyone on the sofa is inside it. */
export const SAFE_W = 296;
/** The first row of floor; the back wall stands above it. */
export const FLOOR_Y = 80;
/** The sofa's seats: their centres, and the row a sitter's seat is on. */
export const SEAT_XS = [125, 148, 171, 194];
export const SEAT_BASE = 75;
export const SEATS = SEAT_XS.length;
/** A floor spot's grid: rows this far apart, so a name fits under each figure. */
export const SPOT_DX = 26;
export const SPOT_DY = 26;
/** The trainers' columns either side of the rug, and the rows they stand on. */
export const BIKE_XS = [236, 84] as const;
/** The km stone's left edge and its foot, on the floor left of the bikes. */
export const STONE_X = 30;
export const STONE_Y = 136;
export const BIKE_GROUND = 135;
export const BIKE_DY = 58;
/** The two trainers that stand in the room whether or not anyone rides. */
export const BIKES_ALWAYS = 2;
/** The row the front of a tall room's things stand on: a beanbag, a plant, the arcade. */
export const FRONT_Y = 248;
/** The whole room's rows: the stage down to the names under the front row. */
export const WHOLE_H = FRONT_Y + 22;
/** The Töggeli table in a tall room's floor band: its middle and the row its legs stand on. */
export const TOEGGELI_X = 160;
export const TOEGGELI_Y = 190;
/** Where its two players stand, left and right of its ends. */
export const TOEGGELI_ENDS = [TOEGGELI_X - 29, TOEGGELI_X + 29] as const;

/** How tall someone standing is, feet to the top of their head. */
export const STAND_H = 28;

/** The door on the wall left of the stage riders walk in by: its width, and its middle. */
export const DOOR_W = 18;
export const DOOR_X = -4 - DOOR_W / 2;

/** Someone in the voice channel, as the scene dresses them. */
export interface Figure {
	id: string;
	name: string;
	skin: string;
	skinShade: string;
	hair: string;
	/** look.ts's HAIR_NAMES: short, long, a bun, a beanie, a mohawk, curls, a ponytail, bald and on. */
	hairStyle: number;
	shirt: string;
	shirtShade: string;
	/** look.ts's TOPS: a tee, a hoodie, a jersey, a sweater, a vest, a rain jacket, overalls, a track top. */
	top: number;
	/** look.ts's PATTERNS on the top, 0 plain, in `accent` or else ink or paper as reads on the top. */
	pattern: number;
	accent?: string;
	pants: string;
	pantsShade: string;
	/** look.ts's LEGS: trousers, shorts, a skirt; absent is trousers. */
	legs?: number;
	shoes: string;
	/** look.ts's GLASSES: none, round, shades, sport, hearts. */
	glasses: number;
	/** The hat's, the scarf's and the socks' colours, when they wear them. */
	cap?: string;
	scarf?: string;
	socks?: string;
	/** look.ts's HATS: what the hat is, when they wear one; absent is a cap. */
	hat?: number;
	/** look.ts's BEARDS, BADGES, PETS and CHEEKS: 0 is none. */
	beard?: number;
	badge?: number;
	pet?: number;
	cheeks?: number;
	/** The cushion they sit on when the sofa is full. */
	cushion: string;
	speaking: boolean;
	/** Headphones on: in the call with their mic off. */
	muted: boolean;
	/** Their away reason ('' for plain away), or undefined while here. */
	away?: string;
	/** A soundboard clip of theirs is playing here. */
	sounding: boolean;
	/** Heard, with no live link: drawn in one lilac until it redials. */
	faded: boolean;
	/** Just off the bike: a towel round the neck and a bottle in hand. */
	cooling?: boolean;
	/** The place they took (PLACES, or the sofa's 1 to 4); absent is wherever. */
	seat?: number;
	/** What they are doing for a moment, from the hub's LoungeEmotes. */
	emote?: string;
	/** What they are up to otherwise. */
	doing?: Doing;
}

/** What someone in the room is up to: their place's, or an idle one. */
export type Doing =
	| ''
	| 'sip'
	| 'read'
	| 'phone'
	| 'nap'
	| 'nod'
	| 'stretch'
	| 'type'
	| 'warm'
	| 'lounge'
	| 'coffee'
	| 'play'
	| 'wrench';

/** The same, in words, for the name that a pointer finds. */
export const DOING_WORDS: Record<Doing, string> = {
	'': 'hanging out',
	sip: 'having a coffee',
	read: 'reading',
	phone: 'on their phone',
	nap: 'having a nap',
	nod: 'nodding along',
	stretch: 'stretching',
	type: 'at the laptop',
	warm: 'warming up by the stove',
	lounge: 'on the beanbag',
	coffee: 'at the coffee bar',
	play: 'at the arcade',
	wrench: 'fixing a bike',
};

/** A place in the room to take, past the sofa: its seat, where, and what it is for. */
export interface Place {
	seat: number;
	x: number;
	y: number;
	doing: Doing;
	/** Only a tall room has it. */
	front?: boolean;
	/** The floor a click takes it from: x, y, width, height. */
	hit: readonly [number, number, number, number];
}

/** The place at the arcade cabinet: where you stand while you play. */
export const ARCADE_SEAT = 11;

export const PLACES: readonly Place[] = [
	{ seat: 5, x: 58, y: 96, doing: 'type', hit: [44, 86, 28, 16] },
	// Its floor starts under the sofa's lower row of names, which would take its clicks.
	{ seat: 6, x: 203, y: 104, doing: 'warm', hit: [190, 103, 26, 16] },
	{
		seat: 7,
		x: 104,
		y: FRONT_Y - 2,
		doing: 'lounge',
		front: true,
		hit: [90, FRONT_Y - 16, 28, 18],
	},
	{
		seat: 8,
		x: 146,
		y: FRONT_Y - 2,
		doing: 'lounge',
		front: true,
		hit: [132, FRONT_Y - 16, 28, 18],
	},
	{
		seat: 9,
		x: 266,
		y: FRONT_Y + 12,
		doing: 'coffee',
		front: true,
		hit: [256, FRONT_Y + 2, 20, 14],
	},
	{
		seat: 10,
		x: 296,
		y: FRONT_Y + 12,
		doing: 'coffee',
		front: true,
		hit: [286, FRONT_Y + 2, 20, 14],
	},
	{
		seat: 11,
		x: 233,
		y: FRONT_Y + 14,
		doing: 'play',
		front: true,
		hit: [221, FRONT_Y + 2, 24, 16],
	},
	{
		seat: 12,
		x: 40,
		y: FRONT_Y + 10,
		doing: 'wrench',
		front: true,
		hit: [24, FRONT_Y + 2, 36, 14],
	},
];

/** Which place a click at the stage's coordinates takes: a seat number, or 0. */
export function placeAt(x: number, y: number, front = false): number {
	if (y >= SEAT_BASE - 16 && y < SEAT_BASE + 11) {
		const seat = SEAT_XS.findIndex((sx) => Math.abs(x - sx) <= 10);
		if (seat >= 0) return seat + 1;
	}
	const place = PLACES.find(
		({ hit: [hx, hy, hw, hh], front: tall }) =>
			(!tall || front) && x >= hx && x < hx + hw && y >= hy && y < hy + hh,
	);
	return place?.seat ?? 0;
}

/** What marks a place under the pointer: the sofa's seat, or its patch of floor. */
export function placeBox(seat: number): Box {
	if (seat <= SEATS)
		return { x: SEAT_XS[seat - 1] - 10, y: SEAT_BASE - 16, w: 20, h: 24 };
	const [x, y, w, h] = PLACES.find((p) => p.seat === seat)!.hit;
	return { x, y, w, h };
}

export interface Rider extends Figure {
	watts: number;
	/** Where the cranks are, in radians, turned at the rider's cadence. */
	crank: number;
}

/** A place on the floor, in the stage's coordinates: a figure's centre and the row it sits on. */
export interface Spot {
	x: number;
	y: number;
}

/** A trainer: where it stands, which way it faces, and who rides it. */
export interface Bike extends Spot {
	/** 1 faces right, -1 left: always toward the rug. */
	face: 1 | -1;
	rider?: Rider;
}

/** Everyone in the call, placed (figures.ts). */
export interface Crew {
	/** Every trainer drawn: the two that always stand there, and one more for each rider past them. */
	bikes: Bike[];
	/** The sofa, seat by seat: null is a seat nobody took, ahead of one somebody did. */
	seated: (Figure | null)[];
	floor: ({ f: Figure } & Spot)[];
	/** Who took a place of their own (PLACES). */
	placed: ({ f: Figure } & Spot)[];
	/** Who stands: the two at the Töggeli table, facing it (1 is to the right). */
	standing?: ({ f: Figure; face: number } & Spot)[];
	/** Who is on the way to their place (figures.ts's walk): `step` 0 to 3. */
	walking?: ({ f: Figure; face: number; step: number } & Spot)[];
	/** Someone is stepping in: the door stands open. */
	door?: boolean;
	/** In the call with no spot left: counted beside the last one. */
	more: number;
}

/** A heart rising from whoever was clicked, in room pixels. */
export interface Heart {
	x: number;
	y: number;
	born: number;
}

/** The crew's life, as the room's objects show it. */
export interface Club {
	/** The chalkboard: the next plan's day and time, when there is one. */
	plan?: { day: string; time: string };
	/** Notes on the corkboard: the crew's pins. */
	pins: number;
	/** Riders on the crew's running session; the laptop shows it live. */
	live: number;
	/** Sessions ridden together: the plant grows with them. */
	sessions: number;
	/** Medals on the wall. */
	medals: number;
	/** How many rode each of the last sessions: a polaroid each. */
	polaroids: number[];
	/** What is up in each slot (furnish.ts); absent is the room as it came. */
	picks: Record<string, string>;
	/** The crew's name's first letter, for the neon sign. */
	initial: string;
	/** Each game's record, on the cabinet's screen in turn. */
	records: ArcadeRecord[];
	/** Riders who hold a game's record: they wear a crown. */
	crowns: string[];
	/** The crew's time together in voice: the room wears in with it. */
	togetherSec: number;
	/** The km stone's metres: crew sessions, the weekly board's riders only. */
	boardMetres: number;
}

/** A game's record as the cabinet shows it: the holder's initials and the score. */
export interface ArcadeRecord {
	initials: string;
	score: number;
}

export interface SceneInput {
	/** The whole room in scene pixels, never smaller than the stage. */
	w: number;
	h: number;
	/** A picture is on the wall: the wall takes every spare row (wallScreen). */
	cinema?: boolean;
	/** Seconds on the scene's own clock; motion holds still under reduced motion. */
	t: number;
	still: boolean;
	sky: Sky;
	weather: Weather;
	lampOn: boolean;
	crew: Crew;
	/** Whether something plays: the platter turns and its light is on. */
	playing: boolean;
	/** Beats on the music's clock, and whether there is a beat to follow. */
	beat: number;
	pulsing: boolean;
	/** Neon night: the ball is down and the room is lit in neon. */
	neon?: boolean;
	cat: Cat;
	/** Someone in the channel just petted it. */
	catAwake: boolean;
	hearts: Heart[];
	/** Riders celebrating a level or a streak: their heads, and since when (standing.ts). */
	cheers?: Heart[];
	/** The viewer's own time, for the wall clock. */
	hours: number;
	minutes: number;
	cuckoo: boolean;
	/** How dark the room is, eased so the lamp never flashes it. */
	shade: number;
	flyby?: Flyby;
	/** The cat knocked the mug off the desk. */
	mugDown: boolean;
	/** Someone scratched the record. */
	scratch: boolean;
	season: Season;
	/** When the crew last did the wave, on the scene's clock. */
	waveAt: number;
	/** House radio's picked style, '' for records: the record's label shows it. */
	radio: RadioPick;
	/** The goldfish was tapped and is jumping. */
	fishJump: boolean;
	/** The plant was touched and is in flower. */
	bloom: boolean;
	/** The arcade cabinet was tapped and is playing its race. */
	arcade: boolean;
	/** The stove is lit: flames in its window, a warm glow over the room. */
	fire: boolean;
	/** Friday from five: a pizza on the table (moments.ts). */
	pizza: boolean;
	/** The same evening in winter: fondue instead. */
	fondue: boolean;
	/** What the calendar brings today (moments.ts). */
	moment: Moment;
	/** What the crew's own things on the wall show. */
	club: Club;
	/** A rare visitor passing through (moments.ts). */
	visitor?: { kind: Visitor; f: number };
	/** Past midnight: an owl on the sill. */
	owl: boolean;
	/** The calendar's lesser days: a jersey, a breakfast, the Böögg (moments.ts). */
	day?: Day;
	/** What this screen did today: bites taken, the fish gone gold, a new polaroid sliding in (0 to 1). */
	today?: {
		bites: number;
		gold: boolean;
		slide?: number;
		/** Someone's dip into the fondue, 0 to 1, and whether it lost the bread. */
		dip?: { f: number; lost: boolean };
	};
	/** The advent calendar's doors open, through this day of December. */
	opened?: number;
	/** The Escalade marmite was smashed today. */
	smashed?: boolean;
	/** The room before its light is baked: the first frame, so it paints at once. */
	unlit?: boolean;
	/** Seconds into a first visit's glints (GLINT_SEC); absent once seen. */
	glint?: number;
	/** What the pointer is on, in stage coordinates: brackets mark it. */
	focus?: Box;
	/** A visitor is here: whoever is idle looks at it. */
	looking?: boolean;
	/** Seconds into a burst of confetti (BURST_SEC): a Proscht, or a new km plate. */
	burst?: number;
	/** Seconds into the km stone's glint for a new plate (BURST_SEC). */
	plate?: number;
	/** The match at the Töggeli table, from the hub's tick; absent or null is no match. */
	toeggeli?: ToeggeliState | null;
}

/** What waits on the table to be clicked: a breakfast with a bite left, the marmite, the fondue. */
export type TableOffer = '' | 'zopf' | 'gipfeli' | 'marmite' | 'fondue';

/** How hard things move on this beat: a kick's fall-off, or a slow idle. */
export function pulseOf(input: SceneInput): number {
	if (input.still) return 0.8;
	if (!input.pulsing) return 0.75 + 0.1 * Math.sin(input.t);
	const f = input.beat - Math.floor(input.beat);
	return Math.exp(-f * 5);
}

/**
 * Where the stage sits in a room of w × h: centred across, and in a room
 * taller than its front row needs (a phone) lowered a little, so the wall
 * grows above it as well as the floor below. Not before: a row spent on
 * the wall is a row the room's pixel cannot grow by (fit.ts).
 */
export function middleOf(w: number, h: number, cinema = false) {
	return {
		ox: Math.floor((w - SCENE_W) / 2),
		oy: cinema
			? Math.max(0, h - SCENE_H)
			: Math.max(0, Math.min(48, Math.floor((h - WHOLE_H) / 3))),
	};
}

/** Whether a room is tall enough for its front row: the beanbag, the plant and the arcade. */
export function hasFront(w: number, h: number, cinema = false): boolean {
	return !cinema && h - middleOf(w, h).oy >= FRONT_Y + 14;
}

/** The first row a sitter's head can reach: a screen on the wall stops above it. */
const SCREEN_FOOT = 52;
/** How far the screen hangs under the ceiling, clear of the bulbs. */
const SCREEN_TOP = 10;

/**
 * The projector screen, in room pixels: 16:9, in the middle, from under the
 * bulbs to just above the sofa. A picture on the wall gives the room this:
 * the floor stays, the wall grows up to the ceiling, and the window goes
 * behind the screen.
 */
export function wallScreen(w: number, h: number) {
	const { oy } = middleOf(w, h, true);
	const foot = oy + SCREEN_FOOT;
	const cols = Math.min(w - 24, Math.round(((foot - SCREEN_TOP) * 16) / 9));
	const rows = Math.round((cols * 9) / 16);
	return { x: Math.floor((w - cols) / 2), y: foot - rows, w: cols, h: rows };
}

export function drawScene(g: Ctx, input: SceneInput) {
	const { ox, oy } = middleOf(input.w, input.h, input.cinema);
	drawBack(g, input, ox, oy);
	g.save();
	g.translate(ox, oy);
	drawWindow(g, input);
	drawLive(g, input);
	if (input.crew.door) drawDoor(g);
	if (input.cinema) {
		g.save();
		g.translate(-ox, -oy);
		drawScreen(g, wallScreen(input.w, input.h));
		g.restore();
	}
	drawSofaCrew(g, input);
	// Behind everyone on the floor: its lane and spots are all further back
	// than the first row, so a rider sits in front of it, never under it.
	drawCat(g, input);
	drawFloorVisitor(g, input);
	drawFloorCrew(g, input);
	g.restore();
	drawLights(g, input);
	drawConfetti(g, input);
	drawBurst(g, input);
	drawHearts(g, input);
	drawCheers(g, input);
	drawShade(g, input, ox, oy);
	drawDisco(g, input);
	drawGlints(g, input, ox, oy);
	if (input.focus) drawFocus(g, input.focus, ox, oy);
}

/** Something in the room that answers a click, in the stage's coordinates. */
export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** Four corner brackets round what a click would take. They stand still. */
function drawFocus(g: Ctx, { x, y, w, h }: Box, ox: number, oy: number) {
	const arm = Math.max(2, Math.min(5, Math.floor(Math.min(w, h) / 4)));
	const [l, t, r, b] = [ox + x - 2, oy + y - 2, ox + x + w + 1, oy + y + h + 1];
	const corners = (c: string, d: number) => {
		for (const cy of [t, b]) {
			rect(g, l + d, cy + d, arm, 1, c);
			rect(g, r - arm + 1 + d, cy + d, arm, 1, c);
		}
		for (const cx of [l, r]) {
			rect(g, cx + d, t + d, 1, arm, c);
			rect(g, cx + d, b - arm + 1 + d, 1, arm, c);
		}
	};
	corners(C.ink, 1);
	corners(C.star, 0);
}

/** How long a burst of confetti falls, from the top of the room. */
export const BURST_SEC = 3;

function drawBurst(g: Ctx, s: SceneInput) {
	if (s.burst === undefined || s.burst < 0 || s.burst >= BURST_SEC) return;
	const hues = [C.heart, C.teal, C.amber, C.lilac, C.redLight];
	for (let i = 0; i < 70; i++) {
		const y = s.burst * (50 + hash3(i, 9, 3) * 70) - hash3(i, 9, 1) * 60;
		if (y < 0 || y > s.h) continue;
		const sway = s.still ? 0 : Math.sin(s.burst * 4 + i) * 3;
		const flip = !s.still && Math.floor(s.burst * 6 + i) % 2 === 0;
		const x = hash3(i, 9, 2) * s.w + sway;
		rect(g, x, y, flip ? 1 : 2, flip ? 2 : 1, hues[i % hues.length]);
	}
}

/** A sparkle at stage x, y, r pixels out from its middle. */
function sparkle(g: Ctx, x: number, y: number, r: number) {
	rect(g, x - r, y, 2 * r + 1, 1, C.star);
	rect(g, x, y - r, 1, 2 * r + 1, C.star);
}

/** How long a first visit's glints take, one thing after another. */
export const GLINT_SEC = 4;
const GLINT_EACH = 0.6;

/**
 * A first visit's sparkle on each thing a click answers, in turn, so a
 * rider who has never been here sees what the room does.
 */
function drawGlints(g: Ctx, s: SceneInput, ox: number, oy: number) {
	if (s.plate !== undefined && s.plate >= 0 && s.plate < BURST_SEC)
		sparkle(
			g,
			ox + STONE_X + 10,
			oy + STONE_Y - 14,
			1 + (Math.floor(s.plate * 4) % 3),
		);
	if (s.glint === undefined || s.glint >= GLINT_SEC) return;
	const all = [
		...SPOTS,
		...(hasFront(s.w, s.h, s.cinema) ? [ARCADE, TOEGGELI] : []),
	];
	all.forEach((p, i) => {
		const age = s.glint! - (i * (GLINT_SEC - GLINT_EACH)) / all.length;
		if (age < 0 || age >= GLINT_EACH) return;
		const r = Math.ceil(Math.min(age, GLINT_EACH - age) / 0.1);
		sparkle(g, ox + p.x + p.w - 2, oy + p.y + 2, r);
	});
}

/** Where a name hangs under someone, and where their head is, in room pixels. */
export interface Tag {
	id: string;
	x: number;
	/** The name's top row. */
	y: number;
	head: number;
	/** How wide their name may be. */
	span: number;
}

/** How far a name hung a row lower drops, so it clears the one beside it. */
export const TAG_DROP = 7;
/** The widest a name off the sofa may be, in room pixels, with nobody beside it. */
export const TAG_SPAN = 64;

export function tagsOf(
	crew: Crew,
	w: number,
	h: number,
	cinema = false,
): Tag[] {
	const { ox, oy } = middleOf(w, h, cinema);
	// Every other name on the sofa a row lower, so neighbours get twice the width.
	const tags: Tag[] = crew.seated.flatMap((f, i) =>
		f
			? [
					{
						id: f.id,
						x: ox + SEAT_XS[i],
						y: oy + 89 + (i % 2) * TAG_DROP,
						head: oy + SEAT_BASE - 19,
						span: (SEAT_XS[1] - SEAT_XS[0]) * 2,
					},
				]
			: [],
	);
	const loose: Tag[] = [];
	for (const { rider, x, y } of crew.bikes)
		if (rider)
			loose.push({
				id: rider.id,
				x: ox + x,
				y: oy + y + 4,
				head: oy + y - 31,
				span: TAG_SPAN,
			});
	for (const { f, x, y } of [...crew.floor, ...crew.placed])
		loose.push({
			id: f.id,
			x: ox + x,
			y: oy + y + 4,
			head: oy + y - 19,
			span: TAG_SPAN,
		});
	for (const { f, x, y } of crew.standing ?? [])
		loose.push({
			id: f.id,
			x: ox + x,
			y: oy + y + 4,
			head: oy + y - STAND_H,
			span: TAG_SPAN,
		});
	return [...tags, ...spread(loose)];
}

/**
 * Names off the sofa, each as wide as its row allows: a name drops a row
 * when another sits close beside it on the same one, the way the sofa's
 * do, and then takes the room to its nearest neighbour on its own row.
 */
function spread(tags: Tag[]): Tag[] {
	const sorted = [...tags].sort((a, b) => a.x - b.x || a.y - b.y);
	for (const [i, t] of sorted.entries()) {
		const left = sorted
			.slice(0, i)
			.findLast((o) => o.y === t.y && t.x - o.x < SPOT_DX * 2);
		if (left) t.y += TAG_DROP;
	}
	for (const t of sorted)
		t.span = sorted.reduce(
			(span, o) =>
				o !== t && Math.abs(o.y - t.y) < TAG_DROP
					? Math.min(span, Math.abs(o.x - t.x))
					: span,
			TAG_SPAN,
		);
	return sorted;
}

export type Hotspot =
	| 'lamp'
	| 'deck'
	| 'window'
	| 'clock'
	| 'stove'
	| 'fish'
	| 'plant'
	| 'arcade'
	| 'board'
	| 'cork'
	| 'laptop'
	| 'logbook'
	| 'bike'
	| 'stone'
	| 'table'
	| 'advent'
	| 'toeggeli';

/** What the room is like now, as far as the hints need to know. */
export interface HintState {
	lampOn: boolean;
	fire: boolean;
	/** House radio is on the deck. */
	onAir: boolean;
	/** The crew has a session running to join. */
	running: boolean;
	/** The bike takes you back to your ride, not to a new one. */
	riding: boolean;
	/** A spectator's screen cannot ride. */
	spectator: boolean;
	/** In December the tree stands where the plant does. */
	season?: Season;
	/** What the table offers a click. */
	table?: TableOffer;
	/** Today's advent door while it is still shut, else 0. */
	advent?: number;
	/** A Töggeli match is on at the table. */
	match?: boolean;
}

/**
 * What a clickable thing does now, for the pointer that finds it; '' where
 * it does nothing, which also takes its pointer away.
 */
export function hintOf(spot: Hotspot, s: HintState): string {
	switch (spot) {
		case 'lamp':
			return s.lampOn
				? 'Turn the lamp off, for everyone'
				: 'Turn the lamp on, for everyone';
		case 'deck':
			return s.onAir
				? 'House radio: change the style or skip the track'
				: 'House radio: pick something to play';
		case 'window':
			return 'The room: its mood, weather and lights';
		case 'clock':
			return 'The cuckoo clock';
		case 'stove':
			return s.fire
				? 'Put the stove out, for everyone'
				: 'Light the stove, for everyone';
		case 'fish':
			return 'The goldfish';
		case 'plant':
			return s.season === 'winter'
				? 'Light the star on the tree'
				: 'The plant grows with every session you ride together';
		case 'arcade':
			return 'The arcade: three games, Töggeli and your crew’s high scores';
		case 'toeggeli':
			return s.match
				? 'Watch the match at the Töggeli table'
				: 'Töggeli: challenge someone in the channel to a match';
		case 'board':
			return 'Open the crew’s schedule';
		case 'cork':
			return 'Open the crew’s page: its pins and last sessions';
		case 'laptop':
			return s.running
				? 'Open the session that is running'
				: 'No session running. Start one on the crew page';
		case 'logbook':
			return 'Your logbook: your level, streak and hours, for you alone';
		case 'bike':
			return s.riding ? 'Back to your ride' : s.spectator ? '' : 'Start riding';
		case 'stone':
			return 'The km your crew rode together, by the riders on its weekly board';
		case 'table':
			return s.table ? TABLE_HINTS[s.table] : '';
		case 'advent':
			return s.advent
				? `Open door ${s.advent} of the advent calendar, for everyone`
				: '';
	}
}

const TABLE_HINTS: Record<Exclude<TableOffer, ''>, string> = {
	zopf: 'Take a bite of the Zopf',
	gipfeli: 'Take a Gipfeli',
	marmite: 'Smash the marmite: it takes two of you at once',
	fondue: 'Dip your bread in the fondue',
};

/** Whether a click on it does something: the laptop with no session to join does not. */
export const acts = (spot: Hotspot, s: HintState): boolean =>
	(spot !== 'laptop' || s.running) && hintOf(spot, s) !== '';

/** What takes you to another page: a touch screen says so first and asks for a second tap. */
export const leaves = (spot: Hotspot): boolean =>
	spot === 'board' || spot === 'cork' || spot === 'laptop' || spot === 'bike';

const SPOTS: { spot: Hotspot; x: number; y: number; w: number; h: number }[] = [
	{ spot: 'logbook', x: 28, y: 52, w: 15, h: 10 },
	{ spot: 'clock', x: 216, y: 10, w: 22, h: 38 },
	{ spot: 'stove', x: 216, y: 48, w: 20, h: 38 },
	{ spot: 'lamp', x: 80, y: 34, w: 18, h: 28 },
	{ spot: 'fish', x: 268, y: 46, w: 15, h: 15 },
	{ spot: 'deck', x: 236, y: 38, w: 70, h: 46 },
	{ spot: 'window', x: 116, y: 8, w: 88, h: 48 },
	{ spot: 'plant', x: 6, y: 36, w: 24, h: 48 },
	{ spot: 'board', x: 62, y: 10, w: 42, h: 25 },
	{ spot: 'cork', x: 242, y: 10, w: 30, h: 28 },
	{ spot: 'laptop', x: 44, y: 44, w: 28, h: 18 },
	{ spot: 'bike', x: BIKE_XS[1] - 20, y: 100, w: 40, h: 40 },
	{ spot: 'bike', x: BIKE_XS[0] - 20, y: 100, w: 40, h: 40 },
	{ spot: 'stone', x: STONE_X - 2, y: STONE_Y - 16, w: 14, h: 18 },
];
/** What only some days put up: the advent calendar ahead of the window, the table's offer. */
const DAYS = {
	advent: { spot: 'advent' as const, x: 104, y: 4, w: 110, h: 9 },
	table: { spot: 'table' as const, x: 138, y: 100, w: 46, h: 22 },
};
const ARCADE = {
	spot: 'arcade' as const,
	x: 222,
	y: FRONT_Y - 40,
	w: 22,
	h: 40,
};
/** The Töggeli table and the floor round it, where its players stand. */
const TOEGGELI = {
	spot: 'toeggeli' as const,
	x: TOEGGELI_X - 22,
	y: TOEGGELI_Y - 30,
	w: 44,
	h: 33,
};

/** What a click at the stage's coordinates lands on, first match wins. */
export function spotAt(
	x: number,
	y: number,
	front = false,
	today: ('advent' | 'table')[] = [],
): ({ spot: Hotspot } & Box) | undefined {
	return [
		...(today.includes('advent') ? [DAYS.advent] : []),
		...SPOTS,
		...(front ? [ARCADE, TOEGGELI] : []),
		...(today.includes('table') ? [DAYS.table] : []),
	].find((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);
}
