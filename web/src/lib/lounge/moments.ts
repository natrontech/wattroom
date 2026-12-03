/**
 * What happens in the lounge on its own, the same on every screen in the
 * channel: like house radio, each is a pure function of the crew and the
 * server clock, so nothing crosses the wire. The cat's naps, what flies past
 * the window, the disco ball on a drop and the time of year.
 */
import { hash3 } from '#lib/lounge/hash.ts';

/** Where the cat may be, in the middle's coordinates: its centre and the row it rests on. */
export const CAT_SPOTS = [
	{ x: 293, y: 40 }, // on the speaker
	{ x: 110, y: 64 }, // the sofa's arm
	{ x: 34, y: 60 }, // the desk, beside the laptop
	{ x: 160, y: 136 }, // the rug, in front of the table
	{ x: 22, y: 100 }, // the floor by the plant
	{ x: 298, y: 98 }, // the floor by the cabinet
] as const;
/** The cat stays this long in one place; getting to the next is the start of it. */
export const CAT_SLOT_SEC = 150;
/** The floor in front of the furniture, where the cat walks from one place to the next. */
const CAT_LANE = 94;
/** A cat's amble in stage pixels a second: across the whole room in about fourteen. */
export const CAT_PACE = 20;
/** One jump, up onto the furniture or down from it. */
const CAT_JUMP_SEC = 0.5;

export type CatPose = 'sleep' | 'sit' | 'walk' | 'leap';
export interface Cat {
	x: number;
	y: number;
	pose: CatPose;
	/** -1 walking left, 1 right. */
	facing: number;
	/** Pixels walked on this way, so its legs step with the floor and never skate. */
	stride: number;
}

type Point = { x: number; y: number };

const catSpot = (seed: number, slot: number) =>
	CAT_SPOTS[Math.floor(hash3(seed, slot, 11) * CAT_SPOTS.length)];

const onFurniture = (p: Point) => p.y < CAT_LANE - 4;

/**
 * The way between two places: down off the furniture beside it, along the
 * floor, and up beside the next. Off the furniture or onto it is a jump.
 */
function catWay(from: Point, to: Point) {
	const dir = Math.sign(to.x - from.x) || 1;
	const floor = (p: Point, side: number) =>
		onFurniture(p) ? { x: p.x + side * 8, y: CAT_LANE } : p;
	const points = [from, floor(from, dir), floor(to, -dir), to];
	return points.slice(1).map((b, i) => {
		const a = points[i];
		const leap = onFurniture(a) || onFurniture(b);
		const far = Math.hypot(b.x - a.x, b.y - a.y);
		return { a, b, leap, sec: leap ? CAT_JUMP_SEC : far / CAT_PACE, far };
	});
}

export function catAt(seed: number, sec: number): Cat {
	const slot = Math.floor(sec / CAT_SLOT_SEC);
	let into = sec - slot * CAT_SLOT_SEC;
	const to = catSpot(seed, slot);
	const from = catSpot(seed, slot - 1);
	let stride = 0;
	if (from !== to)
		for (const { a, b, leap, sec: takes, far } of catWay(from, to)) {
			if (into >= takes) {
				into -= takes;
				if (!leap) stride += far;
				continue;
			}
			const f = into / takes;
			return {
				x: a.x + (b.x - a.x) * f,
				// A jump arcs; a walk keeps to the floor.
				y: a.y + (b.y - a.y) * f - (leap ? Math.sin(f * Math.PI) * 8 : 0),
				pose: leap ? 'leap' : 'walk',
				facing: Math.sign(b.x - a.x) || Math.sign(to.x - from.x) || 1,
				stride: stride + (leap ? 0 : far * f),
			};
		}
	return {
		...to,
		pose: hash3(seed, slot, 12) < 0.65 ? 'sleep' : 'sit',
		facing: 1,
		stride: 0,
	};
}

export type FlybyKind = 'plane' | 'birds' | 'balloon' | 'peloton' | 'ufo';
export interface Flyby {
	kind: FlybyKind;
	/** 0 as it enters the window, 1 as it leaves. */
	f: number;
	/** 1 left to right, -1 the other way. */
	dir: number;
	/** A peloton's riders: the crew's own while its session runs. */
	riders?: number;
}

/** One chance of something passing the window in each slot. */
export const FLYBY_SLOT_SEC = 200;
const FLYBY_SEC: Record<FlybyKind, number> = {
	plane: 14,
	birds: 18,
	balloon: 45,
	peloton: 24,
	ufo: 9,
};

function flybyKind(r: number): FlybyKind {
	if (r < 0.04) return 'ufo';
	if (r < 0.3) return 'plane';
	if (r < 0.55) return 'birds';
	if (r < 0.75) return 'balloon';
	return 'peloton';
}

