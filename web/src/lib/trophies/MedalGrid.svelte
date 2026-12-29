<script lang="ts">
	// Medals as badges: your own shelf (#467), and a rider's from the crews
	// you share (ADR-0024). Only the kinds held; the page leaves the section
	// out when there are none.
	import Award from '@lucide/svelte/icons/award';
	import { MEDAL_META, medalName } from '#lib/medals.ts';
	import Badge from './Badge.svelte';

	let { medals }: { medals: [kind: string, count: number][] } = $props();
	const mostFirst = $derived([...medals].sort(([, a], [, b]) => b - a));
</script>

<section class="@container">
	<h2 class="section-title">Medals</h2>
	<ul class="mt-5 grid grid-cols-2 gap-x-6 gap-y-8 @xl:grid-cols-4">
		{#each mostFirst as [kind, count] (kind)}
			<Badge
				icon={Award}
				name={medalName(kind)}
				how={MEDAL_META[kind]?.criterion ?? ''}
				held
			>
				<p class="num mt-1 text-lg font-bold">× {count}</p>
			</Badge>
		{/each}
	</ul>
</section>
