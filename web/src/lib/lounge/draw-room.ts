/**
 * The room itself, seen from above at an angle: the back wall with its
 * curtains, sign, clock and poster, the desk and lamp, the cabinet the
 * record player and speaker stand on, the sofa under the window, the rug and
 * the table, the stove between the sofa and the cabinet. All of it but what moves is drawn once onto a canvas of its own
 * (drawBack); drawLive adds what moves over it, and drawShade the dark that
 * falls when the lamp is off.
 */
import { LOUNGE as C, mixed } from '#lib/lounge/palette.ts';
import {
	bigGlyph,
	disc,
	dot,
	ellipse,
	line,
	outlined,
	pool,
	rect,
	ring,
	text,
	textWidth,
	type Ctx,
} from '#lib/lounge/pixel.ts';
import type { Sky } from '#lib/lounge/palette.ts';
import {
	FLOOR_Y,
	FRONT_Y,
	STONE_X,
	STONE_Y,
	hasFront,
	pulseOf,
	type SceneInput,
} from '#lib/lounge/scene.ts';
import { hash3 } from '#lib/lounge/hash.ts';
import { paintSides } from '#lib/lounge/draw-sides.ts';
import { WINDOW } from '#lib/lounge/draw-window.ts';
import { bakeLight, darknessOf, type Light } from '#lib/lounge/light.ts';
import { plantStage, wearStage } from '#lib/lounge/memory.ts';
import { RUGS, SOFAS } from '#lib/lounge/furnish.ts';
import {
	drawAdvent,
	drawBreakfast,
	drawDip,
	drawFondue,
	drawMarmite,
	drawStammtisch,
	drawPresents,
	drawPumpkin,
	drawRaebeli,
	momentDressing,
} from '#lib/lounge/draw-moments.ts';
import type { Jersey } from '#lib/lounge/moments.ts';
import {
	FRONT_LAMPS,
	foreground,
	frontRow,
	mats,
} from '#lib/lounge/draw-floor.ts';

/**
 * What a crew earns by riding together and cannot buy (lounge.md): the
 * Stammtisch plate, the crew's own jersey framed, the plant grown into a fig.
 */
export const STAMMTISCH_HOURS = 100;
export const CREW_JERSEY_HOURS = 200;
export const FIG_SESSIONS = 100;

/** The sign's five bars trace the equalizer W (ADR-0005). */
const SIGN_BARS = [20, 9, 14, 9, 20];

let back:
	| {
			key: string;
			size: string;
			ox: number;
			oy: number;
			canvas: HTMLCanvasElement;
	  }
	| undefined;

/** The theme changed: the room is drawn again in its colours. */
export function forgetWalls() {
	back = undefined;
}

/** How long a new size must hold before the room is drawn and lit again at it. */
const SETTLE_MS = 150;
let sized = { size: '', at: 0 };

/**
 * Everything that holds still: drawn again only when the room's size, the
 * lamp or the season changes, so a frame is one image and what moves. While
 * the size keeps changing (a window dragged, the sidebar sliding), the last
 * picture stands in, its stage where the new one goes, and the room is drawn
 * once the size has held.
 */
export function drawBack(g: Ctx, s: SceneInput, ox: number, oy: number) {
	const worn = wearStage(s.club.togetherSec);
	const plates = Math.floor(s.club.boardMetres / 1e6);
	const fig = s.club.sessions >= FIG_SESSIONS;
	const ours =
		s.club.togetherSec >= CREW_JERSEY_HOURS * 3600 ? s.club.initial : '';
	const trainers = s.crew.bikes.map((b) => `${b.x},${b.y}`).join(' ');
	const size = `${s.w}x${s.h}:${!!s.cinema}`;
	const key = `${size}:${s.lampOn}:${s.season}:${s.sky}:${s.fire}:${!!s.neon}:${s.moment}:${plantStage(s.club.sessions)}:${JSON.stringify(s.club.picks)}:${worn}:${plates}:${trainers}:${s.day?.jersey}:${s.day?.aprilFool}:${!!s.unlit}:${fig}:${ours}`;
	const now = performance.now();
	if (size !== sized.size) sized = { size, at: now };
	if (
		back &&
		back.key !== key &&
		back.size !== size &&
		now - sized.at < SETTLE_MS
	) {
		g.drawImage(back.canvas, 0, 0, s.w, s.h);
		g.drawImage(back.canvas, ox - back.ox, oy - back.oy);
		return;
	}
	if (back?.key !== key) {
		const canvas = document.createElement('canvas');
		canvas.width = s.w;
		canvas.height = s.h;
		const b = canvas.getContext('2d', { willReadFrequently: true })!;
		walls(b, s.w, s.h, oy, s.club.picks.wall);
		if (oy >= 24 && !s.cinema)
			upperWall(b, s.w, ox, oy, s.day?.jersey ?? '', !!s.day?.aprilFool, ours);
		const lamps = paintSides(b, s, ox, oy);
		b.translate(ox, oy);
		curtains(b);
		windowFrame(b);
		signFrame(b);
		chalkboard(b);
		corkboard(b);
		wallShelf(b);
		desk(b, s.lampOn);
		cabinet(b);
		if (s.season === 'winter') tree(b);
		else if (fig) figTree(b);
		else plant(b, plantStage(s.club.sessions));
		if (worn >= 3) wornFloor(b);
		sofa(b, s.club.picks.sofa, worn >= 2);
		stove(b);
		mats(b, s.crew.bikes);
		rug(b, s.club.picks.rug);
		table(b, worn >= 1);
		kmStone(b, plates);
		if (hasFront(s.w, s.h, s.cinema)) frontRow(b);
		momentDressing(b, s.moment);
		b.setTransform(1, 0, 0, 1, 0, 0);
		foreground(b, s.w, s.h, oy);
		if (!s.unlit)
			bakeLight(
				b,
				lightsOf(s, ox, oy, lamps),
				darknessOf(s.sky, s.lampOn, s.neon),
				{ w: s.w, h: s.h, floorRow: oy + FLOOR_Y },
				s.neon
					? { warm: C.violet, cool: C.teal, shade: NEON_SHADE }
					: {
							warm: C.glow,
							cool: C.moon,
							shade: s.lampOn ? C.shade : nightShade(),
						},
			);
		back = { key, size, ox, oy, canvas };
	}
	g.drawImage(back.canvas, 0, 0);
}

/** What an unlit night falls to: the moon's blue in the dark, so it reads as night and not as mud. */
const nightShade = () => mixed(C.shade, C.moon, 0.16);

/** What neon leaves unlit: deep violet, so wood and floor take the colour of the light. */
const NEON_SHADE = '#1c0a52';

