<script lang="ts">
	/**
	 * How hard a workout is (docs/spec/workouts.md): five steps, as many inked
	 * as its level, and the word. A road's workout has none and draws nothing.
	 */
	import {
		EFFORT_WORDS,
		effortOf,
		type EffortLevel,
	} from '#lib/workout/effort.ts';
	import type { Workout } from '#lib/workout/types.ts';

	let {
		workout,
		ftp,
		class: extra = '',
	}: { workout: Workout; ftp: number; class?: string } = $props();

	const level = $derived(effortOf(workout, ftp));
	const STEPS: EffortLevel[] = [1, 2, 3, 4, 5];
</script>

{#if level}
	<span
		class="inline-flex items-center gap-1.5 whitespace-nowrap {extra}"
		data-testid="effort"
		data-level={level}
	>
		<span class="flex items-end gap-[2px]" aria-hidden="true">
			{#each STEPS as step (step)}
				<span
					class="w-[3px] rounded-[1px] {step <= level ? 'bg-ink' : 'bg-ink/20'}"
					style="height: {3 + step * 1.8}px"
				></span>
			{/each}
		</span>
		<span class="sr-only">Effort:</span>
		{EFFORT_WORDS[level - 1]}
	</span>
{/if}
