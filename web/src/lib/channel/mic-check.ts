import { deviceChoices } from '#lib/channel/av-devices.svelte.ts';
import { type Mic, createMic } from '#lib/channel/av-mic.ts';
import { createAvConn, createAvState } from '#lib/channel/av-state.svelte.ts';
import { describeMediaError } from '#lib/channel/media-error.ts';
import { mixer } from '#lib/sound/mixer.svelte.ts';

/**
 * What the sound settings need, in a call or out of one: `channelAvApi` is
 * one of these, and so is the check below. One shape, so the Sound panel and
 * /settings/equipment draw the same controls.
 */
export interface SoundControls {
	readonly mic: Mic;
	readonly micOn: boolean;
	readonly error: { message: string } | null;
	setCam(id: string): void | Promise<void>;
	setOut(id: string): void;
	setShareGain(gain: number): void;
	setRiderGain(id: string, gain: number, name?: string): void;
}

/**
 * The rider's mic with no call behind it: the settings page tests it before
 * anyone is on the other end. Nothing here publishes.
 */
export function createMicCheck(): SoundControls {
	const av = createAvState();
	const devices = deviceChoices();
	const mic = createMic({
		av,
		conn: createAvConn(),
		devices,
		talk: { riders: {}, level: () => false, drop: () => false },
		setVoice: () => {},
		failedMedia(cause, device) {
			const message = describeMediaError(cause, device);
			if (message) av.error = { message, signIn: false };
		},
	});
	return {
		mic,
		micOn: false,
		get error() {
			return av.error;
		},
		setCam: devices.setCam,
		setOut(id) {
			devices.setOut(id);
			mic.chain.applySink();
		},
		setShareGain: mixer.setShare,
		setRiderGain: mixer.setRiderGain,
	};
}