/**
 * Neon night's light: violet from the cabinet, the ceiling and the rug, teal
 * from the sign and down both sides, in pools that stand still.
 */
function neonOf(s: SceneInput, ox: number, oy: number): Light[] {
	const lights: Light[] = [
		{ x: s.w / 2, y: oy, rx: s.w * 0.6, ry: 60, power: 0.75, on: 'wall' },
		{ x: ox + 41, y: oy + 30, rx: 70, ry: 52, power: 1, cool: true },
		{ x: ox + 272, y: oy + 40, rx: 70, ry: 52, power: 0.8, cool: true },
		{ x: ox + 160, y: oy + 118, rx: 170, ry: 62, power: 1.1, on: 'floor' },
	];
	if (hasFront(s.w, s.h, s.cinema))
		lights.push(
			{ x: ox + 233, y: oy + FRONT_Y - 14, rx: 110, ry: 60, power: 1.2 },
			{
				x: ox + 110,
				y: oy + FRONT_Y - 8,
				rx: 130,
				ry: 52,
				power: 1.1,
				cool: true,
			},
		);
	return lights;
}

/** What lights the room right now, in room pixels. */
function lightsOf(s: SceneInput, ox: number, oy: number, lamps: number[]) {
	const at = (l: Light): Light => ({ ...l, x: l.x + ox, y: l.y + oy });
	const lights: Light[] = [
		...(s.neon ? neonOf(s, ox, oy) : []),
		// The bulbs across the ceiling, and the lantern on the table.
		{ x: s.w / 2, y: 0, rx: s.w * 0.8, ry: 26, power: 0.3, on: 'wall' },
		at({ x: 160, y: 120, rx: 88, ry: 34, power: 0.5, on: 'floor' }),
	];
	if (s.lampOn) {
		lights.push(
			at({ x: 88, y: 40, rx: 62, ry: 46, power: 1, on: 'wall' }),
			at({ x: 84, y: 92, rx: 80, ry: 20, power: 0.7, on: 'floor' }),
		);
		const floor = oy + FLOOR_Y;
		for (const x of lamps)
			lights.push(
				{ x, y: floor - 44, rx: 42, ry: 50, power: 0.8, on: 'wall' },
				{ x, y: floor + 10, rx: 52, ry: 16, power: 0.6, on: 'floor' },
			);
	}
	if (s.fire)
		lights.push(
			at({ x: 226, y: 94, rx: 70, ry: 20, power: 0.9, on: 'floor' }),
			at({ x: 226, y: 68, rx: 36, ry: 30, power: 0.5, on: 'wall' }),
		);
	lights.push(
		at(
			s.sky === 'night'
				? { x: 160, y: 98, rx: 84, ry: 24, power: 0.4, cool: true, on: 'floor' }
				: { x: 160, y: 104, rx: 96, ry: 30, power: 0.6, on: 'floor' },
		),
	);
	if (hasFront(s.w, s.h, s.cinema)) {
		lights.push(
			at({ x: 233, y: FRONT_Y - 18, rx: 40, ry: 30, power: 0.4, cool: true }),
		);
		if (s.lampOn)
			for (const { x, up, rx, power } of FRONT_LAMPS)
				lights.push(at({ x, y: FRONT_Y - up, rx, ry: 24, power, on: 'floor' }));
	}
	return lights;
}

function walls(g: Ctx, w: number, h: number, oy: number, paper?: string) {
	const floor = oy + FLOOR_Y;
	rect(g, 0, 0, w, floor, C.wall);
	rect(g, 0, 0, w, 2, C.wallDark);
	if (paper === 'wall.stripes')
		for (let x = 0; x < w; x += 12) rect(g, x, 2, 6, floor - 22, C.wallLight);
	// Wallpaper: a small diamond on a staggered grid, one step off the wall.
	else if (paper !== 'wall.plain')
		for (let y = 12, row = 0; y < floor - 22; y += 12, row++)
			for (let x = (row % 2) * 8 + 4; x < w; x += 16) {
				dot(g, x, y - 1, C.wallLight);
				rect(g, x - 1, y, 3, 1, C.wallLight);
				dot(g, x, y + 1, C.wallLight);
			}
	// The rail, the wainscot's panels and the skirting board.
	rect(g, 0, floor - 18, w, 1, C.trim);
	rect(g, 0, floor - 17, w, 14, C.wallDark);
	for (let x = 4; x < w; x += 24) {
		rect(g, x, floor - 14, 18, 1, C.trim);
		rect(g, x, floor - 13, 1, 8, C.trim);
	}
	rect(g, 0, floor - 3, w, 2, C.wood);
	rect(g, 0, floor - 3, w, 1, C.woodLight);
	rect(g, 0, floor - 1, w, 1, C.woodDark);
	// Long boards running across, each a shade of its own, their ends staggered
	// and a run of grain in some, so the floor reads as wood and never as brick.
	rect(g, 0, floor, w, h - floor, C.floor);
	rect(g, 0, floor, w, 1, C.floorDark);
	for (let y = floor + 1, k = 0; y < h; y += 8, k++) {
		for (let x = -Math.floor(hash3(k, 1, 7) * 90), n = 0; x < w; n++) {
			const long = 70 + Math.floor(hash3(k, n, 8) * 70);
			if (hash3(k, n, 9) > 0.55) rect(g, x, y, long, 7, C.floorLight);
			rect(g, x + long - 1, y + 2, 1, 5, C.floorDark);
			if (hash3(k, n, 3) > 0.5)
				rect(
					g,
					x + 8 + Math.floor(hash3(k, n, 4) * (long - 24)),
					y + 3,
					9,
					1,
					C.floorDark,
				);
			x += long;
		}
		rect(g, 0, y + 7, w, 1, C.floorDark);
	}
}

/**
 * A tall room's wall above the stage: a string of pennants and two framed
 * jerseys, the left one the race's that runs. On 1 April both hang upside down.
 */
