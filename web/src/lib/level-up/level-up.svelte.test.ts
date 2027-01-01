import { beforeEach, describe, expect, it, vi } from 'vitest';
import { xpForLevel } from '#lib/level.ts';
import { levelUps } from './level-up.svelte';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
	getItem: (k: string) => store.get(k) ?? null,
	setItem: (k: string, v: string) => void store.set(k, v),
});

let n = 0;
/** A rider this tab has never met. */
const someone = () => `rider-${n++}`;

describe('levelUps', () => {
	beforeEach(() => {
		store.clear();
		levelUps.claim();
	});

	it('is quiet the first time it meets a rider, whatever their level', () => {
		levelUps.saw(someone(), xpForLevel(12));
		expect(levelUps.waiting).toBe(false);
	});

	it('celebrates a level once, and not the XP on the way to it', () => {
		const kim = someone();
		levelUps.saw(kim, xpForLevel(3));
		levelUps.saw(kim, xpForLevel(4) - 1);
		expect(levelUps.waiting).toBe(false);
		levelUps.saw(kim, xpForLevel(4));
		expect(levelUps.claim()).toEqual({ level: { from: 3, to: 4 }, badges: [] });
		levelUps.saw(kim, xpForLevel(4) + 10);
		expect(levelUps.waiting).toBe(false);
	});

	it('folds what came while it waited into one moment', () => {
		const kim = someone();
		levelUps.saw(kim, xpForLevel(3));
		levelUps.saw(kim, xpForLevel(4));
		levelUps.won(['warm-seat']);
		levelUps.won(['warm-seat', 'dj']);
		levelUps.saw(kim, xpForLevel(6));
		expect(levelUps.claim()).toEqual({
			level: { from: 3, to: 6 },
			badges: ['warm-seat', 'dj'],
		});
		expect(levelUps.claim()).toBeNull();
	});

	it('leaves it to the tab that celebrated first', () => {
		const kim = someone();
		levelUps.saw(kim, xpForLevel(3));
		levelUps.saw(kim, xpForLevel(4));
		levelUps.won(['dj']);
		// The other tab's claim, as this one finds it in storage.
		store.set('wattroom.level.v1', JSON.stringify({ [kim]: 4 }));
		store.set('wattroom.announced.badge-dj', '1');
		expect(levelUps.claim()).toBeNull();
	});
});
