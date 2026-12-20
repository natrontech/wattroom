/**
 * The cabinet's one rider, side on and facing right, the same size in every
 * game that has a bike in it: 21 px from wheel to wheel, 22 px tall. `x` is
 * the bottom bracket and `y` the ground under the wheels.
 */
import { LOUNGE as C, shadeOf } from '#lib/lounge/palette.ts';
import {
	limb,
	line,
	outlined,
	rect,
	ring,
	type Ctx,
} from '#lib/lounge/pixel.ts';

export interface Pose {
	/** The cranks' angle in radians: a turn of the pedals is 2π. */
	crank: number;
	/** An arm up off the bars, reaching for something held out. */
	reach?: boolean;
	/** Out of the saddle, attacking: the body forward and up. */
	attack?: boolean;
	/** The road's rise for every pixel ahead: 0.2 climbs one pixel in five. */
	tilt?: number;
}

const CRANK = 3;
const THIGH = 6;
const SHIN = 6;

/** Where the knee bends between a hip and a pedal: forward of the line between them. */
export function kneeOf(
	hip: readonly [number, number],
	foot: readonly [number, number],
): [number, number] {
	const dx = foot[0] - hip[0];
	const dy = foot[1] - hip[1];
	const d = Math.min(THIGH + SHIN - 0.01, Math.hypot(dx, dy));
	const along = (THIGH * THIGH - SHIN * SHIN + d * d) / (2 * d);
	const up = Math.sqrt(Math.max(0, THIGH * THIGH - along * along));
	const ux = dx / Math.hypot(dx, dy);
	const uy = dy / Math.hypot(dx, dy);
	// The normal to the leg's line that points forward, toward the bars.
	return [hip[0] + ux * along - uy * up, hip[1] + uy * along + ux * up];
}

function wheel(g: Ctx, cx: number, cy: number, turn: number) {
	ring(g, cx, cy, 4, C.ink);
	ring(g, cx, cy, 3, C.cable);
	const a = turn * 2;
	rect(
		g,
		cx + Math.round(Math.cos(a) * 2),
		cy + Math.round(Math.sin(a) * 2),
		1,
		1,
		C.lilac,
	);
	rect(g, cx, cy, 1, 1, C.paper);
}

function leg(
	g: Ctx,
	hip: readonly [number, number],
	angle: number,
	bb: readonly [number, number],
	shorts: string,
	skin: string,
) {
	const foot: [number, number] = [
		bb[0] + Math.cos(angle) * CRANK,
		bb[1] + Math.sin(angle) * CRANK,
	];
	const knee = kneeOf(hip, foot);
	limb(g, hip, knee, 2, shorts, C.ink);
	limb(g, knee, foot, 1, skin, C.ink);
	rect(g, Math.round(foot[0]), Math.round(foot[1]), 2, 1, C.ink);
}

export function drawRacer(g: Ctx, x: number, y: number, pose: Pose) {
	x = Math.round(x);
	y = Math.round(y);
	// A slope shears the picture: each column rises with its distance ahead.
	const tilt = pose.tilt ?? 0;
	const p = (dx: number, dy: number): [number, number] => [
		x + dx,
		y + dy - Math.round(dx * tilt),
	];
	const bb = p(0, -5);
	const hip = pose.attack ? p(0, -15) : p(-2, -13);
	const seat = p(-2, -11);
	const head = p(4, -11);
	const rear = p(-7, -5);
	const front = p(7, -5);
	// The far leg first, in shadow, then the bike, then the near leg over it.
	leg(g, hip, pose.crank + Math.PI, bb, C.pants, shadeOf(C.heart));
	wheel(g, rear[0], rear[1], pose.crank);
	wheel(g, front[0], front[1], pose.crank);
	line(g, ...rear, ...bb, C.teal);
	line(g, ...rear, ...seat, C.teal);
	line(g, ...bb, ...seat, C.teal);
	line(g, ...seat, ...head, C.teal);
	line(g, ...bb, ...head, C.teal);
	line(g, ...head, ...front, C.tealLight);
	rect(g, ...p(-4, -12), 3, 1, C.ink);
	rect(g, ...p(4, -13), 3, 1, C.ink);
	rect(g, ...p(6, -12), 1, 2, C.ink);
	leg(g, hip, pose.crank, bb, C.cable, C.heart);
	// The body low over the bars, or up and forward out of the saddle.
	const shoulder = pose.attack ? p(5, -19) : p(4, -17);
	limb(g, hip, shoulder, 2, C.redLight, C.ink);
	// The helmet and the face under its front, outlined as one.
	const [hx, hy] = [shoulder[0] + 1, shoulder[1] - 4];
	outlined(
		g,
		[
			[hx, hy, 5, 2, C.amber],
			[hx + 2, hy + 2, 3, 2, C.heart],
		],
		C.ink,
	);
	rect(g, hx + 1, hy, 3, 1, C.bulb);
	rect(g, hx + 4, hy + 2, 1, 1, C.ink);
	if (pose.reach)
		limb(g, shoulder, [shoulder[0] + 2, shoulder[1] - 7], 1, C.heart, C.ink);
	else limb(g, shoulder, p(5, -13), 1, C.heart, C.ink);
}
