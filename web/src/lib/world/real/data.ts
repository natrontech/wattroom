/**
 * What stands along a real road, as the server sends it (docs/spec/world.md
 * "Real scenery"; server/internal/geo/encode.go writes it): the line the map
 * has the road on, and round it the ground, what grows there, the water, the
 * streets and the houses. Metres east and south of the place's own middle,
 * never a coordinate. Three-free and DOM-free: the ground's worker reads the
 * same bytes.
 */
export type Line = [x: number, z: number][];

/** What the map lays over the ground, a byte a cell (server/internal/geo/raster.go). */
export const LAID = {
	none: 0,
	forest: 1,
	meadow: 2,
	fields: 3,
	town: 4,
	bog: 5,
	rock: 6,
	scree: 7,
	sand: 8,
	water: 9,
	ice: 10,
	scrub: 11,
} as const;

/** A street by its size (server/internal/geo/match.go). */
export const STREET = {
	motorway: 1,
	main: 2,
	street: 3,
	lane: 4,
	track: 5,
	/** An airfield's, which the server tells apart from streets. */
	runway: 6,
	taxiway: 7,
} as const;

/** A building by what it looks to be (server/internal/geo/houses.go). */
export const HOUSE_KINDS = [
	'shed',
	'house',
	'barn',
	'flats',
	'hall',
	'church',
] as const;
export type HouseKind = (typeof HOUSE_KINDS)[number];

export type House = {
	x: number;
	z: number;
	/** Metres along its ridge and across it, and up to its eaves. */
	long: number;
	wide: number;
	high: number;
	/** The way its ridge runs, radians from east to south. */
	turn: number;
	kind: HouseKind;
};

/** One resolution of the ground, in square blocks: heights on a lattice, each block with its east and south neighbours' first row, and covers. */
export type Sheet = {
	side: number;
	/** Heights and covers a block's edge. */
	h: number;
	c: number;
	/** Each block's place in the two arrays, by blockKey. */
	blocks: Map<number, number>;
	/** (h + 1)² a block. */
	heights: Float32Array;
	/** c² a block. */
	covers: Uint8Array;
};

export type RealPlace = {
	/** The bytes themselves, for the worker. */
	raw: ArrayBuffer;
	/** The owner's whole road's length, and the metre of it the line starts at. */
	length: number;
	fromM: number;
	/** The reader's own road: the metre of the owner's it starts at, and its length. */
	startM: number;
	roadM: number;
	/** The height this reader's heights count from: everything here already does. */
	datum: number;
	/** How much higher a loop's barometer came home than it left: the ground is fitted to heights with that spread along the road (road-route.ts). */
	driftM: number;
	loop: boolean;
	stepM: number;
	line: Line;
	bridges: [from: number, to: number][];
	tunnels: [from: number, to: number][];
	lakes: { level: number; shore: Line; islands: Line[] }[];
	runs: { course: Line; wide: number[]; levels?: number[] }[];
	/** `wide`: metres, where the kind does not say it (town.ts STREET_W). */
	streets: { kind: number; bridge: boolean; line: Line; wide?: number }[];
	/** Main roads farther off than the streets, and the water farther off than the lakes and runs, which the map draws and the world does not. */
	distant: { kind: number; line: Line }[];
	distantRuns: { course: Line; wide: number[] }[];
	distantLakes: { shore: Line; islands: Line[] }[];
	/** Runways and taxiways, and the airfields they belong to. */
	strips: { kind: number; wide: number; line: Line }[];
	airfields: { name: string; x: number; z: number }[];
	villages: { name: string; x: number; z: number }[];
	near: Sheet;
	far: Sheet;
	houses: House[];
};

/** The form this reads: another is one a newer server writes. */
const VERSION = 1;

/** Metres a taxiway is wide at the most (server/internal/geo/place.go taxiwayM). */
const TAXIWAY_MOST = 15;

const SPAN = 1 << 15;
/** A block's or a cell's key, by its index from the place's middle. */
export const blockKey = (i: number, j: number) => (i + SPAN) * 2 * SPAN + j;
/** And back. */
export const blockOf = (key: number): [i: number, j: number] => {
	const i = Math.floor((key + SPAN) / (2 * SPAN));
	return [i - SPAN, key - i * 2 * SPAN];
};

