<script lang="ts">
	import ListPlus from '@lucide/svelte/icons/list-plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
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
		onEdit,
		onCancel,
		onSave,
		onDelete,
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
		onEdit: () => void;
		onCancel: () => void;
		/** The edit form, submitted — the page reads the fields and saves. */
		onSave: (fields: HTMLFormElement) => void;
		onDelete: () => void;
	} = $props();
</script>

<li
	class="panel @container"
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
			class="grid gap-2 sm:grid-cols-4"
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
				<span class="eyebrow">bpm</span>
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
			<label class="block sm:col-span-4">
				<span class="eyebrow">Tags</span>
				<input
					name="tags"
					value={track.tags.join(', ')}
					placeholder="synthwave, warmup, italo disco"
					class="input mt-1 w-full"
				/>
				<span class="text-muted mt-1 block text-xs">
					Comma-separated, and whatever you like — genre, mood, which part of a
					ride it suits.
				</span>
			</label>
			<div class="flex gap-2 sm:col-span-4">
				<button type="submit" class="btn btn-primary btn-xs">Save</button>
				<button
					type="button"
					onclick={onCancel}
					class="btn btn-secondary btn-xs"
				>
					Cancel
				</button>
			</div>
		</form>
	{:else}
		<!-- One line where there is room for it; in a narrow row the numbers and
		     the buttons go under the title, which needs the whole width. -->
		<div class="flex flex-col gap-x-4 gap-y-1 @2xl:flex-row @2xl:items-center">
			<div class="flex min-w-0 flex-1 items-center gap-1">
				<label class="-my-1 -ml-3 grid h-11 w-11 shrink-0 place-items-center">
					<input
						type="checkbox"
						checked={picked}
						onchange={(event) => onPicked(event.currentTarget.checked)}
						aria-label="Pick {track.title}"
						class="h-5 w-5 accent-[var(--color-neon)]"
					/>
				</label>
				<div class="min-w-0 flex-1">
					<p class="truncate text-sm font-medium">{track.title}</p>
					<p class="text-muted truncate text-xs">
						{track.artist || 'Unknown artist'}{track.album
							? ` · ${track.album}`
							: ''}
						{#if track.uploadedBy && !owned}· added by {track.uploadedBy}{/if}
					</p>
					{#if track.tags.length}
						<p class="mt-1 flex flex-wrap gap-1">
							{#each track.tags as name (name)}
								<button
									onclick={() => onPick(name)}
									class="border-muted/25 text-muted hover:border-neon/50 rounded-full border px-2 py-1.5 text-[11px]"
								>
									{name}
								</button>
							{/each}
						</p>
					{/if}
				</div>
			</div>
			<div class="flex items-center gap-3 pl-9 @2xl:gap-4 @2xl:pl-0">
				{#if track.bpm}
					<span
						class="border-muted/30 text-muted shrink-0 rounded border px-1.5 text-[10px] tabular-nums @max-2xl:order-1"
						title="beats per minute"
					>
						{track.bpm} bpm
					</span>
				{/if}
				<span class="text-muted num shrink-0 text-xs">
					{trackClock(track.durationMs)}
				</span>
				<span class="text-muted hidden shrink-0 text-xs @2xl:inline">
					{trackSize(track.sizeBytes)}
				</span>
				<!-- Capability gating (ux.md): somebody else's track shows no
				     controls rather than buttons that would 403, and with no voice
				     channel open there is nowhere to queue, so that button is not
				     drawn — the line under the list says why. -->
				<div
					class="ml-auto flex shrink-0 items-center gap-2 @max-2xl:order-2 @2xl:ml-0 @2xl:gap-4"
				>
					{#if channelName}
						<button
							onclick={onQueue}
							aria-label="Queue {track.title}"
							title="Queue in {channelName}"
							class="btn btn-secondary btn-xs"
						>
							<ListPlus size={13} />
						</button>
					{/if}
					{#if owned}
						<button
							onclick={onEdit}
							aria-label="Edit {track.title}"
							class="btn btn-secondary btn-xs"
						>
							Edit
						</button>
						<button
							onclick={onDelete}
							aria-label="Delete {track.title}"
							class="btn btn-danger btn-xs"
						>
							<Trash2 size={13} />
						</button>
					{/if}
				</div>
			</div>
		</div>
	{/if}
</li>
