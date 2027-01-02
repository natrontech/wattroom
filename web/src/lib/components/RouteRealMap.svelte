<script lang="ts">
	/**
	 * A rider's own route on its page, on the map of the land it runs through
	 * (RealMap.svelte), as the ride's Map view draws it. `children`, its
	 * outline, where the server has no map of it: a route outside the map, one
	 * that kept its heights alone, a server with no map at all.
	 */
	import type { Snippet } from 'svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { classedOf, type Climb } from '#lib/road/climbs.ts';
	import { kmTicks } from '#lib/road/draw.ts';
	import type { Road } from '#lib/road/road.ts';
	import { loadPlace } from '#lib/world/real/load.ts';

	let {
		id,
		road,
		climbs,
		children,
	}: { id: string; road: Road; climbs: Climb[]; children: Snippet } = $props();

	const drawn = $derived(
		Promise.all([loadPlace({ id }), import('#lib/world/RealMap.svelte')]).then(
			([place, { default: Map }]) => place && { place, Map },
		),
	);
</script>

{#await drawn}
	<Skeleton class="h-[300px] sm:h-[400px]" />
{:then map}
	{#if map}
		<figure class="panel panel-flush relative h-[300px] sm:h-[400px]">
			<map.Map
				place={map.place}
				{road}
				climbs={classedOf(climbs)}
				ticks={kmTicks(road.length)}
				you={false}
			/>
			<figcaption
				class="bg-surface/80 text-ink absolute top-0 left-0 rounded-br px-2 py-1 text-xs"
			>
				Only you see this map
			</figcaption>
		</figure>
	{:else}
		{@render children()}
	{/if}
{:catch}
	{@render children()}
{/await}
