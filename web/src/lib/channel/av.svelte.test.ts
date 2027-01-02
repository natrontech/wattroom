import { channelAddress } from '#lib/channel/address.ts';
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GATE_CEIL, GATE_FLOOR } from './gate-scale';
import { mixer } from '#lib/sound/mixer.svelte.ts';
import { pickStage } from '#lib/channel/stage.ts';
import { observeServerTime, resetServerClock } from '#lib/server-clock.ts';
import { ducking, resetDucking, setDucking } from '#lib/sound/duck.ts';
import { DUCK_HOLD_MS, shouldDuck } from '#lib/sound/ducking.ts';

// What kind of machine this is (#2142). A phone is the pointer, not the
// width: `device.coarse` is what the voice path branches on, so the tests
// that are about a phone say so here and every other test stays on a desk.
const env = vi.hoisted(() => ({
	narrow: false,
	coarse: false,
	bluetooth: false,
	cockpit: false,
	spectator: false,
}));
vi.mock('#lib/device.svelte.ts', () => ({
	device: env,
	deviceWord: () => (env.coarse ? 'phone' : 'desktop'),
}));

// The mic's own cue needs a whole audio graph; this file fakes only voice's.
vi.mock('#lib/sound/cues.ts', async (real) => ({
	...(await real<typeof import('#lib/sound/cues.ts')>()),
	play: vi.fn(),
}));

vi.mock('#lib/api.ts', () => ({
	api: vi.fn(async () => ({
		ok: true,
		data: { url: 'ws://livekit', token: 't' },
	})),
}));

let liveKitRoomOptions: Record<string, unknown> = {};

vi.mock('livekit-client', () => {
	let shared = false;
	let joined: FakeLiveKitRoom | null = null;
	const published: Uint8Array[] = [];
	// The browser's autoplay verdict (#645): whether a call can play audio when
	// it connects, whether asking fixes it, and how often it was asked.
	let canPlayback = true;
	let audioStarts = true;
	let startAudioCalls = 0;
	// Every remote audio element the SDK has attached (#1339): the real
	// startAudio() walks them and unmutes each before playing it.
	const attached: HTMLAudioElement[] = [];
	// A handshake that never answers (#1203).
	let hang = false;
	// The machine's sound, which a share takes only if it asked for it (#1751).
	let shareAudio: { stopped: boolean } | null = null;
	let lastShareOptions: Record<string, unknown> | undefined;
	// Every device switch asked of the SDK (#1876), and whether to refuse it.
	const switched: { kind: string; id: string; exact?: boolean }[] = [];
	let refuseSwitch = false;
	// A stop the SDK refuses (#3845): the desktop shell's share outlived
	// setScreenShareEnabled(false) while the app said it had ended.
	let refuseShareStop = false;
	let screenCapture = { stopped: false };
	const screenTrack = {
		mediaStreamTrack: {
			stop() {
				screenCapture.stopped = true;
			},
		},
	};
	class Room {
		async switchActiveDevice(kind: string, id: string, exact?: boolean) {
			if (refuseSwitch) throw new Error('NotReadableError: in use');
			switched.push({ kind, id, exact });
			return true;
		}
		constructor(options: Record<string, unknown> = {}) {
			liveKitRoomOptions = options;
		}
		canPlaybackAudio = canPlayback;
		async startAudio() {
			startAudioCalls += 1;
			for (const el of attached) el.muted = false;
			this.canPlaybackAudio = audioStarts;
			this.handlers.get('AudioPlaybackStatusChanged')?.();
		}
		handlers = new Map<string, (...args: unknown[]) => void>();
		remoteParticipants = new Map();
		localParticipant = {
			identity: 'me',
			async setScreenShareEnabled(
				on: boolean,
				options?: Record<string, unknown>,
			) {
				if (!on && refuseShareStop) throw new Error('could not unpublish');
				if (on) screenCapture = { stopped: false };
				shared = on;
				lastShareOptions = options;
				// Exactly what getDisplayMedia does with the constraint: no
				// audio asked for, no audio track to publish.
				shareAudio = on && options?.audio ? { stopped: false } : null;
			},
			getTrackPublication: (source: string) =>
				source === 'screen_share_audio'
					? shareAudio
						? { audioTrack: shareAudio }
						: undefined
					: !shared
						? undefined
						: source === 'screen_share'
							? { videoTrack: screenTrack }
							: { videoTrack: {} },
			async publishTrack() {},
			async unpublishTrack(
				track: { stopped: boolean } | typeof screenTrack,
				stop?: boolean,
			) {
				if (!('stopped' in track)) {
					if (track === screenTrack) shared = false;
					return;
				}
				if (stop) track.stopped = true;
				if (track === shareAudio) shareAudio = null;
			},
			async publishData(payload: Uint8Array) {
				published.push(payload);
			},
		};
		on(event: string, handler: (...args: unknown[]) => void) {
			this.handlers.set(event, handler);
			return this;
		}
		async connect() {
			if (hang) await new Promise<never>(() => {});
			joined = this as FakeLiveKitRoom;
		}
		disconnect() {}
	}
	function remoteAudio(identity: string, source: string) {
		const el = document.createElement('audio');
		attached.push(el);
		// One object for both events, as the SDK hands over. It has already
		// detached the element by the time it says the track is gone.
		const track = { kind: 'audio', attach: () => el, detach: () => [] };
		joined?.handlers.get('TrackSubscribed')?.(
			track,
			{ kind: 'audio', source, isMuted: false },
			{ identity },
		);
		return {
			el,
			end() {
				attached.splice(attached.indexOf(el), 1);
				joined?.handlers.get('TrackUnsubscribed')?.(
					track,
					{ kind: 'audio', source, isMuted: false },
					{ identity },
				);
			},
		};
	}

	return {
		Room,
		/** What the last share asked getDisplayMedia for (#1751). */
		shareOptions: () => lastShareOptions,
		switches: () => switched,
		refuseSwitches(on: boolean) {
			refuseSwitch = on;
		},
		refuseShareStops(on: boolean) {
			refuseShareStop = on;
		},
		/** Whether the call can still see the screen, and whether it is still captured. */
		screenPublished: () => shared,
		screenCaptured: () => !screenCapture.stopped,
		// Another connection of a rider walking in and out (#1878), the way
		// the SDK reports it: on the roster, then the event.
		arrive(identity: string, joinedAt: Date, micOpen = true) {
			const p = {
				identity,
				joinedAt,
				getTrackPublication: (source: string) =>
					source === 'microphone' ? { isMuted: !micOpen } : undefined,
			};
			joined?.remoteParticipants.set(identity, p);
			joined?.handlers.get('ParticipantConnected')?.(p);
		},
		depart(identity: string) {
			const p = joined?.remoteParticipants.get(identity);
			joined?.remoteParticipants.delete(identity);
			joined?.handlers.get('ParticipantDisconnected')?.(p ?? { identity });
		},
		reconnecting() {
			joined?.handlers.get('Reconnecting')?.();
		},
		reconnected() {
			joined?.handlers.get('Reconnected')?.();
		},
		/**
		 * The tap on the machine's output: null once nothing holds it, and
		 * `stopped` only if it was ended rather than merely unpublished — an
		 * unpublished-but-live track leaves the machine tapped.
		 */
		shareAudioTap: () => shareAudio,
		// The rider hitting Chrome's own "Stop sharing" bar: LiveKit ends the
		// track, unpublishes it itself, and the event is the only word we get.
		stopSharingNatively() {
			shared = false;
			shareAudio = null;
			joined?.handlers.get('LocalTrackUnpublished')?.({
				source: 'screen_share',
			});
		},
		// The server closing the connection under us: the SDK gives up and
		// says so once, with nothing else attached.
		dropNatively() {
			joined?.handlers.get('Disconnected')?.();
		},
		/**
		 * A remote rider's camera, driven the way LiveKit drives it: switching
		 * one off MUTES the publication (only a screenshare is unpublished), so
		 * the subscription and its track stay exactly where they were.
		 */
		remoteCamera(identity: string, muted = false) {
			const pub = { kind: 'video', source: 'camera', isMuted: muted };
			const participant = { identity };
			joined?.handlers.get('TrackSubscribed')?.(
				{ kind: 'video' },
				pub,
				participant,
			);
			return {
				mute() {
					pub.isMuted = true;
					joined?.handlers.get('TrackMuted')?.(pub, participant);
				},
				unmute() {
					pub.isMuted = false;
					joined?.handlers.get('TrackUnmuted')?.(pub, participant);
				},
			};
		},
		/** A remote rider's microphone arriving: an audio track to attach. */
		remoteVoice(identity: string) {
			return remoteAudio(identity, 'microphone');
		},
		/**
		 * The same rider's COMPUTER arriving (#1124) — a second audio track
		 * from one identity, which is the case that used to overwrite the
		 * first.
		 */
		remoteShareAudio(identity: string) {
			return remoteAudio(identity, 'screen_share_audio');
		},
		/**
		 * The browser refusing to start audio without a gesture (#645):
		 * `starts` is whether asking it later works.
		 */
		blockAudio(starts = true) {
			canPlayback = false;
			audioStarts = starts;
			startAudioCalls = 0;
		},
		allowAudio() {
			canPlayback = true;
			audioStarts = true;
			startAudioCalls = 0;
		},
		/** The signalling handshake that never completes (#1203). */
		hangConnect(on: boolean) {
			hang = on;
		},
		/** How many times the app asked the browser to start audio. */
		startAudioAsks: () => startAudioCalls,
		/** The browser changing its mind on its own. */
		playbackChanged(can: boolean) {
			if (!joined) return;
			(joined as unknown as { canPlaybackAudio: boolean }).canPlaybackAudio =
				can;
			joined.handlers.get('AudioPlaybackStatusChanged')?.();
		},
		/** Every data packet this tab has broadcast, decoded. */
		broadcasts() {
			return published.map((p) => JSON.parse(new TextDecoder().decode(p)));
		},
		// Every RoomEvent.X is just its own name to the wiring under test.
		RoomEvent: new Proxy({}, { get: (_, key) => key }),
		// What the mic is published with (#1340); the wiring only passes it on.
		AudioPresets: { musicHighQuality: { maxBitrate: 96_000 } },
		Track: {
			Source: {
				Microphone: 'microphone',
				Camera: 'camera',
				ScreenShare: 'screen_share',
				// #1124. Without this the fake reproduced the bug rather than
				// the fix: `pub.source === Track.Source.ScreenShareAudio`
				// compared against undefined, so a share's audio took the
				// voice's key and quietly replaced it.
				ScreenShareAudio: 'screen_share_audio',
			},
			Kind: { Audio: 'audio', Video: 'video' },
		},
	};
});