function upperWall(
	g: Ctx,
	w: number,
	ox: number,
	oy: number,
	race: Jersey,
	flip: boolean,
	ours: string,
) {
	const y0 = Math.round(oy * 0.45) + 8;
	const hues = [C.teal, C.heart, C.amber, C.lilac];
	for (let x = 0; x < w; x++)
		rect(g, x, y0 + Math.round(Math.sin((x / w) * Math.PI) * 3), 1, 1, C.cable);
	for (let x = 4, k = 0; x < w - 4; x += 10, k++) {
		const y = y0 + Math.round(Math.sin((x / w) * Math.PI) * 3) + 1;
		for (let r = 0; r < 5; r++)
			rect(
				g,
				x + Math.floor(r / 2),
				y + r,
				5 - Math.floor(r / 2) * 2,
				1,
				hues[k % 4],
			);
	}
	if (oy < 34) return;
	for (const [x, n] of [
		[ox + 34, 0],
		[ox + 270, 1],
	]) {
		// The crew's own jersey, framed in gold, with its letter on the chest.
		const crew = n === 1 && ours;
		outlined(g, [[x, y0 + 8, 18, 18, crew ? C.amber : C.trim]], C.ink);
		rect(g, x + 2, y0 + 10, 14, 14, C.poster);
		g.save();
		if (flip) {
			g.translate(0, 2 * y0 + 34);
			g.scale(1, -1);
		}
		if (!n && race) jersey(g, x + 4, y0 + 12, race, true);
		else {
			const shirt = n ? C.teal : C.heart;
			rect(g, x + 4, y0 + 12, 10, 3, shirt);
			rect(g, x + 6, y0 + 15, 6, 7, shirt);
			rect(g, x + 8, y0 + 12, 2, 1, C.poster);
			if (crew) text(g, ours, x + 7, y0 + 16, C.paper);
			else rect(g, x + 6, y0 + 18, 6, 1, C.paper);
		}
		g.restore();
	}
}

/**
 * A race leader's jersey, 12 × 7 pinned to the corkboard or 10 × 10 in a
 * frame: the Giro's pink, the Tour's and the Tour de Suisse's yellow, the
 * latter with its cross, the Vuelta's red, the rainbow bands of the Worlds.
 */
function jersey(g: Ctx, x: number, y: number, race: Jersey, framed = false) {
	const hue =
		race === 'giro'
			? C.heart
			: race === 'vuelta'
				? C.red
				: race === 'worlds'
					? C.paper
					: C.amber;
	const [w, body, tall] = framed ? [10, 6, 7] : [12, 6, 4];
	const bx = x + (w - body) / 2;
	rect(g, x, y, w, 3, hue);
	rect(g, bx, y + 3, body, tall, hue);
	if (framed) rect(g, x + w / 2 - 1, y, 2, 1, C.poster);
	if (race === 'worlds')
		[C.bookB, C.red, C.ink, C.amber, C.leaf].forEach((c, i) =>
			rect(g, bx, y + 1 + i, body, 1, c),
		);
	if (race === 'suisse') {
		rect(g, bx + 1, y + 2, 3, 3, C.red);
		dot(g, bx + 2, y + 3, C.paper);
	}
}

/** Curtains either side of the window, tied back, on a rod. */
function curtains(g: Ctx) {
	rect(g, 100, 4, 120, 2, C.woodDark);
	rect(g, 99, 3, 3, 4, C.woodLight);
	rect(g, 218, 3, 3, 4, C.woodLight);
	for (const x0 of [104, 204]) {
		outlined(g, [[x0, 6, 12, 56, C.curtain]], C.ink);
		for (let x = x0 + 1; x < x0 + 12; x += 3)
			rect(g, x, 6, 1, 56, C.curtainDark);
		rect(g, x0, 40, 12, 2, C.amberDark);
	}
}

function windowFrame(g: Ctx) {
	const { X, Y, W, H } = WINDOW;
	rect(g, X - 2, Y - 2, W + 4, 2, C.frame);
	rect(g, X - 2, Y, 2, H, C.frame);
	rect(g, X + W, Y, 2, H, C.frame);
	rect(g, X - 2, Y + H, W + 4, 2, C.frame);
	outlined(g, [[X - 6, Y + H + 2, W + 12, 4, C.wood]], C.ink);
	rect(g, X - 6, Y + H + 2, W + 12, 2, C.woodTop);
}

function signFrame(g: Ctx) {
	outlined(g, [[22, 14, 38, 30, C.poster]], C.ink);
	rect(g, 22, 14, 38, 1, C.frame);
	rect(g, 22, 43, 38, 1, C.frame);
	rect(g, 22, 14, 1, 30, C.frame);
	rect(g, 59, 14, 1, 30, C.frame);
}

/** The crew's next ride, in chalk (drawLive writes it). */
function chalkboard(g: Ctx) {
	outlined(g, [[64, 12, 38, 22, C.wood]], C.ink);
	rect(g, 64, 12, 38, 1, C.woodTop);
	rect(g, 66, 14, 34, 17, C.slate);
	rect(g, 66, 31, 34, 1, C.woodDark);
	rect(g, 92, 32, 5, 1, C.paper);
}

/** The crew's pins as notes (drawLive), and room below them for what comes. */
function corkboard(g: Ctx) {
	outlined(g, [[244, 12, 26, 26, C.woodDark]], C.ink);
	rect(g, 245, 13, 24, 24, C.cork);
	for (let i = 0; i < 16; i++)
		dot(
			g,
			245 + Math.floor(hash3(i, 2, 7) * 24),
			13 + Math.floor(hash3(i, 3, 7) * 24),
			C.corkDark,
		);
}

/** A shelf over the speaker: records, a book lying flat for the owl, and a small plant. */
function wallShelf(g: Ctx) {
	outlined(g, [[274, 28, 32, 2, C.woodLight]], C.ink);
	const sleeves = [C.bookC, C.teal, C.amber, C.violet];
	sleeves.forEach((c, i) => rect(g, 276 + i * 3, 18, 3, 10, c));
	rect(g, 290, 25, 8, 3, C.bookB);
	rect(g, 290, 25, 8, 1, C.tealLight);
	rect(g, 291, 26, 7, 1, C.paper);
	rect(g, 299, 23, 6, 5, C.woodLight);
	rect(g, 299, 23, 6, 1, C.woodTop);
	line(g, 302, 23, 300, 17, C.leafLight);
	line(g, 302, 23, 305, 18, C.leaf);
}

function desk(g: Ctx, lampOn: boolean) {
	// Top, front edge and legs, with their shadow on the floor.
	rect(g, 28, 84, 72, 1, C.floorDark);
	outlined(
		g,
		[
			[28, 67, 3, 17, C.woodDark],
			[96, 67, 3, 17, C.woodDark],
			[26, 60, 75, 7, C.wood],
		],
		C.ink,
	);
	rect(g, 26, 60, 75, 1, C.woodTop);
	rect(g, 26, 61, 75, 3, C.woodLight);
	// The laptop, open toward the room.
	outlined(
		g,
		[
			[46, 45, 23, 13, C.laptop],
			[44, 58, 27, 3, C.laptopLight],
		],
		C.ink,
	);
	rect(g, 48, 47, 19, 9, C.screen);
	// The logbook beside it (lounge.md): closed, its pages to the room, a
	// ribbon over the edge. The cat's desk spot is on it.
	outlined(g, [[31, 55, 10, 4, C.bookC]], C.ink);
	rect(g, 33, 55, 5, 1, C.amber);
	rect(g, 32, 57, 9, 1, C.paper);
	rect(g, 38, 57, 1, 3, C.teal);
	// The lamp's base, stem, arm and shade.
	outlined(g, [[86, 58, 11, 2, C.trim]], C.ink);
	rect(g, 91, 46, 1, 12, C.trim);
	line(g, 91, 46, 88, 41, C.trim);
	outlined(g, [[82, 36, 13, 5, C.woodLight]], C.ink);
	rect(g, 82, 36, 13, 1, C.woodTop);
	if (lampOn) rect(g, 84, 41, 9, 1, C.amber);
}

