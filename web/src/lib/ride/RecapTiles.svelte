<script lang="ts">
	import Stat from '#lib/components/Stat.svelte';
	import type { RecapTile } from '#lib/ride/recap-frame.ts';

	// A few numbers side by side, on the page itself: the importer's times over
	// a road (#3684). The closing card and the ride page set theirs larger
	// (`rideFigures`).
	let {
		tiles,
		label = 'the ride in numbers',
	}: { tiles: RecapTile[]; label?: string } = $props();
</script>

<dl aria-label={label} class="flex flex-wrap gap-x-10 gap-y-4">
	{#each tiles as tile (tile.label)}
		<Stat {...tile} />
	{/each}
</dl>
