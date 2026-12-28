<script lang="ts">
	// Home's last three rides (#1333 split it out for size): each opens the
	// ride's own page (#1331), and the list links to the rest.
	import { NO_RIDES_YET, type ServerRide } from '#lib/ride/list.ts';
	import RideRow from '#lib/ride/RideRow.svelte';

	let {
		rides,
		ondelete,
	}: {
		rides: ServerRide[];
		/** Home's list forgets the ride the menu deleted. */
		ondelete?: (ride: ServerRide) => void;
	} = $props();
</script>

{#if rides.length === 0}
	<!-- Empty states teach (ux.md, #1862): the section used to vanish
	     whole, and a fresh account was never told the app keeps a ride log. -->
	<section>
		<h2 class="section-title">Last rides</h2>
		<p class="text-muted mt-2 text-sm">
			{NO_RIDES_YET}
		</p>
	</section>
{:else}
	<section>
		<div class="flex items-baseline gap-3">
			<h2 class="section-title">Last rides</h2>
			<a
				href="/history"
				class="btn-link link-standalone ml-auto text-xs pointer-coarse:-my-2.5 pointer-coarse:min-h-11"
			>
				All rides →
			</a>
		</div>
		<ul class="divide-frame mt-1 divide-y">
			{#each rides as ride (ride.id)}
				<RideRow {ride} server={ride} brief forget={ondelete} />
			{/each}
		</ul>
	</section>
{/if}
