import { describe, expect, it, vi } from 'vitest';
import type {
	MenuEntry,
	MenuItem,
	MenuSlider,
} from '#lib/context-menu.svelte.ts';
import { account } from '#lib/account.svelte.ts';
import { youMenu } from '#lib/nav/you-menu.ts';
import { mixer } from '#lib/sound/mixer.svelte.ts';
import { statusEditor } from '#lib/status-line/editor.svelte.ts';

// The voice channel decides whether a voice can dip anything (#904), and
// whether this browser can move the voice to another output (#920).
const connection = vi.hoisted(() => ({
	current: null as unknown,
	get call() {
		return this.current;
	},
}));
vi.mock('#lib/channel/connection.svelte.ts', () => ({
	channelConnection: connection,
}));

// The cue engine is an AudioContext; the fader only has to reach it.
const cues = vi.hoisted(() => ({ played: [] as string[] }));
vi.mock('#lib/sound/cues.ts', () => ({
	play: (id: string) => void cues.played.push(id),
	setVolume: () => {},
	setDuckLevel: () => {},
}));

const isItem = (entry: MenuEntry): entry is MenuItem =>
	entry !== 'separator' && entry.kind !== 'slider';
const isSlider = (entry: MenuEntry): entry is MenuSlider =>
	entry !== 'separator' && entry.kind === 'slider';

describe('youMenu (#898)', () => {
	it('opens with your status, then your page and your settings', () => {
		const go = vi.fn();
		const [status, page, settings] = youMenu(go).filter(isItem);
		// ADR-0060: first thing under your own face, as Slack has it.
		expect(status.label).toBe('Set a status');
		status.onSelect();
		expect(statusEditor.open).toBe(true);
		statusEditor.close();
		expect([page.label, settings.label]).toEqual([
			'Your rider page',
			'Settings',
		]);
		page.onSelect();
		settings.onSelect();
		expect(go.mock.calls).toEqual([['/u/me'], ['/settings']]);
		expect(page.disabled).toBeUndefined();
	});

	it('is the cue level in percent, and plays a cue at the level it lands on', () => {
		mixer.setCues(0.4);
		const [fader] = youMenu(() => {}).filter(isSlider);
		expect([fader.value, fader.format(fader.value), fader.max]).toEqual([
			40,
			'40%',
			100,
		]);
		fader.onInput(65);
		expect(mixer.cues).toBeCloseTo(0.65);
		// Nothing sounds while the thumb moves; the release demonstrates it.
		expect(cues.played).toEqual([]);
		fader.onChange?.(65);
		expect(cues.played).toEqual(['block']);
		mixer.setCues(0.7);
	});
});

// The drop belongs to the same mix, and reads the way the Sound panel's fader
// reads: right is more (#904).
describe('youMenu duck', () => {
	it('offers no dip outside a voice channel — there is no voice to dip under', () => {
		connection.current = null;
		expect(
			youMenu(() => {})
				.filter(isSlider)
				.map((fader) => fader.label),
		).toEqual(['App sounds']);
	});

	it('is how far it drops, off at the bottom, and never disagrees with the panel', () => {
		connection.current = { av: {} };
		mixer.setDuck(0.7);
		const duck = youMenu(() => {}).filter(isSlider)[1];
		expect([duck.label, duck.value, duck.format(duck.value)]).toEqual([
			'Music when someone talks',
			30,
			'\u221230%',
		]);
		expect(duck.format(0)).toBe('Off');
		duck.onInput(25);
		expect(mixer.duck).toBeCloseTo(0.75);
		mixer.setDuck(0.75);
		connection.current = null;
	});
});

// Your ears, where the cue level already is (#920).
describe('youMenu speakers', () => {
	const av = (over: Record<string, unknown> = {}) => ({
		av: {
			canPickOutput: true,
			outs: [{ deviceId: 'hdmi', label: 'LG Display' }],
			outId: '',
			setOut: vi.fn(),
			...over,
		},
	});
	const labels = () =>
		youMenu(() => {}).map((e) => e !== 'separator' && e.label);

	it('offers no output list where the browser cannot switch sinks', () => {
		connection.current = av({ canPickOutput: false });
		expect(labels()).not.toContain('LG Display');
		connection.current = av({ outs: [] });
		expect(labels()).not.toContain('System default');
	});

	it('marks where the voice comes out, and moves it', () => {
		const setOut = vi.fn();
		connection.current = av({ setOut });
		const entries = youMenu(() => {}).filter(
			(entry): entry is MenuItem =>
				entry !== 'separator' && entry.kind !== 'slider',
		);
		// The outputs are no longer the tail of the menu — Sign out is (#1860).
		expect(
			entries.map((item) => [item.label, item.hint]).slice(-3, -1),
		).toEqual([
			['System default', 'on'],
			['LG Display', undefined],
		]);
		entries.at(-2)!.onSelect();
		expect(setOut).toHaveBeenCalledWith('hdmi');
		connection.current = null;
	});
});

/**
 * The way out of the account (#1860). It was only ever on Settings › Your data,
 * between "Export everything" and "Delete account" — a heading nobody looking
 * to sign out would open. Riders reach for their avatar, which is what opens
 * this menu.
 */
describe('youMenu sign out', () => {
	it('offers the way out last, marked destructive', () => {
		connection.current = null;
		const entries = youMenu(() => {});
		// After a separator, and the tail of the menu (ux.md).
		expect(entries.at(-2)).toBe('separator');
		const last = entries.filter(isItem).at(-1)!;
		expect(entries.at(-1)).toBe(last);
		expect([last.label, last.danger]).toEqual(['Sign out', true]);
	});

	it('signs the account out when chosen', () => {
		const signOut = vi.spyOn(account, 'signOut').mockResolvedValue();
		const last = youMenu(() => {})
			.filter(isItem)
			.at(-1)!;
		last.onSelect();
		expect(signOut).toHaveBeenCalled();
		signOut.mockRestore();
	});
});
