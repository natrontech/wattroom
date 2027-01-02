// One stroke's set pieces (#3077, #3699): the plan walked from the stroke's
// canonical start, cheap and whole, and each group filed under the tile it
// was planned in, to be worked out when a tile near it is settled. What a
// piece decides it decides from the pieces of its kind planned before it,
// so the answer is the one a walk from the start would give.
import { Biome } from './biome';
import { climateOf } from './land';
import { unit } from './place/keyed';
import type { Names } from './names';
import type { Class } from './placement/types';
import { RHYTHM, type Passing, type Size } from './placement/stream';
import type { KitKind } from './props/kit';
import { rhythmOf } from './props/rhythm';
import { deg, hashOf, turnBy, walker, type Turn } from './props/roads';
import { RANK, tileKey, tileOf, type Candidate } from './props/tiles';
import type {
	Arch,
	Ctx,
	Piece,
	PieceKind,
	PlannedSign,
	SignLook,
	Standing,
} from './setpieces';
import type { Line } from './terrain/lines';
import { FORMATION, strokeRoad } from './terrain/road-profile';
import { climbsOf, hairpinsOf } from '#lib/road/climbs.ts';
import { turnedRound } from '#lib/road/road.ts';

export const FLAGS = 4; // flagpoles at the summit, one colour each from the style

// The rhythm per stroke (docs/SPEC.md proposals): the midpoint and half-spread of each interval, uphill seconds.
const SMALL = { every: 30, spread: 10 };
const MEDIUM = { every: 240, spread: 60 };
const CHAPEL = 900;
const SMALL_KINDS = [
	'bench',
	'woodpile',
	'bales',
	'wayside',
	'signpost',
	'fence',
] as const;
const MEDIUM_KINDS = ['farmstead', 'fountain'] as const;
/** What O9 spaces each kind by; the rest are small. */
const SIZE: Partial<Record<PieceKind | 'herd', Size>> = {
	house: 'medium',
	barn: 'medium',
	fountain: 'medium',
	hut: 'medium',
	herd: 'medium',
	chapel: 'landmark',
};
/** What a map shows where it stands: none is invented on a real place (real/town.ts draws its own). */
const MAPPED = new Set<PieceKind>(['house', 'barn', 'chapel', 'hut']);
/** Where a piece is tried along the road from where it was planned, nearest first. */
const SHIFTS = [0, 15, -15, 30, -30, 45, -45, 60, -60];
/** A stretch this steep over STEEP_M gets the danger sign (#4240): Swiss roads sign steep grades from about 8 %. */
const STEEP = 0.08;
const STEEP_M = 200;
/** Bars in the profile on a climb's board. */
const PROFILE_BARS = 24;
/** A climb this long counts its kilometres down on stones, and how far from the road's centre they stand: behind the parapet or guard stones at its formation's edge. */
const STONES_M = 3000;
const STONE_OFF = 6.1;
/** Metres from the road's centre to each of a KOM arch's posts (furniture.ts POST_M). */
const ARCH_POST_M = 4.4;
/** Where a sign is tried along the road from where it was planned, nearest first, sooner for its own traffic first. */
const SIGN_SHIFTS = [0, 10, -10, 20, -20, 30, -30];
/** Where a danger sign or a mirror stands: just past the edge line, inside furniture's clearance. */
const SIGN_OFF = 4.6;
/** Where a pass's sign stands: its near leg past the guard stones and parapets at the formation's edge (structures.ts roadEdges). */
const PASS_SIGN_OFF = 6.9;
/** Metres before its portal a tunnel's plate stands: past where the portal's cutting is kept clear. */
const TUNNEL_SIGN_M = 35;
/** Road furniture is planned in stretches this long, each worked out as one. */
const STRETCH_M = 200;
/** Street lamps through a village: this far each way from its middle, this far apart, on the fountain's side. */
const LAMPS_M = 120;
const LAMP_EVERY_M = 30;

/** Where a kind may stand. */
const fits: Record<(typeof SMALL_KINDS)[number], (b: Biome | null) => boolean> =
	{
		bench: () => true,
		woodpile: (b) => b === Biome.Forest || b === Biome.Meadow,
		bales: (b) => b === Biome.Meadow,
		wayside: () => true,
		signpost: () => true,
		fence: (b) => b === Biome.Meadow,
	};

/** Ground above the trees and the grass, where a small piece that does not fit is a cairn. */
const BARE = new Set<Biome>([
	Biome.Alpine,
	Biome.Rock,
	Biome.Snow,
	Biome.Frost,
]);
/** Ground no fountain stands on: its trough would freeze, or stand on a crag. */
const NO_FOUNTAIN = new Set<Biome>([Biome.Rock, Biome.Snow, Biome.Frost]);

