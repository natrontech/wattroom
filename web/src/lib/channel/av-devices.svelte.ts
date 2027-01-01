/**
 * Which mic, camera and speakers this rider picked (#181 feedback: "which
 * input/output/camera is this?"). '' = the browser default. Persisted per
 * device, so a chosen mic survives a rejoin.
 *
 * Split out of av.svelte.ts (#892): it touches localStorage and
 * navigator.mediaDevices and nothing else, so it is testable without
 * livekit-client anywhere near it.
 */

import { micBesideBluetooth } from '#lib/channel/bluetooth-mic.ts';
import { systemDefault } from '#lib/channel/device-options.ts';
import { device } from '#lib/device.svelte.ts';

const DEVICES_KEY = 'wattroom.devices.v1';

export type DeviceChoices = ReturnType<typeof createDeviceChoices>;

// One store above the router (#1858), the way `soloTrainer` is for pairing:
// a mic picked on /settings/equipment with no call open is the mic the next
// join captures, and the call's mic chain and the settings page read the
// same pick. `createDeviceChoices` stays exported for the tests.
let shared: DeviceChoices | undefined;
export function deviceChoices(): DeviceChoices {
	if (shared) return shared;
	const choices = (shared = createDeviceChoices());
	// Here and not only in a call: a mic plugged in on the settings page, or
	// after hanging up, never showed up in the pickers.
	navigator.mediaDevices?.addEventListener?.('devicechange', () =>
		choices.changed(),
	);
	return choices;
}

export function createDeviceChoices() {
	let micId = $state('');
	/**
	 * A picked mic that went missing from the list (#4220): AirPods blink out
	 * of it during a route change. It is the pick again once it is listed.
	 */
	let awayMic = '';
	let camId = $state('');
	let outId = $state('');
	let list = $state<MediaDeviceInfo[]>([]);
	/**
	 * Mics that sent pure silence when chosen for the rider (#4161): a
	 * MacBook's with its lid shut. This page only; the lid opens again.
	 */
	let silent = $state<string[]>([]);

	try {
		const saved = JSON.parse(localStorage.getItem(DEVICES_KEY) ?? '{}');
		if (typeof saved.mic === 'string') micId = saved.mic;
		if (typeof saved.away === 'string') awayMic = saved.away;
		if (typeof saved.cam === 'string') camId = saved.cam;
		if (typeof saved.out === 'string') outId = saved.out;
	} catch {
		// per-device convenience only
	}

	function persist() {
		try {
			localStorage.setItem(
				DEVICES_KEY,
				JSON.stringify({ mic: micId, away: awayMic, cam: camId, out: outId }),
			);
		} catch {
			// per-device convenience only
		}
	}

	// Computed on read, never $derived: a derived created here belongs to
	// whichever component happened to construct the store, and Svelte freezes
	// it at its last value once that component unmounts (derived_inert). The
	// connection outlives every page (#173), so it would freeze on the first
	// navigation away from the voice channel.
	const mics = () => list.filter((d) => d.kind === 'audioinput');
	const automaticMic = () =>
		device.coarse
			? null
			: micBesideBluetooth(
					list.filter((d) => !silent.includes(d.deviceId)),
					outId,
				);

	async function refresh() {
		try {
			list = await navigator.mediaDevices.enumerateDevices();
		} catch {
			list = [];
		}
		if (awayMic && mics().some((d) => d.deviceId === awayMic)) {
			micId = awayMic;
			awayMic = '';
			persist();
		}
	}

	/**
	 * A chosen mic that is no longer plugged in stops being chosen (#640),
	 * so the next open lands on the default instead of failing on an exact
	 * deviceId. Only judged against a list that NAMES its devices: before
	 * permission, enumerateDevices hands back blank ids, and a blank list
	 * must not un-choose a headset that is sitting right there. A mic
	 * another app holds, or a permission blip, must not forget the rider's
	 * pick for good either (#824) — absence from a named list is the only
	 * thing that counts as unplugged.
	 *
	 * Was written out twice before #892 — once on a failed capture, once on
	 * devicechange — which is two places for the #824 subtlety to drift.
	 *
	 * Set aside, not forgotten (#4220): a headset that drops for a moment
	 * is the pick again when the list names it, so a rejoin after it
	 * opens the headset and not the computer's own mic.
	 */
	function forgetMicIfUnplugged() {
		const known = mics();
		if (
			micId &&
			known.some((d) => d.deviceId) &&
			!known.some((d) => d.deviceId === micId)
		) {
			awayMic = micId;
			micId = '';
			persist();
		}
	}

	return {
		get micId() {
			return micId;
		},
		get camId() {
			return camId;
		},
		get outId() {
			return outId;
		},
		/**
		 * The speakers to ask for: the pick while it is plugged in, else the
		 * system's. A sink that went away plays nothing in Chrome, and the
		 * pick plays again once it is listed.
		 */
		get sinkId() {
			const outs = list.filter((d) => d.kind === 'audiooutput');
			const gone =
				outs.some((d) => d.deviceId) && !outs.some((d) => d.deviceId === outId);
			return gone ? '' : outId;
		},
		/**
		 * The system's default mic right now, by name: what Chromium says it is,
		 * else the first listed, which is the default by the standard.
		 */
		get defaultMic() {
			return systemDefault(mics()) || (mics()[0]?.label ?? '');
		},
		get mics() {
			return mics();
		},
		get cams() {
			return list.filter((d) => d.kind === 'videoinput');
		},
		get outs() {
			return list.filter((d) => d.kind === 'audiooutput');
		},
		/**
		 * What "no pick" opens while Bluetooth headphones play (#4161): the
		 * computer's own mic, so the headset keeps music quality. Never on a
		 * handheld (nothing says a phone keeps music quality on its own mic),
		 * and never a mic that sent pure silence on this page.
		 */
		get automaticMic() {
			return automaticMic();
		},
		/** The same, while the rider has picked no mic: a pick always wins. */
		get besideBluetooth() {
			return micId ? null : automaticMic();
		},
		heardNothing(id: string) {
			if (!silent.includes(id)) silent = [...silent, id];
		},
		setMic(id: string) {
			micId = id;
			awayMic = '';
			persist();
		},
		setCam(id: string) {
			camId = id;
			persist();
		},
		setOut(id: string) {
			outId = id;
			persist();
		},
		refresh,
		forgetMicIfUnplugged,
		/** The browser says a device came or went, or the default moved. */
		async changed() {
			await refresh();
			forgetMicIfUnplugged();
		},
	};
}