type Head = {
	v: number;
	lengthM: number;
	startM: number;
	roadM: number;
	datumM: number;
	driftM: number;
	loop: boolean;
	fromM: number;
	stepM: number;
	line: number[];
	bridges: [number, number][];
	tunnels: [number, number][];
	lakes: { level: number; shore: number[]; islands?: number[][] }[];
	runs: { course: number[]; wide: number[]; levels?: number[] }[];
	streets: { class: number; bridge?: boolean; line: number[] }[];
	/** Absent from a server older than the map, and the next four from one older than its airfields. */
	distant?: { class: number; line: number[] }[];
	distantRuns?: { course: number[]; wide: number[] }[];
	distantLakes?: { shore: number[]; islands?: number[][] }[];
	strips?: { wide: number; line: number[] }[];
	airfields?: { name: string; x: number; z: number }[];
	villages: { name: string; x: number; z: number }[];
	near: { side: number; h: number; c: number; blocks: number[] };
	far: { side: number; h: number; c: number; blocks: number[] };
	houses: number;
};

/** A line sent as steps of a decimetre. */
function lineOf(steps: number[]): Line {
	const out: Line = [];
	let x = 0;
	let z = 0;
	for (let k = 0; k + 1 < steps.length; k += 2) {
		x += steps[k];
		z += steps[k + 1];
		out.push([x / 10, z / 10]);
	}
	return out;
}

/** Reads a place; throws where the bytes are not one. */
export function readPlace(raw: ArrayBuffer): RealPlace {
	const size = new DataView(raw).getUint32(0, true);
	const head = JSON.parse(
		new TextDecoder().decode(new Uint8Array(raw, 4, size)),
	) as Head;
	if (head.v !== VERSION) throw new Error(`a place of form ${head.v}`);
	let at = 4 + size;
	const bytes = (n: number) => {
		const out = new Uint8Array(raw, at, n);
		at += n;
		return out;
	};
	const sheet = (s: Head['near']): Sheet => {
		const n = s.blocks.length / 2;
		const own = s.h * s.h;
		const low = bytes(n * own);
		const high = bytes(n * own);
		const blocks = new Map<number, number>();
		const row = s.h + 1;
		const heights = new Float32Array(n * row * row);
		const v = new Uint16Array(own);
		for (let b = 0; b < n; b++) {
			blocks.set(blockKey(s.blocks[2 * b], s.blocks[2 * b + 1]), b);
			for (let k = 0; k < own; k++) {
				// Each height less what its west, north and north-west neighbours foretold.
				const west = k % s.h > 0 ? v[k - 1] : 0;
				const north = k >= s.h ? v[k - s.h] : 0;
				const both = k % s.h > 0 && k >= s.h ? v[k - s.h - 1] : 0;
				v[k] =
					(low[b * own + k] | (high[b * own + k] << 8)) + west + north - both;
				heights[b * row * row + Math.floor(k / s.h) * row + (k % s.h)] =
					v[k] / 10 - 500 - head.datumM;
			}
		}
		// The row past a block's east and south edges: its neighbour's first, or its own last where there is none.
		for (let b = 0; b < n; b++) {
			const i = s.blocks[2 * b];
			const j = s.blocks[2 * b + 1];
			const o = b * row * row;
			const east = blocks.get(blockKey(i + 1, j));
			const south = blocks.get(blockKey(i, j + 1));
			const corner = blocks.get(blockKey(i + 1, j + 1));
			for (let k = 0; k < s.h; k++) {
				heights[o + k * row + s.h] =
					heights[
						east === undefined
							? o + k * row + s.h - 1
							: east * row * row + k * row
					];
				heights[o + s.h * row + k] =
					heights[
						south === undefined
							? o + (s.h - 1) * row + k
							: south * row * row + k
					];
			}
			heights[o + s.h * row + s.h] =
				corner === undefined
					? (heights[o + (s.h - 1) * row + s.h] +
							heights[o + s.h * row + s.h - 1]) /
						2
					: heights[corner * row * row];
		}
		return {
			side: s.side,
			h: s.h,
			c: s.c,
			blocks,
			heights,
			covers: bytes(n * s.c * s.c),
		};
	};
	const near = sheet(head.near);
	const far = sheet(head.far);
	const n = head.houses;
	// Whole numbers wherever they lie in the bytes: a typed array would need them aligned.
	const view = new DataView(raw);
	const along = () => {
		const out = new Float64Array(n);
		let sum = 0;
		for (let k = 0; k < n; k++) {
			sum += view.getInt32(at + 4 * k, true);
			out[k] = sum / 10;
		}
		at += 4 * n;
		return out;
	};
	const sizes = () => {
		const out = Float64Array.from(
			{ length: n },
			(_, k) => view.getUint16(at + 2 * k, true) / 10,
		);
		at += 2 * n;
		return out;
	};
	const [x, z] = [along(), along()];
	const [long, wide] = [sizes(), sizes()];
	const [turn, high, kind] = [bytes(n), bytes(n), bytes(n)];
	return {
		raw,
		length: head.lengthM,
		fromM: head.fromM,
		startM: head.startM,
		roadM: head.roadM,
		datum: head.datumM,
		driftM: head.driftM,
		loop: head.loop,
		stepM: head.stepM,
		line: lineOf(head.line),
		bridges: head.bridges,
		tunnels: head.tunnels,
		lakes: head.lakes.map((l) => ({
			level: l.level - head.datumM,
			shore: lineOf(l.shore),
			islands: (l.islands ?? []).map(lineOf),
		})),
		runs: head.runs.map((r) => ({
			course: lineOf(r.course),
			wide: r.wide,
			...(r.levels && { levels: r.levels.map((h) => h - head.datumM) }),
		})),
		streets: head.streets.map((s) => ({
			kind: s.class,
			bridge: !!s.bridge,
			line: lineOf(s.line),
		})),
		distant: (head.distant ?? []).map((s) => ({
			kind: s.class,
			line: lineOf(s.line),
		})),
		distantRuns: (head.distantRuns ?? []).map((r) => ({
			course: lineOf(r.course),
			wide: r.wide,
		})),
		distantLakes: (head.distantLakes ?? []).map((l) => ({
			shore: lineOf(l.shore),
			islands: (l.islands ?? []).map(lineOf),
		})),
		strips: (head.strips ?? []).map((s) => ({
			kind: s.wide > TAXIWAY_MOST ? STREET.runway : STREET.taxiway,
			wide: s.wide,
			line: lineOf(s.line),
		})),
		airfields: head.airfields ?? [],
		villages: head.villages,
		near,
		far,
		houses: Array.from({ length: n }, (_, k) => ({
			x: x[k],
			z: z[k],
			long: long[k],
			wide: wide[k],
			turn: (turn[k] / 256) * Math.PI,
			high: high[k] / 4,
			kind: HOUSE_KINDS[kind[k]] ?? 'house',
		})),
	};
}

