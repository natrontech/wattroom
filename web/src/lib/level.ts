/**
 * Level math (#253) — docs/SPEC.md: level n requires 500 × n^1.6 cumulative
 * XP. A fresh rider is level 0; the first 500 XP is the first ring.
 */

/** Cumulative XP required to hold level n. */
export function xpForLevel(n: number): number {
	return Math.round(500 * Math.pow(n, 1.6));
}

/** Highest level the given lifetime XP holds. */
export function levelFromXp(xp: number): number {
	if (xp < 500) return 0;
	let n = Math.floor(Math.pow(xp / 500, 1 / 1.6));
	// Round-trip float edges: settle on the exact threshold neighbours.
	while (xpForLevel(n + 1) <= xp) n++;
	while (n > 0 && xpForLevel(n) > xp) n--;
	return n;
}

/** 0..1 progress from the current level's threshold to the next. */
export function levelProgress(xp: number): number {
	const level = levelFromXp(xp);
	const current = xpForLevel(level);
	const next = xpForLevel(level + 1);
	return Math.min(1, Math.max(0, (xp - current) / (next - current)));
}

/** docs/spec/stats.md "Titles": what a level is called, by the level it starts at. */
export const TITLES = [
	{ from: 0, name: 'Neo' },
	{ from: 3, name: 'Wheelsucker' },
	{ from: 6, name: 'Domestique' },
	{ from: 10, name: 'Rouleur' },
	{ from: 15, name: 'Puncheur' },
	{ from: 20, name: 'Baroudeur' },
	{ from: 30, name: 'Patron' },
	{ from: 40, name: 'Legend' },
] as const;

export const titleOf = (level: number): string =>
	TITLES.findLast((t) => level >= t.from)?.name ?? TITLES[0].name;

/** "Level 12 · Rouleur". */
export const levelWords = (level: number): string =>
	`Level ${level} · ${titleOf(level)}`;

/**
 * What a level's ring and chip are made of (docs/spec/stats.md "Titles"): the
 * theme's violet, then bronze, silver and gold, the same in every theme.
 */
export type Metal = 'neon' | 'bronze' | 'silver' | 'gold';
export const metalOf = (level: number): Metal =>
	level >= 30
		? 'gold'
		: level >= 20
			? 'silver'
			: level >= 10
				? 'bronze'
				: 'neon';

/** A metal as a fill, with what reads on it. */
export const METAL_BG: Record<Metal, string> = {
	neon: 'bg-neon text-on-neon',
	bronze: 'bg-bronze text-on-metal',
	silver: 'bg-silver text-on-metal',
	gold: 'bg-gold text-on-metal',
};
