<script lang="ts">
	// One fader on one line (#4170): its name and what it is in a fixed column,
	// the fader, its value right-aligned. Every row shares the widths, so the
	// names keep one left edge and the values one right edge, levels and riders
	// alike. On a phone the fader takes a line of its own, as wide as a thumb
	// needs.
	import type { Snippet } from 'svelte';
	import type { Fader } from '#lib/sound/fader.ts';

	let {
		name,
		hint,
		shown,
		travel,
		value,
		onvalue,
		onrelease,
		aria,
		mark,
	}: {
		name: string;
		/** What makes this sound, in two or three words. */
		hint?: string;
		/** The value as the rider reads it: "60%", "−20%", "Off". */
		shown: string;
		travel: Fader;
		value: number;
		onvalue: (value: number) => void;
		onrelease?: () => void;
		aria?: string;
		/** Drawn after the name, e.g. a rider's status mark. */
		mark?: Snippet;
	} = $props();
</script>

<label
	class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 sm:grid-cols-[minmax(0,9.5rem)_minmax(8.5rem,1fr)_2.75rem]"
>
	<span class="min-w-0 text-sm">
		<span class="flex items-center gap-1">
			<span class="truncate" title={name}>{name}</span>
			{@render mark?.()}
		</span>
		{#if hint}
			<span class="text-muted block truncate text-[13px] leading-tight">
				{hint}
			</span>
		{/if}
	</span>
	<input
		type="range"
		{...travel}
		{value}
		oninput={(e) => onvalue(Number(e.currentTarget.value))}
		onchange={onrelease}
		aria-label={aria ?? name}
		class="min-w-0 max-sm:order-last max-sm:col-span-2 pointer-coarse:h-11!"
	/>
	<span class="font-display text-right text-sm tabular-nums">
		{shown}
	</span>
</label>
