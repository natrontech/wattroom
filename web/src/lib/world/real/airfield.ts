/**
 * What says a strip of asphalt is a runway (docs/spec/world.md "Real
 * scenery"): light planes parked beside its taxiways and a windsock beside
 * it. Made up, as the trees are; the map has where the strips run.
 */
import * as THREE from 'three';
import type { Route } from '#lib/road/route.ts';
import { yOf } from '../road-surface';
import type { Pieces, WorksColors } from '../structures';
import type { World } from '../world';
import { STREET, type Line } from './data';
import { wideOf } from './town';

/** Metres between the spots beside a taxiway a plane may be parked at, how far off its edge, the share of them taken, the room one needs round it, and the most of them a place has. */
const PARKED = { every: 24, off: 9, share: 0.5, room: 6.5, most: 14 };
/** Metres off a runway's edge its windsock stands. */
const SOCK_OFF = 22;
/** Metres a windsock and a plane keep from the road ridden. */
const ROAD_M = 16;

type Spot = {
	x: number;
	z: number;
	/** The way it faces. */ way: [number, number];
};

/** A number 0–1 for a spot, the same on every screen. */
const shareOf = (x: number, z: number) =>
	((Math.imul(Math.round(x), 73856093) ^ Math.imul(Math.round(z), 19349663)) >>>
		0) /
	2 ** 32;

/** Points along a line every `step` metres, with the way it runs there. */
function* along(line: Line, step: number): Generator<Spot> {
	let left = step / 2;
	for (let i = 0; i + 1 < line.length; i++) {
		const [[ax, az], [bx, bz]] = [line[i], line[i + 1]];
		const long = Math.hypot(bx - ax, bz - az);
		if (!(long > 0)) continue;
		const way: [number, number] = [(bx - ax) / long, (bz - az) / long];
		for (; left < long; left += step)
			yield { x: ax + way[0] * left, z: az + way[1] * left, way };
		left -= long;
	}
}

/** Where a place's planes are parked and its windsocks stand: on level grass, off every street, house, water and the road. */
export function airfieldOf(
	world: Pick<World, 'town' | 'heightAt' | 'waterAt' | 'clearOf'>,
): { planes: Spot[]; socks: Spot[] } {
	const planes: Spot[] = [];
	const socks: Spot[] = [];
	const { town } = world;
	if (!town) return { planes, socks };
	const free = ({ x, z }: Spot, room: number) => {
		if (!world.clearOf(x, z, ROAD_M) || town.blocks(x, z, room, true))
			return false;
		const round = [
			[room, 0],
			[-room, 0],
			[0, room],
			[0, -room],
		].map(([a, b]) => [x + a, z + b] as const);
		if (round.some(([a, b]) => world.waterAt(a, b) !== null)) return false;
		const at = round.map(([a, b]) => world.heightAt(a, b));
		return Math.max(...at) - Math.min(...at) < 0.12 * room;
	};
	for (const s of town.streets) {
		if (s.kind === STREET.runway) {
			const long = s.line.reduce(
				(m, [x, z], i) =>
					i ? m + Math.hypot(x - s.line[i - 1][0], z - s.line[i - 1][1]) : 0,
				0,
			);
			// One a runway, a third of the way down it: nearer its end than its middle, where a pilot lands.
			const [, at] = along(s.line, (long * 2) / 9);
			for (const side of at ? [1, -1] : []) {
				const off = side * (wideOf(s) / 2 + SOCK_OFF);
				const spot = {
					x: at.x - at.way[1] * off,
					z: at.z + at.way[0] * off,
					way: at.way,
				};
				if (!free(spot, 2)) continue;
				socks.push(spot);
				break;
			}
		}
		if (s.kind !== STREET.taxiway) continue;
		for (const { x, z, way } of along(s.line, PARKED.every))
			for (const side of [1, -1]) {
				const off = side * (wideOf(s) / 2 + PARKED.off);
				const spot: Spot = {
					x: x - way[1] * off,
					z: z + way[0] * off,
					// Its nose to the taxiway.
					way: [way[1] * side, -way[0] * side],
				};
				if (
					planes.length < PARKED.most &&
					shareOf(spot.x, spot.z) < PARKED.share &&
					planes.every(
						(p) => Math.hypot(p.x - spot.x, p.z - spot.z) > 2 * PARKED.room,
					) &&
					free(spot, PARKED.room)
				)
					planes.push(spot);
			}
	}
	return { planes, socks };
}

