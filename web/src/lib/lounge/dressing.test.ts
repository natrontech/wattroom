import { describe, expect, it } from 'vitest';
import {
	BIKE_GROUND,
	BIKE_XS,
	SEAT_BASE,
	SEAT_XS,
	PLACES,
	acts,
	hintOf,
	type HintState,
} from '#lib/lounge/scene.ts';
import { OWL } from '#lib/lounge/draw-room.ts';
import { PRESENTS, PUMPKIN, RAEBELI_XS } from '#lib/lounge/draw-moments.ts';

type Box = readonly [x0: number, y0: number, x1: number, y1: number];

const overlaps = (a: Box, b: Box) =>
	a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/** Everything a sofa sitter can reach: hair, raised arms, the speech bubble, shoes. */
const SEATED: Box[] = SEAT_XS.map(
	(x) => [x - 10, SEAT_BASE - 30, x + 12, SEAT_BASE + 6] as const,
);
/** A rider on one of the standing trainers, with the numbers and bubble over them. */
const RIDDEN: Box[] = BIKE_XS.map(
	(x) => [x - 25, 74, x + 25, BIKE_GROUND + 4] as const,
);

describe('what the calendar puts in the room', () => {
	const dressing: [string, Box][] = [
		['the owl', [OWL.x - 1, OWL.y - 10, OWL.x + 7, OWL.y]],
		[
			'the pumpkin',
			[PUMPKIN.x - 7, PUMPKIN.y - 7, PUMPKIN.x + 7, PUMPKIN.y + 5],
		],
	];

	it.each(dressing)('keeps %s clear of everyone on the sofa', (_, box) => {
		for (const seat of SEATED) expect(overlaps(box, seat)).toBe(false);
	});

	it.each(dressing)(
		'keeps %s clear of the trainers and their riders',
		(_, box) => {
			for (const bike of RIDDEN) expect(overlaps(box, bike)).toBe(false);
		},
	);
});

/** A sitter at rest: hair, head, shirt and knees. */
const SITTER: Box[] = SEAT_XS.map(
	(x) => [x - 6, SEAT_BASE - 23, x + 5, SEAT_BASE + 6] as const,
);

describe('the small days', () => {
	it('stands the Räbeliechtli between the sitters’ heads', () => {
		for (const x of RAEBELI_XS)
			for (const seat of SITTER)
				expect(overlaps([x - 1, 46, x + 5, 56], seat)).toBe(false);
	});

	it('keeps the presents clear of the desk, the sofa and the trainers', () => {
		const desk = PLACES.find((p) => p.doing === 'type')!;
		const atDesk: Box = [desk.x - 10, desk.y - 23, desk.x + 10, desk.y + 2];
		for (const [x, y, w, h] of PRESENTS) {
			const box: Box = [x - 1, y - 2, x + w, y + h];
			expect(overlaps(box, atDesk)).toBe(false);
			for (const seat of SEATED) expect(overlaps(box, seat)).toBe(false);
			for (const bike of RIDDEN) expect(overlaps(box, bike)).toBe(false);
		}
	});
});

describe("the plant's hint", () => {
	const room: HintState = {
		lampOn: true,
		fire: false,
		weather: 'clear',
		onAir: false,
		running: false,
		riding: false,
		spectator: false,
	};

	it('talks about the tree while the tree stands where the plant does', () => {
		expect(hintOf('plant', { ...room, season: 'winter' })).toMatch(/star/);
		expect(hintOf('plant', room)).toMatch(/grows/);
		expect(hintOf('lamp', { ...room, season: 'winter' })).toBe(
			hintOf('lamp', room),
		);
	});

	it('offers what is on the breakfast table, and nothing once it is eaten', () => {
		expect(hintOf('table', { ...room, breakfast: 'zopf' })).toMatch(/Zopf/);
		expect(hintOf('table', { ...room, breakfast: 'gipfeli' })).toMatch(
			/Gipfeli/,
		);
		expect(acts('table', room)).toBe(false);
	});
});
