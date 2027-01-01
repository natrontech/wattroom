<script lang="ts">
	// A level and the road to the next (docs/spec/stats.md "Titles"): the same
	// lines wherever your own level stands, so the next one is always a
	// number away. Under it, what the climb opens next.
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import {
		METAL_BG,
		TITLES,
		levelFromXp,
		levelProgress,
		metalOf,
		titleOf,
		xpForLevel,
	} from '#lib/level.ts';
	import { nextUnlock } from '#lib/lounge/unlocks.ts';

	let { xp, class: cls = '' }: { xp: number; class?: string } = $props();

	const level = $derived(levelFromXp(xp));
	const unlock = $derived(nextUnlock(level));
	const title = $derived(TITLES.find((t) => t.from > level));
</script>

<div class={cls} data-testid="level-bar">
	<p class="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
		<span class="font-medium">
			Level <span class="num font-bold">{level}</span>
			<span class="text-muted font-normal">· {titleOf(level)}</span>
		</span>
		<span class="text-muted text-[13px]">
			<span class="num">{(xpForLevel(level + 1) - xp).toLocaleString()}</span>
			XP to level {level + 1}
		</span>
	</p>
	<ProgressBar
		class="mt-1.5"
		h="h-2"
		pct={levelProgress(xp) * 100}
		fill="{METAL_BG[
			metalOf(level)
		]} transition-[width] duration-(--dur-stage) ease-(--ease-arrive)"
	/>
	{#if unlock}
		<p class="text-muted mt-1.5 text-[13px]">
			Level {unlock.level} opens the {unlock.name.toLowerCase()} for your look.
		</p>
	{:else if title}
		<p class="text-muted mt-1.5 text-[13px]">
			Level {title.from} makes you a {title.name}.
		</p>
	{/if}
</div>
