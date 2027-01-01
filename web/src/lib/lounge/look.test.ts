import { describe, expect, it } from 'vitest';
import {
	HATS,
	OLD_BEANIE,
	PARTS,
	PETS,
	encodeLook,
	hairOutOfBeanie,
	lookOf,
	seededLook,
	shuffledLook,
} from '#lib/lounge/look.ts';
import { UNLOCKS } from '#lib/lounge/unlocks.ts';
import { fnv } from '#lib/world/loadout.ts';

describe('the lounge look', () => {
	it('keeps the look every rider wore before the editor', () => {
		for (const id of ['jan', 'kim', '09e8ff23-941e-4636-9926-abbed40c5ccf']) {
			const seed = fnv(id);
			expect(lookOf(id)).toMatchObject({
				skin: seed % 6,
				hairColour: (seed >>> 8) % 6,
				hair: (seed >>> 12) % 4,
			});
		}
	});

	it('reads back every look it writes', () => {
		let r = 1;
		const dice = () => (r = (r * 48271) % 2147483647) / 2147483647;
		for (let i = 0; i < 200; i++) {
			const look = shuffledLook(dice);
			expect(lookOf('jan', encodeLook(look))).toEqual(look);
		}
	});

	it('wears the seeded part wherever the string says nothing it knows', () => {
		const seeded = seededLook('jan');
		const parts = Object.keys(PARTS).length;
		// An older build's shorter string, a part past its choices, and junk.
		expect(lookOf('jan', '3')).toEqual({ ...seeded, skin: 3 });
		expect(lookOf('jan', 'z'.repeat(parts))).toEqual(seeded);
		expect(lookOf('jan', '!'.repeat(parts))).toEqual(seeded);
	});

	it('reads a string from before the newest parts', () => {
		const old = encodeLook({ ...seededLook('jan'), skin: 2 }).slice(0, 11);
		expect(lookOf('jan', old)).toEqual({ ...seededLook('jan'), skin: 2 });
	});

	it('turns the old beanie hairstyle into a beanie over short hair', () => {
		const old = { ...seededLook('jan'), hair: OLD_BEANIE, hatColour: 0 };
		expect(hairOutOfBeanie(old)).toMatchObject({
			hair: 0,
			hat: HATS.indexOf('Beanie'),
		});
		expect(hairOutOfBeanie(old).hatColour).toBeGreaterThan(0);
	});

	it('names what a level opens as the editor does', () => {
		for (const u of UNLOCKS)
			expect({ hat: HATS, pet: PETS }[u.part][u.n]).toBe(u.name);
	});

	it('never rolls what a rider has not reached', () => {
		const last = () => 0.999;
		expect(shuffledLook(last, 4)).toMatchObject({ hat: 0, pet: 0 });
		expect(shuffledLook(last, 15)).toMatchObject({
			hat: 0,
			pet: PETS.indexOf('Dragon'),
		});
	});

	it('fits the shape the server keeps', () => {
		const text = encodeLook(shuffledLook());
		expect(text).toMatch(/^[0-9a-z]{1,32}$/);
	});
});
