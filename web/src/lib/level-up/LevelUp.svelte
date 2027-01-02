<script lang="ts">
	/**
	 * The level-up card (docs/spec/stats.md "A level gained"): the ring round
	 * the old number closes, the new one stamps in on the fanfare, and under it
	 * what the level brought. Badges earned stand on the same card, or on one
	 * of their own.
	 *
	 * It waits for its moment: never over a ride, never in a window nobody
	 * looks at. And it takes nothing: no backdrop, no focus, so a rider typing
	 * or playing in the lounge goes on, and it leaves by itself.
	 */
	import { onMount, untrack } from 'svelte';
	import X from '@lucide/svelte/icons/x';
	import Shirt from '@lucide/svelte/icons/shirt';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import { account } from '#lib/account.svelte.ts';
	import LevelBar from '#lib/components/LevelBar.svelte';
	import { METAL_BG, metalOf, titleOf } from '#lib/level.ts';
	import { unlockedBetween } from '#lib/lounge/unlocks.ts';
	import { modals } from '#lib/modals.svelte.ts';
	import { prefersReducedMotion } from '#lib/motion/index.ts';
	import { DUR } from '#lib/motion/tokens.ts';
	import { enter, exit } from '#lib/motion/transitions.ts';
	import { riderLane } from '#lib/rider-lane.svelte.ts';
	import { play } from '#lib/sound/cues.ts';
	import { ACHIEVEMENTS } from '#lib/trophies/catalogue.ts';
	import { levelUps, type Earned } from './level-up.svelte';

	let { riding }: { riding: boolean } = $props();

	/** How long the card stands before it leaves by itself. */
	const STAYS_MS = 12_000;
	const PIECES = 28;
	const PAPER = ['bg-neon', 'bg-gold', 'bg-bronze', 'bg-silver'];

	$effect(() =>
		riderLane.onXp((news) => {
			account.earned(news.total);
			levelUps.won(news.badges);
		}),
	);
	$effect(() => {
		const me = account.me;
		if (me?.totalXp === undefined) return;
		const { id, totalXp } = me;
		untrack(() => levelUps.saw(id, totalXp));
	});

	let hidden = $state(false);
	onMount(() => {
		const look = () => (hidden = document.visibilityState === 'hidden');
		look();
		document.addEventListener('visibilitychange', look);
		return () => document.removeEventListener('visibilitychange', look);
	});

	let shown = $state.raw<(Earned & { xp: number }) | null>(null);
	let editing = $state(false);
	$effect(() => {
		if (shown || editing || hidden || riding || !levelUps.waiting) return;
		untrack(() => {
			const earned = levelUps.claim();
			if (!earned) return;
			shown = { ...earned, xp: account.me?.totalXp ?? 0 };
			const inMs =
				earned.level && !prefersReducedMotion.current ? DUR.stage : 0;
			play(earned.level ? 'level-up' : 'medal', {
				inMs,
				say: earned.level ? `Level ${earned.level.to}` : 'An achievement',
			});
			arm();
		});
	});

	let timer: ReturnType<typeof setTimeout> | undefined;
	function arm() {
		clearTimeout(timer);
		timer = setTimeout(close, STAYS_MS);
	}
	function close() {
		clearTimeout(timer);
		shown = null;
	}
	$effect(() => () => clearTimeout(timer));
	// A ride that starts under it takes the screen back.
	$effect(() => {
		if (riding) untrack(close);
	});

	const to = $derived(shown?.level?.to ?? 0);
	const from = $derived(shown?.level?.from ?? 0);
	const newTitle = $derived(
		shown?.level && titleOf(from) !== titleOf(to) ? titleOf(to) : '',
	);
	const unlocks = $derived(shown?.level ? unlockedBetween(from, to) : []);
	const won = $derived(
		ACHIEVEMENTS.filter((a) => shown?.badges.includes(a.key)),
	);
</script>

<svelte:window
	onkeydown={(e) => e.key === 'Escape' && shown && !modals.open && close()}
/>

<!-- Under the YouTube player (z-55 and up, WATTROOM.md), beside the toasts. -->
<div
	class="safe-p-4 pointer-events-none fixed inset-0 z-[52] grid place-items-center"
	role="status"
	aria-live="polite"
