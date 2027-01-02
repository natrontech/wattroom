/**
 * Who the lounge seats and who it puts on a trainer, from the channel's
 * riders: everyone riding on a trainer, four on the sofa, the rest on
 * cushions around the rug, nearest the table first. Shirts are the jersey the world would seed for
 * the rider, so a crewmate wears the same colour on the sofa as on the road.
 */
import type { LiveRider } from '#lib/channel/types.ts';
import {
	CUSHIONS,
	HAIRS,
	LOUNGE,
	SKINS,
	shadeOf,
} from '#lib/lounge/palette.ts';
import { dyed, lookOf } from '#lib/lounge/look.ts';
import { hash3 } from '#lib/lounge/hash.ts';
import {
	BIKES_ALWAYS,
	BIKE_DY,
	BIKE_GROUND,
	BIKE_XS,
	DOOR_X,
	FLOOR_Y,
	FRONT_Y,
	PLACES,
	SCENE_W,
	SEATS,
	SEAT_BASE,
	SEAT_XS,
	hasFront,
	SPOT_DX,
	SPOT_DY,
	TOEGGELI_ENDS,
	TOEGGELI_X,
	TOEGGELI_Y,
	middleOf,
	type Bike,
	type Doing,
	type Crew,
	type Figure,
	type Rider,
	type Spot,
} from '#lib/lounge/scene.ts';
import { fnv, hexOf, seededLoadout } from '#lib/world/loadout.ts';

/**
 * A rider as the lounge draws them: the look they put together (look.ts), or
 * the one seeded from their id. A top left at its default is the jersey the
 * road would seed them.
 */
// ponytail: the road's seeded jersey only, not the outfit a Look hash fetches.
export function dress(
	r: Pick<LiveRider, 'id' | 'name' | 'loungeLook'> & Partial<LiveRider>,
): Figure {
	return {
		id: r.id,
		name: r.name,
		...outfitOf(r.id, r.loungeLook),
		speaking: !!r.speaking,
		// Away closes the mic too: asleep says it, without the headphones.
		muted: !!r.muted && !r.away,
		away: r.away ? (r.awayReason ?? '') : undefined,
		sounding: !!r.sounding,
		faded: !!r.linkLost,
		seat: r.seat,
		emote: r.away ? undefined : r.emote,
	};
}

type Outfit = Omit<
	Figure,
	| 'id'
	| 'name'
	| 'speaking'
	| 'muted'
	| 'away'
	| 'sounding'
	| 'faded'
	| 'seat'
	| 'emote'
	| 'cooling'
	| 'doing'
>;

/** Outfits worked out, by rider, look and theme: the colour maths is too much for every frame. */
const outfits = new Map<string, Outfit>();
const OUTFITS_KEPT = 256;

/** What a rider wears in the lounge's theme now (palette.ts's LOUNGE). */
function outfitOf(id: string, text: string | undefined): Outfit {
	// The theme's neon turns every colour, and its family sets the ink.
	const key = `${id}:${text ?? ''}:${LOUNGE.frame}:${LOUNGE.ink}`;
	const kept = outfits.get(key);
	if (kept) return kept;
	const seed = fnv(id);
	const look = lookOf(id, text);
	const skin = SKINS[look.skin];
	const jersey =
		hexOf.get(String(seededLoadout(id).colours?.jerseyA)) ?? LOUNGE.shirt;
	const shirt = dyed(look.topColour, jersey);
	const pants = dyed(look.trousers, LOUNGE.pants);
	const made: Outfit = {
		skin,
		skinShade: shadeOf(skin),
		hair: HAIRS[look.hairColour],
		hairStyle: look.hair,
		shirt,
		shirtShade: shadeOf(shirt),
		top: look.top,
		pattern: look.pattern,
		accent: look.accent ? dyed(look.accent, '') : undefined,
		pants,
		pantsShade: look.trousers ? shadeOf(pants) : LOUNGE.pantsDark,
		legs: look.legs,
		shoes: dyed(look.shoes, LOUNGE.ink),
		glasses: look.glasses,
		cap: look.hatColour ? dyed(look.hatColour, '') : undefined,
		hat: look.hat,
		scarf: look.scarf ? dyed(look.scarf, '') : undefined,
		socks: look.socks ? dyed(look.socks, '') : undefined,
		beard: look.beard,
		badge: look.badge,
		pet: look.pet,
		cheeks: look.cheeks,
		cushion: LOUNGE[CUSHIONS[(seed >>> 16) % CUSHIONS.length]],
	};
	if (outfits.size >= OUTFITS_KEPT) outfits.clear();
	outfits.set(key, made);
	return made;
}

