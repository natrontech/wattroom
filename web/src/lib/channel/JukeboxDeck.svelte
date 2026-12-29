<script lang="ts">
	import FastForward from '@lucide/svelte/icons/fast-forward';
	import Disc3 from '@lucide/svelte/icons/disc-3';
	import ListStart from '@lucide/svelte/icons/list-start';
	import ListX from '@lucide/svelte/icons/list-x';
	import Pause from '@lucide/svelte/icons/pause';
	import Play from '@lucide/svelte/icons/play';
	import Rewind from '@lucide/svelte/icons/rewind';
	import SkipBack from '@lucide/svelte/icons/skip-back';
	import SkipForward from '@lucide/svelte/icons/skip-forward';
	import HeadphoneOff from '@lucide/svelte/icons/headphone-off';
	import Headphones from '@lucide/svelte/icons/headphones';
	import Hourglass from '@lucide/svelte/icons/hourglass';
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import {
		contextMenu,
		MENU_HINT,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';
	import { formatClockLong } from '#lib/format.ts';
	import type {
		JukeboxCommand,
		JukeboxEntry,
		JukeboxState,
	} from '#lib/protocol.ts';
	import {
		deckDuration,
		playerInfo,
	} from '#lib/channel/jukebox-player.svelte.ts';
	import { listening, playOf } from '#lib/channel/listening.svelte.ts';
	import { clampSeek, playheadAt } from '#lib/channel/playhead.ts';
	import { serverNow } from '#lib/server-clock.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { radioNext, radioNow } from '#lib/lounge/radio-now.ts';
	import { radioPickOf } from '#lib/lounge/state.ts';
	import { roadsideShown } from '#lib/channel/RoadsideDeck.svelte';
	import TrackWave from '#lib/channel/TrackWave.svelte';
	import { MUSIC_FADER } from '#lib/sound/fader.ts';
	import { mixer } from '#lib/sound/mixer.svelte.ts';
	import { toasts } from '#lib/toast.svelte.ts';

	// What is ON, and everything that moves it (#114, #1423): the picture the
	// player flies onto, the words, the shared playhead, the transport, and the
	// two decisions that are the rider's own — their volume and sitting out.
	// The queue, the add box and the saved playlists are the section around
	// this (Jukebox.svelte); the player itself is JukeboxDock.

	let {
		jukebox,
		current,
		send,
		riding = false,
	}: {
		jukebox: JukeboxState;
		/** `jukebox.current`, already narrowed: no deck is drawn without one. */
		current: JukeboxEntry;
		send: (command: JukeboxCommand) => void;
		/** A ride is under way: no watt but G2's marks, and riding-size
		 *  targets. The layout stays the desk's (#4347). */
		riding?: boolean;
	} = $props();

	// A playlist on the deck (#615) — an entry is one exactly when it carries
	// tracks, and it walks them without ever leaving its queue slot.
	const setTracks = $derived(current.tracks?.length ?? 0);
	const setPosition = $derived((current.index ?? 0) + 1);

	// ── The transport row (#114): the shared playhead, on server time. ───────
	let nowMs = $state(serverNow());
	$effect(() => {
		// Dead-reckon locally between ticks (docs/SPEC.md) — a 1 Hz readout
		// on a shared playhead looks broken next to the music.
		const timer = setInterval(() => (nowMs = serverNow()), 250);
		return () => clearInterval(timer);
	});
	const duration = $derived(deckDuration(current));
	/** A livestream has no timeline to scrub — the deck rides the edge. */
	const streaming = $derived(playerInfo.live);
	/** Something to seek in: not a livestream, and not house radio. */
	const timeline = $derived(!streaming && !current.radio);
	// House radio (#4713): the deck names the record that plays and its skip
	// is the next record, as in the lounge's Radio panel. A queued song
	// waits for the record's end (#4708), or for "Play the queue now".
	const waiting = $derived(jukebox.queue.length > 0);
	const call = $derived(channelConnection.call);
	const station = $derived(call?.address.crew ?? '');
	const lounge = $derived(call?.live.tick?.lounge);
	const record = $derived(
		current.radio && station
			? radioNow(station, radioPickOf(lounge), lounge?.radioShiftMs ?? 0, nowMs)
			: null,
	);
	// Every skip names the song it was pressed on: when two riders skip the
	// same one, the deck moves on once.
	const skipThis = (action: 'skip' | 'skipPlaylist') =>
		send({ action, entryId: current.id, index: current.index ?? 0 });
	function skip() {
		if (current.radio && station)
			call?.live.room({ lounge: radioNext(station, lounge, serverNow()) });
		else {
			const title = current.title;
			// The last track of a playlist leaves the deck as a song does;
			// earlier ones Back already returns to.
			const leaves = !setTracks || setPosition === setTracks;
			skipThis('skip');
			// Reversible, so at once with an undo (#4714): a skip by mistake
			// used to lose the song.
			if (leaves && !current.radio)
				toasts.push(`Skipped “${title}”.`, {
					undo: () => send({ action: 'restore' }),
				});
		}
	}
	const skipLabel = $derived(
		current.radio
			? 'Next record'
			: setTracks
				? 'Skip to the next track in the playlist'
				: 'Skip to the next track',
	);
	// Beside a roadside deck the rider is on the bike too (#4197): no watt,
	// riding-size targets. The layout stays the desk's.
	const onBike = $derived(riding || roadsideShown());
	const elapsed = $derived(playheadAt(jukebox, nowMs, duration));
	const progress = $derived(
		duration > 0 ? Math.min(100, (elapsed / duration) * 100) : 0,
	);

	function seekTo(pos: number) {
		send({ action: 'seek', positionSec: clampSeek(pos, duration) });
	}

	// Skipping the rest of a playlist is reversible for ~10s (#660, errors.md
	// prefers undo over confirm): the server keeps what it just dropped, and
	// `restore` puts it back exactly where it left off. The toast IS the
	// confirmation — nobody has to answer a dialog before the deck moves on.
	function skipPlaylist() {
		const title = current.playlistTitle;
		skipThis('skipPlaylist');
		toasts.push(`Skipped the rest of “${title}”.`, {
			undo: () => send({ action: 'restore' }),
		});
	}

	// ── Sitting out (#989) ───────────────────────────────────────────────────
	// Yours, not everyone's: the deck's playhead is untouched and nothing is
	// sent. `stepOut` is handed the play and the length THIS client measured,
	// because the server holds an anchor and never a timeline.
	function stepOut(kind: 'skip' | 'stop') {
		listening.stepOut(kind, playOf(current), duration);
	}

	// The deck's own transport, as a menu (#486) — every verb still has its
	// button below. Seek stays out: it needs a position, not a click.
	function deckMenu(): MenuEntry[] {
		const playing = jukebox.playing;
		return [
			{
				label: playing ? 'Pause for everyone' : 'Play for everyone',
				icon: playing ? Pause : Play,
				onSelect: () => send({ action: playing ? 'pause' : 'play' }),
			},
			...(current.radio
				? []
				: [
						{
							label: 'Back',
							icon: SkipBack,
							onSelect: () => send({ action: 'back' }),
						} satisfies MenuEntry,
					]),
			{
				label: current.radio
					? skipLabel
					: setTracks
						? 'Skip this track'
						: 'Skip',
				icon: SkipForward,
				onSelect: skip,
			},
			...(current.radio && waiting
				? [
						{
							label: 'Play the queue now',
							icon: ListStart,
							onSelect: () => skipThis('skip'),
						} satisfies MenuEntry,
					]
				: []),
			...(setTracks
				? [
						{
							label: 'Skip the whole playlist',
							icon: ListX,
							onSelect: skipPlaylist,
						} satisfies MenuEntry,
					]
				: []),
			// Below the separator, everything is yours alone — "for me" and
			// "for everyone" are never adjacent (#989).
			'separator',
			...(listening.out
				? [
						{
							label: 'Rejoin the music',
							icon: Headphones,
							onSelect: () => listening.rejoin(),
						} satisfies MenuEntry,
					]
				: [
						{
							label: 'Skip this one for me',
							icon: Hourglass,
							onSelect: () => stepOut('skip'),
						} satisfies MenuEntry,
						{
							label: 'Stop the music for me',
							icon: HeadphoneOff,
							onSelect: () => stepOut('stop'),
						} satisfies MenuEntry,
					]),
		];
	}
</script>

<!-- Now playing, as a deck rather than a row: the art at the column's
     width, the title under it, the playhead under that, the transport
     under that. One thing per line reads at arm's length; a thumbnail
     beside a truncated title and four identical grey buttons did not. -->
<div class="flex min-w-0 flex-col gap-2.5" {@attach contextMenu(deckMenu)}>
	{#if current.trackId}
		<!-- A library track has no player to seat (#267): RMF's tile
		     rules bind only while a YouTube entry plays, so this one is
		     heard and not seen. Its waveform takes the seat instead
		     (#1425), at the same height, so the column does not jump
		     between sources. -->
		<div
			class="bg-surface w-full overflow-hidden rounded-lg px-2 py-6"
			style="height: clamp(200px, 24vh, 240px)"
		>
			<TrackWave trackId={current.trackId} progress={progress / 100} />
		</div>
	{:else if current.radio}
		<!-- House radio (ADR-0094) is made on each machine: no player and
		     no file. Its mark is a strip, not a seat: nothing is drawn in
		     it, and a seat's height pushed the queue off the panel. -->
		<div
			class="bg-surface text-muted grid h-14 w-full place-items-center rounded-lg"
		>
			<Disc3 size={24} />
		</div>
	{/if}
	<!-- A YouTube track draws no picture here (#4347): this deck only ever
	     opens in the now bar's pop-up, which counts as covering, so the
	     player never flew into the hole it used to leave. It sits in its
	     corner just below the pop-up instead, and the hole was a thumbnail
	     of it that pushed the transport off a 720 px window mid-ride. -->
	<!-- The hint sits on the words, never over the player (RMF). -->
	<div class="min-w-0" title={MENU_HINT}>
		{#if setTracks}
			<!-- Where the deck is inside the set, before the track's own
			     name: the playlist is the thing that is on. -->
			<div class="mb-1 min-w-0">
				<p class="text-muted flex items-baseline gap-1.5 text-xs">
					<span class="truncate">{current.playlistTitle}</span>
					<span class="num shrink-0">{setPosition}/{setTracks}</span>
				</p>
				<span class="bg-muted/20 mt-1 block h-0.5 rounded-full">
					<span
						class="bg-neon block h-full rounded-full"
						style="width: {(setPosition / setTracks) * 100}%"
					></span>
				</span>
			</div>
		{/if}
		<p
			class="truncate text-base leading-tight font-semibold"
			title={record?.title ?? current.title}
		>
			{record?.title ?? current.title}
		</p>
		<p class="text-muted mt-0.5 truncate text-[13px]">
			{#if record}
				{record.by} · house radio
			{:else}
				{setTracks
					? 'Playlist queued by'
					: current.radio
						? 'Switched on by'
						: 'Queued by'}
				{current.addedBy}
			{/if}
		</p>
	</div>
	{@render controls()}
</div>

{#snippet controls()}
	{#if streaming}
		<!-- The watt on the dot, the words in ink (#1965): the accent is
		     a graphic at 3:1, not 10 px text. -->
		<p class="text-muted flex items-center gap-1.5 text-[13px]">
			<span
				class="h-1.5 w-1.5 rounded-full {onBike
					? 'bg-neon'
					: 'bg-watt glow-stroke'}"
				aria-hidden="true"
			></span>
			Live stream
		</p>
	{:else if !current.radio}
		<div class="group min-w-0">
			<button
				onclick={(e) => {
					if (duration <= 0) return;
					const box = e.currentTarget.getBoundingClientRect();
					seekTo(((e.clientX - box.left) / box.width) * duration);
				}}
				class="block w-full cursor-pointer {onBike ? 'py-2.5' : 'py-1.5'}"
				aria-label="seek the shared playhead"
			>
				<span class="bg-muted/20 block h-1.5 w-full rounded-full">
					<span
						class="relative block h-full rounded-full transition-[width] duration-(--dur-base) {onBike
							? 'bg-neon'
							: 'bg-watt'}"
						style="width: {progress}%"
					>
						<span
							class="absolute top-1/2 -right-1.5 h-3 w-3 -translate-y-1/2 rounded-full opacity-0 transition-opacity group-hover:opacity-100 {onBike
								? 'bg-neon'
								: 'bg-watt glow-stroke'}"
						></span>
					</span>
				</span>
			</button>
			<div class="text-muted num flex justify-between text-xs">
				<span>{formatClockLong(elapsed)}</span>
				<span>{duration > 0 ? formatClockLong(duration) : '–:––'}</span>
			</div>
		</div>
	{/if}

	<!-- Mid-ride transport: big targets, no precision gestures. Play is the
	     one filled control; the rest are quiet. Every button commands the
	     ROOM — the deck is shared. -->
	<div class="flex min-w-0 flex-wrap items-center justify-center gap-1">
		<!-- House radio has no timeline (ADR-0094): each machine plays it
		     off the clock, so there is nothing to start over or wind. -->
		{#if !current.radio}
			<button
				onclick={() => send({ action: 'back' })}
				class="text-muted hover:text-ink icon-btn"
				aria-label={setTracks
					? 'start this track over, or step back through the playlist'
					: 'start this track over'}
				title={setTracks
					? 'Start this track over, or step back through the playlist'
					: 'Start this track over, for everyone'}
			>
				<SkipBack size={17} />
			</button>
		{/if}
		{#if timeline}
			<button
				onclick={() => seekTo(elapsed - 30)}
				class="text-muted hover:text-ink icon-btn"
				aria-label="back 30 seconds"
				title="Back 30 seconds, for everyone"
			>
				<Rewind size={17} />
			</button>
		{/if}
		<button
			onclick={() => send({ action: jukebox.playing ? 'pause' : 'play' })}
			class="bg-ink text-paper hover:bg-ink/90 icon-btn icon-btn-lg"
			aria-label={jukebox.playing ? 'pause for everyone' : 'play for everyone'}
			title={jukebox.playing ? 'Pause for everyone' : 'Play for everyone'}
		>
			{#if jukebox.playing}<Pause size={18} />{:else}<Play
					size={18}
					class="translate-x-px"
				/>{/if}
		</button>
		{#if timeline}
			<button
				onclick={() => seekTo(elapsed + 30)}
				class="text-muted hover:text-ink icon-btn"
				aria-label="forward 30 seconds"
				title="Forward 30 seconds, for everyone"
			>
				<FastForward size={17} />
			</button>
		{/if}
		<button
			onclick={skip}
			class="text-muted hover:text-ink icon-btn"
			aria-label={skipLabel.toLowerCase()}
			title="{skipLabel}, for everyone"
		>
			<SkipForward size={17} />
		</button>
		{#if current.radio && waiting}
			<button
				onclick={() => skipThis('skip')}
				class="btn btn-secondary btn-xs min-h-10"
				title="Play what is up next now, for everyone"
			>
				<ListStart size={14} /> Play the queue now
			</button>
		{/if}
		{#if setTracks}
			<!-- The escape hatch that makes a long playlist safe to queue:
			     drop the rest of it and move the deck on. Only rendered
			     when there is a playlist to leave (ux.md). -->
			<button
				onclick={skipPlaylist}
				class="text-muted hover:text-ink icon-btn"
				aria-label="skip the whole playlist"
				title="Skip the whole playlist, for everyone"
			>
				<ListX size={17} />
			</button>
		{/if}
	</div>

	<!-- The one fader everybody reaches for, where the music is (#874) —
	     it used to be behind the Sound panel. Every button above it
	     commands everyone's deck; this one is your ears only, and says so. -->
	<label class="flex min-w-0 items-center gap-2">
		<Volume2 size={13} class="text-muted shrink-0" />
		<input
			type="range"
			{...MUSIC_FADER}
			value={mixer.music}
			oninput={(e) => mixer.setMusic(Number(e.currentTarget.value))}
			class="min-w-0 flex-1"
			aria-label="music volume, yours only — {mixer.music}%"
			title="music volume — yours only, {mixer.music}%"
		/>
		<span class="text-muted num w-10 shrink-0 text-right text-xs">
			{mixer.music}%
		</span>
	</label>

	<!-- Still your ears, one line down: sitting out is a local decision
	     about a local player (#989, ADR-0018), so it belongs under the
	     fader and nowhere near the transport above it. Icons at the
	     transport's own size (#1423): two lines of text were the
	     smallest targets in the column, on the one row that is only
	     ever pressed mid-ride. Both verbs stay visible — the menu is
	     never the only way (ux.md). -->
	<div class="flex min-w-0 items-center justify-end gap-1 text-[13px]">
		{#if listening.out}
			<span class="text-muted min-w-0 flex-1 truncate">
				{listening.mode === 'skip'
					? 'Back on the next track'
					: 'Everyone else is listening'}
			</span>
			<button
				onclick={() => listening.rejoin()}
				class="text-ink icon-btn"
				aria-label="rejoin the music"
				title="Rejoin — back in with everyone, from wherever it has got to"
			>
				<Headphones size={17} />
			</button>
		{:else}
			<span class="text-muted min-w-0 flex-1 truncate">For you only</span>
			<button
				onclick={() => stepOut('skip')}
				class="text-muted hover:text-ink icon-btn"
				aria-label="skip this one for me"
				title="Skip for me — back automatically on the next track"
			>
				<Hourglass size={17} />
			</button>
			<button
				onclick={() => stepOut('stop')}
				class="text-muted hover:text-ink icon-btn"
				aria-label="stop the music for me"
				title="Stop for me — it keeps playing for everyone else"
			>
				<HeadphoneOff size={17} />
			</button>
		{/if}
	</div>
{/snippet}
