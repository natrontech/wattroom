/**
 * A route's edits (docs/spec/roads.md "Scouting a route"): where it starts
 * and finishes, stretches cut out of it, and heights evened out. Every metre
 * is the route's as it was opened, whatever was edited before, so the world
 * and the map it is scouted on stand still. Saving makes a new route of it:
 * the one edited, its rides and its ghosts stay as they were.
 */
import { heightAt } from './at-metre';
import { frameOf, project } from './line';
import type { TrackPoint } from './parse';
import { roadStep, type Road } from './road';

export type Span = [from: number, to: number];

export type Edits = {
	start: number;
	finish: number;
	cuts: Span[];
	evened: Span[];
};

export const unedited = (road: Road): Edits => ({
	start: 0,
	finish: road.length,
	cuts: [],
	evened: [],
});

/** Where a route runs: a point every so often, and the road's metre at each. */
export type Track = {
	points: { lat: number; lon: number }[];
	x: number[];
	z: number[];
	at: number[];
};

/** The owner's shape along its road: a metre of one is the same share of the other, as the server lays it (geo resample). */
export function trackOf(points: Track['points'], road: Road): Track {
	const { x, z } = project(
		points.map((p) => ({ ...p, ele: 0 })),
		frameOf(points.map((p) => ({ ...p, ele: 0 }))),
	);
	const at = [0];
	for (let i = 1; i < x.length; i++)
		at.push(at[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]));
	const long = at[at.length - 1] || 1;
	return { points, x, z, at: at.map((d) => (d / long) * road.length) };
}

/** The stretches of the route that are left, in order. */
export function kept({ start, finish, cuts }: Edits): Span[] {
	const out: Span[] = [];
	let from = start;
	for (const [a, b] of cuts.toSorted((p, q) => p[0] - q[0])) {
		if (a > from) out.push([from, Math.min(a, finish)]);
		from = Math.max(from, b);
		if (from >= finish) return out;
	}
	out.push([from, finish]);
	return out;
}

/** What is left out, in order: the way in, each cut, the way home. */
export function left(e: Edits, length: number): Span[] {
	const spans = kept(e);
	const edges = [0, ...spans.flat(), length];
	const out: Span[] = [];
	for (let i = 0; i < edges.length; i += 2)
		if (edges[i + 1] - edges[i] > 0.5) out.push([edges[i], edges[i + 1]]);
	return out;
}

export const keptM = (e: Edits): number =>
	kept(e).reduce((sum, [a, b]) => sum + b - a, 0);

/** The road with its heights evened out: a straight slope from one end of each stretch to the other, over what of it is ridden. */
export function evenedRoad(
	road: Road,
	{ evened, cuts }: Pick<Edits, 'evened' | 'cuts'>,
): Road {
	const step = roadStep(road);
	return evened.reduce((on, [a, b]) => {
		const [from, to] = [heightAt(on, a), heightAt(on, b)];
		const ridden = (m: number) =>
			keptM({ start: a, finish: m, cuts, evened: [] });
		const rise = (to - from) / (ridden(b) || 1);
		return {
			...on,
			heights: on.heights.map((h, i) =>
				i * step > a && i * step < b ? from + rise * ridden(i * step) : h,
			),
		};
	}, road);
}

