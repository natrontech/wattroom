<script lang="ts">
	import type { Snippet } from 'svelte';

	// A disclosure that draws its content only while it is open: the changelog
	// is 79,000 words, and a closed <details> still lays every one out.
	let {
		open = false,
		summary,
		children,
		class: klass = '',
	}: {
		open?: boolean;
		summary: Snippet;
		children: Snippet;
		/** The summary row's own look. */
		class?: string;
	} = $props();
</script>

<details bind:open>
	<summary
		class="flex cursor-pointer items-center py-2.5 text-sm pointer-coarse:min-h-11 {klass}"
	>
		{@render summary()}
	</summary>
	{#if open}{@render children()}{/if}
</details>