/** Everyone riding, you first: each gets a trainer. */
export function ridersOf(riders: LiveRider[], t: number): Rider[] {
	return riders
		.filter((r) => r.riding && !r.away)
		.sort((a, b) => Number(!!b.you) - Number(!!a.you))
		.map((r) => ({
			...dress(r),
			watts: r.stale ? 0 : r.watts,
			// In eighths of a turn, as sprites step: smooth legs on a pixel bike shimmer.
			crank: (Math.floor(((t * (r.cadence || 80)) / 60) * 8) / 8) * Math.PI * 2,
		}));
}

/** Everyone else in the call, in the channel's order. */
export function seatedOf(
	riders: LiveRider[],
	onBikes: Set<string>,
	cooling: ReadonlySet<string> = NOBODY,
): Figure[] {
	// Everyone in the channel, in voice or not: the sidebar lists them too.
	return riders
		.filter((r) => !onBikes.has(r.id))
		.map((r) => ({ ...dress(r), cooling: cooling.has(r.id) }));
}

const NOBODY: ReadonlySet<string> = new Set();

/** How long someone keeps at one idle thing before the next. */
export const IDLE_SLOT_SEC = 50;

/**
 * What someone sitting about is up to: a function of who they are and the
 * server's clock, so every screen sees the same. Some of the time, nothing.
 */
export function idleOf(id: string, sec: number, music: boolean): Doing {
	const slot = Math.floor((sec + (fnv(id) % IDLE_SLOT_SEC)) / IDLE_SLOT_SEC);
	const pick = hash3(fnv(id), slot, 61);
	if (pick < 0.3) return '';
	const list: Doing[] = ['sip', 'read', 'phone', 'stretch', 'sip'];
	if (music) list.push('nod', 'nod');
	return list[Math.floor(hash3(fnv(id), slot, 67) * list.length)];
}

/** How long a rider keeps the towel on after getting off the bike. */
export const COOLING_SEC = 600;

/**
 * Who just got off the bike. A pure step over the roster's riding flag, so
 * nothing about a ride but that it ended is known here; each screen starts
 * counting when it sees the ride end.
 */
export function cooled(
	riders: readonly { id: string; riding?: unknown }[],
	wasRiding: ReadonlySet<string>,
	until: ReadonlyMap<string, number>,
	clock: number,
): { riding: Set<string>; until: Map<string, number> } {
	const riding = new Set(riders.filter((r) => r.riding).map((r) => r.id));
	const next = new Map([...until].filter(([, end]) => end > clock));
	for (const id of wasRiding)
		if (!riding.has(id)) next.set(id, clock + COOLING_SEC);
	for (const id of riding) next.delete(id);
	return { riding, until: next };
}

/** Where the trainers stand in a room w × h: both sides of the rug, row under row. */
export function bikeSlots(w: number, h: number, cinema = false): Bike[] {
	const { oy } = middleOf(w, h, cinema);
	const slots: Bike[] = [];
	const front = hasFront(w, h, cinema);
	for (let y = BIKE_GROUND; y + oy + 8 <= h; y += BIKE_DY) {
		// The front row's furniture stands where a third row would.
		if (front && y > FRONT_Y - 44 && y < FRONT_Y + 24) continue;
		for (const x of BIKE_XS) slots.push({ x, y, face: x > 160 ? -1 : 1 });
	}
	return slots;
}

