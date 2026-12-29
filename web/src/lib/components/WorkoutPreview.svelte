<script lang="ts">
	import type { Snippet } from 'svelte';
	import { segmentsDuration } from '#lib/workout/engine.ts';
	import type { Segment } from '#lib/workout/types.ts';
	import IntervalGraph from './IntervalGraph.svelte';
	import ZoneLegend from './ZoneLegend.svelte';
	import { plannedZoneSeconds } from './zones';

	/**
	 * How a planned workout is drawn wherever nobody is riding it yet: its shape,
	 * and the zones that name the colours in it. One picture for the shelf, for a
	 * rider's own workouts and for a crew's next session — a stacked bar said how
	 * long each zone lasts, never what the workout looks like (#1525).
	 */
	let {
		segments,
		ftp,
		compact = false,
		names = true,
		legend = true,
		legendClass = '',
		actions,
	}: {
		segments: Segment[];
		ftp: number;
		compact?: boolean;
		names?: boolean;
		/** Off down a list whose first preview already named the colours. */
		legend?: boolean;
		/** Padding for the text row: the graph itself is often bled to a card edge. */
		legendClass?: string;
		/** What can be done with it, on the zones' own line where there is room. */
		actions?: Snippet;
	} = $props();

	const total = $derived(segmentsDuration(segments));
</script>

{#if legend}
	<div class={legendClass}>
		<ZoneLegend seconds={plannedZoneSeconds(segments, ftp)} {names} />
		{@render actions?.()}
	</div>
{/if}
<IntervalGraph {segments} {total} elapsed={0} {ftp} trace={[]} {compact} />
