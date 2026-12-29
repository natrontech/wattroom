<script lang="ts">
	import { untrack } from 'svelte';
	import type { PlaceAddress } from '#lib/channel/address.ts';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ListMusic from '@lucide/svelte/icons/list-music';
	import Music from '@lucide/svelte/icons/music';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import X from '@lucide/svelte/icons/x';
	import { contextMenu, type MenuEntry } from '#lib/context-menu.svelte.ts';
	import { recreatePlaylist } from '#lib/channel/save-to-playlist.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { confirm } from '#lib/confirm.svelte.ts';
	import { fetchCrewChannels } from '#lib/channels.ts';
	import { deleteQuestion, playingIn } from '#lib/channel/playlist-autoplay.ts';
	import type { JukeboxCommand } from '#lib/protocol.ts';
	import { thumbnailFor } from '#lib/channel/jukebox-add.ts';
	import JukeboxAdd from '#lib/channel/JukeboxAdd.svelte';
	import {
		commandFromSavedTrack,
		queueSavedPlaylist,
		type SavedPlaylist,
		type SavedTrack,
		type createPlaylistStore,
	} from '#lib/channel/playlists.svelte.ts';

	// One saved playlist (#627): the row folds open onto its own tracks, add
	// and delete live here. Adding is the jukebox's own add box (#1426) —
	// search your library or paste a link — pointed at the playlist instead of
	// the deck. Reorder is #1428.
	let {
		playlist,
		store,
		address,
		canManage,
	}: {
		playlist: SavedPlaylist;
		store: ReturnType<typeof createPlaylistStore>;
		/** The voice channel to queue into — the one the panel is open in.
		 *  Absent on the Music page with no channel open (#1460): nothing to
		 *  queue into, so the verb is not drawn. */
		address?: PlaceAddress | null;
		/** Rename, delete and remove-a-track: the crew's owner's and admins' on
		 * a crew playlist (#771), always yours on a personal one. */
		canManage: boolean;
	} = $props();

	let open = $state(false);
	let tracks = $state<SavedTrack[] | null>(null);
	let loadError = $state<string | null>(null);
	let renaming = $state(false);
	let name = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);

	// Follows the server's name unless the rider is actively typing one in —
	// a refresh mid-edit (another tab renamed it) must not clobber a keystroke.
	$effect(() => {
		if (!renaming) name = playlist.name;
	});

	let asked = 0;
	async function load() {
		const mine = ++asked;
		loadError = null;
		const res = await store.detail(playlist.id);
		if (mine !== asked) return; // a newer read is on its way
		if (res.ok) tracks = res.data?.tracks ?? [];
		else loadError = res.error.message;
	}

	// Read when the row opens, and again when the count moves under it: a
	// track is saved into this playlist from the library's rows and the deck
	// too, not only from here.
	const count = $derived(playlist.trackCount);
	$effect(() => {
		void count;
		if (open) void untrack(load);
	});

	async function addTrack(command: JukeboxCommand) {
		error = null;
		const res = await store.addTrack(playlist.id, command);
		if (!res.ok) {
			error = res.error.message;
			return;
		}
		await load();
	}

	// Reorder (#1428) lives in the track's menu, like the queue's own moves
	// (#661): the row is too narrow for arrows beside a readable title.
	async function moveTrack(trackId: string, index: number) {
		const message = await store.moveTrack(playlist.id, trackId, index);
		if (message) {
			error = message;
			return;
		}
		await load();
	}

	function trackMenu(track: SavedTrack, i: number): MenuEntry[] {
		const entries: MenuEntry[] = [];
		const last = (tracks?.length ?? 0) - 1;
		if (i > 0)
			entries.push({
				label: 'Move up',
				icon: ArrowUp,
				onSelect: () => void moveTrack(track.id, i - 1),
			});
		if (i < last)
			entries.push({
				label: 'Move down',
				icon: ArrowDown,
				onSelect: () => void moveTrack(track.id, i + 1),
			});
		if (canManage)
			entries.push('separator', {
				label: 'Remove',
				icon: Trash2,
				onSelect: () => void removeTrack(track, i),
				danger: true,
			});
		return entries;
	}

	// Undo over confirm (errors.md), the way the deck offers it for these same
	// two verbs (Jukebox.svelte): the removal happens at once and the toast
	// hands back the way in. Nothing here can un-delete server-side, so an
	// undo re-posts what its snapshot holds — see recreatePlaylist() for what
	// a re-created playlist cannot bring with it.
	async function removeTrack(track: SavedTrack, index: number) {
		const snapshot = $state.snapshot(track) as SavedTrack;
		const message = await store.removeTrack(playlist.id, track.id);
		if (message) {
			error = message;
			return;
		}
		await load();
		toasts.push(`Removed “${snapshot.playlistTitle ?? snapshot.title}”.`, {
			undo: () => void readdTrack(snapshot, index),
		});
	}

	async function readdTrack(track: SavedTrack, index: number) {
		const res = await store.addTrack(playlist.id, commandFromSavedTrack(track));
		if (!res.ok) {
			toasts.push(res.error.message, { tone: 'error' });
			return;
		}
		// It lands at the end; the reorder (#1428) puts it back where it was.
		// A refused move leaves it last, which the reloaded list then shows.
		if (res.data?.id) await store.moveTrack(playlist.id, res.data.id, index);
		await load();
	}

	async function saveName() {
		const trimmed = name.trim();
		renaming = false;
		if (!trimmed || trimmed === playlist.name) {
			name = playlist.name;
			return;
		}
		const res = await store.rename(playlist.id, trimmed);
		if (!res.ok) {
			error = res.error.message;
			name = playlist.name;
		}
	}

	async function remove() {
		const name = playlist.name;
		// A voice channel's autoplay loses it for everyone, and the undo below
		// cannot point the channel back at a re-created playlist (#2884): ask
		// first, naming the channel. Otherwise undo over confirm, as before.
		const playing = await playingChannels();
		if (playing.length > 0 && !(await confirm(deleteQuestion(name, playing))))
			return;
		// Read now, whatever this row last showed: the undo puts back what the
		// delete took, so a playlist that cannot be read is not deleted.
		const saved = await store.detail(playlist.id);
		if (!saved.ok) {
			error = saved.error.message;
			return;
		}
		const message = await store.remove(playlist.id);
		if (message) {
			error = message;
			return;
		}
		toasts.push(`Deleted “${name}”.`, {
			undo: () => void recreatePlaylist(store, name, saved.data?.tracks ?? []),
		});
	}

	/** The voice channels whose autoplay plays this playlist — a crew's only. */
	async function playingChannels(): Promise<string[]> {
		if (!store.crew) return [];
		const res = await fetchCrewChannels(store.crew);
		return res.ok ? playingIn(res.data?.channels ?? [], playlist.id) : [];
	}

	async function queue() {
		if (!address) return;
		busy = true;
		const res = await queueSavedPlaylist(address, playlist.id);
		busy = false;
		if (!res.ok) {
			error = res.error.message;
			return;
		}
		toasts.push(
			res.data?.queued
				? `Queued ${res.data.queued} track${res.data.queued === 1 ? '' : 's'}.`
				: 'The queue is full.',
		);
	}

	function menu(): MenuEntry[] {
		const entries: MenuEntry[] = address
			? [
					{
						label: `Queue into ${address.name}`,
						icon: ListMusic,
						onSelect: () => void queue(),
					},
				]
			: [];
		if (!canManage) return entries;
		entries.push({
			label: 'Rename',
			icon: Pencil,
			onSelect: () => (renaming = true),
		});
		entries.push('separator', {
			label: 'Delete',
			icon: Trash2,
			onSelect: () => void remove(),
			danger: true,
		});
		return entries;
	}