/** The low cabinet the record player and its speaker stand on. */
function cabinet(g: Ctx) {
	rect(g, 236, 85, 71, 1, C.floorDark);
	outlined(g, [[236, 60, 71, 23, C.wood]], C.ink);
	rect(g, 236, 60, 71, 1, C.woodTop);
	rect(g, 236, 61, 71, 4, C.woodLight);
	for (const x of [240, 272]) {
		rect(g, x, 67, 30, 1, C.woodDark);
		rect(g, x, 67, 1, 13, C.woodDark);
		rect(g, x + 29, 67, 1, 13, C.woodDark);
		rect(g, x, 79, 30, 1, C.woodDark);
	}
	dot(g, 266, 73, C.amber);
	dot(g, 276, 73, C.amber);
	rect(g, 238, 83, 3, 2, C.ink);
	rect(g, 302, 83, 3, 2, C.ink);
	// The record player's box and platter.
	outlined(g, [[240, 54, 28, 6, C.trim]], C.ink);
	rect(g, 240, 54, 28, 1, C.woodTop);
	ellipse(g, 252, 56, 8, 1, C.ink);
	line(g, 264, 54, 259, 57, C.lilac);
	// The speaker: its box; the cones move with the music (drawLive).
	outlined(g, [[284, 40, 19, 20, C.speaker]], C.ink);
	rect(g, 284, 40, 19, 1, C.trim);
}

/** The plant by the desk, a size bigger for each stage of the crew's sessions together. */
function plant(g: Ctx, stage: number) {
	rect(g, 11, 84, 14, 1, C.floorDark);
	const leaves: [number, number][] = [
		[-0.5, 26],
		[-0.15, 32],
		[0.2, 30],
		[0.5, 34],
		[0.9, 28],
		[1.3, 24],
		...(stage >= 2 ? ([[-0.85, 24]] as [number, number][]) : []),
		...(stage >= 3 ? ([[1.6, 26]] as [number, number][]) : []),
	];
	leaves.forEach(([angle, length], i) => {
		const long = length - 8 + stage * 4;
		const tx = 18 + Math.sin(angle - 0.4) * long * 0.6;
		const ty = 72 - Math.cos(angle - 0.4) * long;
		line(g, 18, 72, tx, ty, i % 2 ? C.leaf : C.leafLight);
		line(g, 19, 72, tx + 1, ty, C.leafDark);
		ellipse(
			g,
			Math.round(tx),
			Math.round(ty),
			2,
			1,
			i % 2 ? C.leaf : C.leafLight,
		);
		if (stage === 4 && i % 3 === 0) {
			rect(g, Math.round(tx) - 1, Math.round(ty) - 2, 3, 1, C.heart);
			rect(g, Math.round(tx), Math.round(ty) - 3, 1, 3, C.heart);
			dot(g, Math.round(tx), Math.round(ty) - 2, C.amber);
		}
	});
	outlined(g, [[12, 72, 12, 12, C.woodLight]], C.ink);
	rect(g, 11, 72, 14, 2, C.wood);
	rect(g, 21, 74, 3, 10, C.wood);
}

/** A hundred sessions in, the plant has grown into a fig tree, figs and all. */
function figTree(g: Ctx) {
	rect(g, 9, 84, 18, 1, C.floorDark);
	line(g, 18, 72, 17, 50, C.woodDark);
	line(g, 17, 60, 11, 50, C.woodDark);
	line(g, 17, 56, 24, 50, C.woodDark);
	const leaves = [
		[10, 46],
		[14, 40],
		[17, 37],
		[9, 54],
		[16, 48],
		[24, 47],
		[27, 54],
		[21, 56],
		[12, 59],
	];
	leaves.forEach(([x, y], i) => {
		ellipse(g, x, y, 3, 2, C.leafDark);
		ellipse(g, x, y - 1, 2, 1, i % 2 ? C.leaf : C.leafLight);
		dot(g, x, y + 2, C.leafDark);
		if (i % 3 === 1) {
			dot(g, x + 2, y + 2, C.bookC);
			dot(g, x + 2, y + 1, C.violet);
		}
	});
	outlined(g, [[12, 72, 12, 12, C.woodLight]], C.ink);
	rect(g, 11, 72, 14, 2, C.wood);
	rect(g, 21, 74, 3, 10, C.wood);
}

/**
 * December: a small tree where the plant stands, its star unlit until
 * someone touches it; its lights twinkle in drawLive.
 */
function tree(g: Ctx) {
	rect(g, 9, 84, 18, 1, C.floorDark);
	for (let i = 0; i < 30; i++) {
		const w = 3 + Math.floor((i % 10) * 1.2) + Math.floor(i / 10) * 3;
		rect(g, 18 - Math.floor(w / 2), 48 + i, w, 1, i % 2 ? C.leaf : C.leafLight);
	}
	rect(g, 18, 44, 1, 4, C.amberDark);
	rect(g, 17, 45, 3, 2, C.amberDark);
	outlined(g, [[14, 78, 9, 6, C.woodLight]], C.ink);
}

/** The sofa under the window, facing the room: back, arms, four seats. */
function sofa(g: Ctx, pick?: string, dented = false) {
	const [dark, main, light, top] = (pick && SOFAS[pick]) || [
		C.sofaDark,
		C.sofa,
		C.sofaLight,
		C.sofaTop,
	];
	ellipse(g, 160, 88, 56, 2, C.floorDark);
	outlined(
		g,
		[
			[112, 60, 97, 12, main],
			[114, 72, 93, 12, main],
			[106, 64, 8, 22, main],
			[207, 64, 8, 22, main],
		],
		C.ink,
	);
	// Light on its top edges, shadow under the seat.
	rect(g, 112, 60, 97, 2, light);
	for (let x = 120; x < 206; x += 11) dot(g, x, 66, dark);
	rect(g, 114, 72, 93, 1, top);
	rect(g, 114, 73, 93, 3, light);
	for (const x of [136, 159, 182]) rect(g, x, 72, 1, 12, dark);
	rect(g, 114, 82, 93, 2, dark);
	// Worn in: the two middle seats sag where everyone sits.
	if (dented)
		for (const x of [140, 163]) {
			rect(g, x, 73, 16, 2, main);
			rect(g, x + 2, 75, 12, 1, dark);
			rect(g, x + 4, 76, 8, 1, light);
		}
	for (const x of [106, 207]) {
		rect(g, x, 64, 8, 2, top);
		rect(g, x, 84, 8, 2, dark);
		rect(g, x + 1, 86, 2, 2, C.ink);
	}
}

