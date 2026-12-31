import { describe, expect, it } from 'vitest';
import type { LiveStats } from '#lib/ride/live-stats.svelte.ts';
import type { ClimbView } from '#lib/ride/climb-view.ts';
import type { RaceReadout } from '#lib/race/race-view.ts';
import {
	climbHeader,
	fieldsFor,
	pagesFor,
	roadContext,
	turned,
	type ComputerContext,
} from './computer-pages';

const stats: LiveStats = {
	seconds: 600,
	power3: 251,
	power10: 248,
	power30: 240,
	speedKph: 33,
	km: 12,
	normPower: 236,
	intensity: 0.944,
	load: 14.85,
	kj: 142,
	zoneSeconds: [0, 60, 120, 200, 150, 50, 15, 5],
	blockAverage: 238,
	blockExecution: 0.9,
	onCadence: null,
	onHeart: null,
};

const ride = (over: Partial<ComputerContext> = {}): ComputerContext => ({
	watts: 262,
	cadence: 92,
	hr: 0,
	kg: 75,
	stale: false,
	stats,
	...over,
});

const keys = (fields: { key: string }[]) => fields.map((f) => f.key);
const field = (fields: { key: string }[], key: string) =>
	fields.find((f) => f.key === key) as ReturnType<typeof fieldsFor>[number];

describe('RIDE (ADR-0071)', () => {
	it('is power, cadence and W/kg with nothing else to show', () => {
		expect(keys(fieldsFor('ride', ride()))).toEqual([
			'power',
			'cadence',
			'wkg',
		]);
	});

	it('leaves the watts and W/kg to a head that already shows them (D17, #3667)', () => {
		expect(keys(fieldsFor('ride', ride({ head: true })))).toEqual(['cadence']);
	});

	it('moves execution to POWER where a head shows the watts (D17)', () => {
		const ctx = ride({ head: true, execution: 0.9, stats });
		expect(keys(fieldsFor('ride', ctx))).not.toContain('execution');
		expect(keys(fieldsFor('power', ctx))[0]).toBe('execution');
	});

	it('shows the 3 s average as its power once one exists, and this second before', () => {
		expect(field(fieldsFor('ride', ride()), 'power').value).toBe('251');
		const first = ride({ stats: { ...stats, seconds: 0 } });
		expect(field(fieldsFor('ride', first), 'power').value).toBe('262');
		expect(
			field(fieldsFor('ride', ride({ stats: undefined })), 'power').value,
		).toBe('262');
	});

	it('shows heart rate only with a reading, zoned by your own LTHR', () => {
		const fields = fieldsFor('ride', ride({ hr: 150, lthr: 165 }));
		expect(keys(fields)).toContain('hr');
		expect(field(fields, 'hr').zone).toBeGreaterThan(0);
	});

	it('adds your execution alone, the grade on a slope and the gear in neon', () => {
		const fields = fieldsFor(
			'ride',
			ride({ execution: 0.87, grade: 4, gear: 'Gear 15' }),
		);
		expect(keys(fields)).toEqual([
			'power',
			'grade',
			'cadence',
			'wkg',
			'execution',
			'gear',
		]);
		expect(field(fields, 'execution').value).toBe('87');
		expect(field(fields, 'gear')).toMatchObject({ value: '15', neon: true });
		expect(field(fieldsFor('ride', ride({ gear: '+3' })), 'gear').value).toBe(
			'+3',
		);
	});

	it('reads a road as speed and distance "x of y"', () => {
		const fields = fieldsFor(
			'ride',
			ride({ road: { speedKph: 31.24, km: 3.21, ofKm: 24 } }),
		);
		expect(keys(fields).slice(0, 3)).toEqual(['power', 'speed', 'distance']);
		expect(field(fields, 'speed').value).toBe('31.2');
		expect(field(fields, 'distance').value).toBe('3.2 of 24.0');
	});
});

