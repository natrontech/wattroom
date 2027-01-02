/**
 * A real place as the world's ground and dressing ask for it (docs/spec/
 * world.md "Real scenery"): the map's heights, woods, lakes and rivers as a
 * scene (designed.ts Layout), where the map shows them, easing into the
 * generator's country where it does not: round the route's two ends, and
 * past the last of its ground.
 */
import {
	boxOf,
	inside,
	linesOver,
	offBox,
	offLine,
	stream,
	streamCell,
	type Cover,
	type Layout,
	type Part,
	type Scene,
	type Spot,
	type Water,
} from '../designed';
import { smoothstep } from '../rand';
import {
	depthIn,
	heightOn,
	LAID,
	laidOn,
	readPlace,
	type Line,
	type RealPlace,
} from './data';
import { keepScene } from './registry';

/** Metres in from the last of the near ground over which it takes over: from the far ground under it, and from the generator's where there is none. */
const NEAR_EASE = { far: 150, none: 600 };
/** And over which the far ground does from the generator's. */
const FAR_EASE = 1200;
/** Metres past a lake's shore that ground the map does not show still keeps its water in. */
const KEEP_M = 90;
/** Metres a stream's water lies under its banks: the survey's ground has its bed in it already. */
const CUT_M = 0.7;
/** Where snow lies and trees stop: the high Alps' in summer. */
const CLIMATE = { snowline: 2900, treeline: 1950 };
/** The share of the near ground whose cover the map must name for the rest to be open meadow: below it the map is thin there, and the generator dresses what it leaves out. */
const MAPPED = 0.3;

const COVERS: Record<number, Cover | undefined> = {
	[LAID.forest]: 'forest',
	[LAID.meadow]: 'meadow',
	[LAID.fields]: 'fields',
	[LAID.town]: 'town',
	[LAID.bog]: 'moor',
	[LAID.rock]: 'rock',
	[LAID.scree]: 'scree',
	[LAID.sand]: 'gravel',
	[LAID.water]: 'water',
	[LAID.ice]: 'ice',
	[LAID.scrub]: 'scrub',
};

/** Metres of the owner's road a place's point `k` of the line lies at. */
const metreOf = (p: RealPlace, k: number) => p.fromM + k * p.stepM;

