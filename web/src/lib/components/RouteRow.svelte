<script lang="ts">
	import Lock from '@lucide/svelte/icons/lock';
	import type { Snippet } from 'svelte';
	import {
		contextMenu,
		MENU_HINT,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';
	import { withBack } from '#lib/back-link.ts';
	import { classChips, riddenLine, statLine } from '#lib/road/route-row.ts';
	import type { StoredRoute } from '#lib/road/stored.ts';

	/**
	 * One route, the same row everywhere a rider's routes are listed (#3683):
	 * the Workouts shelf, /ride's road picker, a workout's “on a route” and the
	 * session picker. Its name opens the route page; on the shelf the whole
	 * card does, and the row's action sits at its bottom right.
	 */
	let {
		route,
		card = false,
		selected = false,
		extra,
		action,
		menu,
		back,
		href,
		note,
	}: {
		route: StoredRoute;
		/** The shelf's card: the whole of it opens the route page. */
		card?: boolean;
		/** Chosen in a picker: the neon border. */
		selected?: boolean;
		/** Appended to the stat line: a crew's time at its pace. */
		extra?: string;
		/** The row's own action, bottom right: Ride, Pick, Ride it. */
		action?: Snippet;
		/** The right-click and long-press menu, where the row has one. */
		menu?: () => MenuEntry[];
		/** The page the name is opened from, for the route page's back link. */
		back?: string;
		/**
		 * Where the name goes instead of the route page; null for no link: a
		 * WattRoom road has no route page (#4248).
		 */
		href?: string | null;
		/** A line in the ridden line's place: what is along a WattRoom road. */
		note?: string;
	} = $props();

	const chips = $derived(classChips(route.climbs));
	const attach = $derived(menu ? contextMenu(menu) : () => () => {});
</script>

<article
	class="relative flex flex-col gap-1 {card
		? 'panel panel-lg hover:border-neon/40 h-full'
		: 'rounded-lg border px-3 py-2'} {selected
		? 'border-neon'
		: card
			? ''
			: 'border-frame'}"
	title={menu ? MENU_HINT : undefined}
	{@attach attach}
>
	<div class="flex items-baseline gap-2">
		{#if href === null}
			<span
				class="font-display line-clamp-2 min-w-0 flex-1 text-base font-bold break-words"
			>
				{route.name}
			</span>
		{:else}
			<a
				href={href ?? withBack(`/workouts/routes/${route.id}`, back)}
				class="font-display line-clamp-2 min-w-0 flex-1 text-base font-bold break-words hover:underline {card
					? 'after:absolute after:inset-0'
					: ''}"
			>
				{route.name}
			</a>
		{/if}
		{#if route.ownerOnly}
			<span
				class="border-frame text-muted inline-flex shrink-0 items-center gap-1 rounded border px-2 text-xs"
			>
				<Lock size={11} /> Only you
			</span>
		{/if}
		{#each chips as cls, i (cls)}
			<span
				class="font-display shrink-0 rounded px-2 text-xs leading-5 font-bold {i ===
				0
					? 'bg-neon text-on-neon'
					: 'border-neon/60 border'}"
			>
				{cls}
			</span>
		{/each}
	</div>
	<p class="text-muted num text-xs">
		{statLine(route)}{extra ? ` · ${extra}` : ''}
	</p>
	<!-- Pinned to the card's foot: cards in one row share a height, and a name
	     on two lines leaves its neighbours' Ride level with its own. -->
	<div class="mt-auto flex min-h-7 flex-wrap items-center gap-2">
		<p class="text-muted text-xs">{note ?? riddenLine(route)}</p>
		{#if action}
			<!-- Above the card's stretched link, so the action is its own. -->
			<div class="relative z-10 ml-auto flex items-center gap-2">
				{@render action()}
			</div>
		{/if}
	</div>
</article>