interface FakeLiveKitRoom {
	handlers: Map<string, (...args: unknown[]) => void>;
	remoteParticipants: Map<string, unknown>;
}

// The mic chain wants a real AudioContext; the meter is the one piece of it
// with a worker behind it, so it is the one piece that has to be faked.
vi.mock('#lib/channel/mic-level.ts', () => ({
	createMicMeter: vi.fn(async () => ({ out: { connect() {} }, stop() {} })),
	createTalkMeter: vi.fn(async () => ({ out: { connect() {} }, stop() {} })),
	createVoiceGate: vi.fn(async () => null),
}));

const { createChannelAv, JOIN_TIMEOUT_MS } = await import('./av.svelte');
const { createTalkMeter } = vi.mocked(
	await import('#lib/channel/mic-level.ts'),
);
const { api } = await import('#lib/api.ts');
const {
	stopSharingNatively,
	dropNatively,
	broadcasts,
	remoteCamera,
	remoteVoice,
	remoteShareAudio,
	blockAudio,
	allowAudio,
	hangConnect,
	startAudioAsks,
	playbackChanged,
	shareOptions,
	switches,
	refuseSwitches,
	refuseShareStops,
	screenPublished,
	screenCaptured,
	arrive,
	depart,
	reconnecting,
	reconnected,
	shareAudioTap,
} = (await import('livekit-client')) as unknown as {
	hangConnect: (on: boolean) => void;
	shareOptions: () => { audio?: unknown } | undefined;
	switches: () => { kind: string; id: string; exact?: boolean }[];
	refuseSwitches: (on: boolean) => void;
	refuseShareStops: (on: boolean) => void;
	screenPublished: () => boolean;
	screenCaptured: () => boolean;
	arrive: (identity: string, joinedAt: Date, micOpen?: boolean) => void;
	depart: (identity: string) => void;
	reconnecting: () => void;
	reconnected: () => void;
	shareAudioTap: () => { stopped: boolean } | null;
	stopSharingNatively: () => void;
	dropNatively: () => void;
	blockAudio: (starts?: boolean) => void;
	allowAudio: () => void;
	startAudioAsks: () => number;
	playbackChanged: (can: boolean) => void;
	broadcasts: () => { t: string; at: number }[];
	remoteCamera: (
		identity: string,
		muted?: boolean,
	) => { mute: () => void; unmute: () => void };
	remoteVoice: (identity: string) => { el: HTMLAudioElement; end: () => void };
	remoteShareAudio: (identity: string) => {
		el: HTMLAudioElement;
		end: () => void;
	};
};

/** Every fader on the output side, in the order the graph built them. */
type FakeGain = { gain: { value: number }; disconnected: boolean };
function withOutputGraph<T>(
	run: (gains: FakeGain[]) => Promise<T>,
): Promise<T> {
	const gains: FakeGain[] = [];
	class FakeAudioContext extends EventTarget {
		currentTime = 0;
		state = 'running';
		async resume() {}
		destination = {};
		createDynamicsCompressor() {
			return {
				threshold: {},
				knee: {},
				ratio: {},
				attack: {},
				release: {},
				connect() {},
			};
		}
		createMediaStreamSource() {
			return { connect() {}, disconnect() {} };
		}
		createGain() {
			const speakers = this.destination;
			const node = {
				gain: {
					value: 1,
					setTargetAtTime(target: number) {
						node.gain.value = target;
					},
				},
				disconnected: false,
				// The limiter's own trim runs into the speakers (cue-graph.ts);
				// a fader runs into the limiter, and only faders are listed.
				connect(to: unknown) {
					if (to === speakers) gains.splice(gains.indexOf(node), 1);
				},
				disconnect() {
					node.disconnected = true;
				},
			};
			gains.push(node);
			return node;
		}
		async close() {}
	}
	vi.stubGlobal('AudioContext', FakeAudioContext);
	// `finally` on the promise, not a `try` around it: a `try/finally` here
	// unstubs the moment the async body first awaits.
	return run(gains).finally(() => vi.unstubAllGlobals());
}

/** The machine's side of the mic: what a test can do to the hardware. */
interface MicHardware {
	/** The device goes away under a live capture — USB out, BT to HFP. */
	unplug(): void;
	/** What enumerateDevices reports next, then the browser says it changed. */
	plugIn(devices: Partial<MediaDeviceInfo>[]): Promise<void>;
	/** How many audio graphs were built — a handheld must build none (#2142). */
	graphs(): number;
	/** The device each capture asked for, in order: '' for the default (#4161). */
	asked(): string[];
	/** How many captures the browser handed out are still running (#4161). */
	running(): number;
	/** Another app holds this mic: its open is refused. */
	refuse(id: string): void;
	/** The next capture is the grant that names the devices: these, after it. */
	nameOnGrant(devices: Partial<MediaDeviceInfo>[]): void;
}