/** Where nobody may sit: in front of the sofa, at the table, on the bike. */
function blocked({ x, y }: Spot, front: boolean): boolean {
	if (y < 112 && x > 98 && x < 222) return true;
	if (y < 142 && Math.abs(x - 160) < 36) return true;
	if (BIKE_XS.some((b) => Math.abs(x - b) < 20)) return true;
	if (!front) return false;
	// The floor's crates, the Töggeli table and its players, and the front row.
	if (y > 170 && y < 208 && (x < 66 || x > 262)) return true;
	if (
		y > TOEGGELI_Y - 40 &&
		y < TOEGGELI_Y + 14 &&
		Math.abs(x - TOEGGELI_X) < 46
	)
		return true;
	return y > FRONT_Y - 30 && y < FRONT_Y + 24;
}

/** How far a spot is from the table, wider than deep, as the rug is. */
const fromTable = ({ x, y }: Spot) => ((x - 160) / 1.6) ** 2 + (y - 128) ** 2;

let cached: { key: string; spots: Spot[] } | undefined;

/**
 * Every place on the floor of a room w × h, in the stage's coordinates,
 * nearest the table first: a staggered grid a name's height apart, inside
 * the room and clear of the furniture.
 */
export function floorSpots(w: number, h: number, cinema = false): Spot[] {
	const key = `${w}x${h}:${cinema}`;
	if (cached?.key === key) return cached.spots;
	const { ox, oy } = middleOf(w, h, cinema);
	const spots: Spot[] = [];
	for (let row = 0; 104 + row * SPOT_DY + oy <= h - 10; row++) {
		const y = 104 + row * SPOT_DY;
		for (
			let x = 160 + (row % 2) * (SPOT_DX / 2);
			x + ox <= w - 12;
			x += SPOT_DX
		)
			spots.push({ x, y });
		for (
			let x = 160 + (row % 2) * (SPOT_DX / 2) - SPOT_DX;
			x + ox >= 12;
			x -= SPOT_DX
		)
			spots.push({ x, y });
	}
	const front = hasFront(w, h, cinema);
	const open = spots
		.filter((p) => !blocked(p, front))
		.sort((a, b) => fromTable(a) - fromTable(b));
	cached = { key, spots: open };
	return open;
}

/**
 * Everyone in the call, placed: each rider on a trainer, four on the sofa,
 * the rest round the rug. Anyone past the last spot is counted, not drawn.
 * `kept` holds where each sat the last time and is rewritten, so a screen
 * that passes the same map every frame never moves anyone already sitting.
 * The two `players` of a Töggeli match stand at the table's ends instead,
 * in a room tall enough to show it.
 */
