<script lang="ts">
	import type { Snippet } from 'svelte';
	import Mountain from '@lucide/svelte/icons/mountain';
	import EffortMark from '#lib/components/EffortMark.svelte';
	import WorkoutShape from '#lib/components/WorkoutShape.svelte';
	import {
		contextMenu,
		MENU_HINT,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';
	import { cadenceRange } from '#lib/session/workout-chips.ts';
	import { flatten } from '#lib/workout/engine.ts';
	import type { Workout } from '#lib/workout/types.ts';
	import { workoutLength } from '#lib/workout/length.ts';

	/**
	 * One card for every workout on the shelf, curated or your own (#1525): its
	 * shape, its name, how long and what it trains. The whole card opens it
	 * (WorkoutDetail holds the rest); a phone draws it as a row, so the shelf
	 * can be read down.
	 */
	let {
		workout,
		ftp,
		focus,
		cadence = false,
		menu,
		onopen,
		ride,
	}: {
		workout: Workout;
		ftp: number;
		focus?: string;
		/** The rpm is its work, so the card says which. */
		cadence?: boolean;
		menu: () => MenuEntry[];
		onopen: () => void;
		/** The card's one verb. Under a mouse it waits for the pointer. */
		ride: Snippet;
	} = $props();

	const rpm = $derived(cadence && cadenceRange(flatten(workout)));

	// A road asks for no watts, so it has no shape.
	const segments = $derived(
		flatten(workout).filter((seg) => seg.kind !== 'road'),
	);
</script>

<li
	class="group sm:panel sm:panel-flush sm:hover:border-muted/40 relative flex items-center gap-3 py-2.5 transition-colors sm:flex-col-reverse sm:items-stretch sm:justify-between sm:gap-4 sm:overflow-hidden sm:pt-3"
	title={MENU_HINT}
	{@attach contextMenu(menu)}
>
	{#if segments.length > 0}
		<WorkoutShape
			{segments}
			{ftp}
			class="h-10 w-16 shrink-0 sm:h-16 sm:w-full"
		/>
	{:else}
		<span
			class="bg-ink/5 text-muted grid h-10 w-16 shrink-0 place-items-center rounded sm:h-16 sm:w-full sm:rounded-none"
		>
			<Mountain size={18} />
		</span>
	{/if}
	<div class="flex min-w-0 flex-1 items-center gap-3 sm:items-start sm:px-4">
		<div class="min-w-0 flex-1">
			<!-- Stretched over the card rather than wrapped round it, so Ride stays
			     a control of its own. -->
			<button
				onclick={onopen}
				class="line-clamp-2 text-left text-[15px] leading-5 font-semibold break-words after:absolute after:inset-0"
			>
				{workout.name}
			</button>
			<p class="text-muted num mt-0.5 text-[13px]">
				{[workoutLength(workout), focus, rpm].filter(Boolean).join(' · ')}
			</p>
			<p class="text-muted mt-1 text-[13px]">
				<EffortMark {workout} {ftp} />
			</p>
		</div>
		<div
			class="sm:pointer-fine:bg-surface-raised relative z-10 shrink-0 rounded transition-opacity sm:pointer-fine:absolute sm:pointer-fine:right-2 sm:pointer-fine:bottom-2 sm:pointer-fine:opacity-0 sm:pointer-fine:group-focus-within:opacity-100 sm:pointer-fine:group-hover:opacity-100"
		>
			{@render ride()}
		</div>
	</div>
</li>