/** Enough of Web Audio and getUserMedia for `openMic` to succeed — or, given
 *  `refuse`, for the browser to turn the mic down the way a denied permission
 *  does. `initialDevices` is what enumerateDevices names until `plugIn`. */
function withMicHardware<T>(
	run: (hw: MicHardware) => Promise<T>,
	initialDevices: Partial<MediaDeviceInfo>[] = [],
	refuse?: Error,
): Promise<T> {
	let graphs = 0;
	class FakeAudioContext extends EventTarget {
		currentTime = 0;
		state = 'running';
		async resume() {}
		constructor() {
			super();
			graphs += 1;
		}
		createMediaStreamSource() {
			return { connect() {}, disconnect() {} };
		}
		createGain() {
			return { gain: { value: 0, setTargetAtTime() {} }, connect() {} };
		}
		createMediaStreamDestination() {
			return { stream: { getAudioTracks: () => [{ stop() {} }] } };
		}
		async close() {}
	}
	vi.stubGlobal('AudioContext', FakeAudioContext);
	// The capture track is an EventTarget so `ended` can arrive the way the
	// browser sends it; stop() stays silent, as the real one does.
	class FakeCapture extends EventTarget {
		stopped = false;
		stop() {
			this.stopped = true;
		}
	}
	let capture: FakeCapture | null = null;
	const captures: FakeCapture[] = [];
	const asked: string[] = [];
	let busy = 'none';
	let devices = initialDevices;
	let named: Partial<MediaDeviceInfo>[] | null = null;
	const listeners = new Map<string, () => unknown>();
	const had = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
	Object.defineProperty(navigator, 'mediaDevices', {
		configurable: true,
		value: {
			getUserMedia: async (constraints: {
				audio: { deviceId?: { exact: string } };
			}) => {
				asked.push(constraints.audio.deviceId?.exact ?? '');
				if (refuse) throw refuse;
				if (constraints.audio.deviceId?.exact === busy)
					throw new DOMException('in use', 'NotReadableError');
				capture = new FakeCapture();
				captures.push(capture);
				if (named) [devices, named] = [named, null];
				return {
					getTracks: () => [capture],
					getAudioTracks: () => [capture],
				};
			},
			enumerateDevices: async () => devices,
			addEventListener(type: string, fn: () => unknown) {
				listeners.set(type, fn);
			},
			removeEventListener(type: string) {
				listeners.delete(type);
			},
		},
	});
	const hw: MicHardware = {
		graphs: () => graphs,
		asked: () => asked,
		running: () => captures.filter((c) => !c.stopped).length,
		refuse(id) {
			busy = id;
		},
		nameOnGrant(next) {
			named = next;
		},
		unplug() {
			capture?.dispatchEvent(new Event('ended'));
		},
		async plugIn(next) {
			devices = next;
			await listeners.get('devicechange')?.();
		},
	};
	return run(hw).finally(() => {
		vi.unstubAllGlobals();
		if (had) Object.defineProperty(navigator, 'mediaDevices', had);
		else delete (navigator as { mediaDevices?: unknown }).mediaDevices;
	});
}

