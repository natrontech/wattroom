<script lang="ts">
	/**
	 * A number that stands on the page, inside a <dl>: the figure, its unit,
	 * and what it is under it. `lead` is the one a page is about.
	 */
	let {
		label,
		value,
		unit,
		lead = false,
	}: { label: string; value: string; unit?: string; lead?: boolean } = $props();
</script>

<!-- The label comes first for a reader and sits last on the page. -->
<div class="flex min-w-0 flex-col-reverse gap-1.5">
	<dt class="text-muted text-[13px] leading-5 first-letter:uppercase">
		{label}
	</dt>
	<dd
		class="font-display leading-none font-bold whitespace-nowrap tabular-nums {lead
			? 'text-7xl tracking-tight sm:text-8xl'
			: 'text-2xl'}"
	>
		{value}{#if unit}<span
				class="text-muted ml-1 font-medium tracking-normal {lead
					? 'text-2xl'
					: 'text-xs'}"
			>
				{unit}
			</span>{/if}
	</dd>
</div>
