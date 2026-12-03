import { describe, expect, it } from 'vitest';
import {
	BIKE_GROUND,
	BIKE_XS,
	SEAT_BASE,
	SEAT_XS,
	hintOf,
	type HintState,
} from '#lib/lounge/scene.ts';
import { OWL } from '#lib/lounge/draw-room.ts';
import { PUMPKIN } from '#lib/lounge/draw-moments.ts';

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
});