describe('createChannelAv', () => {
	// #671: the mic is opened by captureMic() with MIC_CONSTRAINTS and
	// published as an already-processed track — nothing here goes through
	// LiveKit's own audio capture. The Room used to carry a second,
	// incomplete copy of those constraints anyway (no autoGainControl, the
	// one #555 calls load-bearing), which could never take effect and read as
	// a second source of truth. Video is LiveKit's capture, and keeps its.
	// #669: LiveKit ships both off, so every subscribed camera arrived at the
	// publisher's full layer whatever it landed in — and video kept flowing
	// into a hidden tab — while publishers uploaded simulcast layers nobody
	// had subscribed to.
	it('lets the call scale what it sends and what it asks for', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		expect(liveKitRoomOptions).toMatchObject({
			adaptiveStream: true,
			dynacast: true,
		});
		dispose();
	});

	it('leaves microphone capture to the one module that owns it', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		expect(liveKitRoomOptions).not.toHaveProperty('audioCaptureDefaults');
		dispose();
	});

	// #173: the connection outlives the page that opened it. A $derived built
	// here would belong to that page's effect and freeze at its last value the
	// moment you navigate away — which is how screenshares stopped reaching
	// the stage after #284.
	it('still sees a new share after its creating effect is destroyed', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		// The channel's page resolves the pick; av only has to keep offering it.
		const onStage = () => pickStage(av.stageSources, av.stagePick);
		expect(onStage()).toBe(null);
		await av.join();

		dispose();

		await av.toggleShare();
		expect(onStage()?.key).toBe('screen:me');
		expect(av.stageSources.map((s) => s.key)).toEqual(['screen:me']);
	});

	// #875: away closed the mic and the camera and left the call playing at
	// full volume into an empty chair — the rider's own speakers still
	// carrying voices, the jukebox and every cue.
	it('takes the call off the speakers while the rider is away', async () => {
		await withOutputGraph(async (gains) => {
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			});
			await av.join();
			const jan = remoteVoice('jan');
			expect(jan.el.volume).toBe(1);

			await av.setAway(true);
			expect(mixer.muted).toBe(true);
			expect(jan.el.volume).toBe(0);
			// A rider who joins voice while you are out arrives silent too.
			const mia = remoteVoice('mia');
			expect(mia.el.volume).toBe(0);

			await av.setAway(false);
			expect([jan.el.volume, mia.el.volume]).toEqual([1, 1]);
			expect(gains.map((g) => g.gain.value)).toEqual([0, 0]);

			// The call is behind you: leaving hands the speakers back.
			await av.setAway(true);
			av.leave();
			expect(mixer.muted).toBe(false);
			dispose();
		});
	});

	// #3845, from the desktop app: Away cleared the sharing bar while the
	// call went on seeing the screen. The SDK's stop failed and the failure
	// was swallowed, so "stopped" was the intent and not the publication.
	it('takes the screen off the call on Away even when the stop is refused', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		await av.toggleShare();
		expect(screenPublished()).toBe(true);

		refuseShareStops(true);
		try {
			await av.setAway(true);
		} finally {
			refuseShareStops(false);
		}
		expect(av.sharing).toBe(false);
		expect(screenPublished(), 'the call still sees the screen').toBe(false);
		expect(screenCaptured(), 'the screen is still being captured').toBe(false);
		expect(av.stageSources.map((s) => s.key)).toEqual([]);
		dispose();
	});

	// A reload while away (#480) steps out before the call is up again.
	it('joined while away opens no mic, and says it will on the way back', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.setAway(true);
		await av.join({ mic: true });
		expect(av.status).toBe('live');
		expect(av.micOn).toBe(false);
		expect(av.micBeforeAway).toBe(true);
		// Hanging up ends that promise with the call.
		av.leave();
		expect(av.micBeforeAway).toBe(false);
		dispose();
	});

	// #354: the browser's own bar ends the share without asking us. LiveKit
	// unpublishes the track and says so only through LocalTrackUnpublished —
	// unheard, the button went on offering to stop a share already over, and
	// the sharer's stage sat on its last frame.
	it('follows the browser when it ends a share behind our back', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		await av.toggleShare();
		expect(av.sharing).toBe(true);

		stopSharingNatively();

		expect(av.sharing).toBe(false);
		expect(av.stageSources).toEqual([]);
		dispose();
	});

	// #851: a rider report — a colleague switched his camera off and his tile
	// went blank, no mark on it. livekit-client MUTES a camera on disable
	// rather than unpublishing it, so TrackUnsubscribed never came, the seat
	// went on claiming "camera on", and the tile drew an attached element with
	// no frames in it where the mark belongs.
	it('gives the seat back when a remote camera is switched off', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		const cam = remoteCamera('jan');
		expect(av.videoOf.jan).toBeTruthy();

		cam.mute();

		expect(av.videoOf.jan).toBeUndefined();
		expect(av.stageSources).toEqual([]);
		dispose();
	});

	// The camera coming back must not need a rejoin — the subscription was
	// never lost, only the picture.
	it('takes the seat back when the camera comes on again', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		const cam = remoteCamera('jan');
		cam.mute();

		cam.unmute();

		expect(av.videoOf.jan).toBeTruthy();
		expect(av.stageSources.map((source) => source.key)).toEqual(['cam:jan']);
		dispose();
	});

	// Walking in on a rider whose camera is already off: the publication is
	// there to subscribe to, so the seat used to be claimed on the strength of
	// a track that was never going to paint.
	it('leaves the seat empty for a camera that is already off', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();

		const cam = remoteCamera('jan', true);

		expect(av.videoOf.jan).toBeUndefined();
		cam.unmute();
		expect(av.videoOf.jan).toBeTruthy();
		dispose();
	});

	// #641: LiveKit dropping the connection gets one automatic rejoin, and it
	// used to call join() bare — the SPEC default of an open mic — after the
	// Disconnected handler had already cleared micOn. A rider who muted for a
	// phone call came back publishing, with nothing to announce it. The drop
	// is a resume, like the #480 refresh: it keeps what the rider had.
	describe.each([
		{ what: 'a rider who was talking comes back talking', mute: false },
		{ what: 'a rider who muted comes back muted', mute: true },
	])('what the drop-rejoin is told about the mic', ({ what, mute }) => {
		it(what, async () => {
			await withMicHardware(async () => {
				let av!: ReturnType<typeof createChannelAv>;
				const dispose = $effect.root(() => {
					av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
				});
				await av.join();
				expect(av.micOn).toBe(true);
				if (mute) await av.toggleMic();
				expect(av.micOn).toBe(!mute);

				dropNatively();

				expect(av.dropped).toBe(1);
				expect(av.micOn).toBe(false);
				expect(av.micBeforeDrop).toBe(!mute);
				dispose();
			});
		});
	});

	// #2142, docs/SPEC.md: a rider report from a phone — the call came out of
	// the earpiece, badly, and the mic lagged and chopped. All one cause:
	// while a page holds an audio capture, iOS and Android route the whole
	// page to the receiver, and the gate holds one open for as long as a
	// rider is in voice. So a handheld joins listening, and its chain
	// publishes the capture rather than building a graph around it.
	describe('a phone', () => {
		beforeEach(() => (env.coarse = true));
		afterEach(() => (env.coarse = false));

		// The silent one: a phone that joins with the mic open is in voice and
		// working — the call hears it — and is on its earpiece the whole time,
		// which is what riders reported rather than an error anyone could see.
		it('joins listening, so the call comes out of the loudspeaker', async () => {
			await withMicHardware(async (hw) => {
				let av!: ReturnType<typeof createChannelAv>;
				const dispose = $effect.root(() => {
					av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
				});
				await av.join();
				expect(av.status).toBe('live');
				expect(av.micOn).toBe(false);
				expect(hw.graphs()).toBe(0);
				dispose();
			});
		});

		// The mic button is the gate here, and what it publishes is the capture
		// itself: a meter and a MediaStreamDestination in between is the round
		// trip a phone's audio thread could not keep up with.
		it('publishes the capture itself once the rider taps the mic', async () => {
			await withMicHardware(async (hw) => {
				let av!: ReturnType<typeof createChannelAv>;
				const dispose = $effect.root(() => {
					av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
				});
				// Told explicitly, so this stands on the chain's wiring alone
				// and not on the default the test above pins.
				await av.join({ mic: false });
				await av.toggleMic();
				expect(av.micOn).toBe(true);
				expect(hw.graphs()).toBe(0);
				dispose();
			});
		});
	});

	// #642: the store knew why and never said. A denied permission used to
	// leave the rider in voice with a mic drawn muted and nothing to read.
	it('says the browser is blocking the mic when the join lands listen-only', async () => {
		const denied = new Error('Permission denied');
		denied.name = 'NotAllowedError';
		await withMicHardware(
			async () => {
				let av!: ReturnType<typeof createChannelAv>;
				const dispose = $effect.root(() => {
					av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
				});
				await av.join();
				expect(av.status).toBe('live');
				expect(av.micOn).toBe(false);
				expect(av.error).toEqual({
					message:
						'Your browser is blocking the microphone — allow it in the address bar and try again.',
					signIn: false,
				});
				dispose();
			},
			[],
			denied,
		);
	});

	// #642: an expired session is the one refusal "Try voice again" cannot
	// fix, so the store marks it for the sidebar to offer the login page.
	it('asks for a sign-in when the token endpoint says the session is over', async () => {
		vi.mocked(api).mockResolvedValueOnce({
			ok: false,
			error: {
				error: 'unauthorized',
				message: 'Your session expired — sign in again to join voice.',
			},
		});
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		expect(av.status).toBe('failed');
		expect(av.error).toEqual({
			message: 'Your session expired — sign in again to join voice.',
			signIn: true,
		});
		dispose();
	});

	it('rejoins listening only when the mic never opened', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		// No audio hardware here: the join downgrades to listen-only.
		await av.join();
		expect(av.micOn).toBe(false);

		dropNatively();

		expect(av.micBeforeDrop).toBe(false);
		dispose();
	});

	// #658: the pickers used to fill only after the first connect, so a rider
	// joined with the wrong mic to be allowed to choose the right one. The mic
	// test is the earliest grant there is — the names arrive with it.
	it('lists your microphones the moment the mic test is granted', async () => {
		const yeti = {
			deviceId: 'yeti',
			kind: 'audioinput',
			label: 'Yeti Stereo Microphone',
			groupId: 'g1',
		} as MediaDeviceInfo;
		await withMicHardware(async () => {
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			});
			expect(av.mics).toEqual([]);

			await av.mic.toggleTest();

			expect(av.mic.chain.testing).toBe(true);
			await vi.waitFor(() =>
				expect(av.mics.map((m) => m.label)).toEqual(['Yeti Stereo Microphone']),
			);
			await av.mic.toggleTest();
			dispose();
		}, [yeti]);
	});

	describe.each([
		{ what: 'no mediaDevices at all', mediaDevices: undefined },
		{
			what: 'enumerateDevices refuses',
			mediaDevices: {
				enumerateDevices: async () => {
					throw new DOMException('denied', 'NotAllowedError');
				},
				addEventListener() {},
				removeEventListener() {},
			},
		},
	])('refreshing devices with $what', ({ mediaDevices }) => {
		it('leaves an empty list instead of throwing into the panel', async () => {
			const had = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
			Object.defineProperty(navigator, 'mediaDevices', {
				configurable: true,
				value: mediaDevices,
			});
			try {
				let av!: ReturnType<typeof createChannelAv>;
				const dispose = $effect.root(() => {
					av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
				});
				await expect(av.refreshDevices()).resolves.toBeUndefined();
				expect(av.mics).toEqual([]);
				dispose();
			} finally {
				if (had) Object.defineProperty(navigator, 'mediaDevices', had);
				else delete (navigator as { mediaDevices?: unknown }).mediaDevices;
			}
		});
	});

	// #4345: a hub that never answers the seat claim left the rider with the
	// banner gone and no word why. A refusal still stays quiet.
	it.each([
		{ what: 'says so when the hub never answers', timedOut: true },
		{
			what: 'stays out quietly when another screen has the voice',
			timedOut: false,
		},
	])('$what', async ({ timedOut }) => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'), {
				claim: async () => false,
				timedOut: () => timedOut,
				release: () => {},
			});
		});
		await av.join();
		expect(av.status).toBe(timedOut ? 'failed' : 'off');
		if (timedOut) expect(av.error?.message).toMatch(/Reconnect/);
		else expect(av.error).toBeNull();
		dispose();
	});

	// #1203: a join that neither connects nor fails left "joining voice…" up
	// for the rest of the ride — no timeout, no error, no button. The attempt
	// is bounded now; the rider gets the failed state and its retry.
	it('gives up on a join that never connects, and says so', async () => {
		vi.useFakeTimers();
		hangConnect(true);
		try {
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			});
			void av.join();
			await vi.advanceTimersByTimeAsync(JOIN_TIMEOUT_MS - 1);
			expect(av.status).toBe('connecting');
			await vi.advanceTimersByTimeAsync(2);
			expect(av.status).toBe('failed');
			expect(av.error?.message).toMatch(/did not connect in time/);
			// And the handshake finally answering does not walk in behind it.
			hangConnect(false);
			await vi.advanceTimersByTimeAsync(1);
			expect(av.status).toBe('failed');
			dispose();
		} finally {
			hangConnect(false);
			vi.useRealTimers();
		}
	});

	// #646: a join is stamped by LiveKit's server; the takeover used to be
	// stamped by the browser. yieldsTo compares the two as numbers, so a
	// clock a minute behind made "use this tab instead" read older than the
	// other tab's join, and that tab kept the mic — the rider heard themselves
	// twice. The takeover has to sit on the server's clock too.
	it('does not take the mic back while a full reconnect unwinds the call (#1878)', async () => {
		vi.useFakeTimers();
		try {
			vi.setSystemTime(1_000_000);
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			});
			await av.join();
			await av.takeOver();
			// A newer tab of mine walks in: this one stands down.
			arrive('me#2', new Date(1_000_500));
			await vi.advanceTimersByTimeAsync(1);
			expect(av.handedOff).toBe(true);

			// The SDK restarts: every remote is unwound before Reconnecting
			// is even emitted, and the other tab is still there.
			reconnecting();
			depart('me#2');
			await vi.advanceTimersByTimeAsync(1);
			expect(av.handedOff).toBe(true);
			arrive('me#2', new Date(1_000_500));
			reconnected();
			await vi.advanceTimersByTimeAsync(1);
			expect(av.handedOff).toBe(true);

			// Once the link is back, a tab that really leaves hands it back.
			depart('me#2');
			await vi.advanceTimersByTimeAsync(1);
			expect(av.handedOff).toBe(false);
			dispose();
		} finally {
			vi.useRealTimers();
		}
	});

	it('stamps a takeover on the server clock, not the browser', async () => {
		vi.useFakeTimers();
		try {
			vi.setSystemTime(1_000_000);
			// One tick from a server a minute ahead of this machine.
			observeServerTime(1_060_000);
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			});
			await av.join();
			await av.takeOver();

			// The last claim: the harness keeps every broadcast of the file.
			const claim = [...broadcasts()].reverse().find((b) => b.t === 'av-claim');
			expect(claim?.at).toBe(1_060_000);
			dispose();
		} finally {
			resetServerClock();
			vi.useRealTimers();
		}
	});

	// #640: we publish our own WebAudio track, so when the capture behind it
	// dies — headset unplugged, Bluetooth to HFP, another app taking the
	// device — LiveKit sees nothing and the destination goes on emitting
	// silence. micOn stayed true and the icon stayed green for the rest of
	// the ride. Now the mic opens again by itself on whatever the machine
	// has (#4220); a second death soon after is a fault the rider is shown,
	// and one button brings the mic back.
	describe('a microphone that dies mid-ride', () => {
		it('opens again by itself, then says so, goes muted, and comes back on Reconnect', async () => {
			await withMicHardware(async (hw) => {
				let av!: ReturnType<typeof createChannelAv>;
				const dispose = $effect.root(() => {
					av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
				});
				await av.join();
				expect(av.micOn).toBe(true);
				expect(av.voice.me).toBe('live');
				expect(av.micFault).toBe(false);

				const opened = hw.asked().length;
				hw.unplug();
				await vi.waitFor(() =>
					expect(hw.asked().length).toBeGreaterThan(opened),
				);
				await vi.waitFor(() => expect(hw.running()).toBe(1));
				expect(av.micFault).toBe(false);
				expect(av.micOn).toBe(true);

				hw.unplug();

				expect(av.micFault).toBe(true);
				expect(av.micOn).toBe(false);
				expect(av.voice.me).toBe('muted');

				await av.reconnectMic();

				expect(av.micFault).toBe(false);
				expect(av.micOn).toBe(true);
				expect(av.voice.me).toBe('live');
				dispose();
			});
		});

		it('is not a fault when the rider closed the mic themselves', async () => {
			await withMicHardware(async (hw) => {
				let av!: ReturnType<typeof createChannelAv>;
				const dispose = $effect.root(() => {
					av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
				});
				await av.join();
				await av.toggleMic();
				expect(av.micOn).toBe(false);

				// The stopped capture's `ended` must find nobody listening.
				hw.unplug();

				expect(av.micFault).toBe(false);
				dispose();
			});
		});

		it('ends a mic test the same way', async () => {
			await withMicHardware(async (hw) => {
				let av!: ReturnType<typeof createChannelAv>;
				const dispose = $effect.root(() => {
					av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
				});
				await av.mic.toggleTest();
				expect(av.mic.chain.testing).toBe(true);

				hw.unplug();

				expect(av.mic.chain.testing).toBe(false);
				expect(av.micFault).toBe(true);
				// Nothing to reconnect to outside voice: the button just clears it.
				await av.reconnectMic();
				expect(av.micFault).toBe(false);
				dispose();
			});
		});

		it('un-chooses a mic that is no longer plugged in', async () => {
			await withMicHardware(async (hw) => {
				let av!: ReturnType<typeof createChannelAv>;
				const dispose = $effect.root(() => {
					av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
				});
				await av.setMic('usb-1');

				// Pre-permission the browser blanks every id — not evidence.
				await hw.plugIn([{ kind: 'audioinput', deviceId: '' }]);
				expect(av.micId).toBe('usb-1');
				await hw.plugIn([
					{ kind: 'audioinput', deviceId: 'default' },
					{ kind: 'audioinput', deviceId: 'usb-1' },
				]);
				expect(av.micId).toBe('usb-1');

				await hw.plugIn([{ kind: 'audioinput', deviceId: 'default' }]);

				expect(av.micId).toBe('');
				dispose();
			});
		});

		// A system that moves its default without a word to the browser.
		it('looks at the devices again when the rider is back at the window', async () => {
			await withMicHardware(async (hw) => {
				let av!: ReturnType<typeof createChannelAv>;
				const dispose = $effect.root(() => {
					av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
				});
				const usual = navigator.mediaDevices.enumerateDevices;
				navigator.mediaDevices.enumerateDevices = async () =>
					[
						{
							kind: 'audioinput',
							deviceId: 'default',
							label: 'Default - Jabra',
						},
					] as MediaDeviceInfo[];
				window.dispatchEvent(new Event('focus'));
				await vi.waitFor(() => expect(av.mics).toHaveLength(1));
				navigator.mediaDevices.enumerateDevices = usual;
				av.leave();
				dispose();
			});
		});
	});

	// #4161, docs/spec/voice.md: while anything captures a Bluetooth headset's
	// mic, the headset drops all it plays to call quality, the jukebox, YouTube
	// and the crew's voices alike. Both ways out are at the capture.
	describe('Bluetooth headphones keep music quality (#4161)', () => {
		const airpods = [
			['audioinput', 'default', 'Default - AirPods Pro (Bluetooth)', 'pods'],
			['audioinput', 'pods', 'AirPods Pro (Bluetooth)', 'pods'],
			['audioinput', 'mac', 'MacBook Pro Microphone (Built-in)', 'mac'],
			['audiooutput', 'default', 'Default - AirPods Pro (Bluetooth)', 'pods'],
			['audiooutput', 'pods', 'AirPods Pro (Bluetooth)', 'pods'],
		].map(([kind, deviceId, label, groupId]) => ({
			kind,
			deviceId,
			label,
			groupId,
		})) as Partial<MediaDeviceInfo>[];

		describe.each([
			{
				what: 'muting',
				quiet: (av: ReturnType<typeof createChannelAv>) => av.toggleMic(),
				back: (av: ReturnType<typeof createChannelAv>) => av.toggleMic(),
			},
			{
				what: 'stepping away',
				quiet: (av: ReturnType<typeof createChannelAv>) => av.setAway(true),
				back: (av: ReturnType<typeof createChannelAv>) => av.setAway(false),
			},
		])('$what', ({ quiet, back }) => {
			// The silent one: a muted track with its capture still open sends
			// nothing, and the headset stays on its call profile all the same.
			it('stops the capture, and coming back opens a fresh one, saying so', async () => {
				await withMicHardware(async (hw) => {
					let av!: ReturnType<typeof createChannelAv>;
					const dispose = $effect.root(() => {
						av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
					});
					await av.join();
					expect(hw.running()).toBe(1);

					await quiet(av);
					expect(av.micOn).toBe(false);
					expect(hw.running()).toBe(0);

					const reopening = back(av);
					expect(av.micStarting).toBe(true);
					await reopening;
					expect(av.micStarting).toBe(false);
					expect(av.micOn).toBe(true);
					expect(hw.running()).toBe(1);
					dispose();
				});
			});
		});

		// The open takes seconds on a Bluetooth mic, and the button reads
		// "starting" all the while: a tap or Away inside it is the rider saying no.
		describe.each([
			{
				what: 'a second tap',
				quiet: (av: ReturnType<typeof createChannelAv>) => av.toggleMic(),
			},
			{
				what: 'Away',
				quiet: (av: ReturnType<typeof createChannelAv>) => av.setAway(true),
			},
		])('$what while the mic is starting', ({ quiet }) => {
			it('leaves it closed, with no capture behind it', async () => {
				await withMicHardware(async (hw) => {
					let av!: ReturnType<typeof createChannelAv>;
					const dispose = $effect.root(() => {
						av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
					});
					await av.join({ mic: false });
					const opening = av.toggleMic();
					expect(av.micStarting).toBe(true);
					await quiet(av);
					await opening;
					expect(av.micOn).toBe(false);
					expect(av.micStarting).toBe(false);
					expect(hw.running()).toBe(0);
					if (av.away) await av.setAway(false);
					dispose();
				});
			});
		});

		it('opens the computer’s mic, not the headset’s, when nobody picked one', async () => {
			await withMicHardware(async (hw) => {
				let av!: ReturnType<typeof createChannelAv>;
				const dispose = $effect.root(() => {
					av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
				});
				await av.join();
				expect(hw.asked()).toEqual(['mac']);
				expect(av.micOn).toBe(true);
				dispose();
			}, airpods);
		});

		// Chrome's "Allow this time" names nothing until the capture is granted,
		// so the first open can only take the default.
		it('moves off the headset once, when the first grant is what names the devices', async () => {
			await withMicHardware(
				async (hw) => {
					let av!: ReturnType<typeof createChannelAv>;
					const dispose = $effect.root(() => {
						av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
					});
					hw.nameOnGrant(airpods);
					await av.join();
					expect(hw.asked()).toEqual(['', 'mac']);
					expect(hw.running()).toBe(1);
					dispose();
				},
				[{ kind: 'audioinput', deviceId: '', label: '', groupId: '' }],
			);
		});

		// The silent one: the picker used to name a mic the call was not on.
		it('stays on the mic it had when the picked one refuses, and the picker says so', async () => {
			await withMicHardware(async (hw) => {
				let av!: ReturnType<typeof createChannelAv>;
				const dispose = $effect.root(() => {
					av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
				});
				await av.join();
				hw.refuse('pods');
				await av.setMic('pods');
				expect(av.micId).toBe('');
				expect(av.micOn).toBe(true);
				expect(hw.running()).toBe(1);
				expect(av.error?.message).toMatch(/microphone/i);
				dispose();
			}, airpods);
		});

		it('keeps the rider’s own pick, the headset’s too, and remembers it', async () => {
			await withMicHardware(async (hw) => {
				let av!: ReturnType<typeof createChannelAv>;
				const dispose = $effect.root(() => {
					av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
				});
				await av.join();
				await av.setMic('pods');
				expect(hw.asked().at(-1)).toBe('pods');

				await av.toggleMic();
				await av.toggleMic();
				expect(hw.asked().at(-1)).toBe('pods');
				expect(
					JSON.parse(localStorage.getItem('wattroom.devices.v1') ?? '{}').mic,
				).toBe('pods');

				// The store is shared above the router: hand the next test a clean one.
				await av.setMic('');
				dispose();
			}, airpods);
		});
	});

	// #289: the rail draws the threshold as a mark on the mic meter. While
	// music plays the gate SPEC-doubles, so a mark drawn from the stored
	// value would sit below the level actually holding the rider closed —
	// the display would lie exactly when the rider is wondering why.
	//
	// #478: and the doubling itself has two edges. It buys back speaker
	// bleed, so a rider who hears no music must not pay for it; and doubled
	// is +6 dB, which leaves the axis from a gate the slider can reach —
	// off-axis, the mark pins at 100% and the mic may never open again.
	describe.each([
		{
			what: 'leaves the gate alone with the deck stopped',
			set: 0.02,
			deck: false,
			music: 70,
			want: 0.02,
		},
		{
			what: 'doubles it while the deck plays',
			set: 0.02,
			deck: true,
			music: 70,
			want: 0.04,
		},
		{
			what: 'leaves it alone for a rider whose music is at zero',
			set: 0.02,
			deck: true,
			music: 0,
			want: 0.02,
		},
		{
			what: 'keeps a near-ceiling gate on the axis',
			set: GATE_CEIL * 0.75,
			deck: true,
			music: 70,
			want: GATE_CEIL,
		},
	])('effective gate threshold', ({ what, set, deck, music, want }) => {
		it(what, () => {
			const dispose = $effect.root(() => {
				mixer.setMusic(music);
				const av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
				av.mic.chain.setThreshold(set);
				av.setDeckPlaying(deck);

				expect(av.mic.chain.threshold).toBeCloseTo(set, 10);
				expect(av.mic.chain.effectiveThreshold).toBeCloseTo(want, 10);
				// Off the axis, the meter's mark stops being the gate.
				expect(av.mic.chain.effectiveThreshold).toBeLessThanOrEqual(GATE_CEIL);
				expect(av.mic.chain.effectiveThreshold).toBeGreaterThanOrEqual(
					GATE_FLOOR,
				);
			});
			dispose();
			mixer.setMusic(70);
		});
	});

	it('clamps a threshold to somewhere the meter can draw it', () => {
		const dispose = $effect.root(() => {
			const av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			av.mic.chain.setThreshold(0);
			expect(av.mic.chain.threshold).toBe(GATE_FLOOR);
			av.mic.chain.setThreshold(1);
			expect(av.mic.chain.threshold).toBe(GATE_CEIL);
		});
		dispose();
	});
});

