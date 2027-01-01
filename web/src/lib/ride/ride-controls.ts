import type { Component } from 'svelte';
import AlarmClockPlus from '@lucide/svelte/icons/alarm-clock-plus';
import Camera from '@lucide/svelte/icons/camera';
import CircleStop from '@lucide/svelte/icons/circle-stop';
import Flag from '@lucide/svelte/icons/flag';
import MonitorUp from '@lucide/svelte/icons/monitor-up';
import PartyPopper from '@lucide/svelte/icons/party-popper';
import Pause from '@lucide/svelte/icons/pause';
import Play from '@lucide/svelte/icons/play';
import SkipForward from '@lucide/svelte/icons/skip-forward';
import SwitchCamera from '@lucide/svelte/icons/switch-camera';
import {
	MaxRidePhotos,
	type GearState,
	type PauseState,
	type ViewState,
} from '#lib/protocol.ts';
import { LAST_BLOCK } from '#lib/ride/remote-blocks.ts';
import type { Offered } from '#lib/ride/ride-offers.svelte.ts';
import { CAMERA_NAMES, type CameraPreset } from '#lib/world/cameras.ts';
import type { ViewSegment } from '#lib/world/ride-view.ts';

/**
 * The ride's controls, one list for the now bar and the phone remote (rider
 * feedback, 2026-11: the two had drifted apart). The bar draws each as a
 * 44 px icon with `label` as its name and tooltip; the phone draws the same
 * icon over `word`, and sends `action`. Easier / Harder and the view switch
 * are the two controls drawn their own way on both.
 *
 * Cheer is the phone's alone: the desk has the call's own cheers beside the
 * ride. Flag is the bar's alone: it marks a fault for the developers, on the
 * screen that shows the fault.
 */
export type RideControl =
	| 'camera'
	| 'photo'
	| 'tv'
	| 'flag'
	| 'pause'
	| 'resume'
	| 'extend'
	| 'skip'
	| 'cheer-back'
	| 'end';

export const CONTROLS: Record<
	RideControl,
	{ label: string; word: string; icon: Component }
> = {
	camera: { label: 'Next camera', word: 'Camera', icon: SwitchCamera },
	photo: { label: 'Take the ride’s photo', word: 'Photo', icon: Camera },
	tv: { label: 'TV mode', word: 'TV', icon: MonitorUp },
	flag: { label: 'Flag a problem', word: 'Flag', icon: Flag },
	pause: { label: 'Pause', word: 'Pause', icon: Pause },
	resume: { label: 'Resume', word: 'Resume', icon: Play },
	extend: { label: 'One more minute', word: '+1 min', icon: AlarmClockPlus },
	skip: { label: 'Skip block', word: 'Skip', icon: SkipForward },
	'cheer-back': { label: 'Cheer', word: 'Cheer', icon: PartyPopper },
	end: { label: 'End ride', word: 'End', icon: CircleStop },
};

/**
 * End ride in the now bar (UX-07): last, as the phone's tile is, and apart
 * from the rest. The margin takes the row's spare room, so End stands at its
 * right edge and never beside TV; danger, so it never reads as one more view
 * control. The row's fit needs no room for it: an auto margin shrinks to 0.
 */
export const END_BUTTON = 'btn btn-danger btn-ride ml-auto whitespace-nowrap';

/** Why Camera and Photo wait on the bar; the phone draws neither off 3D. */
export const NEEDS_3D = 'Camera and Photo need 3D.';

/** Why Photo waits once the ride holds all the photos it keeps (#4495). */
export const PHOTOS_FULL = `A ride keeps ${MaxRidePhotos} photos. They are on its page after.`;

/** The ride holds all the photos it keeps: Photo waits, on the bar and the phone. */
export const photosFull = (taken: number) => taken >= MaxRidePhotos;

/** How long the phone's first End tap waits for the second. */
export const END_ARMED_MS = 3000;

export const LOOK_WORDS: Record<ViewSegment, string> = {
	'3d': '3D',
	flat: 'Flat',
	map: 'Map',
	room: 'Lounge',
};