/** The line at a metre of the owner's road: past its two ends, straight on. */
export function lineAt(p: RealPlace, m: number): [number, number] {
	const at = (m - p.fromM) / p.stepM;
	const i = Math.min(Math.max(Math.floor(at), 0), p.line.length - 2);
	const [a, b] = [p.line[i], p.line[i + 1]];
	const t = at - i;
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** The metre of the owner's road a ride's metre `s` is, on a road ridden as it runs or `turned` round. */
export const ownerM = (p: RealPlace, s: number, turned = false) =>
	p.startM + (turned ? p.roadM - s : s);

/** A place as the scene its road is drawn in. */
export function layoutOf(p: RealPlace, turned = false): Layout {
	const { near, far } = p;
	const named = near.covers.reduce((n, c) => n + (c === LAID.none ? 0 : 1), 0);
	const open: Cover | null =
		named > near.covers.length * MAPPED ? 'meadow' : null;
	const lakes = p.lakes.map((l) => ({ ...l, box: boxOf(l.shore) }));
	const last = metreOf(p, p.line.length - 1);
	const onLine = (spans: RealPlace['bridges']) =>
		spans.filter(([a, b]) => a >= p.fromM && b <= last);
	/** Spans of the owner's road as spans of the one ridden. */
	const ridden = (spans: RealPlace['bridges']) =>
		onLine(spans)
			.map(([a, b]): [number, number] =>
				turned
					? [p.startM + p.roadM - b, p.startM + p.roadM - a]
					: [a - p.startM, b - p.startM],
			)
			.sort((a, b) => a[0] - b[0]);

	/** A lake's level where (x, z) lies in it. */
	const lakeAt = (x: number, z: number) => {
		for (const l of lakes)
			if (
				offBox(l.box, x, z) === 0 &&
				inside(l.shore, x, z) &&
				!l.islands.some((i) => inside(i, x, z))
			)
				return l.level;
		return null;
	};

	function shape(x: number, z: number, h: number): number {
		const wide = heightOn(far, x, z);
		const w =
			wide === null ? 0 : smoothstep(0, FAR_EASE, depthIn(far, x, z, FAR_EASE));
		const base = wide === null ? h : h + (wide - h) * w;
		const fine = heightOn(near, x, z);
		const ease = NEAR_EASE.none + (NEAR_EASE.far - NEAR_EASE.none) * w;
		const t =
			fine === null ? 0 : smoothstep(0, ease, depthIn(near, x, z, ease));
		const out = fine === null ? base : base + (fine - base) * t;
		if (t === 1) return out;
		// Where the near ground lets go beside a lake, its water still lies in land: never a sheet standing in the air over the generator's valley, nor one under its hill.
		for (const l of lakes) {
			if (offBox(l.box, x, z) > KEEP_M) continue;
			const off = offLine(l.shore, true, x, z);
			if (inside(l.shore, x, z))
				return Math.min(out, l.level - Math.min(4, 0.5 + 0.2 * off));
			if (off < KEEP_M)
				return Math.max(
					out,
					l.level +
						Math.min(0.5, 0.05 * off) -
						40 * smoothstep(30, KEEP_M, off),
				);
		}
		return out;
	}

	const coverAt = (x: number, z: number): Cover | null => {
		const fine = laidOn(near, x, z);
		// Near the road the water drawn is the water there is: a pond too small for it, and a cell that reaches past its lake's shore, was ground painted blue.
		if (fine === LAID.water && lakeAt(x, z) === null) return open;
		const laid = fine || laidOn(far, x, z);
		if (laid !== LAID.none) return COVERS[laid] ?? null;
		return heightOn(near, x, z) !== null || heightOn(far, x, z) !== null
			? open
			: null;
	};

	const still: Water[] = lakes.map((l) => ({
		level: l.level,
		outline: l.shore,
		bed: { slope: 0.3, deep: 12 },
		...(l.islands.length > 0 && { islands: l.islands }),
	}));
	const dry: Scene = {
		shape,
		waterAt: lakeAt,
		coverAt,
		climate: {
			snowline: CLIMATE.snowline - p.datum,
			treeline: CLIMATE.treeline - p.datum,
		},
		names: {
			passes: [],
			villages: [],
			hamlets: p.villages.map((v) => ({ ...v, built: true })),
		},
		galleries: [],
		tunnels: onLine(p.tunnels).map(([a, b]) => [
			lineAt(p, a),
			lineAt(p, b),
			'Tunnel',
		]),
		waters: still,
		carried: { bridges: ridden(p.bridges), tunnels: ridden(p.tunnels) },
		mappedAt: (x, z) => heightOn(near, x, z) !== null,
		real: p,
	};
	const laid = new Map<string, Scene>();
	return {
		...dry,
		laid(key, ground, roads = []) {
			const kept = laid.get(key);
			if (kept) return kept;
			const over = linesOver(roads.map((r) => ({ x: r.x, z: r.z, ele: r.h })));
			// Each river and stream on the land the ones before it cut, by the cells of the land it shapes: a spot asks only those that run by it.
			const cells = new Map<number, Part[]>();
			const waters: Water[] = [];
			const none: Part[] = [];
			const by = (x: number, z: number) => cells.get(streamCell(x, z)) ?? none;
			const wetAt = (x: number, z: number) => {
				const lake = lakeAt(x, z);
				if (lake !== null) return lake;
				for (const s of by(x, z)) {
					const level = s.waterAt!(x, z);
					if (level !== null) return level;
				}
				return null;
			};
			const cut = (x: number, z: number) => {
				let h = ground(x, z);
				for (const s of by(x, z)) h = s.shape(x, z, h, Infinity);
				return h;
			};
			for (const run of p.runs)
				for (const [a, b] of dryStretches(run.course, wetAt)) {
					const s = stream(
						{
							kind: 'stream',
							course: run.course.slice(a, b + 1) as Spot[],
							widths: run.wide.slice(a, b + 1),
							cut: CUT_M,
							springs: a === 0,
							...(run.levels && { levels: run.levels.slice(a, b + 1) }),
						},
						([x, z]) => [x, z],
						cut,
						wetAt,
						over,
					);
					if (!s) continue;
					waters.push(s.water!);
					for (const c of s.cells!) {
						const list = cells.get(c);
						if (list) list.push(s);
						else cells.set(c, [s]);
					}
				}
			const scene: Scene = {
				...dry,
				shape(x, z, h, d) {
					let out = shape(x, z, h);
					for (const s of by(x, z)) out = s.shape(x, z, out, d);
					return out;
				},
				waterAt: wetAt,
				coverAt(x, z) {
					// The map's own river, wider than the strip drawn for it here and there, is its bank.
					return laidOn(near, x, z) === LAID.water && by(x, z).length > 0
						? 'gravel'
						: coverAt(x, z);
				},
				waters: [...still, ...waters],
				channelAt: (x, z) => by(x, z).some((s) => s.channelAt!(x, z)),
			};
			if (laid.size >= 4) laid.clear();
			laid.set(key, scene);
			return scene;
		},
	};
}

/** The stretches of a course that run on land, each with its last point in the water it meets: a river the map draws on through a lake is the lake's there. */
export function dryStretches(
	course: Line,
	wetAt: (x: number, z: number) => number | null,
): [from: number, to: number][] {
	const out: [number, number][] = [];
	let from = -1;
	course.forEach(([x, z], i) => {
		if (wetAt(x, z) === null) {
			if (from < 0) from = i;
			return;
		}
		if (from >= 0 && i - from > 1) out.push([from, i]);
		from = -1;
	});
	if (from >= 0 && course.length - 1 - from > 1)
		out.push([from, course.length - 1]);
	return out;
}

let made = 0;
/** Keeps a place's scene for the world, under the id its route carries. */
export function keepPlace(p: RealPlace, turned: boolean): string {
	const id = `place:${++made}`;
	keepScene(id, layoutOf(p, turned));
	return id;
}

/** The ground worker's own copy of a place. */
export const keepBytes = (id: string, raw: ArrayBuffer) =>
	keepScene(id, layoutOf(readPlace(raw)));