/**
 * A small cast-iron stove in the corner between the sofa and the cabinet,
 * its pipe into the wall under the clock. Its fire is drawLive's.
 */
function stove(g: Ctx) {
	rect(g, 217, 86, 17, 1, C.floorDark);
	outlined(
		g,
		[
			[224, 52, 3, 11, C.laptop],
			[222, 50, 7, 2, C.laptopLight],
			[219, 66, 13, 18, C.laptop],
			[218, 63, 15, 3, C.laptopLight],
		],
		C.ink,
	);
	rect(g, 224, 52, 1, 11, C.laptopLight);
	rect(g, 218, 63, 15, 1, C.cable);
	rect(g, 219, 66, 1, 18, C.laptopLight);
	// The door: a frame round its glass, the ash drawer under it, two feet.
	rect(g, 220, 68, 11, 10, C.laptopLight);
	rect(g, 221, 69, 9, 8, C.ink);
	rect(g, 221, 80, 9, 2, C.laptopLight);
	dot(g, 225, 81, C.cable);
	rect(g, 219, 84, 2, 2, C.ink);
	rect(g, 230, 84, 2, 2, C.ink);
}

/** The round rug the crew sits around. */
function rug(g: Ctx, pick?: string) {
	const [dark, main, trim] = (pick && RUGS[pick]) || [
		C.rugDark,
		C.rug,
		C.rugLine,
	];
	ellipse(g, 160, 123, 67, 23, C.ink);
	ellipse(g, 160, 122, 66, 22, dark);
	ellipse(g, 160, 122, 63, 20, main);
	ellipse(g, 160, 122, 55, 16, trim);
	ellipse(g, 160, 122, 54, 15, main);
	for (let k = -4; k <= 4; k++) {
		const x = 160 + k * 12;
		const y = 122 + (k % 2 ? 9 : -9);
		dot(g, x, y - 1, trim);
		rect(g, x - 1, y, 3, 1, trim);
		dot(g, x, y + 1, trim);
	}
}

/** The low table on the rug, two mugs and a bowl on it; worn in, a mug's ring. */
function table(g: Ctx, ringed = false) {
	ellipse(g, 160, 126, 24, 2, C.rugDark);
	outlined(
		g,
		[
			[140, 120, 2, 6, C.woodDark],
			[178, 120, 2, 6, C.woodDark],
			[138, 110, 45, 10, C.wood],
		],
		C.ink,
	);
	rect(g, 138, 110, 45, 1, C.woodTop);
	rect(g, 138, 111, 45, 6, C.woodLight);
	if (ringed) {
		rect(g, 166, 112, 3, 1, C.wood);
		rect(g, 166, 115, 3, 1, C.wood);
		rect(g, 165, 113, 1, 2, C.wood);
		rect(g, 169, 113, 1, 2, C.wood);
	}
	outlined(
		g,
		[
			[146, 106, 4, 5, C.teal],
			[171, 106, 4, 5, C.heart],
		],
		C.ink,
	);
	ellipse(g, 160, 109, 5, 1, C.ink);
	rect(g, 156, 108, 9, 1, C.amber);
	dot(g, 158, 107, C.amberDark);
	dot(g, 162, 107, C.amberDark);
	// The lantern: its flame is drawLive's.
	outlined(g, [[177, 104, 4, 6, C.woodDark]], C.ink);
	rect(g, 178, 105, 2, 4, C.amberDark);
	rect(g, 177, 103, 4, 1, C.woodTop);
}

/** Worn in most of all: the floor in front of the sofa gone pale under everyone's feet. */
function wornFloor(g: Ctx) {
	for (let y = 89; y <= 98; y++)
		for (let x = 106; x <= 214; x++) {
			// Thickest in the middle of the path, thinning at its ends and edges.
			const edge = y < 91 || y > 96 || x < 116 || x > 204;
			const r = hash3(x, y, 13);
			if (r < (edge ? 0.12 : 0.3)) rect(g, x, y, 1, 1, C.litFloor);
			else if (r < (edge ? 0.3 : 0.7)) rect(g, x, y, 1, 1, C.floorLight);
		}
}

/**
 * The km stone (lounge.md): a white roadside marker post on the floor, its
 * black band and amber reflector, and a brass plate on it for each 1'000 km
 * the crew's board riders rode in its sessions.
 */
function kmStone(g: Ctx, plates: number) {
	const x = STONE_X;
	const y = STONE_Y;
	ellipse(g, x + 4, y, 6, 1, C.floorDark);
	// The post, its top cut on a slant toward the road.
	outlined(
		g,
		[
			[x, y - 15, 8, 15, C.paper],
			[x, y - 16, 5, 1, C.paper],
		],
		C.ink,
	);
	rect(g, x + 6, y - 15, 2, 15, C.lilac);
	rect(g, x, y - 12, 8, 3, C.ink);
	rect(g, x + 2, y - 12, 3, 2, C.amber);
	// Up to six plates, two to a row, from the foot up.
	for (let i = 0; i < Math.min(6, plates); i++)
		rect(
			g,
			x + 1 + (i % 2) * 3,
			y - 3 - Math.floor(i / 2) * 2,
			2,
			1,
			C.amberDark,
		);
}

/** A neon bicycle in the sign's frame, unlocked by time together. */
function neonBike(g: Ctx, c: string) {
	ring(g, 31, 33, 6, c);
	ring(g, 53, 33, 6, c);
	line(g, 31, 33, 39, 24, c);
	line(g, 39, 24, 48, 24, c);
	line(g, 48, 24, 53, 33, c);
	line(g, 39, 24, 42, 33, c);
	line(g, 31, 33, 42, 33, c);
	line(g, 42, 33, 48, 24, c);
	line(g, 39, 24, 38, 21, c);
	rect(g, 36, 21, 4, 1, c);
	line(g, 48, 24, 49, 20, c);
	rect(g, 49, 20, 3, 1, c);
}

