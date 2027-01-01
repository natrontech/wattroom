import { keyer, unit, type Kind, type Salt } from '../place/keyed';
import { CHUNK_M, COARSE_M } from '../place/lattice';
import { smoothstep } from '../rand';
import { patchJunctions } from './junctions';
import { canonical, FAR_W, indexLines, type Hit, type Line } from './lines';
import { roadFrame } from './road-frame';
import type { RegionAt } from './region-relief';
import { across, FORMATION } from './road-profile';
import type { Layout } from '../designed';

/**
 * The place's ground as one function of position (#3075, ADR-0081): the same
 * height at the same spot whichever route reaches it. Natural ground is the
 * height model where the place has one; before map data, a base field from
 * the roads' own heights, with relief keyed by the world's salt in the key
 * frame's lattice. Every road within 60 m then clamps it with real
 * earthworks, so a road sits on a shelf and a hairpin's inside is one bank.
 * The route decides nothing here: which lines exist is the map's, and the
 * order they are listed in is undone first.
 */

const BENCH = 7; // flat verge before a cutting starts — keeps a 10 m mesh off the asphalt
const CUT = 1.0; // 1:1 cut slope
/** Metres from a bridge's line within which a stream's swale under it is kept open. */
const UNDER_DECK_M = 30;
const FILL = 0.667; // 1.5:1 fill slope
export const SUBGRADE = 0.45; // ground under the road sits this far below the surface
export const EARTHWORKS_M = 60;
/**
 * The drawn ground within this of a road never stands over that road's own
 * cutting: a 10 m grid cell's triangle across the carriageway reaches about
 * 17 m out (#3709).
 */
const SHELF_M = 20;
/** Every road's cut and fill bound the ground out to here; past it no natural ground is 267 m below a road. */
const CONE_M = 400;
/**
 * The hill over a tunnel (Line.bore): metres of it over the road at the
 * least, out to `top` metres either side of its line, falling 1:1 past
 * that. Its tube's crown stands 5.8 m over the road (structure-sizes.ts
 * TUBE, in the scene's exaggerated heights): rock over it, and a 10 m
 * cell's straight line across the top never dips into the vault.
 */
const BORE = { cover: 10, top: 16 };
/** How far out the natural ground's relief keeps rising from a road. */
const RISE_M = 1600;

/** The local frame's origin in the key frame, a chunk corner: x = e − e0, z = n0 − n. */
export type Origin = readonly [e: number, n: number];

export type GroundOpts = {
	salt: Salt;
	origin?: Origin;
	/** A height model, metres above the datum: the natural ground where the place has one. */
	model?: (x: number, z: number) => number;
	/** Where a private region keys the relief in its own frame (#3607); none: the world's everywhere. */
	regions?: RegionAt;
	/** A designed road's scene (designed.ts): its lakes, rivers and peaks shape the natural ground. */
	scene?: Layout;
};

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

type Keyer = ReturnType<typeof keyer>;

/** Keyed value noise with cells of `size` metres in the key frame, in [−1, 1]. */
function octave(k: Keyer, ground: boolean, size: number, e: number, n: number) {
	const i = Math.floor(e / size);
	const j = Math.floor(n / size);
	const u = fade(e / size - i);
	const v = fade(n / size - j);
	// The ground's 40 m octave is the chunk's own ground word (#3074); every other octave is its own stream.
	const at = (a: number, b: number) =>
		2 * unit(ground && size === COARSE_M ? k(a, b) : k(a, b, size)) - 1;
	const a = at(i, j);
	const b = at(i + 1, j);
	const c = at(i, j + 1);
	const d = at(i + 1, j + 1);
	const top = a + (b - a) * u;
	return top + (c + (d - c) * u - top) * v;
}

/**
 * Relief keyed by place: octaves of `sizes` metres, each half the last's
 * weight, in the key frame whose chunk corner `origin` is. What the ground
 * and the land on it vary by, never a seeded stream.
 */
