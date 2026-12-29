<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ControlRoute } from '#lib/protocol.ts';
	import { GAME_MODES, RACES, type GameStart } from './modes';

	/**
	 * The session picker's Games tab: the seven %FTP games, each started off
	 * a road or on one of yours (#3794), and the way to the races, which ride
	 * one (#3777, ADR-0067).
	 */
	let {
		running,
		route,
		onStart,
		onRace,
		children,
	}: {
		running: boolean;
		/** The road a game started here opens its session on; none is off a road. */
		route?: ControlRoute;
		onStart: (game: GameStart) => void;
		/** Opens the Roads tab on Race it. */
		onRace: () => void;
		/** Which road, above the games. */
		children?: Snippet;
	} = $props();
</script>

<div class="min-h-0 flex-1 overflow-y-auto px-4 py-3 md:px-5">
	{#if running}
		<p class="text-muted mb-2 text-[13px]">
			A game is already running. End it before starting another.
		</p>
	{/if}
	{@render children?.()}
	<ul class="mt-1 grid gap-x-10 md:grid-cols-2">
		{#each GAME_MODES as game (game.id)}
			<li class="border-frame flex items-center gap-3 border-b py-3">
				<game.icon size={18} class="text-muted shrink-0" />
				<div class="min-w-0 flex-1">
					<p class="text-sm font-semibold">{game.label}</p>
					<p class="text-muted mt-0.5 text-[13px] leading-snug">
						{game.blurb}
					</p>
				</div>
				<button
					onclick={() => onStart({ gameMode: game.id, route })}
					disabled={running}
					class="btn btn-secondary shrink-0"
				>
					Start game
				</button>
			</li>
		{/each}
	</ul>
	<div
		class="text-muted flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4 text-[13px]"
	>
		<p>
			Races ride one of your roads: {RACES.map((r) => r.label).join(' · ')}.
		</p>
		<button onclick={onRace} class="btn btn-secondary">Race on a road</button>
	</div>
</div>
