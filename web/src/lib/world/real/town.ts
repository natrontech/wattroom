/**
 * What is built along a real road, as the world stands it (docs/spec/
 * world.md "Real scenery"): the map's houses, each on the drawn ground and
 * off the road ridden, and where nothing else may stand for them and for the
 * map's streets. Three-free; houses.ts and streets.ts draw it.
 *
 * Everything is found by where it lies, a tile's worth at a time, so a ride
 * pays for the ground around it and not for the route's 15,000 houses.
 */
import { tileOf } from '../props/tiles';
import { EXAG } from '../road-surface';
import type { Ground } from '../terrain/ground';
import { FORMATION } from '../terrain/road-profile';
import { STREET, type House, type RealPlace } from './data';
import type { Mouth } from './streets';

/** A house as it stands: where the map has it, or moved off the road, its floor at `base`. */
export type Stand = House & { base: number };

/** Metres a house keeps from the road's middle: its formation and a step. The map's road and its houses were drawn by different people, and ours is wider than most. */
const CLEAR_M = FORMATION + 0.8;
/** It is moved off the road this far at the most: one that stands farther into it is not drawn. */
const SHOVE_M = 4;
/** Metres between the points round a house its distance to the road is read at. */
const ROUND_M = 2.5;
/** The cells houses and streets are found by, metres a side. */
const CELL_M = 64;

/** How wide a street is drawn, metres, by its kind (data.ts STREET). */
export const STREET_W: Record<number, number> = {
	[STREET.motorway]: 11,
	[STREET.main]: 7,
	[STREET.street]: 5.5,
	[STREET.lane]: 3.6,
	[STREET.track]: 2.6,
};

/** Metres across a street: a runway's are its own. */
export const wideOf = (s: RealPlace['streets'][number]) =>
	s.wide ?? STREET_W[s.kind];

/** Metres past its edge nothing grows, by kind: an airfield's grass is mown, and nothing stands where a wing passes. */
const MOWN: Record<number, number> = {
	[STREET.runway]: 80,
	[STREET.taxiway]: 15,
};

const cellOf = (x: number, z: number) =>
	Math.floor(x / CELL_M) * 100_003 + Math.floor(z / CELL_M);

/** Files `k` under every cell a box touches. */
function file(
	cells: Map<number, number[]>,
	k: number,
	x0: number,
	z0: number,
	x1: number,
	z1: number,
) {
	for (let i = Math.floor(x0 / CELL_M); i <= Math.floor(x1 / CELL_M); i++)
		for (let j = Math.floor(z0 / CELL_M); j <= Math.floor(z1 / CELL_M); j++) {
			const key = i * 100_003 + j;
			const list = cells.get(key);
			if (list) list.push(k);
			else cells.set(key, [k]);
		}
}

/** Metres from (x, z) to a house's walls, 0 inside them. */
export function offHouse(h: House, x: number, z: number): number {
	const [c, s] = [Math.cos(h.turn), Math.sin(h.turn)];
	const along = Math.abs((x - h.x) * c + (z - h.z) * s) - h.long / 2;
	const across = Math.abs((z - h.z) * c - (x - h.x) * s) - h.wide / 2;
	return Math.hypot(Math.max(along, 0), Math.max(across, 0));
}

/** A house's four corners. */
export function corners(h: House): [number, number][] {
	const [c, s] = [Math.cos(h.turn) / 2, Math.sin(h.turn) / 2];
	return [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1],
	].map(([a, b]) => [
		h.x + a * h.long * c - b * h.wide * s,
		h.z + a * h.long * s + b * h.wide * c,
	]);
}

