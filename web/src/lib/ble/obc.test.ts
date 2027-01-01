import { describe, expect, it } from 'vitest';
import {
	OBC_BUTTONS,
	WATTROOM_APP_INFO,
	createObcButtons,
	decodeObc,
	decodeObcStream,
	encodeAppInfo,
	encodeHaptic,
	type ObcAction,
	type ObcEdge,
} from './obc';

// Every fixture below is a byte string printed in OpenBikeControl's BLE.md,
// PROTOCOL.md or MDNS.md (protocol v1).
const msg = (...bytes: number[]) => decodeObc(Uint8Array.of(...bytes));

describe('OpenBikeControl messages (#3335)', () => {
	it.each([
		['one press', [0x01, 0x01, 0x01], [{ id: 0x01, state: 0x01 }]],
		[
			'a press and a release',
			[0x01, 0x01, 0x01, 0x02, 0x00],
			[
				{ id: 0x01, state: 0x01 },
				{ id: 0x02, state: 0x00 },
			],
		],
		['an analog input', [0x01, 0x10, 0x80], [{ id: 0x10, state: 0x80 }]],
		[
			'one button, three actions',
			[0x01, 0x01, 0x01, 0x30, 0x01, 0x14, 0x01],
			[
				{ id: 0x01, state: 0x01 },
				{ id: 0x30, state: 0x01 },
				{ id: 0x14, state: 0x01 },
			],
		],
	])('decodes Button State: %s', (_, bytes, buttons) => {
		expect(msg(...bytes)).toEqual({ type: 'buttons', buttons });
	});

	it('decodes Device Status, with no battery as null', () => {
		expect(msg(0x02, 0x55, 0x01)).toEqual({
			type: 'status',
			battery: 85,
			connected: true,
		});
		expect(msg(0x02, 0xff, 0x01)).toEqual({
			type: 'status',
			battery: null,
			connected: true,
		});
	});

	it('drops a frame cut short or of another type', () => {
		expect(msg(0x01)).toBeNull();
		expect(msg(0x01, 0x01)).toBeNull();
		expect(msg(0x01, 0x01, 0x01, 0x02)).toBeNull();
		expect(msg(0x02, 0x55)).toBeNull();
		expect(msg(0x03, 0x01, 0x00, 0x00)).toBeNull();
		expect(msg()).toBeNull();
	});

	it('encodes App Information as the spec prints it', () => {
		const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
		expect([
			...encodeAppInfo('zwift', '1.52.0', [0x01, 0x02, 0x10, 0x14]),
		]).toEqual([
			0x04,
			0x01,
			0x05,
			...text('zwift'),
			0x06,
			...text('1.52.0'),
			0x04,
			0x01,
			0x02,
			0x10,
			0x14,
		]);
	});

	it('tells a controller exactly the buttons WattRoom answers, and never Gear Set', () => {
		const ids = Object.keys(OBC_BUTTONS).map(Number);
		expect(WATTROOM_APP_INFO.slice(0, 11)).toEqual(
			Uint8Array.of(0x04, 0x01, 0x08, ...new TextEncoder().encode('wattroom')),
		);
		expect(WATTROOM_APP_INFO[11]).toBe(0x00);
		expect(WATTROOM_APP_INFO[12]).toBe(ids.length);
		expect([...WATTROOM_APP_INFO.slice(13)]).toEqual(ids);
		expect(ids).not.toContain(0x03);
	});

	// BikeControl's defaults for a Zwift Click V2 (#4532): the left pad's
	// arrows, A, B and Y. Z sends no OBC ID at all.
	it.each([
		['Up, the left pad’s ↑', 0x10, 'page-prev'],
		['Down, the left pad’s ↓', 0x11, 'page-next'],
		['Steer Left, the left pad’s ←', 0x18, 'page-prev'],
		['Steer Right, the left pad’s →', 0x19, 'page-next'],
		['Select, A', 0x14, 'details'],
		['Back, B', 0x15, 'back'],
		['Menu, Y', 0x16, 'next-view'],
	] as const)('answers %s, and tells the controller so', (_, id, action) => {
		expect(OBC_BUTTONS[id]).toBe(action);
		expect([...WATTROOM_APP_INFO.slice(13)]).toContain(id);
	});

	it('leaves Home and Lap out: WattRoom has nothing to run for them', () => {
		for (const id of [0x17, 0x35]) {
			expect(OBC_BUTTONS[id]).toBeUndefined();
			expect([...WATTROOM_APP_INFO.slice(13)]).not.toContain(id);
		}
	});

	it('maps Shift Up and Increase Difficulty to Harder, their downs to Easier', () => {
		expect([0x01, 0x30].map((id) => OBC_BUTTONS[id])).toEqual([
			'harder',
			'harder',
		]);
		expect([0x02, 0x31].map((id) => OBC_BUTTONS[id])).toEqual([
			'easier',
			'easier',
		]);
	});

	it('encodes haptics: one short buzz a shift, the warning at an end', () => {
		expect(encodeHaptic('shift')).toEqual(
			Uint8Array.of(0x03, 0x01, 0x00, 0x00),
		);
		expect(encodeHaptic('end')).toEqual(Uint8Array.of(0x03, 0x06, 0x00, 0x00));
	});
});

