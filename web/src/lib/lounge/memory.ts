/**
 * What the crew's room remembers (GET /api/crews/{id}/room and its recaps):
 * medals on the wall, a polaroid of each of the last sessions on the
 * corkboard, and a plant that grows with every session ridden together.
 * Counts only: nothing here names a rider or a number from a ride.
 */
import { api } from '#lib/api.ts';
import type { SessionRecap } from '#lib/protocol.ts';
import type { ShopItem } from '#lib/lounge/furnish.ts';
import type { ArcadeRecord } from '#lib/lounge/scene.ts';

export interface RoomMemory {
	/** Sessions the crew has ridden together. */
	sessions: number;
	medals: number;
	/** How many rode each of the last sessions, newest first. */
	polaroids: number[];
	/** What the crew has furnished with, what is up, and the price list. */
	owned: string[];
	picks: Record<string, string>;
	shop: Record<string, ShopItem>;
	/** Each game's record, and who holds one. */
	records: ArcadeRecord[];
	crowns: string[];
	/** Your own best at each game, for the logbook. */
	bests: Record<string, number>;
	/** The crew's time together in voice, and the km stone's metres. */
	togetherSec: number;
	boardMetres: number;
}

/** What GET /api/crews/{id}/arcade returns (crews/arcade.go). */
export interface ArcadeView {
	day: string;
	seed: number;
	games: Record<string, ArcadeBoard>;
	cup: { id: string; name: string; wins: number }[];
}

export interface ArcadeEntry {
	id: string;
	name: string;
	score: number;
}

export interface ArcadeBoard {
	top: ArcadeEntry[];
	today: ArcadeEntry[];
	best: number;
}

/** A name's letters the cabinet can draw. */
const lettersOf = (name: string): string =>
	name
		.normalize('NFD')
		.toUpperCase()
		.replace(/[^A-Z]/g, '');

/** Three letters for the cabinet's screen, from the letters it has. */
export const initialsOf = (name: string): string => lettersOf(name).slice(0, 3);

/**
 * Two players' initials, told apart: where the three letters match, each
 * gets the first letter after them that differs.
 */
export function pairInitials(left: string, right: string): [string, string] {
	const [l, r] = [lettersOf(left), lettersOf(right)];
	if (l.slice(0, 3) !== r.slice(0, 3) || l === r)
		return [l.slice(0, 3), r.slice(0, 3)];
	let i = 3;
	while (l[i] === r[i]) i++;
	return [l.slice(0, 3) + (l[i] ?? ''), r.slice(0, 3) + (r[i] ?? '')];
}

/** Each game's record holder, in the cabinet's order. */
export function recordsOf(view: ArcadeView, order: readonly string[]) {
	const holders = order
		.map((game) => view.games[game]?.top[0])
		.filter((e): e is ArcadeEntry => !!e && e.score > 0);
	return {
		records: holders.map((e) => ({
			initials: initialsOf(e.name),
			score: e.score,
		})),
		crowns: [...new Set(holders.map((e) => e.id))],
	};
}

export const NO_MEMORY: RoomMemory = {
	sessions: 0,
	medals: 0,
	polaroids: [],
	owned: [],
	picks: {},
	shop: {},
	records: [],
	crowns: [],
	bests: {},
	togetherSec: 0,
	boardMetres: 0,
};

/** Hours together at which the room wears in: a mug ring, a sofa dent, a worn floor. */
const WEAR_HOURS = [5, 20, 50];

/** How worn in the room is, 0 for a new crew to 3. */
export const wearStage = (togetherSec: number): number =>
	WEAR_HOURS.filter((h) => togetherSec >= h * 3600).length;

/** The cabinet's games in its order; games/index.ts holds how each plays. */
const ARCADE_ORDER = ['bergpreis', 'feedzone', 'darts'] as const;

/** A room forgets nothing it was told, but draws only this many polaroids. */
const POLAROIDS = 3;

/** Sessions together at which the plant grows a size. */
const PLANT_SIZES = [1, 5, 20, 50];

/** How far the plant has grown: 0 for a new crew, 4 for an old one. */
export const plantStage = (sessions: number): number =>
	PLANT_SIZES.filter((at) => sessions >= at).length;

export async function fetchRoomMemory(crew: string): Promise<RoomMemory> {
	const [room, past, arcade] = await Promise.all([
		api<Omit<RoomMemory, 'polaroids' | 'records' | 'crowns' | 'bests'>>(
			`/api/crews/${crew}/room`,
		),
		api<{ recaps: SessionRecap[] }>(`/api/crews/${crew}/recaps`),
		api<ArcadeView>(`/api/crews/${crew}/arcade`),
	]);
	if (!room.ok) return NO_MEMORY;
	return {
		...room.data,
		togetherSec: room.data.togetherSec ?? 0,
		boardMetres: room.data.boardMetres ?? 0,
		...(arcade.ok
			? recordsOf(arcade.data, ARCADE_ORDER)
			: { records: [], crowns: [] }),
		bests: arcade.ok
			? Object.fromEntries(
					Object.entries(arcade.data.games).map(([g, b]) => [g, b.best]),
				)
			: {},
		polaroids: past.ok
			? past.data.recaps
					.slice(-POLAROIDS)
					.reverse()
					.map((recap) => recap.riders.length)
			: [],
	};
}
