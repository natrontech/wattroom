<script lang="ts">
	// One group of settings: its name and at most one line, then its rows in
	// one panel. Beside each other from `xl`, so a row's label and its control
	// stay in one glance; above each other below it.
	import type { Snippet } from 'svelte';

	let {
		title,
		hint,
		id,
		testid,
		bare = false,
		children,
	}: {
		title: string;
		hint?: string;
		/** For a link that lands here. */
		id?: string;
		testid?: string;
		/** The children bring their own panel. */
		bare?: boolean;
		children: Snippet;
	} = $props();
</script>

<section
	{id}
	data-testid={testid}
	class="mt-8 grid scroll-mt-4 gap-x-8 gap-y-3 xl:mt-10 xl:grid-cols-[13rem_minmax(0,1fr)]"
>
	<div class="max-w-prose">
		<h2 class="section-title">{title}</h2>
		{#if hint}
			<p class="text-muted mt-1 text-[13px] leading-snug">{hint}</p>
		{/if}
	</div>
	<div class="max-w-3xl min-w-0">
		{#if bare}
			{@render children()}
		{:else}
			<div class="panel panel-flush divide-frame divide-y px-4 sm:px-5">
				{@render children()}
			</div>
		{/if}
	</div>
</section>
