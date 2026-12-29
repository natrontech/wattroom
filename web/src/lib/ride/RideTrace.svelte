<script lang="ts">
	/**
	 * A saved ride's graph: the power over the blocks the workout asked for,
	 * the heart rate as a second, quieter line, and the minutes under both.
	 */
	import IntervalGraph from '#lib/components/IntervalGraph.svelte';
	import { heartAnchor, heartRuns } from '#lib/components/trace.ts';
	import { account } from '#lib/account.svelte.ts';
	import type { RideDetail } from './detail';
	import { graphTop, minuteTicks, traceOf } from './trace-of';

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

<!-- Edge to edge on a phone: the ride is the picture. -->
<div role="img" aria-label={label} class="-mx-4 sm:mx-0">
	<IntervalGraph
		segments={drawn.segments}
		total={drawn.total}
		elapsed={0}
		ftp={ride.ftp}
		trace={drawn.trace}
		ceiling={graphTop(drawn, ride.ftp, account.me?.lthr)}
		lthr={account.me?.lthr}
		past
	/>
	<!-- HTML, not <text>: the graph's viewBox stretches. -->
	<div class="text-muted num relative h-6 text-xs" aria-hidden="true">
		<span class="absolute top-1.5 left-0 leading-none max-sm:left-4">
			0 min
		</span>
		<!-- A minute at the very end would hang over the edge. -->
		{#each ticks.filter((m) => (m * 60) / drawn.total < 0.97) as minute (minute)}
			<span
				class="absolute top-0 flex -translate-x-1/2 flex-col items-center leading-none"
				style:left="{((minute * 60) / drawn.total) * 100}%"
			>
				<span class="bg-muted/50 mb-0.5 h-1 w-px"></span>{minute}
			</span>
		{/each}
	</div>
</div>
{#if heart}
	<ul class="text-muted mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
		<li class="flex items-center gap-2">
			<span aria-hidden="true" class="bg-ink h-0.5 w-6"></span>
			power
		</li>
		<li class="flex items-center gap-2">
			<span aria-hidden="true" class="bg-muted h-px w-6"></span>
			heart rate, {heartAnchor(account.me?.lthr)} bpm at the dashed line
		</li>
	</ul>
{/if}