describe('RIDE on a road (#3628)', () => {
	it('reads the dot’s speed, the road’s grade and how far along it', () => {
		const road = roadContext({
			virtualMps: 5,
			m: 1234,
			length: 3000,
			roadPct: 4.04,
		});
		const fields = fieldsFor('ride', ride(road));
		expect(keys(fields)).toEqual([
			'power',
			'speed',
			'grade',
			'distance',
			'cadence',
			'wkg',
		]);
		expect(field(fields, 'speed').value).toBe('18.0');
		expect(field(fields, 'grade').value).toBe('4.0');
		expect(field(fields, 'distance').value).toBe('1.2 of 3.0');
	});
});

describe('RIDE against your ghost (#3615, #3246)', () => {
	it('shows the gap beside the road in words, neon as a model’s output, never watt (G2)', () => {
		const fields = fieldsFor(
			'ride',
			ride({ split: { seconds: -12.3, best: true } }),
		);
		expect(field(fields, 'split')).toEqual({
			key: 'split',
			label: 'vs best',
			value: '12',
			unit: 's ahead',
			neon: true,
		});
		const last = fieldsFor(
			'ride',
			ride({ split: { seconds: 8, best: false } }),
		);
		expect(field(last, 'split').label).toBe('vs last');
		expect(field(last, 'split').value).toBe('8');
		expect(field(last, 'split').unit).toBe('s behind');
	});
});

describe('RIDE beside the pacer (#3281)', () => {
	it('shows the gap in metres from your side, neon, never watt', () => {
		const behind = fieldsFor(
			'ride',
			ride({ pacer: { metres: 12.4, category: 'C' } }),
		);
		expect(field(behind, 'pacer')).toEqual({
			key: 'pacer',
			label: 'Pacer C',
			value: '12',
			unit: 'm behind',
			neon: true,
		});
		const ahead = fieldsFor(
			'ride',
			ride({ pacer: { metres: -8, category: 'A' } }),
		);
		expect(field(ahead, 'pacer').unit).toBe('m ahead');
		expect(keys(fieldsFor('ride', ride({ pacer: null })))).not.toContain(
			'pacer',
		);
	});
});

describe("the one-home table, with the computer's own head (#3668)", () => {
	const road = { speedKph: 30.2, km: 1.2, ofKm: 7.1 };
	const headed = (over: Partial<ComputerContext> = {}) =>
		ride({ ownHead: true, hr: 150, ...over });

	it('reads RIDE as TARGETS says for each kind of ride', () => {
		// A workout with no road: Cadence and Heart.
		expect(keys(fieldsFor('ride', headed()))).toEqual(['cadence', 'hr']);
		// A workout on a road, its km and grade in slot 1: Speed, Cadence, Heart.
		expect(
			keys(fieldsFor('ride', headed({ road, grade: 3, roadLine: true }))),
		).toEqual(['speed', 'cadence', 'hr']);
		// A free ride on a road: and the gear, and the split against a ghost,
		// in the one-home table's order (Speed, Cadence, Heart, Gear, vs best).
		expect(
			keys(
				fieldsFor(
					'ride',
					headed({
						road,
						grade: 3,
						roadLine: true,
						gear: 'Gear 15',
						split: { seconds: 4, best: true },
					}),
				),
			),
		).toEqual(['speed', 'cadence', 'hr', 'gear', 'split']);
	});

	it('moves Execution to POWER and drops the 3 s field the head shows', () => {
		const ctx = headed({ execution: 0.93 });
		expect(keys(fieldsFor('ride', ctx))).not.toContain('execution');
		const power = keys(fieldsFor('power', ctx));
		expect(power[0]).toBe('execution');
		expect(power).not.toContain('power3');
	});

	it("keeps the flat surface's fields where the head is not drawn (#3670)", () => {
		expect(keys(fieldsFor('ride', ride({ hr: 150, execution: 0.9 })))).toEqual([
			'power',
			'cadence',
			'hr',
			'wkg',
			'execution',
		]);
	});
});