/** What moves on the wall and the furniture, over drawBack's picture. */
export function drawLive(g: Ctx, s: SceneInput) {
	signBars(g, s);
	chalk(g, s);
	notes(g, s);
	medals(g, s);
	clock(g, s);
	laptop(g, s);
	mug(g, s);
	deck(g, s);
	fishBowl(g, s);
	fire(g, s);
	lantern(g, s);
	if (s.season === 'winter') treeLights(g, s);
	else if (s.bloom) bloom(g);
	if (s.day?.christmasEve) drawPresents(g, s);
	if (s.day?.raebeli) drawRaebeli(g, s);
	if (s.club.togetherSec >= STAMMTISCH_HOURS * 3600) drawStammtisch(g);
	if (s.day?.escalade) drawMarmite(g, s);
	else if (s.fondue) {
		drawFondue(g, s);
		drawDip(g, s);
	} else if (s.pizza) pizza(g);
	else if (s.day?.breakfast)
		drawBreakfast(g, s.day.breakfast, s.today?.bites ?? 0);
	if (s.day?.advent) drawAdvent(g, s);
	if (s.season === 'halloween') drawPumpkin(g, s);
	if (s.owl) owl(g, s);
	if (hasFront(s.w, s.h, s.cinema)) arcade(g, s);
}

/** The table's lantern: a flame two pixels wide that never quite holds still. */
function lantern(g: Ctx, s: SceneInput) {
	const lean = s.still ? 0 : Math.floor(hash3(Math.floor(s.t * 4), 2, 5) * 2);
	rect(g, 178, 105, 2, 4, C.amber);
	rect(g, 178 + lean, 106, 1, 2, C.bulb);
}

/**
 * The goldfish on the cabinet swims to and fro; tapped, it jumps. Fed five
 * times running it turns gold for the day, and on 1 April a rubber duck
 * floats over it.
 */
function fishBowl(g: Ctx, s: SceneInput) {
	ellipse(g, 275, 55, 6, 5, C.ink);
	ellipse(g, 275, 55, 5, 4, C.bookB);
	rect(g, 271, 51, 9, 1, C.tealLight);
	rect(g, 272, 53, 1, 2, C.paper);
	const swim = s.still ? 0 : Math.round(Math.sin(s.t * 1.3) * 2);
	const hop =
		s.fishJump && !s.still ? Math.round(Math.sin(s.t * 9) * 3) - 4 : 0;
	const left = !s.still && Math.cos(s.t * 1.3) < 0;
	const gold = !!s.today?.gold;
	rect(g, 274 + swim, 56 + hop, 3, 2, gold ? C.bulb : C.amber);
	rect(
		g,
		left ? 277 + swim : 273 + swim,
		56 + hop,
		1,
		2,
		gold ? C.amber : C.amberDark,
	);
	if (gold && (s.still || Math.floor(s.t * 3) % 4 === 0))
		dot(g, 275 + swim, 56 + hop, C.star);
	if (!s.still && Math.floor(s.t * 2) % 3 === 0)
		rect(g, 276 + swim, 52, 1, 1, C.paper);
	if (s.day?.aprilFool) {
		const bob = !s.still && Math.floor(s.t * 1.5) % 2 === 0 ? 1 : 0;
		rect(g, 276, 49 + bob, 4, 2, C.amber);
		rect(g, 278, 47 + bob, 2, 2, C.amber);
		dot(g, 280, 48 + bob, C.amberDark);
		dot(g, 279, 47 + bob, C.ink);
	}
}

/** How tall the flames stand in each of the glass's nine columns: highest in the middle. */
const FLAME = [1, 3, 4, 5, 6, 5, 4, 3, 1];

/**
 * The stove's glass: cold, a glint; lit, flames over two logs, white-hot
 * at the root and red at the tips, every column its own height on every
 * sixth of a second, and their light on the floor.
 */
function fire(g: Ctx, s: SceneInput) {
	if (!s.fire) {
		dot(g, 222, 70, C.cable);
		return;
	}
	const k = s.still ? 0 : Math.floor(s.t * 6);
	pool(g, 226, 91, 26 + Math.floor(hash3(k, 7, 3) * 5), 6, C.litFloor, 0.7);
	FLAME.forEach((tall, c) => {
		const h = Math.max(
			1,
			Math.min(7, tall + Math.floor(hash3(k, c, 31) * 3) - 1),
		);
		for (let r = 0; r < h; r++)
			dot(
				g,
				221 + c,
				75 - r,
				r < h * 0.4 ? C.bulb : r < h * 0.75 ? C.amber : C.amberDark,
			);
	});
	rect(g, 221, 76, 4, 1, C.woodLight);
	rect(g, 226, 76, 4, 1, C.woodLight);
	dot(g, 225, 76, C.amberDark);
}

/** Touched, the plant flowers for a while. */
function bloom(g: Ctx) {
	for (const [x, y] of [
		[13, 46],
		[22, 40],
		[27, 52],
	]) {
		rect(g, x - 1, y, 3, 1, C.heart);
		rect(g, x, y - 1, 1, 3, C.heart);
		rect(g, x, y, 1, 1, C.amber);
	}
}

/** Friday from five, the bowl on the table is a pizza. */
function pizza(g: Ctx) {
	ellipse(g, 160, 112, 9, 3, C.ink);
	ellipse(g, 160, 112, 8, 2, C.amberDark);
	ellipse(g, 160, 112, 6, 1, C.amber);
	for (const x of [156, 160, 164])
		rect(g, x, 112 - (x % 3 ? 1 : 0), 1, 1, C.heart);
}

/** The owl's left edge and the row under its feet: on the shelf's book. */
export const OWL = { x: 290, y: 25 } as const;

/** Past midnight an owl keeps the shelf, on the book, blinking now and then. */
function owl(g: Ctx, s: SceneInput) {
	const { x, y } = OWL;
	outlined(
		g,
		[
			[x, y - 8, 7, 8, C.wood],
			[x, y - 9, 1, 1, C.wood],
			[x + 6, y - 9, 1, 1, C.wood],
		],
		C.ink,
	);
	rect(g, x + 1, y - 3, 5, 3, C.woodLight);
	const shut = !s.still && s.t % 5 < 0.2;
	rect(g, x + 1, y - 6, 2, shut ? 1 : 2, C.amber);
	rect(g, x + 4, y - 6, 2, shut ? 1 : 2, C.amber);
	dot(g, x + 3, y - 4, C.amberDark);
}

/** The arcade's attract loop, a little road and a rider; tapped, the rider races. */
function arcade(g: Ctx, s: SceneInput) {
	const x0 = 226;
	const y0 = FRONT_Y - 33;
	const speed = s.arcade ? 24 : 6;
	const run = s.still ? 0 : s.t * speed;
	rect(g, x0, y0 + 8, 15, 1, C.grid);
	for (let i = 0; i < 4; i++)
		rect(g, x0 + ((Math.floor(run) + i * 4) % 15), y0 + 9, 2, 1, C.lilac);
	const rx = x0 + (s.arcade ? Math.floor(run / 3) % 13 : 6);
	rect(g, rx, y0 + 5, 2, 2, C.teal);
	rect(g, rx, y0 + 3, 2, 2, C.heart);
	if (s.arcade) text(g, '1', x0 + 1, y0 + 1, C.amber);
	else if (s.club.records.length) {
		// Each record in turn, the holder's letters, then the score.
		const beat = s.still ? 0 : Math.floor(s.t / 2.5);
		const rec = s.club.records[Math.floor(beat / 2) % s.club.records.length];
		const said = beat % 2 ? String(rec.score).slice(0, 4) : rec.initials;
		text(g, said, x0, y0, beat % 2 ? C.amber : C.tealLight);
	}
}

