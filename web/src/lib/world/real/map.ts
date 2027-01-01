/**
 * A real place from above, as the map under a route: the land by what grows
 * on it and how it lies, the water, the streets by their size and the houses,
 * in the colours the 3D world paints them (docs/spec/world.md "Real
 * scenery"). Drawn on a canvas, north up, in the place's own metres. Ground
 * the server keeps to itself, round a route's two ends, is hatched: it is
 * kept back, not missing.
 */
import type { MapBox } from '../land-map';
import {
	blockKey,
	blockOf,
	depthIn,
	LAID,
	STREET,
	type RealPlace,
	type Sheet,
} from './data';
import { lineAt, ownerM } from './scene';

/** A colour token's value, without its dashes: `world-px-water`. */
type Css = (token: string) => string;

const COVER: Record<number, string> = {
	[LAID.none]: 'world-px-biome-meadow',
	[LAID.forest]: 'world-px-biome-forest',
	[LAID.meadow]: 'world-px-biome-meadow',
	[LAID.fields]: 'world-px-biome-dry',
	[LAID.town]: 'world-px-road-shoulder',
	[LAID.bog]: 'world-px-biome-moor',
	[LAID.rock]: 'world-px-biome-rock',
	[LAID.scree]: 'world-px-biome-rock',
	[LAID.sand]: 'world-px-biome-dry',
	[LAID.water]: 'world-px-water',
	[LAID.ice]: 'world-px-biome-snow',
	[LAID.scrub]: 'world-px-biome-alpine',
};

/** A street's width in pixels, and how many metres a pixel may be before the street is left out: a whole route's map has the main roads alone. */
const STREETS: [kind: number, px: number, most: number][] = [
	[STREET.track, 1, 6],
	[STREET.lane, 1.6, 7],
	[STREET.street, 2.4, 12],
	[STREET.main, 3.4, Infinity],
	[STREET.motorway, 4.6, Infinity],
];
/** Metres to a pixel past which an airfield is its runway alone. */
const STRIPS_MOST = 12;
/** Metres to a pixel past which a house is a speck, and is left to the town's own colour. */
const HOUSES_MOST = 8;

const rgb = (hex: string): [number, number, number] => {
	const n = parseInt(hex.trim().slice(1), 16);
	return [n >> 16, (n >> 8) & 255, n & 255];
};

/** Blocks a side of one picture of the ground. */
const TILE = 8;
/** And the most of them kept painted past what is looked at. */
const TILES_MOST = 80;
/** Metres to a pixel past which the fine ground tells nothing the coarse one does not. */
const NEAR_MOST = 25;

/** Cells of its neighbours round a picture, so that two blend into each other as their own cells do. */
const RIM = 2;
/** Metres in from the fine ground's edge over which it takes over from the coarse. */
const SOFT_M = 160;

/**
 * A sheet of the ground in square pictures, lit from the north-west as a printed
 * map is, a cell as many pixels across as it is drawn, up to `most`. Each is
 * painted the first time it is looked at: a long route's whole land in one is
 * more than a phone holds. Water is left out, the land beside it running on under it: its own shapes lie over
 * this, and a river's cells would stand out from under it as steps.
 */
