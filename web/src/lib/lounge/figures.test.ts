import { describe, expect, it } from 'vitest';
import type { LiveRider } from '#lib/channel/types.ts';
import {
	COOLING_SEC,
	DOOR_SPOT,
	LANE_Y,
	SOFA_FRONT_Y,
	WALK_MAX_SEC,
	cooled,
	crewOf,
	dress,
	floorSpots,
	idleOf,
	newWalks,
	pathOf,
	walk,
} from '#lib/lounge/figures.ts';
import { LOUNGE } from '#lib/lounge/palette.ts';
import {
	ARCADE_SEAT,
	PLACES,
	SCENE_H,
	SCENE_W,
	SEAT_XS,
	SPOT_DX,
	TAG_DROP,
	TAG_SPAN,
	TOEGGELI_ENDS,
	TOEGGELI_X,
	TOEGGELI_Y,
	middleOf,
	placeAt,
	tagsOf,
} from '#lib/lounge/scene.ts';

const rider = (name: string, extra: Partial<LiveRider> = {}) =>
	({
		id: name,
		name,
		inVoice: true,
		speaking: false,
		watts: 0,
		...extra,
	}) as LiveRider;

const sitting = (crew: ReturnType<typeof crewOf>) =>
	crew.seated.flatMap((f) => (f ? [f.id] : []));

