<script lang="ts">
	// The music library (#268, ADR-0015 amended): your own uploaded tracks,
	// heard in every voice channel you may enter — never shared with
	// strangers. Browse it, search it, drop MP3s on it, fix whatever the tags
	// got wrong. Riders read "library" everywhere (#1420); the code keeps
	// calling it the pool.
	//
	// The rider's own playlists live here too (#1460): the library's home is
	// where a list of its tracks gets built, channel or no channel.
	import { confirm } from '#lib/confirm.svelte.ts';
	import type { MenuEntry } from '#lib/context-menu.svelte.ts';
	import Pencil from '@lucide/svelte/icons/pencil';
	import ListMusic from '@lucide/svelte/icons/list-music';
	import {
		createPlaylistStore,
		type PlaylistStore,
	} from '#lib/channel/playlists.svelte.ts';
	import { saveToPlaylist } from '#lib/channel/save-to-playlist.ts';
	import { SvelteSet } from 'svelte/reactivity';
	import LibraryPicked from './LibraryPicked.svelte';
	import LibraryPlaylists from './LibraryPlaylists.svelte';
	import LibraryTrackRow from './LibraryTrackRow.svelte';
	import Music from '@lucide/svelte/icons/music';
	import Search from '@lucide/svelte/icons/search';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Upload from '@lucide/svelte/icons/upload';
	import { account } from '#lib/account.svelte.ts';
	import Banner from '#lib/components/Banner.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { toasts } from '#lib/toast.svelte.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import ListPlus from '@lucide/svelte/icons/list-plus';
	import {
		deleteTrack,
		listTracks,
		parseTags,
		saveTrack,
		uploadTrack,
		whyNotUploadable,
		type PoolTag,
		type Track,
	} from '#lib/music/pool.ts';
	import { fileDrop } from '#lib/file-drop.svelte.ts';

	let tracks = $state<Track[]>([]);
	let facets = $state<PoolTag[]>([]);
	// One tag at a time: the shelf a rider is standing at. '' is the whole pool.
	let tag = $state('');
	let loading = $state(true);
	// Whether the library has been read at all: `error` also carries an
	// upload's refusal, so it cannot say whether the empty state is true — a
	// failed first read drew "Add the first tracks" under the banner (#2848).
	let listed = $state(false);
	// Whether the list on screen answers a search or a tag: just after the box
	// is cleared, "no hits" is not yet "no tracks".
	let narrowed = $state(false);
	let error = $state<string | null>(null);
	let query = $state('');
	// A library with nothing in it: its empty state holds the one Add MP3s,
	// and the header's button steps aside (the crew Schedule's shape).
	const empty = $derived(
		listed && tracks.length === 0 && !narrowed && !tag && !query,
	);
	let uploading = $state<string[]>([]);
	// The files of this drop that did not get in, each with why: a folder's
	// next song landing must not take back the word on the one before it.
	let refused = $state<string[]>([]);
	let editing = $state<string | null>(null);
	const drop = fileDrop((files) => void add(files));

	// All four states on every fetch (errors.md): loading, error-with-retry,
	// empty, content. `loading` only covers the first load of a given query —
	// re-searching swaps the list under a box the rider is still typing in,
	// and a skeleton flashing between keystrokes reads as breakage.
	async function load(q: string, showSkeleton = true) {
		if (showSkeleton) loading = true;
		const shelf = tag;
		const res = await listTracks(q, shelf);
		// A slow answer never lands under a newer search.
		if (q !== query || shelf !== tag) return;
		loading = false;
		if (!res.ok) {
			error = res.error.message;
			return;
		}
		error = null;
		listed = true;
		narrowed = Boolean(q || shelf);
		tracks = res.data.tracks;
		// Counted over the whole pool, so the row does not empty out as a rider
		// narrows — the other shelves are how they get back.
		facets = res.data.tags;
	}

	void load('');

	function pick(next: string) {
		tag = tag === next ? '' : next;
		void load(query, false);
	}

	let timer: ReturnType<typeof setTimeout> | undefined;
	function search(next: string) {
		query = next;
		clearTimeout(timer);
		// A pool of a few hundred tracks is a fast query; this is about not
		// firing one per keystroke, not about the server struggling.
		timer = setTimeout(() => void load(next, false), 200);
	}

	async function add(files: FileList | null) {
		if (!files?.length) return;
		if (!uploading.length) refused = [];
		for (const file of Array.from(files)) {
			const refusal = whyNotUploadable(file);
			if (refusal) {
				refused = [...refused, refusal];
				continue;
			}
			uploading = [...uploading, file.name];
			const res = await uploadTrack(file);
			uploading = uploading.filter((n) => n !== file.name);
			if (!res.ok) {
				refused = [...refused, `${file.name}: ${res.error.message}`];
				continue;
			}
			// A track already in the pool comes back rather than duplicating, so
			// say which happened — silence would read as a failed upload.
			const already = tracks.some((t) => t.id === res.data.id);
			toasts.push(
				already
					? `“${res.data.title}” was already in your library.`
					: `Added “${res.data.title}”.`,
			);
			if (!already) tracks = [res.data, ...tracks];
		}
	}

	async function save(track: Track, fields: HTMLFormElement) {
		const data = new FormData(fields);
		const bpm = String(data.get('bpm') ?? '').trim();
		const res = await saveTrack(track.id, {
			title: String(data.get('title') ?? '').trim(),
			artist: String(data.get('artist') ?? '').trim(),
			album: String(data.get('album') ?? '').trim(),
			bpm: bpm === '' ? null : Number(bpm),
			tags: parseTags(String(data.get('tags') ?? '')),
		});
		if (!res.ok) {
			error = res.error.message;
			return;
		}
		error = null;
		editing = null;
		tracks = tracks.map((t) => (t.id === track.id ? res.data : t));
		// An edit can mint a tag or retire the last track wearing one, so the
		// shelf labels come back from the server rather than being guessed at.
		void load(query, false);
	}

	// Undo over confirm is the rule (errors.md), but a delete here destroys the
	// file — there is nothing to undo to. That is the case the rule exempts.
	async function remove(track: Track) {
		const ok = await confirm({
			title: `Delete “${track.title}” from your library?`,
			body: 'The file goes with it. This cannot be undone.',
			action: 'Delete track',
		});
		if (!ok) return;
		const res = await deleteTrack(track.id);
		if (!res.ok) {
			error = res.error.message;
			return;
		}
		error = null;
		tracks = tracks.filter((t) => t.id !== track.id);
		void load(query, false); // the last track wearing a tag takes it with it
	}

	// The voice channel the rider is standing in: the connection outlives
	// navigation (#173), so browsing the shelf does not leave it. Queuing
	// anywhere else would need a channel picker, and a rider in one voice
	// channel wants that one.
	const connection = $derived(channelConnection.call);
	const channelName = $derived(connection?.address.name ?? '');

	// Save to a playlist (#1427): the rider's own lists always, the crew's
	// when they are standing in one of its voice channels. One line per list
	// in the menu.
	const mine = createPlaylistStore('/api/playlists');
	const crewLists = $derived(
		connection ? createPlaylistStore(connection.address.playlists) : null,
	);
	function saveTo(
		track: Track,
		store: PlaylistStore,
		id: string,
		name: string,
	): Promise<void> {
		return saveToPlaylist(
			store,
			{ id, name },
			{
				action: 'add',
				trackId: track.id,
				title: track.title,
				artist: track.artist,
			},
			track.title,
		);
	}

	function queue(track: {
		id: string;
		title: string;
		artist?: string;
		bpm?: number;
		durationMs?: number;
	}) {
		if (!connection) return;
		connection.live.jukebox({
			action: 'add',
			trackId: track.id,
			title: track.title,
			artist: track.artist,
			bpm: track.bpm,
			durationMs: track.durationMs,
		});
		toasts.push(`Queued “${track.title}”.`);
	}

	const owned = (track: Track) => track.uploadedBy === account.me?.displayName;

	// ── Multi-select (#1433) ──────────────────────────────────────────────────
	// A checkbox per row; what the ticked ones can do together is the bar
	// (LibraryPicked), which owns those verbs and the toasts they end in.
	const selected = new SvelteSet<string>();
	const picked = $derived(tracks.filter((t) => selected.has(t.id)));

	// Every object with more than one action gets a menu (ux.md, #465): the
	// buttons stay, the menu is the shortcut. Queue only when there is a voice
	// channel to queue into, edit and delete only on your own rows — the same
	// gating the buttons have, so nothing in the menu can fail on click.
	function menu(track: Track): MenuEntry[] {
		const entries: MenuEntry[] = [];
		if (connection)
			entries.push({
				label: `Queue in ${channelName}`,
				icon: ListPlus,
				onSelect: () => queue(track),
			});
		const targets = [
			...(crewLists?.all ?? []).map((p) => ({
				store: crewLists!,
				p,
				hint: channelName,
			})),
			...mine.all.map((p) => ({ store: mine, p, hint: 'yours' })),
		];
		if (targets.length) {
			if (entries.length) entries.push('separator');
			for (const { store, p, hint } of targets)
				entries.push({
					label: `Save to “${p.name}”`,
					icon: ListMusic,
					hint,
					onSelect: () => void saveTo(track, store, p.id, p.name),
				});
		}
		if (owned(track))
			entries.push(
				{ label: 'Edit', icon: Pencil, onSelect: () => (editing = track.id) },
				'separator',
				{
					label: 'Delete',
					icon: Trash2,
					danger: true,
					onSelect: () => void remove(track),
				},
			);
		return entries;
	}