function groundOf(
	s: Sheet,
	css: Css,
	{ soft = false, most = 1 }: { soft?: boolean; most?: number },
) {
	const tiles = new Set<number>();
	for (const key of s.blocks.keys()) {
		const [i, j] = blockOf(key);
		tiles.add(blockKey(Math.floor(i / TILE), Math.floor(j / TILE)));
	}
	/** Blocks with ground all round them, which no edge comes near. */
	const inner = new Set<number>();
	for (const key of s.blocks.keys()) {
		const [i, j] = blockOf(key);
		let round = 0;
		for (let d = 0; d < 9; d++)
			if (s.blocks.has(blockKey(i + (d % 3) - 1, j + Math.floor(d / 3) - 1)))
				round++;
		if (round === 9) inner.add(key);
	}
	const colours = Object.values(LAID).map((c) => rgb(css(COVER[c])));
	const row = s.h + 1;
	/** Lattice steps a cell, and metres a lattice step. */
	const fine = s.h / s.c;
	const step = s.side / s.h;
	const cells = TILE * s.c;
	const wide = TILE * s.side;
	/** What grows on a cell by its place in the whole sheet, and how the sun lies on it; -1 where the sheet has none. */
	function cell(x: number, z: number): [cover: number, lit: number] {
		const [i, j] = [Math.floor(x / s.c), Math.floor(z / s.c)];
		const b = s.blocks.get(blockKey(i, j));
		if (b === undefined) return [-1, 0];
		const [cx, cz] = [x - i * s.c, z - j * s.c];
		const covers = (b * s.c + cz) * s.c;
		let cover = s.covers[covers + cx];
		for (let d = 1; cover === LAID.water && d < s.c; d++)
			for (const c of [cx - d, cx + d])
				if (c >= 0 && c < s.c && s.covers[covers + c] !== LAID.water)
					cover = s.covers[covers + c];
		// Never the last step: with no block beside this one it lies flat.
		const o =
			b * row * row +
			Math.min(Math.floor(cz * fine), s.h - 2) * row +
			Math.min(Math.floor(cx * fine), s.h - 2);
		const east = (s.heights[o + 1] - s.heights[o]) / step;
		const south = (s.heights[o + row] - s.heights[o]) / step;
		return [
			cover === LAID.water ? LAID.none : cover,
			1 + Math.max(-0.22, Math.min(0.14, (east + south) * 0.4)),
		];
	}
	/** Metres a cell. */
	const cellM = s.side / s.c;
	const size = cells + 2 * RIM;
	function paint(ti: number, tj: number, sub: number) {
		const across = size * sub;
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = across;
		const ctx = canvas.getContext('2d')!;
		const pixels = ctx.createImageData(across, across);
		const [x0, z0] = [ti * cells - RIM, tj * cells - RIM];
		const covers = new Int8Array(size * size);
		const lits = new Float32Array(size * size);
		for (let k = 0; k < size * size; k++)
			[covers[k], lits[k]] = cell(x0 + (k % size), z0 + Math.floor(k / size));
		const weight = new Float32Array(colours.length);
		for (let p = 0; p < across * across; p++) {
			const u = ((p % across) + 0.5) / sub;
			const v = (Math.floor(p / across) + 0.5) / sub;
			const own = Math.floor(v) * size + Math.floor(u);
			let cover = covers[own];
			let lit = lits[own];
			if (cover < 0) continue;
			if (sub > 1) {
				// Between cells, the one most of what is round it has: a wood's edge runs on over them and not in steps.
				const i = Math.min(Math.max(Math.floor(u - 0.5), 0), size - 2);
				const j = Math.min(Math.max(Math.floor(v - 0.5), 0), size - 2);
				const s1 = u - 0.5 - i;
				const t1 = v - 0.5 - j;
				const k0 = j * size + i;
				const k1 = k0 + size;
				if (
					covers[k0] === cover &&
					covers[k0 + 1] === cover &&
					covers[k1] === cover &&
					covers[k1 + 1] === cover
				)
					lit =
						(lits[k0] * (1 - s1) + lits[k0 + 1] * s1) * (1 - t1) +
						(lits[k1] * (1 - s1) + lits[k1 + 1] * s1) * t1;
				else {
					weight.fill(0);
					lit = 0;
					let all = 0;
					for (let c = 0; c < 4; c++) {
						const k = (c >> 1 ? k1 : k0) + (c & 1);
						if (covers[k] < 0) continue;
						const w = (c & 1 ? s1 : 1 - s1) * (c >> 1 ? t1 : 1 - t1);
						lit += lits[k] * w;
						all += w;
						if ((weight[covers[k]] += w) > weight[cover]) cover = covers[k];
					}
					lit /= all;
				}
			}
			for (let k = 0; k < 3; k++)
				pixels.data[4 * p + k] = colours[cover][k] * lit;
			pixels.data[4 * p + 3] = 255;
			if (!soft) continue;
			const [x, z] = [(x0 + u) * cellM, (z0 + v) * cellM];
			if (!inner.has(blockKey(Math.floor(x / s.side), Math.floor(z / s.side))))
				pixels.data[4 * p + 3] *= depthIn(s, x, z, SOFT_M) / SOFT_M;
		}
		ctx.putImageData(pixels, 0, 0);
		return canvas;
	}
	const painted = new Map<number, { canvas: HTMLCanvasElement; sub: number }>();
	return (ctx: CanvasRenderingContext2D, box: MapBox, k: number) => {
		const sub = Math.min(most, Math.max(1, Math.ceil(cellM * k)));
		const seen = new Set<number>();
		for (const key of tiles) {
			const [ti, tj] = blockOf(key);
			const [x, z] = [ti * wide - box.x, tj * wide - box.z];
			if (x > box.w || z > box.h || x + wide < 0 || z + wide < 0) continue;
			seen.add(key);
			let tile = painted.get(key);
			if (!tile || tile.sub < sub)
				painted.set(key, (tile = { canvas: paint(ti, tj, sub), sub }));
			// Cut on whole pixels, so no seam shows between two.
			const [x0, z0] = [Math.round(x * k), Math.round(z * k)];
			ctx.save();
			ctx.beginPath();
			ctx.rect(
				x0,
				z0,
				Math.round((x + wide) * k) - x0,
				Math.round((z + wide) * k) - z0,
			);
			ctx.clip();
			const rim = (RIM * s.side) / s.c;
			const edge = (wide + 2 * rim) * k;
			ctx.drawImage(tile.canvas, (x - rim) * k, (z - rim) * k, edge, edge);
			ctx.restore();
		}
		if (painted.size > TILES_MOST)
			for (const key of painted.keys()) if (!seen.has(key)) painted.delete(key);
	};
}

