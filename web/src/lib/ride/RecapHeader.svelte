<script lang="ts">
	import type { Snippet } from 'svelte';

	// A finished ride's header (#3686): its name, what it was under it, and the
	// ride's actions on the same row, never last, below the fold. Every action
	// is 44 px tall here, whatever button the call site hands in.
	let {
		eyebrow,
		title,
		titleHref,
		actions,
	}: {
		/** “<weekday> · <ride kind> · Solo|<crew>” (`recapEyebrow`). */
		eyebrow: string;
		title: string;
		/** The title opens this page (a road's route page, F1). */
		titleHref?: string;
		/** Secondary actions first; the one filled button, Done, last. */
		actions?: Snippet;
	} = $props();
</script>

<header class="flex flex-wrap items-start gap-x-6 gap-y-4">
	<div class="min-w-0 flex-1 sm:min-w-72">
		<h1
			class="text-3xl leading-tight font-bold tracking-tight break-words sm:text-4xl"
		>
			{#if titleHref}
				<a
					href={titleHref}
					class="decoration-ink/30 underline decoration-1 underline-offset-4 hover:decoration-current"
				>
					{title}
				</a>
			{:else}
				{title}
			{/if}
		</h1>
		<p class="text-muted mt-1 text-sm">{eyebrow}</p>
	</div>
	{#if actions}
		<!-- Two to a row on a phone, and Done the width of both. -->
		<div
			data-testid="recap-actions"
			class="flex flex-wrap items-center gap-2 max-sm:grid max-sm:w-full max-sm:grid-cols-2 sm:justify-end lg:ml-auto [&_.btn]:min-h-11 max-sm:[&_.btn]:px-2 max-sm:[&_.btn-primary]:col-span-2"
		>
			{@render actions()}
		</div>
	{/if}
</header>
