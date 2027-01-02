// The roadside's chalk on the road (#3029, ADR-0064): Jan's six stamps,
// painted on the asphalt where the hub put them and gone once the bunch
// rides over them. Scenery, never live data: in the road line's colour, lit
// by the sky as the road's own paint is (ADR-0072), and nothing glows.
import * as THREE from 'three';
import type { Chalk } from '#lib/channel/bunch-view.ts';
import type { RoadsideStamp } from '#lib/protocol.ts';
import { at } from '#lib/road/along.ts';
import { type Route } from '#lib/road/route.ts';
import { roundaboutsOf } from './designed';
import { disposeTree } from './dispose';
import { tag } from './family';
import { FONT, paintedTexture } from './furniture';
import { asDrawn, layPaint } from './road-paint';
import type { Style } from './styles';
import { ROAD_W } from './terrain/road-profile';

// ponytail: a look, not a rule — chalk on the road's left half, beside the
// riders' line as v2-erg paints its road words: a bunch rides centred and a
// rider alone keeps right, so up to three abreast clears it (a bigger bunch's
// outer lane rides over its edge). Stretched four to one along the road, as
// road paint is, so a rider's low eye sees the shape whole; tune it on a climb.
const ACROSS = ROAD_W * 0.22;
const ALONG = ACROSS * 4;
/** Rows of corners along a stamp, so it bends with the road: one every 0.7 m. */
const ROWS = 8;
/** The stamp's centre, metres left of the road's middle, a hand inside the edge. */
export const BESIDE = ROAD_W / 2 - ACROSS / 2 - 0.2;
const W = 256;
const H = 128;

/** The words a stamp chalks; the glyph stamps draw a shape instead. */
const WORDS: Partial<Record<RoadsideStamp, string>> = {
	allez: 'ALLEZ',
	hopp: 'HOPP',
};

function draw(
	x: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
	stamp: RoadsideStamp,
	letter: string,
	chalk: string,
) {
	x.fillStyle = chalk;
	x.strokeStyle = chalk;
	x.lineWidth = 14;
	x.lineJoin = 'round';
	x.textAlign = 'center';
	x.textBaseline = 'middle';
	const word = WORDS[stamp] ?? (stamp === 'initial' ? letter : '');
	if (word) {
		x.font = `bold ${word.length > 1 ? 84 : 112}px ${FONT}`;
		x.fillText(word, W / 2, H / 2 + 6);
		return;
	}
	x.beginPath();
	if (stamp === 'arrow') {
		// Up the road: the way the riders go.
		x.moveTo(W / 2, 10);
		x.lineTo(W / 2 + 44, 58);
		x.lineTo(W / 2 + 16, 58);
		x.lineTo(W / 2 + 16, 118);
		x.lineTo(W / 2 - 16, 118);
		x.lineTo(W / 2 - 16, 58);
		x.lineTo(W / 2 - 44, 58);
		x.closePath();
		x.fill();
	} else if (stamp === 'heart') {
		x.moveTo(W / 2, 116);
		x.bezierCurveTo(W / 2 - 78, 60, W / 2 - 54, 6, W / 2, 34);
		x.bezierCurveTo(W / 2 + 54, 6, W / 2 + 78, 60, W / 2, 116);
		x.fill();
	} else if (stamp === 'cowbell') {
		x.moveTo(W / 2 - 26, 22);
		x.lineTo(W / 2 + 26, 22);
		x.lineTo(W / 2 + 44, 100);
		x.lineTo(W / 2 - 44, 100);
		x.closePath();
		x.stroke();
		x.beginPath();
		x.arc(W / 2, 112, 10, 0, Math.PI * 2);
		x.fill();
	}
}

/**
 * How far left of the road's middle a stamp at metre `m` lies. The road ridden
 * cuts up to 2 m inside a roundabout's ring, so there the stamp moves right by
 * as much, or it would hang over the ring's inner edge. A bunch rides over it
 * there: its line leaves no room for a stamp beside it.
 */
function besideAt(road: Route, m: number) {
	let cut = 0;
	for (const ring of roundaboutsOf(road.scene))
		for (const d of [m - ALONG / 2, m, m + ALONG / 2]) {
			const p = at(road, d);
			cut = Math.max(cut, ring.r - Math.hypot(p.x - ring.x, p.z - ring.z));
		}
	return BESIDE - cut;
}

/** One stamp on the road beside the riders' line at its metre, reading up the road. */
function stampMesh(road: Route, m: number, c: Chalk, chalk: string) {
	// On a road with two ends it lies whole on its lap: the next lap's start may be a mountain away.
	const reach = ALONG / 2;
	const u = road.loop ? m : Math.min(Math.max(m, reach), road.length - reach);
	const paint = new THREE.PlaneGeometry(ACROSS, ALONG, 1, ROWS);
	const mesh = new THREE.Mesh(
		paint,
		// The road's paint is Lambert (roadMaterial): the same light, the same tone.
		new THREE.MeshLambertMaterial({
			map: paintedTexture(W, H, (x) => draw(x, c.stamp, c.letter, chalk)),
			transparent: true,
			depthWrite: false,
			userData: { softLight: true },
			// Laid on the asphalt, never fighting it for the same depth.
			polygonOffset: true,
			polygonOffsetFactor: -2,
		}),
	);
	layPaint(mesh, paint, road, u, besideAt(road, u));
	mesh.userData.stamp = c.stamp;
	return tag('dressing', mesh, 'chalk');
}

export function makeChalk(route: Route, style: Style) {
	const group = new THREE.Group();
	const road = asDrawn(route);
	const drawn = new Map<string, THREE.Mesh>();
	return {
		group,
		/** The chalk on this tick's road: new stamps painted, ridden-over ones gone. */
		update(chalk: readonly Chalk[]) {
			const keep = new Set(chalk.map((c) => c.key));
			for (const [key, mesh] of drawn)
				if (!keep.has(key)) {
					group.remove(mesh);
					disposeTree(mesh);
					drawn.delete(key);
				}
			for (const c of chalk)
				if (!drawn.has(c.key)) {
					const mesh = stampMesh(
						road,
						route.loop ? c.u % route.length : c.u,
						c,
						style.road.line,
					);
					group.add(mesh);
					drawn.set(c.key, mesh);
				}
		},
	};
}
export type ChalkLayer = ReturnType<typeof makeChalk>;
