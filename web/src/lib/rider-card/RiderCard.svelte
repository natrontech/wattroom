<script lang="ts">
	// One rider's card (#2739). It draws what the app already knows about them
	// at once — the faces every feed teaches — and fills in where they are from
	// their page's own read, whose gate it keeps: a rider you may not open
	// shows no whereabouts.
	import { page } from '$app/state';
	import { withBack } from '#lib/back-link.ts';
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import Smile from '@lucide/svelte/icons/smile';
	import User from '@lucide/svelte/icons/user';
	import { account } from '#lib/account.svelte.ts';
	import Avatar from '#lib/components/Avatar.svelte';
	import { dm } from '#lib/dm/dm.svelte.ts';
	import { hiddenRiders, stillTogether } from '#lib/hidden-riders.svelte.ts';
	import { levelFromXp, levelWords } from '#lib/level.ts';
	import { people } from '#lib/people.svelte.ts';
	import { fetchRider, type Rider } from '#lib/rider.ts';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	import { clearsLabel } from '#lib/status-line/clear-after.ts';
	import { statusEditor } from '#lib/status-line/editor.svelte.ts';
	import { whereabouts } from '#lib/whereabouts.ts';
	import { minuteClock } from '#lib/minute-clock.svelte.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import { occupantOf } from '#lib/status.ts';
	import { placeCard, riderCard } from './rider-card.svelte';
	import { cachedRider } from './cache';

	// The page a rider link is opened from, as its way back.
	const backTo = $derived(page.url.pathname + page.url.search);

	let { id, anchor }: { id: string; anchor: HTMLElement } = $props();

	const face = $derived(people.face(id));
	let rider = $state<Rider | null>(null);
	$effect(() => {
		const who = id;
		const hit = cachedRider(who);
		if (hit) {
			rider = hit;
			return;
		}
		void fetchRider(who).then((res) => {
			if (res.ok && res.data.id === who) rider = cachedRider(who, res.data);
		});
	});

	const you = $derived(id === account.me?.id);
	const name = $derived(rider?.displayName ?? face?.name ?? '');
	const xp = $derived(rider?.totalXp ?? face?.totalXp);
	const line = $derived(
		you ? account.me?.statusLine : (rider?.statusLine ?? face?.statusLine),
	);
	const where = $derived(
		rider
			? whereabouts(
					rider.presence,
					occupantOf(crewLive.crews, rider.id)?.since,
					minuteClock.now,
				)
			: '',
	);
	// Hiding never parts a crew (#3202): the card says so where it applies.
	const together = $derived(rider?.crewsInCommon[0]?.name);

	async function toggleHidden() {
		const was = rider;
		if (!was) return;
		const done = was.hidden
			? await hiddenRiders.show(id, name)
			: await hiddenRiders.hide(id, name);
		// Flipped from what the card held: once a friend is hidden their page
		// may close to you, and a reread of it answers 404.
		if (done && rider === was)
			rider = cachedRider(id, { ...was, hidden: !was.hidden });
	}

	let box = $state<HTMLDivElement | null>(null);
	const place = $derived.by(() => {
		const at = anchor.getBoundingClientRect();
		return placeCard(at, box?.offsetHeight ?? 180, {
			width: innerWidth,
			height: innerHeight,
		});
	});
</script>

<!-- Not a modal and not in the tab order: everything here is on the rider's
     page, which the face itself opens. -->
<div
	bind:this={box}
	role="dialog"
	aria-label={name}
	tabindex="-1"
	onpointerenter={riderCard.keep}
	onpointerleave={riderCard.leave}
	style:left="{place.left}px"
	style:top="{place.top}px"
	class="panel fixed z-50 w-72 p-4 shadow-xl shadow-black/25"
	data-testid="rider-card"
>
	<div class="flex items-center gap-3">
		<Avatar
			{name}
			avatarUrl={rider?.avatarUrl ?? face?.avatarUrl}
			{xp}
			size={48}
		/>
		<div class="min-w-0">
			<p class="line-clamp-2 font-semibold break-words">{name}</p>
			{#if xp !== undefined}
				<p class="text-muted text-[13px]">{levelWords(levelFromXp(xp))}</p>
			{/if}
		</div>
	</div>

	{#if line}
		<div class="mt-3 flex min-w-0 text-sm">
			<StatusMark {line} size={16} text />
		</div>
		{#if line.expiresAt}
			<p class="text-muted mt-0.5 text-xs">
				{clearsLabel(line.expiresAt)}
			</p>
		{/if}
	{/if}
	{#if where}
		<p class="text-muted mt-2 text-[13px] first-letter:uppercase">{where}</p>
	{/if}
	{#if rider?.hidden}
		<p class="text-muted mt-2 text-[13px]" data-testid="rider-card-hidden">
			Hidden. You no longer reach each other.
			{#if together}{stillTogether(together)}{/if}
		</p>
	{/if}

	<div class="mt-4 flex flex-wrap gap-2">
		{#if rider?.friend === 'accepted'}
			<a
				href="/messages/dm/{id}"
				onclick={() => {
					dm.show(id, name);
					riderCard.close();
				}}
				class="btn btn-secondary btn-xs"
			>
				<MessageSquare size={13} /> Message
			</a>
		{/if}
		{#if you}
			<button
				onclick={() => {
					riderCard.close();
					statusEditor.show();
				}}
				class="btn btn-secondary btn-xs"
			>
				<Smile size={13} />
				{account.me?.statusLine ? 'Edit status' : 'Set a status'}
			</button>
		{/if}
		<a
			href={withBack(`/u/${id}`, backTo)}
			onclick={riderCard.close}
			class="btn btn-secondary btn-xs"
		>
			<User size={13} /> Rider page
		</a>
		{#if rider && !you}
			<button
				onclick={() => void toggleHidden()}
				class="btn btn-ghost btn-xs -ml-1"
			>
				{#if rider.hidden}<Eye size={13} /> Show again{:else}<EyeOff
						size={13}
					/> Hide this rider{/if}
			</button>
		{/if}
	</div>
</div>
