<script lang="ts">
	// The list: every direct message, unread on top, one line each (#468) —
	// what was said last, and by whom. A crew's chat is its text channels, in
	// the crew's column (ADR-0058).
	import Avatar from '#lib/components/Avatar.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { contextMenu, MENU_HINT } from '#lib/context-menu.svelte.ts';
	import { dmHeads } from '#lib/dm/heads.svelte.ts';
	import { goto } from '$app/navigation';
	import { personMenu } from '#lib/person-menu.ts';
	import { formatThreadWhen, orderThreads } from '#lib/messages/threads.ts';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	import { UNREAD_DOT } from '#lib/messages/unread-marks.ts';
	import { friends } from '#lib/friends/friends.svelte.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { statusOf } from '#lib/status.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import Search from '@lucide/svelte/icons/search';

	let { active = '' }: { active?: string } = $props();

	let query = $state('');
	const threads = $derived(
		orderThreads(dmHeads.heads, (id) => dmHeads.unread(id)),
	);
	const shown = $derived.by(() => {
		const q = query.trim().toLowerCase();
		if (!q) return threads;
		return threads.filter(
			(t) =>
				t.name.toLowerCase().includes(q) || t.preview.toLowerCase().includes(q),
		);
	});
</script>

<div class="px-4 pt-5 pb-2">
	<h1 class="page-title">Messages</h1>
	{#if threads.length > 0 || !dmHeads.loaded}
		<!-- The ring is the field's; the box inside draws none of its own. -->
		<label
			class="bg-ink/6 ring-ink/10 has-[input:focus]:ring-ink/55 mt-4 flex h-11 items-center gap-2.5 rounded px-3 ring-1 has-[input:focus]:ring-2"
		>
			<Search size={16} class="text-muted shrink-0" />
			<input
				bind:value={query}
				class="placeholder:text-muted min-w-0 flex-1 bg-transparent text-sm outline-none!"
				placeholder="Search messages"
				aria-label="search messages"
			/>
		</label>
	{/if}
</div>
<ul data-testid="thread-list" class="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
	{#if !presence.loaded || !dmHeads.loaded}
		<li class="space-y-2 px-2"><Skeleton rows={4} class="h-14" /></li>
	{:else if dmHeads.error}
		<!-- The fourth state (errors.md, #1816): a refused poll used to read as
		     "no conversations". -->
		<li class="px-1 pt-2">
			<Banner tone="error">
				{dmHeads.error}
				{#snippet action()}
					<button onclick={() => dmHeads.retry()} class="btn-link text-xs">
						Retry
					</button>
				{/snippet}
			</Banner>
		</li>
	{:else if threads.length === 0}
		<li class="px-1 pt-2">
			<EmptyState>
				No messages yet.
				{#snippet cta()}
					<a href="/friends" class="btn btn-primary">Message a friend</a>
				{/snippet}
			</EmptyState>
		</li>
	{:else if shown.length === 0}
		<li class="text-muted px-2 py-6 text-center text-sm">
			Nothing here matches “{query.trim()}”.
		</li>
	{:else}
		{#each shown as t (t.key)}
			{@const on = active === t.href}
			<!-- The same menu the sidebar's rows carry (#2171): below md this
			     list stands in for the sidebar, and the rows had arrived
			     without it. -->
			<li
				title={MENU_HINT}
				{@attach contextMenu(() =>
					personMenu(t.head.peerId, goto, { conversation: true }),
				)}
			>
				<a
					href={t.href}
					aria-current={on ? 'page' : undefined}
					class="flex min-h-16 items-center gap-3 rounded px-2 py-2 {on
						? 'bg-ink/8'
						: 'hover:bg-ink/4'}"
				>
					<Avatar
						name={t.name}
						avatarUrl={t.head.peerAvatarUrl}
						xp={t.head.peerTotalXp}
						status={statusOf(crewLive.crews, t.head.peerId, friends.list)}
						size={44}
					/>
					<span class="min-w-0 flex-1">
						<span class="flex items-baseline gap-2">
							<span
								class="truncate {t.unread ? 'font-semibold' : 'font-medium'}"
							>
								{t.name}
							</span>
							<StatusMark line={t.head.peerStatusLine} size={12} />
							<span class="text-muted ml-auto shrink-0 text-xs tabular-nums">
								{formatThreadWhen(t.at)}
							</span>
						</span>
						<span class="flex items-center gap-1.5">
							<span
								class="min-w-0 flex-1 truncate text-sm {t.unread
									? 'text-ink/80'
									: 'text-muted'}"
							>
								{t.preview}
							</span>
							{#if t.unread}
								<!-- A DM knows only that something is new, not how much. -->
								<span class={UNREAD_DOT} title="new since you last read it"
								></span>
							{/if}
						</span>
					</span>
				</a>
			</li>
		{/each}
	{/if}
</ul>
