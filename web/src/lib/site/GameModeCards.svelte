<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import GameModePreview from './GameModePreview.svelte';
	import { GAME_MODE_LIST } from './game-modes';

	// The seven modes, each playing its own toy (#2995). `full` is
	// /game-modes: one list with the rules. The landing's cards link there.
	// `lines` says the cards' one-liners in another language, by slug.
	let {
		full = false,
		lines = {},
		races = {
			title: 'And three races',
			line: 'On your own roads. See how they all play.',
		},
	}: {
		full?: boolean;
		lines?: Record<string, string>;
		races?: { title: string; line: string };
	} = $props();
</script>

{#if full}
	<ul class="divide-frame border-frame divide-y border-y">
		{#each GAME_MODE_LIST as mode (mode.slug)}
			<li
				id={mode.slug}
				class="grid scroll-mt-8 grid-cols-[6rem_1fr] items-center gap-x-5 gap-y-3 py-6 sm:grid-cols-[10rem_1fr] sm:gap-x-8 lg:grid-cols-[10rem_1fr_1.3fr]"
			>
				<div
					class="bg-surface-raised h-16 overflow-hidden rounded-lg px-2 py-1.5 sm:h-20 sm:self-start lg:self-center"
				>
					<GameModePreview mode={mode.slug} />
				</div>
				<div>
					<h3 class="text-xl font-semibold tracking-tight">{mode.name}</h3>
					<p class="text-muted mt-1">{mode.line}</p>
				</div>
				<p
					class="text-muted leading-relaxed max-sm:col-span-2 sm:col-start-2 lg:col-start-3"
				>
					{mode.rules}
				</p>
			</li>
		{/each}
	</ul>
{:else}
	<ul class="grid grid-cols-2 gap-4 max-sm:gap-3 md:grid-cols-4">
		{#each GAME_MODE_LIST as mode (mode.slug)}
			<li class="panel group flex flex-col gap-3">
				<div class="bg-surface h-20 overflow-hidden rounded-md px-2 py-1.5">
					<GameModePreview mode={mode.slug} />
				</div>
				<div>
					<a
						href="/game-modes#{mode.slug}"
						class="font-semibold group-hover:underline"
					>
						{mode.name}
					</a>
					<p class="text-muted mt-1 text-sm max-sm:sr-only">
						{lines[mode.slug] ?? mode.line}
					</p>
				</div>
			</li>
		{/each}
		<!-- Seven games leave the grid's eighth slot: the races. -->
		<li>
			<a
				href="/game-modes"
				class="panel hover:bg-ink/8 flex h-full flex-col justify-end gap-1"
			>
				<ArrowRight size={20} class="text-muted mb-auto" />
				<span class="font-semibold">{races.title}</span>
				<span class="text-muted text-sm max-sm:sr-only">
					{races.line}
				</span>
			</a>
		</li>
	</ul>
{/if}