/** The sign's neon; on 1 April it hangs upside down in its frame. */
function signBars(g: Ctx, s: SceneInput) {
	g.save();
	if (s.day?.aprilFool) {
		g.translate(0, 57);
		g.scale(1, -1);
	}
	neon(g, s);
	g.restore();
}

function neon(g: Ctx, s: SceneInput) {
	if (s.club.picks.sign === 'sign.bike') {
		neonBike(g, pulseOf(s) > 0.5 ? C.tealLight : C.teal);
		return;
	}
	if (s.club.picks.sign === 'sign.initial') {
		// The crew's letter in neon, a shade dimmer between the beats.
		const lit = pulseOf(s) > 0.5 ? C.tealLight : C.teal;
		bigGlyph(g, s.club.initial, 32, 18, 4, lit);
		return;
	}
	SIGN_BARS.forEach((tall, i) => {
		const level = pulseOf({ ...s, beat: s.beat + i * 0.13, t: s.t + i });
		const h = Math.max(3, Math.round(tall * (0.55 + 0.45 * level)));
		rect(g, 25 + i * 7, 40 - h, 4, h, C.teal);
		rect(g, 25 + i * 7, 40 - h, 4, 1, C.tealLight);
	});
}

/** The next ride in chalk, or the board asking for one. */
function chalk(g: Ctx, s: SceneInput) {
	const { plan } = s.club;
	const lines = plan ? [plan.day, plan.time] : ['NEXT', 'RIDE?'];
	lines.forEach((line, i) =>
		text(
			g,
			line,
			83 - Math.floor(textWidth(line) / 2),
			16 + i * 7,
			i ? C.paper : C.amber,
		),
	);
}

/** One note a pin, up to six: a colour each and a pin through it. */
function notes(g: Ctx, s: SceneInput) {
	const hues = [C.paper, C.amber, C.tealLight, C.heart, C.bulb, C.lilac];
	for (let i = 0; i < Math.min(6, s.club.pins); i++) {
		const x = 247 + (i % 3) * 7 + Math.floor(hash3(i, 1, 3) * 2);
		const y = 15 + Math.floor(i / 3) * 7 + Math.floor(hash3(i, 2, 3) * 2);
		rect(g, x, y, 5, 5, hues[i]);
		rect(g, x + 1, y + 2, 3, 1, C.cable);
		dot(g, x + 2, y, C.red);
	}
	const race = s.day?.jersey ?? '';
	const slide = s.today?.slide;
	// A polaroid of each of the last sessions: a dot for each who rode it.
	// A new one drops onto the board the first time this screen sees it.
	s.club.polaroids.slice(0, race ? 1 : 3).forEach((riders, i) => {
		const x = 246 + i * 8;
		const y =
			28 - (!i && slide !== undefined ? Math.round((1 - slide) ** 2 * 16) : 0);
		rect(g, x, y, 7, 8, C.paper);
		rect(g, x + 1, y + 1, 5, 4, C.slate);
		for (let n = 0; n < Math.min(5, riders); n++)
			dot(g, x + 1 + n, y + 4, C.amber);
		dot(g, x + 3, y, C.red);
	});
	if (race) {
		// While a race runs, its leader's jersey, pinned beside the last polaroid.
		jersey(g, 254, 29, race);
		dot(g, 260, 29, C.red);
	}
}

/** The crew's medals, down the wall between the clock and the corkboard. */
function medals(g: Ctx, s: SceneInput) {
	for (let i = 0; i < Math.min(5, s.club.medals); i++) {
		const x = 237 + (i % 2) * 3;
		const y = 12 + i * 6;
		rect(g, x + 1, y, 1, 2, C.redLight);
		rect(g, x, y + 2, 3, 3, C.ink);
		dot(g, x + 1, y + 3, C.amber);
	}
}

/** A cuckoo clock: on the hour, or when clicked, the bird comes out. */
function clock(g: Ctx, s: SceneInput) {
	for (let i = 0; i < 6; i++)
		rect(g, 221 + i, 17 - i, 12 - i * 2, 1, C.woodLight);
	outlined(g, [[219, 18, 15, 20, C.wood]], C.ink);
	rect(g, 224, 19, 5, 3, C.ink);
	if (s.cuckoo && (s.still || Math.floor(s.t * 2) % 2 === 0)) {
		rect(g, 224, 14, 5, 4, C.amber);
		dot(g, 223, 15, C.bookC);
		dot(g, 225, 15, C.ink);
	}
	const hour = (((s.hours % 12) + s.minutes / 60) / 12) * Math.PI * 2;
	const minute = (s.minutes / 60) * Math.PI * 2;
	disc(g, 226, 29, 5, C.paper);
	ring(g, 226, 29, 5, C.trim);
	line(
		g,
		226,
		29,
		226 + Math.sin(hour) * 2.5,
		29 - Math.cos(hour) * 2.5,
		C.ink,
	);
	line(
		g,
		226,
		29,
		226 + Math.sin(minute) * 4,
		29 - Math.cos(minute) * 4,
		C.frame,
	);
	const swing = s.still ? 0 : Math.round(Math.sin(s.t * Math.PI) * 2);
	line(g, 226, 38, 226 + swing, 45, C.trim);
	rect(g, 225 + swing, 45, 3, 2, C.amber);
}

/**
 * The laptop's code scrolls a line every half second. While the crew has a
 * session running it shows that instead: LIVE, and a bar for each rider.
 */
function laptop(g: Ctx, s: SceneInput) {
	if (s.club.live > 0) {
		if (s.still || Math.floor(s.t * 2) % 2 === 0)
			text(g, 'LIVE', 50, 48, C.redLight);
		for (let i = 0; i < Math.min(5, s.club.live); i++)
			rect(g, 50 + i * 3, 54, 2, 1, C.teal);
		return;
	}
	const scroll = s.still ? 0 : Math.floor(s.t * 2);
	for (let i = 0; i < 4; i++) {
		const n = i + scroll;
		const indent = Math.floor(hash3(n, 1, 2) * 3) * 2;
		const length = 4 + Math.floor(hash3(n, 3, 4) * 12);
		const hue = [C.violet, C.teal, C.lilac][Math.floor(hash3(n, 5, 6) * 3)];
		rect(g, 50 + indent, 48 + i * 2, Math.min(length, 16 - indent), 1, hue);
	}
}

