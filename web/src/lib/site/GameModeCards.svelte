<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import GameModePreview from './GameModePreview.svelte';
	import { GAME_MODE_LIST } from './game-modes';

	// The seven modes as cards that play (#2995). `full` is /game-modes, with
	// the rules; the landing's strip links there instead.
	let { full = false }: { full?: boolean } = $props();
</script>

<ul
	class="grid gap-4 {full
		? 'sm:grid-cols-2'
		: 'grid-cols-2 max-sm:gap-3 md:grid-cols-4'}"
>
	{#each GAME_MODE_LIST as mode (mode.slug)}
		<li
			id={full ? mode.slug : undefined}
			class="panel group flex scroll-mt-24 flex-col gap-3 {full
				? 'panel-lg'
				: ''}"
		>
			<div class="bg-surface h-20 overflow-hidden rounded-md px-2 py-1.5">
				<GameModePreview mode={mode.slug} />
			</div>
			<div>
				{#if full}
					<h2 class="text-xl font-bold">{mode.name}</h2>
				{:else}
					<a
						href="/game-modes#{mode.slug}"
						class="font-semibold group-hover:underline"
					>
						{mode.name}
					</a>
				{/if}
				<p class="text-muted mt-1 text-sm {full ? '' : 'max-sm:sr-only'}">
					{mode.line}
				</p>
			</div>
			{#if full}
				<p class="text-sm leading-relaxed">{mode.rules}</p>
				<p class="text-muted text-sm">
					<span class="text-ink">Best for:</span>
					{mode.best}
				</p>
			{/if}
		</li>
	{/each}
	{#if !full}
		<!-- Seven games leave the grid's eighth slot: the races. -->
		<li>
			<a
				href="/game-modes"
				class="panel hover:bg-ink/8 flex h-full flex-col justify-end gap-1"
			>
				<ArrowRight size={20} class="text-muted mb-auto" />
				<span class="font-semibold">And three races</span>
				<span class="text-muted text-sm max-sm:sr-only">
					On your own roads. See how they all play.
				</span>
			</a>
		</li>
	{/if}
</ul>