describe('OBC buttons into action edges', () => {
	function edges() {
		const seen: [ObcAction, ObcEdge][] = [];
		const buttons = createObcButtons((action, edge) =>
			seen.push([action, edge]),
		);
		return { seen, take: (...b: number[]) => buttons.take(msg(...b)), buttons };
	}

	it('makes one press of a button that sends Shift Up and Increase Difficulty', () => {
		const { seen, take } = edges();
		take(0x01, 0x01, 0x01, 0x30, 0x01, 0x14, 0x01);
		take(0x01, 0x01, 0x00, 0x30, 0x00, 0x14, 0x00);
		expect(seen).toEqual([
			['harder', 'down'],
			['harder', 'up'],
		]);
	});

	it('holds an action until the last of its ids is up', () => {
		const { seen, take } = edges();
		take(0x01, 0x02, 0x01);
		take(0x01, 0x31, 0x01);
		take(0x01, 0x02, 0x00);
		expect(seen).toEqual([['easier', 'down']]);
		take(0x01, 0x31, 0x00);
		expect(seen).toEqual([
			['easier', 'down'],
			['easier', 'up'],
		]);
	});

	it('ignores buttons it does not answer, Gear Set and device status', () => {
		const { seen, take } = edges();
		take(0x01, 0x03, 0x05, 0x17, 0x01, 0x1b, 0x94);
		take(0x02, 0x55, 0x01);
		expect(seen).toEqual([]);
	});

	it('runs each Click V2 button BikeControl sends, press and release', () => {
		const { seen, take } = edges();
		for (const id of [0x10, 0x11, 0x18, 0x19, 0x14, 0x15, 0x16]) {
			take(0x01, id, 0x01);
			take(0x01, id, 0x00);
		}
		expect(seen).toEqual(
			[
				'page-prev',
				'page-next',
				'page-prev',
				'page-next',
				'details',
				'back',
				'next-view',
			]
				.map((a) => [
					[a, 'down'],
					[a, 'up'],
				])
				.flat(),
		);
	});

	it('takes a navigation ID sent with a shift as the fallback, and only shifts', () => {
		const { seen, take } = edges();
		// PROTOCOL.md's own: a Plus that sends Shift Up, Increase Difficulty and Select.
		take(0x01, 0x01, 0x01, 0x30, 0x01, 0x14, 0x01);
		take(0x01, 0x01, 0x00, 0x30, 0x00, 0x14, 0x00);
		take(0x01, 0x02, 0x01, 0x11, 0x01);
		take(0x01, 0x02, 0x00, 0x11, 0x00);
		take(0x01, 0x01, 0x01, 0x16, 0x01);
		take(0x01, 0x01, 0x00, 0x16, 0x00);
		expect(seen).toEqual([
			['harder', 'down'],
			['harder', 'up'],
			['easier', 'down'],
			['easier', 'up'],
			['harder', 'down'],
			['harder', 'up'],
		]);
		// Alone, the same Select opens the rail.
		take(0x01, 0x14, 0x01);
		expect(seen.at(-1)).toEqual(['details', 'down']);
	});

	it('lets go of every held action when the link drops, once', () => {
		const { seen, take, buttons } = edges();
		take(0x01, 0x01, 0x01, 0x44, 0x01, 0x40, 0x01);
		take(0x01, 0x40, 0x00);
		seen.length = 0;
		buttons.drop();
		buttons.drop();
		expect(seen).toEqual([
			['harder', 'drop'],
			['clean', 'drop'],
		]);
	});
});

describe('OBC over TCP: messages back to back in one read (#3336)', () => {
	const stream = (...bytes: number[]) =>
		decodeObcStream(Uint8Array.of(...bytes));
	const press = (id: number, state: number) => ({
		type: 'buttons',
		buttons: [{ id, state }],
	});
	const status = { type: 'status', battery: 85, connected: true };

	it('reads one message as decodeObc does, MDNS.md examples included', () => {
		expect(stream(0x01, 0x01, 0x01)).toEqual([press(0x01, 0x01)]);
		expect(stream(0x01, 0x01, 0x01, 0x02, 0x00)).toEqual([
			{
				type: 'buttons',
				buttons: [
					{ id: 0x01, state: 0x01 },
					{ id: 0x02, state: 0x00 },
				],
			},
		]);
		expect(stream(0x02, 0x55, 0x01)).toEqual([status]);
	});

	it('cuts a release glued to device status, so the shift lets go', () => {
		expect(stream(0x01, 0x01, 0x00, 0x02, 0x55, 0x01)).toEqual([
			press(0x01, 0x00),
			status,
		]);
		expect(stream(0x02, 0x55, 0x01, 0x01, 0x01, 0x00)).toEqual([
			status,
			press(0x01, 0x00),
		]);
	});

	it('cuts a press and its release into two messages', () => {
		expect(stream(0x01, 0x01, 0x01, 0x01, 0x01, 0x00)).toEqual([
			press(0x01, 0x01),
			press(0x01, 0x00),
		]);
		expect(
			stream(0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x01, 0x02, 0x01),
		).toEqual([press(0x01, 0x01), press(0x01, 0x00), press(0x02, 0x01)]);
	});

	it('drops a read that cuts no whole way, an empty one, and a flood', () => {
		expect(stream(0x01, 0x01)).toEqual([]);
		expect(stream(0x03, 0x01, 0x00, 0x00)).toEqual([]);
		expect(stream()).toEqual([]);
		expect(decodeObcStream(new Uint8Array(4097).fill(0x01))).toEqual([]);
	});
});
