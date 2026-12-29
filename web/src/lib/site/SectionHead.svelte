<script lang="ts">
	// A section's heading and one line of why (#2995). `aside`: it stands beside
	// its rows rather than over them, one size down.
	let {
		title,
		lede,
		aside = false,
	}: { title: string; lede?: string; aside?: boolean } = $props();
</script>

<div class="max-w-2xl">
	<h2
		class="text-4xl leading-[1.05] font-semibold tracking-[-0.025em] text-balance {aside
			? ''
			: 'sm:text-5xl'}"
	>
		{title}
	</h2>
	{#if lede}<p class="text-muted mt-4 text-lg leading-snug text-balance">
			{lede}
		</p>{/if}
</div>
