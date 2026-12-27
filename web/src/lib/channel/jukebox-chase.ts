import type { JukeboxState } from '#lib/protocol.ts';
import { playerInfo } from '#lib/channel/jukebox-player.svelte.ts';
import {
	listening,
	playerAction,
	playOf,
} from '#lib/channel/listening.svelte.ts';
import { chase, pausedChase, playheadAt } from '#lib/channel/playhead.ts';
import { serverNow } from '#lib/server-clock.ts';
import {
	BUFFERING,
	ENDED,
	PAUSED,
	PLAYING,
	UNSTARTED,
	type YTPlayer,
} from '#lib/channel/youtube-api.ts';
import { mixer } from '#lib/sound/mixer.svelte.ts';

/**
 * Keeping ONE client's embed on the shared playhead (#286, docs/SPEC.md sync
 * tolerances). `playhead.ts` decides what a drift is worth — a seek, a rate
 * nudge, or nothing; this drives the player through those decisions and owns
 * the state they need: what is loaded, against which anchor, whether it is a
 * livestream, and how long a correction is left to settle.
 *
 * It runs on its own 250 ms timer rather than on the 1 Hz tick, on SERVER
 * time: a stalled tick used to freeze the correction, and the rider's own
 * wall clock used to define the target it chased.
 *
 * Not an effect, and deliberately outside the effect graph (#494): every read
 * in here — the tick, the mixer, who is listening — would otherwise become a
 * dependency of the component that hosts the player, and re-run a quarter of
 * a second's worth of player calls whenever any of them moved.
 */

/** What an "ended" is reported against: the hub takes the first per (video, anchor). */
export type Play = { videoId: string; anchorMs: number };

/** A seek reads back stale while it buffers; measuring through one turned a correction into a storm. */
const SETTLE_MS = 1_200;

/** Autoplay refused: no gesture behind the tab, so nothing starts and the rider has nothing to press. */
const REFUSED_MS = 2_000;

/** A reported end moves the deck within a tick or two; past this the report was lost, and is sent once more. */
const RETRY_MS = 3_000;

/** 'unplayable' is the end of a video nobody could play (#2834): a skip, not a play. */
export type EndKind = 'ended' | 'unplayable';

/** What the chase needs from the client that hosts the player. */
export interface ChaseHost {
	/** The embed, once it is built and ready; null before that and after teardown. */
	player(): YTPlayer | null;
	/**
	 * The deck this tick, or null when there is nothing to chase — a
	 * reconnect, or a voice channel with no jukebox state yet.
	 */
	deck(): JukeboxState | null;
	/**
	 * Whether this client is not drawing the player at all (something else is
	 * fullscreen, #395). It pauses rather than chases: RMF wants the player
	 * visible while media plays, and a fixed dock outside the fullscreen
	 * element is not rendered.
	 */
	hidden(): boolean;
	/** The loaded play is over, as far as this client can tell — report it to the server. */
	ended(play: Play, kind: EndKind): void;
	/** A video was just cued or loaded: per-video player settings need re-applying. */
	loaded(): void;
}

export interface JukeboxChase {
	/** One correction. On the timer, and again whenever something makes the answer stale. */
	tick(): void;
	/** The player says the loaded play is over. Reported once, against the anchor it was playing — never the newest one. */
	over(kind?: EndKind): void;
	/** A play was just asked for by hand; start the autoplay-refusal watchdog. */
	wantPlay(): void;
	/** The iframe is going away: forget what was loaded and stop claiming to know a duration. */
	reset(): void;
}