export function crewOf(
	riders: LiveRider[],
	t: number,
	w: number,
	h: number,
	cooling: ReadonlySet<string> = NOBODY,
	now: { sec: number; music: boolean } = { sec: 0, music: false },
	cinema = false,
	kept: Map<string, number> = new Map(),
	players: readonly string[] = [],
): Crew {
	const slots = bikeSlots(Math.max(SCENE_W, w), h, cinema);
	const onBikes = ridersOf(riders, t).slice(0, slots.length);
	const bikes = slots
		.slice(0, Math.max(BIKES_ALWAYS, onBikes.length))
		.map((slot, i) => ({ ...slot, rider: onBikes[i] }));
	const front = hasFront(Math.max(SCENE_W, w), h, cinema);
	const away = new Set(onBikes.map((r) => r.id));
	const standing: NonNullable<Crew['standing']> = [];
	players.slice(0, 2).forEach((id, end) => {
		const r = front && !away.has(id) && riders.find((o) => o.id === id);
		if (!r || r.away) return;
		away.add(id);
		standing.push({
			f: { ...dress(r), cooling: cooling.has(id), doing: '' },
			x: TOEGGELI_ENDS[end],
			y: TOEGGELI_Y,
			face: end ? -1 : 1,
		});
	});
	const rest = seatedOf(riders, away, cooling);
	const up = (f: Figure): Figure => ({
		...f,
		doing:
			f.speaking || f.away !== undefined
				? ''
				: idleOf(f.id, now.sec, now.music),
	});
	// Slots: the sofa's seats 0 to 3, then SEATS + each floor spot.
	const spots = floorSpots(Math.max(SCENE_W, w), h, cinema);
	const sofa: (Figure | null)[] = Array.from({ length: SEATS }, () => null);
	const floor: (Figure | null)[] = spots.map(() => null);
	const placed: Crew['placed'] = [];
	const taken = new Set<number>();
	const free = (i: number) => (i < SEATS ? !sofa[i] : !floor[i - SEATS]);
	const was = new Map(kept);
	kept.clear();
	// Who sits where they picked keeps it, then a new pick, then whoever was
	// already sitting; nobody moves for a newcomer.
	const rank = (f: Figure) =>
		f.seat ? (was.get(f.id) === f.seat - 1 ? 0 : 1) : was.has(f.id) ? 2 : 3;
	let more = 0;
	for (const f of [...rest].sort((a, b) => rank(a) - rank(b))) {
		const place = PLACES.find((p) => p.seat === f.seat);
		if (place && !taken.has(place.seat) && (!place.front || front)) {
			taken.add(place.seat);
			placed.push({
				f: { ...f, doing: f.away === undefined ? place.doing : '' },
				x: place.x,
				y: place.y,
			});
			continue;
		}
		const want = f.seat && f.seat <= SEATS ? f.seat - 1 : was.get(f.id);
		let at =
			want !== undefined && want < SEATS + floor.length && free(want)
				? want
				: -1;
		// A newcomer: the sofa seat their id picks or the next free one, then
		// the floor nearest the table.
		for (let j = 0; at < 0 && j < SEATS + floor.length; j++) {
			const i = j < SEATS ? (fnv(f.id) + j) % SEATS : j;
			if (free(i)) at = i;
		}
		if (at < 0) {
			more++;
			continue;
		}
		if (at < SEATS) sofa[at] = up(f);
		else floor[at - SEATS] = up(f);
		kept.set(f.id, at);
	}
	while (sofa.length && !sofa[sofa.length - 1]) sofa.pop();
	return {
		bikes,
		seated: sofa,
		floor: floor.flatMap((f, i) => (f ? [{ f, ...spots[i] }] : [])),
		placed,
		standing,
		more,
	};
}

/** How fast someone crosses the room, in stage pixels a second. */
export const WALK_SPEED = 40;
/** The longest a walk takes: a far place is walked to faster. */
export const WALK_MAX_SEC = 5;
/** The row everyone crosses the room along: in front of the sofa, behind the rug. */
export const LANE_Y = 90;
/** Where the door on the left wall lets someone in. */
export const DOOR_SPOT: Spot = { x: DOOR_X, y: FLOOR_Y + 6 };
/**
 * Where someone steps off the sofa or onto it, in front of their seat: just
 * where their head stands as high as it sits, so sitting down folds the legs.
 */
export const SOFA_FRONT_Y = SEAT_BASE + 9; // draw-people's LEG
/** How long getting down onto a cushion or up off it takes, a squat. */
export const SQUAT_SEC = 0.25;
/** How deep the squat goes, in rows. */
const SQUAT = 6;
/** How long landing in a place sinks the sitter a row. */
const PLOP_SEC = 0.12;
/** How long the door stands open behind someone stepping in. */
const DOOR_OPEN_SEC = 0.8;
/** Who is in the room when it opens, after it resizes or after a hidden tab, is simply there. */
const SETTLE_SEC = 2;
/** Frames further apart than this were a hidden tab: the room settles again. */
const GAP_SEC = 1;
/** Someone back within this long keeps their place without walking in again. */
const GONE_SEC = 10;

