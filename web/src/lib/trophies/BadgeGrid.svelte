<script lang="ts">
	// The achievement half of the shelf, on its own so a rider's page can show
	// badges without the medals beside them (#701): the trophy case counts
	// medals for a lifetime, while ADR-0024 lets a rider's page show only the
	// ones earned in crews you share. Two different rules, so two components.
	//
	// `mine` is the ADR-0027 line. Your own case shows how far along you are
	// and how many of the catalogue you hold; someone else's shows the badges
	// they have earned and nothing more — progress is their current week, and
	// a completion score is a ladder wearing a smaller hat.
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import { formatDay } from '#lib/format.ts';
	import Badge from './Badge.svelte';
	import { ACHIEVEMENTS } from './catalogue';
	import { badgesFirst, type TrophyAchievement } from './trophies';

	let {
		achievements,
		mine = true,
	}: { achievements: TrophyAchievement[]; mine?: boolean } = $props();

	const byKey = $derived(new Map(achievements.map((a) => [a.key, a])));
	const sorted = $derived(badgesFirst(ACHIEVEMENTS, achievements));
	const earned = $derived(sorted.filter((a) => byKey.get(a.key)?.earnedAt));
	// Whole rows of four before "Show all", and never an earned one behind it.
	const top = $derived(Math.max(4, Math.ceil(earned.length / 4) * 4));
	let all = $state(false);
	const shown = $derived(
		mine ? sorted.slice(0, all ? undefined : top) : earned,
	);
</script>

{#if shown.length > 0}
	<section class="@container">
		<div class="flex items-baseline gap-3">
			<h2 class="section-title">Achievements</h2>
			{#if mine}
				<span class="text-muted text-sm tabular-nums">
					{earned.length} of {ACHIEVEMENTS.length}
				</span>
			{/if}
		</div>
		<ul class="mt-5 grid grid-cols-2 gap-x-6 gap-y-8 @xl:grid-cols-4">
			{#each shown as meta (meta.key)}
				{@const state = byKey.get(meta.key)}
				<Badge
					icon={meta.icon}
					name={meta.name}
					how={meta.how}
					held={Boolean(state?.earnedAt)}
				>
					{#if state?.earnedAt}
						<p class="text-muted mt-1.5 text-xs">
							{formatDay(Date.parse(state.earnedAt), undefined, 'short')} · {meta.xp}
							XP
						</p>
					{:else}
						{#if state?.progress}
							<ProgressBar
								pct={(state.progress.have / state.progress.need) * 100}
								h="h-1"
								class="mt-3"
							/>
						{/if}
						<p
							class="text-muted mt-1.5 flex flex-wrap justify-between gap-x-2 text-xs tabular-nums"
						>
							{#if state?.progress}
								<span>
									{state.progress.have.toLocaleString()} / {state.progress.need.toLocaleString()}{meta.unit
										? ` ${meta.unit}`
										: ''}
								</span>
							{/if}
							<span>{meta.xp} XP</span>
						</p>
					{/if}
				</Badge>
			{/each}
		</ul>
		{#if mine && top < ACHIEVEMENTS.length}
			<button
				onclick={() => (all = !all)}
				aria-expanded={all}
				class="btn btn-secondary btn-xs mt-6"
			>
				{all ? 'Show fewer' : `Show all ${ACHIEVEMENTS.length}`}
			</button>
		{/if}
	</section>
{/if}
