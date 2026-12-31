import * as THREE from 'three';
import type { Route } from '#lib/road/route.ts';
import {
	boardMaterial,
	paintedTexture,
	paintSign,
	type Painting,
} from './furniture';
import { sceneOf } from './designed';
import { snowBankAt, yOf } from './geometry';
import type { Sign } from './setpieces';
import type { Style } from './styles';

/**
 * The ride's signs as the GPU draws them (#3642): every post,
 * leg and frame one BatchedMesh tinted per instance, every painted face a
 * slot of an atlas page drawn as one more. A tile's boards come and go with
 * its props (stage.ts).
 */

/**
 * A face's slot: each face is painted at its own size, stretched into one, and
 * stretched back onto its board.
 * ponytail: a tile's faces re-upload their whole 8 MB page; per-slot uploads if a tile's arrival stalls a ride.
 */
const SLOT_W = 1024;
const SLOT_H = 256;
const COLS = 2;
const ROWS = 4;
/** UV inset, in pixels, so a page's far mips blend little of a neighbour's face. */
const INSET = 4;
/** Frames the batch makes room for at first; it grows by half when it runs out. */
const ROOM = 128;
/** A face stands this far off its frame, so the two never fight for depth. */
const LIFT = 0.01;
/** A sign's legs reach this far into the ground. */
const LEG_FOOT = 1.2;

type Paint = (x: NonNullable<Painting['x']>) => void;
type Page = {
	mesh: THREE.BatchedMesh;
	tex: THREE.Texture;
	x: NonNullable<Painting['x']> | null;
	/** Each slot's quad, by slot. */
	quads: number[];
	free: number[];
};
type Member =
	{ mesh: THREE.BatchedMesh; id: number } | { page: Page; slot: number };

