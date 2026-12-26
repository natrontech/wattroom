<script lang="ts">
	/**
	 * A saved ride's graph: the power over the blocks the workout asked for,
	 * the heart rate as a second, quieter line, and the minutes under both.
	 */
	import IntervalGraph from '#lib/components/IntervalGraph.svelte';
	import { heartAnchor, heartRuns } from '#lib/components/trace.ts';
	import { account } from '#lib/account.svelte.ts';
	import type { RideDetail } from './detail';
	import { minuteTicks, traceOf } from './trace-of';

	let { ride }: { ride: RideDetail } = $props();

	const drawn = $derived(traceOf(ride));
	const ticks = $derived(minuteTicks(drawn.total));
	const blocks = $derived(drawn.segments.length > 0);
	const heart = $derived(heartRuns(drawn.trace).length > 0);
	const label = $derived(
		`Your power${heart ? ' and heart rate' : ''}${
			blocks ? ' over the blocks of the workout' : ''
		}, ${Math.round(drawn.total / 60)} min`,
	);
</script>

<div role="img" aria-label={label}>
	<IntervalGraph
		segments={drawn.segments}
		total={drawn.total}
		elapsed={0}
		ftp={ride.ftp}
		trace={drawn.trace}
		ceiling={drawn.ceiling}
		lthr={account.me?.lthr}
		past
	/>
	<!-- HTML, not <text>: the graph's viewBox stretches. -->
	<div class="text-muted num relative h-6 text-xs" aria-hidden="true">
		<span class="absolute top-1.5 left-0 leading-none">0 min</span>
		{#each ticks as minute (minute)}
			<span
				class="absolute top-0 flex -translate-x-1/2 flex-col items-center leading-none"
				style:left="{((minute * 60) / drawn.total) * 100}%"
			>
				<span class="bg-muted/50 mb-0.5 h-1 w-px"></span>{minute}
			</span>
		{/each}
	</div>
</div>
{#if blocks || heart}
	<ul class="text-muted mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
		{#if blocks}
			<li class="flex items-center gap-2">
				<span aria-hidden="true" class="flex h-2 w-6 opacity-60">
					<span class="bg-z2 flex-1"></span><span class="bg-z3 flex-1"
					></span><span class="bg-z5 flex-1"></span>
				</span>
				the workout
			</li>
		{/if}
		<li class="flex items-center gap-2">
			<span aria-hidden="true" class="bg-ink/70 h-0.5 w-6"></span>
			power
		</li>
		{#if heart}
			<li class="flex items-center gap-2">
				<span aria-hidden="true" class="bg-muted h-px w-6"></span>
				heart rate, {heartAnchor(account.me?.lthr)} bpm at the dashed line
			</li>
		{/if}
	</ul>
{/if}
