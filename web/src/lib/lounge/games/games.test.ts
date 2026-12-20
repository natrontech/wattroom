import { describe, expect, it } from 'vitest';
import {
	ArcadeBergpreis,
	ArcadeBunnyHop,
	ArcadeCadence,
	ArcadeDarts,
	ArcadeFeedZone,
	ArcadePump,
} from '#lib/protocol.ts';
import { GAMES } from './index';
import {
	type Run as FeedRun,
	FEED_ZONE,
	POINTS,
	REACH_SEC,
	newRun as feedRun,
	step as feedStep,
} from './feedzone';
import {
	CX,
	CY,
	DARTS,
	DARTS_GAME,
	aimOf,
	labelAt,
	newRun as dartsRun,
	pointsAt,
	step as dartsStep,
} from './darts';
import {
	type Run as HopRun,
	BUNNY_HOP,
	LAND_SEC,
	newRun as hopRun,
	speedOf,
	step as hopStep,
} from './bunnyhop';
import {
	BURST_BAR,
	PUMP,
	newRun as pumpRun,
	pointsOf,
	step as pumpStep,
} from './pump';
import {
	CADENCE,
	newRun as cadenceRun,
	rateAt,
	step as cadenceStep,
} from './cadence';

const DT = 1 / 60;

describe('the cabinet', () => {
	it('plays every game the server keeps a board for', () => {
		expect(GAMES.map((g) => g.id).sort()).toEqual(
			[
				ArcadeBergpreis,
				ArcadeBunnyHop,
				ArcadeCadence,
				ArcadeDarts,
				ArcadeFeedZone,
				ArcadePump,
			].sort(),
		);
	});

	it('plays the same run again on the same seed', () => {
		for (const game of GAMES) {
			const run = () => {
				let s = game.start(20399);
				for (let i = 0; !game.over(s) && i < 60 * 60; i++)
					s = game.step(s, DT, i % 40 < 12);
				return game.score(s);
			};
			expect(run()).toBe(run());
		}
	});

	it('ends every game, even untouched', () => {
		for (const game of GAMES) {
			let s = game.start(7);
			let i = 0;
			for (; !game.over(s) && i < 60 * 120; i++) s = game.step(s, DT, false);
			expect(game.over(s), game.id).toBe(true);
		}
	});
});

describe('Feed zone', () => {
	/** A rider who taps just as each soigneur's hand comes by, and leaves the flags. */
	function perfect(seed: number) {
		let r = feedRun(seed);
		let down = 0;
		while (!FEED_ZONE.over(r)) {
			const next = r.stands.find((s) => !s.done && s.at >= r.metres - 0.2);
			const due =
				next &&
				next.holds !== 'flag' &&
				next.at - r.metres < 0.25 &&
				r.reach === 0;
			if (due && down === 0) down = 2;
			r = feedStep(r, DT, down > 0);
			if (down > 0) down--;
		}
		return r;
	}

	it('pays a clean streak far more than mashing the button', () => {
		const good = perfect(3);
		let mash = feedRun(3);
		for (let i = 0; !FEED_ZONE.over(mash); i++)
			mash = feedStep(mash, DT, i % 20 < 10);
		expect(good.points).toBeGreaterThan(mash.points * 2);
		expect(good.best).toBeGreaterThan(5);
	});

	it('stays on the machine however well you play', () => {
		for (const seed of [1, 2, 3, 20399, 20400])
			expect(perfect(seed).points).toBeLessThan(FEED_ZONE.most);
	});

	it('breaks the streak on a grab at thin air', () => {
		let r = { ...feedRun(1), streak: 4 };
		r = feedStep(r, DT, true);
		for (let t = 0; t < REACH_SEC + 0.1; t += DT)
			r = feedStep({ ...r, stands: [] }, DT, false);
		expect(r.streak).toBe(0);
	});

	it('counts a grab within reach', () => {
		let r: FeedRun = { ...feedRun(1), stands: [{ at: 0.5, holds: 'bidon' }] };
		r = feedStep(r, DT, true);
		r = feedStep(r, DT, false);
		expect(r.points).toBe(POINTS.bidon);
		expect(r.stands[0].done).toBe('got');
	});

	it('loses the streak to a fan’s flag', () => {
		let r: FeedRun = {
			...feedRun(1),
			streak: 5,
			stands: [{ at: 0.5, holds: 'flag' }],
		};
		r = feedStep(r, DT, true);
		expect(r.streak).toBe(0);
		expect(r.points).toBe(0);
	});

	it('drops a fair share of soigneurs for a hand a tenth of a second off', () => {
		/** Taps at the middle of each window, early or late by the seeded error in seconds. */
		function sloppy(seed: number, errs: number[]) {
			let r = feedRun(seed);
			let down = 0;
			let aimed = -1;
			while (!FEED_ZONE.over(r)) {
				const i = r.stands.findIndex(
					(s, k) => k > aimed && !s.done && s.holds !== 'flag',
				);
				const v = r.t === 0 ? 10 : r.metres / r.t;
				const lead = v * (REACH_SEC / 2 + errs[i % errs.length]);
				if (i >= 0 && down === 0 && r.stands[i].at - r.metres <= lead) {
					down = 2;
					aimed = i;
				}
				r = feedStep(r, DT, down > 0);
				if (down > 0) down--;
			}
			const tried = r.stands.filter((s) => s.done && s.holds !== 'flag');
			return tried.filter((s) => s.done === 'got').length / tried.length;
		}
		const errs = [0.1, -0.1, 0.05, -0.05, 0.15, -0.15, 0, 0.1, -0.1, 0.05];
		const rate = [1, 2, 3, 4, 5].reduce((a, s) => a + sloppy(s, errs), 0) / 5;
		expect(rate).toBeLessThan(0.8);
		expect(sloppy(1, [0])).toBe(1);
	});
});

