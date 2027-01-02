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
	 * session picker. A name, its climbs' classes, a line of numbers and one
	 * more line at most. Its name opens the route page; with `card` the whole
	 * row does.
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
		onpick,
		disabled = false,
	}: {
		route: StoredRoute;
		/** The shelf's row: the whole of it opens the route. */
		card?: boolean;
		/** Chosen in a picker: the filled row. */
		selected?: boolean;
		/** Appended to the stat line: a crew's time at its pace. */
		extra?: string;
		/** The row's own action, at its right: Ride, Pick, Ride it. */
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
		/**
		 * A line in the ridden line's place: what is along a WattRoom road, cut
		 * to one line. Empty for none.
		 */
		note?: string;
		/** A picker's row: the whole of it picks the route, and its name opens no page. */
		onpick?: () => void;
		/** The picker is busy with a pick. */
		disabled?: boolean;
	} = $props();

	const chips = $derived(classChips(route.climbs));
	const line = $derived(note ?? riddenLine(route));
	const attach = $derived(menu ? contextMenu(menu) : () => () => {});
	const name = 'line-clamp-2 min-w-0 text-[15px] leading-5 font-semibold';
</script>

<article
	class="relative flex min-h-14 items-center gap-3 rounded-lg px-3 py-2 transition-colors {selected
		? 'bg-ink/10'
		: card || onpick
			? 'hover:bg-ink/5'
			: ''}"
	title={menu ? MENU_HINT : undefined}
	{@attach attach}
>
	<div class="min-w-0 flex-1">
		<div class="flex items-start gap-1.5">
			{#if onpick}
				<button
					type="button"
					onclick={onpick}
					{disabled}
					aria-pressed={selected}
					class="{name} text-left break-words after:absolute after:inset-0 after:rounded-lg"
				>
					{route.name}
				</button>
			{:else if href === null}
				<span class="{name} break-words">{route.name}</span>
			{:else}
				<a
					href={href ?? withBack(`/workouts/routes/${route.id}`, back)}
					aria-current={card && selected ? 'true' : undefined}
					class="{name} break-words {card
						? 'after:absolute after:inset-0'
						: 'hover:underline'}"
				>
					{route.name}
				</a>
			{/if}
			{#each chips as cls, i (cls)}
				<span
					class="font-display shrink-0 rounded-sm px-1.5 text-xs leading-5 font-bold {i ===
					0
						? 'bg-neon text-on-neon'
						: 'bg-neon/20'}"
				>
					{cls}
				</span>
			{/each}
			{#if route.ownerOnly}
				<span
					class="text-muted inline-flex shrink-0 items-center gap-1 text-xs leading-5"
				>
					<Lock size={12} /> Only you
				</span>
			{/if}
		</div>
		<p class="text-muted num mt-0.5 text-[13px] leading-5">
			{statLine(route)}{extra ? ` · ${extra}` : ''}
		</p>
		{#if line}
			<!-- Clamped, not nowrap: a nowrap line widens a grid that holds the row. -->
			<p class="text-muted line-clamp-1 text-xs wrap-anywhere" title={line}>
				{line}
			</p>
		{/if}
	</div>
	{#if action}
		<!-- Above the row's stretched link, so the action is its own. -->
		<div
			class="relative flex shrink-0 items-center gap-2 {onpick ? '' : 'z-10'}"
		>
			{@render action()}
		</div>
	{/if}
</article>