export function relief(
	salt: Salt,
	origin: Origin = [0, 0],
	regions?: RegionAt,
) {
	const [e0, n0] = origin;
	const keyers = new Map<string, Keyer>();
	const sum = (
		k: Keyer,
		kind: Kind,
		sizes: readonly number[],
		e: number,
		n: number,
	) => {
		let s = 0;
		let amp = 1;
		let norm = 0;
		for (const size of sizes) {
			s += octave(k, kind === 'ground', size, e, n) * amp;
			norm += amp;
			amp *= 0.5;
		}
		return s / norm;
	};
	const keyerOf = (s: Salt, kind: Kind) => {
		const id = `${s.join()}/${kind}`;
		let k = keyers.get(id);
		if (!k) keyers.set(id, (k = keyer(s, kind)));
		return k;
	};
	return (kind: Kind, sizes: readonly number[], x: number, z: number) => {
		const at = regions?.(e0 + x, n0 - z);
		const world = () => sum(keyerOf(salt, kind), kind, sizes, e0 + x, n0 - z);
		if (!at) return world();
		// Inside a region only the region's secret and its own cells decide; no world coordinate enters.
		const own = sum(keyerOf(at.salt, kind), kind, sizes, at.u, at.v);
		return at.w >= 1 ? own : world() + (own - world()) * at.w;
	};
}
export type Relief = ReturnType<typeof relief>;

/** A lattice cache's slots a side. */
const SLOTS = 256;
const HILLS = [8 * CHUNK_M, 4 * CHUNK_M, 2 * CHUNK_M];
const DETAIL = [CHUNK_M, 2 * COARSE_M, COARSE_M];
const SIDE = [16 * CHUNK_M];

