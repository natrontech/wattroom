<script lang="ts">
	// A section's eyebrow, heading and one line of why (#2995).
	let {
		eyebrow,
		title,
		lede,
		center = false,
	}: {
		eyebrow?: string;
		title: string;
		lede?: string;
		center?: boolean;
	} = $props();
</script>

<div class={center ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl'}>
	{#if eyebrow}<p class="eyebrow mb-3">{eyebrow}</p>{/if}
	<h2
		class="text-4xl leading-[1.05] font-semibold tracking-[-0.025em] text-balance sm:text-5xl"
	>
		{title}
	</h2>
	{#if lede}<p class="text-muted mt-4 text-lg leading-snug text-balance">
			{lede}
		</p>{/if}
</div>