</script>

<svelte:head><title>Music · WattRoom</title></svelte:head>

{#snippet addButton()}
	<label class="btn btn-primary cursor-pointer">
		<Upload size={14} /> Add MP3s
		<input
			type="file"
			accept="audio/mpeg,.mp3"
			multiple
			class="hidden"
			onchange={(event) => {
				void add(event.currentTarget.files);
				event.currentTarget.value = '';
			}}
		/>
	</label>
{/snippet}

<main class="page">
	<header class="page-header">
		<div class="min-w-0">
			<h1 class="page-title">Music</h1>
			<p class="page-sub">
				Your own library. Everything here plays in any voice channel you are in.
				2 GB.
			</p>
		</div>
		{#if !empty}{@render addButton()}{/if}
	</header>

	<LibraryPlaylists store={mine} address={connection?.address} />

	<!-- Nothing to search in an empty library: Add MP3s is the one thing to do. -->
	{#if !empty}
		<label class="relative mt-4 block">
			<Search
				size={14}
				class="text-muted pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
			/>
			<input
				value={query}
				oninput={(event) => search(event.currentTarget.value)}
				placeholder="Search titles, artists, albums"
				aria-label="Search your library"
				class="input w-full pl-9"
			/>
		</label>
	{/if}

	<LibraryPicked
		{picked}
		address={connection?.address}
		{channelName}
		{mine}
		{crewLists}
		onDone={() => selected.clear()}
	/>

	<!-- The shelf labels. Wide enough to scroll sideways in their own strip
	     rather than widening the page (ux.md, phone width). -->
	{#if facets.length}
		<div class="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
			{#each facets as facet (facet.tag)}
				<button
					onclick={() => pick(facet.tag)}
					aria-pressed={tag === facet.tag}
					class="shrink-0 rounded-full border px-3 py-1.5 text-xs transition-colors pointer-coarse:min-h-11 {tag ===
					facet.tag
						? 'border-neon bg-neon/15 text-fg'
						: 'border-muted/30 text-muted hover:border-neon/50'}"
				>
					{facet.tag}
					<span class="text-muted-dim ml-1 tabular-nums">{facet.tracks}</span>
				</button>
			{/each}
		</div>
	{/if}

	{#if error}
		<div class="mt-4">
			<Banner tone="error">
				{error}
				{#snippet action()}
					<button onclick={() => void load(query)} class="btn-link text-xs">
						Retry
					</button>
				{/snippet}
			</Banner>
		</div>
	{/if}

	{#if refused.length}
		<div class="mt-4">
			<Banner tone="error">
				<p>Not added:</p>
				<ul class="mt-1 space-y-1 break-words">
					{#each refused as line, i (i)}<li>{line}</li>{/each}
				</ul>
				{#snippet action()}
					<button onclick={() => (refused = [])} class="btn btn-ghost btn-xs">
						OK
					</button>
				{/snippet}
			</Banner>
		</div>
	{/if}

	<!-- Drop anywhere on the list, not just on a target: a rider dragging a
	     folder of MP3s should not have to aim. -->
	<div
		role="region"
		aria-label="Your library"
		{...drop.on}
		class="mt-4 rounded-lg {drop.over
			? 'outline-neon/70 outline-2 outline-dashed'
			: ''}"
	>
		{#each uploading as name (name)}
			<div class="panel text-muted mb-2 text-sm">
				Uploading {name}…
			</div>
		{/each}

		{#if loading}
			<Skeleton rows={5} class="mb-2 h-14" />
		{:else if !listed}
			<!-- The banner above says why and offers Retry; an empty library
			     under it would be a guess. -->
		{:else if tracks.length === 0 && tag}
			<EmptyState>
				{#snippet icon()}<Music
						size={20}
						class="text-muted-dim mb-2"
					/>{/snippet}
				<p class="text-sm">
					Nothing tagged “{tag}”{query ? ` matches “${query}”` : ''}.
				</p>
				{#snippet cta()}
					<button onclick={() => pick(tag)} class="btn btn-secondary">
						Show the whole library
					</button>
				{/snippet}
			</EmptyState>
		{:else if tracks.length === 0 && query}
			<EmptyState>
				{#snippet icon()}<Music
						size={20}
						class="text-muted-dim mb-2"
					/>{/snippet}
				<p class="text-sm">Nothing here matches “{query}”.</p>
				<p class="text-muted mt-1 text-xs">
					Search runs over titles, artists and albums — and every one of those
					is editable, so a track with bad tags can be fixed rather than
					re-uploaded.
				</p>
			</EmptyState>
		{:else if empty}
			<EmptyState>
				{#snippet icon()}<Music
						size={20}
						class="text-muted-dim mb-2"
					/>{/snippet}
				<p class="text-sm">
					This is your library. Everything here plays in any voice channel's
					jukebox, with no video tile in the way.
				</p>
				{#snippet cta()}{@render addButton()}{/snippet}
			</EmptyState>
		{:else}
			<ul class="space-y-2">
				{#each tracks as track (track.id)}
					<LibraryTrackRow
						{track}
						editing={editing === track.id}
						picked={selected.has(track.id)}
						owned={owned(track)}
						channelName={connection ? channelName : null}
						menu={() => menu(track)}
						onPick={pick}
						onPicked={(on) =>
							on ? selected.add(track.id) : selected.delete(track.id)}
						onQueue={() => queue(track)}
						onEdit={() => (editing = track.id)}
						onCancel={() => (editing = null)}
						onSave={(fields) => void save(track, fields)}
						onDelete={() => void remove(track)}
					/>
				{/each}
			</ul>
			{#if !connection}
				<!-- The page promises these play in a voice channel; with none
				     open there is nothing to queue into, so it says how rather
				     than drawing a button that cannot work (ux.md). -->
				<p class="text-muted mt-3 text-xs">
					Open a voice channel to queue any of these into its jukebox.
				</p>
			{/if}
		{/if}
	</div>
</main>
