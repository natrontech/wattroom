/**
 * A real place's streets, as surfaces laid on the drawn ground (docs/spec/
 * world.md "Real scenery"): three-free, a 250 m tile at a time. A street lies
 * on the ground's own triangles, cut along their edges, so nothing of the
 * ground shows through it and nothing of it hangs over a dip. Where it meets
 * the road ridden it rises to that road's surface and its mouth opens as wide
 * as a road; over water, and where the map has a bridge, it is a deck.
 */
import { CHUNK_M, COARSE_M, FINE_M } from '../place/lattice';
import { tileOf } from '../props/tiles';
import { smoothstep } from '../rand';
import type { Coverage } from '../terrain-mesh';
import type { Hit } from '../terrain/lines';
import { FORMATION, ROAD_W } from '../terrain/road-profile';
import { STREET, type Line, type RealPlace } from './data';
import { wideOf } from './town';

export type V3 = [number, number, number];

/** Where a street runs into the road ridden, one side of it: a street that crosses it has two. */
export type Mouth = {
	street: number;
	/** The metre along the street it meets the road at, and the way it leaves it. */
	at: number;
	way: 1 | -1;
	/** The metre along the road. */
	on: number;
	/** And the side of it the street is on, +1 left of the ride's way, which the ground's own line may not run. */
	side: number;
	/** The street's line from the road's middle out, MOUTH.line metres of it. */
	line: Line;
};
/** The road ridden where a spot is nearest it. */
type Near = { d: number; side: number; metre: number; x: number; z: number };

/** Metres: how near a street's line comes to the road's to meet it, and an end of one, which the map's own junction may have a step beside ours; how far out it must get to be a street of its own again, and within what; how much of its line the road's paint reads; and how far past the road a street must get to have crossed it; and a step. */
const MOUTH = {
	meets: 2.5,
	end: 7,
	away: 7,
	within: 30,
	line: 24,
	stub: 14,
	step: 3,
};
/** Metres between the points a street is laid by, and beside the road ridden. */
const STEP_M = 10;
const FINE_STEP_M = 1.5;
/** Metres past the road's formation over which a street comes down from its surface to the ground. */
const RAMP_M = 6;
/** Metres along a street from the road's middle it is laid finely over. */
const APRON_M = FORMATION + RAMP_M + 4;
/** Strips a mouth is laid in across. */
const ACROSS = 4;
/** How far over the ground each kind lies, metres, the wider over the narrower where they meet. */
const LIFT: Record<number, number> = {
	[STREET.motorway]: 0.1,
	[STREET.main]: 0.09,
	[STREET.street]: 0.08,
	[STREET.lane]: 0.065,
	[STREET.track]: 0.05,
	[STREET.runway]: 0.1,
	[STREET.taxiway]: 0.09,
};
const isFlown = (kind: number) =>
	kind === STREET.runway || kind === STREET.taxiway;
/** A street with no room for a bridge lies this far over the water it crosses. */
const DRY_M = 0.3;
/** A street's mouth lies this far under the asphalt it runs into. */
const SINK_M = 0.02;
/** A deck: how thick it is, how high its parapet stands, the room it leaves over the road ridden and over water, the most it is raised for it, and metres between its piers. */
const DECK = { thick: 0.7, rail: 0.9, over: 4.7, wet: 1.1, raise: 4, pier: 22 };

/** Where along a corner's curve a street is laid. */
const BEND = [0, 0.3, 0.7, 1];

/** A street's line with its corners rounded, so a bend is a bend: its points, and the metre of each. */
type Course = { x: number[]; z: number[]; m: number[] };
export function courseOf(line: Line): Course {
	const pts: [number, number][] = [line[0]];
	for (let i = 1; i + 1 < line.length; i++) {
		const [a, b, c] = [line[i - 1], line[i], line[i + 1]];
		const [ax, az, cx, cz] = [
			b[0] - a[0],
			b[1] - a[1],
			c[0] - b[0],
			c[1] - b[1],
		];
		const [la, lc] = [Math.hypot(ax, az), Math.hypot(cx, cz)];
		// Straight on, or a corner so sharp it is one.
		const cos = (ax * cx + az * cz) / (la * lc || 1);
		if (cos > 0.995 || cos < 0) {
			pts.push(b);
			continue;
		}
		const by = Math.min(la / 2.2, lc / 2.2, 12);
		const from = [b[0] - (ax / la) * by, b[1] - (az / la) * by] as const;
		const to = [b[0] + (cx / lc) * by, b[1] + (cz / lc) * by] as const;
		for (const t of BEND)
			pts.push(
				[0, 1].map(
					(k) =>
						(1 - t) ** 2 * from[k] + 2 * t * (1 - t) * b[k] + t * t * to[k],
				) as [number, number],
			);
	}
	pts.push(line[line.length - 1]);
	const out: Course = { x: [], z: [], m: [] };
	for (const [x, z] of pts) {
		const n = out.x.length;
		const d = n ? Math.hypot(x - out.x[n - 1], z - out.z[n - 1]) : 0;
		if (n && d < 0.05) continue;
		out.x.push(x);
		out.z.push(z);
		out.m.push(n ? out.m[n - 1] + d : 0);
	}
	return out;
}

