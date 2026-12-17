import { describe, expect, it } from 'vitest';
import {
	SCENE_H,
	acts,
	hasFront,
	hintOf,
	leaves,
	middleOf,
	placeAt,
	placeBox,
	spotAt,
	wallScreen,
	type HintState,
} from './scene';

describe('what a thing in the room says it does', () => {
	const room: HintState = {
		lampOn: true,
		fire: false,
		onAir: false,
		running: false,
		riding: false,
		spectator: false,
	};

	it('says what a click does now, not what it did once', () => {
		expect(hintOf('stove', room)).toMatch(/^Light/);
		expect(hintOf('stove', { ...room, fire: true })).toMatch(
			/^Put the stove out/,
		);
		expect(hintOf('lamp', { ...room, lampOn: false })).toMatch(/lamp on/);
		expect(hintOf('arcade', room)).toMatch(/Töggeli/);
	});

	it('takes the laptop’s pointer away with no session to join', () => {
		expect(acts('laptop', room)).toBe(false);
		expect(hintOf('laptop', room)).toMatch(/No session running/);
		expect(acts('laptop', { ...room, running: true })).toBe(true);
		expect(acts('bike', { ...room, spectator: true })).toBe(false);
		expect(acts('lamp', room)).toBe(true);
	});
});

describe('what a pointer marks', () => {
	it('puts a place’s brackets round where a click takes it', () => {
		for (let seat = 1; seat <= 12; seat++) {
			const { x, y, w, h } = placeBox(seat);
			expect(placeAt(x + w / 2, y + h / 2, true)).toBe(seat);
		}
	});

	it('hands back the box of the thing it found', () => {
		const lamp = spotAt(89, 48)!;
		expect(lamp.spot).toBe('lamp');
		expect(lamp.x).toBeLessThanOrEqual(89);
		expect(lamp.x + lamp.w).toBeGreaterThan(89);
		expect(spotAt(110, 150)).toBeUndefined();
	});

	it('says which things take you to another page', () => {
		expect(leaves('board')).toBe(true);
		expect(leaves('bike')).toBe(true);
		expect(leaves('deck')).toBe(false);
		expect(leaves('window')).toBe(false);
	});
});

describe('a picture on the wall', () => {
	const rooms = [
		[400, 258],
		[720, 333],
		[540, 328],
		[430, 245],
		[320, 190],
	] as const;

	it.each(rooms)('hangs 16:9 inside a %i × %i room', (w, h) => {
		const s = wallScreen(w, h);
		expect(Math.abs(s.w / s.h - 16 / 9)).toBeLessThan(0.02);
		expect(s.x).toBeGreaterThanOrEqual(0);
		expect(s.x + s.w).toBeLessThanOrEqual(w);
		expect(s.y).toBeGreaterThanOrEqual(0);
		expect(s.y + s.h).toBeLessThanOrEqual(h);
	});

	it('gives the wall every row the stage does not need', () => {
		expect(middleOf(400, 258, true).oy).toBe(258 - SCENE_H);
	});

	it('stops above the sofa, however tall the wall', () => {
		const { oy } = middleOf(400, 258, true);
		const s = wallScreen(400, 258);
		expect(s.y + s.h).toBeLessThanOrEqual(oy + 52);
	});

	it('has no front row: the floor is the stage alone', () => {
		expect(hasFront(400, 500)).toBe(true);
		expect(hasFront(400, 500, true)).toBe(false);
	});

	it('leaves a room with nothing on the wall as it was', () => {
		expect(middleOf(400, 258)).toEqual(middleOf(400, 258, false));
	});
});
