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
/** Metres to a pixel past which a house is a speck, and is left to the town's own colour. */
const HOUSES_MOST = 8;

const rgb = (hex: string): [number, number, number] => {
	const n = parseInt(hex.trim().slice(1), 16);
	return [n >> 16, (n >> 8) & 255, n & 255];
};

/** Blocks a side of one picture of the ground. */
const TILE = 8;
/** And the most of them kept painted: past that they are painted again as they are looked at. */
const TILES_MOST = 80;
/** Metres to a pixel past which the fine ground tells nothing the coarse one does not. */
const NEAR_MOST = 25;

/**
 * A sheet of the ground in square pictures, a pixel a cell, lit from the
 * north-west as a printed map is. Each is painted the first time it is looked
 * at: a long route's whole land in one is more than a phone holds.
 */
function groundOf(s: Sheet, css: Css) {
	const tiles = new Map<number, [i: number, j: number, b: number][]>();
	for (const [key, b] of s.blocks) {
		const [i, j] = blockOf(key);
		const [ti, tj] = [Math.floor(i / TILE), Math.floor(j / TILE)];
		const at = blockKey(ti, tj);
		const list = tiles.get(at) ?? [];
		list.push([i - ti * TILE, j - tj * TILE, b]);
		tiles.set(at, list);
	}
	const colours = Object.values(LAID).map((c) => rgb(css(COVER[c])));
	const row = s.h + 1;
	/** Lattice steps a cell, and metres a lattice step. */
	const fine = s.h / s.c;
	const step = s.side / s.h;
	const cells = TILE * s.c;
	const wide = TILE * s.side;
	function paint(blocks: [number, number, number][]) {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = cells;
		const ctx = canvas.getContext('2d')!;
		const pixels = ctx.createImageData(cells, cells);
		for (const [i, j, b] of blocks) {
			const covers = b * s.c * s.c;
			const heights = b * row * row;
			for (let cz = 0; cz < s.c; cz++)
				for (let cx = 0; cx < s.c; cx++) {
					const cover = s.covers[covers + cz * s.c + cx];
					// Never the last step: with no block beside this one it lies flat.
					const o =
						heights +
						Math.min(Math.floor(cz * fine), s.h - 2) * row +
						Math.min(Math.floor(cx * fine), s.h - 2);
					const east = (s.heights[o + 1] - s.heights[o]) / step;
					const south = (s.heights[o + row] - s.heights[o]) / step;
					// Water lies level, whatever its bed.
					const lit =
						cover === LAID.water
							? 1
							: 1 + Math.max(-0.22, Math.min(0.14, (east + south) * 0.4));
					const p = 4 * ((j * s.c + cz) * cells + i * s.c + cx);
					for (let k = 0; k < 3; k++)
						pixels.data[p + k] = colours[cover][k] * lit;
					pixels.data[p + 3] = 255;
				}
		}
		ctx.putImageData(pixels, 0, 0);
		return canvas;
	}
	const painted = new Map<number, HTMLCanvasElement>();
	return (ctx: CanvasRenderingContext2D, box: MapBox, k: number) => {
		if (painted.size > TILES_MOST) painted.clear();
		for (const [key, blocks] of tiles) {
			const [ti, tj] = blockOf(key);
			const [x, z] = [ti * wide - box.x, tj * wide - box.z];
			if (x > box.w || z > box.h || x + wide < 0 || z + wide < 0) continue;
			let canvas = painted.get(key);
			if (!canvas) painted.set(key, (canvas = paint(blocks)));
			// On whole pixels, so no seam shows between two.
			const [x0, z0] = [Math.round(x * k), Math.round(z * k)];
			ctx.drawImage(
				canvas,
				x0,
				z0,
				Math.round((x + wide) * k) - x0,
				Math.round((z + wide) * k) - z0,
			);
		}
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
	const [far, near] = [groundOf(place.far, css), groundOf(place.near, css)];
	const hatch = hatched(css);
	const lakes = new Path2D();
	for (const lake of place.lakes)
		for (const shore of [lake.shore, ...lake.islands]) {
			trace(lakes, shore);
			lakes.closePath();
		}
	/** Rivers and streams by their width, whole metres. */
	const runs = new Map<number, Path2D>();
	for (const run of place.runs)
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
		ctx.fill(lakes, 'evenodd');
		for (const [wide, path] of runs) {
			// A stream is a hair on a map of the whole route, and only its rivers show.
			if (px > 12 && wide < 8) continue;
			ctx.lineWidth = Math.max(wide, px);
			ctx.stroke(path);
		}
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
