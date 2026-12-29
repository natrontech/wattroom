<script lang="ts">
	// One line of a settings panel: what it is on the left, its control on the
	// right. `for` names the control's id, so the words are its label.
	import type { Snippet } from 'svelte';

	let {
		label,
		hint,
		error,
		for: control,
		stack = false,
		children,
	}: {
		label: string;
		/** At most one short line; a snippet where it holds a link. */
		hint?: string | Snippet;
		error?: string | null;
		for?: string;
		/** On a phone the control takes a line of its own: a text field, a row
		 * of buttons. */
		stack?: boolean;
		children?: Snippet;
	} = $props();
</script>

<div
	class="setting-row {stack
		? 'max-sm:flex-col max-sm:items-stretch max-sm:gap-2.5'
		: ''}"
>
	<div class="min-w-0">
		<svelte:element
			this={control ? 'label' : 'p'}
			for={control}
			class="block text-sm font-medium break-words"
		>
			{label}
		</svelte:element>
		{#if typeof hint === 'string'}
			<p class="text-muted mt-0.5 text-[13px] leading-snug">{hint}</p>
		{:else if hint}
			<div class="text-muted mt-0.5 text-[13px] leading-snug">
				{@render hint()}
			</div>
		{/if}
		{#if error}
			<p class="text-danger mt-1 text-[13px]" role="alert">{error}</p>
		{/if}
	</div>
	{@render children?.()}
</div>
