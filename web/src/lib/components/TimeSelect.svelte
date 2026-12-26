<script lang="ts">
	import { TIME_LIMITS, type TimeLimit } from '#lib/workout/search.ts';

	// The time you have, the same control wherever a workout is picked.
	let {
		value = $bindable(),
		class: size = '',
	}: { value: TimeLimit; class?: string } = $props();
</script>

<select bind:value aria-label="Riding time" class="input shrink-0 {size}">
	<option value={null}>Any time</option>
	{#each TIME_LIMITS as { minutes, label } (minutes)}
		<option value={minutes}>up to {label}</option>
	{/each}
</select>
