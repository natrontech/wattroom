import { describe, expect, it } from 'vitest';
import {
	CAT_PACE,
	CAT_SLOT_SEC,
	CAT_SPOTS,
	owlHours,
	pizzaNight,
	ADVENT_GIFTS,
	FLYBY_SLOT_SEC,
	PELOTON_MOST,
	breadLost,
	giftOf,
	PROCESSION_SLOT_SEC,
	breakfastOf,
	catAt,
	dayOf,
	jerseyOf,
	sechselaeuten,
	cuckooing,
	easterSunday,
	flybyAt,
	fondueNight,
	momentOf,
	seasonOf,
	VISITORS,
	VISITOR_SLOT_SEC,
	visitorAt,
	visitorsFor,
	type VisitorWeather,
} from '#lib/lounge/moments.ts';

const DAY = 86_400;

describe('the lounge moments every screen shares', () => {
	it('puts the cat in the same place for the same crew and second', () => {
		for (let sec = 0; sec < DAY; sec += 37)
			expect(catAt(7, sec)).toEqual(catAt(7, sec));
	});

	it('rests the cat on one of its spots between walks', () => {
		const resting = catAt(7, 5 * CAT_SLOT_SEC + 60);
		expect(resting.pose).not.toBe('walk');
		expect(CAT_SPOTS).toContainEqual({ x: resting.x, y: resting.y });
	});

	it('moves the cat around over a day', () => {
		const places = new Set<number>();
		for (let slot = 0; slot < DAY / CAT_SLOT_SEC; slot++)
			places.add(catAt(7, slot * CAT_SLOT_SEC + 60).x);
		expect(places.size).toBe(CAT_SPOTS.length);
	});

	it("walks the cat from place to place at a cat's pace, never in a blink", () => {
		const dt = 0.05;
		let was = catAt(7, 0);
		let walked = 0;
		for (let sec = dt; sec < DAY / 8; sec += dt) {
			const now = catAt(7, sec);
			const moved = Math.hypot(now.x - was.x, now.y - was.y);
			// A jump off the speaker drops some 55 px in half a second.
			expect(moved).toBeLessThan(9);
			if (now.pose === 'walk' && was.pose === 'walk') {
				expect(moved).toBeLessThanOrEqual(CAT_PACE * dt + 1e-6);
				walked++;
			}
			was = now;
		}
		expect(walked).toBeGreaterThan(0);
	});

	it('flies something past the window in some slots, and the same thing everywhere', () => {
		let seen = 0;
		for (let sec = 0; sec < DAY; sec += 2) {
			const now = flybyAt(42, sec);
			expect(now).toEqual(flybyAt(42, sec));
			if (now) {
				seen++;
				expect(now.f).toBeGreaterThanOrEqual(0);
				expect(now.f).toBeLessThanOrEqual(1);
			}
		}
		const slots = DAY / FLYBY_SLOT_SEC;
		// Each flyby lasts 9 to 45 s, in about six slots of ten.
		expect(seen).toBeGreaterThan(slots * 0.3 * (9 / 2));
		expect(seen).toBeLessThan(slots * 45);
	});

	it('sends the peloton past every slot while the crew rides, a rider for each', () => {
		const slots = new Set<number>();
		for (let sec = 0; sec < DAY / 4; sec += 2) {
			const now = flybyAt(42, sec, 3);
			if (!now) continue;
			expect(now.kind).toBe('peloton');
			expect(now.riders).toBe(3);
			slots.add(Math.floor(sec / FLYBY_SLOT_SEC));
		}
		expect(slots.size).toBe(Math.ceil(DAY / 4 / FLYBY_SLOT_SEC));
		const crowd = [...Array(200)].map((_, i) => flybyAt(42, i * 2, 40));
		expect(crowd.find(Boolean)?.riders).toBe(PELOTON_MOST);
	});

	it('gives two crews different windows', () => {
		const a: string[] = [];
		const b: string[] = [];
		for (let sec = 0; sec < DAY; sec += 5) {
			a.push(flybyAt(1, sec)?.kind ?? '');
			b.push(flybyAt(2, sec)?.kind ?? '');
		}
		expect(a).not.toEqual(b);
	});

	it('calls the cuckoo on the hour only', () => {
		expect(cuckooing(0, 0)).toBe(true);
		expect(cuckooing(0, 6)).toBe(false);
		expect(cuckooing(30, 0)).toBe(false);
	});

	it('dresses the room for Halloween week and December', () => {
		expect(seasonOf(new Date(2026, 9, 31))).toBe('halloween');
		expect(seasonOf(new Date(2026, 10, 2))).toBe('');
		expect(seasonOf(new Date(2026, 11, 24))).toBe('winter');
		expect(seasonOf(new Date(2026, 11, 27))).toBe('');
	});

	it('serves pizza on Friday evenings and keeps the owl to the small hours', () => {
		expect(pizzaNight(new Date(2026, 10, 6, 18))).toBe(true);
		expect(pizzaNight(new Date(2026, 10, 6, 12))).toBe(false);
		expect(pizzaNight(new Date(2026, 10, 5, 18))).toBe(false);
		expect(owlHours(2)).toBe(true);
		expect(owlHours(22)).toBe(false);
	});

	it('finds Easter', () => {
		const iso = (y: number) => {
			const d = easterSunday(y);
			return `${d.getMonth() + 1}-${d.getDate()}`;
		};
		expect(iso(2024)).toBe('3-31');
		expect(iso(2026)).toBe('4-5');
		expect(iso(2027)).toBe('3-28');
		expect(iso(2038)).toBe('4-25');
	});

	it('keeps the calendar', () => {
		const on = (m: number, d: number, h = 12) =>
			momentOf(new Date(2026, m - 1, d, h));
		expect(on(1, 1)).toBe('newyear');
		expect(on(12, 31)).toBe('');
		expect(on(12, 31, 20)).toBe('newyear');
		expect(on(2, 11)).toBe('');
		expect(on(2, 12)).toBe('fasnacht');
		expect(on(2, 17)).toBe('fasnacht');
		expect(on(2, 18)).toBe('');
		expect(on(4, 3)).toBe('easter');
		expect(on(4, 6)).toBe('easter');
		expect(on(4, 7)).toBe('blossom');
		expect(on(7, 10)).toBe('');
		expect(on(7, 31)).toBe('');
		expect(on(8, 1)).toBe('august');
		expect(on(10, 3)).toBe('leaves');
		expect(on(12, 6)).toBe('samichlaus');
		expect(on(3, 3)).toBe('');
	});

	it('hangs each race’s jersey while the race runs', () => {
		const on = (m: number, d: number) => jerseyOf(new Date(2026, m - 1, d, 12));
		expect(on(5, 8)).toBe('');
		expect(on(5, 9)).toBe('giro');
		expect(on(6, 13)).toBe('suisse');
		expect(on(6, 22)).toBe('');
		expect(on(7, 27)).toBe('tour');
		expect(on(8, 22)).toBe('vuelta');
		expect(on(9, 13)).toBe('vuelta');
		expect(on(9, 20)).toBe('worlds');
		expect(on(9, 28)).toBe('');
	});

	it('lays breakfast on weekend mornings only', () => {
		// 2026-12-06 is a Sunday, the 5th a Saturday.
		expect(breakfastOf(new Date(2026, 11, 6, 9))).toBe('zopf');
		expect(breakfastOf(new Date(2026, 11, 5, 6))).toBe('gipfeli');
		expect(breakfastOf(new Date(2026, 11, 6, 11))).toBe('');
		expect(breakfastOf(new Date(2026, 11, 6, 5))).toBe('');
		expect(breakfastOf(new Date(2026, 11, 7, 9))).toBe('');
	});

	it('finds Sechseläuten, round Easter too', () => {
		const iso = (y: number) => {
			const d = sechselaeuten(y);
			return `${d.getMonth() + 1}-${d.getDate()}`;
		};
		expect(iso(2019)).toBe('4-8');
		expect(iso(2022)).toBe('4-25');
		expect(iso(2024)).toBe('4-15');
		expect(iso(2025)).toBe('4-28');
		expect(iso(2026)).toBe('4-20');
	});

	it('burns the Böögg at six on Sechseläuten', () => {
		expect(dayOf(new Date(2026, 3, 20, 11)).booegg).toBeUndefined();
		expect(dayOf(new Date(2026, 3, 20, 12)).booegg?.since).toBe(-6 * 3600);
		const lit = dayOf(new Date(2026, 3, 20, 18, 10)).booegg;
		expect(lit?.since).toBe(600);
		expect(lit?.boom).toBeGreaterThanOrEqual(360);
		expect(lit?.boom).toBeLessThan(2160);
		expect(dayOf(new Date(2026, 3, 20, 20)).booegg).toBeUndefined();
		expect(dayOf(new Date(2026, 3, 21, 18)).booegg).toBeUndefined();
	});

	it('sends a procession past the window in each slot of its hours', () => {
		const passes = (date: Date) => {
			for (let sec = 0; sec < PROCESSION_SLOT_SEC; sec += 2) {
				const p = dayOf(date, 1_800_000_000 + sec).procession;
				if (p) return p.kind;
			}
			return undefined;
		};
		expect(passes(new Date(2026, 2, 1, 10))).toBe('bells');
		expect(passes(new Date(2026, 2, 1, 19))).toBeUndefined();
		expect(passes(new Date(2026, 10, 5, 18))).toBe('lanterns');
		expect(passes(new Date(2026, 10, 5, 12))).toBeUndefined();
		expect(passes(new Date(2026, 10, 16, 18))).toBeUndefined();
	});

	it('opens a door a day in Advent and sets out the marmite for the Escalade', () => {
		expect(dayOf(new Date(2026, 11, 4, 9)).advent).toBe(4);
		expect(dayOf(new Date(2026, 11, 25, 9)).advent).toBe(0);
		expect(dayOf(new Date(2026, 10, 30, 9)).advent).toBe(0);
		expect(dayOf(new Date(2026, 11, 11, 9)).escalade).toBe(true);
		expect(dayOf(new Date(2026, 11, 13, 9)).escalade).toBe(false);
		expect(ADVENT_GIFTS[giftOf(24)]).toBeTruthy();
	});

	it('loses one bread in about eight dips, the same on every screen', () => {
		let lost = 0;
		for (let seq = 1; seq <= 8000; seq++) if (breadLost(seq)) lost++;
		expect(lost / 8000).toBeGreaterThan(0.1);
		expect(lost / 8000).toBeLessThan(0.15);
		expect(breadLost(42)).toBe(breadLost(42));
	});

	it('knows the small days', () => {
		const d = dayOf(new Date(2026, 11, 24, 20));
		expect(d.key).toBe('2026-12-24');
		expect(d.christmasEve).toBe(true);
		expect(d.aprilFool).toBe(false);
		expect(dayOf(new Date(2027, 3, 1, 9)).aprilFool).toBe(true);
		expect(dayOf(new Date(2026, 10, 15, 9)).raebeli).toEqual({ lit: false });
		expect(dayOf(new Date(2026, 10, 15, 17)).raebeli).toEqual({ lit: true });
		expect(dayOf(new Date(2026, 10, 16, 18)).raebeli).toBeUndefined();
	});

	it('turns Friday night into fondue only in winter', () => {
		expect(fondueNight(new Date(2026, 11, 4, 19))).toBe(true);
		expect(fondueNight(new Date(2026, 5, 5, 19))).toBe(false);
		expect(fondueNight(new Date(2026, 11, 5, 19))).toBe(false);
	});

	const calm: VisitorWeather = {
		sky: 'night',
		weather: 'snow',
		lampOn: true,
		moment: '',
		season: '',
		pizza: false,
		christmasEve: false,
	};

	it('sends the sleigh past in every slot on Christmas Eve once door 24 is open', () => {
		const eve = { ...calm, christmasEve: true, sleigh: true };
		let slots = 0;
		for (let i = 0; i < 40; i++)
			for (let at = 0; at < VISITOR_SLOT_SEC; at += 4) {
				const v = visitorAt(9, i * VISITOR_SLOT_SEC + at, eve);
				if (!v) continue;
				expect(v.kind).toBe('sleigh');
				slots++;
				break;
			}
		expect(slots).toBe(40);
	});

	it('sends each visitor only in its own conditions', () => {
		expect(visitorsFor(calm)).toEqual(['fox']);
		expect(visitorsFor({ ...calm, sky: 'day' })).toEqual(['ibex']);
		expect(visitorsFor({ ...calm, weather: 'clear', sky: 'day' })).toEqual([
			'cow',
		]);
		expect(visitorsFor({ ...calm, lampOn: false })).toContain('mouse');
	});

	it('can show every visitor in the album', () => {
		const seen = new Set<string>();
		for (const sky of ['night', 'dusk', 'day'] as const)
			for (const weather of ['rain', 'clear', 'snow'] as const)
				for (const moment of ['', 'leaves', 'blossom'] as const)
					for (const season of ['', 'halloween'] as const)
						for (const flag of [false, true])
							for (const k of visitorsFor({
								sky,
								weather,
								moment,
								season,
								lampOn: flag,
								pizza: flag,
								christmasEve: flag,
							}))
								seen.add(k);
		expect([...seen].sort()).toEqual([...VISITORS].sort());
	});

	it('is the same visitor on every screen, and a rare one', () => {
		let met = 0;
		const slots = 2000;
		for (let i = 0; i < slots; i++) {
			const sec = i * VISITOR_SLOT_SEC + 150;
			expect(visitorAt(9, sec, calm)).toEqual(visitorAt(9, sec, calm));
			for (let at = 0; at < VISITOR_SLOT_SEC; at += 20)
				if (visitorAt(9, i * VISITOR_SLOT_SEC + at, calm)) {
					met++;
					break;
				}
		}
		expect(met / slots).toBeGreaterThan(0.35);
		expect(met / slots).toBeLessThan(0.65);
	});
});