/** A course's point at a metre of it. */
function pointAt(c: Course, m: number): [number, number] {
	let i = 0;
	while (i < c.m.length - 2 && c.m[i + 1] < m) i++;
	const t = (m - c.m[i]) / (c.m[i + 1] - c.m[i] || 1);
	return [
		c.x[i] + (c.x[i + 1] - c.x[i]) * t,
		c.z[i] + (c.z[i + 1] - c.z[i]) * t,
	];
}

/**
 * A street's line without the stub at either end of it that runs on past the
 * road ridden: the map's road lies a step beside ours, and a street that ends
 * at that one ends across this one.
 */
function trimmed(line: Line, off: (x: number, z: number) => number): Line {
	const c = courseOf(line);
	const length = c.m[c.m.length - 1];
	/** The metre nearest the road within a stub's length of an end, where it meets it there; else the end. */
	const from = (end: number, way: 1 | -1) => {
		let [best, at] = [MOUTH.meets, end];
		for (let k = 0; k <= MOUTH.stub && k <= length; k += 1) {
			const d = off(...pointAt(c, end + k * way));
			if (d < best) [best, at] = [d, end + k * way];
		}
		return at;
	};
	const [a, b] = [from(0, 1), from(length, -1)];
	// All of it beside the road: a drive, left as it is.
	if ((a === 0 && b === length) || b - a < MOUTH.stub) return line;
	return [
		pointAt(c, a),
		...c.x.flatMap((x, i): Line =>
			c.m[i] > a + 0.5 && c.m[i] < b - 0.5 ? [[x, c.z[i]]] : [],
		),
		pointAt(c, b),
	];
}

/**
 * The map's streets as they meet the road ridden: one that ends at it ends in
 * its middle, a step from where the map's own junction lies, and every mouth.
 * `near`: the road's nearest point, null where it is nowhere near; `open`:
 * whether the road is there to be met, and not on a bridge over the street or
 * in a tunnel under it.
 */
export function joined(
	given: RealPlace['streets'],
	near: (x: number, z: number) => Near | null,
	open: (metre: number) => boolean,
): { streets: RealPlace['streets']; mouths: Mouth[] } {
	const mouths: Mouth[] = [];
	const streets = given.map((s, street) => {
		if (s.bridge || s.line.length < 2) return s;
		// Most streets are nowhere near: asked every 40 m, within which the road would show.
		const close = s.line.some(([x, z], i) => {
			if (near(x, z)) return true;
			const next = s.line[i + 1];
			if (!next) return false;
			const n = Math.floor(Math.hypot(next[0] - x, next[1] - z) / 40);
			for (let k = 1; k <= n; k++) {
				const t = k / (n + 1);
				if (near(x + (next[0] - x) * t, z + (next[1] - z) * t)) return true;
			}
			return false;
		});
		if (!close) return s;
		const own = trimmed(s.line, (x, z) => {
			const hit = near(x, z);
			return hit && open(hit.metre) ? hit.d : Infinity;
		});
		/** An end, from the road in: by the road it starts in its middle, moved there or led there. */
		const end = ([x, z]: Line[number]): Line => {
			const hit = near(x, z);
			if (!hit || hit.d >= MOUTH.end || !open(hit.metre)) return [[x, z]];
			const foot: Line[number] = [hit.x, hit.z];
			return hit.d < MOUTH.step ? [foot] : [foot, [x, z]];
		};
		const [from, to] = [end(own[0]), end(own[own.length - 1])];
		const met = {
			...s,
			line: [
				...from,
				// No corner within a step of an end: a street turned in its last metre lies across itself.
				...own
					.slice(1, -1)
					.filter(([x, z]) =>
						[from[0], to[0]].every(
							(p) => Math.hypot(p[0] - x, p[1] - z) > MOUTH.step,
						),
					),
				...to.reverse(),
			],
		};
		const c = courseOf(met.line);
		const length = c.m[c.m.length - 1];
		const n = Math.max(2, Math.ceil(length / 2));
		const at = (k: number) => (length * k) / n;
		const hits = Array.from({ length: n + 1 }, (_, k) => {
			const hit = near(...pointAt(c, at(k)));
			return hit && open(hit.metre) ? hit : null;
		});
		const d = hits.map((h) => h?.d ?? Infinity);
		for (let k = 0; k <= n; k++) {
			if (!(d[k] < MOUTH.meets)) continue;
			let to = k;
			while (to < n && d[to + 1] < MOUTH.meets) to++;
			for (const [from, way] of [
				[k, -1],
				[to, 1],
			] as const) {
				// Out to a street of its own, or it only runs along the road.
				let far = from;
				while (
					far + way >= 0 &&
					far + way <= n &&
					d[far] < MOUTH.away &&
					Math.abs(at(far) - at(from)) < MOUTH.within
				)
					far += way;
				if (d[far] < MOUTH.away) continue;
				const foot = hits[from]!;
				const line: Line = foot.d > 0.3 ? [[foot.x, foot.z]] : [];
				for (let m = at(from); ; m += way * 3) {
					if (m < 0 || m > length || Math.abs(m - at(from)) > MOUTH.line) break;
					line.push(pointAt(c, m));
				}
				if (line.length > 1)
					mouths.push({
						street,
						at: at(from),
						way,
						on: foot.metre,
						side: (hits[far] ?? hits[far - way])!.side,
						line,
					});
			}
			k = to;
		}
		return met;
	});
	return { streets, mouths };
}