/** Where a metre of the road lies between two of the track's points: the second of them, and how far along to it. */
function between(track: Track, m: number): { i: number; t: number } {
	let i = track.at.findIndex((at) => at >= m);
	if (i < 1) i = i < 0 ? track.at.length - 1 : 1;
	const [a, b] = [track.at[i - 1], track.at[i]];
	return { i, t: Math.min(1, Math.max(0, (m - a) / (b - a || 1))) };
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** The widest gap the edited route closes over: cuts that meet can leave more than each did. */
export function widestGap(track: Track, edits: Edits): number {
	const spot = (m: number) => {
		const { i, t } = between(track, m);
		return [
			mix(track.x[i - 1], track.x[i], t),
			mix(track.z[i - 1], track.z[i], t),
		];
	};
	const spans = kept(edits);
	return Math.max(
		0,
		...spans.slice(1).map(([next], k) => {
			const [a, b] = [spot(spans[k][1]), spot(next)];
			return Math.hypot(a[0] - b[0], a[1] - b[1]);
		}),
	);
}

/** How far either side of a cut's ends the route is looked along for the spot where it comes back to itself. */
const LOOK_M = 150;
/** A cut closes over a gap of at most this: further, and the new route would run where there is no road. */
export const JOIN_M = 40;

/**
 * The cut nearest the stretch marked that the route closes over: its two
 * ends moved, each a little, to where they lie nearest each other. Or how far
 * apart they stay, where the route does not come back to itself there.
 */
export function cutAt(track: Track, [from, to]: Span): Span | { gapM: number } {
	const near = (m: number) =>
		track.at.flatMap((at, i) => (Math.abs(at - m) <= LOOK_M ? [i] : []));
	let best: { score: number; gapM: number; cut: Span } | null = null;
	for (const i of near(from))
		for (const j of near(to)) {
			if (track.at[j] <= track.at[i]) continue;
			const gapM = Math.hypot(track.x[i] - track.x[j], track.z[i] - track.z[j]);
			// The gap first, then the rider's own marks.
			const moved = Math.abs(track.at[i] - from) + Math.abs(track.at[j] - to);
			const score = Math.max(gapM, 8) + moved * 0.1;
			if (!best || score < best.score)
				best = { score, gapM, cut: [track.at[i], track.at[j]] };
		}
	if (!best) return { gapM: Infinity };
	return best.gapM <= JOIN_M ? best.cut : { gapM: best.gapM };
}

/** Each side of a cut, the heights meet over this much: two passes of one spot are seldom recorded at one height. */
const EASE_M = 60;
/** And the road bends from one side to the other over this much. */
const BEND_M = 25;

/** The edited route's points, as a route file would have them, for toRoute. */
export function editedPoints(
	track: Track,
	road: Road,
	edits: Edits,
): TrackPoint[] {
	const heights = evenedRoad(road, edits);
	const pointAt = (m: number) => {
		const { i, t } = between(track, m);
		const [p, q] = [track.points[i - 1], track.points[i]];
		return { lat: mix(p.lat, q.lat, t), lon: mix(p.lon, q.lon, t) };
	};
	const out: (TrackPoint & { at: number })[] = [];
	/** The first point after each cut. */
	const joins: number[] = [];
	let run = 0;
	for (const [from, to] of kept(edits)) {
		if (out.length) joins.push(out.length);
		const add = (m: number, p: { lat: number; lon: number }) =>
			out.push({ ...p, ele: heightAt(heights, m), at: run + m - from });
		add(from, pointAt(from));
		track.at.forEach((m, i) => {
			if (m > from && m < to) add(m, track.points[i]);
		});
		add(to, pointAt(to));
		run += to - from;
	}
	for (const first of joins) {
		// One curve, aimed at the spot between the two ends the cut left.
		const [e0, e1] = [{ ...out[first - 1] }, { ...out[first] }];
		const join = e1.at;
		const [a, b] = [Math.max(0, join - EASE_M), Math.min(run, join + EASE_M)];
		const over = out.filter((p) => p.at >= a && p.at <= b);
		const [h0, h1] = [over[0].ele, over[over.length - 1].ele];
		for (const p of over) p.ele = h0 + ((h1 - h0) * (p.at - a)) / (b - a || 1);
		const turn = over.filter((p) => Math.abs(p.at - join) <= BEND_M);
		const [p0, p1] = [{ ...turn[0] }, { ...turn[turn.length - 1] }];
		for (const p of turn) {
			const t = (p.at - p0.at) / (p1.at - p0.at || 1);
			const bend = (k: 'lat' | 'lon') =>
				(1 - t) ** 2 * p0[k] + t * (1 - t) * (e0[k] + e1[k]) + t * t * p1[k];
			[p.lat, p.lon] = [bend('lat'), bend('lon')];
		}
	}
	return out.map(({ lat, lon, ele }) => ({ lat, lon, ele }));
}

/** A spot worth a look before riding, and the stretch an edit of it would take. */
export type Check = {
	kind: 'back' | 'steep';
	at: number;
	span: Span;
	pct: number;
};

/** A road is held to −15 … +20 % (profile.ts): at those, a height jumped, or it is very steep indeed. */
const STEEP = { up: 18, down: -14 };
/** What goes up in a jump comes down beside it: the other flank, this steep and this near, is part of it. */
const FLANK = { pct: 7, m: 120 };
/** Two passes this near each other are one road, there and back. */
const BACK_M = 15;
/** A way there and back longer than this, both ways together, was meant. */
const BACK_MOST_M = 1500;
/** And shorter than this it is a few metres of turning. */
const BACK_LEAST_M = 60;

/**
 * Where a recorded route most often went wrong: a wrong turn ridden back out
 * of, and a height that jumped (a bridge, a tunnel, a barometer in a gust).
 */
export function checksOf(track: Track, road: Road): Check[] {
	const out: Check[] = [];
	const step = roadStep(road);
	const pctAt = (i: number) =>
		((road.heights[i] - road.heights[i - 1]) / step) * 100;
	for (let i = 1; i < road.heights.length; i++) {
		const pct = pctAt(i);
		if (pct < STEEP.up && pct > STEEP.down) continue;
		const at = (i - 0.5) * step;
		const last = out.at(-1);
		if (last && at - last.span[1] < 100) {
			last.span[1] = at;
			if (Math.abs(pct) > Math.abs(last.pct)) [last.at, last.pct] = [at, pct];
		} else out.push({ kind: 'steep', at, pct, span: [at, at] });
	}
	for (const c of out) {
		for (const [end, way] of [
			[0, -1],
			[1, 1],
		] as const) {
			let edge = c.span[end];
			for (
				let i = Math.round(edge / step + 0.5) + way;
				i > 0 &&
				i < road.heights.length &&
				Math.abs((i - 0.5) * step - edge) <= FLANK.m;
				i += way
			)
				if (pctAt(i) * Math.sign(c.pct) <= -FLANK.pct) edge = (i - 0.5) * step;
			c.span[end] = Math.min(road.length, Math.max(0, edge + way * 60));
		}
	}
	// The tip of a way there and back: the same road either side of it.
	const n = track.at.length;
	const back = (i: number) => {
		let d = 0;
		while (
			i - d - 1 >= 0 &&
			i + d + 1 < n &&
			Math.hypot(
				track.x[i - d - 1] - track.x[i + d + 1],
				track.z[i - d - 1] - track.z[i + d + 1],
			) < BACK_M
		)
			d++;
		return track.at[i + d] - track.at[i - d];
	};
	for (let i = 1; i < n - 1; i++) {
		if (back(i) < BACK_LEAST_M) continue;
		// The tip is where it runs back furthest, among its neighbours.
		let tip = i;
		let long = back(i);
		for (; i + 1 < n && back(i + 1) >= BACK_LEAST_M; i++)
			if (back(i + 1) > long) [tip, long] = [i + 1, back(i + 1)];
		const span: Span = [track.at[tip] - long / 2, track.at[tip] + long / 2];
		// One that runs to an end of the route is how it was meant to go.
		if (long <= BACK_MOST_M && span[0] > 1 && span[1] < road.length - 1)
			out.push({ kind: 'back', at: track.at[tip], span, pct: 0 });
	}
	return out.sort((a, b) => a.at - b.at);
}
