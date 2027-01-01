/**
 * What a level opens in your look (docs/spec/lounge.md "Your look"): parts of
 * the lounge's figure nobody wears from the start. On their own, without the
 * drawing behind them, so the level-up card names one for the price of a table.
 *
 * shortcut: the editor holds the lock, and the server keeps a look's string
 * unread, so a hand-written request wears one early. Worth a check on the
 * server once an unlock is worth anything but fun.
 */
export interface Unlock {
	level: number;
	/** The part of a look (look.ts) and the choice in it. */
	part: 'hat' | 'pet';
	n: number;
	name: string;
}

export const UNLOCKS: readonly Unlock[] = [
	{ level: 3, part: 'hat', n: 5, name: 'Party hat' },
	{ level: 5, part: 'pet', n: 6, name: 'Cat' },
	{ level: 10, part: 'hat', n: 6, name: 'Wizard hat' },
	{ level: 15, part: 'pet', n: 7, name: 'Dragon' },
	{ level: 20, part: 'hat', n: 7, name: 'Halo' },
];

/** The level a choice opens at, or undefined for one everybody has. */
export const unlockLevel = (part: string, n: number): number | undefined =>
	UNLOCKS.find((u) => u.part === part && u.n === n)?.level;

/** What the climb from one level to another opened. */
export const unlockedBetween = (from: number, to: number): Unlock[] =>
	UNLOCKS.filter((u) => u.level > from && u.level <= to);

/** The next thing a level opens. */
export const nextUnlock = (level: number): Unlock | undefined =>
	UNLOCKS.find((u) => u.level > level);