/** What a tile's streets are drawn from, three numbers a vertex each: where it lies, the way it faces, its colour, and where across its street it is (metres from the middle, along it, and half its width; no width where it takes no line). */
export type Laid = {
	pos: number[];
	up: number[];
	color: number[];
	lane: number[];
};

export type StreetColors = {
	asphalt: V3;
	lane: V3;
	track: V3;
	stone: V3;
	earth: V3;
};

type Env = {
	streets: RealPlace['streets'];
	mouths: readonly Mouth[];
	/** The drawn ground, its water and a stream's channel, in the road's own heights. */
	heightAt: (x: number, z: number) => number;
	waterAt: (x: number, z: number) => number | null;
	channelAt: (x: number, z: number) => boolean;
	/** The road ridden: its nearest point, its surface where the ribbon lies, and its line. */
	nearest: (x: number, z: number) => Hit | null;
	surfaceAt: (x: number, z: number) => number | null;
	road: {
		x: ArrayLike<number>;
		z: ArrayLike<number>;
		open?: ArrayLike<number>;
		bore?: ArrayLike<number>;
	};
	level: Coverage;
	/** A height of the road's as one of the scene's, and the ribbon's own lift over it. */
	yOf: (ele: number) => number;
	ribbon: number;
	colors: StreetColors;
};

/** A point of a surface as it is laid: where, and across and along its street. */
type P = [x: number, z: number, u: number, m: number];

/** Cuts a flat piece along every line f = k·size that crosses it. */
function cutBy(pieces: P[][], size: number, f: (p: P) => number): P[][] {
	const out: P[][] = [];
	for (let piece of pieces) {
		let lo = Infinity;
		let hi = -Infinity;
		for (const p of piece) {
			const v = f(p) / size;
			lo = Math.min(lo, v);
			hi = Math.max(hi, v);
		}
		for (let k = Math.floor(lo + 1e-6) + 1; k < hi - 1e-6; k++) {
			const [low, high]: [P[], P[]] = [[], []];
			piece.forEach((p, i) => {
				const q = piece[(i + 1) % piece.length];
				const [a, b] = [f(p) / size - k, f(q) / size - k];
				if (a <= 0) low.push(p);
				if (a >= 0) high.push(p);
				if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
					const t = a / (a - b);
					const cut: P = [
						p[0] + (q[0] - p[0]) * t,
						p[1] + (q[1] - p[1]) * t,
						p[2] + (q[2] - p[2]) * t,
						p[3] + (q[3] - p[3]) * t,
					];
					low.push(cut);
					high.push(cut);
				}
			});
			if (low.length > 2) out.push(low);
			piece = high;
		}
		if (piece.length > 2) out.push(piece);
	}
	return out;
}

