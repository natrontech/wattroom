<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';

	// Questions riders actually ask, answered in the page's own text (#2995).
	// No FAQPage markup: Google dropped the rich result in 2026, and what AI
	// answers quote is the visible words. A disclosure needs no script.
	let {
		items,
		heading = 'Questions',
	}: { items: { q: string; a: string }[]; heading?: string } = $props();
</script>

<section
	class="mx-auto grid w-full max-w-6xl gap-x-10 gap-y-6 px-4 sm:px-6 lg:grid-cols-[1fr_2fr]"
>
	<h2 class="text-4xl leading-[1.05] font-semibold tracking-[-0.025em]">
		{heading}
	</h2>
	<div class="divide-frame border-frame divide-y border-y">
		{#each items as item (item.q)}
			<details class="group">
				<summary
					class="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-medium"
				>
					{item.q}
					<Plus
						size={18}
						class="text-muted shrink-0 transition-transform duration-(--dur-quick) group-open:rotate-45"
					/>
				</summary>
				<p class="text-muted max-w-2xl pb-5 leading-relaxed">{item.a}</p>
			</details>
		{/each}
	</div>
</section>
