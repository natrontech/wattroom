import type { AvConn, AvState } from '#lib/channel/av-state.svelte.ts';
import { rememberShareSound } from '#lib/channel/av-state.svelte.ts';
import type { Seats } from '#lib/channel/av-seats.ts';
import type { Stage } from '#lib/channel/av-stage.svelte.ts';
import type { RiderOutput } from '#lib/channel/av-output.ts';
import type { MicChain } from '#lib/channel/mic-chain.svelte.ts';
import type { MediaDevice } from '#lib/channel/media-error.ts';
import { mixer } from '#lib/sound/mixer.svelte.ts';

/**
 * What this machine puts into the call, and what stepping out takes back down
 * (#1698).
 *
 * The camera and the screen are one concept and the mic is not: LiveKit owns
 * both of these captures (`setCameraEnabled`, `setScreenShareEnabled`), while
 * the microphone is captured and processed here and only handed over as a
 * finished track — `mic-chain.svelte.ts`. What they share is the rule every
 * function below is written around: **trust the publication, not the intent.**
 * A device the browser refuses would otherwise leave `camOn` or `sharing`
 * lying, and a tile draws a frame that never arrives.
 *
 * Away lives here because it is these three held down together (#706): a
 * rider who stepped out is not talking, not on camera, and — since #1128 —
 * not showing the call their screen either.
 */
export interface PublishHost {
	av: AvState;
	conn: AvConn;
	seats: Seats;
	stage: Stage;
	output: RiderOutput;
	chain: MicChain;
	/** Record a device the browser refused; a closed share picker says nothing. */
	failedMedia(cause: unknown, device: MediaDevice): void;
	/** Who is in voice and whether their mic is open (#151). */
	setVoice(id: string, state: 'live' | 'muted' | null): void;
	/** Open the mic and let `micOn` say what actually happened. */
	tryOpenMic(): Promise<void>;
	/** Restamp the "I was in voice here" note (#480). */
	noteVoice(): void;
}

export type Publish = ReturnType<typeof createPublish>;

