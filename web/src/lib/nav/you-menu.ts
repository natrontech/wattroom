/**
 * You, as an object (#898, #904). The you-panel at the foot of the sidebar
 * already carries two destinations; this is where your mix joins them, on the
 * same rule as a rider's volume (#874): a control lives on the thing it belongs
 * to. Neither the cue level nor the duck depth has a surface of its own — cues
 * fire from a voice channel, from chat, from a poke and from a toast, and the
 * dip touches music and cues alike — but both are *yours*, per device, and this
 * is the one object that is you on every screen.
 */
import Bell from '@lucide/svelte/icons/bell';
import ChevronsDown from '@lucide/svelte/icons/chevrons-down';
import LogOut from '@lucide/svelte/icons/log-out';
import Settings from '@lucide/svelte/icons/settings';
import Smile from '@lucide/svelte/icons/smile';
import User from '@lucide/svelte/icons/user';
import { account } from '#lib/account.svelte.ts';
import type { MenuEntry, MenuSlider } from '#lib/context-menu.svelte.ts';
import { channelConnection } from '#lib/channel/connection.svelte.ts';
import { deviceOptions } from '#lib/channel/device-options.ts';
import { play } from '#lib/sound/cues.ts';
import { lowered, percent } from '#lib/sound/fader.ts';
import { mixer } from '#lib/sound/mixer.svelte.ts';
import { statusEditor } from '#lib/status-line/editor.svelte.ts';

/** Percent, like every other fader in a menu; `mixer.cues` is a 0–1 gain. */
const cueFader = (): MenuSlider => ({
	kind: 'slider',
	label: 'App sounds',
	icon: Bell,
	min: 0,
	max: 100,
	step: 1,
	value: Math.round(mixer.cues * 100),
	format: (value) => percent(value / 100),
	onInput: (value) => mixer.setCues(value / 100),
	// On release, not on every input: a level you cannot hear is not a level
	// you can set, and playing through a drag is a machine gun.
	onChange: () => play('chat', { say: 'App sounds, this loud' }),
});

/**
 * How far music and cues dip while someone is speaking (#904). The same mix
 * as the cues, and the same object: it is not the jukebox's property — the
 * cues dip too — and it is not one rider's. Offered only in a voice channel,
 * because outside one there is no voice to dip under.
 *
 * Right is more, exactly as the Sound panel's fader reads: two homes for one
 * control must not disagree about which way it goes.
 */
function duckFader(): MenuSlider | undefined {
	if (!channelConnection.current) return undefined;
	return {
		kind: 'slider',
		label: 'Music when someone talks',
		icon: ChevronsDown,
		min: 0,
		max: 100,
		step: 1,
		value: Math.round((1 - mixer.duck) * 100),
		format: (value) => lowered(1 - value / 100),
		onInput: (value) => mixer.setDuck(1 - value / 100),
	};
}

/**
 * Which device the voice comes out of (#920). There is no speaker button in
 * the app to hang this on, and it is the same thing the cue level is: your
 * ears. Only where the browser can switch sinks — Chrome can, Firefox and
 * Safari cannot — because a control that cannot do anything should not be
 * drawn (`ux.md`). Voice only, as the panel's own label says: the jukebox is
 * an iframe and takes the system's output whatever this says.
 */
function speakers(): MenuEntry[] {
	const av = channelConnection.call?.av;
	if (!av?.canPickOutput) return [];
	const options = deviceOptions(av.outs, 'Speakers');
	// One entry is the system default alone: nothing to choose between.
	if (options.length < 2) return [];
	return [
		'separator',
		...options.map((device): MenuEntry => ({
			label: device.label,
			hint: device.value === av.outId ? 'on' : undefined,
			onSelect: () => av.setOut(device.value),
		})),
	];
}

export function youMenu(go: (href: string) => void): MenuEntry[] {
	const duck = duckFader();
	return [
		// Where Slack keeps it: first thing under your own face (ADR-0060).
		// Your rider page offers it too — nothing lives only in a menu.
		{
			label: account.me?.statusLine ? 'Edit your status' : 'Set a status',
			icon: Smile,
			onSelect: statusEditor.show,
		},
		// /u/me (#1330): yours without knowing your id, so never greyed.
		{ label: 'Your rider page', icon: User, onSelect: () => go('/u/me') },
		{ label: 'Settings', icon: Settings, onSelect: () => go('/settings') },
		'separator',
		cueFader(),
		...(duck ? [duck] : []),
		...speakers(),
		// Signing out is not a setting, and it was only ever reachable from
		// Settings › Your data, between "Export everything" and "Delete account"
		// (#1860). A rider looking for the way out reaches for their avatar, and
		// this menu is what the avatar opens. Last, after a separator, with the
		// danger token (ux.md) — and still on Your data, because nothing lives
		// only in a menu. The shell sends a signed-out session to /login itself,
		// so there is nowhere to navigate to here.
		'separator',
		{
			label: 'Sign out',
			icon: LogOut,
			danger: true,
			onSelect: () => void account.signOut(),
		},
	];
}
