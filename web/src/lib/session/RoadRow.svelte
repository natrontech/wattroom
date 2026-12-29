<script lang="ts">
	import { loadRoad } from '#lib/ride/roads.ts';
	import type { Road } from '#lib/road/road.ts';
	import type { StoredRoute } from '#lib/road/stored.ts';

	/**
	 * The Road row on a workout pick (#3105, #3100): which of your roads the
	 * workout rides. The blocks stay as written; the pick names the road the
	 * bunch rides at the prescribed pace. A route from Strava is not offered.
	 */
	let {
		routes,
		chosen = $bindable(''),
		road = $bindable(),
	}: {
		routes: StoredRoute[];
		/** The road's id; '' for none. Given, it opens on that road (#4224). */
		chosen?: string;
		/** The chosen road, read; null for none, or while it is being read. */
		road: { id: string; road: Road } | null;
	} = $props();

	let error = $state<string | null>(null);

	async function choose(id: string) {
		chosen = id;
		road = null;
		error = null;
		if (!id) return;
		const res = await loadRoad(id);
		if (chosen !== id) return;
		if (res.ok) road = { id, road: res.route.road };
		else error = res.error;
	}
	// svelte-ignore state_referenced_locally
	if (chosen)
		void choose(
			routes.some((r) => r.id === chosen && !r.ownerOnly) ? chosen : '',
		);
</script>

<label
	class="text-muted flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[13px]"
>
	Road
	<select
		value={chosen}
		onchange={(event) => void choose(event.currentTarget.value)}
		class="input input-xs max-w-56 min-w-0"
	>
		<option value="">No road</option>
		{#each routes.filter((r) => !r.ownerOnly) as r (r.id)}
			<option value={r.id}>{r.name}</option>
		{/each}
	</select>
	{#if error}
		<span class="text-danger" role="alert">{error}</span>
	{:else if chosen && !road}
		<span aria-busy="true">Reading the road…</span>
	{/if}
</label>