/** The most riders a peloton past the window shows. */
export const PELOTON_MOST = 12;

/**
 * What passes the window now. While the crew's session runs, every slot
 * brings the peloton, one rider for each of the crew's riders on it.
 */
export function flybyAt(
	seed: number,
	sec: number,
	riding = 0,
): Flyby | undefined {
	const slot = Math.floor(sec / FLYBY_SLOT_SEC);
	if (!riding && hash3(seed, slot, 21) > 0.6) return undefined;
	const kind = riding ? 'peloton' : flybyKind(hash3(seed, slot, 22));
	const start = slot * FLYBY_SLOT_SEC + hash3(seed, slot, 23) * 140;
	const f = (sec - start) / FLYBY_SEC[kind];
	if (f < 0 || f > 1) return undefined;
	const dir = hash3(seed, slot, 24) < 0.5 ? 1 : -1;
	if (kind !== 'peloton') return { kind, f, dir };
	return { kind, f, dir, riders: riding ? Math.min(PELOTON_MOST, riding) : 5 };
}

/** The ball comes down for the melody of about a third of the radio's tunes. */
export function discoOn(section: string, tuneSlot: number): boolean {
	return section === 'melody' && hash3(tuneSlot, 7, 7) < 0.35;
}

/** The clock's bird calls for the first seconds of every hour. */
export function cuckooing(minutes: number, seconds: number): boolean {
	return minutes === 0 && seconds < 6;
}

export type Season = '' | 'halloween' | 'winter';

/** The week before Halloween and December up to Boxing Day dress the room. */
export function seasonOf(date: Date): Season {
	const month = date.getMonth();
	const day = date.getDate();
	if (month === 9 && day >= 25) return 'halloween';
	if (month === 11 && day <= 26) return 'winter';
	return '';
}

/** Friday from five in the evening: a pizza on the table. */
export function pizzaNight(date: Date): boolean {
	return date.getDay() === 5 && date.getHours() >= 17;
}

/** The same Friday from December to February is fondue, in a caquelon. */
export function fondueNight(date: Date): boolean {
	const month = date.getMonth();
	return pizzaNight(date) && (month === 11 || month <= 1);
}

/** What the calendar brings to the room, one thing at a time. */
export type Moment =
	| ''
	| 'newyear'
	| 'fasnacht'
	| 'easter'
	| 'blossom'
	| 'august'
	| 'leaves'
	| 'samichlaus';

