<script lang="ts">
	/**
	 * Where on a road to start (ADR-0062): all of it, where your last ride of
	 * it stopped short (#3205) or a link said to, and the foot of a classed
	 * climb, as the route page offers (#4235).
	 */
	import { formatKm } from '#lib/format.ts';
	import { climbsOnRoad } from '#lib/ride/climb-view.ts';
	import { carryOnFrom, type RideableRoute } from '#lib/ride/roads.ts';
	import { classedOf } from '#lib/road/climbs.ts';

	let {
		road,
		from,
		onfrom,
	}: {
		road: RideableRoute;
		/** The start picked, metres along the road. */
		from: number;
		onfrom: (m: number) => void;
	} = $props();

	let carry = $state<number | null>(null);
	$effect(() => {
		const { id, road: on, borrowed } = road;
		let gone = false;
		carry = null;
		if (!borrowed)
			void carryOnFrom(id, on.length).then((m) => {
				if (!gone) carry = m;
			});
		return () => {
			gone = true;
		};
	});

	const starts = $derived.by(() => {
		const classed = classedOf(climbsOnRoad(road.road));
		const out = new Map<number, string>();
		for (const m of [0, carry, from])
			if (m !== null && !out.has(m))
				out.set(
					m,
					m === 0
						? 'Whole road'
						: m === carry
							? `Carry on from km ${formatKm(m)}`
							: `From km ${formatKm(m)}`,
				);
		// Whole metres, as the route page's link carries them.
		classed.forEach((c, i) => {
			if (Math.round(c.startM) > 0)
				out.set(
					Math.round(c.startM),
					classed.length === 1 ? 'One climb' : `Climb ${i + 1} · ${c.cls}`,
				);
		});
		return [...out].sort(([a], [b]) => a - b);
	});
</script>

<div class="flex flex-wrap gap-2" role="group" aria-label="where to start">
	{#each starts as [m, name] (m)}
		<button
			onclick={() => onfrom(m)}
			aria-pressed={from === m}
			class="btn btn-lg {from === m ? 'btn-secondary' : 'btn-ghost'}"
		>
			{name}
		</button>
	{/each}
</div>
