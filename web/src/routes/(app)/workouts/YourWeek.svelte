<script lang="ts">
	/**
	 * The rider's own week (#4615): what they planned for themselves, today
	 * first, each day's workout one press from riding. Seen by them alone; a
	 * crew's sessions live on that crew's Schedule. Over the shelf it is the
	 * planned days only; on Plan (`whole`) it is all seven, the empty ones too.
	 */
	import X from '@lucide/svelte/icons/x';
	import { account } from '#lib/account.svelte.ts';
	import Banner from '#lib/components/Banner.svelte';
	import WorkoutShape from '#lib/components/WorkoutShape.svelte';
	import { formatDuration } from '#lib/format.ts';
	import { rideClick } from '#lib/nav/ask-ride.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { customWorkouts } from '#lib/workout/custom.svelte.ts';
	import { flatten } from '#lib/workout/engine.ts';
	import {
		dayLabel,
		myPlan,
		weekFrom,
		type PlannedRide,
	} from '#lib/workout/plan.svelte.ts';

	let { whole = false }: { whole?: boolean } = $props();

	const plan = myPlan();
	void plan.fresh();
	const now = new Date();
	const week = weekFrom(now);
	const any = $derived(plan.rides.length > 0);
	const days = $derived(
		whole ? week : week.filter((day) => plan.on(day).length > 0),
	);

	// A plan's shape is its workout's on the shelf; a road, which asks for no
	// watts, has none.
	const shelf = customWorkouts();
	const shapeOf = (ride: PlannedRide) => {
		const saved = shelf.byId(ride.workoutId);
		return saved
			? flatten(saved.workout).filter((seg) => seg.kind !== 'road')
			: [];
	};
	const ftp = $derived(account.me?.ftpWatts || 265);

	// Reversible, so at once with an undo (AGENTS.md product rules).
	function unplan(ride: PlannedRide) {
		void plan.remove(ride.id).then((err) => {
			if (err) toasts.push(err, { tone: 'error' });
			else
				toasts.push(`Unplanned “${ride.workoutName}”.`, {
					undo: () =>
						void plan.plan(ride.workoutId, ride.day).then((e) => {
							if (e) toasts.push(e, { tone: 'error' });
						}),
				});
		});
	}
</script>

{#snippet planned(ride: PlannedRide, day: string)}
	<div
		class="flex min-w-0 items-center gap-3 {whole
			? 'xl:bg-surface-raised xl:border-frame xl:flex-1 xl:flex-col-reverse xl:items-stretch xl:justify-between xl:gap-4 xl:overflow-hidden xl:rounded-lg xl:border xl:pt-3'
			: ''}"
	>
		<WorkoutShape
			segments={shapeOf(ride)}
			{ftp}
			class="h-10 w-16 shrink-0 {whole
				? 'max-sm:hidden xl:h-20 xl:w-full'
				: ''}"
		/>
		<div
			class="flex min-w-0 flex-1 items-center gap-2 {whole
				? 'xl:flex-col xl:items-stretch xl:gap-3 xl:px-3'
				: ''}"
		>
			<div class="min-w-0 flex-1">
				<p
					class="line-clamp-2 text-[15px] leading-5 font-semibold break-words"
					title={ride.workoutName}
				>
					{ride.workoutName}
				</p>
				<p class="text-muted num mt-0.5 text-[13px] break-words">
					{[
						!whole && dayLabel(day, now),
						ride.minutes && formatDuration(ride.minutes * 60),
						ride.coach && `from ${ride.coach}`,
					]
						.filter(Boolean)
						.join(' · ')}
				</p>
			</div>
			<div class="flex shrink-0 items-center gap-1">
				<a
					href="/ride?w={ride.workoutId}"
					onclick={(e) => rideClick(e, { pick: ride.workoutId })}
					class="btn {whole ? 'xl:flex-1' : ''} {day === week[0]
						? 'btn-primary'
						: 'btn-secondary'}"
				>
					Ride
				</a>
				<button
					onclick={() => unplan(ride)}
					class="icon-btn text-muted hover:text-ink hover:bg-ink/5 -mr-2 pointer-coarse:h-11 pointer-coarse:w-11 {whole
						? 'xl:mr-0'
						: ''}"
					aria-label="Unplan {ride.workoutName} on {dayLabel(day, now)}"
					title="Unplan"
				>
					<X size={16} />
				</button>
			</div>
		</div>
	</div>
{/snippet}

<section class={whole ? 'mt-6' : 'mt-10'} data-testid="your-week">
	{#if !whole}<h2 class="section-title">Your week</h2>{/if}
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
	{:else if plan.loaded && !any && !whole}
		<p class="text-muted mt-1 text-sm">
			Nothing planned. Open one of your workouts to put it on a day.
		</p>
	{:else if any && !whole}
		<ol
			class="max-lg:divide-frame mt-3 grid gap-x-10 max-lg:divide-y lg:grid-cols-2 2xl:grid-cols-3"
		>
			{#each days as day (day)}
				{#each plan.on(day) as ride (ride.id)}
					<li class="min-w-0 py-2.5">{@render planned(ride, day)}</li>
				{/each}
			{/each}
		</ol>
	{:else if plan.loaded}
		<!-- Seven days: rows on a phone, a week side by side on a desk. -->
		<ol
			class="divide-frame grid divide-y xl:grid-cols-7 xl:gap-3 xl:divide-y-0"
		>
			{#each days as day (day)}
				{@const rides = plan.on(day)}
				<li class="flex min-w-0 gap-3 py-3 max-xl:min-h-16 xl:flex-col xl:py-0">
					<h2
						class="w-16 shrink-0 pt-2.5 text-sm leading-5 xl:w-auto xl:pt-0 {day ===
						week[0]
							? 'font-semibold'
							: 'text-muted font-medium'}"
					>
						{dayLabel(day, now)}
					</h2>
					<div class="flex min-w-0 flex-1 flex-col gap-3">
						{#each rides as ride (ride.id)}
							{@render planned(ride, day)}
						{:else}
							<p
								class="text-muted-dim xl:bg-ink/3 pt-2.5 text-sm leading-5 xl:min-h-52 xl:flex-1 xl:rounded-lg xl:p-3"
							>
								Free
							</p>
						{/each}
					</div>
				</li>
			{/each}
		</ol>
	{/if}
</section>
