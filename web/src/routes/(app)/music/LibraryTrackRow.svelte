<script lang="ts">
	import ListPlus from '@lucide/svelte/icons/list-plus';
	import MoreButton from '#lib/components/MoreButton.svelte';
	import {
		contextMenu,
		MENU_HINT,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';
	import { trackClock, trackSize, type Track } from '#lib/music/pool.ts';

	// One shelf row (#268, #1433): what a track is, what can be done with it,
	// and — for your own uploads — the tag editor in place, because real-world
	// MP3 tags are garbage and edit beats cleanup (ADR-0015).
	//
	// Every affordance is gated the way ux.md wants it: somebody else's track
	// draws no edit or delete, and with no voice channel open there is nothing
	// to queue into, so no queue button. Nothing here can fail on click.

	let {
		track,
		editing = false,
		picked = false,
		owned = false,
		channelName = null,
		menu,
		onPick,
		onPicked,
		onQueue,
		onCancel,
		onSave,
	}: {
		track: Track;
		/** Whether this row is the one being edited. */
		editing?: boolean;
		/** Whether it is ticked for a bulk action. */
		picked?: boolean;
		/** Whether it is the rider's own upload — the only kind they may change. */
		owned?: boolean;
		/** The voice channel the rider is standing in, or null: none, no queueing. */
		channelName?: string | null;
		/** This row's context menu, built by the page that owns the verbs. */
		menu: () => MenuEntry[];
		/** Stand at one of the shelf's labels. */
		onPick: (tag: string) => void;
		onPicked: (picked: boolean) => void;
		onQueue: () => void;
		onCancel: () => void;
		/** The edit form, submitted — the page reads the fields and saves. */
		onSave: (fields: HTMLFormElement) => void;
	} = $props();
</script>

<li
	class="@container py-1"
	title={menu().length ? MENU_HINT : undefined}
	{@attach contextMenu(menu)}
>
	{#if editing}
		<!-- Editable in place: real-world tags are garbage and
				     edit-beats-cleanup (ADR-0015). -->
		<form
			onsubmit={(event) => {
				event.preventDefault();
				onSave(event.currentTarget);
			}}
			class="grid gap-x-4 gap-y-3 py-3 @md:grid-cols-2 @3xl:grid-cols-4"
		>
			<label class="block">
				<span class="eyebrow">Title</span>
				<input
					name="title"
					value={track.title}
					required
					class="input mt-1 w-full"
				/>
			</label>
			<label class="block">
				<span class="eyebrow">Artist</span>
				<input
					name="artist"
					value={track.artist ?? ''}
					class="input mt-1 w-full"
				/>
			</label>
			<label class="block">
				<span class="eyebrow">Album</span>
				<input
					name="album"
					value={track.album ?? ''}
					class="input mt-1 w-full"
				/>
			</label>
			<label class="block">
				<span class="eyebrow">BPM</span>
				<input
					name="bpm"
					type="number"
					min="1"
					max="399"
					value={track.bpm ?? ''}
					placeholder="–"
					class="input num mt-1 w-full"
				/>
			</label>
			<label class="block @md:col-span-full">
				<span class="eyebrow">Tags, with commas between</span>
				<input
					name="tags"
					value={track.tags.join(', ')}
					placeholder="synthwave, warmup, italo disco"
					class="input mt-1 w-full"
				/>
			</label>
			<div class="flex gap-2 @md:col-span-full">
				<button type="submit" class="btn btn-primary">Save</button>
				<button type="button" onclick={onCancel} class="btn btn-ghost">
					Cancel
				</button>
			</div>
		</form>
	{:else}
		<div class="flex items-center gap-2">
			<label class="-ml-3 grid h-11 w-11 shrink-0 place-items-center">
				<input
					type="checkbox"
					checked={picked}
					onchange={(event) => onPicked(event.currentTarget.checked)}
					aria-label="Pick {track.title}"
					class="h-5 w-5 accent-[var(--color-neon)]"
				/>
			</label>
			<div class="min-w-0 flex-1 py-1.5">
				<p class="truncate text-sm font-medium" title={track.title}>
					{track.title}
				</p>
				<p class="text-muted flex min-w-0 text-[13px]">
					<span class="truncate">
						{track.artist || 'Unknown artist'}{track.album
							? ` · ${track.album}`
							: ''}{#if track.uploadedBy && !owned}
							· added by {track.uploadedBy}{/if}
					</span>
					<span class="shrink-0 tabular-nums @2xl:hidden">
						&nbsp;· {trackClock(track.durationMs)}
					</span>
				</p>
			</div>
			<!-- The shelf's labels stand beside a wide row; a narrow one leaves them
			     to the strip above the list. -->
			{#if track.tags.length}
				<p class="hidden max-w-[40%] shrink-0 flex-wrap gap-1.5 @3xl:flex">
					{#each track.tags as name (name)}
						<button
							onclick={() => onPick(name)}
							class="bg-ink/6 hover:bg-ink/10 text-muted hover:text-ink max-w-40 truncate rounded-full px-2.5 py-1 text-xs"
						>
							{name}
						</button>
					{/each}
				</p>
			{/if}
			<dl
				class="text-muted hidden shrink-0 text-right text-[13px] tabular-nums @2xl:flex"
			>
				<dt class="sr-only">Beats per minute</dt>
				<dd class="w-20">{track.bpm ? `${track.bpm} BPM` : ''}</dd>
				<dt class="sr-only">Length</dt>
				<dd class="w-14">{trackClock(track.durationMs)}</dd>
				<dt class="sr-only">Size</dt>
				<dd class="w-18">{trackSize(track.sizeBytes)}</dd>
			</dl>
			<!-- Capability gating (ux.md): with no voice channel open there is
			     nowhere to queue, so that button is not drawn — the line under the
			     list says why. Save, Edit and Delete are in the menu, which offers
			     the last two on your own tracks only. -->
			{#if channelName}
				<button
					onclick={onQueue}
					aria-label="Queue {track.title}"
					title="Queue in {channelName}"
					class="icon-btn text-muted hover:text-ink hover:bg-ink/6 pointer-coarse:h-11 pointer-coarse:w-11"
				>
					<ListPlus size={18} />
				</button>
			{/if}
			{#if menu().length}
				<MoreButton
					label="More for {track.title}"
					items={menu}
					class="hover:bg-ink/6 pointer-coarse:h-11 pointer-coarse:w-11"
				/>
			{/if}
		</div>
	{/if}
</li>