/** Easter Sunday in a year, by the anonymous Gregorian algorithm. */
export function easterSunday(year: number): Date {
	const a = year % 19;
	const b = Math.floor(year / 100);
	const c = year % 100;
	const d = Math.floor(b / 4);
	const e = b % 4;
	const f = Math.floor((b + 8) / 25);
	const g = Math.floor((b - f + 1) / 3);
	const h = (19 * a + b - d - g + 15) % 30;
	const i = Math.floor(c / 4);
	const k = c % 4;
	const l = (32 + 2 * e + 2 * i - h - k) % 7;
	const m = Math.floor((a + 11 * h + 22 * l) / 451);
	const n = h + l - 7 * m + 114;
	return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

const DAY_MS = 86_400_000;

/**
 * The day's moment: dated feasts first, then what the season does past the
 * window. Fasnacht runs from Schmutziger Donnerstag to the Tuesday, 52 to 47
 * days before Easter. Rounded, so a clock change cannot move a day.
 */
export function momentOf(date: Date): Moment {
	const month = date.getMonth();
	const day = date.getDate();
	const evening = date.getHours() >= 18;
	if ((month === 11 && day === 31 && evening) || (month === 0 && day === 1))
		return 'newyear';
	if ((month === 6 && day === 31 && evening) || (month === 7 && day === 1))
		return 'august';
	if ((month === 11 && day === 5 && evening) || (month === 11 && day === 6))
		return 'samichlaus';
	const today = new Date(date.getFullYear(), month, day).getTime();
	const easter = Math.round(
		(today - easterSunday(date.getFullYear()).getTime()) / DAY_MS,
	);
	if (easter >= -52 && easter <= -47) return 'fasnacht';
	if (easter >= -2 && easter <= 1) return 'easter';
	if (month === 3 || (month === 4 && day <= 15)) return 'blossom';
	if ((month === 8 && day >= 20) || month === 9 || (month === 10 && day <= 15))
		return 'leaves';
	return '';
}

/** A race's leader's jersey, pinned to the corkboard while the race runs. */
export type Jersey = '' | 'giro' | 'suisse' | 'tour' | 'vuelta' | 'worlds';

/**
 * Which race is on: the Giro's pink from 9 to 31 May, the Tour de Suisse's
 * yellow with its cross from 13 to 21 June, the Tour's yellow from 1 to 27
 * July, the Vuelta's red from 22 August to 13 September, and the rainbow
 * bands of the Worlds from 20 to 27 September.
 */
export function jerseyOf(date: Date): Jersey {
	const month = date.getMonth();
	const day = date.getDate();
	if (month === 4 && day >= 9) return 'giro';
	if (month === 5 && day >= 13 && day <= 21) return 'suisse';
	if (month === 6 && day <= 27) return 'tour';
	if ((month === 7 && day >= 22) || (month === 8 && day <= 13)) return 'vuelta';
	if (month === 8 && day >= 20 && day <= 27) return 'worlds';
	return '';
}

/** What waits on the table on a weekend morning: Sunday's Zopf, Saturday's Gipfeli. */
export type Breakfast = '' | 'zopf' | 'gipfeli';

/** Bites in a Zopf and Gipfeli in the basket: a tap takes one. */
export const BITES: Record<Exclude<Breakfast, ''>, number> = {
	zopf: 5,
	gipfeli: 4,
};

/** From six to eleven: a Zopf on Sundays, Gipfeli on Saturdays. */
export function breakfastOf(date: Date): Breakfast {
	const hours = date.getHours();
	if (hours < 6 || hours >= 11) return '';
	if (date.getDay() === 0) return 'zopf';
	return date.getDay() === 6 ? 'gipfeli' : '';
}

/**
 * Sechseläuten: the third Monday in April, a week later when that is Easter
 * Monday and a week earlier when it falls in Holy Week.
 */
export function sechselaeuten(year: number): Date {
	const monday = 1 + ((8 - new Date(year, 3, 1).getDay()) % 7);
	const third = new Date(year, 3, monday + 14);
	const fromEaster = Math.round(
		(third.getTime() - easterSunday(year).getTime()) / DAY_MS,
	);
	if (fromEaster === 1) return new Date(year, 3, monday + 21);
	if (fromEaster >= -6 && fromEaster < 0) return new Date(year, 3, monday + 7);
	return third;
}

/** The Böögg stands from noon, burns from six, and its embers are cold by eight. */
const BOOEGG_FROM = 12;
const BOOEGG_LIT = 18;
const BOOEGG_GONE = 20;

/** Children crossing the window: one procession a slot, this long on its way. */
export const PROCESSION_SLOT_SEC = 240;
export const PROCESSION_SEC = 40;

export interface Procession {
	/** Chalandamarz's cowbells by day, or Räbeliechtli lanterns at dusk. */
	kind: 'bells' | 'lanterns';
	/** 0 as the first child comes in, 1 as the last one leaves. */
	f: number;
}

/** What the calendar does in the room today, beyond its one moment. */
export interface Day {
	/** The viewer's date as YYYY-MM-DD: what a screen did today keys on it. */
	key: string;
	jersey: Jersey;
	breakfast: Breakfast;
	/** Sechseläuten: seconds since 18:00 (less than 0 while it stands) and when its head bursts. */
	booegg?: { since: number; boom: number };
	procession?: Procession;
	/** 1 to 15 November: Räbeliechtli on the sill, lit from five. */
	raebeli?: { lit: boolean };
	/** Presents under the tree. */
	christmasEve: boolean;
	/** The first of April: things hang upside down and a duck swims with the fish. */
	aprilFool: boolean;
	/** 1 to 24 December: today's door of the advent calendar, else 0. */
	advent: number;
	/** 11 and 12 December, the Escalade: a chocolate marmite on the table. */
	escalade: boolean;
}

/** A day as YYYY-MM-DD: what a screen did today, and the advent door opened last, key on it. */
export const keyOf = (date: Date) =>
	`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** What's behind the advent calendar's doors, in turn. */
export const ADVENT_GIFTS = [
	'a Mailänderli',
	'a Zimtstern',
	'a mandarin',
	'a walnut',
	'a Brunsli',
	'a candle',
	'a bell',
	'a Spitzbueb',
] as const;

/** Door `n`'s gift, by its place in ADVENT_GIFTS. */
export const giftOf = (n: number) => (n * 5) % ADVENT_GIFTS.length;

/** One dip in this many loses its bread in the fondue. */
export const DIPS_PER_LOSS = 8;

/** Whether the dip with this emoteSeq lost its bread: the same on every screen. */
export const breadLost = (seq: number) => hash3(seq, 8, 8) < 1 / DIPS_PER_LOSS;

function pad(n: number) {
	return String(n).padStart(2, '0');
}

/**
 * The day's calendar at `date`, the viewer's own clock; `sec` is the server
 * clock in seconds, which times a procession the same on every screen.
 */
export function dayOf(date: Date, sec = date.getTime() / 1000): Day {
	const year = date.getFullYear();
	const month = date.getMonth();
	const day = date.getDate();
	const hours = date.getHours();
	const since =
		(hours - BOOEGG_LIT) * 3600 + date.getMinutes() * 60 + date.getSeconds();
	const sechse = sechselaeuten(year);
	const booegg =
		month === 3 &&
		day === sechse.getDate() &&
		hours >= BOOEGG_FROM &&
		hours < BOOEGG_GONE
			? { since, boom: Math.round(360 + hash3(year, 6, 6) * 1800) }
			: undefined;
	const raebeli = month === 10 && day <= 15;
	const kind =
		month === 2 && day === 1 && hours >= 8 && hours < 18
			? 'bells'
			: raebeli && hours >= 17 && hours < 21
				? 'lanterns'
				: undefined;
	const slot = Math.floor(sec / PROCESSION_SLOT_SEC);
	const f =
		(sec -
			slot * PROCESSION_SLOT_SEC -
			hash3(slot, 3, 1) * (PROCESSION_SLOT_SEC - PROCESSION_SEC)) /
		PROCESSION_SEC;
	return {
		key: keyOf(date),
		jersey: jerseyOf(date),
		// Samichlaus's bread man has the table to himself.
		breakfast: momentOf(date) === 'samichlaus' ? '' : breakfastOf(date),
		booegg,
		procession: kind && f >= 0 && f <= 1 ? { kind, f } : undefined,
		raebeli: raebeli ? { lit: hours >= 17 } : undefined,
		christmasEve: month === 11 && day === 24,
		aprilFool: month === 3 && day === 1,
		advent: month === 11 && day <= 24 ? day : 0,
		escalade: month === 11 && (day === 11 || day === 12),
	};
}

/** From midnight to four an owl keeps the sill. */
export function owlHours(hours: number): boolean {
	return hours < 4;
}

/** The album's rare visitors. The hub's LoungeVisitors keeps the same list. */
export const VISITORS = [
	'fox',
	'cow',
	'star',
	'rainbow',
	'snail',
	'hedgehog',
	'mouse',
	'ibex',
	'sleigh',
	'bat',
	'drone',
	'marmot',
] as const;
export type Visitor = (typeof VISITORS)[number];

/** What decides who may come by. */
export interface VisitorWeather {
	sky: 'night' | 'dusk' | 'day';
	weather: 'rain' | 'clear' | 'snow';
	lampOn: boolean;
	moment: Moment;
	season: Season;
	pizza: boolean;
	/** The night of the 24th of December. */
	christmasEve: boolean;
	/** Door 24 is open: the sleigh comes by in every slot. */
	sleigh?: boolean;
}

/** Who may come by right now. */
export function visitorsFor(c: VisitorWeather): Visitor[] {
	const night = c.sky === 'night';
	const day = c.sky === 'day';
	const can: [Visitor, boolean][] = [
		['fox', c.weather === 'snow' && night],
		['cow', c.weather === 'clear' && day],
		['star', c.weather === 'clear' && night],
		['rainbow', c.weather === 'rain' && day],
		['snail', c.weather === 'rain' && !day],
		['hedgehog', c.moment === 'leaves' && !day],
		['mouse', !c.lampOn],
		['ibex', c.weather === 'snow' && day],
		['sleigh', c.christmasEve],
		['bat', c.season === 'halloween' && night],
		['drone', c.pizza],
		['marmot', c.moment === 'blossom' && day],
	];
	return can.filter(([, yes]) => yes).map(([kind]) => kind);
}

/** One chance of a visitor in each slot, and how long one stays. */
export const VISITOR_SLOT_SEC = 300;
export const VISITOR_STAY_SEC = 24;

/** Who is passing through right now, and how far along they are, 0 to 1. */
export function visitorAt(
	seed: number,
	sec: number,
	c: VisitorWeather,
): { kind: Visitor; f: number } | undefined {
	const slot = Math.floor(sec / VISITOR_SLOT_SEC);
	const sleigh = c.sleigh && c.christmasEve;
	if (!sleigh && hash3(seed, slot, 43) > 0.5) return undefined;
	const start =
		slot * VISITOR_SLOT_SEC +
		hash3(seed, slot, 41) * (VISITOR_SLOT_SEC - VISITOR_STAY_SEC);
	if (sec < start || sec >= start + VISITOR_STAY_SEC) return undefined;
	const can: Visitor[] = sleigh ? ['sleigh'] : visitorsFor(c);
	if (!can.length) return undefined;
	return {
		kind: can[Math.floor(hash3(seed, slot, 47) * can.length)],
		f: (sec - start) / VISITOR_STAY_SEC,
	};
}
