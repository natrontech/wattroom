<script lang="ts">
	import type { PlaceAddress } from '#lib/channel/address.ts';
	import ListPlus from '@lucide/svelte/icons/list-plus';
	import Select from '#lib/components/Select.svelte';
	import { queueTracks, type Track } from '#lib/music/pool.ts';
	import type { PlaylistStore } from '#lib/channel/playlists.svelte.ts';
	import { saveAllToPlaylist } from '#lib/channel/save-to-playlist.ts';
	import { toasts } from '#lib/toast.svelte.ts';

	// What the picked rows can do together (#1433). A checkbox per row, this
	// bar while anything is ticked: queueing goes through one request (see
	// queueTracks), saving is one call per track, which the REST side takes
	// without a throttle. Both say what happened in a toast.

	let {
		picked,
		address = null,
		channelName = '',
		mine,
		crewLists = null,
		onDone,
	}: {
		picked: Track[];
		/** The voice channel the rider is standing in, or null: none, nothing to queue into. */
		address?: PlaceAddress | null;
		channelName?: string;
		mine: PlaylistStore;
		crewLists?: PlaylistStore | null;
		/** Called once an action is through — the page drops the ticks. */
		onDone: () => void;
	} = $props();

	let bulkBusy = $state(false);
	let saveTarget = $state('');

	async function queueSelected() {
		if (!address || !picked.length) return;
		bulkBusy = true;
		const res = await queueTracks(
			address,
			picked.map((t) => t.id),
		);
		bulkBusy = false;
		if (!res.ok) {
			toasts.push(res.error.message, { tone: 'error' });
			return;
		}
		toasts.push(
			`Queued ${res.data.queued} track${res.data.queued === 1 ? '' : 's'} in ${channelName}.` +
				(res.data.skipped ? ` ${res.data.skipped} could not be queued.` : ''),
		);
		onDone();
	}

	async function saveSelected(targetId: string) {
		const target = [
			...(crewLists?.all ?? []).map((p) => ({ store: crewLists!, p })),
			...mine.all.map((p) => ({ store: mine, p })),
		].find(({ p }) => p.id === targetId);
		if (!target || !picked.length) return;
		bulkBusy = true;
		await saveAllToPlaylist(
			target.store,
			target.p,
			picked.map((track) => ({
				action: 'add',
				trackId: track.id,
				title: track.title,
				artist: track.artist,
			})),
		);
		bulkBusy = false;
		onDone();
		saveTarget = '';
	}
</script>

{#if picked.length}
	<div
		class="panel sticky top-2 z-10 mt-4 flex flex-wrap items-center gap-2 py-2 text-sm"
		role="region"
		aria-label="picked tracks"
	>
		<span class="font-medium tabular-nums">{picked.length} picked</span>
		{#if address}
			<button
				onclick={() => void queueSelected()}
				disabled={bulkBusy}
				class="btn btn-secondary btn-xs max-w-full"
			>
				<ListPlus size={14} class="shrink-0" />
				<span class="truncate">Queue in {channelName}</span>
			</button>
		{/if}
		{#if (crewLists?.all.length ?? 0) + mine.all.length}
			<div class="max-w-56 min-w-32 flex-1">
				<Select
					label="save the picked tracks to"
					value={saveTarget}
					options={[
						{ value: '', label: 'Save to…' },
						...(crewLists?.all ?? []).map((p) => ({
							value: p.id,
							label: `${p.name} · ${channelName}`,
						})),
						...mine.all.map((p) => ({ value: p.id, label: p.name })),
					]}
					onchange={(id) => id && void saveSelected(id)}
				/>
			</div>
		{/if}
		<button onclick={onDone} class="btn btn-ghost btn-xs ml-auto">Clear</button>
	</div>
{/if}
