<script lang="ts">
	/**
	 * A training plan's weeks by their Load, the easy ones visibly lower, each
	 * filled as far as it is ridden. With `onpick` a week is a button.
	 */
	import type { WeekSum } from '#lib/workout/training.ts';

	let {
		sums,
		done = [],
		week = 0,
		shown = 0,
		numbered = false,
		onpick,
		class: cls = 'h-10',
	}: {
		sums: WeekSum[];
		/** How much of each week is ridden, 0 to 1. */
		done?: number[];
		/** The week today is in, from 1. */
		week?: number;
		/** The week the page shows, from 1. */
		shown?: number;
		numbered?: boolean;
		onpick?: (week: number) => void;
		class?: string;
	} = $props();

	const top = $derived(Math.max(...sums.map((s) => s.load), 1));
</script>

{#snippet bar(sum: WeekSum, i: number)}
	<span class="flex w-full items-end {cls}">
		<span
			class="relative block w-full overflow-hidden rounded-t-sm {sum.phase ===
				'recovery' || sum.phase === 'taper'
				? 'bg-ink/12'
				: 'bg-ink/25'}"
			style:height="{Math.max(8, (sum.load / top) * 100)}%"
		>
			<span
				class="bg-neon absolute inset-x-0 bottom-0"
				style:height="{(done[i] ?? 0) * 100}%"
			></span>
		</span>
	</span>
{/snippet}

{#snippet number(i: number)}
	<span
		class="num mt-1 block text-center text-xs {week === i + 1
			? 'text-ink font-bold'
			: 'text-muted'}"
	>
		{i + 1}
	</span>
{/snippet}

<div
	class="grid auto-cols-fr grid-flow-col gap-1"
	role={onpick ? 'group' : 'img'}
	aria-label={onpick
		? 'Weeks'
		: `Load by week: ${sums.map((s) => s.load).join(', ')}`}
>
	{#each sums as sum, i (i)}
		{#if onpick}
			<button
				type="button"
				onclick={() => onpick(i + 1)}
				aria-pressed={shown === i + 1}
				aria-label="Week {i + 1}, {sum.phase}, Load {sum.load}, {Math.round(
					(done[i] ?? 0) * 100,
				)}% ridden"
				class="min-w-0 rounded-md px-1 pt-2 pb-1 {shown === i + 1
					? 'bg-ink/8'
					: 'hover:bg-ink/5'}"
			>
				{@render bar(sum, i)}
				{@render number(i)}
			</button>
		{:else}
			<span class="min-w-0">
				{@render bar(sum, i)}
				{#if numbered}{@render number(i)}{/if}
			</span>
		{/if}
	{/each}
</div>
