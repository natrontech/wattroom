<script lang="ts">
	import type { PlaceAddress } from '#lib/channel/address.ts';
	import Plus from '@lucide/svelte/icons/plus';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import JukeboxPlaylistRow from '#lib/channel/JukeboxPlaylistRow.svelte';
	import type { createPlaylistStore } from '#lib/channel/playlists.svelte.ts';

	// The rider's personal playlists, on the library's own page (#1460). Until
	// then they were only reachable inside the jukebox panel under "Mine", so
	// a playlist of your own music needed a jukebox open to build. Same rows
	// as the panel: open to see, reorder and remove entries, add from the
	// search-or-paste field; Queue appears when a voice channel is open.
	let {
		store,
		address,
	}: {
		store: ReturnType<typeof createPlaylistStore>;
		/** The voice channel the rider is standing in, if any — what Queue points at. */
		address?: PlaceAddress | null;
	} = $props();

	let newName = $state('');
	let creating = $state(false);
	let naming = $state(false);
	let all = $state(false);
	// A few rows before "Show all": the tracks under them lead the page.
	const FEW = 4;
	let createError = $state<string | null>(null);

	async function create() {
		const name = newName.trim();
		if (!name) return;
		creating = true;
		createError = null;
		const res = await store.create(name);
		creating = false;
		if (!res.ok) {
			createError = res.error.message;
			return;
		}
		newName = '';
		naming = false;
	}
</script>

<section class="mt-8">
	<div class="flex items-center justify-between gap-4">
		<h2 class="section-title">Playlists</h2>
		{#if !naming}
			<button
				onclick={() => (naming = true)}
				class="btn btn-secondary btn-xs shrink-0"
			>
				<Plus size={14} /> New playlist
			</button>
		{/if}
	</div>

	{#if naming}
		<form
			class="mt-3 flex max-w-md min-w-0 flex-wrap gap-2"
			onsubmit={(e) => {
				e.preventDefault();
				void create();
			}}
		>
			<!-- svelte-ignore a11y_autofocus -->
			<input
				bind:value={newName}
				placeholder="Playlist name"
				class="input min-w-40 flex-1"
				aria-label="new playlist name"
				autofocus
				onkeydown={(e) => {
					if (e.key === 'Escape') naming = false;
				}}
			/>
			<button
				disabled={!newName.trim() || creating}
				class="btn btn-secondary shrink-0"
				aria-label="create playlist"
			>
				Create
			</button>
			<button
				type="button"
				onclick={() => (naming = false)}
				class="btn btn-ghost shrink-0"
			>
				Cancel
			</button>
		</form>
		{#if createError}
			<p class="text-danger mt-1.5 text-sm">{createError}</p>
		{/if}
	{/if}

	<div class="mt-2 min-w-0">
		{#if !store.loaded}
			<Skeleton class="h-9" rows={2} />
		{:else if store.error}
			<p class="text-danger text-sm">
				{store.error}
				<button onclick={() => store.refresh()} class="btn-link ml-1">
					Retry
				</button>
			</p>
		{:else if store.all.length === 0}
			<p class="text-muted text-sm">
				None yet. Save a track into one from its “…” menu.
			</p>
		{:else}
			<ul class="items-start gap-x-12 xl:grid xl:grid-cols-2">
				{#each all ? store.all : store.all.slice(0, FEW) as playlist (playlist.id)}
					<JukeboxPlaylistRow {playlist} {store} {address} canManage={true} />
				{/each}
			</ul>
			{#if store.all.length > FEW}
				<button
					onclick={() => (all = !all)}
					aria-expanded={all}
					class="btn btn-ghost btn-xs mt-1 -ml-3"
				>
					{all ? 'Show fewer' : `Show all ${store.all.length}`}
				</button>
			{/if}
		{/if}
	</div>
</section>
