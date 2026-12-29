<script lang="ts">
	/**
	 * WattRoom's own roads (#4248), above a rider's imported ones wherever a
	 * road is picked: every rider has these, so no road list starts empty.
	 * Each is the shared route row, measured off the road it builds, with what
	 * is along it in the ridden line's place; the caller gives it its Ride.
	 */
	import type { Snippet } from 'svelte';
	import RouteRow from '#lib/components/RouteRow.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import {
		LISTED_ROADS,
		homeRow,
		type HomeRoad,
	} from '#lib/ride/home-roads.ts';
	import type { StoredRoute } from '#lib/road/stored.ts';

	let {
		ride,
	}: {
		/** The row's Ride, for the caller to give. */
		ride: Snippet<[HomeRoad]>;
	} = $props();

	let rows = $state<StoredRoute[] | null>(null);
	void Promise.all(LISTED_ROADS.map(homeRow)).then((r) => (rows = r));
</script>

<ul
	aria-label="WattRoom roads"
	data-testid="wattroom-roads"
	class="divide-frame divide-y"
>
	{#each LISTED_ROADS as road (road.id)}
		{@const row = rows?.find((r) => r.id === road.id)}
		<li class="min-w-0">
			{#if row}
				<!-- The name stays plain, as a picker's does. -->
				<RouteRow route={row} note={road.story} href={null}>
					{#snippet action()}{@render ride(road)}{/snippet}
				</RouteRow>
			{:else}
				<Skeleton class="my-1 h-14" rows={1} />
			{/if}
		</li>
	{/each}
</ul>
