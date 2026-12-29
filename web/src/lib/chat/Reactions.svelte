<script lang="ts">
	import CheerIcon from '#lib/components/CheerIcon.svelte';

	// What sits under a message: the reactions it has (#223). The same row in
	// a text channel and in a DM; a press toggles yours. Adding one is the
	// thread's emoji picker (#2643).
	let {
		id,
		counts = {},
		myReacts = {},
		onReact,
	}: {
		id: string;
		/** reaction key → count, for this message. */
		counts?: Record<string, number>;
		/** "id:key" → I pressed it. */
		myReacts?: Record<string, boolean>;
		onReact: (cheer: string) => void;
	} = $props();

	const shown = $derived(Object.entries(counts).filter(([, n]) => n > 0));
</script>

{#if shown.length > 0}
	<span class="mt-1.5 flex flex-wrap gap-1.5">
		{#each shown as [cheer, count] (cheer)}
			<button
				onclick={() => onReact(cheer)}
				aria-label="{cheer} {count}"
				aria-pressed={!!myReacts[`${id}:${cheer}`]}
				class="inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 text-xs tabular-nums ring-1 pointer-coarse:min-h-9 pointer-coarse:px-3 {myReacts[
					`${id}:${cheer}`
				]
					? 'ring-neon bg-neon/15'
					: 'bg-ink/6 hover:bg-ink/10 ring-transparent'}"
			>
				<CheerIcon {cheer} size={14} />{count}
			</button>
		{/each}
	</span>
{/if}