describe('Darts', () => {
	it('scores the board as darts does', () => {
		expect(pointsAt(CX, CY)).toBe(50);
		expect(pointsAt(CX + 3, CY)).toBe(25);
		expect(pointsAt(CX, CY - 10)).toBe(20);
		expect(pointsAt(CX, CY - 19)).toBe(60);
		expect(pointsAt(CX, CY - 32)).toBe(40);
		expect(pointsAt(CX, CY + 10)).toBe(3);
		expect(pointsAt(CX + 10, CY)).toBe(6);
		expect(pointsAt(CX, CY - 40)).toBe(0);
	});

	it('steadies the aim while held, then shakes', () => {
		const sway = (holding: number) => {
			let most = 0;
			for (let t = 0; t < 6; t += 0.05) {
				const a = aimOf({ ...dartsRun(5), t, holding });
				most = Math.max(most, Math.hypot(a.x - CX, a.y - CY));
			}
			return most;
		};
		expect(sway(1)).toBeLessThan(sway(0) / 2);
		expect(sway(3.5)).toBeGreaterThan(sway(1));
	});

	it('throws three darts, one per release', () => {
		let r = dartsRun(9);
		for (let n = 0; n < DARTS; n++) {
			for (let i = 0; i < 50; i++) r = dartsStep(r, DT, true);
			r = dartsStep(r, DT, false);
			expect(r.darts).toHaveLength(n + 1);
			for (let i = 0; i < 60; i++) r = dartsStep(r, DT, false);
		}
		expect(r.darts.every((d) => d.points >= 0 && d.points <= 60)).toBe(true);
	});

	it('calls a dart by its bed', () => {
		expect(labelAt(CX, CY)).toBe('BULL');
		expect(labelAt(CX + 3, CY)).toBe('25');
		expect(labelAt(CX, CY - 10)).toBe('20');
		expect(labelAt(CX, CY - 19)).toBe('T20');
		expect(labelAt(CX, CY - 32)).toBe('D20');
		expect(labelAt(CX, CY - 40)).toBe('MISS');
	});

	it('thuds once, when the dart reaches the board', () => {
		let r = dartsRun(9);
		for (let i = 0; i < 50; i++) r = dartsStep(r, DT, true);
		const sounds: (string | undefined)[] = [];
		for (let i = 0; i < 30; i++) {
			const next = dartsStep(r, DT, false);
			sounds.push(DARTS_GAME.sound(r, next));
			r = next;
		}
		expect(sounds[0]).toBeUndefined();
		expect(sounds.filter(Boolean)).toHaveLength(1);
	});
});

