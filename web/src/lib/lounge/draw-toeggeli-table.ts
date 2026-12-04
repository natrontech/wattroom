/**
 * The Töggeli table on a tall room's floor, at the room's scale: the hub's
 * match (games/toeggeli.ts has the same geometry at the cabinet's size) is
 * played out on it while it runs, with its score in beads on the rail. Its
 * two players stand at its ends (figures.ts, draw-people.ts).
 */
import { menOf } from '#lib/lounge/games/toeggeli.ts';
import { LOUNGE as C } from '#lib/lounge/palette.ts';
import { ellipse, outlined, rect, type Ctx } from '#lib/lounge/pixel.ts';
import {
	TOEGGELI_X as X,
	TOEGGELI_Y as Y,
	type SceneInput,
} from '#lib/lounge/scene.ts';

/** The field seen from a little above: its width and rows. */
const FW = 32;
const FH = 5;
/** The most beads a side's rail holds: a match is first to five. */
const BEADS = 5;

export function drawToeggeliTable(g: Ctx, s: SceneInput) {
	// Worked out here: scene.ts, which places the table, imports this file.
	const FX = X - 16;
	const FY = Y - 18;
	const along = (x: number) => Math.round(FX + x * (FW - 1));
	const across = (y: number) => Math.round(FY + y * (FH - 1));
	const m = s.toeggeli ?? null;
	ellipse(g, X, Y + 1, 21, 2, C.floorDark);
	// The far legs, then the near ones in front of the cabinet's shadow.
	for (const x of [X - 16, X + 14]) rect(g, x, Y - 7, 2, 5, C.woodDark);
	outlined(
		g,
		[
			[X - 18, Y - 7, 3, 8, C.wood],
			[X + 15, Y - 7, 3, 8, C.wood],
		],
		C.ink,
	);
	// The cabinet: rim, field, front, with the goals' mouths in its ends.
	outlined(
		g,
		[
			[X - 19, FY - 1, 38, FH + 2, C.wood],
			[X - 19, Y - 12, 38, 6, C.woodLight],
		],
		C.ink,
	);
	rect(g, X - 19, FY - 1, 38, 1, C.woodTop);
	rect(g, X - 19, Y - 9, 38, 1, C.wood);
	rect(g, FX, FY, FW, FH, C.leaf);
	for (let x = 0; x < FW; x += 8) rect(g, FX + x, FY, 4, FH, C.leafDark);
	rect(g, X, FY, 1, FH, C.paper);
	for (const x of [X - 19, X + 18]) rect(g, x, FY + 1, 1, FH - 2, C.ink);
	// The rods across the field, each side's keeper and forwards on them.
	for (const left of [true, false]) {
		const rod = m ? (left ? m.leftY : m.rightY) : 0.5;
		const kick = !!m && !!(left ? m.leftKick : m.rightKick);
		const men = menOf(rod, left);
		for (const x of new Set(men.map(([x]) => x)))
			rect(g, along(x), FY - 1, 1, FH + 2, C.cable);
		for (const [x, y] of men) {
			const px = along(x);
			const py = across(y);
			rect(g, px, py - 1, 1, 1, left ? C.teal : C.red);
			// The foot swings toward the far goal while the button is down.
			rect(g, px + (kick ? (left ? 1 : -1) : 0), py, 1, 1, C.ink);
		}
	}
	if (!m) return;
	if (m.phase === 'play')
		rect(g, along(m.ballX), across(m.ballY), 1, 1, C.paper);
	// The score on the rail above the far side, a bead a goal from each end.
	rect(g, X - 17, FY - 4, 34, 1, C.cable);
	for (let i = 0; i < Math.min(BEADS, m.leftGoals); i++)
		rect(g, X - 16 + i * 2, FY - 5, 1, 2, C.teal);
	for (let i = 0; i < Math.min(BEADS, m.rightGoals); i++)
		rect(g, X + 15 - i * 2, FY - 5, 1, 2, C.red);
}