/**
 * The browser refusing to start audio without a gesture (#645). Nothing was
 * listening for it: the call played, the rider heard nobody, and no click
 * anywhere in the app brought it back — `visibilitychange` cannot, because a
 * tab reloaded in front of you was never hidden.
 */
describe('a browser that blocks audio playback', () => {
	afterEach(() => allowAudio());

	it('says so from the moment it joins, with no event to announce it', async () => {
		blockAudio();
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		// The rejoins that hit this (#480's refresh, #219's drop-rejoin) get no
		// AudioPlaybackStatusChanged — they are blocked from the start.
		expect(av.playbackBlocked).toBe(true);
		dispose();
	});

	it('is quiet when the browser is happy', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		expect(av.playbackBlocked).toBe(false);
		dispose();
	});

	it('follows the browser changing its mind', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		playbackChanged(false);
		expect(av.playbackBlocked).toBe(true);
		playbackChanged(true);
		expect(av.playbackBlocked).toBe(false);
		dispose();
	});

	it('asks the browser to start audio, and goes quiet when it does', async () => {
		blockAudio();
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		await av.startPlayback();
		expect(startAudioAsks()).toBe(1);
		expect(av.playbackBlocked).toBe(false);
		dispose();
	});

	// The strip is status, not a toast: it has to still be there if the press
	// did not take (errors.md).
	it('stays up when the browser refuses anyway', async () => {
		blockAudio(false);
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		await av.startPlayback();
		expect(startAudioAsks()).toBe(1);
		expect(av.playbackBlocked).toBe(true);
		dispose();
	});

	// The half that means most riders never see the strip at all: any click is
	// a gesture the browser accepts, and "no click anywhere resumed it" was
	// the actual complaint.
	it('lets any first click in the app unblock it', async () => {
		blockAudio();
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		expect(av.playbackBlocked).toBe(true);

		document.dispatchEvent(new Event('pointerdown'));
		await Promise.resolve();
		await Promise.resolve();
		// Only the flag: every store built earlier in this file still holds a
		// live listener (they are removed by `leave()`, which these tests do
		// not call), so one dispatch reaches all of them and a global count of
		// asks says nothing about this one.
		expect(av.playbackBlocked).toBe(false);
		dispose();
	});
});