export function createJukeboxChase(host: ChaseHost): JukeboxChase {
	let loadedVideo: string | null = null;
	/** Whose play it is (`playOf`): the same video queued again is a new one. */
	let loadedPlay: string | null = null;
	/** The deck's anchor as last followed. A resume, a jump and Back move it under the play that is loaded. */
	let loadedAnchor = 0;
	/** The end this play already reported against that anchor, and when. */
	let reported: { kind: EndKind; at: number; again: boolean } | null = null;
	/** A livestream has no shared playhead to chase — everyone rides the edge. */
	let streaming = false;
	let settleUntil = 0;
	let wantedPlayAt = 0;

	function forget(): void {
		loadedVideo = null;
		loadedPlay = null;
		reported = null;
		streaming = false;
		playerInfo.duration = 0;
		playerInfo.live = false;
		playerInfo.drift = 0;
		playerInfo.blocked = false;
	}

	function unload(player: YTPlayer): void {
		player.stopVideo?.();
		forget();
	}

	function report(kind: EndKind): void {
		if (!loadedVideo || reported) return;
		reported = { kind, at: performance.now(), again: false };
		host.ended({ videoId: loadedVideo, anchorMs: loadedAnchor }, kind);
	}

	function load(
		player: YTPlayer,
		videoId: string,
		at: number,
		playing: boolean,
	): void {
		loadedVideo = videoId;
		streaming = false;
		playerInfo.live = false;
		playerInfo.drift = 0;
		settleUntil = performance.now() + SETTLE_MS;
		// A rate left at 1.25 by an older client (or the rider's own menu)
		// outlives the video it was set on.
		player.setPlaybackRate?.(1);
		// cue, not load, while the deck is paused: loadVideoById autoplays, so
		// joining a paused deck used to blast a second of audio at everyone.
		if (playing) {
			player.loadVideoById?.(videoId, at);
			wantedPlayAt = performance.now();
		} else {
			player.cueVideoById?.(videoId, at);
			wantedPlayAt = 0;
		}
		host.loaded();
	}

	function tick(): void {
		const player = host.player();
		if (!player) return;
		if (host.hidden()) {
			if (player.getPlayerState?.() === PLAYING) player.pauseVideo?.();
			return;
		}
		const deck = host.deck();
		if (!deck) {
			// No ticks, nothing to chase: a nudge left running through a
			// reconnect walks the player away from the deck it will rejoin.
			player.setPlaybackRate?.(1);
			// The report may have gone down with the socket: once more after it.
			if (reported) reported.again = false;
			return;
		}

		// ── Sitting out (#989) ───────────────────────────────────────────────
		// A second local reason to take this client out while the deck plays
		// on — the same shape as `hidden()` above, except the player UNLOADS
		// rather than pausing: a rider who is not listening should not be
		// streaming. Away (#875) routes through the same door, so coming back
		// rejoins by itself.
		const action = playerAction(listening.out || mixer.muted, !!loadedVideo);
		if (action !== 'chase') {
			if (action === 'unload') unload(player);
			// Only clients know how long a track is, so the length dies with
			// the player: keep it for the play we measured and admit to
			// knowing nothing about the next one.
			playerInfo.duration = listening.durationOf(playOf(deck.current));
			return;
		}

		// A pool track belongs to AudioDeck (#267), house radio to
		// HouseRadioDeck (ADR-0094): neither carries a video id, and
		// loading "" makes the iframe raise an unplayable-video error, which
		// the dock then answers by SKIPPING the entry. Everyone's track would
		// be skipped by the one player that cannot play it.
		if (!deck.current?.videoId) {
			if (loadedVideo) unload(player);
			return;
		}

		const target = playheadAt(deck, serverNow());
		const play = playOf(deck.current);
		const moved = loadedAnchor !== deck.anchorMs;
		loadedAnchor = deck.anchorMs;
		if (moved) reported = null;
		const state = player.getPlayerState?.() ?? UNSTARTED;
		// The same play on a new anchor was resumed, jumped or started over: a
		// seek further down, because loading it again is a black player and a
		// gap in the song for everyone. Only a player holding a picture can be
		// seeked quietly: YouTube starts any other one on a seek, so a video
		// that never ran, or ran out under a paused deck, is loaded instead.
		const seekable =
			state === PLAYING ||
			state === PAUSED ||
			state === BUFFERING ||
			(state === ENDED && deck.playing);
		if (loadedPlay !== play || (moved && !seekable)) {
			loadedPlay = play;
			reported = null;
			load(player, deck.current.videoId, target, deck.playing);
			return;
		}

		// A livestream has no fixed timeline: the deck's anchor walks off into
		// the DVR window and the drift chase seeks on every tick, which is what
		// made pasted live links unplayable. Ride the edge instead.
		if (!streaming && player.getVideoData?.()?.isLive) {
			streaming = true;
			playerInfo.live = true;
			player.seekTo?.(player.getDuration?.() ?? 0, true);
		}
		playerInfo.duration = streaming ? 0 : player.getDuration?.() || 0;

		// Over and said so: nothing to chase until the deck moves.
		if (reported && deck.playing) {
			if (!reported.again && performance.now() - reported.at >= RETRY_MS) {
				reported.again = true;
				host.ended(
					{ videoId: deck.current.videoId, anchorMs: loadedAnchor },
					reported.kind,
				);
			}
			return;
		}

		// Only clients know how long a track is — the server holds an anchor,
		// not a timeline. A deck left playing to an empty channel runs its
		// playhead off the end, and the next rider to arrive inherits a
		// position no player can reach: it lands past the end, restarts, gets
		// seeked past the end again, forever. Whoever notices says the track
		// is over, exactly as if it had ended in front of them.
		if (
			deck.playing &&
			playerInfo.duration > 0 &&
			target >= playerInfo.duration
		) {
			report('ended');
			return;
		}

		if (!deck.playing) {
			if (state === PLAYING || state === BUFFERING) player.pauseVideo?.();
			playerInfo.drift = 0;
			playerInfo.blocked = false;
			// A scrub while paused moves the server's anchor but not this
			// player: nothing else re-seeks a stopped deck, so the chase has
			// to (#647) — otherwise the rider sees the bar and clock jump
			// while the picture holds the old frame.
			if (
				!streaming &&
				performance.now() >= settleUntil &&
				state !== BUFFERING
			) {
				const at = player.getCurrentTime?.() ?? 0;
				const next = pausedChase(target, at);
				if (next?.do === 'seek') {
					player.seekTo?.(next.to, true);
					settleUntil = performance.now() + SETTLE_MS;
				}
			}
			return;
		}
		if (moved) {
			player.setPlaybackRate?.(1);
			player.seekTo?.(streaming ? (player.getDuration?.() ?? 0) : target, true);
			player.playVideo?.();
			playerInfo.drift = 0;
			settleUntil = performance.now() + SETTLE_MS;
			wantedPlayAt = performance.now();
			return;
		}
		if (state === PAUSED || state === UNSTARTED) {
			player.playVideo?.();
			if (!wantedPlayAt) wantedPlayAt = performance.now();
		}
		// Autoplay policy: a browser with no gesture behind it refuses to
		// start, and the rider then hears nothing with nothing to press.
		if (
			wantedPlayAt &&
			state !== PLAYING &&
			state !== BUFFERING &&
			performance.now() - wantedPlayAt > REFUSED_MS
		)
			playerInfo.blocked = true;

		// A seek lands asynchronously and reads back stale while it buffers —
		// measuring through it is what turned one correction into a storm. The
		// rate is left alone through the settle: a nudge is harmless, and
		// resetting it here would undo the correction mid-flight.
		if (streaming || performance.now() < settleUntil || state === BUFFERING)
			return;

		const at = player.getCurrentTime?.() ?? 0;
		playerInfo.drift = at - target;
		const next = chase(target, at, false);
		if (next.do === 'seek') {
			// allowSeekAhead: the target is usually outside the buffer.
			player.setPlaybackRate?.(1);
			player.seekTo?.(next.to, true);
			settleUntil = performance.now() + SETTLE_MS;
		} else if (player.getPlaybackRate?.() !== next.rate) {
			// Sub-second drift closes on the rate instead of a stutter. An
			// embed that rounds the request away just drifts on until the
			// seek tier catches it — no worse than not asking.
			player.setPlaybackRate?.(next.rate);
		}
	}

	return {
		tick,
		over(kind = 'ended'): void {
			// An end that lands right after a seek belongs to where the player
			// was before it, and must not end the song somebody just wound
			// back. A real one is still caught by the playhead in tick().
			if (
				kind === 'ended' &&
				playerInfo.duration > 0 &&
				performance.now() < settleUntil
			)
				return;
			report(kind);
		},
		wantPlay(): void {
			wantedPlayAt = performance.now();
		},
		reset: forget,
	};
}
