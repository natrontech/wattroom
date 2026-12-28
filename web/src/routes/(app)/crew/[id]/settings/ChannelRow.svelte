<script lang="ts">
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	// One of the crew's channels as its owner and admins keep it (ADR-0058,
	// #2454): its name, its gate and who is named through it, and — for a
	// voice channel — its sounds and its autoplay. Everything saves on
	// change; the list around it owns the order and re-reads after each save.
	import Select from '#lib/components/Select.svelte';
	import SettingRow from '#lib/components/SettingRow.svelte';
	import {
		deleteLabel,
		setNamedInChannel,
		updateChannel,
		type CrewChannel,
		type ChannelPatch,
	} from '#lib/channels.ts';
	import { deleteChannelFlow } from '#lib/crew-flows.ts';
	import {
		contextMenu,
		MENU_HINT,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';
	import type { CrewPerson } from '#lib/crew.ts';
	import { MaxChannelNameChars } from '#lib/protocol.ts';
	import type { PlaylistStore } from '#lib/channel/playlists.svelte.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import GripVertical from '@lucide/svelte/icons/grip-vertical';
	import Lock from '@lucide/svelte/icons/lock';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Volume from '@lucide/svelte/icons/volume-2';
	import ChannelAutoplay from './ChannelAutoplay.svelte';

	let {
		channel,
		crewId,
		people,
		playlists,
		first,
		last,
		onchange,
		onmove,
	}: {
		channel: CrewChannel;
		crewId: string;
		/** The crew's people, for naming a member into a private channel. */
		people: CrewPerson[];
		playlists: PlaylistStore;
		first: boolean;
		last: boolean;
		/** Re-read the list: the row's own read is the list's. */
		onchange: () => Promise<void>;
		/** Move within its kind's list, counted from 0. */
		onmove: (to: number) => void;
	} = $props();

	let busy = $state(false);
	let name = $state('');
	$effect(() => {
		name = channel.name;
	});

	const Icon = $derived(channel.kind === 'voice' ? Volume : MessageCircle);
	const named = $derived(new Set((channel.members ?? []).map((m) => m.id)));
	// The owner and admins enter by role, so only a plain member is named.
	const nameable = $derived(
		people.filter((p) => p.role === 'member' && !named.has(p.id)),
	);

	async function patch(next: ChannelPatch) {
		busy = true;
		const res = await updateChannel(channel.id, next);
		busy = false;
		if (!res.ok) toasts.push(res.error.message, { tone: 'error' });
		await onchange();
	}

	function rename() {
		const next = name.trim();
		if (next === channel.name) return;
		if (!next) {
			name = channel.name;
			return;
		}
		void patch({ name: next });
	}

	async function setNamed(userId: string, on: boolean) {
		busy = true;
		const res = await setNamedInChannel(channel.id, userId, on);
		busy = false;
		if (!res.ok) toasts.push(res.error.message, { tone: 'error' });
		await onchange();
	}

	// Undo over confirm (errors.md, #2885): naming them again is the way
	// back, and a slip on the button used to leave no word of it.
	async function takeOut(member: { id: string; displayName: string }) {
		busy = true;
		const res = await setNamedInChannel(channel.id, member.id, false);
		busy = false;
		if (!res.ok) {
			toasts.push(res.error.message, { tone: 'error' });
			return;
		}
		await onchange();
		toasts.push(`Took ${member.displayName} out of ${channel.name}.`, {
			undo: () => void setNamed(member.id, true),
		});
	}

	async function remove() {
		busy = true;
		const stands = await deleteChannelFlow(channel, crewId);
		busy = false;
		if (stands) await onchange();
	}

	function entries(): MenuEntry[] {
		return [
			{
				label: 'Move up',
				icon: ArrowUp,
				disabled: first,
				onSelect: () => onmove(channel.position - 1),
			},
			{
				label: 'Move down',
				icon: ArrowDown,
				disabled: last,
				onSelect: () => onmove(channel.position + 1),
			},
			{
				label: channel.private ? 'Open to the crew' : 'Make private',
				icon: Lock,
				onSelect: () => void patch({ private: !channel.private }),
			},
			'separator',
			{
				label: deleteLabel(channel.kind),
				icon: Trash,
				danger: true,
				onSelect: () => void remove(),
			},
		];
	}
</script>

<details class="group" {@attach contextMenu(entries)}>
	<summary
		title={MENU_HINT}
		class="hover:bg-ink/5 -mx-2 flex min-h-11 cursor-pointer list-none items-center gap-2.5 rounded px-2 text-sm"
	>
		<GripVertical
			size={14}
			class="text-muted-dim shrink-0 cursor-grab pointer-coarse:hidden"
		/>
		<Icon size={16} class="text-muted shrink-0" />
		<span class="min-w-0 flex-1 truncate font-medium" title={channel.name}>
			{channel.name}
		</span>
		{#if channel.private}
			<span class="text-muted flex shrink-0 items-center gap-1 text-xs">
				<Lock size={12} /> Private
			</span>
		{/if}
		<ChevronDown
			size={16}
			class="text-muted shrink-0 transition-transform group-open:rotate-180"
		/>
	</summary>

	<div class="divide-frame mb-3 divide-y sm:pl-6">
		<SettingRow label="Name" for="{channel.id}-name" stack>
			<input
				id="{channel.id}-name"
				bind:value={name}
				onchange={rename}
				disabled={busy}
				maxlength={MaxChannelNameChars}
				class="input w-full sm:w-72"
			/>
		</SettingRow>

		<div>
			<SettingRow
				label="Private"
				hint="Only the owner, admins and members named here find it, {channel.kind ===
				'text'
					? 'read it and write in it'
					: 'hear it and ride in it'}."
				for="{channel.id}-private"
			>
				<input
					id="{channel.id}-private"
					type="checkbox"
					class="switch"
					checked={channel.private}
					onchange={async ({ currentTarget: box }) => {
						await patch({ private: !channel.private });
						// Refused, nothing changed that would put the switch back.
						box.checked = channel.private;
					}}
					disabled={busy}
				/>
			</SettingRow>
			{#if channel.private}
				<div class="pb-3.5">
					<ul>
						{#each channel.members ?? [] as member (member.id)}
							<li class="flex min-h-10 items-center gap-2 text-sm">
								<span class="flex min-w-0 flex-1 items-center gap-1.5">
									<span class="truncate" title={member.displayName}>
										{member.displayName}
									</span>
									<!-- From the crew's people this row is handed — this page
									     does not teach the face cache. -->
									<StatusMark
										line={people.find((p) => p.id === member.id)?.statusLine}
										size={12}
									/>
								</span>
								<button
									onclick={() => void takeOut(member)}
									disabled={busy}
									class="btn btn-ghost btn-xs"
									aria-label="Take out {member.displayName}"
								>
									Take out
								</button>
							</li>
						{:else}
							<li class="text-muted text-[13px]">Nobody named yet.</li>
						{/each}
					</ul>
					{#if nameable.length > 0}
						<div class="mt-2 sm:max-w-72">
							<Select
								label="name a member into {channel.name}"
								disabled={busy}
								value=""
								options={[
									{ value: '', label: 'Name a member…' },
									...nameable.map((p) => ({
										value: p.id,
										label: p.displayName,
									})),
								]}
								onchange={(id) => id && void setNamed(id, true)}
							/>
						</div>
					{/if}
				</div>
			{/if}
		</div>

		{#if channel.kind === 'voice'}
			<SettingRow label="Sounds" stack>
				<div class="w-full sm:w-72">
					<Select
						label="sound pack for {channel.name}"
						disabled={busy}
						value={channel.soundPack ?? 'base'}
						options={[
							{ value: 'base', label: 'Base, the synthwave set' },
							{ value: 'silent', label: 'Silent, visual cues only' },
						]}
						onchange={(soundPack) =>
							void patch({ soundPack: soundPack as 'base' | 'silent' })}
					/>
				</div>
			</SettingRow>
			<ChannelAutoplay {channel} {playlists} onsaved={() => void onchange()} />
		{/if}

		<!-- The context menu's moves, for a hand that cannot drag. -->
		<div class="-ml-3 flex flex-wrap gap-x-1 pt-2">
			<button
				onclick={() => onmove(channel.position - 1)}
				disabled={first}
				class="btn btn-ghost btn-xs"
			>
				Move up
			</button>
			<button
				onclick={() => onmove(channel.position + 1)}
				disabled={last}
				class="btn btn-ghost btn-xs"
			>
				Move down
			</button>
			<button
				onclick={() => void remove()}
				disabled={busy}
				class="btn btn-ghost btn-xs text-danger ml-auto"
			>
				{deleteLabel(channel.kind)}
			</button>
		</div>
	</div>
</details>
