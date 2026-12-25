<script lang="ts">
	/**
	 * One ride in the history list (#3053, out of history/+page.svelte): the
	 * whole row opens it, a right-click holds the rest, and a ride only this
	 * device knows offers nothing it cannot do.
	 */
	import { contextMenu, MENU_HINT } from '#lib/context-menu.svelte.ts';
	import { formatClock, formatDay, formatDuration } from '#lib/format.ts';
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
	class="panel relative grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 px-5 py-4 {highlighted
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
		class="font-display truncate font-bold max-lg:col-span-2 lg:col-start-1 lg:row-start-1"
		{title}
	>
		{title}
	</span>
	<div
		class="col-start-1 flex flex-wrap items-baseline gap-x-4 gap-y-1 max-lg:row-start-3 max-lg:self-center lg:row-start-2"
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
			{formatDay(Date.parse(ride.startedAt), undefined, 'short')}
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
		class="flex items-baseline gap-x-4 max-lg:col-span-2 max-lg:row-start-2 lg:col-start-2 lg:row-start-1 lg:gap-x-3"
	>
		<span class="text-muted num text-xs lg:w-14 lg:text-right">
			{ride.seconds < 60
				? formatClock(ride.seconds)
				: formatDuration(ride.seconds)}
		</span>
		<span class="num text-xs lg:w-14 lg:text-right">{ride.avgWatts} W</span>
		<span class="text-muted num text-xs lg:w-16 lg:text-right">
			{ride.kj.toLocaleString()} kJ
		</span>
		<!-- The score says its name where the row has the room; two cards side
		     by side keep the name for the title, and the bare dash. -->
		{#if ride.executionScored === false}
			<span
				class="text-muted text-xs lg:w-24 lg:text-right xl:w-10"
				title="This workout had no power targets to score"
			>
				<span class="xl:sr-only">not scored</span>
				<span class="hidden xl:inline" aria-hidden="true">—</span>
			</span>
		{:else}
			<span
				class="lg:w-24 lg:text-right xl:w-10"
				title="Execution: how precisely you rode the workout’s targets"
			>
				<span class="font-display text-sm font-semibold tabular-nums">
					{Math.round(ride.execution * 100)}%
				</span>
				<span class="text-muted text-xs xl:sr-only">execution</span>
			</span>
		{/if}
	</div>
	{#if server}
		<!-- Per-ride sharing (ADR-0024): off by default, one tap to flip.
		     The same toggle the ride's own page draws (#2167). -ml-3 is the
		     button's own padding: its words, not its box, sit on the row's
		     text edge when the row stacks (#3806). -->
		<ShareToggle
			ride={server}
			class="btn btn-ghost btn-xs relative col-start-2 -my-1 -mr-2 -ml-3 justify-self-end max-lg:row-start-3 lg:row-start-2"
		/>
	{/if}
</li>
