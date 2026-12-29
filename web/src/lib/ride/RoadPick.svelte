<script lang="ts">
	import { withBack } from '#lib/back-link.ts';
	/**
	 * Onto one of your own roads, before a free ride starts (#3027): the
	 * road becomes the free ride's grade, and its metres its record. Given `onpick` it only picks:
	 * /ride's Ride card opens it from “Change” and keeps the road itself
	 * (#3671), with where to start as its own chips.
	 */
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import Banner from '#lib/components/Banner.svelte';
	import RouteRow from '#lib/components/RouteRow.svelte';
	import WattRoomRoads from '#lib/ride/WattRoomRoads.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import type { StoredRoute } from '#lib/road/stored.ts';
	import type { FreeRide } from '#lib/ride/free-ride.svelte.ts';
	import { formatKm as km } from '#lib/format.ts';
	import { carriesOn } from '#lib/ride/road-end.ts';
	import {
		carryOnFrom,
		loadRoad,
		myRoutes,
		type RideableRoute,
		INTRO_ROAD_ID,
	} from '#lib/ride/roads.ts';

	let {
		free,
		onpick,
	}: {
		free?: FreeRide;
		onpick?: (route: RideableRoute) => void;
	} = $props();

	// Given `onpick` the button only picks, and says so: Start rides it (UX-01).
	const pickWord = $derived(onpick ? 'Pick' : 'Ride it');
	let open = $state(false);
	let routes = $state<StoredRoute[] | null>(null);
	let error = $state<string | null>(null);
	let loading = $state<string | null>(null);
	// A road the rider stopped short on last time (#3205): where to start.
	let choosing = $state.raw<{ route: RideableRoute; carry: number } | null>(
		null,
	);

	async function show() {
		open = true;
		error = null;
		routes = null;
		const result = await myRoutes();
		if (result.ok) routes = result.routes;
		else error = result.error;
	}

	async function pick(id: string) {
		loading = id;
		error = null;
		const result = await loadRoad(id);
		if (!result.ok) {
			loading = null;
			error = result.error;
			return;
		}
		if (onpick) {
			loading = null;
			onpick(result.route);
			return;
		}
		const carry = await carryOnFrom(result.route.id, result.route.road.length);
		loading = null;
		if (carry !== null) choosing = { route: result.route, carry };
		else onto(result.route, 0);
	}

	// Opened from “Change”: the list is what the rider asked for.
	if (untrack(() => onpick)) void show();

	// A free ride starts on a road, so the world is there without a pick
	// (Shell Rethink). Once per mount: a rider who leaves the road stays off it.
	if (untrack(() => free && !onpick && !free.road))
		void loadRoad(INTRO_ROAD_ID).then((result) => {
			if (result.ok && !free?.road) free?.ride(result.route, 0);
		});

	function onto(route: RideableRoute, from: number) {
		free?.ride(route, from);
		choosing = null;
		open = false;
	}
</script>

{#if free?.road}
	<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
		<span class="text-muted">Road</span>
		<span class="min-w-0 truncate font-semibold" title={free.road.name}>
			{free.road.name}
		</span>
		<!-- How far along it is the bike computer's to say (#3628). -->
		{#if !free.recording}
			<button
				onclick={() => free.leaveRoad()}
				class="btn btn-ghost btn-xs ml-auto"
			>
				Leave the road
			</button>
		{:else if carriesOn(free.road)}
			<span class="text-muted ml-auto text-xs">
				Save it, and carry on from here next time.
			</span>
		{/if}
	</div>
{:else if !free?.recording}
	{#if choosing}
		{@const { route, carry } = choosing}
		<div class="flex flex-wrap items-center gap-3">
			<span class="min-w-0 flex-1 truncate text-sm font-semibold">
				{route.name}
			</span>
			<button onclick={() => onto(route, carry)} class="btn btn-primary">
				Carry on from km {km(carry)}
			</button>
			<button onclick={() => onto(route, 0)} class="btn btn-secondary">
				From the start
			</button>
		</div>
	{:else if !open}
		<div class="flex flex-wrap items-center gap-3">
			<button onclick={show} class="btn btn-secondary">Ride a road</button>
		</div>
	{:else if error}
		<Banner tone="error">
			{error}
			{#snippet action()}
				<button onclick={show} class="btn-link text-xs">Try again</button>
			{/snippet}
		</Banner>
	{:else if routes === null}
		<Skeleton class="h-16" rows={2} />
	{:else}
		<p class="text-muted mb-1 text-[13px]">WattRoom roads</p>
		<WattRoomRoads>
			{#snippet ride(road)}
				<button
					onclick={() => void pick(road.id)}
					disabled={loading !== null}
					class="btn btn-secondary {onpick ? 'btn-lg' : 'btn-xs'}"
				>
					{loading === road.id ? 'Loading…' : pickWord}
				</button>
			{/snippet}
		</WattRoomRoads>
		<p class="text-muted mt-5 mb-1 text-[13px]">Your routes</p>
		{#if routes.length === 0}
			<p class="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
				<span class="text-muted">None yet. Import a GPX, TCX or FIT.</span>
				<a
					href={withBack(
						'/workouts/import?as=route',
						page.url.pathname + page.url.search,
					)}
					class="btn btn-secondary {onpick ? 'btn-lg' : 'btn-xs'}"
				>
					Import a route
				</a>
			</p>
		{:else}
			<ul class="divide-frame divide-y" aria-label="your routes">
				{#each routes as route (route.id)}
					<li class="min-w-0">
						<RouteRow {route} back={page.url.pathname}>
							{#snippet action()}
								<!-- In /ride's card every control is 44 px (TARGETS
							     ride-preride 7); beside a running free ride, the row's own. -->
								<button
									onclick={() => void pick(route.id)}
									disabled={loading !== null}
									class="btn btn-secondary {onpick ? 'btn-lg' : 'btn-xs'}"
								>
									{loading === route.id ? 'Loading…' : pickWord}
								</button>
							{/snippet}
						</RouteRow>
					</li>
				{/each}
			</ul>
			<!-- The next road is an import away too, not only the first (#4235). -->
			<a
				href={withBack(
					'/workouts/import?as=route',
					page.url.pathname + page.url.search,
				)}
				class="btn btn-secondary mt-3 {onpick ? 'btn-lg' : 'btn-xs'}"
			>
				Import a route
			</a>
		{/if}
	{/if}
{/if}
