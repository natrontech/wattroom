<script lang="ts">
	/**
	 * One workout, opened from the shelf: what it is for, its shape, how long
	 * each zone lasts, and every verb its card's menu holds.
	 */
	import type { Snippet } from 'svelte';
	import X from '@lucide/svelte/icons/x';
	import Modal from '#lib/components/Modal.svelte';
	import WorkoutShape from '#lib/components/WorkoutShape.svelte';
	import ZoneLegend from '#lib/components/ZoneLegend.svelte';
	import { plannedZoneSeconds } from '#lib/components/zones.ts';
	import type { MenuItem } from '#lib/context-menu.svelte.ts';
	import { flatten } from '#lib/workout/engine.ts';
	import type { Workout } from '#lib/workout/types.ts';
	import { workoutLength } from './length';

	let {
		workout,
		ftp,
		focus,
		summary,
		items,
		ride,
		onclose,
	}: {
		workout: Workout;
		ftp: number;
		focus?: string;
		summary?: string;
		/** The card's menu without its Ride, which is the button below. */
		items: MenuItem[];
		ride: Snippet;
		onclose: () => void;
	} = $props();

	// A road asks for no watts: no shape and no zones to name.
	const segments = $derived(
		flatten(workout).filter((seg) => seg.kind !== 'road'),
	);
</script>

<Modal label={workout.name} {onclose} class="max-w-xl">
	<div class="flex items-start gap-3">
		<div class="min-w-0 flex-1">
			<h2 class="page-title-sm break-words">{workout.name}</h2>
			<p class="text-muted num mt-1 text-sm">
				{workoutLength(workout)}{focus ? ` · ${focus}` : ''}
			</p>
		</div>
		<button
			onclick={onclose}
			class="icon-btn text-muted hover:text-ink -mt-1 -mr-2"
			aria-label="Close"
		>
			<X size={18} />
		</button>
	</div>
	{#if summary}<p class="mt-3 text-sm">{summary}</p>{/if}
	{#if segments.length > 0}
		<div class="border-frame -mx-5 mt-5 border-b sm:-mx-6">
			<WorkoutShape {segments} {ftp} class="h-28 w-full sm:h-36" />
		</div>
		<div class="mt-3">
			<ZoneLegend seconds={plannedZoneSeconds(segments, ftp)} />
		</div>
	{/if}
	<div class="mt-5 grid">{@render ride()}</div>
	<div class="mt-2 grid gap-x-1 sm:flex sm:flex-wrap sm:justify-center">
		{#each items as item (item.label)}
			<button
				onclick={() => {
					onclose();
					item.onSelect();
				}}
				class="btn btn-ghost max-sm:justify-start max-sm:px-2 {item.danger
					? 'text-danger'
					: ''}"
			>
				{#if item.icon}<item.icon size={15} />{/if}
				{item.label}
			</button>
		{/each}
	</div>
</Modal>