interface Leg {
	path: Spot[];
	len: number;
	start: number;
	sec: number;
	/** Getting up off the floor at the start, down onto it at the end. */
	up: boolean;
	down: boolean;
	/** The cushions at either end, by colour: they stay put while someone walks. */
	cushionFrom?: string;
	cushionTo?: string;
}

/** Who walks where, kept by the screen from frame to frame as crewOf's `kept` is. */
export interface Walks {
	/** The room size the places were worked out for: a resize moves places, and nobody walks for it. */
	room: string;
	/** When the room first had someone in it. */
	since?: number;
	/** The last frame's clock. */
	last?: number;
	/** Each rider's place last frame, and when they were last in the room. */
	at: Map<string, Spot & { seen: number; low?: boolean; cushion?: string }>;
	/** Who is under way. */
	on: Map<string, Leg>;
	/** When each walk ended in its place. */
	landed: Map<string, number>;
}

export const newWalks = (): Walks => ({
	room: '',
	at: new Map(),
	on: new Map(),
	landed: new Map(),
});

/** From a to b: to the lane, along it, then to the place. */
export function pathOf(a: Spot, b: Spot): Spot[] {
	const corners = [a, { x: a.x, y: LANE_Y }, { x: b.x, y: LANE_Y }, b];
	return corners.filter(
		(p, i) => i === 0 || p.x !== corners[i - 1].x || p.y !== corners[i - 1].y,
	);
}

const legOf = (a: Spot, b: Spot) => Math.abs(b.x - a.x) + Math.abs(b.y - a.y);

/** Where a walk is at t, facing 1 right, -1 left or 0 the room. */
function along(w: Leg, t: number): Spot & { face: number } {
	let d = w.sec > 0 ? Math.min(1, (t - w.start) / w.sec) * w.len : w.len;
	for (let i = 1; i < w.path.length; i++) {
		const a = w.path[i - 1];
		const b = w.path[i];
		const n = legOf(a, b);
		if (d <= n || i === w.path.length - 1) {
			const k = n ? Math.min(1, d / n) : 1;
			return {
				x: Math.round(a.x + (b.x - a.x) * k),
				y: Math.round(a.y + (b.y - a.y) * k),
				face: Math.sign(b.x - a.x),
			};
		}
		d -= n;
	}
	return { ...w.path[0], face: 0 };
}

/** How deep a walker is squatting: getting up off the floor, or down onto it. */
function squat(w: Leg, t: number): number {
	const from = w.up ? t - w.start : Infinity;
	const to = w.down ? w.start + w.sec - t : Infinity;
	const k = Math.min(from, to) / SQUAT_SEC;
	return k < 1 ? Math.round(SQUAT * (1 - k)) : 0;
}

/**
 * Where each rider is to be: a sofa seat counts from the floor in front of
 * it; a cushion or a place on the floor is squatted down to (`low`).
 */
function goalsOf(crew: Crew) {
	const goals = new Map<
		string,
		{ f: Figure; jump?: boolean; low?: boolean; cushion?: string } & Spot
	>();
	crew.seated.forEach(
		(f, i) => f && goals.set(f.id, { f, x: SEAT_XS[i], y: SOFA_FRONT_Y }),
	);
	for (const p of crew.floor)
		goals.set(p.f.id, { ...p, low: true, cushion: p.f.cushion });
	for (const p of crew.placed) goals.set(p.f.id, { ...p, low: true });
	for (const p of crew.standing ?? []) goals.set(p.f.id, p);
	// A trainer is jumped onto; getting off it walks from it.
	for (const b of crew.bikes)
		if (b.rider)
			goals.set(b.rider.id, { f: b.rider, x: b.x, y: b.y, jump: true });
	return goals;
}