/**
 * A piece O9 counts, in the order the stroke's plan meets it: where it was
 * planned, how far from there it may end up, and — once decided — the metre
 * it stood at, or null.
 */
type Item = {
	id: string;
	seq: number;
	s: number;
	reach: number;
	decide: () => void;
	at?: number | null;
};

/**
 * A group of pieces decided in order, each from the ones before it: a
 * farmstead's barn stands beside its house. Filed under the tile it was
 * planned in and worked out when a tile near it is settled.
 */
export function group() {
	const steps: (() => void)[] = [];
	const out: Candidate<Standing>[] = [];
	let next = 0;
	return {
		out,
		/** Adds a step; what runs the group up to it. */
		step(fn: () => void): () => void {
			const k = steps.length;
			steps.push(fn);
			return () => {
				while (next <= k) steps[next++]();
			};
		},
		/** Every step run: the group's candidates. */
		all(): Candidate<Standing>[] {
			while (next < steps.length) steps[next++]();
			return out;
		},
	};
}

export type Group = ReturnType<typeof group>;

/** Where a stroke's plan files what it finds: its groups by tile, its signs and arches, the pass that names the place. */
export type Plan = {
	c: Ctx;
	key: (a: number, b: number, d: number) => number;
	tileNames: (x: number, z: number) => Names;
	groups: Map<string, Group[]>;
	signs: PlannedSign[];
	arches: Omit<Arch, 'y'>[];
	named: (names: Names) => void;
	/** Whether stroke k may stand something reaching `reach` metres at (x, z): clear of every other road (setpieces.ts offOthers). */
	free: (x: number, z: number, k: number, reach?: number) => boolean;
};

/** Metres from a gravel lane's end in the open within which the farm it leads to stands (designed.test.ts). */
export const LANE_FARM_M = 30;
/** Metres from another road within which a lane's end is a mouth on it, not an end in the open. */
const LANE_MOUTH_M = 40;

/**
 * A gravel lane's set pieces (designs.ts Lane): nothing along it, and at each
 * end that meets no road the place it leads to, so no lane stops in empty
 * land. Across its end a farmhouse with its barn beside it on the meadow, an
 * alp hut on the alp or in the forest; tried straight on from the end, then
 * to either side of it, wherever the ground and the placer's gates take it.
 */
export function planLane(line: Line, k: number, plan: Plan) {
	const { c, key, groups } = plan;
	const { ground, biomeAt, placer } = c;
	const origin = c.origin ?? [0, 0];
	const stroke = hashOf(line.key);
	const u = (slot: number, d: number) => unit(key(stroke, slot, d));
	const w = walker(line);
	const others = ground.lines.filter((_, j) => j !== k);
	/** Whether (x, z) lies within LANE_MOUTH_M of another road: the lane meets it there. */
	const onRoad = (x: number, z: number) =>
		others.some((o) => {
			for (let i = 0; i < o.x.length; i++)
				if (
					Math.abs(o.x[i] - x) < LANE_MOUTH_M &&
					Math.hypot(o.x[i] - x, o.z[i] - z) < LANE_MOUTH_M
				)
					return true;
			return false;
		});
	for (const end of [0, 1] as const) {
		const s = end ? w.length : 0;
		const p = w.at(s);
		if (onRoad(p.x, p.z)) continue;
		// Out of the lane at this end: on along it at its last metre, back along it at its first.
		const out = end ? 1 : -1;
		const [fx, fz] = [-p.lz * out, p.lx * out];
		const [lx, lz] = [-fz, fx];
		const home: Turn = [-fz, -fx];
		const g = group();
		const id = tileKey(...tileOf(p.x, p.z, origin));
		groups.set(id, [...(groups.get(id) ?? []), g]);
		const slot = 5e6 + end;
		g.step(() => {
			const b = biomeAt(p.x, p.z);
			if (b === null || NO_FOUNTAIN.has(b)) return;
			// A farm where meadow lies round the end, past the lane's own verge; else a hut.
			const farm = [
				[30, 0],
				[15, 30],
				[15, -30],
			].some(
				([a, l]) =>
					biomeAt(p.x + fx * a + lx * l, p.z + fz * a + lz * l) ===
					Biome.Meadow,
			);
			const stand = (
				kind: KitKind & PieceKind,
				spots: readonly (readonly [number, number])[],
				turn: Turn,
				rank: number,
			) => {
				for (const [ahead, left] of spots) {
					const x = p.x + fx * ahead + lx * left;
					const z = p.z + fz * ahead + lz * left;
					if (!ground.clearOf(x, z, 12) || biomeAt(x, z) === null) continue;
					const placed = placer.candidate(kind, 'building', x, z, turn);
					if (placed === null) continue;
					g.out.push({
						p: placed,
						rank,
						is: { piece: { kind, x, y: placed.base, z, turn }, line: k },
					});
					return [x, z] as const;
				}
				return null;
			};
			const side = u(slot, 1) < 0.5 ? -1 : 1;
			const at = stand(
				farm ? 'house' : 'hut',
				[
					[18, 0],
					[14, 12 * side],
					[14, -12 * side],
					[4, 18 * side],
					[4, -18 * side],
					[24, 8 * side],
					[24, -8 * side],
				],
				turnBy(home, deg(Math.round((u(slot, 2) - 0.5) * 14))),
				RANK.piece + u(slot, 3),
			);
			if (!at || !farm) return;
			// Its barn beside it, on the far side of the yard from the lane.
			stand(
				'barn',
				[
					[22, -20 * side],
					[30, 4 * side],
					[6, -22 * side],
					[34, -14 * side],
				],
				turnBy(home, deg(side > 0 ? 90 : -90)),
				RANK.piece + u(slot, 4) * 0.5,
			);
		});
	}
}