export function makeGround(given: readonly Line[], opts: GroundOpts) {
	const noise = relief(opts.salt, opts.origin, opts.regions);
	const lines = patchJunctions(canonical(given));
	const index = indexLines(lines);
	const frame = roadFrame(index, lines);
	const span = Math.max(200, index.hi - index.lo);

	/** A value on a lattice of `size` metres, cached per point and read bilinearly between them. */
	function lattice(size: number, at: (x: number, z: number) => number) {
		// One slot per point, 256 a side: the cache stays its size however far a ride goes (#3851).
		// ponytail: 10 km of 40 m points, wider than the near ground; a far-ring point sharing a slot is worked out again, slots per side up if that shows in a build. Points wrap at 32,768 a side — 1,300 km, far past any coverage.
		const keys = new Int32Array(SLOTS * SLOTS).fill(-1);
		const values = new Float64Array(SLOTS * SLOTS);
		const point = (a: number, b: number) => {
			const k = ((a & 0x7fff) << 15) | (b & 0x7fff);
			const s = (a & (SLOTS - 1)) * SLOTS + (b & (SLOTS - 1));
			if (keys[s] !== k) {
				keys[s] = k;
				values[s] = at(a * size, b * size);
			}
			return values[s];
		};
		return (x: number, z: number) => {
			const a = Math.floor(x / size);
			const b = Math.floor(z / size);
			const u = x / size - a;
			const v = z / size - b;
			const p00 = point(a, b);
			const p10 = point(a + 1, b);
			const p01 = point(a, b + 1);
			const p11 = point(a + 1, b + 1);
			const top = p00 + (p10 - p00) * u;
			return top + (p01 + (p11 - p01) * u - top) * v;
		};
	}

	const far = lattice(CHUNK_M, index.farField);
	const dist = lattice(
		COARSE_M,
		(x, z) => index.closest(x, z, RISE_M)?.d ?? RISE_M,
	);
	// The ground the roads sit in, before the detail: rising away from each road, hills farther out.
	const macro = lattice(COARSE_M, (x, z) => {
		const w = index.weighted(x, z);
		const base = (w.h * w.weight + far(x, z) * FAR_W) / (w.weight + FAR_W);
		const d = dist(x, z);
		const rise =
			Math.min(d, RISE_M) *
			(0.1 + 0.16 * noise('ground', SIDE, x, z)) *
			(0.6 + (base - index.lo) / span) *
			smoothstep(30, 300, d);
		const rugged = 40 + 0.08 * Math.max(0, base - 500);
		const hills =
			noise('ground', HILLS, x, z) * rugged * 2.2 * smoothstep(60, 700, d);
		return base + rise + hills;
	});

	/** A road's nearest point, where the road lies on the ground: none where it is carried over it, on a bridge. */
	const onGround = (hit: Hit | null) =>
		hit && index.open[hit.i] && index.open[hit.i + 1] ? null : hit;
	/** Whether a road's nearest point lies in a tunnel (Line.bore): the hill stands over it. */
	const bored = (hit: Hit | null) =>
		!!hit && index.bore[hit.i] === 1 && index.bore[hit.i + 1] === 1;

	/** The generator's ground under a scene's lakes and peaks, before its streams are laid on it. */
	function unwatered(x: number, z: number): number {
		const h =
			macro(x, z) +
			noise('ground', DETAIL, x, z) * 7 * smoothstep(15, 120, dist(x, z));
		return opts.scene!.shape(x, z, h, dist(x, z));
	}
	// Keyed by the roads too: the land a stream is laid on rises and falls with the roads it lies near, and laid on another set's (world.ts drape's) it stood on a wall over this one's.
	const scene = opts.scene?.laid(
		`${opts.salt}:${opts.origin ?? ''}:${given.map((l) => `${l.key}/${l.x.length}/${l.x[0]}/${l.z[0]}`).join(',')}`,
		unwatered,
		given,
	);

	/** The ground before any road cuts it. */
	function natural(x: number, z: number): number {
		if (opts.model) return opts.model(x, z);
		const detail =
			noise('ground', DETAIL, x, z) * 7 * smoothstep(15, 120, dist(x, z));
		const h = macro(x, z) + detail;
		return scene ? scene.shape(x, z, h, dist(x, z)) : h;
	}

	/**
	 * The drawn road's surface under (x, z), when a road runs there: the
	 * centre's height, banked into the bend and tucked at the shoulder — what
	 * the ribbon is drawn to and what road furniture stands on.
	 */
	function roadSurfaceAt(x: number, z: number): number | null {
		const at = frame.offset(x, z);
		if (!at || Math.abs(at.u) > FORMATION) return null;
		return at.h + across(at.u, frame.bankAt(at.i, at.t));
	}

	/**
	 * The ground: natural, clamped by real earthworks. It may rise from a road
	 * no steeper than a 1:1 cutting (after a flat verge) and fall away no
	 * steeper than a 1.5:1 embankment — from every road within 400 m, so
	 * stacked switchbacks share one slope and a hairpin's inside is one bank.
	 */
	function heightAt(x: number, z: number): number {
		const near = index.nearest(x, z, 2);
		const hit = onGround(near);
		const hill = bored(hit);
		if (hit && hit.d <= FORMATION && !hill) return hit.h - SUBGRADE;
		let lower = -Infinity;
		let upper = Infinity;
		const cone = (vh: number, d: number, slack: number, g = -1) => {
			// A bridge's vertex bears on no ground, and a tunnel's cuts none: the hill stands over it.
			if (g >= 0 && (index.open[g] || index.bore[g])) return;
			const dd = Math.max(0, d - FORMATION);
			lower = Math.max(lower, vh - SUBGRADE - FILL * dd - slack);
			upper = Math.min(
				upper,
				vh - SUBGRADE + CUT * Math.max(0, dd - BENCH) + slack,
			);
		};
		// Every road's cone, from vertices 20–30 m apart; near a road, every vertex and the
		// nearest point exactly. Those are tighter by under 2 m at 60 m, so they let go by
		// that much between 40 and 60 m before they drop out: no vertex leaves while it binds.
		const letGo = (d: number) => 2 * smoothstep(40, EARTHWORKS_M, d);
		index.thinWithin(
			x,
			z,
			CONE_M,
			(vh, d, g) => (index.light[g] && d > EARTHWORKS_M) || cone(vh, d, 0, g),
		);
		index.within(x, z, EARTHWORKS_M, (vh, d, g) => cone(vh, d, letGo(d), g));
		if (hit && !hill) cone(hit.h, hit.d, letGo(hit.d));
		const ground = natural(x, z);
		// Over a tunnel nothing cuts the hill down: it stands as it is, and a cover of rock over the tube at the least, falling away past it as a cutting rises.
		if (hill)
			return Math.max(
				ground,
				lower,
				hit!.h - SUBGRADE + BORE.cover - CUT * Math.max(0, hit!.d - BORE.top),
			);
		if (lower === -Infinity) return ground;
		const kept =
			lower > upper
				? (lower + upper) / 2 // two roads disagree: a retaining wall's worth, split
				: smoothClamp(ground, lower, upper, 1.5);
		// Beside and under a bridge, a stream's swale is left as the stream cut it: the fill stops at the abutments, so its water runs on under the deck with air over it.
		if (near && !hit && near.d <= UNDER_DECK_M && scene?.channelAt?.(x, z))
			return Math.min(kept, ground);
		return kept;
	}

	/**
	 * The ground as it is drawn (#3709): heightAt, but within SHELF_M of a
	 * road never above that road's own cutting. Where two roads agree that
	 * is heightAt already; where legs stacked closer than their earthworks
	 * allow disagree, heightAt splits the difference, and a triangle drawn
	 * across the lower road would bury it.
	 */
	function drawnAt(x: number, z: number): number {
		const h = heightAt(x, z);
		const hit = onGround(index.nearest(x, z, 1));
		if (!hit || hit.d >= SHELF_M || bored(hit)) return h;
		const dd = Math.max(0, hit.d - FORMATION);
		return Math.min(h, hit.h - SUBGRADE + CUT * Math.max(0, dd - BENCH));
	}

	/** Metres to the nearest road, read between 40 m lattice points: a cheap first cut. */
	const roadDist = dist;

	/**
	 * Whether (x, z) keeps `base` metres from every road — more on the inside
	 * of a bend, where the chase camera's sightline cuts the corner.
	 */
	function clearOf(x: number, z: number, base: number): boolean {
		const hit = index.nearest(x, z, 2);
		if (!hit) return true; // past two index rings (80 m), beyond any clearance
		const k = frame.curvature(hit.i, hit.t);
		if (Math.sign(k) !== hit.side || Math.abs(k) < 1 / 400)
			return hit.d >= base;
		const r = 1 / Math.abs(k);
		const half = 18; // half the chord from the chase camera (~8 m behind) to its gaze (~18 m ahead)
		const sag = r <= half ? r : r - Math.sqrt(r * r - half * half);
		return hit.d >= base + sag + 4;
	}

	return {
		heightAt,
		drawnAt,
		natural,
		/** The scene the ground was shaped by, its streams laid (designed.ts). */
		scene,
		roadSurfaceAt,
		roadDist,
		clearOf,
		nearest: index.nearest,
		noise,
		lines,
	};
}

export type Ground = ReturnType<typeof makeGround>;

const smin = (a: number, b: number, k: number) => {
	const h = Math.max(k - Math.abs(a - b), 0) / k;
	return Math.min(a, b) - (h * h * k) / 4;
};
/**
 * v kept within [lo, hi], rounded over k where it meets a bound. The soft
 * minima overshoot by up to k/4 when the band is narrower than k — at the
 * formation's edge a cutting's ground rose 0.36 m above its own bench — so
 * the result is held to the band as well.
 */
const smoothClamp = (v: number, lo: number, hi: number, k: number) =>
	Math.min(hi, Math.max(lo, -smin(-smin(v, hi, k), -lo, k)));