export function batchBoards(route: Route, style: Style) {
	const root = new THREE.Group();
	const shapes = [
		new THREE.BoxGeometry(),
		new THREE.CylinderGeometry(1, 1, 1, 6),
	];
	const frames = new THREE.BatchedMesh(
		ROOM,
		shapes.reduce((n, g) => n + g.attributes.position.count, 0),
		shapes.reduce((n, g) => n + g.index!.count, 0),
		new THREE.MeshLambertMaterial(),
	);
	frames.frustumCulled = false; // its instances are culled one by one
	frames.sortObjects = false;
	const [box, post] = shapes.map((g) => {
		const id = frames.addGeometry(g);
		g.dispose();
		return id;
	});
	root.add(frames);
	const pages: Page[] = [];

	function newPage(): Page {
		let x: Page['x'] = null;
		const tex = paintedTexture(COLS * SLOT_W, ROWS * SLOT_H, (c) => (x = c));
		const mesh = new THREE.BatchedMesh(
			2 * COLS * ROWS,
			4 * COLS * ROWS,
			6 * COLS * ROWS,
			boardMaterial(tex),
		);
		mesh.frustumCulled = false;
		mesh.sortObjects = false;
		const quads = Array.from({ length: COLS * ROWS }, (_, slot) => {
			const q = new THREE.PlaneGeometry();
			const [c, r] = [slot % COLS, Math.floor(slot / COLS)];
			const u0 = (c * SLOT_W + INSET) / (COLS * SLOT_W);
			const u1 = ((c + 1) * SLOT_W - INSET) / (COLS * SLOT_W);
			// A canvas texture is flipped: v = 1 is the canvas's top row.
			const v1 = 1 - (r * SLOT_H + INSET) / (ROWS * SLOT_H);
			const v0 = 1 - ((r + 1) * SLOT_H - INSET) / (ROWS * SLOT_H);
			const uv = q.attributes.uv;
			for (let i = 0; i < uv.count; i++)
				uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
			const id = mesh.addGeometry(q);
			q.dispose();
			return id;
		});
		const page = {
			mesh,
			tex,
			x,
			quads,
			free: quads.map((_, i) => i).reverse(),
		};
		pages.push(page);
		root.add(mesh);
		return page;
	}

	const base = new THREE.Matrix4();
	const part = new THREE.Matrix4();
	const own = new THREE.Matrix4();
	const q = new THREE.Quaternion();
	const up = new THREE.Vector3(0, 1, 0);
	const at = new THREE.Vector3();
	const size = new THREE.Vector3();
	const tint = new THREE.Color();
	const place = (x: number, y: number, z: number, turn: number) =>
		base.compose(
			at.set(x, y, z),
			q.setFromAxisAngle(up, turn),
			size.setScalar(1),
		);
	/** The matrix of a part at `p`, turned `turn`, sized `s`, in the board's frame. */
	const local = (p: readonly number[], turn: number, s: readonly number[]) =>
		part.multiplyMatrices(
			base,
			own.compose(
				at.set(p[0], p[1], p[2]),
				q.setFromAxisAngle(up, turn),
				size.set(s[0], s[1], s[2]),
			),
		);

	function frame(
		out: Member[],
		geometry: number,
		p: readonly number[],
		s: readonly number[],
		color: string,
	) {
		if (frames.instanceCount >= frames.maxInstanceCount)
			frames.setInstanceCount(Math.ceil(frames.maxInstanceCount * 1.5));
		const id = frames.addInstance(geometry);
		frames.setMatrixAt(id, local(p, 0, s));
		frames.setColorAt(id, tint.set(color));
		out.push({ mesh: frames, id });
	}

	/** Paints a face into a free slot and stands it at each of `sides`: centre and turn. */
	function face(
		out: Member[],
		[W, H]: readonly [number, number],
		paint: Paint,
		sides: [p: readonly number[], turn: number][],
		w: number,
		h: number,
	) {
		const page = pages.find((p) => p.free.length > 0) ?? newPage();
		const slot = page.free.pop()!;
		if (page.x) {
			const x = page.x;
			x.save();
			x.translate((slot % COLS) * SLOT_W, Math.floor(slot / COLS) * SLOT_H);
			x.scale(SLOT_W / W, SLOT_H / H);
			paint(x);
			x.restore();
			page.tex.needsUpdate = true;
		}
		out.push({ page, slot });
		for (const [p, turn] of sides) {
			const id = page.mesh.addInstance(page.quads[slot]);
			page.mesh.setMatrixAt(id, local(p, turn, [w, h, 1]));
			out.push({ mesh: page.mesh, id });
		}
	}

	const tiles = new Map<string, Member[]>();
	return {
		/** Every frame and atlas page: one group for the stage to hold. */
		root,
		/** Stands a tile's signs. */
		add(id: string, signs: readonly Sign[]) {
			const out: Member[] = [];
			for (const s of signs) {
				const look = style.signs[s.look];
				// A stone stands just past the formation: in the ploughed snow, not behind it.
				const snow =
					s.look === 'stone'
						? snowBankAt(sceneOf(route.scene)?.climate.snowline, s.y)
						: 0;
				place(
					s.x,
					yOf(route, s.y) - 0.1 + snow / 2,
					s.z,
					Math.atan2(s.turn[1], s.turn[0]),
				);
				// A stone is a block standing in the ground, no board on legs.
				if (s.look === 'stone') {
					frame(
						out,
						box,
						[0, s.h / 2 - LEG_FOOT / 2, -0.15],
						[s.w, s.h + LEG_FOOT, 0.3],
						look.bg,
					);
					// Its foot painted too, for where the ground falls away under it.
					const [W, H] = [512, 672];
					const foot = 0.6;
					const y = (s.h - foot) / 2;
					face(
						out,
						[W, H * (1 + foot / s.h)],
						(x) => {
							x.fillStyle = look.bg;
							x.fillRect(0, H, W, (H * foot) / s.h);
							paintSign(x, s, look, W, H, style.arch.stripe);
						},
						// Read from above too: how far the top is behind.
						[
							[[0, y, LIFT], 0],
							[[0, y, -0.3 - LIFT], Math.PI],
						],
						s.w,
						s.h + foot,
					);
					continue;
				}
				const legH = s.look === 'hairpin' ? 1.0 : 1.4;
				const y = legH + s.h / 2;
				frame(out, box, [0, y, 0], [s.w, s.h, 0.06], look.post);
				// Its back, as a sign's is: the rails it is clamped to, so from behind it is a sign and not a blank board.
				if (s.look !== 'hairpin')
					for (const dy of [-0.26, 0.26])
						frame(
							out,
							box,
							[0, y + dy * s.h, -0.07],
							[s.w * 0.9, 0.07, 0.06],
							look.post,
						);
				// Run on into the ground: on a slope its outer leg hung in the air.
				const leg = legH + s.h * 0.6 + LEG_FOOT;
				for (const x of s.look === 'hairpin' ? [0] : [-s.w * 0.38, s.w * 0.38])
					frame(
						out,
						post,
						[x, leg / 2 - LEG_FOOT, -0.05],
						[0.04, leg, 0.04],
						look.post,
					);
				const W = 512;
				const H = Math.round((W * s.h) / s.w);
				face(
					out,
					[W, H],
					(x) => paintSign(x, s, look, W, H, style.arch.stripe),
					[[[0, y, 0.03 + LIFT], 0]],
					s.w,
					s.h,
				);
			}
			if (out.length > 0) tiles.set(id, out);
		},
		/** Lets a tile's boards go: their instances' room and their slots are free for the next. */
		drop(id: string) {
			for (const m of tiles.get(id) ?? [])
				if ('page' in m) m.page.free.push(m.slot);
				else m.mesh.deleteInstance(m.id);
			tiles.delete(id);
		},
	};
}
