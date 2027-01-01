<script lang="ts">
	/**
	 * Any workout, ridden on one of your own roads (#3594): pick the road,
	 * then where on it to start — Terrain Match's proposal (#3099) or km 0,
	 * one tap apart. Blocks still end
	 * by the clock; the road is scenery the dot rides at your own watts.
	 * Opened from a route page (#3681), `road` is already picked: it opens on
	 * where to start.
	 */
	import Banner from '#lib/components/Banner.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { formatKm as km } from '#lib/format.ts';
	import RoadList from '#lib/ride/RoadList.svelte';
	import { loadRoad, type RideableRoute } from '#lib/ride/roads.ts';
	import { matchTerrain } from '#lib/road/match.ts';
	import type { Workout } from '#lib/workout/types.ts';

	let {
		id,
		workout,
		road,
		onclose,
	}: {
		id: string;
		workout: Workout;
		road?: string;
		onclose: () => void;
	} = $props();

	let error = $state<string | null>(null);
	let loading = $state(false);
	let picked = $state<{
		id: string;
		name: string;
		bestM: number | null;
	} | null>(null);

	const href = (routeId: string, fromM: number) =>
		`/ride?w=${encodeURIComponent(id)}&road=${encodeURIComponent(routeId)}&from=${Math.round(fromM)}`;

	// On a preselected road the list waits for Another route. Read once at
	// mount on purpose: a later change of `road` is not a new pick.
	async function preselected() {
		if (!road) return;
		loading = true;
		error = null;
		const result = await loadRoad(road);
		loading = false;
		if (result.ok) start(result.route);
		else error = result.error;
	}
	void preselected();

	function start(route: RideableRoute) {
		// ponytail: a reversed start needs the road ridden backwards, which
		// onRoute cannot yet say — offer the best forward start or km 0.
		const { best } = matchTerrain(route.road, workout);
		picked = {
			id: route.id,
			name: route.name,
			bestM: !best.reverse && best.startM > 0 ? best.startM : null,
		};
	}
</script>

<Modal label="Ride it on a route" {onclose}>
	<h2 class="section-title break-words">{workout.name} on a route</h2>
	<p class="text-muted mt-1 text-sm">Its blocks still end by the clock.</p>
	<div class="mt-4">
		{#if error}
			<Banner tone="error">
				{error}
				{#snippet action()}
					<button onclick={() => void preselected()} class="btn-link text-xs">
						Try again
					</button>
				{/snippet}
			</Banner>
		{:else if picked}
			<p class="text-sm">
				Where to start on <span class="font-semibold">{picked.name}</span>?
			</p>
			<div class="mt-3 flex flex-wrap gap-2">
				{#if picked.bestM !== null}
					<a href={href(picked.id, picked.bestM)} class="btn btn-primary">
						From km {km(picked.bestM)} · best match
					</a>
				{/if}
				<a
					href={href(picked.id, 0)}
					class="btn {picked.bestM === null ? 'btn-primary' : 'btn-secondary'}"
				>
					From km 0
				</a>
				<button onclick={() => (picked = null)} class="btn btn-ghost">
					Another route
				</button>
			</div>
		{:else if loading}
			<Skeleton class="h-16" rows={2} />
		{:else}
			<RoadList onpick={start} />
		{/if}
	</div>
</Modal>
