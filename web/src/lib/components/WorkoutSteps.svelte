<script lang="ts">
	/**
	 * A workout step by step, in the rider's own watts: what each block asks
	 * and for how long, with a repeat drawn once around what it repeats.
	 */
	import {
		breakdown,
		type StepLine,
		type StepSet,
	} from '#lib/workout/breakdown.ts';
	import type { Workout } from '#lib/workout/types.ts';
	import ZoneDot from './ZoneDot.svelte';

	let { workout, ftp }: { workout: Workout; ftp: number } = $props();
	const lines = $derived(breakdown(workout, ftp));
</script>

{#snippet rows(list: (StepLine | StepSet)[])}
	{#each list as line, i (i)}
		{#if 'times' in line}
			<li class="border-frame my-1 flex gap-3 border-l-2 pl-3">
				<span
					class="num text-muted w-8 shrink-0 pt-1 text-[13px] font-semibold"
				>
					{line.times} ×
				</span>
				<ul class="min-w-0 flex-1">{@render rows(line.lines)}</ul>
			</li>
		{:else}
			<li class="flex items-baseline gap-3 py-1 text-[13px]">
				<ZoneDot
					zone={line.zone}
					class="size-2 translate-y-px {line.zone ? '' : 'bg-muted/40'}"
				/>
				<span class="num w-16 shrink-0">{line.length}</span>
				<span class="flex min-w-0 flex-1 flex-wrap gap-x-3">
					<span class="num {line.target ? 'font-semibold' : 'sr-only'}">
						{line.target || 'No target,'}
					</span>
					<span class="text-muted">{line.label}</span>
					{#each line.bands as band (band)}
						<span class="num text-muted">{band}</span>
					{/each}
				</span>
			</li>
		{/if}
	{/each}
{/snippet}

<ul data-testid="workout-steps">{@render rows(lines)}</ul>
