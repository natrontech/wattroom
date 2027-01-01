/**
 * The microphone, as an object (#914). Same rule as the rest of the mix
 * (#874): what belongs to one thing lives on that thing. Which microphone you
 * speak through is a choice, on the object it belongs to (#920). The list comes from `micOptions`,
 * so the menu and the panel cannot disagree about what an unnamed device is
 * called. No refresh call is needed — `av` re-reads devices on a
 * `devicechange` and when the permission grant makes labels readable (#658),
 * and this menu only exists once you are in voice.
 *
 * How loud you have to be is not here on purpose. Its slider is its meter
 * (`GateMeter`, #289): you set it by dragging the line under your own live
 * level. A number in a menu would not be settable, so the menu opens the
 * panel that has the meter instead.
 */
import Mic from '@lucide/svelte/icons/mic';
import MicOff from '@lucide/svelte/icons/mic-off';
import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
import type { MenuEntry } from '#lib/context-menu.svelte.ts';
import { type Device, micOptions } from '#lib/channel/device-options.ts';
import { openSoundPanel } from '#lib/channel/sound-panel.svelte.ts';

export interface MicVoice {
	micOn: boolean;
	mics: Device[];
	micId: string;
	setMic: (id: string) => void | Promise<void>;
}

export function micMenu(
	voice: MicVoice,
	onMic: () => void,
	automatic?: Device | null,
): MenuEntry[] {
	// One entry is the system default alone: nothing to choose between.
	const inputs = micOptions(voice.mics, automatic);
	return [
		{
			label: voice.micOn ? 'Mute' : 'Unmute',
			icon: voice.micOn ? MicOff : Mic,
			onSelect: onMic,
		},
		...(inputs.length > 1
			? ([
					'separator',
					...inputs.map((input): MenuEntry => ({
						label: input.label,
						// The current one is marked, not disabled: a menu that greys
						// out where you already are makes you check twice.
						hint: input.value === voice.micId ? 'on' : undefined,
						onSelect: () => void voice.setMic(input.value),
					})),
				] satisfies MenuEntry[])
			: []),
		'separator',
		{
			label: 'Sound and camera…',
			icon: SlidersHorizontal,
			onSelect: openSoundPanel,
		},
	];
}