/** The mug and its steam, or on the floor where the cat put it. */
function mug(g: Ctx, s: SceneInput) {
	if (s.mugDown) {
		outlined(g, [[30, 94, 7, 4, C.lilac]], C.ink);
		rect(g, 38, 96, 6, 1, C.tealLight);
		return;
	}
	outlined(
		g,
		[
			[76, 53, 6, 7, C.lilac],
			[82, 55, 2, 3, C.lilac],
		],
		C.ink,
	);
	rect(g, 76, 53, 6, 1, C.paper);
	for (let i = 0; i < 3; i++)
		dot(
			g,
			78 + (s.still ? 0 : Math.round(Math.sin(s.t * 2 + i * 1.7))),
			50 - i * 2,
			C.lilac,
		);
}

/** The record player is the deck: it turns while something plays, its label the style. */
function deck(g: Ctx, s: SceneInput) {
	const label = {
		'': C.amber,
		mix: C.heart,
		chip: C.teal,
		ambient: C.lilac,
		synthwave: C.violet,
		acoustic: C.woodLight,
	};
	rect(g, 251, 56, 3, 1, label[s.radio]);
	if (s.playing && !s.still) {
		// A scratch runs the platter back, fast.
		const a = s.scratch ? -s.t * 14 : s.t * 3.5;
		dot(
			g,
			252 + Math.round(Math.cos(a) * 6),
			56 + Math.round(Math.sin(a)),
			C.cable,
		);
	}
	dot(g, 266, 58, s.playing ? C.teal : C.woodDark);
	// The speaker's cone moves on the kick.
	const pump =
		s.playing && s.pulsing && !s.still ? Math.round(pulseOf(s) * 1.4) : 0;
	disc(g, 293, 53, 4 + pump, C.ink);
	ring(g, 293, 53, 4 + pump, C.woodLight);
	disc(g, 293, 45, 2, C.ink);
}

/** The tree's lights; touched, its star shines and every light comes on. */
function treeLights(g: Ctx, s: SceneInput) {
	const hues = [C.heart, C.bulb, C.tealLight];
	for (let i = 0; i < 8; i++) {
		const on = s.still || s.bloom || Math.floor(s.t + i * 0.7) % 3 !== 0;
		if (on)
			dot(g, 13 + Math.floor(hash3(i, 4, 4) * 11), 52 + i * 3, hues[i % 3]);
	}
	if (!s.bloom) return;
	pool(g, 18, 46, 8, 6, C.bulb, 0.35);
	rect(g, 18, 43, 1, 7, C.bulb);
	rect(g, 15, 46, 7, 1, C.bulb);
	rect(g, 17, 45, 3, 3, C.bulb);
	dot(g, 18, 46, C.star);
	const glint = s.still || Math.floor(s.t * 3) % 2 === 0;
	for (const [dx, dy] of [
		[-2, -2],
		[2, -2],
		[-2, 2],
		[2, 2],
	])
		if (glint) dot(g, 18 + dx, 46 + dy, C.paper);
}

/** How dark the room is with the lamp on or off under a sky; a lit stove lifts a third of it. */
export function shadeFor(
	lampOn: boolean,
	sky: Sky,
	fireLit = false,
	neon = false,
): number {
	if (neon) return 0.06;
	// A day needs no lamp: the window lights the room.
	const dark =
		sky === 'day'
			? 0
			: lampOn
				? sky === 'night'
					? 0.12
					: 0
				: sky === 'night'
					? 0.18
					: 0.1;
	return fireLit ? dark * 0.65 : dark;
}

const tints = new Map<string, string>();

/**
 * What the room is multiplied by at `shade`: white for none, toward a cool
 * night blue (the moon's colour taken halfway into the shadow) as it darkens.
 */
export function nightTint(shade: number): string {
	const k = Math.min(1, shade * 1.3);
	const key = `${C.moon}${C.shade}${k.toFixed(2)}`;
	let made = tints.get(key);
	if (!made) {
		const ch = (hex: string, i: number) =>
			parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
		made = `rgb(${[0, 1, 2]
			.map((i) => {
				const night = (ch(C.moon, i) + ch(C.shade, i)) / 2;
				return Math.round(255 - (255 - night) * k);
			})
			.join(',')})`;
		tints.set(key, made);
	}
	return made;
}

/**
 * With the lamp off, the room darkens and the window stays as bright. A lit
 * stove washes the room warm: an amber a few percent strong that breathes
 * by one percent, far under anything that could flash (WCAG 2.3.1).
 */
export function drawShade(g: Ctx, s: SceneInput, ox: number, oy: number) {
	const { X, Y, W, H } = WINDOW;
	const veil = (colour: string, alpha: number) => {
		g.globalAlpha = alpha;
		g.fillStyle = colour;
		g.beginPath();
		g.rect(0, 0, s.w, s.h);
		g.rect(ox + X, oy + Y, W, H);
		g.fill('evenodd');
		g.globalAlpha = 1;
	};
	// Multiplied rather than laid over: the dark takes light away and keeps
	// each colour and its contrast, where a translucent veil greys it all.
	if (s.shade >= 0.005) {
		g.globalCompositeOperation = 'multiply';
		veil(nightTint(s.shade), 1);
		g.globalCompositeOperation = 'source-over';
	}
	if (s.fire) {
		const breath = s.still ? 0.5 : hash3(Math.floor(s.t * 5), 1, 9);
		veil(C.amberDark, 0.06 + breath * 0.01);
	}
}

/**
 * The projector screen on its roller: the player or the shared picture sits
 * on the dark cloth, in the page over this canvas, so nothing is ever drawn
 * on it.
 */
export function drawScreen(
	g: Ctx,
	{ x, y, w, h }: { x: number; y: number; w: number; h: number },
) {
	rect(g, x - 2, y - 2, w + 4, h + 4, C.ink);
	rect(g, x - 1, y - 1, w + 2, h + 2, C.star);
	rect(g, x, y, w, h, C.ink);
	rect(g, x - 5, y - 5, w + 10, 4, C.ink);
	rect(g, x - 4, y - 4, w + 8, 2, C.woodDark);
	rect(g, x - 7, y - 6, 3, 6, C.ink);
	rect(g, x + w + 4, y - 6, 3, 6, C.ink);
	rect(g, x + Math.floor(w / 2) - 4, y + h + 2, 8, 2, C.ink);
	rect(g, x + Math.floor(w / 2) - 3, y + h + 2, 6, 1, C.woodDark);
}