</script>

<!-- A row, not a card (#1423): the queue's rows above it have no border, and
     a bordered box per playlist was the one thing in the column drawn as an
     object of its own. Same left edge as the queue rows. -->
<li class="min-w-0" {@attach contextMenu(menu)}>
	<div class="flex min-w-0 items-center gap-2 py-1">
		<button
			onclick={() => (open = !open)}
			aria-expanded={open}
			aria-label={open ? 'hide tracks' : 'show tracks'}
			class="text-muted hover:text-ink grid h-9 w-6 shrink-0 place-items-center"
		>
			{#if open}<ChevronUp size={14} />{:else}<ChevronDown size={14} />{/if}
		</button>
		<div class="min-w-0 flex-1">
			{#if renaming}
				<!-- svelte-ignore a11y_autofocus -->
				<input
					bind:value={name}
					onblur={saveName}
					onkeydown={(e) => e.key === 'Enter' && saveName()}
					autofocus
					class="input input-xs w-full"
				/>
			{:else if canManage}
				<button
					onclick={() => (renaming = true)}
					class="block max-w-full truncate text-left text-[13px] font-medium"
					title={playlist.name}
				>
					{playlist.name}
				</button>
			{:else}
				<!-- Not a control for a rider who cannot rename it (#2162, ux.md:
				     never render one that fails on click). The menu's Rename and
				     the × are gated on `canManage` and this path was not, so a
				     member on the crew tab could open the box, type, and read
				     the server's refusal under the row. -->
				<span
					class="block max-w-full truncate text-[13px] font-medium"
					title={playlist.name}
				>
					{playlist.name}
				</span>
			{/if}
			<p class="text-muted text-xs">
				{playlist.trackCount}
				{playlist.trackCount === 1 ? 'track' : 'tracks'}
			</p>
		</div>
		{#if address}
			<button
				onclick={queue}
				disabled={busy || !playlist.trackCount}
				class="btn btn-secondary btn-sm shrink-0 disabled:opacity-40"
				aria-label="queue this playlist into {address.name}"
			>
				Queue
			</button>
		{/if}
	</div>

	{#if open}
		<!-- Folded open the way a queued set opens (JukeboxTrack): indented
		     under its row on a hairline, not boxed. -->
		<div class="border-frame mt-1 mb-1.5 ml-3 min-w-0 border-l pl-3">
			{#if loadError}
				<p class="text-danger text-[13px] leading-relaxed">
					{loadError}
					<button onclick={() => void load()} class="ml-1 underline">
						Retry
					</button>
				</p>
			{:else if tracks === null}
				<p class="text-muted text-[13px]">Loading…</p>
			{:else if tracks.length === 0}
				<p class="text-muted text-[13px]">No tracks yet. Add one below.</p>
			{:else}
				<ul class="flex flex-col gap-1">
					{#each tracks as track, i (track.id)}
						<li
							class="group flex min-w-0 items-center gap-1.5"
							{@attach contextMenu(() => trackMenu(track, i))}
						>
							{#if track.trackId}
								<!-- A library entry: the mark the queue's own rows use. -->
								<div
									class="bg-surface text-muted grid h-6 w-11 shrink-0 place-items-center rounded"
								>
									<Music size={11} />
								</div>
							{:else}
								<img
									src={thumbnailFor(track.videoId)}
									alt=""
									loading="lazy"
									referrerpolicy="no-referrer"
									class="bg-surface h-6 w-11 shrink-0 rounded object-cover"
								/>
							{/if}
							<span class="min-w-0 flex-1 truncate text-[13px]">
								{track.playlistTitle ?? track.title}{#if track.artist}<span
										class="text-muted"
									>
										{` · ${track.artist}`}
									</span>{/if}
							</span>
							{#if track.tracks?.length}
								<span class="text-muted num shrink-0 text-xs">
									{track.tracks.length}
								</span>
							{/if}
							<!-- Hover reveals it on a desk; a finger has no hover, so on
							     touch it was an invisible target and the long-press menu
							     above carries Remove instead (#1628's pattern, #2179). -->
							{#if canManage}
								<button
									onclick={() => void removeTrack(track, i)}
									aria-label="remove this track"
									class="text-muted hover:text-danger grid h-6 w-6 shrink-0 place-items-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:hidden"
								>
									<X size={12} />
								</button>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			<div class="mt-2 flex min-w-0 flex-col gap-1.5">
				<JukeboxAdd
					send={(command) => void addTrack(command)}
					refusal={error}
					verb="Saved"
				/>
			</div>
			<!-- Nothing lives only in a menu (ux.md, #2884): on touch or a
			     keyboard the context menu's Delete had no visible way in. -->
			{#if canManage}
				<button
					onclick={() => void remove()}
					class="btn btn-ghost btn-sm text-danger mt-2 -ml-3 flex items-center gap-1"
				>
					<Trash2 size={12} />Delete playlist
				</button>
			{/if}
		</div>
	{/if}

	<!-- The add box shows the refusal while the row is open; closed, it
	     has to be said here. -->
	{#if error && !open}<p class="text-danger pb-1 text-[13px]">{error}</p>{/if}
</li>
