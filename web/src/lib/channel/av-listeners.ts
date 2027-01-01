import type { AvConn, AvState } from '#lib/channel/av-state.svelte.ts';
import type { DeviceChoices } from '#lib/channel/av-devices.svelte.ts';
import type { MicChain } from '#lib/channel/mic-chain.svelte.ts';
import type { RiderOutput } from '#lib/channel/av-output.ts';
import { GESTURES } from '#lib/sound/cues.ts';

/**
 * The machine's own events, not LiveKit's (#1698) — the three ways a browser
 * takes the call's sound away without anything going wrong.
 *
 * - A long-hidden tab gets its audio graphs suspended. Coming back must not
 *   need a rejoin (#214).
 * - Audio will not start without a gesture behind it (#645), and a rejoin
 *   that never gets one is blocked from the start.
 * - A device comes or goes, or the system's default moves. The open mic and
 *   the voices playing follow, because neither does so by itself: a headset
 *   picked and plugged back in was the pick again while the call went on
 *   hearing the laptop.
 *
 * Idempotent, and it has to be: `leave()` removes the listeners and the
 * sidebar's Join voice reuses this instance (#824).
 */
export interface ListenerHost {
	av: AvState;
	conn: AvConn;
	devices: DeviceChoices;
	chain: MicChain;
	output: RiderOutput;
}

export type Listeners = ReturnType<typeof createListeners>;

export function createListeners(host: ListenerHost) {
	const { av, conn, devices, chain, output } = host;

	function onVisible() {
		if (document.visibilityState !== 'visible') return;
		// Browsers may suspend audio graphs in long-hidden tabs; coming
		// back must not need a rejoin (#214).
		chain.resume();
		output.resume();
	}

	/**
	 * Let the call be heard: resume the graph and tell LiveKit to start the
	 * elements (#645).
	 *
	 * Both halves are needed and neither is enough. `startAudio` plays the
	 * media elements, but their sound reaches the speakers only through the
	 * bus (av-output.ts holds them at volume 0 — `startAudio` unmutes them,
	 * #1339) — so a suspended context is silence whatever LiveKit does. And
	 * resuming the context does not play an element the browser refused.
	 */
	async function startPlayback() {
		const running = chain.resume() && output.resume();
		try {
			await conn.liveKitRoom?.startAudio();
		} catch {
			// Still no gesture the browser will accept: the strip stays up,
			// which is the whole point of it being status rather than a toast.
		}
		if (conn.liveKitRoom)
			av.playbackBlocked = !conn.liveKitRoom.canPlaybackAudio;
		return running && !av.playbackBlocked;
	}

	/**
	 * Any click or key, anywhere, is a gesture the browser will accept, so
	 * most riders never see the strip at all. The cue bus's list (cues.ts): a
	 * touch counts when it lifts, and a key is one too. Kept until a gesture finds both
	 * graphs running: `once` on pointerdown lost the call's sound to a refused
	 * first ask, and a phone's first tap is one.
	 */
	function onGesture() {
		void startPlayback().then((done) => {
			if (done) unlistenGestures();
		});
	}
	function unlistenGestures() {
		for (const gesture of GESTURES)
			document.removeEventListener(gesture, onGesture);
	}

	const onDeviceChange = async () => {
		await devices.changed();
		output.applySink();
		chain.applySink();
		await chain.follow();
	};

	function listen() {
		if (typeof document === 'undefined') return;
		document.addEventListener('visibilitychange', onVisible);
		for (const gesture of GESTURES)
			document.addEventListener(gesture, onGesture);
		navigator.mediaDevices?.addEventListener('devicechange', onDeviceChange);
		// Not every system tells the browser that only the default moved, and
		// a rider who moved it comes back to this window.
		window.addEventListener('focus', onDeviceChange);
	}
	listen();

	return {
		startPlayback,
		/** The same handlers, so a second call adds nothing. */
		listen,
		/**
		 * This av instance dies with the connection: the listeners go with
		 * it, or six hops between voice channels exhaust the browser's
		 * AudioContext budget
		 * (audit #219).
		 */
		unlisten() {
			if (typeof document === 'undefined') return;
			document.removeEventListener('visibilitychange', onVisible);
			unlistenGestures();
			navigator.mediaDevices?.removeEventListener(
				'devicechange',
				onDeviceChange,
			);
			window.removeEventListener('focus', onDeviceChange);
		},
	};
}
