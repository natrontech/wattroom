<script lang="ts">
	// The crew's channels (ADR-0058, #2454): text ones and voice ones, each in
	// its own order, and the forms that add one. Channels have no owner — the
	// crew's owner and admins keep all of them, which is who reaches this page.
	import Banner from '#lib/components/Banner.svelte';
	import SettingsSection from '#lib/components/SettingsSection.svelte';
	import {
		createChannel,
		fetchCrewChannels,
		updateChannel,
		type CrewChannel,
		type ChannelKind,
		newLabel,
	} from '#lib/channels.ts';
	import type { Crew } from '#lib/crew.ts';
	import {
		MaxChannelNameChars,
		MaxCrewTextChannels,
		MaxCrewVoiceChannels,
	} from '#lib/protocol.ts';
	import { createPlaylistStore } from '#lib/channel/playlists.svelte.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import ChannelRow from './ChannelRow.svelte';

	let { crew }: { crew: Crew } = $props();

	let channels = $state<CrewChannel[] | null>(null);
	let error = $state<string | null>(null);
	// The crew's shelf, once for every voice channel's autoplay picker.
	const playlists = $derived(
		createPlaylistStore(`/api/crews/${crew.id}/playlists`),
	);

	async function load() {
		const res = await fetchCrewChannels(crew.id);
		if (res.ok) {
			channels = res.data.channels;
			error = null;
		} else error = res.error.message;
	}
	$effect(() => {
		void crew.id;
		void load();
	});

	const KINDS = [
		{ kind: 'text', title: 'Chat channels', cap: MaxCrewTextChannels },
		{ kind: 'voice', title: 'Voice channels', cap: MaxCrewVoiceChannels },
	] as const;

	let draft = $state<Record<ChannelKind, string>>({ text: '', voice: '' });
	let createError = $state<Record<ChannelKind, string | null>>({
		text: null,
		voice: null,
	});
	let creating = $state(false);

	async function create(kind: ChannelKind) {
		creating = true;
		const res = await createChannel(crew.id, { kind, name: draft[kind] });
		creating = false;
		if (!res.ok) {
			createError[kind] = res.error.message;
			return;
		}
		draft[kind] = '';
		createError[kind] = null;
		await load();
	}

	async function move(channel: CrewChannel, to: number) {
		const res = await updateChannel(channel.id, { position: Math.max(0, to) });
		if (!res.ok) toasts.push(res.error.message, { tone: 'error' });
		await load();
	}

	// Drag within a kind's list: the row carries its id, the row it lands on
	// its position. The context menu's Move up / Move down is the same move
	// for a keyboard or a touch screen, and so are the open row's two buttons
	// (ux.md: never the only way).
	let dragging = $state<CrewChannel | null>(null);
</script>

<SettingsSection title="Channels" hint="Open one to change or move it.">
	{#if error && !channels}
		<div class="py-3.5">
			<Banner tone="error">
				{error}
				{#snippet action()}
					<button onclick={() => void load()} class="btn-link text-xs">
						Retry
					</button>
				{/snippet}
			</Banner>
		</div>
	{:else if !channels}
		<p class="text-muted py-3.5 text-[13px]">Loading the channels…</p>
	{:else}
		{#each KINDS as group (group.kind)}
			{@const list = channels.filter((c) => c.kind === group.kind)}
			{@const full = list.length >= group.cap}
			<div class="py-4">
				<h3 class="eyebrow">{group.title}</h3>
				{#if list.length > 0}
					<ul class="mt-1">
						{#each list as channel, i (channel.id)}
							<li
								draggable="true"
								ondragstart={() => (dragging = channel)}
								ondragend={() => (dragging = null)}
								ondragover={(e) => {
									if (dragging?.kind === channel.kind) e.preventDefault();
								}}
								ondrop={(e) => {
									e.preventDefault();
									const moved = dragging;
									dragging = null;
									if (moved && moved.id !== channel.id) void move(moved, i);
								}}
								class={dragging?.id === channel.id ? 'opacity-50' : ''}
							>
								<ChannelRow
									{channel}
									crewId={crew.id}
									people={crew.people}
									{playlists}
									first={i === 0}
									last={i === list.length - 1}
									onchange={load}
									onmove={(to) => void move(channel, to)}
								/>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="text-muted mt-1 text-[13px]">
						{group.kind === 'text'
							? 'None: the crew has nowhere to write.'
							: 'None: the crew has nowhere to talk or ride.'}
					</p>
				{/if}
				<form
					class="mt-2 flex gap-2"
					onsubmit={(e) => {
						e.preventDefault();
						void create(group.kind);
					}}
				>
					<input
						bind:value={draft[group.kind]}
						maxlength={MaxChannelNameChars}
						disabled={full}
						class="input input-xs min-w-0 flex-1"
						placeholder={newLabel(group.kind)}
						aria-label="{newLabel(group.kind).toLowerCase()} name"
					/>
					<button
						disabled={creating || full || !draft[group.kind].trim()}
						class="btn btn-secondary btn-xs"
					>
						Add
					</button>
				</form>
				{#if full}
					<p class="text-muted mt-1.5 text-[13px]">
						{group.cap}
						{group.title.toLowerCase()} is the most a crew holds. Delete one to make
						room.
					</p>
				{:else if createError[group.kind]}
					<p class="text-danger mt-1.5 text-[13px]" role="alert">
						{createError[group.kind]}
					</p>
				{/if}
			</div>
		{/each}
	{/if}
</SettingsSection>
