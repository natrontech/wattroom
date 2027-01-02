import { APART_M as MEETS_APART_M, LEVEL_UP_TO_M } from './crossings';
import { ROAD_W } from './terrain/road-profile';

/**
 * A road the route rides twice, drawn once (#4531). A route that leaves and
 * comes back along the same street carries two GPS traces of it, and the
 * world drew both: two ribbons braided, grass between them. Where a later
 * pass runs alongside an earlier one, either way, the later pass is drawn on
 * the earlier: its samples move onto the earlier pass's line and height,
 * easing on and off. Only where the world draws it: the route's metres and
 * grades are the ride's and stay as recorded, so a rider rides the same
 * distance at the same grade, on the road as drawn. Three-free, a grid over
 * the samples: linear in the route's length.
 *
 * Two traces of one street lie a few metres apart, and for hundreds of
 * metres as much as 15 m, but they run parallel: a rider's own street, ridden
 * out and back, measured 4–10 m apart over a kilometre, 14.5–15.6 m over
 * 300 m, its headings within 6° (p90) and its heights within 3 m. The
 * next street over lies a building's depth away, 30 m and more.
 */

/** A later pass this near an earlier one, centre to centre, is on it: about a road width. */
export const SHARE_M = ROAD_W;
/**
 * Further off, up to three road widths, a later pass is on an earlier one
 * where it runs parallel to it, and once on it stays on while within this:
 * GPS noise never splits a shared stretch. A road further off is another road.
 */
export const WIDE_M = 3 * ROAD_W;
/** Parallel: the two headings within 10° of each other, either way. Two traces of one street measured 6° at p90; a road that crosses or forks off does not hold it. */
const PARALLEL = Math.cos((10 * Math.PI) / 180);
/** A jog this long, where one trace crosses the other steeper than alongside, does not split a shared stretch: the rider's street measured 20 m at up to 39°. */
const GAP_M = 30;
/** Metres along the route two samples lie apart at least to be two passes, not one bend or hairpin. */
const APART_M = 300;
/** Alongside: the two headings within 30° of parallel or of opposite. */
const ALONGSIDE = Math.cos((30 * Math.PI) / 180);
/** Heights further apart than this are two roads, one over the other: a stack of switchbacks, a bridge. */
const RISE_M = 4;
/** A shared stretch is on an earlier pass for at least this long; a crossing is not one. */
const RUN_M = 60;
/**
 * On a real place both passes lie on the map's own line of the road
 * (road-route.ts mapped): two that lie this near each other along it are one
 * road, whatever a barometer made of its height on the way home, and from
 * right after a turn in the road: a pass that begins within `turn` metres of
 * the earlier one's end there came round on the spot, and is on it at once.
 */
const SAME = { within: 2, rise: 25, apart: 20, turn: 60 };
/** Metres over which a later pass eases onto the earlier one, and off it again, at the least. */
export const BLEND_M = 60;
/** And metres of easing per metre it moves: a pass 15 m off eases on over 90 m, at most 14° off its own line, as a road joins another. */
const EASE_PER_M = 6;
/** On a map's line, metres of road over which each metre of height between two passes goes, 4 % at its steepest: more only where there is less road than that to go along. */
const LEVEL_PER_M = 40;

export type SharedRoad = {
	x: Float64Array;
	z: Float64Array;
	ele: Float64Array;
	/** Per sample, how far it is drawn on an earlier pass: 1 on it, 0 its own, between while easing. */
	shared: Float64Array;
	/** Per sample, the metre of the earlier pass beside it (Route.sharedOn). */
	sharedOn: Float64Array;
	/**
	 * Where a later pass eases onto an earlier one or off it, a road joining
	 * a road: the metres of the later pass easing, and the metres of the
	 * earlier pass it meets there.
	 */
	joins: { from: number; to: number; onFrom: number; onTo: number }[];
};

/**
 * The route's samples drawn once where it rides a road twice, or null where
 * it never does: such a route is drawn exactly as recorded.
 */
