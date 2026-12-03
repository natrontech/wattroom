<script lang="ts">
	/**
	 * One ride in the history list (#3053, out of history/+page.svelte): the
	 * whole row opens it, a right-click holds the rest, and a ride only this
	 * device knows offers nothing it cannot do.
	 */
	import { contextMenu, MENU_HINT } from '#lib/context-menu.svelte.ts';
	import { formatClock } from '#lib/format.ts';
	import type { RideRecord } from '#lib/history.svelte.ts';
	import { kmAndClimb } from '#lib/road/profile.ts';
	import {
		ridePlace,
		rideRoadName,
		rideTitle,
		type ServerRide,
	} from '#lib/ride/list.ts';
	import { rideRowMenu } from '#lib/ride/row-menu.ts';
	import ShareToggle from '#lib/ride/ShareToggle.svelte';

	let {
		ride,
		server,
		highlighted,
		forget,
		open,
	}: {
		ride: RideRecord;
		/** The server's copy; absent for a ride only this device holds. */
		server?: ServerRide;
		/** Ringed: the ride a link or the calendar pointed at. */
		highlighted: boolean;
		forget: (ride: ServerRide) => void;
		/** What the row opens when only this device holds the ride (#4262). */
		open?: () => void;
	} = $props();
	const title = $derived(rideTitle(server ?? ride));
	const roadName = $derived(server && rideRoadName(server));
	// The whole row is the tap target, its link or its button alike.
	const overlay =
		'focus-visible:ring-neon/60 absolute inset-0 rounded-lg focus-visible:ring-2 focus-visible:outline-none';
</script>

<!-- A device-only ride has no server to flip or delete, so its row keeps
     the browser's own menu and opens what this device holds of it. -->
<li
	id="ride-{ride.id}"
	title={server ? MENU_HINT : undefined}
	class="panel relative grid grid-cols-[minmax(0,1fr)] items-baseline gap-x-4 gap-y-1 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] {highlighted
		? 'ring-z2/70 ring-1'
		: ''}"
	{@attach contextMenu(() => (server ? rideRowMenu(server, forget) : []))}
>
	{#if server}
		<!-- The whole row opens the ride (#503): a tap target the size of the
		     row, which is what a rider off the bike reaches for. Overlaid
		     rather than wrapping, so the share button stays its own control. -->
		<a href="/history/{ride.id}" class={overlay}>
			<span class="sr-only">Open {title}</span>
		</a>
	{:else if open}
		<button onclick={open} class={overlay}>
			<span class="sr-only">Open {title}</span>
		</button>
	{/if}
	<!-- One structure on every card (#3818): the name and what the ride came
	     to, then where it sits and the share toggle. The name is one line,
	     cut with an ellipsis (the full one is its title and the ride's page),
	     so every card is the same height and the grid stays even. -->
	<span
		class="font-display truncate font-bold sm:col-start-1 sm:row-start-1"
		{title}
	>
		{title}
	</span>
	<div
		class="flex flex-wrap items-baseline gap-x-4 gap-y-1 sm:col-start-1 sm:row-start-2"
	>
		{#if server?.exportState === 'failed'}
			<!-- The one delivery state worth a mark on the row (#1553): the ride
			     page says why and has the retry. Pending and delivered are the
			     normal course and stay quiet here. -->
			<span class="eyebrow text-danger" title="Open the ride to try again">
				not on Strava
			</span>
		{/if}
		<span class="text-muted text-xs">
			{new Date(ride.startedAt).toLocaleDateString()}
		</span>
		<!-- Where it was ridden (#2457): its own item, so the row's gap spaces
		     it and a narrow row wraps it whole. -->
		{#if server?.crew}
			<span class="text-muted text-xs">{ridePlace(server)}</span>
		{/if}
		<!-- A workout on a road keeps its own name; the road is said here (#4248). -->
		{#if roadName}
			<span class="text-muted truncate text-xs">on {roadName}</span>
		{/if}
		<!-- How far a road ride went and what it climbed (#3053): the server's
		     replay, on a ride that had a road. -->
		{#if server?.distanceM != null}
			<span class="text-muted num text-xs">
				{kmAndClimb(server.distanceM, server.climbedM ?? 0)}
			</span>
		{/if}
	</div>
	<!-- Fixed widths, so the figures sit in the same columns on every card. -->
	<div
		class="flex items-baseline gap-x-4 justify-self-start sm:col-start-2 sm:row-start-1 sm:gap-x-3 sm:justify-self-end"
	>
		<span class="text-muted num text-xs sm:w-14 sm:text-right">
			{formatClock(ride.seconds)}
		</span>
		<span class="num text-xs sm:w-14 sm:text-right">{ride.avgWatts} W</span>
		<span class="text-muted num text-xs sm:w-16 sm:text-right">
			{ride.kj} kJ
		</span>
		<!-- A ride whose workout prescribed no target has no execution to show;
		     the dash says so on hover rather than sitting there unexplained. -->
		<span
			class="font-display text-sm font-semibold tabular-nums sm:w-10 sm:text-right"
			title={ride.executionScored === false
				? 'This workout had no power targets to score'
				: undefined}
		>
			{ride.executionScored === false
				? '—'
				: `${Math.round(ride.execution * 100)}%`}
		</span>
	</div>
	{#if server}
		<!-- Per-ride sharing (ADR-0024): off by default, one tap to flip.
		     The same toggle the ride's own page draws (#2167). -ml-3 is the
		     button's own padding: its words, not its box, sit on the row's
		     text edge when the row stacks (#3806). -->
		<ShareToggle
			ride={server}
			class="btn btn-ghost btn-xs relative -my-1 -mr-2 -ml-3 justify-self-start sm:col-start-2 sm:row-start-2 sm:justify-self-end"
		/>
	{/if}
</li>