export type PhoneTile = {
	control: Exclude<RideControl, 'flag'>;
	disabled?: boolean;
	/** A toggle that is on: TV up, the ride paused. */
	pressed?: boolean;
};

const offers = (view: ViewState | null, action: Offered) =>
	!!view?.offers?.includes(action);

/**
 * What the phone draws now beside its views, by what it is for: the 3D
 * picture, and the clock of a workout that is the rider's own. Only what
 * works: Camera and Photo come while the rider looks at 3D; a session's clock
 * is the coach's and a ramp test's the test's, so neither has one here. Two
 * tiles stay while they wait, since the thumb is already on its way to them:
 * Skip on the last block and Photo once the ride holds all it keeps, with one
 * line that says why.
 */
export function phoneControls(
	view: ViewState | null,
	pause: PauseState | null,
): {
	picture: PhoneTile[];
	clock: PhoneTile[];
	end: boolean;
	hint: string | null;
} {
	const in3d = !!view?.world && view.look === '3d' && !view.tv;
	const full = photosFull(view?.pictures ?? 0);
	const clock = pause?.pausable ? pause : null;
	return {
		picture: in3d
			? [{ control: 'camera' }, { control: 'photo', disabled: full }]
			: [],
		clock: clock
			? [
					...(clock.blocks ? [{ control: 'extend' } as const] : []),
					clock.paused
						? { control: 'resume', pressed: true }
						: { control: 'pause' },
					...(clock.blocks
						? [{ control: 'skip', disabled: !!clock.last } as const]
						: []),
				]
			: [],
		end: offers(view, 'end'),
		hint: clock?.last ? LAST_BLOCK : in3d && full ? PHOTOS_FULL : null,
	};
}

export type PhoneView = {
	word: string;
	label?: string;
	/** What a tap sends; null where leaving TV mode is all there is to do. */
	action: string | null;
	pressed: boolean;
};

/**
 * What the big screen shows, one choice: the segments of the riding screen's
 * view switch, and its TV mode, which covers them all. A ride with no switch
 * of its own (off a road) is TV mode or not.
 */
export function phoneViews(view: ViewState | null): PhoneView[] {
	const segments = (['3d', 'flat', 'map', 'room'] as const).filter((s) =>
		offers(view, `view-${s}`),
	);
	const looks: PhoneView[] = segments.map((s) => ({
		word: LOOK_WORDS[s],
		action: `view-${s}`,
		pressed: !view?.tv && view?.look === s,
	}));
	if (!offers(view, 'tv')) return looks;
	return [
		...(looks.length
			? looks
			: [{ word: 'Ride', action: null, pressed: !view?.tv }]),
		{
			word: CONTROLS.tv.word,
			label: CONTROLS.tv.label,
			action: 'tv',
			pressed: !!view?.tv,
		},
	];
}

/**
 * The phone's line under its title while nothing else is to say: which screen
 * it steers, and the camera there, since the view row names the rest.
 */
export function remoteLine(
	view: ViewState | null,
	paused: boolean,
	where: string,
): string | null {
	if (!view) return null;
	const camera =
		view.look === '3d' &&
		!view.tv &&
		view.camera &&
		CAMERA_NAMES[view.camera as CameraPreset];
	return [
		`${paused ? 'Paused' : 'Riding'} on your ${where || 'other screen'}`,
		camera && `${camera} camera`,
	]
		.filter(Boolean)
		.join(' · ');
}

/**
 * The holder's answer to Easier / Harder (#4235, #3334) as the phone's one
 * big number: what it is, and its value. A gear comes bare ("±0") or named
 * ("Gear 24"); in ERG it is the target, in percent or in watts, as the bar
 * names it.
 */
export function gearReadout({ label }: GearState): {
	name: string;
	value: string;
	unit: string;
} {
	const [, value, unit] = /^(?:Gear |Bias )?(.*?)(%| W)?$/.exec(label)!;
	return {
		name: unit ? 'Target' : 'Gear',
		value,
		unit: unit?.trim() ?? '',
	};
}
