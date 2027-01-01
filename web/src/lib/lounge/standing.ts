/**
 * A rider's standing in the cozy room (docs/spec/lounge.md "Your numbers"):
 * the level on their name, and the moment it or their rider streak grows.
 * The roster carries both, refreshed by the server whenever anything pays
 * them: a ride saved, minutes in voice, a badge. Each screen compares with what it last saw, so a celebration needs
 * nothing on the wire of its own.
 */
import { levelFromXp } from '#lib/level.ts';

/** How long a celebration lasts: the figure dances and the banner hangs over them. */
export const CHEER_SEC = 5;
/** How long paid XP hangs over a head. */
export const GAIN_SEC = 2.5;

/** What a rider celebrates: the level they reached, the weeks in a row, or both. */
export interface Cheer {
	id: string;
	level?: number;
	streak?: number;
}

/** A rider as the roster carries their standing. */
export interface Standing {
	id: string;
	totalXp?: number;
	streakWeeks?: number;
}

/** What a room last saw of each rider. */
export type SeenStanding = Map<string, { level: number; streak: number }>;

/**
 * What grew since this room last saw each rider: a level gained, or the
 * rider streak. A rider seen for the first time is remembered and never
 * celebrated, so opening the room on a crew is quiet, and a streak that
 * lapsed is only remembered. `seen` is the room's memory, updated in place.
 */
export function cheersOf(
	seen: SeenStanding,
	riders: readonly Standing[],
): Cheer[] {
	const cheers: Cheer[] = [];
	for (const rider of riders) {
		// A server older than the badge sends no XP: nothing to compare.
		if (rider.totalXp === undefined) continue;
		const now = {
			level: levelFromXp(rider.totalXp),
			streak: rider.streakWeeks ?? 0,
		};
		const was = seen.get(rider.id);
		seen.set(rider.id, now);
		if (!was) continue;
		const cheer: Cheer = { id: rider.id };
		if (now.level > was.level) cheer.level = now.level;
		if (now.streak > was.streak) cheer.streak = now.streak;
		if (cheer.level !== undefined || cheer.streak !== undefined)
			cheers.push(cheer);
	}
	return cheers;
}

/**
 * The most XP that rises over a figure: a voice block's, in company. What is
 * bigger is a ride or a badge, and those are the rider's own to tell.
 */
const POP_MAX_XP = 10;

/** XP a rider was just paid for being here, to rise over their head. */
export interface Gain {
	id: string;
	xp: number;
}

/** The voice blocks paid since this room last saw each rider. `seen` is its memory, updated in place. */
export function gainsOf(
	seen: Map<string, number>,
	riders: readonly Standing[],
): Gain[] {
	const gains: Gain[] = [];
	for (const { id, totalXp } of riders) {
		if (totalXp === undefined) continue;
		const xp = totalXp - (seen.get(id) ?? totalXp);
		seen.set(id, totalXp);
		if (xp > 0 && xp <= POP_MAX_XP) gains.push({ id, xp });
	}
	return gains;
}

/** The banner over the rider: "Level 12", "3 weeks in a row", or both. */
export function cheerWords(cheer: Cheer): string {
	const words: string[] = [];
	if (cheer.level !== undefined) words.push(`Level ${cheer.level}`);
	if (cheer.streak !== undefined)
		words.push(
			cheer.streak === 1 ? 'A streak begins' : `${cheer.streak} weeks in a row`,
		);
	return words.join(' · ');
}