describe('POWER (ADR-0071)', () => {
	it('is the rolling powers, the block, NormPower, Intensity, the work and Load', () => {
		const fields = fieldsFor('power', ride({ target: 240 }));
		expect(fields.map((f) => [f.label, f.value, f.unit])).toEqual([
			['3 s', '251', 'W'],
			['10 s', '248', 'W'],
			['30 s', '240', 'W'],
			['Block', '238/240', 'W'],
			['NormPower', '236', 'W'],
			['Intensity', '0.94', undefined],
			['Work', '+142', 'XP'],
			['Load', '15', undefined],
		]);
	});

	it('reads the average where no block asks for anything', () => {
		expect(field(fieldsFor('power', ride()), 'block')).toMatchObject({
			label: 'Average',
			value: '238',
		});
	});

	it('names nothing by a trademark (docs/SPEC.md)', () => {
		const labels = fieldsFor('power', ride()).map((f) => f.label);
		for (const mark of ['TSS', 'IF', 'NP']) expect(labels).not.toContain(mark);
	});
});

describe('the glow', () => {
	it('marks the 3 s power and nothing else, on either page', () => {
		const all = ride({
			hr: 150,
			lthr: 165,
			execution: 0.9,
			grade: 3,
			gear: 'Gear 9',
			target: 240,
			road: { speedKph: 30, km: 1, ofKm: 10 },
		});
		const glowing = (page: 'ride' | 'power') =>
			fieldsFor(page, all)
				.filter((f) => f.glow)
				.map((f) => f.key);
		expect(glowing('ride')).toEqual(['power']);
		expect(glowing('power')).toEqual(['power3']);
	});

	it('goes out, with the numbers, when nothing is measured', () => {
		const stale = ride({ stale: true, hr: 150 });
		for (const page of ['ride', 'power'] as const)
			expect(fieldsFor(page, stale).filter((f) => f.glow)).toEqual([]);
		expect(field(fieldsFor('ride', stale), 'power').value).toBe('—');
		expect(field(fieldsFor('power', stale), 'power3').value).toBe('—');
	});
});

describe('the pages', () => {
	it('keeps POWER for a screen with its own live numbers', () => {
		expect(pagesFor({ stats })).toEqual(['ride', 'power']);
		expect(pagesFor({})).toEqual(['ride']);
	});

	it('turns both ways and wraps', () => {
		const pages = pagesFor({ stats });
		expect(turned(pages, 'ride', 1)).toBe('power');
		expect(turned(pages, 'power', 1)).toBe('ride');
		expect(turned(pages, 'ride', -1)).toBe('power');
		expect(turned(['ride'], 'ride', 1)).toBe('ride');
	});
});

describe('CLIMB (#3645)', () => {
	const climb = (over: Partial<ClimbView['card']> = {}, toFootM = 0) =>
		({
			card: {
				cls: 'I',
				n: 3,
				of: 4,
				nextInM: 4800,
				toTopM: 2400,
				ascentLeftM: 186.4,
				avgLeftPct: 7.77,
				grade: 8.46,
				flammeRouge: false,
				summited: false,
				...over,
			},
			climb: { startM: 1000, topM: 5000, gainM: 320, cls: 'I' },
			m: 2600,
			toFootM,
			heightNow: 600,
			bars: [],
			lo: 500,
			hi: 820,
		}) as ClimbView;

	it('is a page only while a classed climb is near, between RIDE and POWER', () => {
		expect(pagesFor({ stats, climb: climb() })).toEqual([
			'ride',
			'climb',
			'power',
		]);
		expect(pagesFor({ stats, climb: null })).toEqual(['ride', 'power']);
	});

	it('names the page by the climb it is on; the next climb is on the road line', () => {
		expect(climbHeader(climb())).toBe('CLIMB 3 OF 4');
		expect(climbHeader(climb({ nextInM: undefined, n: 4 }))).toBe(
			'CLIMB 4 OF 4',
		);
	});

	it('is to the top, ascent left and average left; grade is on the road line', () => {
		const fields = fieldsFor('climb', ride({ climb: climb() }));
		expect(fields.map((f) => [f.label, f.value, f.unit])).toEqual([
			['To top', '2.4', 'km'],
			['Ascent', '186', 'm'],
			['Avg left', '7.8', '%'],
		]);
		const near = fieldsFor('climb', ride({ climb: climb({ toTopM: 420 }) }));
		expect(near[0]).toMatchObject({ value: '400', unit: 'm' });
	});
});

