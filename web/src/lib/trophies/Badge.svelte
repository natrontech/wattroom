<script lang="ts">
	// One thing a rider holds or is on the way to: a medal or an achievement.
	// Held is a filled disc; not yet is a quiet one with a lock, never faded
	// words (#2888).
	import type { Snippet } from 'svelte';
	import Lock from '@lucide/svelte/icons/lock';
	import type { Icon } from '#lib/icons.ts';

	let {
		icon: Mark,
		name,
		how,
		held,
		children,
	}: {
		icon: Icon;
		name: string;
		how: string;
		held: boolean;
		/** What stands under the words: the date, the count, how far along. */
		children?: Snippet;
	} = $props();
</script>

<li class="min-w-0">
	<span
		class="relative grid h-14 w-14 place-items-center rounded-full {held
			? 'bg-neon text-on-neon'
			: 'bg-ink/6 text-muted'}"
	>
		<Mark size={24} />
		{#if !held}
			<span
				class="bg-surface text-muted absolute -right-1 -bottom-1 grid h-6 w-6 place-items-center rounded-full"
			>
				<Lock size={12} aria-label="Not yet" />
			</span>
		{/if}
	</span>
	<p class="mt-3 text-sm font-medium">{name}</p>
	<p class="text-muted mt-0.5 text-[13px] leading-snug first-letter:uppercase">
		{how}
	</p>
	{@render children?.()}
</li>