/** Plans stroke `k`'s set pieces into `plan`. */
export function planStroke(line: Line, k: number, plan: Plan) {
	const { c, key, tileNames, groups, signs, arches, free } = plan;
	const { ground, heightAt, biomeAt, placer } = c;
	const origin = c.origin ?? [0, 0];
	const stroke = hashOf(line.key);
	const r = rhythmOf(line);
	const w = r.walk;
	const u = (slot: number, d: number) => unit(key(stroke, slot, d));
	/** The n-th piece of a slot's group, as a slot of its own. */
	const sub = (slot: number, n: number) => slot * 16 + n;
	/** Faces the road from `side`, turned a little by `jitter` degrees. */
	const facing = (s: number, side: number, jitter = 0): Turn =>
		turnBy(turnBy(w.at(s).along, deg(side > 0 ? -90 : 90)), deg(jitter));

	/** A new group, filed under the tile metre `s` lies in. */
	function filed(s: number) {
		const g = group();
		const p = w.at(s);
		const id = tileKey(...tileOf(p.x, p.z, origin));
		groups.set(id, [...(groups.get(id) ?? []), g]);
		return g;
	}

	// O9's plan: every counted piece in the order the plan meets it, by kind and colourway.
	const counted = new Map<string, Item[]>();
	let seq = 0;
	/** Counts a piece of `kind` planned at `s`, ending up within `reach` metres of it, decided by `decide`. */
	function item(
		g: ReturnType<typeof group>,
		kind: PieceKind | 'herd',
		s: number,
		reach: number,
		decide: (self: Item) => number | null,
		colourway?: string,
	): Item {
		const id = `${kind}|${colourway ?? ''}`;
		const self: Item = { id, seq: seq++, s, reach, decide: () => {} };
		self.decide = g.step(() => {
			self.at = decide(self);
		});
		counted.set(id, [...(counted.get(id) ?? []), self]);
		return self;
	}
	/** Whether O9 finds a piece too near one of its kind that stood before it in the plan, standing at metre `at`. */
	function tooSoon(self: Item, at: number): boolean {
		const kind = self.id.split('|')[0] as PieceKind | 'herd';
		const need = RHYTHM.apart[SIZE[kind] ?? 'small'];
		const t = r.fast(at);
		for (const q of counted.get(self.id) ?? []) {
			if (q.seq >= self.seq) break;
			// Too far wherever it stood: no need to ask the ground where it did.
			const span =
				r.fast(Math.min(q.s + q.reach, r.length)) -
				r.fast(Math.max(q.s - q.reach, 0));
			if (Math.abs(t - r.fast(q.s)) - span >= need) continue;
			if (q.at === undefined) q.decide();
			if (
				q.at !== null &&
				q.at !== undefined &&
				Math.abs(t - r.fast(q.at)) < need
			)
				return true;
		}
		return false;
	}

	/** Stands `kind` `off` metres to `side` of metre `s`, trying ±60 m along the road: the metre it would stand at, or null. */
	function put(
		g: ReturnType<typeof group>,
		kind: KitKind & PieceKind,
		cls: Class,
		s: number,
		side: number,
		off: number,
		need: number,
		slot: number,
		self: Item | null,
		extra: Partial<Piece> = {},
		/** Only the keyed side: a sign for one way's traffic stands on its right, or nowhere. */
		keyed = false,
	): number | null {
		for (const shift of SHIFTS) {
			const at = s + shift;
			if (at < 0 || at > r.length) continue;
			if (self && tooSoon(self, at)) return null;
			const p = w.at(at);
			// The keyed side first, then across: on a mountainside one side is often a fill too steep to stand on.
			for (const hand of keyed ? [side] : [side, -side]) {
				const x = p.x + p.lx * off * hand;
				const z = p.z + p.lz * off * hand;
				if (
					!ground.clearOf(x, z, need) ||
					!free(x, z, k) ||
					biomeAt(x, z) === null ||
					(MAPPED.has(kind) && ground.scene?.mappedAt?.(x, z))
				)
					continue;
				const turn =
					extra.turn ?? facing(at, hand, Math.round((u(slot, 90) - 0.5) * 14));
				const placed = placer.candidate(kind, cls, x, z, turn);
				if (placed === null) continue;
				const colourway = extra.flag?.toString();
				const pass: Passing | undefined = self
					? {
							id: placed.id,
							kind,
							colourway,
							size: SIZE[kind] ?? 'small',
							along: at,
							side: hand < 0 ? -1 : 1,
							offset: off,
							source: 'generated',
							at: [x, z],
						}
					: undefined;
				g.out.push({
					p: placed,
					rank: RANK.piece + u(slot, 91),
					is: {
						piece: { kind, x, y: placed.base, z, turn, ...extra },
						line: k,
						pass,
					},
				});
				return at;
			}
		}
		return null;
	}
	/** A sign `off` metres to the right of whoever rides `dir` at metre `s`, facing them. */
	function sign(
		s: number,
		dir: 1 | -1,
		off: number,
		look: SignLook,
		lines: string[],
		sw: number,
		sh: number,
		heights?: readonly number[],
	) {
		// The profile's length is rounded to the centimetre: a foot at the stroke's end may read past it by that much.
		if (s < 0 || s > r.length + 0.01) return;
		// Where another road would have it on its asphalt, a little earlier for its own traffic, or later, or not at all.
		const along = SIGN_SHIFTS.map((by) => s - by * dir).find((m) => {
			if (m < 0 || m > r.length + 0.01) return false;
			const q = w.at(m);
			return free(q.x - q.lx * off * dir, q.z - q.lz * off * dir, k);
		});
		if (along === undefined) return;
		s = along;
		const p = w.at(s);
		const x = p.x - p.lx * off * dir;
		const z = p.z - p.lz * off * dir;
		const turn = dir > 0 ? turnBy(p.along, deg(180)) : p.along;
		signs.push({
			sign: { x, z, turn, lines, look, w: sw, h: sh, heights },
			road: p.h,
			line: k,
			// A sign's face is seen by its own traffic only: its words and its direction are its identity.
			pass: {
				id: `${look}@${Math.round(x * 100)}:${Math.round(z * 100)}`,
				kind: look,
				variant: `${lines.join('|')}|${dir}`,
				size: 'small',
				along: s,
				side: dir > 0 ? -1 : 1,
				offset: off,
				source: 'generated',
				at: [x, z],
			},
		});
	}

	// Small, every 20–40 s uphill: the kinds in a keyed round.
	const round = [...SMALL_KINDS].sort(
		(a, b) =>
			unit(key(stroke, -1, SMALL_KINDS.indexOf(a))) -
			unit(key(stroke, -1, SMALL_KINDS.indexOf(b))),
	);
	const small = (i: number) =>
		r.at((i + 0.5) * SMALL.every + (u(i, 0) - 0.5) * 2 * SMALL.spread);
	for (let i = 0; (i + 0.5) * SMALL.every < r.total; i++) {
		const kind = round[i % round.length];
		const s = small(i);
		const side = u(i, 1) < 0.5 ? -1 : 1;
		const off = 9.5 + u(i, 2) * 7;
		const g = filed(s);
		item(g, kind, s, 60, (self) => {
			const p = w.at(s);
			const x = p.x + p.lx * off * side;
			const z = p.z + p.lz * off * side;
			const b = biomeAt(x, z);
			// High ground where nothing grows to stand a hay bale or a fence on takes a cairn instead; a river's gravel bar in the valley, nothing.
			if (!fits[kind](b))
				return b !== null &&
					BARE.has(b) &&
					ground.scene?.coverAt(x, z) !== 'gravel'
					? put(g, 'cairn', 'kit', s, side, off, 9.2, i, self)
					: null;
			return put(g, kind, 'kit', s, side, off, 9.2, i, self);
		});
	}

	// Medium, every 3–5 min uphill: a farmstead or a fountain, alternately.
	const medium = (m: number) =>
		r.at((m + 0.5) * MEDIUM.every + (u(1e6 + m, 0) - 0.5) * 2 * MEDIUM.spread);
	for (let m = 0; (m + 0.5) * MEDIUM.every < r.total; m++) {
		const slot = 1e6 + m;
		const kind = MEDIUM_KINDS[m % MEDIUM_KINDS.length];
		const s = medium(m);
		const side = u(slot, 1) < 0.5 ? -1 : 1;
		const g = filed(s);
		if (kind === 'fountain') {
			const f = item(g, 'fountain', s, 60, (self) => {
				const p = w.at(s);
				const b = biomeAt(p.x + p.lx * 10.5 * side, p.z + p.lz * 10.5 * side);
				return b !== null && NO_FOUNTAIN.has(b)
					? null
					: put(g, 'fountain', 'kit', s, side, 10.5, 9.5, slot, self);
			});
			item(g, 'signpost', s + 5, 60, (self) =>
				f.at === null
					? null
					: put(g, 'signpost', 'kit', s + 5, 1, 10, 9.2, sub(slot, 1), self),
			);
			continue;
		}
		const home = item(g, 'house', s, 60, (self) => {
			const p = w.at(s);
			if (
				biomeAt(p.x + p.lx * 60 * side, p.z + p.lz * 60 * side) !== Biome.Meadow
			)
				return null;
			return put(g, 'house', 'building', s, side, 30, 14, slot, self);
		});
		/** A member of the farmstead, `by` metres along from where its house stood. */
		const member = (
			kind: KitKind & PieceKind,
			cls: Class,
			by: number,
			off: number,
			need: number,
			n: number,
		) =>
			item(g, kind, s + by, 120, (self) =>
				home.at === null || home.at === undefined
					? null
					: put(
							g,
							kind,
							cls,
							home.at + by,
							side,
							off,
							need,
							sub(slot, n),
							self,
						),
			);
		member('barn', 'building', 22, 44, 16, 1);
		member('woodpile', 'kit', -8, 23, 12, 2);
		member('bales', 'kit', -30, 40, 12, 3);
		// The milk-can stand where the farm's track meets the road (#4240).
		member('milkcans', 'kit', -16, 10.5, 9.2, 40);
		item(g, 'herd', s + 30, 60, (self) => {
			if (home.at === null || home.at === undefined) return null;
			const at = home.at;
			if (tooSoon(self, at + 30)) return null;
			const herd = 3 + Math.floor(u(slot, 3) * 4);
			const facingHerd = deg(Math.floor(u(slot, 4) * 360));
			const cow = w.at(at + 30);
			const from = g.out.length;
			for (let h = 0; h < herd; h++)
				put(
					g,
					'cow',
					'kit',
					at + 30 + h * 4,
					side,
					55 + u(slot, 10 + h) * 25,
					20,
					sub(slot, 4 + h),
					null,
					{
						turn: turnBy(
							facingHerd,
							deg(Math.round((u(slot, 20 + h) - 0.5) * 80)),
						),
					},
				);
			if (g.out.length === from) return null;
			// Cattle on the road, warned 90 m before the herd for each way's riders,
			// on their right (#4240).
			for (const dir of [1, -1] as const) {
				const before = at + 30 - 120 * dir;
				if (before < 0 || before > r.length) continue;
				const p = w.at(before);
				put(
					g,
					'cattle',
					'furniture',
					before,
					-dir,
					SIGN_OFF,
					0,
					sub(slot, dir > 0 ? 41 : 42),
					null,
					{ turn: dir > 0 ? turnBy(p.along, deg(180)) : p.along },
					true,
				);
			}
			// The herd is one thing to O9: every cow carries it, and the streams count it once.
			const pass: Passing = {
				id: `herd@${k}:${slot}`,
				kind: 'herd',
				size: 'medium',
				along: at + 30,
				side: side < 0 ? -1 : 1,
				offset: 65,
				source: 'generated',
				at: [cow.x, cow.z],
			};
			for (const one of g.out.slice(from)) one.is.pass = pass;
			return at + 30;
		});
	}

	// A chapel under a linden, 15 min apart uphill.
	const chapel = (q: number) =>
		r.at((q + 0.5) * CHAPEL + (u(2e6 + q, 0) - 0.5) * 120);
	for (let q = 0; (q + 0.5) * CHAPEL < r.total; q++) {
		const slot = 2e6 + q;
		const s = chapel(q);
		const side = u(slot, 1) < 0.5 ? -1 : 1;
		const g = filed(s);
		const ch = item(g, 'chapel', s, 60, (self) =>
			put(g, 'chapel', 'building', s, side, 28, 18, slot, self),
		);
		const beside = (
			kind: KitKind & PieceKind,
			by: number,
			off: number,
			need: number,
			n: number,
		) =>
			item(g, kind, s + by, 120, (self) =>
				ch.at === null || ch.at === undefined
					? null
					: put(
							g,
							kind,
							'kit',
							ch.at + by,
							side,
							off,
							need,
							sub(slot, n),
							self,
						),
			);
		beside('linden', 10, 40, 22, 1);
		beside('bench', -4, 11, 9.2, 2);
	}

	// Climbs, whichever way the stroke climbs: a board at the foot for whoever climbs it, hairpins numbered from the top.
	const road = strokeRoad(line);
	const pins = hairpinsOf(road);
	// Steep road ahead, each way (#4240): the danger sign 40 m before a stretch
	// that climbs STEEP over STEEP_M, facing its own riders, at most one a kilometre.
	for (const dir of [1, -1] as const) {
		let last = -Infinity;
		for (let s = 0; s + STEEP_M <= r.length; s += 50) {
			const at = dir > 0 ? s : r.length - s;
			const rise = w.at(at + STEEP_M * dir).h - w.at(at).h;
			if (rise < STEEP * STEEP_M || s - last < 1000) continue;
			last = s;
			const before = Math.min(Math.max(at - 40 * dir, 0), r.length);
			const p = w.at(before);
			put(
				filed(before),
				'steep',
				'furniture',
				before,
				-dir,
				SIGN_OFF,
				0,
				7e6 + Math.round(before) * 2 + (dir > 0 ? 0 : 1),
				null,
				{ turn: dir > 0 ? turnBy(p.along, deg(180)) : p.along },
				true,
			);
		}
	}
	// A convex mirror on the outside of every hairpin, facing across the bend (#4240).
	for (const d of pins) {
		const a = w.at(Math.max(d - 12, 0));
		const b = w.at(Math.min(d + 12, r.length));
		const left = (a.lz - b.lz) * a.lx + (b.lx - a.lx) * a.lz > 0;
		put(
			filed(d),
			'mirror',
			'furniture',
			d,
			left ? -1 : 1,
			SIGN_OFF,
			0,
			8e6 + Math.round(d),
			null,
			{ turn: turnBy(w.at(d).along, deg(90)) },
			true,
		);
	}
	for (const dir of [1, -1] as const) {
		const climbs = climbsOf(dir > 0 ? road : turnedRound(road));
		for (const cl of climbs) {
			const [foot, top] =
				dir > 0
					? [cl.startM, cl.topM]
					: [road.length - cl.startM, road.length - cl.topM];
			const len = cl.topM - cl.startM;
			sign(
				foot,
				dir,
				7,
				'climb',
				[
					`${(len / 1000).toFixed(1)} km`,
					`${((cl.gainM / len) * 100).toFixed(1)} %`,
				],
				2.6,
				1.7,
				Array.from(
					{ length: PROFILE_BARS + 1 },
					(_, i) => w.at(foot + (dir * len * i) / PROFILE_BARS).h,
				),
			);
			// A stone each kilometre from the top down: how far still, and how steep the next one is.
			if (len >= STONES_M)
				for (let km = 1; km * 1000 < len - 200; km++) {
					const m = top - dir * km * 1000;
					const next = (w.at(m + dir * 1000).h - w.at(m).h) / 10;
					sign(
						m,
						dir,
						STONE_OFF,
						'stone',
						[`${km} km`, `${Math.max(0, next).toFixed(0)} %`],
						1,
						1.3,
					);
				}
			const inside = pins
				.filter((d) => (d - foot) * dir > 0 && (top - d) * dir > 0)
				.sort((a, b) => (a - b) * dir);
			inside.forEach((d, n) =>
				sign(d, dir, 6.5, 'hairpin', [`${inside.length - n}`], 0.7, 0.7),
			);
		}
		// A pass: where this way's climb tops out and the other way's does too.
		if (dir < 0) continue;
		const back = climbsOf(turnedRound(road)).map((cl) => road.length - cl.topM);
		// Each pass has a name of its own: a designed map's where one stands within 500 m of the top (designed.ts), or its tile's, and where two passes share a tile the later one's from a tile further on.
		const taken: string[] = [];
		const own = c.ground.scene?.names.passes ?? [];
		const tops = climbs.filter((cl) =>
			back.some((t) => Math.abs(t - cl.topM) < 200),
		);
		for (const cl of tops) {
			const s = cl.topM;
			const p = w.at(s);
			let here = tileNames(p.x, p.z);
			for (let far = 1; far < 8 && taken.includes(here.pass); far++)
				here = tileNames(p.x + far * 7 * 5000, p.z);
			const named = own.find((o) => Math.hypot(o.x - p.x, o.z - p.z) < 500);
			if (named) here = { ...here, pass: named.name };
			taken.push(here.pass);
			// The arch stands across a straight, where its posts clear the road: the nearest within 120 m of the top.
			const bend = (m: number) => {
				const a = w.at(Math.max(0, m - 10)).along;
				const b = w.at(Math.min(r.length, m + 10)).along;
				return Math.abs(a[0] * b[1] - a[1] * b[0]);
			};
			// Where its posts stand clear of any other road.
			const posts = (m: number) => {
				const q = w.at(m);
				return [-1, 1].every((hand) =>
					free(
						q.x + q.lx * ARCH_POST_M * hand,
						q.z + q.lz * ARCH_POST_M * hand,
						k,
					),
				);
			};
			// At the top, or well clear of it: the metres round a summit are where a ride's picture is taken, and an arch 13 m from the lens stood across its sky.
			const gate =
				[0, 70, 90, 110, -70, -90, -110]
					.map((by) => s + by)
					.find(
						(m) => m > 10 && m < r.length - 10 && bend(m) < 0.03 && posts(m),
					) ?? s;
			const q = w.at(gate);
			plan.named(here);
			// A real pass has a name already, and the map does not say it: its height alone.
			const real = ground.scene?.real;
			const top = `${Math.round(p.h + (real?.datum ?? 0))} m`;
			const words = real ? [top] : [here.pass, top];
			const g = filed(s);
			const at = (
				kind: KitKind & PieceKind,
				cls: Class,
				by: number,
				side: number,
				off: number,
				need: number,
				slot: number,
				extra: Partial<Piece> = {},
			) =>
				item(
					g,
					kind,
					s + by,
					60,
					(self) =>
						put(g, kind, cls, s + by, side, off, need, slot, self, extra),
					extra.flag?.toString(),
				);
			at('hut', 'building', 18, -1, 22, 15, 3e6);
			at('bench', 'kit', 6, 1, 10, 9.2, sub(3e6, 1));
			at('signpost', 'kit', -8, 1, 10.5, 9.2, sub(3e6, 2));
			// Faced down the climb as a sign is: from the road a cross side on is a post.
			at('cross', 'kit', 26, -1, 18, 12, sub(3e6, 9), {
				turn: turnBy(w.at(Math.min(s + 26, r.length)).along, deg(180)),
			});
			for (let f = 0; f < FLAGS; f++)
				at('flag', 'kit', -14 + f * 5, -1, 11, 10, sub(3e6, 3 + f), {
					flag: f,
				});
			sign(s - 30, 1, PASS_SIGN_OFF, 'pass', words, 2.6, 1.1);
			sign(s + 30, -1, PASS_SIGN_OFF, 'pass', words, 2.6, 1.1);
			if (posts(gate))
				arches.push({
					x: q.x,
					z: q.z,
					turn: q.along,
					label: real
						? `KOM · ${((cl.topM - cl.startM) / 1000).toFixed(1)} KM`
						: `KOM · ${here.pass.toUpperCase()}`,
				});
		}
	}

	// A tunnel's plate before either portal, its name and its length.
	for (const [from, to, name] of c.ground.scene?.tunnels ?? []) {
		const near = ([x, z]: [number, number]) => {
			let best = { s: -1, d: 30 };
			for (let s = 0; s <= r.length; s += 10) {
				const p = w.at(s);
				const d = Math.hypot(p.x - x, p.z - z);
				if (d < best.d) best = { s, d };
			}
			return best.s;
		};
		const [a, b] = [near(from), near(to)].sort((p, q) => p - q);
		if (a < 0 || b === a) continue;
		const words = [name, `${Math.round((b - a) / 10) * 10} m`];
		sign(a - TUNNEL_SIGN_M, 1, PASS_SIGN_OFF, 'tunnel', words, 3, 1.1);
		sign(b + TUNNEL_SIGN_M, -1, PASS_SIGN_OFF, 'tunnel', words, 3, 1.1);
	}

	// Villages on this stroke: a fountain, a bench, a linden, and a sign each way on the way in.
	for (const v of c.villages.filter((v) => v.line === k)) {
		const slot = 4e6 + Math.round(v.s);
		const g = filed(v.s);
		const at = (
			kind: KitKind & PieceKind,
			by: number,
			side: number,
			off: number,
			need: number,
			n: number,
		) =>
			item(g, kind, v.s + by, 60, (self) =>
				put(g, kind, 'kit', v.s + by, side, off, need, n, self),
			);
		at('fountain', 12, -1, 10.5, 9.5, slot);
		at('bench', -20, 1, 10.5, 9.2, sub(slot, 1));
		at('linden', 40, 1, 26, 14, sub(slot, 2));
		sign(v.s - 200, 1, 5.8, 'village', [v.name], 1.9, 0.55);
		sign(v.s + 200, -1, 5.8, 'village', [v.name], 1.9, 0.55);
		// Its lamps, each standing where planned or not at all, its arm out over the road.
		g.step(() => {
			for (let by = -LAMPS_M; by <= LAMPS_M; by += LAMP_EVERY_M) {
				const s = Math.round(v.s + by);
				if (s < 0 || s > r.length) continue;
				const p = w.at(s);
				const x = p.x - p.lx * SIGN_OFF;
				const z = p.z - p.lz * SIGN_OFF;
				if (!free(x, z, k)) continue;
				const turn = facing(s, -1);
				const placed = placer.candidate('lamp', 'furniture', x, z, turn);
				if (placed)
					g.out.push({
						p: placed,
						rank: RANK.piece + u(7e6 + s, 0),
						is: {
							piece: { kind: 'lamp', x, y: placed.base, z, turn },
							line: k,
						},
					});
			}
		});
	}

	// Road furniture from the stroke's start, a stretch at a time: snow poles every 25 m above 1,100 m
	// where the ground falls away, and on the ridden road above the snowline the yellow and
	// black markers instead, every 25 m a side in turn; delineators every 50 m, both sides, 0.5 m
	// outside the edge line,
	// and every 25 m on a side whose ground 8 m past the shoulder lies over 4 m below the road
	// (#3838): from below, they mark a stacked leg as road when its ledge hides the asphalt.
	// The road ridden (world.ts names its line 'route'), and the snowline, the scene's or the generator's: a pass road's markers are the ridden road's only.
	const ridden = line.key === 'route';
	const { snowline } = climateOf(ground.scene);
	const dropsAway = (p: ReturnType<typeof w.at>, side: number) =>
		p.h -
			heightAt(
				p.x + p.lx * (FORMATION + 8) * side,
				p.z + p.lz * (FORMATION + 8) * side,
			) >
		4;
	// Whether a pole at `s` would stand before a sign on its side, as its own traffic comes to read it.
	const beforeSign = (s: number, side: number) =>
		signs.some(({ line, pass }) => {
			const to = (pass.along - s) * -side;
			return line === k && pass.side === side && to > -2 && to < 20;
		});
	// None on a bridge: its parapet is the road's edge there, and a post stood in the deck.
	const onDeck = (s: number) => !!line.open?.[w.at(s).seg];
	for (let a = 0; a <= r.length; a += STRETCH_M) {
		const g = filed(a + STRETCH_M / 2);
		g.step(() => {
			for (let s = a; s < a + STRETCH_M && s <= r.length; s += 25) {
				const p = w.at(s);
				if (p.h <= 1100 || onDeck(s)) continue;
				if (ridden && p.h >= snowline) {
					const side = Math.round(s / 25) % 2 === 0 ? 1 : -1;
					if (!beforeSign(s, side))
						put(g, 'marker', 'furniture', s, side, 4.4, 0, 8e6 + s, null);
					continue;
				}
				const fall =
					heightAt(p.x + p.lx * 8, p.z + p.lz * 8) <
					heightAt(p.x - p.lx * 8, p.z - p.lz * 8)
						? 1
						: -1;
				if (!beforeSign(s, fall))
					put(g, 'snowpole', 'furniture', s, fall, 4.4, 0, 5e6 + s, null);
			}
			for (let s = a; s < a + STRETCH_M && s <= r.length; s += 25)
				for (const side of onDeck(s) ? [] : [-1, 1]) {
					const p = w.at(s);
					if (s % 50 !== 0 && !dropsAway(p, side)) continue;
					const x = p.x + p.lx * 3.7 * side;
					const z = p.z + p.lz * 3.7 * side;
					if (!free(x, z, k)) continue;
					const placed = placer.candidate(
						'delineator',
						'furniture',
						x,
						z,
						p.along,
					);
					if (placed)
						g.out.push({
							p: placed,
							rank: RANK.piece + u(6e6 + s, side),
							is: {
								piece: {
									kind: 'delineator',
									x,
									y: placed.base,
									z,
									turn: p.along,
								},
								line: k,
							},
						});
				}
		});
	}
}
