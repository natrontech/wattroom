<script lang="ts">
	/**
	 * One workout, opened from the shelf: what it is for, its shape, how long
	 * each zone lasts, and every verb its card's menu holds.
	 */
	import type { Snippet } from 'svelte';
	import X from '@lucide/svelte/icons/x';
	import CadenceLane from '#lib/components/CadenceLane.svelte';
	import EffortMark from '#lib/components/EffortMark.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import WorkoutShape from '#lib/components/WorkoutShape.svelte';
	import WorkoutSteps from '#lib/components/WorkoutSteps.svelte';
	import ZoneLegend from '#lib/components/ZoneLegend.svelte';
	import { plannedZoneSeconds } from '#lib/components/zones.ts';
	import type { MenuItem } from '#lib/context-menu.svelte.ts';
	import { plannedLoad } from '#lib/workout/effort.ts';
	import { bandChips } from '#lib/session/workout-chips.ts';
	import type { Phase } from '#lib/workout/library.ts';
	import { flatten } from '#lib/workout/engine.ts';
	import type { Workout } from '#lib/workout/types.ts';
	import { workoutLength } from '#lib/workout/length.ts';

	let {
		workout,
		ftp,
		focus,
		summary,
		phases,
		items,
		ride,
		onclose,
	}: {
		workout: Workout;
		ftp: number;
		focus?: string;
		summary?: string;
		/** The weeks of a plan it fits; the library's, absent on your own. */
		phases?: Phase[];
		/** The card's menu without its Ride, which is the button below. */
		items: MenuItem[];
		ride: Snippet;
		onclose: () => void;
	} = $props();

	// A road asks for no watts: no shape and no zones to name.
	const segments = $derived(
		flatten(workout).filter((seg) => seg.kind !== 'road'),
	);
	const bands = $derived(bandChips(segments));
	const holdsHeart = $derived(segments.some((seg) => seg.hrHold));
	const weeks = $derived(
		phases &&
			new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(phases),
	);
</script>

<Modal label={workout.name} {onclose} class="max-w-2xl">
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
	{#if holdsHeart}
		<p class="text-muted mt-2 text-sm">
			The trainer moves the watts to keep your heart in its zone. Wear a heart
			rate strap.
		</p>
	{/if}
	<!-- How hard, what it costs, when in a plan, and what it asks of your legs
	     or heart: a road's workout says none of it. -->
	{#if segments.length > 0}
		<div
			class="text-muted mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]"
		>
			<EffortMark {workout} {ftp} class="text-ink font-medium" />
			<span class="num">Load {plannedLoad(workout, ftp)}</span>
			{#if weeks}<span>Fits {weeks} weeks</span>{/if}
			{#if bands.length > 0}<span class="num">{bands.join(', ')}</span>{/if}
		</div>
	{/if}
	{#if segments.length > 0}
		<div class="border-frame -mx-5 mt-5 border-b sm:-mx-6">
			<WorkoutShape {segments} {ftp} class="h-28 w-full sm:h-36" />
		</div>
		<CadenceLane
			{segments}
			class="-mx-5 mt-3 sm:-mx-6"
			textClass="px-5 sm:px-6"
		/>
		<div class="mt-3">
			<ZoneLegend seconds={plannedZoneSeconds(segments, ftp)} />
		</div>
		<h3 class="mt-6 text-sm font-semibold">Step by step</h3>
		<div class="mt-1"><WorkoutSteps {workout} {ftp} /></div>
	{/if}
	<!-- In view however long the steps run. -->
	<div
		class="bg-surface-raised border-frame sticky -bottom-5 -mx-5 mt-5 -mb-5 border-t px-5 pt-4 pb-3 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6"
	>
		<div class="grid">{@render ride()}</div>
		<div
			class="mt-1.5 grid grid-cols-[auto_auto] gap-x-1 sm:flex sm:flex-wrap sm:justify-center"
		>
			{#each items as item (item.label)}
				<button
					onclick={() => {
						onclose();
						item.onSelect();
					}}
					class="btn btn-ghost px-3 max-sm:justify-start max-sm:px-2 {item.danger
						? 'text-danger'
						: ''}"
				>
					{#if item.icon}<item.icon size={15} />{/if}
					{item.label}
				</button>
			{/each}
		</div>
	</div>
</Modal>