>
	{#if shown}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			in:enter={{ y: 24 }}
			out:exit={{ y: -8 }}
			data-testid="level-up"
			onpointerenter={() => clearTimeout(timer)}
			onpointerleave={arm}
			onfocusin={() => clearTimeout(timer)}
			onfocusout={arm}
			class="panel panel-lg pointer-events-auto relative w-full max-w-sm overflow-hidden rounded-2xl p-6 text-center shadow-2xl shadow-black/40"
		>
			<span aria-hidden="true" class="pointer-events-none absolute inset-0">
				{#each { length: PIECES } as _, i (i)}
					<i
						class="confetti-piece {PAPER[i % PAPER.length]}"
						style:--c-x="{Math.random() * 100}%"
						style:--c-i={(shown.level ? DUR.stage / 20 : 0) +
							Math.random() * PIECES}
						style:--c-fall="{160 + Math.random() * 200}px"
						style:animation-fill-mode="forwards"
					></i>
				{/each}
			</span>
			<button
				type="button"
				onclick={close}
				aria-label="Close"
				class="icon-btn icon-btn-sm btn-ghost absolute top-3 right-3"
			>
				<X size={16} />
			</button>

			{#if shown.level}
				<p class="eyebrow">Level up</p>
				<div class="relative mx-auto mt-4 h-32 w-32" aria-hidden="true">
					<svg viewBox="0 0 100 100" class="absolute inset-0 -rotate-90">
						<circle
							cx="50"
							cy="50"
							r="46"
							fill="none"
							stroke="color-mix(in oklab, var(--color-muted) 22%, transparent)"
							stroke-width="6"
						/>
						<circle
							class="level-ring"
							cx="50"
							cy="50"
							r="46"
							fill="none"
							pathLength="1"
							stroke="var(--color-{metalOf(to)})"
							stroke-width="6"
							stroke-dasharray="1"
						/>
					</svg>
					<span
						class="num text-muted absolute inset-3 grid place-items-center text-5xl font-bold"
					>
						{from}
					</span>
					<span
						class="level-stamp num absolute inset-3 grid place-items-center rounded-full text-6xl font-bold {METAL_BG[
							metalOf(to)
						]}"
					>
						{to}
					</span>
				</div>
				<h2 class="page-title-sm mt-4">
					<span class="sr-only">Level {to}: </span>{newTitle
						? `You are a ${newTitle}`
						: titleOf(to)}
				</h2>
				{#if newTitle}
					<p class="text-muted mt-1 text-sm">A new title, on your page.</p>
				{/if}
			{:else}
				<p class="eyebrow">
					{won.length > 1 ? 'Achievements' : 'Achievement'}
				</p>
			{/if}

			{#if won.length || unlocks.length}
				<ul class="mt-4 space-y-2 text-left">
					{#each won as badge (badge.key)}
						<li class="bg-ink/5 flex items-center gap-3 rounded-lg p-3">
							<span
								class="bg-neon text-on-neon stamp-in grid h-10 w-10 shrink-0 place-items-center rounded-full"
							>
								<badge.icon size={20} />
							</span>
							<span class="min-w-0 flex-1">
								<span class="block text-sm font-medium">{badge.name}</span>
								<span class="text-muted block text-[13px]">{badge.how}</span>
							</span>
							<span class="num shrink-0 text-sm font-bold">+{badge.xp} XP</span>
						</li>
					{/each}
					{#each unlocks as unlock (unlock.name)}
						<li class="bg-ink/5 flex items-center gap-3 rounded-lg p-3">
							<span
								class="bg-ink/10 grid h-10 w-10 shrink-0 place-items-center rounded-full"
							>
								<Sparkles size={18} />
							</span>
							<span class="min-w-0 flex-1">
								<span class="block text-sm font-medium">{unlock.name}</span>
								<span class="text-muted block text-[13px]">
									New for your look in the lounge
								</span>
							</span>
						</li>
					{/each}
				</ul>
			{/if}

			<LevelBar xp={shown.xp} class="mt-5 text-left" />

			<div class="mt-5 flex justify-center gap-2">
				{#if unlocks.length}
					<button
						type="button"
						class="btn btn-secondary"
						onclick={() => {
							editing = true;
							close();
						}}
					>
						<Shirt size={15} /> Try it on
					</button>
				{:else if won.length}
					<a href="/u/me" class="btn btn-secondary" onclick={close}>
						Your achievements
					</a>
				{/if}
				<button type="button" class="btn btn-primary" onclick={close}>
					Nice
				</button>
			</div>
		</div>
	{/if}
</div>

{#if editing}
	<!-- Fetched when it is asked for: the editor brings the lounge's drawing. -->
	{#await import('#lib/lounge/LookEditor.svelte') then { default: LookEditor }}
		<LookEditor onclose={() => (editing = false)} />
	{/await}
{/if}