// #1124: a rider can publish TWO audio tracks — their voice and their
// machine. Everything that held remote audio was keyed by identity alone, so
// the second arrival replaced the first: sharing your computer took your
// voice off everyone's speakers, with nothing anywhere saying so, and the
// only symptom was a rider who had stopped being audible.
// NOT covered here, deliberately rather than by oversight: that a share is
// kept off the talk meter, so a rider's machine playing music does not ring
// them as speaking. The guard is one clause in av-output's `route`, and this
// fake never runs a meter at all — createTalkMeter needs an AudioWorklet — so
// a test for it passed with the clause deleted. A test that cannot fail is
// worse than none: it claims the ground is covered.
describe('a remote voice is heard once (#1339)', () => {
	// The SDK's element and the bus both reach the speakers, a few to tens of
	// milliseconds apart: both audible is the phaser riders reported, and in
	// 2026.11.24 voices doubled and strange. On a computer the element plays
	// the voice, because it is all the echo canceller hears, so the graph
	// stays down. LiveKit's own startAudio() unmutes every attached element
	// (the fake does exactly that), and the app calls it on the first click.
	it("plays from its element alone, through the browser's start-audio", async () => {
		await withOutputGraph(async (gains) => {
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			});
			await av.join();
			const { el } = remoteVoice('jan');
			expect([el.volume, gains.at(-1)?.gain.value]).toEqual([1, 0]);
			await av.startPlayback();
			expect(el.muted).toBe(false);
			expect([el.volume, gains.at(-1)?.gain.value]).toEqual([1, 0]);
			av.leave();
			dispose();
		});
	});

	// Away plays nothing to an empty chair, and that takes the element too.
	it('silences the element while you are away', async () => {
		await withOutputGraph(async () => {
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			});
			await av.join();
			const { el } = remoteVoice('jan');
			await av.setAway(true);
			expect([el.volume, el.muted]).toEqual([0, true]);
			await av.setAway(false);
			expect([el.volume, el.muted]).toEqual([1, false]);
			av.leave();
			dispose();
		});
	});

	// `volume` stops at 1, so a boost is the graph's, and only the graph's.
	it('moves a boosted voice to the graph, never both', async () => {
		await withOutputGraph(async (gains) => {
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			});
			await av.join();
			const { el } = remoteVoice('jan');
			av.setRiderGain('jan', 1.5);
			expect([el.volume, gains.at(-1)?.gain.value]).toEqual([0, 1.5]);
			av.setRiderGain('jan', 0.5);
			expect([el.volume, gains.at(-1)?.gain.value]).toEqual([0.5, 0]);
			av.setRiderGain('jan', 1);
			av.leave();
			dispose();
		});
	});

	// A subscription that arrives again for a key still on the bus — no
	// unsubscribe between — would leave the first graph wired and audible
	// with nothing holding its handle: the other way to hear a voice twice.
	it('takes the first graph down when the same key is routed again', async () => {
		await withOutputGraph(async (gains) => {
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			});
			await av.join();
			remoteVoice('jan');
			remoteVoice('jan');
			expect(gains.map((g) => g.disconnected)).toEqual([true, false]);
			// A re-routed share is still a share: the drop that clears the
			// first graph must not also clear the flag that picks its fader.
			mixer.setShare(0.5);
			remoteShareAudio('jan');
			remoteShareAudio('jan');
			expect(gains.at(-1)?.gain.value).toBe(0.5);
			mixer.setShare(1);
			av.leave();
			dispose();
		});
	});

	// Every unmute publishes a new mic track (#4177), and the new one can
	// reach a listener before the old one leaves. The old one's goodbye took
	// the key, and with it the voice that had just come back: that rider
	// stayed unheard, and showed muted, until somebody restarted.
	it('keeps the new mic track when the old one leaves after it', async () => {
		await withOutputGraph(async (gains) => {
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			});
			await av.join();
			const first = remoteVoice('jan');
			const second = remoteVoice('jan');
			expect(first.el.isConnected).toBe(false);
			expect([first.el.volume, first.el.muted]).toEqual([0, true]);
			first.end();
			expect(gains.map((g) => g.disconnected)).toEqual([true, false]);
			av.setRiderGain('jan', 0.4);
			expect(second.el.volume).toBe(0.4);
			expect(av.voice.jan).toBe('live');
			expect(second.el.isConnected).toBe(true);
			second.end();
			expect(gains[1].disconnected).toBe(true);
			// The SDK leaves the element where it was; a call that only ever
			// added them grew one dead element per unmute.
			expect(second.el.isConnected).toBe(false);
			av.setRiderGain('jan', 1);
			av.leave();
			dispose();
		});
	});
});

