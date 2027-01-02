<script lang="ts">
	/**
	 * The road of a free ride in a voice channel, before it starts (#3027): its
	 * name and numbers, Change road, and where on it to start. Riding, it says
	 * only that the road carries on from here next time.
	 */
	import { untrack } from 'svelte';
	import Footprints from '@lucide/svelte/icons/footprints';
	import { page } from '$app/state';
	import { withBack } from '#lib/back-link.ts';
	import { climbsOnRoad } from '#lib/ride/climb-view.ts';
	import type { FreeRide } from '#lib/ride/free-ride.svelte.ts';
	import { carriesOn } from '#lib/ride/road-end.ts';
	import RoadPick from '#lib/ride/RoadPick.svelte';
	import RoadStarts from '#lib/ride/RoadStarts.svelte';
	import { INTRO_ROAD_ID, loadRoad } from '#lib/ride/roads.ts';
	import { gainOf } from '#lib/road/profile.ts';
	import { statLine } from '#lib/road/route-row.ts';

	let { free }: { free: FreeRide } = $props();

	const NONE = 'You set the grade or your watts yourself.';
	let picking = $state(false);
	const on = $derived(free.road);
	const route = $derived(free.route);
	const stats = $derived(
		route &&
			statLine({
				lengthM: route.road.length,
				gainM: Math.round(gainOf(route.road.heights)),
				climbs: climbsOnRoad(route.road),
			}),
	);

	// A free ride starts on a road, so the world is there without a pick
	// (Shell Rethink). Once per mount: a rider who picks No road stays off it.
	if (untrack(() => !free.road))
		void loadRoad(INTRO_ROAD_ID).then((result) => {
			if (result.ok && !free.road) free.ride(result.route, 0);
		});
</script>

{#if free.recording}
	{#if on && carriesOn(on)}
		<p class="text-muted text-2xl">
			Save it, and carry on from here next time.
		</p>
	{/if}
{:else}
	<div class="flex flex-col gap-3">
		<div class="flex items-start gap-3">
			<div class="min-w-0 flex-1">
				<p class="line-clamp-2 text-3xl leading-6 font-semibold">
					{on?.name ?? 'No road'}
				</p>
				<p class="text-muted num mt-0.5 text-2xl">{stats ?? NONE}</p>
			</div>
			<button
				onclick={() => (picking = true)}
				class="btn btn-secondary btn-lg shrink-0"
			>
				{on ? 'Change road' : 'Pick a road'}
			</button>
		</div>
		{#if on && route}
			<RoadStarts
				road={route}
				from={on.from}
				onfrom={(m) => free.ride(route, m)}
			/>
			{#if !on.borrowed}
				<a
					href={withBack(
						`/workouts/routes/${encodeURIComponent(on.id)}/scout`,
						page.url.pathname + page.url.search,
					)}
					class="btn btn-ghost -ml-4 self-start"
				>
					<Footprints size={16} /> Scout it without pedalling
				</a>
			{/if}
		{/if}
	</div>
{/if}

{#if picking}
	<RoadPick
		current={on?.id}
		none={NONE}
		onpick={(next) => {
			if (next) free.ride(next, 0);
			else free.leaveRoad();
			picking = false;
		}}
		onclose={() => (picking = false)}
	/>
{/if}