/** The part of a piece where f is at least `least`. */
function beyond<T extends { p: V3; d: number; u: number; m: number }>(
	piece: readonly T[],
	least: number,
): { p: V3; u: number; m: number }[] {
	return piece.flatMap((a, i) => {
		const b = piece[(i + 1) % piece.length];
		const [da, db] = [Math.min(a.d, 1e3) - least, Math.min(b.d, 1e3) - least];
		const own = da >= 0 ? [a] : [];
		if (da >= 0 === db >= 0) return own;
		const t = da / (da - db);
		const mix = (v: number, w: number) => v + (w - v) * t;
		return [
			...own,
			{
				p: [
					mix(a.p[0], b.p[0]),
					mix(a.p[1], b.p[1]),
					mix(a.p[2], b.p[2]),
				] as V3,
				u: mix(a.u, b.u),
				m: mix(a.m, b.m),
			},
		];
	});
}

/** A flat piece cut along the edges of the ground's triangles in cells `size` wide: each cell's own two meet on its falling diagonal (terrain-mesh.ts). */
const onCells = (pieces: P[][], size: number) =>
	cutBy(
		cutBy(
			cutBy(pieces, size, (p) => p[0]),
			size,
			(p) => p[1],
		),
		size,
		(p) => p[0] + p[1],
	);

