<script lang="ts">
	/**
	 * The rider's own week over the shelf (#4615): what they planned for the
	 * seven days from today, each one press from riding. Seen by them alone; a
	 * crew's sessions live on that crew's Schedule. All of it, and what comes
	 * after, is on Plan.
	 */
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Banner from '#lib/components/Banner.svelte';
	import { dayLabel, localDay, myPlan } from '#lib/workout/plan.svelte.ts';
	import PlannedRow from './PlannedRow.svelte';

	const plan = myPlan();
	void plan.fresh();
	const now = new Date();
</script>

<section class="mt-10" data-testid="your-week">
	<div class="flex items-center justify-between gap-4">
		<h2 class="section-title">Your week</h2>
		<a href="/workouts/plan" class="btn btn-ghost btn-xs -mr-3">
			{plan.following ? 'Your plan' : 'Training plans'}
			<ChevronRight size={14} />
		</a>
	</div>
	{#if plan.error}
		<div class="mt-3">
			<Banner tone="error">
				{plan.error}
				{#snippet action()}
					<button onclick={() => void plan.retry()} class="btn-link text-xs">
						Retry
					</button>
				{/snippet}
			</Banner>
		</div>
	{:else if plan.rides.length > 0}
		<ol
			class="max-lg:divide-frame mt-3 grid gap-x-10 max-lg:divide-y lg:grid-cols-2 2xl:grid-cols-3"
		>
			{#each plan.rides as ride (ride.id)}
				<li class="min-w-0 py-2.5">
					<PlannedRow
						{ride}
						label={dayLabel(ride.day, now)}
						leads={ride.day === localDay(now)}
					/>
				</li>
			{/each}
		</ol>
	{:else if plan.loaded}
		<p class="text-muted mt-1 text-sm">
			Nothing planned. Follow a training plan, or open a workout to put it on a
			day.
		</p>
	{/if}
</section>