/** The ground's height at (x, z), or null where the sheet holds none. */
export function heightOn(s: Sheet, x: number, z: number): number | null {
	const i = Math.floor(x / s.side);
	const j = Math.floor(z / s.side);
	const b = s.blocks.get(blockKey(i, j));
	if (b === undefined) return null;
	const row = s.h + 1;
	const u = (x / s.side - i) * s.h;
	const v = (z / s.side - j) * s.h;
	const p = Math.min(Math.floor(u), s.h - 1);
	const q = Math.min(Math.floor(v), s.h - 1);
	const o = b * row * row + q * row + p;
	const h = s.heights;
	const top = h[o] + (h[o + 1] - h[o]) * (u - p);
	const low = h[o + row] + (h[o + row + 1] - h[o + row]) * (u - p);
	return top + (low - top) * (v - q);
}

/** What the map lays at (x, z): LAID.none where the sheet holds nothing. */
export function laidOn(s: Sheet, x: number, z: number): number {
	const i = Math.floor(x / s.side);
	const j = Math.floor(z / s.side);
	const b = s.blocks.get(blockKey(i, j));
	if (b === undefined) return LAID.none;
	const p = Math.min(Math.floor((x / s.side - i) * s.c), s.c - 1);
	const q = Math.min(Math.floor((z / s.side - j) * s.c), s.c - 1);
	return s.covers[(b * s.c + q) * s.c + p];
}

/** Metres from (x, z) in to the nearest ground the sheet does not hold, `most` where that is farther; 0 outside it. */
export function depthIn(s: Sheet, x: number, z: number, most: number): number {
	const i = Math.floor(x / s.side);
	const j = Math.floor(z / s.side);
	if (!s.blocks.has(blockKey(i, j))) return 0;
	let best = most;
	const reach = Math.ceil(most / s.side);
	for (let b = j - reach; b <= j + reach; b++)
		for (let a = i - reach; a <= i + reach; a++) {
			const dx = Math.max(a * s.side - x, 0, x - (a + 1) * s.side);
			const dz = Math.max(b * s.side - z, 0, z - (b + 1) * s.side);
			if (dx >= best || dz >= best || s.blocks.has(blockKey(a, b))) continue;
			best = Math.min(best, Math.hypot(dx, dz));
		}
	return best;
}