describe('MAP (#3645)', () => {
	const map = {
		road: { length: 40, heights: [0, 1, 2], turns: [0, 0] },
		m: 0,
		climbs: [],
	};

	it('is a page on a road, after POWER and before RACE', () => {
		expect(pagesFor({ stats, map })).toEqual(['ride', 'power', 'map']);
		expect(pagesFor({ stats, map: null })).toEqual(['ride', 'power']);
		expect(pagesFor({ map, race: undefined })).toEqual(['ride', 'map']);
	});

	it('shows no fields: its numbers are slot 1 road line', () => {
		expect(fieldsFor('map', ride({ map }))).toEqual([]);
	});
});

describe('RACE (#3174)', () => {
	const race = (over: Partial<RaceReadout> = {}): RaceReadout => ({
		at: 0,
		klaxonAt: 0,
		phase: 'racing',
		par: 18.4,
		category: 'C',
		place: 2,
		of: 4,
		toLine: 3000,
		shelter: 0,
		gaps: {},
		...over,
	});

	it('is a page only while you race', () => {
		expect(pagesFor({ stats })).toEqual(['ride', 'power']);
		expect(pagesFor({ stats, race: race() })).toEqual([
			'ride',
			'power',
			'race',
		]);
		expect(pagesFor({ race: race() })).toEqual(['ride', 'race']);
	});

	it('is the gap to par, then your place in your Category, and W/kg stays in its one home', () => {
		const fields = fieldsFor('race', ride({ race: race() }));
		expect(keys(fields)).toEqual(['par', 'place', 'shelter']);
		expect(field(fields, 'par')).toMatchObject({ value: '+0:18', neon: true });
		expect(field(fields, 'place')).toMatchObject({
			label: 'in C',
			value: '2nd of 4',
		});
		expect(field(fields, 'par').label).toBe('vs par');
	});

	it('draws the model in neon, never watt, and glows nothing', () => {
		const fields = fieldsFor('race', ride({ race: race() }));
		expect(field(fields, 'par').neon).toBe(true);
		expect(field(fields, 'place').neon).toBe(true);
		expect(fields.some((f) => f.glow)).toBe(false);
	});

	it('counts your matches last, in neon, and leaves them out with no model (#3263)', () => {
		const fields = fieldsFor(
			'race',
			ride({ race: race(), matches: { left: 3, line: null } }),
		);
		expect(keys(fields)).toEqual(['par', 'place', 'shelter', 'matches']);
		expect(field(fields, 'matches')).toMatchObject({
			label: 'Matches',
			value: '3',
			unit: 'of 4',
			neon: true,
		});
		expect(field(fields, 'matches').glow).toBeFalsy();
		const none = fieldsFor(
			'race',
			ride({ race: race(), matches: { left: null, line: 'hint' } }),
		);
		expect(keys(none)).toEqual(['par', 'place', 'shelter']);
	});

	it('says the shelter in a word and the drag it takes, in neon and never watt (#3265)', () => {
		const wheel = field(
			fieldsFor('race', ride({ race: race({ shelter: 0.34, inWheel: true }) })),
			'shelter',
		);
		expect(wheel).toMatchObject({
			label: 'In the wheel',
			value: '−34',
			unit: '%',
			neon: true,
		});
		expect(wheel.glow).toBeFalsy();
		// The word holds while the number already moved (the hysteresis).
		const easing = field(
			fieldsFor('race', ride({ race: race({ shelter: 0.12, inWheel: true }) })),
			'shelter',
		);
		expect(easing).toMatchObject({ label: 'In the wheel', value: '−12' });
		const wind = field(fieldsFor('race', ride({ race: race() })), 'shelter');
		expect(wind).toMatchObject({ label: 'In the wind', value: '0' });
	});

	it('reads behind as −, and has nothing to say before km 0', () => {
		const behind = fieldsFor('race', ride({ race: race({ par: -7 }) }));
		expect(field(behind, 'par').value).toBe('−0:07');
		const neutral = fieldsFor('race', ride({ race: race({ par: null }) }));
		expect(field(neutral, 'par').value).toBe('—');
	});
});
