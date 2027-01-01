/**
 * What a rider just earned, until it has been celebrated once (docs/spec/
 * stats.md "A level gained"). Levels come from their account's XP, whatever
 * paid it: a ride, minutes in voice, a badge. Each device remembers the last
 * level it knew, so one gained while WattRoom was closed is celebrated on the
 * next visit, and the first visit ever is quiet.
 */
import { levelFromXp } from '#lib/level.ts';
import { shouldAnnounce } from '#lib/notify-once.ts';

export interface Earned {
	/** The level reached and the one before it; absent for badges alone. */
	level?: { from: number; to: number };
	/** Achievements, by key (trophies/catalogue.ts). */
	badges: string[];
}

const KEY = 'wattroom.level.v1';
// What this tab knows where there is no storage.
const known = new Map<string, number>();

function remembered(rider: string): number | undefined {
	try {
		const all = JSON.parse(localStorage.getItem(KEY) ?? '{}');
		const level = all?.[rider];
		if (typeof level === 'number') return level;
	} catch {
		// Blocked or unreadable storage: this tab's own memory answers.
	}
	return known.get(rider);
}

function remember(rider: string, level: number) {
	known.set(rider, level);
	try {
		// One rider's: the last to sign in here.
		localStorage.setItem(KEY, JSON.stringify({ [rider]: level }));
	} catch {
		// As above.
	}
}

let reached = $state.raw<{ rider: string; level: number } | null>(null);
let badges = $state.raw<string[]>([]);

export const levelUps = {
	/** A rider's lifetime XP as this screen just heard it. */
	saw(rider: string, totalXp: number) {
		const level = levelFromXp(totalXp);
		const was = remembered(rider);
		if (was === undefined) remember(rider, level);
		else if (level > was) reached = { rider, level };
	},
	/** Achievements earned a moment ago. */
	won(keys: readonly string[] = []) {
		const fresh = keys.filter((key) => !badges.includes(key));
		if (fresh.length) badges = [...badges, ...fresh];
	},
	/** Something waits for its moment. */
	get waiting() {
		return reached !== null || badges.length > 0;
	},
	/**
	 * Take what waits, to celebrate it now. The claim is made here and not when
	 * it arrived, so of several tabs the one the rider looks at has it; null
	 * when another already did.
	 */
	claim(): Earned | null {
		const earned: Earned = {
			badges: badges.filter((key) => shouldAnnounce(`badge-${key}`, 1)),
		};
		if (reached) {
			const from = remembered(reached.rider) ?? reached.level;
			if (reached.level > from) {
				remember(reached.rider, reached.level);
				earned.level = { from, to: reached.level };
			}
		}
		reached = null;
		badges = [];
		return earned.level || earned.badges.length ? earned : null;
	},
};