/** Builds them into the road's works. */
export function airfield(
	out: Pieces,
	route: Route,
	world: World,
	colors: WorksColors,
) {
	const { planes, socks } = airfieldOf(world);
	const tone = (c: string) => new THREE.Color(c);
	const [white, band, dark, steel] = [
		colors.lamp,
		colors.band,
		colors.dark,
		colors.steel,
	].map(tone);
	planes.forEach((p, k) => {
		const b = out.at('airfield', k * 240);
		const y = yOf(route, world.heightAt(p.x, p.z));
		/** `u` left of its middle, `h` up and `a` ahead. */
		const at = (u: number, h: number, a: number) =>
			new THREE.Vector3(
				p.x + p.way[1] * u + p.way[0] * a,
				y + h,
				p.z - p.way[0] * u + p.way[1] * a,
			);
		const box = (
			[u0, u1]: readonly [number, number],
			[h0, h1]: readonly [number, number],
			[a0, a1]: readonly [number, number],
			t: THREE.Color,
		) => {
			const ring = (a: number) => [
				at(u0, h0, a),
				at(u0, h1, a),
				at(u1, h1, a),
				at(u1, h0, a),
			];
			b.skin(ring(a0), ring(a1), t);
			b.cap(ring(a0), t);
			b.cap(ring(a1), t);
		};
		// Its body, nose to tail: half as wide, from and to what height, how far ahead.
		const body = (
			[
				[0.28, 1.1, 1.6, 2.7],
				[0.5, 0.85, 1.75, 2.1],
				[0.56, 0.75, 1.85, 1.0],
				[0.56, 0.75, 1.85, -0.7],
				[0.14, 1.35, 1.75, -4.4],
			] as const
		).map(([w, lo, hi, a]) => [
			at(-w, lo, a),
			at(-w, hi, a),
			at(w, hi, a),
			at(w, lo, a),
		]);
		for (let i = 1; i < body.length; i++) b.skin(body[i - 1], body[i], white);
		b.cap(body[0], dark);
		b.cap(body[body.length - 1], white);
		// The cabin's glass, the wing on it, the tail; every other one's tips and fin in colour.
		const trim = k % 2 ? band : steel;
		box([-0.5, 0.5], [1.85, 2.3], [-0.5, 1.15], dark);
		box([-4.3, 4.3], [2.3, 2.48], [-0.45, 1.05], white);
		box([-5.3, -4.3], [2.3, 2.48], [-0.45, 1.05], trim);
		box([4.3, 5.3], [2.3, 2.48], [-0.45, 1.05], trim);
		box([-1.7, 1.7], [1.6, 1.72], [-4.5, -3.6], white);
		box([-0.07, 0.07], [1.6, 2.95], [-4.6, -3.7], trim);
		for (const [u, a] of [
			[-1, 0.2],
			[1, 0.2],
			[0, 2.1],
		] as const)
			box([u - 0.12, u + 0.12], [-0.1, 0.9], [a - 0.2, a + 0.2], dark);
	});
	for (const s of socks) {
		const b = out.at('airfield', 0);
		const y = yOf(route, world.heightAt(s.x, s.z));
		const ring = (r: number, h: number, a: number, upright: boolean) =>
			[
				[1, 1],
				[1, -1],
				[-1, -1],
				[-1, 1],
			].map(([u, v]) =>
				upright
					? new THREE.Vector3(s.x + u * r, y + h, s.z + v * r)
					: new THREE.Vector3(
							s.x + s.way[0] * a - s.way[1] * u * r,
							y + h + v * r,
							s.z + s.way[1] * a + s.way[0] * u * r,
						),
			);
		b.skin(ring(0.12, -1, 0, true), ring(0.08, 6.6, 0, true), steel);
		// Red and white by turns, thinner and sagging to its end.
		for (let i = 0; i < 5; i++)
			b.skin(
				ring(0.5 - i * 0.07, 6.3 - i * i * 0.05, i * 0.75, false),
				ring(
					0.5 - (i + 1) * 0.07,
					6.3 - (i + 1) ** 2 * 0.05,
					(i + 1) * 0.75,
					false,
				),
				i % 2 ? white : band,
			);
	}
}
