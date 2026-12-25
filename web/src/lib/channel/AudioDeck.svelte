<script lang="ts">
	import { audioSrc } from '#lib/music/pool.ts';
	// A pool track on the deck (#267, ADR-0015): an <audio> element chasing the
	// same anchor the YouTube player chases, so one queue plays from two
	// sources without the shared clock knowing the difference.
	//
	// Its own component rather than a branch inside JukeboxDock: that file is
	// 576 lines of iframe lifecycle — buffering states, livestreams, blocked
	// autoplay, RMF geometry — and none of it applies here. Two players, one
	// anchor, switched by what is on the deck. `<audio>` needs no geometry at
	// all, which is the point: **RMF's tile rules bind only while a YouTube
	// entry plays** (WATTROOM.md), so a pool track is allowed to be heard and
	// not seen.
	//
	// Drift is corrected by assignment — `currentTime = target`. The seek-first
	// machinery in playhead.ts exists because an iframe seek lands on a
	// keyframe and reads back stale; a media element seeks where you tell it.
	import { mixer } from '#lib/sound/mixer.svelte.ts';
	import { onDuck } from '#lib/sound/duck.ts';
	import { release, setLevel } from '#lib/sound/media-level.ts';
	import { playheadAt } from '#lib/channel/playhead.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { serverNow } from '#lib/server-clock.ts';
	import { listening, playOf } from '#lib/channel/listening.svelte.ts';
	import {
		deckDuration,
		playerInfo,
	} from '#lib/channel/jukebox-player.svelte.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { trackFailure } from '#lib/channel/playback-failure.ts';

	/** Past this, assign rather than let it ride. SPEC's in-sync bar is 0.6 s. */
	const DRIFT_SEC = 0.6;

	const conn = $derived(channelConnection.current);
	const deck = $derived(conn?.live.tick?.jukebox);
	const track = $derived(deck?.current?.trackId ?? '');

	let audio = $state<HTMLAudioElement | null>(null);
	let loaded = $state('');
	let loadedAnchor = 0;
	// A rider sitting out, or away, hears none of it: unload rather than
	// pause, so nothing streams to an empty chair.
	const silent = $derived(listening.out || mixer.muted);

	// Volume rides the mixer's music fader and the same duck every other
	// music source obeys — <audio> takes 0–1 where the iframe takes 0–100.
	$effect(() => {
		const el = audio;
		if (!el) return;
		const ceiling = silent ? 0 : mixer.music / 100;
		const depth = mixer.duck;
		return onDuck(({ down }) => setLevel(el, down ? ceiling * depth : ceiling));
	});
	$effect(() => {
		const el = audio;
		if (el) return () => release(el);
	});

	// Chase on the tick: a media element needs no 250 ms timer of its own,
	// because assignment lands where it is told rather than on a keyframe.
	$effect(() => {
		const el = audio;
		const now = deck;
		if (!el || !now?.current?.trackId) {
			// The deck left the pool track, or this rider sat out: the seek bar
			// must not keep the length of a track that is no longer on it.
			if (loaded) {
				loaded = '';
				playerInfo.duration = 0;
				playerInfo.drift = 0;
			}
			return;
		}

		// A repeat of the same track arrives with a new anchor — a new play,
		// not the one already loaded.
		if (loaded !== now.current.trackId || loadedAnchor !== now.anchorMs) {
			// A different file: its length arrives with its metadata, and until
			// then the bar must not keep drawing the last track's. A repeat of
			// the same file reloads nothing, so its length simply stands.
			if (loaded !== now.current.trackId) playerInfo.duration = 0;
			loaded = now.current.trackId;
			loadedAnchor = now.anchorMs;
			el.currentTime = playheadAt(now, serverNow());
		}

		if (!now.playing) {
			if (!el.paused) el.pause();
			playerInfo.drift = 0;
			// A scrub while paused moves the anchor and nothing else re-seeks
			// a stopped deck (#647).
			const target = playheadAt(now, serverNow());
			if (Math.abs(el.currentTime - target) > DRIFT_SEC)
				el.currentTime = target;
			return;
		}

		const target = playheadAt(now, serverNow());
		playerInfo.drift = el.currentTime - target;
		// Only clients know how long a track is — the server holds an anchor,
		// not a timeline. A deck left playing to a channel where nobody can
		// actually hear it runs its playhead off the end forever, because
		// `ended` fires on playback and playback never happened. Whoever
		// notices says the track is over, exactly as the YouTube path does.
		// The element's length once it has one; the server's (#1509) until
		// then, so a rider whose element never loaded still ends the track.
		const length =
			Number.isFinite(el.duration) && el.duration > 0
				? el.duration
				: deckDuration(now.current);
		if (length > 0 && target >= length) {
			reportEnded();
			return;
		}
		if (Math.abs(el.currentTime - target) > DRIFT_SEC) el.currentTime = target;
		// Autoplay can be refused before the rider has clicked anything; the
		// page's existing unblock path (#1062) is what recovers it, so this
		// simply does not throw.
		if (el.paused) void el.play().catch(() => {});
	});

	// Every client reports the end and the hub takes the first (#286): the
	// anchor match is what makes N reports advance the queue exactly once.
	// 'unplayable' is a track nobody could play (#2834): a skip, not a play.
	function reportEnded(action: 'ended' | 'unplayable' = 'ended') {
		const now = deck;
		if (!now?.current) return;
		conn?.live.jukebox({
			action,
			trackId: now.current.trackId,
			anchorMs: now.anchorMs,
		});
	}

	// The length is the element's to report — the server holds an anchor, not
	// a timeline — and the seek bar and the rail draw against it. Only the
	// YouTube dock used to say, so a pool track showed no progress (#1141).
	function measured() {
		const seconds = audio?.duration ?? 0;
		playerInfo.duration = Number.isFinite(seconds) ? seconds : 0;
	}

	// A track the server no longer has — deleted from the pool while it was on
	// the deck (#1132) — 404s, and the element fires `error` in place of
	// `ended`: nothing would ever say the play was over, and the whole
	// channel sat on it. Same answer the dock gives an unplayable video: say
	// so, and report the end — the anchor makes every rider's report but the
	// first an echo.
	async function failed() {
		const title = deck?.current?.title ?? 'That track';
		const on = playOf(deck?.current);
		const el = audio;
		// Gone for everyone, or this browser's own trouble (#1896)? One HEAD
		// says which; a network that cannot even answer is the latter.
		const status = await fetch(audioSrc(track), { method: 'HEAD' })
			.then((res) => res.status)
			.catch(() => 0);
		// The answer is about the song that failed: by now the deck may be on
		// the next one, which plays fine (#4735).
		const answer = trackFailure(
			status,
			on !== null && playOf(deck?.current) === on,
			audio === el,
		);
		if (!deck) return; // left the channel meanwhile
		if (answer.gone) {
			toasts.push(`“${title}” could not be played here — skipped.`);
			if (answer.act) reportEnded('unplayable');
			return;
		}
		if (!answer.act) return;
		toasts.push(
			`“${title}” could not be played here — it plays on for everyone else; you are back in on the next track.`,
		);
		listening.stepOut('skip', on, el?.duration ?? 0);
	}
</script>

{#if track && !silent}
	<!-- No controls and nothing to look at: the deck's own UI owns the
	     transport, and this element exists to make a sound. -->
	<audio
		bind:this={audio}
		src={audioSrc(track)}
		preload="auto"
		onended={() => reportEnded()}
		onerror={failed}
		ondurationchange={measured}
	></audio>
{/if}
