<script lang="ts">
	/**
	 * One ride in a list (#3053): the workout's shape, its name and what it
	 * came to. The whole row opens it, a right-click holds the rest, and a ride
	 * only this device knows offers nothing it cannot do.
	 */
	import Bike from '@lucide/svelte/icons/bike';
	import Mountain from '@lucide/svelte/icons/mountain';
	import WorkoutShape from '#lib/components/WorkoutShape.svelte';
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
	import { traceOf } from '#lib/ride/trace-of.ts';

	let {
		ride,
		server,
		highlighted = false,
		brief = false,
		forget,
		open,
	}: {
		ride: RideRecord;
		/** The server's copy; absent for a ride only this device holds. */
		server?: ServerRide;
		/** Ringed: the ride a link or the calendar pointed at. */
		highlighted?: boolean;
		/** Home's last rides: no columns of figures and no share toggle. */
		brief?: boolean;
		forget?: (ride: ServerRide) => void;
		/** What the row opens when only this device holds the ride (#4262). */
		open?: () => void;
	} = $props();
	const title = $derived(rideTitle(server ?? ride));
	const roadName = $derived(server && rideRoadName(server));
	const segments = $derived(
		server?.blocks
			? traceOf({ samples: [], blocks: server.blocks, ftp: ride.ftp }).segments
			: [],
	);
	const time = $derived(
		ride.seconds < 60
			? formatClock(ride.seconds)
			: formatDuration(ride.seconds),
	);
	// Where it was ridden (#2457), the road a workout was ridden on (#4248),
	// and how far that went (#3053).
	const place = $derived(
		[
			server?.crew && ridePlace(server),
			roadName && `on ${roadName}`,
			server?.distanceM != null &&
				kmAndClimb(server.distanceM, server.climbedM ?? 0),
		]
			.filter(Boolean)
			.join(' · '),
	);
	// The whole row is the tap target, its link or its button alike.
	const overlay =
		'focus-visible:ring-neon/60 absolute inset-0 rounded-lg focus-visible:ring-2 focus-visible:outline-none';
</script>

<!-- A device-only ride has no server to flip or delete, so its row keeps
     the browser's own menu and opens what this device holds of it. -->
<li
	id="ride-{ride.id}"
	title={server ? MENU_HINT : undefined}
	class="relative flex min-h-16 items-center gap-3 py-2.5 sm:gap-4 {highlighted
		? 'ring-z2/70 rounded-lg ring-1'
		: ''}"
	{@attach contextMenu(() => (server ? rideRowMenu(server, forget) : []))}
>
	{#if segments.length > 0}
		<WorkoutShape {segments} ftp={ride.ftp} class="h-9 w-16 shrink-0 sm:w-24" />
	{:else}
		<!-- No workout to draw: a free ride, a game, a ride from before rides
		     kept their blocks. -->
		<span
			class="bg-surface-raised text-muted grid h-9 w-16 shrink-0 place-items-center rounded sm:w-24"
		>
			{#if server?.distanceM != null}
				<Mountain size={16} />
			{:else}
				<Bike size={16} />
			{/if}
		</span>
	{/if}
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
	<div class="min-w-0 flex-1">
		<!-- One line, cut with an ellipsis: the full name is its title and the
		     ride's page. -->
		<p class="font-display truncate text-[15px] font-bold" {title}>{title}</p>
		<p class="text-muted num truncate text-xs">
			{formatDay(Date.parse(ride.startedAt), undefined, 'short')}<span
				class={brief ? '' : 'lg:hidden'}
			>
				&nbsp;· {time} · {ride.avgWatts} W
			</span>
		</p>
		{#if place}
			<p class="text-muted truncate text-xs">{place}</p>
		{/if}
		{#if server?.exportState === 'failed'}
			<!-- The one delivery state worth a mark on the row (#1553): the ride
			     page says why and has the retry. -->
			<p class="text-danger text-xs" title="Open the ride to try again">
				not on Strava
			</p>
		{/if}
	</div>
	{#if !brief}
		<!-- Fixed widths, so the figures sit in the same columns down the list. -->
		<span class="text-muted num hidden w-20 text-right text-sm lg:block">
			{time}
		</span>
		<span class="num hidden w-20 text-right text-sm lg:block">
			{ride.avgWatts}
			<span class="text-muted text-xs">W</span>
		</span>
		<span class="text-muted num hidden w-20 text-right text-sm lg:block">
			{ride.kj.toLocaleString()}
			<span class="text-xs">kJ</span>
		</span>
	{/if}
	{#if ride.executionScored === false}
		<span
			class="text-muted w-12 shrink-0 text-right lg:w-16"
			title="This workout had no power targets to score"
		>
			<span class="sr-only">not scored</span>
			<span aria-hidden="true">—</span>
		</span>
	{:else}
		<span
			class="font-display w-12 shrink-0 text-right text-lg font-bold tabular-nums lg:w-16"
			title="On target: how much of the ride you held the workout’s watts"
		>
			{Math.round(ride.execution * 100)}<span
				class="text-muted text-xs font-medium"
			>
				%
			</span>
			<span class="sr-only">on target</span>
		</span>
	{/if}
	{#if server && !brief}
		<!-- Per-ride sharing (ADR-0024): off by default, one tap to flip. A
		     lock or people, in one column down the list: the words on every row
		     drowned the rides. -->
		<ShareToggle
			ride={server}
			icon
			class="icon-btn text-muted hover:text-ink icon-btn-lg relative -mr-3"
		/>
	{/if}
</li>
