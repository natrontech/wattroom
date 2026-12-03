<script lang="ts">
	import type { Snippet } from 'svelte';
	import WorkoutPreview from '#lib/components/WorkoutPreview.svelte';
	import {
		contextMenu,
		openMenu,
		MENU_HINT,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import { formatClock } from '#lib/format.ts';
	import { durationSeconds, flatten } from '#lib/workout/engine.ts';
	import type { Workout } from '#lib/workout/types.ts';

	/**
	 * One card for every workout on the shelf, curated or your own (#1525): the
	 * verbs differ, the picture never does. Yours used to be a bare row with no
	 * graph at all, next to twenty-seven cards that had one.
	 */
	let {
		workout,
		href,
		ftp,
		focus,
		summary,
		menu,
		badge,
		actions,
		onopen,
	}: {
		workout: Workout;
		/** Where the title goes — the primary action, per ux.md. */
		href: string;
		ftp: number;
		focus?: string;
		summary?: string;
		menu: () => MenuEntry[];
		badge?: Snippet;
		actions: Snippet;
		/** The title's click, before it follows `href` (#4616's ride sheet). */
		onopen?: (event: MouseEvent) => void;
	} = $props();
</script>

<li
	class="panel panel-flush hover:border-muted/40 flex flex-col overflow-hidden transition-colors"
	title={MENU_HINT}
	{@attach contextMenu(menu)}
>
	<!-- Not one big anchor: the card carries several actions, and nesting them
	     inside a link is invalid and unreachable by keyboard. -->
	<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-5 pt-4">
		<a {href} onclick={onopen} class="font-display font-bold hover:underline">
			{workout.name}
		</a>
		{#if focus}<span class="eyebrow">{focus}</span>{/if}
		{@render badge?.()}
		<span class="text-muted num ml-auto text-xs">
			{formatClock(durationSeconds(workout))}
		</span>
	</div>
	{#if summary}
		<p class="text-muted px-5 pt-1 text-xs">{summary}</p>
	{/if}
	<!-- mt-auto: the graph is the bottom of every card whatever the description
	     does above it, so a row of cards can be read across (#1525). -->
	<!-- A ghost button's own padding sits inside the row, so its first and last
	     are pulled out by it: the words, not the box, meet the card's text
	     edges (#3802). The hit box keeps its size. -->
	<div
		class="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2 px-5 pt-3 [&>.btn-ghost:first-child]:-ml-3 [&>.btn-ghost:last-child]:-mr-3"
	>
		{@render actions()}
		<!-- One Ride on the card; everything else is this menu, the same one a
		     right-click opens. -->
		<button
			onclick={(event) => {
				const box = event.currentTarget.getBoundingClientRect();
				openMenu(menu(), box.right, box.bottom, event.currentTarget);
			}}
			class="icon-btn text-muted hover:text-ink -mr-2"
			aria-label="More for {workout.name}"
			aria-haspopup="menu"
		>
			<Ellipsis size={16} />
		</button>
	</div>
	<WorkoutPreview
		segments={flatten(workout)}
		{ftp}
		compact
		names={false}
		legendClass="px-5 pt-2 pb-1.5"
	/>
</li>