/**
 * The crew with whoever is on the way to their place lifted out of it and
 * walking: a newcomer from the door on the left wall, anyone whose place
 * changed from where they were, awake until they are there. Nobody walks
 * while the room settles, or onto a trainer. `walks` is rewritten, so a screen
 * passes the same one every frame; `room` names the room's size.
 */
export function walk(crew: Crew, walks: Walks, t: number, room: string): Crew {
	if (walks.room !== room) {
		walks.room = room;
		walks.since = undefined;
		walks.at.clear();
		walks.on.clear();
		walks.landed.clear();
	}
	if (walks.last !== undefined && t - walks.last > GAP_SEC)
		walks.since = undefined;
	walks.last = t;
	const goals = goalsOf(crew);
	if (goals.size && walks.since === undefined) walks.since = t;
	const settled = walks.since !== undefined && t - walks.since >= SETTLE_SEC;
	for (const [id, to] of goals) {
		const was = walks.at.get(id);
		walks.at.set(id, {
			x: to.x,
			y: to.y,
			seen: t,
			low: to.low,
			cushion: to.cushion,
		});
		if (was && was.x === to.x && was.y === to.y) continue;
		const going = walks.on.get(id);
		walks.on.delete(id);
		if (!settled || to.jump) continue;
		const from = going ? along(going, t) : (was ?? DOOR_SPOT);
		const path = pathOf({ x: from.x, y: from.y }, to);
		const len = path.reduce(
			(n, p, i) => (i ? n + legOf(path[i - 1], p) : 0),
			0,
		);
		walks.on.set(id, {
			path,
			len,
			start: t,
			sec: Math.min(WALK_MAX_SEC, len / WALK_SPEED),
			// Off a cushion, not out of a moving walk or in by the door.
			up: !going && !!was?.low,
			down: !!to.low,
			cushionFrom: going ? undefined : was?.cushion,
			cushionTo: to.cushion,
		});
	}
	for (const [id, at] of walks.at)
		if (!goals.has(id) && t - at.seen > GONE_SEC) walks.at.delete(id);
	for (const [id, w] of walks.on)
		if (!goals.has(id) || t - w.start >= w.sec) {
			walks.on.delete(id);
			if (goals.has(id)) walks.landed.set(id, t);
		}
	for (const [id, at] of walks.landed)
		if (t - at >= PLOP_SEC) walks.landed.delete(id);
	if (!walks.on.size && !walks.landed.size) return crew;
	const on = (f: Figure | null) => !!f && walks.on.has(f.id);
	// Just there: sunk a row into the seat for a moment.
	const sat = <T extends Figure | null>(f: T): T =>
		f && walks.landed.has(f.id) ? { ...f, plop: true } : f;
	const off = <T extends { f: Figure }>(list: T[] = []) =>
		list.filter((p) => !on(p.f)).map((p) => ({ ...p, f: sat(p.f) }));
	return {
		...crew,
		seated: crew.seated.map((f) => (on(f) ? null : sat(f))),
		floor: off(crew.floor),
		placed: off(crew.placed),
		standing: off(crew.standing),
		walking: [...walks.on].map(([id, w]) => ({
			f: { ...goals.get(id)!.f, doing: '', away: undefined },
			...along(w, t),
			step: Math.floor((t - w.start) * 8) % 4,
			crouch: squat(w, t),
		})),
		cushions: [...walks.on.values()].flatMap((w) => [
			...(w.cushionFrom && t - w.start < SQUAT_SEC
				? [{ ...w.path[0], colour: w.cushionFrom }]
				: []),
			...(w.cushionTo
				? [{ ...w.path[w.path.length - 1], colour: w.cushionTo }]
				: []),
		]),
		door: [...walks.on.values()].some(
			(w) =>
				w.path[0].x === DOOR_SPOT.x &&
				w.path[0].y === DOOR_SPOT.y &&
				t - w.start < DOOR_OPEN_SEC,
		),
	};
}