export function createPublish(host: PublishHost) {
	const {
		av,
		conn,
		seats,
		stage,
		output,
		chain,
		failedMedia,
		setVoice,
		tryOpenMic,
		noteVoice,
	} = host;

	/**
	 * Publish the camera. Trust the publication rather than the intent: a
	 * device the browser refuses would otherwise leave camOn lying, and the
	 * tile draws a frame that never arrives.
	 */
	async function openCam() {
		if (av.camOn || !conn.liveKitRoom) return;
		av.camOn = true;
		try {
			await conn.liveKitRoom.localParticipant.setCameraEnabled(true);
			const track = conn.liveKitRoom.localParticipant.getTrackPublication(
				conn.liveKit!.Track.Source.Camera,
			)?.videoTrack;
			if (track) {
				seats.set('video', conn.me, { owner: conn.myIdentity, track });
				stage.bumpVideo(conn.me);
			} else {
				await closeCam();
			}
		} catch (cause) {
			av.camOn = false;
			failedMedia(cause, 'camera');
		}
	}

	/**
	 * Put the camera down and hand the device back to the machine. Three
	 * callers now (the button, a handoff, stepping away in #706), and
	 * unpublishing alone is not enough: it can leave the capture open, and
	 * then the camera reads as "in use" to every other tab and app until the
	 * page closes (rider report: the camera stopped working in Chrome).
	 */
	async function closeCam() {
		if (!av.camOn || !conn.liveKitRoom) return;
		av.camOn = false;
		const track = conn.liveKitRoom.localParticipant.getTrackPublication(
			conn.liveKit!.Track.Source.Camera,
		)?.videoTrack;
		// The next capture is a fresh one, and a fresh one faces the rider on
		// every phone — so the note about which way we turned it goes with the
		// track it described (#2142). Kept, it would have made the first flip
		// after a reopen ask for the side the camera was already on: a tap
		// that changes nothing.
		facing = 'user';
		await conn.liveKitRoom.localParticipant
			.setCameraEnabled(false)
			.catch(() => {});
		track?.mediaStreamTrack?.stop();
		if (seats.drop('video', conn.me, conn.myIdentity)) stage.dropVideo(conn.me);
	}

	/**
	 * Switch camera mid-ride. Told to LiveKit whether or not the camera is on
	 * (#1876): it keeps the pick as the capture default for the next open, and
	 * the picker is reached with the camera off far more often than on. The
	 * empty id is "the browser's default", which as an exact constraint
	 * matches nothing — so not exact.
	 *
	 * False when the browser refused it. LiveKit stops the old camera before it
	 * asks for the new one, so a refusal left the call on a frozen frame with
	 * the button saying on: the camera they had is opened again, and where that
	 * fails too the camera is off and says so.
	 */
	async function switchCam(id: string, before: string): Promise<boolean> {
		const room = conn.liveKitRoom;
		if (!room) return true;
		const to = (cam: string) =>
			room.switchActiveDevice('videoinput', cam, cam !== '');
		try {
			await to(id);
			return true;
		} catch (cause) {
			// Another app holding it, an unplugged USB cam, a revoked
			// permission: the mic path says why (#824), this one was silent
			// (#1880).
			failedMedia(cause, 'camera');
			if (av.camOn) await to(before).catch(() => closeCam());
			return false;
		}
	}

	/**
	 * Turn the phone round (#2142: front/back switching does not work).
	 *
	 * Two cameras in a hand are not a dropdown. `switchCam` above asks for a
	 * `deviceId`, which is what the picker has and what iOS honours least —
	 * both lenses are one "camera" there far more often than not — and a
	 * rider on a bike does not read a list of device labels anyway (ux.md).
	 * `facingMode` is the constraint the platform actually answers, and
	 * `restartTrack` keeps the publication: the call sees the picture turn
	 * round rather than go away and come back.
	 *
	 * Which way it faces is the track's own word where the browser gives one,
	 * and a note kept here where it does not — which is the platform that
	 * needed this feature. LiveKit's `facingModeFromLocalTrack` is not used
	 * for it: absent the setting it guesses from the device label, and a
	 * wrong guess turns the flip into a tap that changes nothing. A refused
	 * flip leaves the note where it was, so the next press tries the same
	 * direction again instead of the one that just failed.
	 */
	let facing: 'user' | 'environment' = 'user';
	function facingOf(track: { mediaStreamTrack?: MediaStreamTrack }) {
		const said = track.mediaStreamTrack?.getSettings?.().facingMode;
		return said === 'user' || said === 'environment' ? said : facing;
	}
	async function flipCam() {
		const track = conn.liveKitRoom?.localParticipant.getTrackPublication(
			conn.liveKit!.Track.Source.Camera,
		)?.videoTrack;
		if (!track) return;
		const next = facingOf(track) === 'user' ? 'environment' : 'user';
		try {
			await track.restartTrack({ facingMode: next });
			facing = next;
		} catch (cause) {
			failedMedia(cause, 'camera');
		}
	}

	/**
	 * Put a screen on the stage, with the machine's sound if the rider wants
	 * it (#1751). Asking for no audio at all rather than publishing it muted:
	 * the loopback tap is the whole machine — their notifications, their calls
	 * — and a tap that is open but silent is still a tap.
	 */
	async function startShare() {
		if (!conn.liveKitRoom) return;
		av.sharing = true;
		try {
			// The browser's picker can be cancelled — trust the publication,
			// not our intent.
			// The machine's audio rides along with the picture (#1124). Its
			// profile is ADR-0011's "music", not "voice": processing off,
			// because noise suppression and AGC are tuned for a person
			// talking and wreck anything else. LiveKit publishes it as its
			// own ScreenShareAudio track; nothing here has to.
			await conn.liveKitRoom.localParticipant.setScreenShareEnabled(true, {
				audio: av.shareSound && {
					autoGainControl: false,
					echoCancellation: false,
					noiseSuppression: false,
				},
			});
			const track = conn.liveKitRoom.localParticipant.getTrackPublication(
				conn.liveKit!.Track.Source.ScreenShare,
			)?.videoTrack;
			if (!track) {
				av.sharing = false;
				av.sharingAudio = false;
				if (seats.drop('screen', conn.me, conn.myIdentity))
					stage.dropScreen(conn.me);
				return;
			}
			seats.set('screen', conn.me, { owner: conn.myIdentity, track });
			stage.addScreen(conn.me);
			// Whether the machine's sound went with the picture. Read
			// from the publication rather than assumed from asking:
			// loopback is refused, missing or dead on plenty of
			// platforms, and telling a rider the call can hear them
			// when it cannot is the worse half of getting this wrong.
			av.sharingAudio = !!conn.liveKitRoom.localParticipant.getTrackPublication(
				conn.liveKit!.Track.Source.ScreenShareAudio,
			);
		} catch (cause) {
			av.sharing = false;
			av.sharingAudio = false;
			failedMedia(cause, 'screen');
		}
	}

	/**
	 * Stop sharing, whoever asked — the button, or stepping away (#1128).
	 * One place, so the two cannot drift apart on what stopping means.
	 */
	async function stopShare() {
		if (!conn.liveKitRoom || !conn.liveKit) return;
		av.sharing = false;
		av.sharingAudio = false;
		const local = conn.liveKitRoom.localParticipant;
		await local.setScreenShareEnabled(false).catch(() => {});
		// Trust the publication, not the call that was meant to end it
		// (#3845): in the desktop shell that stop failed under Away, the bar
		// went dark, and the call went on seeing the screen. Whatever outlived
		// it is taken down by hand, and its capture ended either way, so even
		// a refused unpublish shows the call nothing new.
		const { ScreenShare, ScreenShareAudio } = conn.liveKit.Track.Source;
		for (const source of [ScreenShare, ScreenShareAudio]) {
			const pub = local.getTrackPublication(source);
			const track = pub?.videoTrack ?? pub?.audioTrack;
			if (!track) continue;
			await local.unpublishTrack(track, true).catch(() => {});
			track.mediaStreamTrack?.stop();
		}
		if (seats.drop('screen', conn.me, conn.myIdentity))
			stage.dropScreen(conn.me);
	}

	/**
	 * Whether the call hears this machine as well as seeing it (#1751), and
	 * the answer is remembered — the report was that every share started loud.
	 *
	 * Off is instant and closes the tap: a rider who meant "not this" does not
	 * wait on a picker to say it. On has to re-run the share, picker and all,
	 * because `getDisplayMedia` has no audio-only form — the sound cannot be
	 * added to a capture that did not take it.
	 */
	async function setShareSound(on: boolean) {
		if (on === av.shareSound) return;
		av.shareSound = on;
		rememberShareSound(on);
		if (!av.sharing || !conn.liveKitRoom || !conn.liveKit) return;
		if (on) {
			await stopShare();
			await startShare();
			return;
		}
		const track = conn.liveKitRoom.localParticipant.getTrackPublication(
			conn.liveKit.Track.Source.ScreenShareAudio,
		)?.audioTrack;
		// `true` stops the underlying MediaStreamTrack: unpublishing alone
		// leaves the machine tapped, which is the same shape of bug the camera
		// had in closeCam above.
		if (track)
			await conn.liveKitRoom.localParticipant
				.unpublishTrack(track, true)
				.catch(() => {});
		av.sharingAudio = false;
	}

	/**
	 * Step out, or come back (#706). Deliberately not standDown(): that says
	 * "the mic lives in another tab of yours", which is what the rail renders
	 * and what the mic button then acts on. Away is the rider being elsewhere,
	 * and their own mic button still means what it says.
	 */
	async function setAway(next: boolean) {
		if (next === av.away) return;
		av.away = next;
		// Stepping out silences the speakers too (#875): voices, the jukebox
		// and the cues all play to an empty chair otherwise. The faders keep
		// their values, so coming back restores the mix and not a default.
		mixer.setMuted(next);
		output.applyGains();
		// A rider can step away without joining voice. Keep the state so a
		// later voice join stays listen-only; there is no capture to change yet.
		if (!conn.liveKitRoom) return;
		if (av.away) {
			// A mic still starting counts as open (#4161), and is closed with it.
			const micOpen = av.micOn || chain.starting;
			conn.micBeforeAway = micOpen;
			conn.camBeforeAway = av.camOn;
			// The screen goes with them (#1128). A rider who stepped out is
			// not watching what their machine is showing the call, which is the
			// same argument as the camera's — and one step worse, because a
			// screen keeps disclosing after they walk off (#563).
			//
			// Deliberately NOT restored on return, unlike the mic and camera:
			// those come back to what this tab had live, and a share is a thing
			// the rider pointed at something. Re-publishing a window they left
			// ten minutes ago, without them asking, is how a private tab
			// reaches a call. Coming back offers the button, not the share.
			//
			// Before the mic and camera, and whatever `sharing` says (#3845):
			// in the desktop shell the stop that ran after them failed while
			// the bar said the share was over. With no screen up it does nothing.
			await stopShare();
			// Stepping away is the rider closing the mic, not losing it.
			chain.clearFault();
			if (micOpen) {
				chain.close();
				av.micOn = false;
			}
			setVoice(conn.me, 'muted');
			noteVoice();
			await closeCam();
			return;
		}
		if (conn.micBeforeAway && !av.micOn) {
			await tryOpenMic();
			setVoice(conn.me, av.micOn ? 'live' : 'muted');
			noteVoice();
		}
		if (conn.camBeforeAway && !av.camOn) {
			await openCam();
		}
	}

	return {
		openCam,
		closeCam,
		switchCam,
		flipCam,
		startShare,
		stopShare,
		setShareSound,
		setAway,
		/** The button: whichever of the two the rider is not doing (#1128). */
		toggleShare() {
			return av.sharing ? stopShare() : startShare();
		},
		async toggleCam() {
			if (!conn.liveKitRoom) return;
			if (av.camOn) {
				await closeCam();
				return;
			}
			await openCam();
		},
	};
}
