import { describe, expect, it } from 'vitest';
import type { PauseState, ViewState } from '#lib/protocol.ts';
import { clockActions, LAST_BLOCK } from './remote-blocks';
import {
	CONTROLS,
	gearReadout,
	PHOTOS_FULL,
	phoneControls,
	phoneViews,
	remoteLine,
} from './ride-controls';
import { OFFERED } from './ride-offers.svelte';

const view = (v: Partial<ViewState> = {}): ViewState => ({
	look: '3d',
	world: true,
	offers: ['view-3d', 'view-flat', 'tv'],
	...v,
});
const solo: PauseState = { pausable: true, paused: false, blocks: true };
const names = (v: ViewState | null, pause: PauseState | null) => {
	const { picture, clock } = phoneControls(v, pause);
	return {
		picture: picture.map((t) => t.control),
		clock: clock.map((t) => t.control),
	};
};
const held = (v: ViewState | null, pause: PauseState | null) => {
	const { picture, clock } = phoneControls(v, pause);
	return [...picture, ...clock].filter((t) => t.disabled).map((t) => t.control);
};

describe('the ride’s controls, one list for the bar and the phone', () => {
	it('sends only what the riding screen runs', () => {
		// Every control the phone draws is an action a riding screen handles:
		// its own controls' offers, the clock's, the world's and Cheer.
		const handled = new Set<string>([
			...OFFERED,
			...Object.keys(clockActions(() => null)),
			'camera',
			'photo',
			'cheer-back',
		]);
		// Flag is the bar's alone, and PhoneTile's type keeps it off the phone.
		for (const control of Object.keys(CONTROLS).filter((c) => c !== 'flag'))
			expect(handled, control).toContain(control);
	});

	it('gives a workout alone its clock, with Pause in the middle', () => {
		expect(names(view(), solo)).toEqual({
			picture: ['camera', 'photo'],
			clock: ['extend', 'pause', 'skip'],
		});
	});

	it('leaves a session’s and a ramp test’s clock alone', () => {
		expect(names(view(), { pausable: false, paused: false }).clock).toEqual([]);
	});

	it('draws nothing that cannot work, where it drew it held', () => {
		// Camera and Photo only while the rider looks at 3D: not flat, not on the
		// map over a world that still draws, not under TV mode.
		for (const v of [
			{ world: false, look: 'flat' },
			{ look: 'map' },
			{ tv: true },
		])
			expect(names(view(v), solo).picture, JSON.stringify(v)).toEqual([]);
		// A road workout's blocks end at their metres (#3499).
		expect(names(view(), { ...solo, blocks: false }).clock).toEqual(['pause']);
		expect(names(null, null)).toEqual({ picture: [], clock: [] });
	});

	it('offers End only where the riding screen has one', () => {
		expect(phoneControls(view(), solo).end).toBe(false);
		expect(phoneControls(view({ offers: ['end'] }), solo).end).toBe(true);
	});

	it('turns Pause into Resume while paused, pressed', () => {
		const { clock } = phoneControls(view(), { ...solo, paused: true });
		expect(clock.find((t) => t.control === 'resume')).toEqual({
			control: 'resume',
			pressed: true,
		});
		expect(clock.some((t) => t.control === 'pause')).toBe(false);
	});

	it.each<[string, ViewState | null, PauseState, string[], string | null]>([
		['all live', view(), solo, [], null],
		[
			'the last block holds Skip where it stands',
			view(),
			{ ...solo, last: true },
			['skip'],
			LAST_BLOCK,
		],
		[
			'the ride’s photos at their cap hold Photo (#4495)',
			view({ pictures: 5 }),
			solo,
			['photo'],
			PHOTOS_FULL,
		],
	])('%s', (_, v, pause, want, hint) => {
		expect(held(v, pause)).toEqual(want);
		expect(phoneControls(v, pause).hint).toBe(hint);
	});
});

describe('what the big screen shows, one choice on the phone', () => {
	const row = (v: ViewState | null) =>
		phoneViews(v).map((s) => `${s.pressed ? '*' : ''}${s.word}`);
	it.each<[string, ViewState | null, string[]]>([
		[
			'the switch’s segments and TV mode',
			view({ look: 'map', offers: ['view-flat', 'view-map', 'tv'] }),
			['Flat', '*Map', 'TV'],
		],
		[
			'TV mode covers the view under it',
			view({ tv: true }),
			['3D', 'Flat', '*TV'],
		],
		[
			'off a road there is the ride, or TV mode',
			view({ look: 'flat', world: false, offers: ['tv'] }),
			['*Ride', 'TV'],
		],
		[
			'a riding screen with no TV mode',
			view({ offers: ['view-3d', 'view-room'] }),
			['*3D', 'Lounge'],
		],
		['nothing to choose', view({ offers: [] }), []],
		['before the screen answers', null, []],
	])('%s', (_, v, want) => {
		expect(row(v)).toEqual(want);
	});

	it('sends the riding screen’s own actions, and none to leave TV off a road', () => {
		expect(phoneViews(view()).map((v) => v.action)).toEqual([
			'view-3d',
			'view-flat',
			'tv',
		]);
		expect(phoneViews(view({ offers: ['tv'] }))[0].action).toBeNull();
	});
});

describe('the phone remote’s line (#4253)', () => {
	it.each([
		['no answer yet', null, false, 'desktop', null],
		[
			'flat',
			view({ look: 'flat', world: false, camera: 'side' }),
			false,
			'desktop',
			'Riding on your desktop',
		],
		[
			'3D with its camera',
			view({ camera: 'heli' }),
			false,
			'desktop',
			'Riding on your desktop · Overhead camera',
		],
		['paused', view(), true, 'tablet', 'Paused on your tablet'],
		['a screen with no word', view(), false, '', 'Riding on your other screen'],
	] as const)('%s', (_, v, paused, where, want) => {
		expect(remoteLine(v, paused, where)).toBe(want);
	});
});

describe('the one big number over Easier and Harder (#3334)', () => {
	it.each([
		['±0', 'Gear', '±0', ''],
		['−3', 'Gear', '−3', ''],
		['Gear 24', 'Gear', '24', ''],
		['Bias 103%', 'Target', '103', '%'],
		['1000 W', 'Target', '1000', 'W'],
	])('%s', (label, name, value, unit) => {
		expect(gearReadout({ label, atEnd: false })).toEqual({ name, value, unit });
	});
});