/** Ground kept back lies within this of an end of the line told: a zoom-15 square, 1,000 m, a far block, and the 1,000 m a crew's road stops short. */
const KEPT_M = 5000;
const HATCH_PX = 14;
function hatched(css: Css) {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = HATCH_PX;
	const ctx = canvas.getContext('2d')!;
	ctx.strokeStyle = css('world-px-biome-forest');
	ctx.globalAlpha = 0.6;
	ctx.lineWidth = 2;
	for (const x of [-HATCH_PX, 0, HATCH_PX]) {
		ctx.moveTo(x, HATCH_PX);
		ctx.lineTo(x + HATCH_PX, 0);
	}
	ctx.stroke();
	return canvas;
}

const trace = (path: Path2D, line: [number, number][]) =>
	line.forEach(([x, z], k) => (k ? path.lineTo(x, z) : path.moveTo(x, z)));

/**
 * What draws one place: its layers made once, then any part of it, `k` pixels
 * to the metre, onto a canvas of `box`'s shape.
 */
export function mapPainter(place: RealPlace, css: Css) {
	const far = groundOf(place.far, css, { most: 3 });
	const near = groundOf(place.near, css, { soft: true });
	const hatch = hatched(css);
	// Each its own: the near half of a lake lies over its far shape.
	const lakes = [...place.distantLakes, ...place.lakes].map((lake) => {
		const path = new Path2D();
		for (const shore of [lake.shore, ...lake.islands]) {
			trace(path, shore);
			path.closePath();
		}
		return path;
	});
	/** Rivers and streams by their width, whole metres. */
	const runs = new Map<number, Path2D>();
	for (const run of [...place.distantRuns, ...place.runs])
		for (let k = 1; k < run.course.length; k++) {
			const wide = Math.max(1, Math.round(run.wide[k] ?? run.wide[0] ?? 1));
			let path = runs.get(wide);
			if (!path) runs.set(wide, (path = new Path2D()));
			trace(path, [run.course[k - 1], run.course[k]]);
		}
	const streets = new Map<number, Path2D>();
	for (const s of [...place.streets, ...place.distant]) {
		let path = streets.get(s.kind);
		if (!path) streets.set(s.kind, (path = new Path2D()));
		trace(path, s.line);
	}
	const strips = place.strips.map(({ kind, wide, line }) => {
		const path = new Path2D();
		trace(path, line);
		return { kind, wide, path };
	});
	const houses = new Path2D();
	for (const o of place.houses) {
		const [c, s] = [Math.cos(o.turn) / 2, Math.sin(o.turn) / 2];
		const [lx, lz, wx, wz] = [c * o.long, s * o.long, -s * o.wide, c * o.wide];
		houses.moveTo(o.x + lx + wx, o.z + lz + wz);
		houses.lineTo(o.x + lx - wx, o.z + lz - wz);
		houses.lineTo(o.x - lx - wx, o.z - lz - wz);
		houses.lineTo(o.x - lx + wx, o.z - lz + wz);
		houses.closePath();
	}
	return (ctx: CanvasRenderingContext2D, box: MapBox, k: number) => {
		const px = 1 / k;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.fillStyle = css(COVER[LAID.none]);
		ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
		// Only round the two ends is anything kept back: past what the server
		// sends of a long route's land, the map just stops.
		ctx.save();
		ctx.beginPath();
		for (const [x, z] of [place.line[0], place.line[place.line.length - 1]]) {
			const [cx, cz] = [(x - box.x) * k, (z - box.z) * k];
			ctx.moveTo(cx + KEPT_M * k, cz);
			ctx.arc(cx, cz, KEPT_M * k, 0, 2 * Math.PI);
		}
		ctx.clip();
		// The hatch lies still on the land, whichever part of it is drawn.
		ctx.setTransform(
			1,
			0,
			0,
			1,
			-((box.x * k) % HATCH_PX),
			-((box.z * k) % HATCH_PX),
		);
		ctx.fillStyle = ctx.createPattern(hatch, 'repeat')!;
		ctx.fillRect(
			-HATCH_PX,
			-HATCH_PX,
			ctx.canvas.width + 3 * HATCH_PX,
			ctx.canvas.height + 3 * HATCH_PX,
		);
		ctx.restore();
		ctx.imageSmoothingQuality = 'high';
		far(ctx, box, k);
		if (px <= NEAR_MOST) near(ctx, box, k);
		ctx.setTransform(k, 0, 0, k, -box.x * k, -box.z * k);
		ctx.lineJoin = ctx.lineCap = 'round';
		ctx.fillStyle = ctx.strokeStyle = css('world-px-water');
		for (const lake of lakes) ctx.fill(lake, 'evenodd');
		for (const [wide, path] of runs) {
			// A stream is a hair on a map of the whole route, and only its rivers and canals show, 6 m wide at the least (place.go `halves`).
			if (px > 12 && wide < 6) continue;
			ctx.lineWidth = Math.max(wide, px);
			ctx.stroke(path);
		}
		// Runways as wide as they are, two pixels at the least; butt ends, as they are painted.
		ctx.lineCap = 'butt';
		for (const edge of [2, 0])
			for (const { kind, wide, path } of strips) {
				if (kind === STREET.taxiway && px > STRIPS_MOST) continue;
				ctx.strokeStyle = css(edge ? 'world-px-road-line' : 'world-px-ridge');
				ctx.lineWidth =
					Math.max(wide, (kind === STREET.runway ? 3 : 1) * px) + edge * px;
				ctx.stroke(path);
			}
		ctx.lineCap = 'round';
		// Every street's edge under every street's own, so a crossing is open.
		const drawn = STREETS.flatMap(([kind, wide, most]) => {
			const path = streets.get(kind);
			return path && px <= most
				? [{ kind, path, wide: wide * Math.min(1.6, Math.max(0.55, 4 * k)) }]
				: [];
		});
		ctx.strokeStyle = css('world-px-ridge');
		ctx.globalAlpha = 0.55;
		for (const { kind, path, wide } of drawn)
			if (kind !== STREET.track) {
				ctx.lineWidth = (wide + 1.6) * px;
				ctx.stroke(path);
			}
		ctx.globalAlpha = 1;
		for (const { kind, path, wide } of drawn) {
			ctx.strokeStyle = css(
				kind === STREET.track ? 'world-px-road-shoulder' : 'world-px-road-line',
			);
			ctx.lineWidth = wide * px;
			ctx.stroke(path);
		}
		if (px <= HOUSES_MOST) {
			ctx.fillStyle = css('world-px-prop-roof');
			ctx.fill(houses);
		}
	};
}

/** The line a road takes through its place, a point every `step` metres from metre `a` to `b`. */
export function lineOn(
	place: RealPlace,
	turned: boolean | undefined,
	a: number,
	b: number,
	step: number,
): [x: number, z: number][] {
	const n = Math.max(1, Math.ceil((b - a) / step));
	return Array.from({ length: n + 1 }, (_, i) =>
		lineAt(place, ownerM(place, a + ((b - a) * i) / n, turned)),
	);
}
