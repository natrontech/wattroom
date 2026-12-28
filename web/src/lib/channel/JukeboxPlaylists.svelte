<script lang="ts">
	import type { PlaceAddress } from '#lib/channel/address.ts';
	import Plus from '@lucide/svelte/icons/plus';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import JukeboxPlaylistRow from '#lib/channel/JukeboxPlaylistRow.svelte';
	import { useChannel } from '#lib/channel/context.ts';
	import type { createPlaylistStore } from '#lib/channel/playlists.svelte.ts';

	// The saved playlists above the live queue (#627): crew playlists (any
	// member adds and reorders, one markable active per voice channel) and
	// personal playlists (a rider's own, queueable into whichever voice
	// channel they're in). Autoplay is a voice
	// channel's setting and lives on the crew's Settings page (#1422, #2454).
	let {
		address,
		crewStore,
		mineStore,
	}: {
		/** Where the panel is open (#2449): a voice channel, whose shelf is
		 *  its crew's. */
		address: PlaceAddress;
		/** Made by the column (#1427), which also saves rows into them. */
		crewStore: ReturnType<typeof createPlaylistStore>;
		mineStore: ReturnType<typeof createPlaylistStore>;
	} = $props();

	// Rename, delete, set active and remove a track are the coach's and the
	// owner's (SPEC roles matrix, #771); a member's own personal playlists
	// stay theirs. Gated here so nothing renders that the server would refuse
	// on click (#824).
	const channel = useChannel();
	const canManage = $derived(channel.canManage);

	let tab = $state<'crew' | 'mine'>('crew');
	const store = $derived(tab === 'crew' ? crewStore : mineStore);

	let newName = $state('');
	let creating = $state(false);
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
	}
</script>

<details class="min-w-0">
	<summary class="cursor-pointer py-2 text-sm font-semibold select-none">
		Playlists
	</summary>

	<div class="mt-2 flex gap-1.5" role="tablist">
		<button
			role="tab"
			aria-selected={tab === 'crew'}
			onclick={() => (tab = 'crew')}
			class="btn btn-sm {tab === 'crew' ? 'btn-secondary' : 'btn-ghost'}"
		>
			Crew
		</button>
		<button
			role="tab"
			aria-selected={tab === 'mine'}
			onclick={() => (tab = 'mine')}
			class="btn btn-sm {tab === 'mine' ? 'btn-secondary' : 'btn-ghost'}"
		>
			Mine
		</button>
	</div>

	<div class="mt-2 min-w-0">
		{#if !store.loaded}
			<Skeleton class="h-9" rows={2} />
		{:else if store.error}
			<p class="text-danger text-[13px] leading-relaxed">
				{store.error}
				<button onclick={() => store.refresh()} class="ml-1 underline">
					Retry
				</button>
			</p>
		{:else if store.all.length === 0}
			<p class="text-muted text-[13px] leading-relaxed">
				{tab === 'crew'
					? 'No crew playlists yet.'
					: 'No playlists of your own yet.'}
			</p>
		{:else}
			<ul class="divide-frame flex flex-col divide-y">
				{#each store.all as playlist (playlist.id)}
					<JukeboxPlaylistRow
						{playlist}
						{store}
						{address}
						canManage={tab !== 'crew' || canManage}
					/>
				{/each}
			</ul>
		{/if}

		<form
			class="mt-2 flex min-w-0 gap-1.5"
			onsubmit={(e) => {
				e.preventDefault();
				void create();
			}}
		>
			<input
				bind:value={newName}
				placeholder={tab === 'crew'
					? 'New crew playlist'
					: 'New playlist of your own'}
				class="input min-w-0 flex-1"
				aria-label="new playlist name"
			/>
			<button
				disabled={!newName.trim() || creating}
				class="btn btn-secondary shrink-0 px-3 disabled:opacity-40"
				aria-label="create playlist"
			>
				<Plus size={16} />
			</button>
		</form>
		{#if createError}<p class="text-danger mt-1 text-[13px]">
				{createError}
			</p>{/if}
	</div>
</details>