describe('Bunny hop', () => {
	/** Hops at the first moment a hop would carry the wheels over the next thing. */
	function perfect(seed: number) {
		const clears = (r: HopRun, i: number) => {
			for (let n = 0; n < 120 && !r.bumps[i].done; n++)
				r = hopStep(r, DT, false);
			return r.bumps[i].done === 'clean';
		};
		let r = hopRun(seed);
		while (!BUNNY_HOP.over(r)) {
			const i = r.bumps.findIndex((b) => !b.done);
			const press =
				!r.wasHeld &&
				i >= 0 &&
				r.bumps[i].at - r.metres < 6 &&
				clears(hopStep(r, DT, true), i);
			r = hopStep(r, DT, press);
		}
		return r;
	}

	it('pays clean hops far more than mashing the button', () => {
		const good = perfect(3);
		let mash = hopRun(3);
		for (let i = 0; !BUNNY_HOP.over(mash); i++)
			mash = hopStep(mash, DT, i % 30 < 5);
		expect(BUNNY_HOP.score(good)).toBeGreaterThan(BUNNY_HOP.score(mash) * 1.5);
		expect(good.best).toBeGreaterThan(10);
	});

	it('stays on the machine however well you hop', () => {
		for (const seed of [1, 2, 3, 20399, 20400])
			expect(BUNNY_HOP.score(perfect(seed))).toBeLessThan(BUNNY_HOP.most);
	});

	it('stumbles over a thing it rides into', () => {
		let r = hopRun(1);
		while (!r.bumps[0].done) r = hopStep(r, DT, false);
		expect(r.bumps[0].done).toBe('hit');
		expect(speedOf(r)).toBeLessThan(speedOf({ ...r, stumble: 0 }));
	});

	it('keeps a press made just before the wheels are ready', () => {
		let r: HopRun = { ...hopRun(1), bumps: [], down: LAND_SEC - 0.05 };
		r = hopStep(r, DT, true);
		expect(r.air).toBe(-1);
		for (let i = 0; i < 5; i++) r = hopStep(r, DT, false);
		expect(r.air).toBeGreaterThanOrEqual(0);
	});
});

describe('Pump', () => {
	/** Holds each tyre until the needle is `short` under its pressure, then lets go. */
	function pump(seed: number, short: number) {
		let r = pumpRun(seed);
		while (!PUMP.over(r)) {
			const t = r.tyres[r.i];
			const held =
				t.points === undefined &&
				(r.pumping ? t.bar < t.want - short : !r.wasHeld);
			r = pumpStep(r, DT, held);
		}
		return r;
	}

	it('pays a tyre right on its pressure in full, and less a tenth off', () => {
		expect(pointsOf(4.2, 4.2)).toBe(100);
		expect(pointsOf(4.3, 4.2)).toBe(88);
		expect(pointsOf(8, 4.2)).toBe(0);
	});

	it('pays a steady hand well and stays on the machine', () => {
		for (const seed of [1, 2, 3, 20399, 20400]) {
			const r = pump(seed, 0.02);
			expect(r.tyres.every((t) => (t.points ?? 0) >= 85)).toBe(true);
			expect(PUMP.score(r)).toBeLessThanOrEqual(PUMP.most);
		}
	});

	it('bursts a tyre pumped far past its pressure', () => {
		const r = pump(1, -BURST_BAR - 1);
		expect(r.tyres.every((t) => t.burst && t.points === 0)).toBe(true);
	});
});

describe('Cadence', () => {
	/** Taps each stroke `late` seconds after it passes the mark. */
	function ride(seed: number, late: number) {
		let r = cadenceRun(seed);
		while (!CADENCE.over(r)) {
			const due = (r.revs - r.next) / rateAt(r.t, seed) >= late;
			r = cadenceStep(r, DT, due && !r.wasHeld);
		}
		return r;
	}

	it('pays strokes right on the mark more than near it', () => {
		const right = ride(3, 0);
		const near = ride(3, 0.1);
		expect(right.points).toBeGreaterThan(near.points * 2);
		expect(right.best).toBeGreaterThan(40);
	});

	it('stays on the machine however well you pedal', () => {
		for (const seed of [1, 2, 3, 20399, 20400])
			expect(ride(seed, 0).points).toBeLessThan(CADENCE.most);
	});

	it('breaks the streak on a tap between strokes', () => {
		const r = cadenceStep({ ...cadenceRun(1), streak: 5 }, DT, true);
		expect(r.streak).toBe(0);
		expect(r.call).toBe('miss');
	});

	it('breaks the streak on a stroke let go by', () => {
		let r = { ...cadenceRun(1), streak: 5 };
		for (let i = 0; i < 90; i++) r = cadenceStep(r, DT, false);
		expect(r.streak).toBe(0);
		expect(r.points).toBe(0);
	});
});