describe('who sits where in the lounge', () => {
	it('puts a rider on a trainer, four on the sofa and the rest round the rug', () => {
		const riders = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((n) =>
			rider(n, { riding: n === 'c', watts: n === 'c' ? 180 : 0 }),
		);
		const crew = crewOf(riders, 0, SCENE_W, SCENE_H);
		expect(crew.bikes.map((b) => b.rider?.id)).toEqual(['c', undefined]);
		expect(crew.seated.map((f) => f?.id).sort()).toEqual(['a', 'b', 'd', 'e']);
		expect(crew.floor.map((c) => c.f.id)).toEqual(['f', 'g', 'h']);
		expect(crew.more).toBe(0);
	});

	it('seats the first on the floor beside the table, then in front of it', () => {
		const [first, second, third] = floorSpots(SCENE_W, SCENE_H);
		expect([first, second].map((p) => p.y)).toEqual([130, 130]);
		expect(Math.abs(first.x - 160)).toBe(Math.abs(second.x - 160));
		expect(third).toEqual({ x: 160, y: 156 });
	});

	it('counts whoever has no spot left', () => {
		const spots = floorSpots(SCENE_W, SCENE_H);
		const riders = Array.from({ length: 4 + spots.length + 3 }, (_, i) =>
			rider(`r${i}`),
		);
		const crew = crewOf(riders, 0, SCENE_W, SCENE_H);
		expect(crew.floor).toHaveLength(spots.length);
		expect(crew.more).toBe(3);
	});

	it('keeps every spot inside the room, apart, and off the furniture', () => {
		for (const [w, h] of [
			[SCENE_W, SCENE_H],
			[400, 278],
			[320, 345],
			[700, 400],
		]) {
			const { ox } = middleOf(w, h);
			const spots = floorSpots(w, h);
			expect(spots.length).toBeGreaterThan(8);
			for (const [i, p] of spots.entries()) {
				expect(p.x + ox).toBeGreaterThanOrEqual(12);
				expect(p.x + ox).toBeLessThanOrEqual(w - 12);
				expect(p.y).toBeLessThanOrEqual(h - 10);
				// Not at the table, and clear of the sofa's front.
				expect(p.y >= 142 || Math.abs(p.x - 160) >= 36).toBe(true);
				expect(p.y >= 112 || p.x <= 98 || p.x >= 222).toBe(true);
				for (const q of spots.slice(i + 1))
					expect(Math.abs(p.x - q.x) >= SPOT_DX / 2 || p.y !== q.y).toBe(true);
			}
		}
	});

	it('grows the floor a phone shows down the page', () => {
		expect(floorSpots(320, 345).length).toBeGreaterThan(
			floorSpots(SCENE_W, SCENE_H).length,
		);
	});

	it('hangs one name under each figure', () => {
		const riders = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((n) =>
			rider(n, { riding: n === 'a' }),
		);
		const tags = tagsOf(crewOf(riders, 0, 400, 260), 400, 260);
		expect(tags.map((t) => t.id).sort()).toEqual(riders.map((r) => r.id));
	});

	it('gives everyone who rides a trainer, you first, and keeps two in the room', () => {
		const riders = ['a', 'b', 'c', 'd'].map((n) =>
			rider(n, { riding: n !== 'a', you: n === 'd' }),
		);
		const crew = crewOf(riders, 0, 320, 260);
		expect(crew.bikes.map((b) => b.rider?.id)).toEqual(['d', 'b', 'c']);
		expect(crew.seated.map((f) => f?.id)).toEqual(['a']);
		expect(crewOf([rider('a')], 0, 320, 260).bikes).toHaveLength(2);
		// Each faces the rug.
		for (const b of crew.bikes) expect(Math.sign(160 - b.x)).toBe(b.face);
	});

	it('dresses a rider once a theme, and again when the theme turns', () => {
		const was = { frame: LOUNGE.frame, pantsDark: LOUNGE.pantsDark };
		const first = dress({ id: 'kim', name: 'Kim' });
		expect(dress({ id: 'kim', name: 'Kim', speaking: true })).toEqual({
			...first,
			speaking: true,
		});
		LOUNGE.frame = '#010203';
		LOUNGE.pantsDark = '#0a0b0c';
		const turned = dress({ id: 'kim', name: 'Kim' });
		Object.assign(LOUNGE, was);
		expect(turned.pantsShade).toBe('#0a0b0c');
		expect(first.pantsShade).toBe(was.pantsDark);
	});

	it('wears headphones while the mic is off', () => {
		const crew = crewOf([rider('a', { muted: true })], 0, SCENE_W, SCENE_H);
		expect(crew.seated.find(Boolean)!.muted).toBe(true);
	});

	it('keeps whoever is away in their place, asleep: no headphones, no emote, nothing in hand', () => {
		const gone = {
			away: true,
			awayReason: 'shower',
			muted: true,
			emote: 'wave',
		};
		const desk = PLACES.find((p) => p.doing === 'type')!;
		const riders = [
			rider('a', { ...gone, seat: 2 }),
			rider('b', { ...gone, seat: desk.seat }),
		];
		for (let sec = 0; sec < 1000; sec += 50) {
			const crew = crewOf(riders, 0, 400, 260, undefined, { sec, music: true });
			for (const f of [crew.seated[1], crew.placed[0].f])
				expect(f).toMatchObject({
					away: 'shower',
					muted: false,
					emote: undefined,
					doing: '',
				});
		}
	});

	it('hands a towel to whoever just stopped riding, and takes it back', () => {
		const on = [{ id: 'a', riding: 'free' }, { id: 'b' }];
		const off = [{ id: 'a' }, { id: 'b' }];
		const first = cooled(on, new Set(), new Map(), 0);
		expect([...first.until]).toEqual([]);
		const ended = cooled(off, first.riding, first.until, 10);
		expect(ended.until.get('a')).toBe(10 + COOLING_SEC);
		expect(ended.until.has('b')).toBe(false);
		const back = cooled(on, ended.riding, ended.until, 20);
		expect(back.until.has('a')).toBe(false);
		const later = cooled(off, new Set(), ended.until, 10 + COOLING_SEC + 1);
		expect(later.until.size).toBe(0);
	});

	it('keeps a seat for whoever took it, and fills in round them', () => {
		const crew = crewOf(
			[rider('a'), rider('b', { seat: 3 }), rider('c')],
			0,
			SCENE_W,
			SCENE_H,
		);
		expect(crew.seated[2]?.id).toBe('b');
		expect(sitting(crew).sort()).toEqual(['a', 'b', 'c']);
		const gap = crewOf([rider('a', { seat: 4 })], 0, SCENE_W, SCENE_H);
		expect(gap.seated.map((f) => f?.id)).toEqual([
			undefined,
			undefined,
			undefined,
			'a',
		]);
		expect(tagsOf(gap, SCENE_W, SCENE_H)).toHaveLength(1);
	});

	it('gives a place to the first who took it, and what it is for', () => {
		const crew = crewOf(
			[rider('a', { seat: 6 }), rider('b', { seat: 6 })],
			0,
			SCENE_W,
			SCENE_H,
		);
		expect(crew.placed.map(({ f }) => [f.id, f.doing])).toEqual([
			['a', 'warm'],
		]);
		expect(sitting(crew)).toEqual(['b']);
	});

	it('keeps everyone in the channel in the room, in voice or not', () => {
		const crew = crewOf(
			[rider('a'), rider('b', { inVoice: false })],
			0,
			SCENE_W,
			SCENE_H,
		);
		expect(sitting(crew).sort()).toEqual(['a', 'b']);
	});

	it('moves nobody already sitting when someone comes or goes', () => {
		const kept = new Map<string, number>();
		const at = (ids: string[]) => {
			const crew = crewOf(
				ids.map((n) => rider(n)),
				0,
				SCENE_W,
				SCENE_H,
				undefined,
				undefined,
				false,
				kept,
			);
			const where = new Map<string, string>();
			crew.seated.forEach((f, i) => f && where.set(f.id, `sofa ${i}`));
			for (const { f, x, y } of crew.floor) where.set(f.id, `${x},${y}`);
			return where;
		};
		const before = at(['a', 'b', 'c', 'd', 'e', 'f']);
		const joined = at(['g', 'a', 'b', 'c', 'd', 'e', 'f']);
		for (const [id, spot] of before) expect(joined.get(id)).toBe(spot);
		const left = at(['g', 'a', 'c', 'd', 'e', 'f']);
		for (const [id, spot] of left) expect(spot).toBe(joined.get(id));
		// The seat b left goes to whoever comes next, not to someone moving up.
		const next = at(['g', 'a', 'c', 'd', 'e', 'f', 'h']);
		for (const [id, spot] of left) expect(next.get(id)).toBe(spot);
		expect(next.get('h')).toBe(joined.get('b'));
	});

	it('keeps a picture on the wall’s room off the front row', () => {
		// A tall room that a picture on the wall makes the stage alone.
		const riders = PLACES.filter((p) => p.front).map((p, i) =>
			rider(`r${i}`, { seat: p.seat }),
		);
		const crew = crewOf(riders, 0, 400, 316, undefined, undefined, true);
		expect(crew.placed).toEqual([]);
		const tags = tagsOf(crew, 400, 316, true);
		expect(tags).toHaveLength(riders.length);
		for (const t of tags) expect(t.y).toBeLessThan(316);
	});

	it('gives names on the floor room, dropping one beside a close neighbour', () => {
		const riders = Array.from({ length: 12 }, (_, i) => rider(`r${i}`));
		const tags = tagsOf(crewOf(riders, 0, 400, 316), 400, 316).slice(4);
		for (const t of tags) {
			expect(t.span).toBeGreaterThanOrEqual(SPOT_DX * 2);
			for (const o of tags)
				if (o !== t && Math.abs(o.y - t.y) < TAG_DROP)
					expect(Math.abs(o.x - t.x)).toBeGreaterThanOrEqual(
						(o.span + t.span) / 2,
					);
		}
		// Two on the floor far apart get the widest names there are.
		const two = tagsOf(crewOf(riders.slice(0, 6), 0, 400, 316), 400, 316);
		expect(two.slice(4).map((t) => t.span)).toEqual([TAG_SPAN, TAG_SPAN]);
	});

	it('leaves a tall room’s places to a tall room', () => {
		const seat = PLACES.find((p) => p.front)!.seat;
		const low = crewOf([rider('a', { seat })], 0, SCENE_W, SCENE_H);
		expect(low.placed).toEqual([]);
		expect(low.seated.map((f) => f?.id)).toEqual(['a']);
		const tall = crewOf([rider('a', { seat })], 0, 370, 316);
		expect(tall.placed).toHaveLength(1);
	});

	it('stands a match’s two players at the Töggeli table’s ends, facing it', () => {
		const riders = ['a', 'b', 'c', 'd'].map((n) =>
			rider(n, { seat: n === 'b' ? ARCADE_SEAT : undefined }),
		);
		const crew = crewOf(
			riders,
			0,
			400,
			290,
			undefined,
			undefined,
			false,
			undefined,
			['b', 'c'],
		);
		expect(crew.standing).toEqual([
			expect.objectContaining({ x: TOEGGELI_ENDS[0], y: TOEGGELI_Y, face: 1 }),
			expect.objectContaining({ x: TOEGGELI_ENDS[1], y: TOEGGELI_Y, face: -1 }),
		]);
		expect(crew.standing!.map((p) => p.f.id)).toEqual(['b', 'c']);
		// Nobody is drawn twice, and the arcade's place stays free.
		const elsewhere = [
			...sitting(crew),
			...crew.floor.map((p) => p.f.id),
			...crew.placed.map((p) => p.f.id),
		];
		expect(elsewhere.sort()).toEqual(['a', 'd']);
		expect(
			tagsOf(crew, 400, 290)
				.map((t) => t.id)
				.sort(),
		).toEqual(['a', 'b', 'c', 'd']);
	});

	it('keeps the players where they are on a trainer or in a short room', () => {
		const riders = [rider('a', { riding: true, watts: 150 }), rider('b')];
		const tall = crewOf(
			riders,
			0,
			400,
			290,
			undefined,
			undefined,
			false,
			undefined,
			['a', 'b'],
		);
		expect(tall.standing!.map((p) => p.f.id)).toEqual(['b']);
		const short = crewOf(
			riders,
			0,
			SCENE_W,
			SCENE_H,
			undefined,
			undefined,
			false,
			undefined,
			['a', 'b'],
		);
		expect(short.standing).toEqual([]);
	});

	it('keeps the floor round the Töggeli table clear', () => {
		for (const [w, h] of [
			[400, 290],
			[320, 345],
			[700, 400],
		])
			for (const p of floorSpots(w, h))
				expect(
					Math.abs(p.x - TOEGGELI_X) >= 46 ||
						p.y <= TOEGGELI_Y - 40 ||
						p.y >= TOEGGELI_Y + 14,
				).toBe(true);
	});

	it('hangs no name from the sofa over a place to take', () => {
		// A name is at most 13 px tall (11 px type, the level badge's padding):
		// under 7 room pixels at the 2× a phone draws at, less on a bigger screen.
		const NAME_H = 7;
		const crew = crewOf(
			['a', 'b', 'c', 'd'].map((n) => rider(n)),
			0,
			SCENE_W,
			SCENE_H,
		);
		const sofa = tagsOf(crew, SCENE_W, SCENE_H).filter((t) =>
			sitting(crew).includes(t.id),
		);
		expect(sofa).toHaveLength(4);
		for (const t of sofa)
			for (const {
				seat,
				front,
				hit: [x, y, w, h],
			} of PLACES)
				if (!front)
					expect(
						t.x + t.span / 2 <= x ||
							t.x - t.span / 2 >= x + w ||
							t.y + NAME_H <= y ||
							t.y >= y + h,
						`${t.id}'s name over seat ${seat}`,
					).toBe(true);
	});

	it('takes a seat from a click', () => {
		expect(placeAt(148, 70)).toBe(2);
		expect(placeAt(203, 108)).toBe(6);
		const { hit, seat } = PLACES.find((p) => p.front)!;
		expect(placeAt(hit[0] + 2, hit[1] + 2)).toBe(0);
		expect(placeAt(hit[0] + 2, hit[1] + 2, true)).toBe(seat);
	});

	it('has everyone do the same thing on every screen', () => {
		const kinds = new Set<string>();
		for (let sec = 0; sec < 20_000; sec += 50) {
			expect(idleOf('kim', sec, true)).toBe(idleOf('kim', sec, true));
			kinds.add(idleOf('kim', sec, true));
		}
		expect(kinds.size).toBeGreaterThan(4);
		expect(kinds.has('nod')).toBe(true);
	});
});