export function streetsOf(env: Env) {
	const { streets, heightAt, waterAt, nearest, yOf, colors } = env;
	const byTile = new Map<string, Set<number>>();
	/** The tiles an airfield's runways and taxiways lie in. */
	const strips = new Set<string>();
	streets.forEach((s, k) => {
		const r = wideOf(s) / 2 + 2;
		for (let i = 0; i + 1 < s.line.length; i++) {
			const [a, b] = [s.line[i], s.line[i + 1]];
			// A tile's rows run north, the ground's z south.
			const [i0, j1] = tileOf(
				Math.min(a[0], b[0]) - r,
				Math.min(a[1], b[1]) - r,
			);
			const [i1, j0] = tileOf(
				Math.max(a[0], b[0]) + r,
				Math.max(a[1], b[1]) + r,
			);
			for (let ti = i0; ti <= i1; ti++)
				for (let tj = j0; tj <= j1; tj++) {
					const id = `${ti}:${tj}`;
					const set = byTile.get(id);
					if (set) set.add(k);
					else byTile.set(id, new Set([k]));
					if (isFlown(s.kind)) strips.add(id);
				}
		}
	});
	const mouthsAt = new Map<number, Mouth[]>();
	for (const m of env.mouths)
		mouthsAt.set(m.street, [...(mouthsAt.get(m.street) ?? []), m]);
	const courses = new Map<number, Course>();
	const course = (k: number) => {
		let c = courses.get(k);
		if (!c) courses.set(k, (c = courseOf(streets[k].line)));
		return c;
	};
	const off = (x: number, z: number) => nearest(x, z)?.d ?? Infinity;

	/** The road's own point a hit is nearest. */
	function footOf({ i, t }: Hit): [number, number] {
		const { x, z } = env.road;
		return [x[i] + (x[i + 1] - x[i]) * t, z[i] + (z[i + 1] - z[i]) * t];
	}
	/** The road's surface beside (x, z): at the edge of its formation, and on it under the spot itself. */
	function besideRoad(x: number, z: number, hit: Hit): number {
		if (hit.d <= FORMATION - 0.1) {
			const on = env.surfaceAt(x, z);
			if (on !== null) return on;
		}
		const [fx, fz] = footOf(hit);
		const t = (FORMATION - 0.15) / (hit.d || 1);
		return env.surfaceAt(fx + (x - fx) * t, fz + (z - fz) * t) ?? hit.h;
	}

	/** Tile (ti, tj)'s streets, a piece a step: a town's are laid over a few frames. */
	function* tile(ti: number, tj: number): Generator<void, Laid> {
		const out: Laid = { pos: [], up: [], color: [], lane: [] };
		const mine = (x: number, z: number) => {
			const [a, b] = tileOf(x, z);
			return a === ti && b === tj;
		};
		/** Whether any of a straight may be: its box meets the tile's. */
		const touches = (
			a: { x: number; z: number },
			b: { x: number; z: number },
		) => {
			const [i0, j1] = tileOf(Math.min(a.x, b.x), Math.min(a.z, b.z));
			const [i1, j0] = tileOf(Math.max(a.x, b.x), Math.max(a.z, b.z));
			return i0 <= ti && ti <= i1 && j0 <= tj && tj <= j1;
		};
		/** A polygon of points already at their heights, seen from the side they run round leftward. */
		const put = (
			pts: readonly V3[],
			up: V3,
			color: V3,
			lanes?: readonly V3[],
		) => {
			for (let k = 1; k + 1 < pts.length; k++)
				for (const i of [0, k, k + 1]) {
					out.pos.push(...pts[i]);
					out.up.push(...up);
					out.color.push(...color);
					out.lane.push(...(lanes?.[i] ?? [0, 0, 0]));
				}
		};
		/** The same, seen from above whichever way round its points come. */
		const flat = (pts: V3[], color: V3, lanes: V3[]) => {
			const [a, b, c] = pts;
			if ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) < 0) {
				pts.reverse();
				lanes.reverse();
			}
			put(pts, [0, 1, 0], color, lanes);
		};
		/** A wall from `a` to `b`, `high` up or down from them, seen from either side. */
		const wall = (
			a: V3,
			b: V3,
			la: number,
			lb: number,
			color: V3,
			/** Lit as the ground beside it is: a bank of grass, not a wall. */
			bank = false,
		) => {
			const n = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
			const face: V3 = bank
				? [0, 1, 0]
				: [(b[2] - a[2]) / n, 0, -(b[0] - a[0]) / n];
			const pts: V3[] = [a, b, [b[0], lb, b[2]], [a[0], la, a[2]]];
			put(pts, face, color);
			put(pts.slice().reverse(), [-face[0], face[1], -face[2]], color);
		};

		for (const k of byTile.get(`${ti}:${tj}`) ?? []) {
			yield;
			const s = streets[k];
			const c = course(k);
			const length = c.m[c.m.length - 1];
			if (length < 1) continue;
			const own = wideOf(s) / 2;
			const lift = LIFT[s.kind];
			const color =
				s.kind === STREET.track
					? colors.track
					: s.kind === STREET.lane
						? colors.lane
						: colors.asphalt;
			const flown = isFlown(s.kind);
			const striped = s.kind <= STREET.main || s.kind === STREET.runway;
			const mouths = mouthsAt.get(k) ?? [];
			const mouthAt = (m: number) =>
				mouths.find(
					(o) => (m - o.at) * o.way >= -2 && (m - o.at) * o.way < APRON_M * 1.6,
				);

			// Its points: every bend, and between them often enough to follow the ground; where a mouth is, every step.
			type Point = {
				x: number;
				z: number;
				m: number;
				/** Its own left, as long as a mitre needs it. */
				nx: number;
				nz: number;
			};
			const pts: Point[] = [];
			const left = (i: number): [number, number] => {
				const n = Math.hypot(c.x[i + 1] - c.x[i], c.z[i + 1] - c.z[i]) || 1;
				return [(c.z[i + 1] - c.z[i]) / n, -(c.x[i + 1] - c.x[i]) / n];
			};
			for (let i = 0; i + 1 < c.x.length; i++) {
				const here = left(i);
				const corner = (a: [number, number], b: [number, number]) => {
					const [x, z] = [a[0] + b[0], a[1] + b[1]];
					const n = Math.hypot(x, z) || 1;
					const long = Math.min(1.6, 2 / n);
					return [(x / n) * long, (z / n) * long];
				};
				const [nx, nz] = i > 0 ? corner(left(i - 1), here) : here;
				pts.push({ x: c.x[i], z: c.z[i], m: c.m[i], nx, nz });
				for (let m = c.m[i]; ;) {
					m += mouthAt(m) ? FINE_STEP_M : STEP_M;
					if (m >= c.m[i + 1] - 0.3) break;
					const t = (m - c.m[i]) / (c.m[i + 1] - c.m[i]);
					pts.push({
						x: c.x[i] + (c.x[i + 1] - c.x[i]) * t,
						z: c.z[i] + (c.z[i + 1] - c.z[i]) * t,
						m,
						nx: here[0],
						nz: here[1],
					});
				}
				if (i + 2 === c.x.length)
					pts.push({
						x: c.x[i + 1],
						z: c.z[i + 1],
						m: c.m[i + 1],
						nx: here[0],
						nz: here[1],
					});
			}

			// Which stretches are carried: a bridge whole, and any over water, out onto the land at either side.
			const last = pts.length - 2;
			const known: (boolean | undefined)[] = [];
			const wet = (i: number) =>
				i >= 0 &&
				i <= last &&
				// No deck with a parapet for a plane: a ditch runs under it in a pipe.
				!flown &&
				(known[i] ??=
					s.bridge ||
					[0, 0.25, 0.5, 0.75, 1].some((t) => {
						const [a, b] = [pts[i], pts[i + 1]];
						const x = a.x + (b.x - a.x) * t;
						const z = a.z + (b.z - a.z) * t;
						return env.channelAt(x, z) || waterAt(x, z) !== null;
					}));
			const carried = (i: number) => wet(i) || wet(i - 1) || wet(i + 1);

			for (let i = 0; i <= last; i++) {
				// A street runs on for kilometres: what is not this tile's is not asked about.
				if (!touches(pts[i], pts[i + 1])) continue;
				yield;
				if (carried(i)) {
					let [from, to] = [i, i];
					while (from > 0 && carried(from - 1)) from--;
					while (to < last && carried(to + 1)) to++;
					if (
						s.kind !== STREET.track ||
						pts[to + 1].m - pts[from].m < 60 ||
						s.bridge
					)
						// Where a bridge has no room, hard by the road, the street runs over the water on the ground, as over a pipe.
						if (!deck(pts.slice(from, to + 2)) && !s.bridge)
							for (let k = from; k <= to; k++) step(k);
					i = to;
					continue;
				}
				step(i);
			}
			for (const [p, q] of [
				[pts[0], pts[1]],
				[pts[last + 1], pts[last]],
			])
				cap(p, q);

			/** The stretch from point `i` to the next, if it is this tile's. */
			function step(i: number) {
				const [a, b] = [pts[i], pts[i + 1]];
				if (!mine((a.x + b.x) / 2, (a.z + b.z) / 2)) return;
				const mouth = mouthAt((a.m + b.m) / 2);
				if (mouth) apron(a, b, s.kind !== STREET.track, mouth);
				else lay(a, b);
			}

			/** How high it lies at (x, z): on the ground, or dry over the water there. */
			function laidAt(x: number, z: number): number {
				const water = waterAt(x, z);
				return Math.max(
					yOf(heightAt(x, z)) + lift,
					water === null ? -Infinity : yOf(water) + DRY_M,
				);
			}

			/** A stretch on the ground. */
			function lay(a: Point, b: Point) {
				const corners: P[] = [
					[a.x + a.nx * own, a.z + a.nz * own, own, a.m],
					[a.x - a.nx * own, a.z - a.nz * own, -own, a.m],
					[b.x - b.nx * own, b.z - b.nz * own, -own, b.m],
					[b.x + b.nx * own, b.z + b.nz * own, own, b.m],
				];
				// Beside the road ridden it keeps off its formation, narrower there, and is not laid on it.
				const hit = nearest((a.x + b.x) / 2, (a.z + b.z) / 2);
				if (hit && hit.d < FORMATION + own + 8 && !buried(hit)) {
					if (hit.d < FORMATION + 0.6) return;
					corners.forEach((p, k) => {
						const h = nearest(p[0], p[1]);
						if (!h || h.d >= FORMATION + 0.1) return;
						const [fx, fz] = footOf(h);
						// Each toward its own end's middle: the next step has the same corner.
						const end = k < 2 ? a : b;
						const [mx, mz] = [end.x - fx, end.z - fz];
						const n = Math.hypot(mx, mz) || 1;
						p[0] = fx + (mx / n) * (FORMATION + 0.1);
						p[1] = fz + (mz / n) * (FORMATION + 0.1);
					});
				}
				drape(corners, striped ? own : 0);
			}

			/** A flat piece laid on the ground's triangles. */
			function drape(corners: P[], half: number) {
				for (const big of onCells([corners], COARSE_M)) {
					let [x, z] = [0, 0];
					for (const p of big) [x, z] = [x + p[0], z + p[1]];
					const level = env.level(
						Math.floor(x / big.length / CHUNK_M),
						Math.floor(z / big.length / CHUNK_M),
					);
					for (const piece of level === 'fine' ? onCells([big], FINE_M) : [big])
						flat(
							piece.map((p) => [p[0], laidAt(p[0], p[1]), p[1]]),
							color,
							piece.map((p) => [p[2], p[3], half]),
						);
				}
			}

			/** Its round end, where another street's side or end is met. */
			function cap(p: Point, q: Point) {
				if (s.bridge || flown || !mine(p.x, p.z)) return;
				if (off(p.x, p.z) < FORMATION + own + 1) return;
				if (env.channelAt(p.x, p.z) || waterAt(p.x, p.z) !== null) return;
				const n = Math.hypot(q.x - p.x, q.z - p.z) || 1;
				const a0 = Math.atan2(-(q.z - p.z) / n, -(q.x - p.x) / n);
				drape(
					Array.from({ length: 7 }, (_, i) => {
						const a = a0 - Math.PI / 2 + (Math.PI * i) / 6;
						return [p.x + Math.cos(a) * own, p.z + Math.sin(a) * own, 0, p.m];
					}),
					0,
				);
			}

			/** A step of its mouth: from under the asphalt's edge, over the shoulder at the road's height, and down to the ground. */
			function apron(a: Point, b: Point, wide: boolean, mouth: Mouth) {
				const inner = wide ? ROAD_W / 2 - 0.1 : FORMATION - 0.1;
				// The way it leaves the road says its side of it, and never mouth.side: a road that heads west the ground keeps the other way round (terrain/lines.ts canonical).
				const [o] = mouth.line;
				const e =
					mouth.line.find(
						(p) => Math.hypot(p[0] - o[0], p[1] - o[1]) > MOUTH.away,
					) ?? mouth.line[mouth.line.length - 1];
				type Spot = { p: V3; ground: number; d: number; u: number; m: number };
				const row = (p: Point): Spot[] => {
					const half = wide
						? Math.max(
								own,
								own +
									(ROAD_W / 2 - own) *
										(1 - smoothstep(FORMATION, 13, off(p.x, p.z))) *
										(1 -
											smoothstep(
												APRON_M / 2,
												APRON_M * 1.5,
												Math.abs(p.m - mouth.at),
											)),
							)
						: own;
					return Array.from({ length: ACROSS + 1 }, (_, i) => {
						const u = half * (1 - (2 * i) / ACROSS);
						const [x, z] = [p.x + p.nx * u, p.z + p.nz * u];
						const ground = yOf(heightAt(x, z));
						const hit = nearest(x, z);
						const ramp = hit
							? 1 - smoothstep(FORMATION, FORMATION + RAMP_M, hit.d)
							: 0;
						const over = laidAt(x, z);
						const y =
							hit && ramp > 0
								? over +
									(yOf(besideRoad(x, z, hit)) + env.ribbon - SINK_M - over) *
										ramp
								: over;
						// Past the road's middle it is the other side's, and no mouth of this street's.
						let d = Infinity;
						if (hit) {
							const [fx, fz] = footOf(hit);
							const out = (x - fx) * (e[0] - o[0]) + (z - fz) * (e[1] - o[1]);
							d = out >= 0 ? hit.d : -hit.d;
						}
						return { p: [x, y, z], ground, d, u, m: p.m };
					});
				};
				const [r0, r1] = [row(a), row(b)];
				for (let i = 0; i < ACROSS; i++) {
					// Up to the asphalt it runs into and not under it: drawn over the ground from any distance, it would be drawn over that too.
					const quad = beyond([r0[i], r0[i + 1], r1[i + 1], r1[i]], inner);
					if (quad.length < 3) continue;
					flat(
						quad.map((q) => q.p),
						color,
						quad.map((q) => [q.u, q.m, 0]),
					);
				}
				for (const i of [0, ACROSS]) {
					const [p, q] = [r0[i], r1[i]];
					if (Math.min(p.d, q.d) < inner) continue;
					if (Math.max(p.p[1] - p.ground, q.p[1] - q.ground) < 0.12) continue;
					wall(p.p, q.p, p.ground - 0.3, q.ground - 0.3, colors.earth, true);
				}
			}

			/** Whether the road ridden is in a tunnel there, or on a bridge: nothing of it is in a street's way on the ground. */
			function buried(hit: Hit) {
				return !!env.road.bore?.[hit.i] || !!env.road.open?.[hit.i];
			}

			/** A stretch carried over what lies under it, straight from the ground at one end to the ground at the other. False where there is no room for it. */
			function deck(run: Point[]): boolean {
				const [a, b] = [run[0], run[run.length - 1]];
				const long = b.m - a.m;
				if (!run.some((p) => mine(p.x, p.z)) || long < 1) return true;
				// Joined to a street that meets the road there, it is that road's business.
				const ends = [a, b].map((p) => {
					const hit = nearest(p.x, p.z);
					const ground = yOf(heightAt(p.x, p.z)) + lift;
					return hit && hit.d < FORMATION && !buried(hit)
						? Math.max(ground, yOf(hit.h) + env.ribbon - SINK_M)
						: ground;
				});
				const level = (m: number) =>
					ends[0] + ((ends[1] - ends[0]) * (m - a.m)) / long;
				/** How much of a rise the deck takes at a metre: none at its ends. */
				const arch = (m: number) =>
					smoothstep(0, 0.35, (m - a.m) / long) *
					smoothstep(0, 0.35, (b.m - m) / long);
				let raise = 0;
				const n = Math.max(2, Math.ceil(long / 3));
				for (let k = 1; k < n; k++) {
					const m = a.m + (long * k) / n;
					const [x, z] = pointAt(c, m);
					const hit = nearest(x, z);
					let need = -Infinity;
					if (
						hit &&
						hit.d < ROAD_W / 2 + own + 1.5 &&
						!env.road.bore?.[hit.i]
					) {
						// Under the road's own bridge it needs no more than the ground gives.
						if (env.road.open?.[hit.i]) {
							if (yOf(hit.h) < level(m) + DECK.over) return false;
						} else need = yOf(hit.h) + DECK.over + DECK.thick;
					}
					const water = waterAt(x, z);
					if (water !== null)
						need = Math.max(need, yOf(water) + DECK.wet + DECK.thick * 0.4);
					const short = need - level(m);
					if (short <= 0) continue;
					const share = arch(m);
					// Too near its end to be lifted, and too low: no bridge that a rider could ride under.
					if (share < 0.25) {
						if (short > 0.6) return false;
						continue;
					}
					raise = Math.max(raise, short / share);
				}
				if (raise > DECK.raise) return false;
				const thick = s.bridge ? DECK.thick : 0.35;
				const half = own + 0.35;
				const y = (p: Point) => level(p.m) + raise * arch(p.m);
				// A bridge that rises is laid in short steps, its curve a curve.
				const line: Point[] = [];
				run.forEach((p, i) => {
					line.push(p);
					const q = run[i + 1];
					if (!q || raise < 0.2) return;
					const parts = Math.ceil((q.m - p.m) / 5);
					for (let j = 1; j < parts; j++) {
						const t = j / parts;
						const d = Math.hypot(q.x - p.x, q.z - p.z) || 1;
						line.push({
							x: p.x + (q.x - p.x) * t,
							z: p.z + (q.z - p.z) * t,
							m: p.m + (q.m - p.m) * t,
							nx: (q.z - p.z) / d,
							nz: -(q.x - p.x) / d,
						});
					}
				});
				for (let i = 0; i + 1 < line.length; i++) {
					const [p, q] = [line[i], line[i + 1]];
					if (!mine((p.x + q.x) / 2, (p.z + q.z) / 2)) continue;
					const [yp, yq] = [y(p), y(q)];
					const edge = (o: Point, h: number, u: number): V3 => [
						o.x + o.nx * u,
						h,
						o.z + o.nz * u,
					];
					flat(
						[
							edge(p, yp, half),
							edge(p, yp, -half),
							edge(q, yq, -half),
							edge(q, yq, half),
						],
						color,
						[
							[half, p.m, striped ? own : 0],
							[-half, p.m, striped ? own : 0],
							[-half, q.m, striped ? own : 0],
							[half, q.m, striped ? own : 0],
						],
					);
					put(
						[
							edge(p, yp - thick, half),
							edge(q, yq - thick, half),
							edge(q, yq - thick, -half),
							edge(p, yp - thick, -half),
						],
						[0, -1, 0],
						colors.stone,
					);
					for (const u of [half, -half])
						wall(
							edge(p, yp + (s.bridge || long > 14 ? DECK.rail : 0.3), u),
							edge(q, yq + (s.bridge || long > 14 ? DECK.rail : 0.3), u),
							yp - thick,
							yq - thick,
							colors.stone,
						);
				}
				// Its piers, where it stands high and clear of the road.
				const piers = Math.floor(long / DECK.pier);
				for (let k = 1; s.bridge && k <= piers; k++) {
					const m = a.m + (long * k) / (piers + 1);
					const [x, z] = pointAt(c, m);
					if (!mine(x, z)) continue;
					const top = level(m) + raise * arch(m) - thick;
					const foot = yOf(heightAt(x, z));
					if (top - foot < 2.5 || off(x, z) < FORMATION + own + 2) continue;
					const [x1, z1] = pointAt(c, Math.min(length, m + 1));
					const d = Math.hypot(x1 - x, z1 - z) || 1;
					const [tx, tz] = [((x1 - x) / d) * 0.5, ((z1 - z) / d) * 0.5];
					const [nx, nz] = [(tz * own) / 0.7, (-tx * own) / 0.7];
					const ring: [number, number][] = [
						[x + tx + nx, z + tz + nz],
						[x + tx - nx, z + tz - nz],
						[x - tx - nx, z - tz - nz],
						[x - tx + nx, z - tz + nz],
					];
					ring.forEach((p, i) => {
						const q = ring[(i + 1) % 4];
						wall(
							[p[0], top, p[1]],
							[q[0], top, q[1]],
							foot - 1,
							foot - 1,
							colors.stone,
						);
					});
				}
				return true;
			}
		}
		return out;
	}
	return { tile, strips };
}

export type Streets = ReturnType<typeof streetsOf>;