export function shareRoad(
	x: ArrayLike<number>,
	z: ArrayLike<number>,
	ele: ArrayLike<number>,
	step: number,
	/** Whether it lies on a map's line of its road. */
	mapped = false,
): SharedRoad | null {
	const n = x.length;
	if (n < 3) return null;
	const apart = Math.ceil(APART_M / step);
	const soon = mapped ? Math.ceil(SAME.apart / step) : apart;
	// Every segment by the cells its box touches; a cell as wide as the reach, so a sample's 3 × 3 holds every segment within it.
	const cell = WIDE_M;
	const key = (i: number, j: number) => i * 73856093 + j * 19349663;
	const grid = new Map<number, number[]>();
	for (let s = 0; s < n - 1; s++) {
		const i0 = Math.floor(Math.min(x[s], x[s + 1]) / cell);
		const i1 = Math.floor(Math.max(x[s], x[s + 1]) / cell);
		const j0 = Math.floor(Math.min(z[s], z[s + 1]) / cell);
		const j1 = Math.floor(Math.max(z[s], z[s + 1]) / cell);
		for (let i = i0; i <= i1; i++)
			for (let j = j0; j <= j1; j++) {
				const k = key(i, j);
				const list = grid.get(k);
				if (list) list.push(s);
				else grid.set(k, [s]);
			}
	}

	// Each sample's nearest point on an earlier pass alongside it, within WIDE_M: on a segment of the road's own (never itself on an earlier pass).
	const near = new Float64Array(n).fill(Infinity);
	const level = new Float64Array(n); // |cos| of the angle between the sample's heading and its nearest point's
	const tx = new Float64Array(n);
	const tz = new Float64Array(n);
	const te = new Float64Array(n);
	const tm = new Float64Array(n); // the metre of the earlier pass its point lies at
	const on = new Uint8Array(n);
	const dir = (s: number) => {
		const dx = x[s + 1] - x[s];
		const dz = z[s + 1] - z[s];
		const len = Math.hypot(dx, dz) || 1;
		return [dx / len, dz / len, len] as const;
	};
	/** The point of segment `s` nearest sample `p`: how far, where, and |cos| of the angle between the two. */
	function nearest(p: number, s: number) {
		const [ux, uz, len] = dir(s);
		const t = Math.min(
			1,
			Math.max(0, ((x[p] - x[s]) * ux + (z[p] - z[s]) * uz) / len),
		);
		const qx = x[s] + (x[s + 1] - x[s]) * t;
		const qz = z[s] + (z[s + 1] - z[s]) * t;
		const qe = ele[s] + (ele[s + 1] - ele[s]) * t;
		const d = Math.hypot(x[p] - qx, z[p] - qz);
		const [hx, hz] = dir(Math.min(p, n - 2));
		const cos = Math.abs(ux * hx + uz * hz);
		return { d, qx, qz, qe, cos, m: (s + t) * step };
	}
	/** Sample `p` on segment `s` of an earlier pass, if it can lie there. */
	function onto(p: number, s: number) {
		if (s + 1 > p - soon || on[s] || on[s + 1]) return null;
		const q = nearest(p, s);
		const { d, qe, cos } = q;
		if (cos < ALONGSIDE) return null;
		const same = mapped && d < SAME.within;
		if (s + 1 > p - apart && !same) return null;
		if (d > WIDE_M || Math.abs(qe - ele[p]) > (same ? SAME.rise : RISE_M))
			return null;
		return q;
	}
	/** Keeps the nearer of sample `p`'s target and its point on segment `s`. */
	function take(p: number, s: number) {
		const q = onto(p, s);
		if (!q || q.d >= near[p]) return;
		near[p] = q.d;
		level[p] = q.cos;
		tx[p] = q.qx;
		tz[p] = q.qz;
		te[p] = q.qe;
		tm[p] = q.m;
	}
	/** Every segment within a cell's width of sample `p`. */
	function* around(p: number) {
		const ci = Math.floor(x[p] / cell);
		const cj = Math.floor(z[p] / cell);
		for (let i = ci - 1; i <= ci + 1; i++)
			for (let j = cj - 1; j <= cj + 1; j++) yield* grid.get(key(i, j)) ?? [];
	}
	for (let p = soon + 1; p < n; p++) {
		for (const s of around(p)) take(p, s);
		on[p] =
			near[p] < SHARE_M || (near[p] < WIDE_M && level[p] >= PARALLEL) ? 1 : 0;
	}
	// A trace that jogs across the other for a sample or two, steeper than alongside, is still on it: its points there lie in line between the jog's ends.
	const gap = Math.floor(GAP_M / step);
	/** The samples of a jog between two passes: the metre it leaves the one at, the metre it comes onto the other, and how far between. */
	const between = new Map<number, [from: number, to: number, f: number]>();
	for (let p = soon + 2; p < n - 1; p++) {
		if (near[p] < WIDE_M || near[p - 1] >= WIDE_M) continue;
		let q = p;
		while (q + 1 < n && near[q + 1] >= WIDE_M && q - p + 1 < gap) q++;
		const a = p - 1;
		const b = q + 1;
		if (b >= n || near[b] >= WIDE_M) {
			p = q;
			continue;
		}
		// The jog's ends on the earlier pass are a jog's length apart, not two places on it.
		const span = Math.hypot(tx[b] - tx[a], tz[b] - tz[a]);
		const jog = 1.5 * (b - a) * step;
		// They may lie on two passes of one road, laps apart: no metre between those is beside it.
		const onePass = Math.abs(tm[b] - tm[a]) <= jog;
		if (span <= jog)
			for (let k = p; k <= q; k++) {
				const f = (k - a) / (b - a);
				const kx = tx[a] + (tx[b] - tx[a]) * f;
				const kz = tz[a] + (tz[b] - tz[a]) * f;
				const d = Math.hypot(x[k] - kx, z[k] - kz);
				if (d >= WIDE_M) continue;
				near[k] = d;
				tx[k] = kx;
				tz[k] = kz;
				te[k] = te[a] + (te[b] - te[a]) * f;
				tm[k] = tm[a] + (tm[b] - tm[a]) * f;
				if (onePass) continue;
				tm[k] = f < 0.5 ? tm[a] : tm[b];
				between.set(k, [tm[a], tm[b], f]);
			}
		p = q;
	}

	// Stretches: what came on, widened while within WIDE_M, kept if on for RUN_M.
	const runs: [number, number][] = [];
	for (let p = 0; p < n; p++) {
		if (!on[p]) continue;
		let a = p;
		let b = p;
		let seeds = 1;
		while (b + 1 < n && near[b + 1] < WIDE_M) seeds += on[++b];
		while (a > 0 && near[a - 1] < WIDE_M) seeds += on[--a];
		if (seeds * step >= RUN_M) runs.push([a, b]);
		p = b;
	}
	if (runs.length === 0) return null;

	const out: SharedRoad = {
		x: Float64Array.from(x),
		z: Float64Array.from(z),
		ele: Float64Array.from(ele),
		shared: new Float64Array(n),
		sharedOn: new Float64Array(n).fill(-1),
		joins: [],
	};
	/**
	 * Samples `i` to `j` ease: the later pass's metres there, and the earlier
	 * pass's it lies along; one join for each pass where it changes from one to
	 * another there, never one with all the laps between them.
	 */
	const join = (i: number, j: number) => {
		for (let p = i; p <= j; p++) {
			const from = Math.max(i, p - 1);
			let onFrom = tm[p];
			let onTo = tm[p];
			while (p < j && Math.abs(tm[p + 1] - tm[p]) < APART_M) {
				p++;
				onFrom = Math.min(onFrom, tm[p]);
				onTo = Math.max(onTo, tm[p]);
			}
			const to = Math.min(j, p + 1);
			out.joins.push({ from: from * step, to: to * step, onFrom, onTo });
		}
	};
	/** A pass's sample before metre `m`, and how far on to the next. */
	const sampleAt = (m: number): [i: number, f: number] => {
		const i = Math.min(Math.floor(m / step), n - 2);
		return [i, m / step - i];
	};
	/** The pass sample `p` lies on may be drawn on an earlier one still: it goes where that pass is drawn, or it lay beside the road, on no asphalt (#4883). */
	function follow(p: number) {
		const [from, to, part] = between.get(p) ?? [tm[p], tm[p], 0];
		for (const [m, w] of [
			[from, 1 - part],
			[to, part],
		]) {
			const [i, f] = sampleAt(m);
			const moved = (v: Float64Array, was: ArrayLike<number>) =>
				w * ((v[i] - was[i]) * (1 - f) + (v[i + 1] - was[i + 1]) * f);
			tx[p] += moved(out.x, x);
			tz[p] += moved(out.z, z);
			te[p] += moved(out.ele, ele);
		}
		near[p] = Math.hypot(x[p] - tx[p], z[p] - tz[p]);
		// Wholly on that one, it is the road there, and what eases on or off joins it.
		const [i, f] = sampleAt(tm[p]);
		if (out.shared[i] >= 1 && out.shared[i + 1] >= 1)
			tm[p] = out.sharedOn[f < 0.5 ? i : i + 1];
	}
	const ease = (f: number) => f * f * (3 - 2 * f);
	const blend = Math.max(1, Math.round(BLEND_M / step));
	/** Samples to ease over from end `e` inward (dir ±1), at most `most`: the more the pass moves there, the longer. */
	function rampOf(e: number, dir: number, most: number) {
		let ramp = Math.min(blend, most);
		for (let i = 0; i < 3; i++) {
			let far = 0;
			for (let k = 0; k <= ramp; k++) far = Math.max(far, near[e + dir * k]);
			ramp = Math.min(
				most,
				Math.max(blend, Math.ceil((EASE_PER_M * far) / step)),
			);
		}
		return Math.max(1, ramp);
	}
	/**
	 * On a map's line two passes lie together to the last, and the barometer's
	 * metres between them go along the road either side of the stretch, never in
	 * a ramp beside the other pass: sample `e`, a stretch's end, is drawn at
	 * `height`, and the road from it towards sample `stop` eases back to its own.
	 */
	function settle(e: number, height: number, stop: number) {
		if (!mapped) return;
		const off = height - ele[e];
		const over = Math.min(
			Math.abs(stop - e),
			Math.max(blend, (Math.abs(off) * LEVEL_PER_M) / step),
		);
		const dir = Math.sign(stop - e);
		for (let k = 1; k < over; k++)
			out.ele[e + dir * k] += off * ease(1 - k / over);
	}
	let end = 0; // the last sample before that is drawn on an earlier pass, or meets one
	/**
	 * On a map's line, where the road up to sample `until` crosses an earlier
	 * pass or touches it at a junction, it goes at that pass's height: a later
	 * one that turns there from the one onto the other has one height to turn
	 * at (#4919). A road that only runs beside it keeps its own.
	 * shortcut: one recorded over LEVEL_UP_TO_M higher is taken for a bridge, so more drift than that still leaves a step: when the map says which crossings are bridges.
	 */
	function meet(until: number) {
		if (!mapped) return;
		for (let p = end + 1; p < until; p++) {
			let d = SHARE_M;
			let m = -1;
			for (const s of around(p)) {
				if ((p - s - 1) * step < MEETS_APART_M) continue;
				const q = nearest(p, s);
				if (q.d >= d || Math.abs(q.qe - ele[p]) > LEVEL_UP_TO_M) continue;
				if (q.cos >= ALONGSIDE && q.d >= SAME.within) continue;
				d = q.d;
				m = q.m;
			}
			if (m < 0) continue;
			settle(end, out.ele[end], p);
			const [i, f] = sampleAt(m);
			const height = out.ele[i] * (1 - f) + out.ele[i + 1] * f;
			settle(p, height, Math.max(end, i + 1));
			out.ele[p] = height;
			end = p;
		}
	}
	// Each stretch eases on at its start and off at its end, within it, where every sample has its point on the earlier pass nearby: no sample is pulled further than WIDE_M, and what that pass is itself.
	for (const [a, b] of runs) {
		meet(a);
		const most = Math.floor((b - a) / 2);
		const turned = mapped && a * step - tm[a] < SAME.turn;
		// The stretch may lie on itself, lap after lap: in order, each sample after the one it lies on. Its first have theirs before it.
		const head = Math.min(b, a + soon - 1);
		// The road up to it is settled first, for it may lie on that too (#4912), and never as far back as the metre it starts on, or that would move from under it.
		settle(end, out.ele[end], a);
		const start = Math.ceil(tm[a] / step);
		follow(a);
		settle(a, te[a], Math.max(end, start));
		for (let p = a + 1; p <= head; p++) follow(p);
		const easeOn = turned ? 0 : rampOf(a, 1, most);
		const lay = (p: number, easeOff: number) => {
			// A route that ends on the street ends on it.
			const f = Math.min(
				turned ? Infinity : (p - a) / easeOn,
				b === n - 1 ? Infinity : (b - p) / easeOff,
			);
			const w = f >= 1 ? 1 : ease(f);
			out.shared[p] = w;
			out.sharedOn[p] = tm[p];
			out.x[p] = x[p] + (tx[p] - x[p]) * w;
			out.z[p] = z[p] + (tz[p] - z[p]) * w;
			// Its height leads, on the earlier pass's by half way, before the two ribbons overlap: a pass a metre or more below would show the earlier one's shoulder across its asphalt (#4531).
			const h = mapped || f >= 0.5 ? 1 : ease(2 * f);
			out.ele[p] = ele[p] + (te[p] - ele[p]) * h;
		};
		for (let p = a; p <= b; p++) {
			if (p > head) follow(p);
			lay(p, 0);
		}
		const easeOff = rampOf(b, -1, most);
		for (let p = b - easeOff; p <= b; p++) lay(p, easeOff);
		if (!turned) join(a, a + easeOn);
		if (b !== n - 1) join(b - easeOff, b);
		if (a > 0) out.sharedOn[a - 1] = tm[a];
		if (b < n - 1) out.sharedOn[b + 1] = tm[b];
		end = b;
	}
	meet(n);
	settle(end, out.ele[end], n - 1);
	return out;
}

/** How far the road at metre `d` is drawn on an earlier pass: the route's samples' share, in line between them. */
export function sharedAt(
	route: { shared?: Float64Array; length: number; step: number },
	d: number,
): number {
	const s = route.shared;
	if (!s) return 0;
	const L = route.length;
	const dd = d < 0 || d > L ? ((d % L) + L) % L : d;
	const f = Math.min(dd / route.step, s.length - 1);
	const i = Math.min(Math.floor(f), s.length - 2);
	return s[i] + (s[i + 1] - s[i]) * (f - i);
}