export function townOf(
	houses: readonly House[],
	/** The map's streets and where they meet the road ridden (streets.ts joined). */
	{ streets, mouths }: { streets: RealPlace['streets']; mouths: Mouth[] },
	ground: Pick<Ground, 'nearest' | 'lines'>,
	heightAt: (x: number, z: number) => number,
	waterAt: (x: number, z: number) => number | null,
) {
	const byTile = new Map<string, number[]>();
	const houseCells = new Map<number, number[]>();
	houses.forEach((h, k) => {
		const id = tileOf(h.x, h.z).join(':');
		const list = byTile.get(id);
		if (list) list.push(k);
		else byTile.set(id, [k]);
		const r = Math.hypot(h.long, h.wide) / 2 + SHOVE_M;
		file(houseCells, k, h.x - r, h.z - r, h.x + r, h.z + r);
	});
	/** Every street's segments: the street, and its point the segment starts at. */
	const segments: [street: number, from: number][] = [];
	const streetCells = new Map<number, number[]>();
	streets.forEach((s, k) => {
		for (let i = 0; i + 1 < s.line.length; i++) {
			const [a, b] = [s.line[i], s.line[i + 1]];
			const r = wideOf(s) / 2 + 1 + (MOWN[s.kind] ?? 6);
			file(
				streetCells,
				segments.push([k, i]) - 1,
				Math.min(a[0], b[0]) - r,
				Math.min(a[1], b[1]) - r,
				Math.max(a[0], b[0]) + r,
				Math.max(a[1], b[1]) + r,
			);
		}
	});

	const line = ground.lines[0];
	/** Metres from (x, z) to the road ridden, where it runs in the open: over a tunnel a house stands as it likes. */
	const offRoad = (x: number, z: number) => {
		const hit = ground.nearest(x, z, 2);
		return hit && !line.bore?.[hit.i] ? hit.d : Infinity;
	};
	/** A house off the road: where it stands if it is clear, moved out if it is a little in it, null where it is more. */
	function clear(h: House): House | null {
		const span = Math.hypot(h.long, h.wide) / 2;
		if (offRoad(h.x, h.z) > span + CLEAR_M) return h;
		let out = h;
		for (let tries = 0; tries < 4; tries++) {
			let near = Infinity;
			let at: [number, number] = [h.x, h.z];
			const c = corners(out);
			c.forEach((a, i) => {
				const b = c[(i + 1) % 4];
				const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / ROUND_M);
				for (let k = 0; k < n; k++) {
					const x = a[0] + ((b[0] - a[0]) * k) / n;
					const z = a[1] + ((b[1] - a[1]) * k) / n;
					const d = offRoad(x, z);
					if (d < near) [near, at] = [d, [x, z]];
				}
			});
			// Over the road with its walls either side of it.
			if (offRoad(out.x, out.z) < near) return null;
			if (near >= CLEAR_M) return out;
			const [x, z] = at;
			const ex = offRoad(x + 0.5, z) - offRoad(x - 0.5, z);
			const ez = offRoad(x, z + 0.5) - offRoad(x, z - 0.5);
			const len = Math.hypot(ex, ez);
			if (!(len > 0.2)) return null;
			const by = CLEAR_M - near + 0.05;
			out = { ...out, x: out.x + (ex / len) * by, z: out.z + (ez / len) * by };
			if (Math.hypot(out.x - h.x, out.z - h.z) > SHOVE_M) return null;
		}
		return null;
	}
	const cleared = new Map<number, House | null>();
	const houseOf = (k: number) => {
		let h = cleared.get(k);
		if (h === undefined) cleared.set(k, (h = clear(houses[k])));
		return h;
	};

	return {
		streets,
		mouths,
		/** Of the ground under it: the road's nearest point, and its one line (terrain/lines.ts). */
		nearest: ground.nearest,
		road: line,
		/** The houses of tile (ti, tj), each standing on the drawn ground. */
		houses(ti: number, tj: number): Stand[] {
			const out: Stand[] = [];
			for (const k of byTile.get(`${ti}:${tj}`) ?? []) {
				const h = houseOf(k);
				if (!h) continue;
				const round = corners(h);
				// A boathouse's gable may stand in the lake; a house over water, a roofed bridge, may not.
				const wet = round.filter(([x, z]) => waterAt(x, z) !== null).length;
				if (wet > 1 || waterAt(h.x, h.z) !== null) continue;
				const at = round.map(([x, z]) => heightAt(x, z));
				const low = Math.min(...at);
				// The ground is drawn steeper than it is, a house as high as it is.
				const high = h.high / EXAG;
				// Half in the hill and half out of it, as a house on a slope is built: its walls reach as far into the ground as its eaves stand over it (houses.ts), and the ground never to its upper windows.
				const mid = (low + Math.max(...at)) / 2;
				const base = Math.min(
					Math.max(mid, Math.max(...at) - 0.45 * high),
					low + 0.95 * high,
				);
				out.push({ ...h, base });
			}
			return out;
		},
		/** Whether something reaching `reach` metres round (x, z) would stand in a house or on a street: a tree keeps its trunk off the street and its crown off the wall. `flies`: a parked plane, which may stand on an airfield's mown grass. */
		blocks(x: number, z: number, reach: number, flies = false): boolean {
			const key = cellOf(x, z);
			for (const k of houseCells.get(key) ?? []) {
				const h = houseOf(k);
				if (h && offHouse(h, x, z) < 0.5 + 0.8 * reach) return true;
			}
			for (const k of streetCells.get(key) ?? []) {
				const [s, i] = segments[k];
				const { line, kind } = streets[s];
				const edge = wideOf(streets[s]) / 2;
				const [a, b] = [line[i], line[i + 1]];
				const [ex, ez] = [b[0] - a[0], b[1] - a[1]];
				const t = Math.min(
					1,
					Math.max(
						0,
						((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1),
					),
				);
				if (
					Math.hypot(a[0] + ex * t - x, a[1] + ez * t - z) <
					edge + (flies ? reach : Math.min(1, reach) + (MOWN[kind] ?? 0))
				)
					return true;
			}
			return false;
		},
	};
}

export type Town = ReturnType<typeof townOf>;
