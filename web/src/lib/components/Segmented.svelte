<script lang="ts" generics="T extends string | boolean">
	// A choice of a few, side by side, that acts at once. More than fit on a
	// phone wrap inside the track. One weight, picked or not: a bolder label is
	// a wider one, and the track grew under the pointer.
	import type { Icon } from '#lib/icons.ts';

	let {
		options,
		value,
		label,
		onpick,
		disabled = false,
	}: {
		options: readonly {
			value: T;
			label: string;
			icon?: Icon;
			title?: string;
		}[];
		value: T;
		/** What is chosen here, for a screen reader. */
		label: string;
		onpick: (value: T) => void;
		disabled?: boolean;
	} = $props();
</script>

<div
	role="group"
	aria-label={label}
	class="bg-ink/6 flex max-w-full shrink-0 flex-wrap gap-0.5 rounded-lg p-0.5 max-sm:self-start"
>
	{#each options as option (option.value)}
		{@const on = option.value === value}
		<button
			type="button"
			onclick={() => onpick(option.value)}
			aria-pressed={on}
			title={option.title}
			{disabled}
			class="flex min-h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium disabled:cursor-not-allowed disabled:opacity-40 pointer-coarse:min-h-11 {on
				? 'bg-ink/15 text-ink'
				: 'text-muted hover:text-ink'}"
		>
			{#if option.icon}<option.icon size={14} />{/if}
			{option.label}
		</button>
	{/each}
</div>