describe('walking to a place', () => {
	/**
	 * A screen's frames: the same `kept` and `walks` every time, as
	 * LoungeScene passes them, a frame every half second up to `t` with the
	 * riders as they were, then `t` with the riders given.
	 */
	const room = () => {
		const kept = new Map<string, number>();
		const walks = newWalks();
		let was: LiveRider[] = [];
		let clock = 0;
		let size = 'r';
		const step = (riders: LiveRider[], t: number) =>
			walk(
				crewOf(riders, t, SCENE_W, SCENE_H, undefined, undefined, false, kept),
				walks,
				t,
				size,
			);
		return (riders: LiveRider[], t: number, room = size) => {
			for (let c = clock + 0.5; c < t; c += 0.5) step(was, c);
			[was, clock, size] = [riders, t, room];
			return step(riders, t);
		};
	};
	const walkers = (crew: ReturnType<typeof crewOf>) =>
		(crew.walking ?? []).map((w) => w.f.id);

	it('leaves the room’s first riders where they are, and walks a newcomer in by the door', () => {
		const frame = room();
		const two = [rider('a'), rider('b')];
		for (const t of [0, 1, 3]) expect(walkers(frame(two, t))).toEqual([]);
		const three = [...two, rider('c')];
		const first = frame(three, 4);
		expect(first.walking).toMatchObject([{ x: DOOR_SPOT.x, y: DOOR_SPOT.y }]);
		expect(first.door).toBe(true);
		expect(sitting(first).sort()).toEqual(['a', 'b']);
		const mid = frame(three, 5);
		expect(mid.walking![0].x).toBeGreaterThan(DOOR_SPOT.x);
		expect(mid.walking![0].face).toBe(1);
		expect(mid.door).toBe(false);
		const there = frame(three, 4 + WALK_MAX_SEC);
		expect(walkers(there)).toEqual([]);
		expect(sitting(there).sort()).toEqual(['a', 'b', 'c']);
	});

	it('squats onto a cushion that waits for them, and sinks into it on landing', () => {
		const frame = room();
		const five = ['a', 'b', 'c', 'd', 'e'].map((id) => rider(id));
		for (const t of [0, 3]) frame(five, t);
		const six = [...five, rider('f')];
		const set = frame(six, 4);
		expect(set.walking).toMatchObject([{ crouch: 0 }]);
		const [cushion] = set.cushions ?? [];
		let t = 4;
		let last = set;
		let there = set;
		for (; t < 5 + WALK_MAX_SEC; t += 0.05) {
			there = frame(six, t);
			if (!there.walking?.length) break;
			last = there;
		}
		expect(last.walking![0].crouch).toBeGreaterThan(0);
		const sat = there.floor.find((p) => p.f.id === 'f');
		expect(sat).toMatchObject({
			x: cushion.x,
			y: cushion.y,
			f: { plop: true },
		});
		const later = frame(six, t + 1).floor.find((p) => p.f.id === 'f');
		expect(later?.f.plop).toBeUndefined();
	});

	it('walks a changed place from the old one, and jumps onto a trainer', () => {
		const frame = room();
		const settled = frame([rider('a'), rider('b')], 0);
		frame([rider('a'), rider('b')], 3);
		const seat = settled.seated.findIndex((f) => f?.id === 'a');
		const moved = frame([rider('a', { seat: 6 }), rider('b')], 4);
		expect(moved.walking).toMatchObject([
			{ x: SEAT_XS[seat], y: SOFA_FRONT_Y },
		]);
		expect(moved.placed).toEqual([]);
		expect(
			walkers(frame([rider('a', { seat: 6 }), rider('b')], 4 + WALK_MAX_SEC)),
		).toEqual([]);
		const t = 10 + WALK_MAX_SEC;
		const riding = frame(
			[rider('a', { seat: 6 }), rider('b', { riding: true, watts: 150 })],
			t,
		);
		expect(walkers(riding)).toEqual([]);
		const off = frame([rider('a', { seat: 6 }), rider('b')], t + 1);
		const bike = riding.bikes.find((b) => b.rider?.id === 'b')!;
		expect(off.walking).toMatchObject([{ x: bike.x, y: bike.y }]);
	});

	it('walks someone off their trainer to a seat awake, and has them asleep once there', () => {
		const frame = room();
		const riding = [rider('a', { riding: true, watts: 150 }), rider('b')];
		for (const t of [0, 3]) frame(riding, t);
		const gone = [rider('a', { riding: true, away: true }), rider('b')];
		const off = frame(gone, 4);
		expect(walkers(off)).toEqual(['a']);
		expect(off.walking![0].f.away).toBeUndefined();
		const there = frame(gone, 4 + WALK_MAX_SEC);
		expect(walkers(there)).toEqual([]);
		expect(there.seated.find((f) => f?.id === 'a')?.away).toBe('');
	});

	it('walks nobody for a resize, or for someone back within moments', () => {
		const frame = room();
		const two = [rider('a'), rider('b', { seat: 2 })];
		frame(two, 0);
		frame(two, 3);
		expect(walkers(frame(two, 4, 'bigger'))).toEqual([]);
		const moved = [rider('a', { seat: 6 }), two[1]];
		expect(walkers(frame(moved, 5, 'bigger'))).toEqual([]);
		frame(moved, 8, 'bigger');
		frame([moved[0]], 9, 'bigger');
		expect(walkers(frame(moved, 10, 'bigger'))).toEqual([]);
		frame([moved[0]], 11, 'bigger');
		expect(walkers(frame(moved, 30, 'bigger'))).toEqual(['b']);
	});

	it('goes by the lane in front of the sofa, a leg at a time', () => {
		expect(pathOf({ x: -13, y: 86 }, { x: 200, y: 140 })).toEqual([
			{ x: -13, y: 86 },
			{ x: -13, y: LANE_Y },
			{ x: 200, y: LANE_Y },
			{ x: 200, y: 140 },
		]);
		expect(pathOf({ x: 125, y: LANE_Y }, { x: 125, y: 140 })).toHaveLength(2);
	});
});
