// The lines a ride crosses under an arch: a finish, a lap's end and the top
// of a climb. Where each lies along the road, and when the one ahead goes
// off: early enough that its paper is in the air as you ride under it.
import { at } from '#lib/road/along.ts';
import type { Route } from '#lib/road/route.ts';
import type { Arch } from './setpieces';

/** An arch's line along the ridden road. `kind` is what is painted on the asphalt under it. */
export type Line = {
	m: number;
	kind: 'start' | 'finish' | 'kom';
	/** Crossing it is a moment: a finish, a lap ridden, a climb topped. */
	won: boolean;
};

/** The road passes under an arch where its line comes this near the arch's middle, metres. */
const UNDER_M = 3;
/** A climb is topped, not come back over, where the road came up this much to it since it last passed there, or in this far, metres. */
const CAME_UP = { by: 20, within: 5000 };
/** A lap shorter than this is a track's: no finish of its own each time round. */
const LAP_M = 3000;

/** Every line on `route`, in the order it is ridden. `finish`: its end carries an arch. */
export function linesOf(
	route: Route,
	arches: readonly Pick<Arch, 'x' | 'z'>[],
	finish: boolean,
): Line[] {
	const out: Line[] = [
		{ m: 0, kind: 'start', won: route.loop && route.length >= LAP_M },
	];
	// An arch may stand between two samples.
	const under = Math.hypot(UNDER_M, route.step / 2);
	for (const a of arches) {
		// An out and back rides under it twice: a line for each pass.
		let best = under;
		let m = -1;
		let last = 0;
		const close = () => {
			if (m >= 0) {
				// Halved in on its nearest metre: the paint lies under it.
				const off = (d: number) => {
					const p = at(route, d);
					return Math.hypot(p.x - a.x, p.z - a.z);
				};
				for (let by = route.step / 2; by >= 0.25; by /= 2)
					m = [m, m - by, m + by].reduce((b, d) => (off(d) < off(b) ? d : b));
				const top = at(route, m).ele;
				// Back down the road to where it lies that much lower, or higher: up from there, or down.
				let won = false;
				const since = Math.max(last, m - CAME_UP.within);
				for (let d = m; d >= since; d -= route.step) {
					const by = top - at(route, d).ele;
					won = by > CAME_UP.by;
					if (won || by < -CAME_UP.by) break;
				}
				out.push({ m, kind: 'kom', won });
				last = m;
			}
			best = under;
			m = -1;
		};
		for (let i = 0; i < route.x.length; i++) {
			const off = Math.hypot(route.x[i] - a.x, route.z[i] - a.z);
			if (off < best) {
				best = off;
				m = i * route.step;
			} else if (off > under + route.step) close();
		}
		close();
	}
	if (finish && !route.loop)
		out.push({ m: route.length, kind: 'finish', won: true });
	return out.sort((a, b) => a.m - b.m);
}

/** Seconds before the crossing a line goes off, and the metres it is held between at a crawl and in a sprint. */
const EARLY_S = 1.4;
const EARLY_M = [4, 18] as const;
/** Off its place by this much in one frame, you were set down there and rode over nothing. */
const JUMP_M = 50;

/** Watches the lines that are won: `step` answers the one that goes off now, once each time you ride up to it. */
export function watchLines(route: Route, lines: readonly Line[]) {
	const won = lines.filter((l) => l.won);
	const ahead = (m: number, d: number) =>
		route.loop
			? (((m - d) % route.length) + route.length) % route.length
			: m - d;
	let was = NaN;
	let done: Line | null = null;
	return (d: number, v: number): Line | null => {
		const set = !(Math.abs(d - was) < JUMP_M);
		was = d;
		if (done) {
			const gap = ahead(done.m, d);
			const behind = route.loop ? route.length - gap : -gap;
			if (Math.min(Math.abs(gap), Math.abs(behind)) > JUMP_M) done = null;
		}
		const early = Math.min(EARLY_M[1], Math.max(EARLY_M[0], v * EARLY_S));
		const line = won.find((l) => {
			const gap = ahead(l.m, d);
			return l !== done && gap >= 0 && gap <= early;
		});
		if (!line) return null;
		done = line;
		return set || v < 0.5 ? null : line;
	};
}
