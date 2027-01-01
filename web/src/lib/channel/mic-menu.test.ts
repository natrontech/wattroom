import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MenuItem } from '#lib/context-menu.svelte.ts';
import { micMenu } from '#lib/channel/mic-menu.ts';
import { soundPanel } from '#lib/channel/sound-panel.svelte.ts';

// Opening the panel asks the browser for devices on the way in (#658).
vi.mock('#lib/channel/connection.svelte.ts', () => ({
	channelConnection: { current: { av: { refreshDevices: () => {} } } },
}));

// A phone is the pointer, not the width (#2142) — the one thing the gate
// entries below branch on.
const env = vi.hoisted(() => ({ coarse: false }));
vi.mock('#lib/device.svelte.ts', () => ({
	device: env,
	deviceWord: () => (env.coarse ? 'phone' : 'desktop'),
}));

const items = (entries: ReturnType<typeof micMenu>): MenuItem[] =>
	entries.filter((entry): entry is MenuItem => entry !== 'separator');

const voice = (over: Partial<Parameters<typeof micMenu>[0]> = {}) => ({
	micOn: true,
	mics: [
		{ deviceId: 'built-in', label: 'MacBook Pro Microphone' },
		{ deviceId: 'usb', label: '' },
	],
	micId: 'built-in',
	setMic: vi.fn(),
	...over,
});

describe('micMenu (#914)', () => {
	beforeEach(() => {
		soundPanel.open = false;
		env.coarse = false;
	});

	it('says what the click already does, either way round', () => {
		const onMic = vi.fn();
		const [mute] = items(micMenu(voice(), onMic));
		expect(mute.label).toBe('Mute');
		mute.onSelect();
		expect(onMic).toHaveBeenCalledOnce();
		expect(items(micMenu(voice({ micOn: false }), onMic))[0].label).toBe(
			'Unmute',
		);
	});

	it('marks the mic you are on rather than greying it out', () => {
		const list = items(micMenu(voice(), () => {}));
		expect(list.map((item) => [item.label, item.hint])).toEqual([
			['Mute', undefined],
			['System default', undefined],
			['MacBook Pro Microphone', 'on'],
			['Microphone 2', undefined],
			['Sound and camera…', undefined],
		]);
		expect(list.every((item) => !item.disabled)).toBe(true);
	});

	// An unnamed device is numbered, not blank, and the browser's own choice
	// leads the list — `deviceOptions`, so the panel says the same words.
	it('switches which microphone you speak through', () => {
		const setMic = vi.fn();
		const list = items(micMenu(voice({ setMic }), () => {}));
		list.find((item) => item.label === 'Microphone 2')?.onSelect();
		list.find((item) => item.label === 'System default')?.onSelect();
		expect(setMic.mock.calls).toEqual([['usb'], ['']]);
	});

	// The threshold is its meter (#289), so the menu hands you the surface
	// that has one instead of a number you cannot aim.
	it('offers the way to the meter for the threshold itself', () => {
		const tune = items(micMenu(voice(), () => {})).at(-1)!;
		expect(tune.label).toBe('Sound and camera…');
		tune.onSelect();
		expect(soundPanel.open).toBe(true);
	});

	// #2142: a handheld has no line to set (docs/SPEC.md), so the menu's words
	// must not promise one.
	it('says the same on a handheld', () => {
		env.coarse = true;
		const list = items(micMenu(voice(), () => {}));
		expect(list.map((item) => item.label)).toEqual([
			'Mute',
			'System default',
			'MacBook Pro Microphone',
			'Microphone 2',
			'Sound and camera…',
		]);
		list.at(-1)!.onSelect();
		expect(soundPanel.open).toBe(true);
	});

	it('says which mic opens by itself beside Bluetooth headphones', () => {
		const list = items(
			micMenu(voice({ micId: '' }), () => {}, {
				deviceId: 'built-in',
				label: 'MacBook Pro Microphone',
			}),
		);
		expect(list[1]).toMatchObject({
			label: 'Automatic: MacBook Pro Microphone',
			hint: 'on',
		});
	});
});