describe('a rider who shares their computer as well as their voice', () => {
	it('keeps both on the bus, on their own faders', async () => {
		await withOutputGraph(async (gains) => {
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			});
			await av.join();

			remoteVoice('jan');
			expect(gains).toHaveLength(1);
			remoteShareAudio('jan');
			// Two gains, not one replaced: the voice survived the share.
			expect(gains).toHaveLength(2);

			// And they answer to different faders. Turning jan down must not
			// turn their music down with them, and vice versa.
			av.setRiderGain('jan', 0);
			av.setShareGain(0.5);
			expect(gains[0].gain.value).toBe(0);
			expect(gains[1].gain.value).toBe(0.5);

			dispose();
		});
	});

	it('takes only the share away when the share ends', async () => {
		await withOutputGraph(async (gains) => {
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			});
			await av.join();

			const voice = remoteVoice('jan');
			const share = remoteShareAudio('jan');
			expect(gains).toHaveLength(2);

			share.end();
			// The voice is still routed — its fader still answers. A drop keyed
			// by identity would have taken the voice out with the share, and a
			// rider would simply have gone quiet when they stopped sharing.
			av.setRiderGain('jan', 0.4);
			expect(voice.el.volume).toBe(0.4);

			dispose();
		});
	});
});

// #1751, a rider report from the desktop app: the machine's sound went with
// every share and there was no way to say no. The shell cannot fix it where
// it happens — above macOS 15 the system picker takes the request, and takes
// system audio without offering a checkbox — so the app is where the rider
// is asked.
describe("the machine's sound, which the sharer decides on", () => {
	// happy-dom hands vitest no localStorage global (the stub ftp-decline
	// uses), and it has to be re-made per test: withOutputGraph above unstubs
	// every global when it finishes.
	const stored = new Map<string, string>();
	beforeEach(() => {
		stored.clear();
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => stored.get(key) ?? null,
			setItem: (key: string, value: string) => void stored.set(key, value),
		});
	});
	afterEach(() => vi.unstubAllGlobals());

	it('drops the sound flag with a share the browser ended (#1881)', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		await av.toggleShare();
		expect(av.sharingAudio).toBe(true);
		stopSharingNatively();
		expect(av.sharing).toBe(false);
		expect(av.sharingAudio).toBe(false);
		dispose();
	});

	it('takes the sound out of the call and remembers, without ending the share', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		await av.toggleShare();
		expect(av.sharingAudio).toBe(true);
		const tap = shareAudioTap();

		await av.setShareSound(false);

		// The picture stays up — this is the sound's own control, not a
		// smaller way to stop sharing.
		expect(av.sharing).toBe(true);
		expect(av.sharingAudio).toBe(false);
		// And the tap is CLOSED, not just unpublished: a live track nobody
		// subscribes to still holds the machine's output open.
		expect(tap?.stopped).toBe(true);

		// The next share never asks for it — the complaint was that every
		// share started loud, not that one did.
		await av.toggleShare();
		await av.toggleShare();
		expect(shareOptions()?.audio).toBe(false);
		expect(av.sharingAudio).toBe(false);
		dispose();
	});

	it('answers again on the next call, from what the rider said on this one', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		await av.setShareSound(false);
		dispose();

		let next!: ReturnType<typeof createChannelAv>;
		const disposeNext = $effect.root(() => {
			next = createChannelAv(channelAddress('c', 'other', 'Other'));
		});
		await next.join();
		await next.toggleShare();
		expect(shareOptions()?.audio).toBe(false);
		expect(next.sharingAudio).toBe(false);
		disposeNext();
	});

	it('re-runs the share to put the sound back, because a capture cannot grow one', async () => {
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		await av.setShareSound(false);
		await av.toggleShare();
		expect(av.sharingAudio).toBe(false);

		await av.setShareSound(true);

		expect(av.sharing).toBe(true);
		expect(av.sharingAudio).toBe(true);
		expect(av.stageSources.map((source) => source.key)).toEqual(['screen:me']);
		dispose();
	});
});

