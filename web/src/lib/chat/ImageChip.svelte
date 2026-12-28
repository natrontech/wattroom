<script lang="ts">
	import X from '@lucide/svelte/icons/x';

	// The picture about to be sent, with the one way out (#279): one size,
	// whatever the picture, and there from the moment it was picked. A phone's
	// photo takes a second to shrink, and until then this is where it will be.
	let {
		preview,
		onClear,
	}: {
		/** Absent while the picture is being read. */
		preview?: string;
		onClear: () => void;
	} = $props();
</script>

<div class="relative inline-block">
	{#if preview}
		<img
			src={preview}
			alt="Ready to send"
			class="ring-ink/10 h-16 w-16 rounded-lg object-cover ring-1"
		/>
	{:else}
		<div class="skeleton h-16 w-16 rounded-lg" role="status">
			<span class="sr-only">Reading the picture</span>
		</div>
	{/if}
	<button
		type="button"
		onclick={onClear}
		class="icon-btn bg-surface-raised ring-ink/15 text-muted hover:text-ink absolute -top-1.5 -right-1.5 h-6 w-6 ring-1 pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5"
		aria-label="Remove image"
	>
		<X size={14} />
	</button>
</div>