// A rider's report (2026-09-08): ducking stopped reacting to somebody else
// talking, and the ring on their tile went with it. #987/#1001 only proved
// the meter cannot outlive a dropped voice — nothing anywhere drove a real
// level through `route()`'s meter branch and checked it reached `av.speaking`
// keyed by the RIDER, which is what #1124's `identity + ' — share'` suffix
// touches for every remote voice, not only a shared one.
describe('a remote voice actually reaching av.speaking', () => {
	it('rings the rider, not the connection key, once the meter reports level', async () => {
		await withOutputGraph(async () => {
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			});
			await av.join();

			createTalkMeter.mockImplementationOnce(async (_ctx, source, onTalk) => {
				onTalk(true);
				return { kind: 'analyser', out: source, stop() {} };
			});
			remoteVoice('jan');
			await Promise.resolve();
			await Promise.resolve();

			expect(av.speaking).toEqual({ jan: true });

			dispose();
		});
	});
});

// connection.svelte.ts's duck effect, wired exactly the way it is wired
// there: `$effect(() => { setDucking(shouldDuck(...)); return () =>
// setDucking(false); })`. Its own unconditional cleanup is the pattern
// duck.ts was written to survive (#988's doc comment on `setDucking`), so a
// second voice joining — which changes `av.speaking`'s object identity and
// reruns the effect — must not let the cleanup's `setDucking(false)` outrace
// the rerun's `setDucking(true)` and park the music unducked mid-conversation.
describe('the duck effect surviving av.speaking changing shape mid-conversation', () => {
	afterEach(() => {
		resetDucking();
		vi.useRealTimers();
	});

	it('never lifts the duck while a voice is still going', async () => {
		vi.useFakeTimers();
		await withOutputGraph(async () => {
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
				$effect(() => {
					setDucking(shouldDuck(av.speaking, undefined, false));
					return () => setDucking(false);
				});
			});
			await av.join();

			createTalkMeter.mockImplementation(async (_ctx, source, onTalk) => {
				onTalk(true);
				return { kind: 'analyser', out: source, stop() {} };
			});

			remoteVoice('jan');
			await Promise.resolve();
			await Promise.resolve();
			expect(ducking()).toBe(true);

			// A second rider starts talking too: av.speaking gets a fresh
			// object even though jan, the first voice, never stopped.
			remoteVoice('mo');
			await Promise.resolve();
			await Promise.resolve();

			// jan is still talking throughout — the duck must never lift.
			vi.advanceTimersByTime(DUCK_HOLD_MS + 100);
			expect(ducking()).toBe(true);

			dispose();
		});
	});
	describe('the camera pick (#1876, #1880)', () => {
		it('is told to the SDK while the camera is off, and never as an exact empty id', async () => {
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			});
			await av.join();
			expect(av.camOn).toBe(false);
			await av.setCam('usb-cam');
			await av.setCam('');
			expect(switches()).toEqual([
				{ kind: 'videoinput', id: 'usb-cam', exact: true },
				{ kind: 'videoinput', id: '', exact: false },
			]);
			dispose();
		});

		it('says why when the switch is refused, and the picker goes back', async () => {
			let av!: ReturnType<typeof createChannelAv>;
			const dispose = $effect.root(() => {
				av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
			});
			await av.join();
			await av.setCam('built-in');
			refuseSwitches(true);
			await av.setCam('usb-cam');
			refuseSwitches(false);
			expect(av.error?.message).toMatch(/camera/i);
			expect(av.camId).toBe('built-in');
			await av.setCam('');
			dispose();
		});
	});

	it('leaving takes the blocked-playback and hand-off strips down (#1877)', async () => {
		blockAudio();
		let av!: ReturnType<typeof createChannelAv>;
		const dispose = $effect.root(() => {
			av = createChannelAv(channelAddress('c', 'mfw', 'MFW'));
		});
		await av.join();
		expect(av.playbackBlocked).toBe(true);
		await av.leave();
		expect(av.playbackBlocked).toBe(false);
		expect(av.handedOff).toBe(false);
		allowAudio();
		dispose();
	});
});
