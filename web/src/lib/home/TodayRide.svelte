<script lang="ts">
	/**
	 * Today's ride from the rider's own plan (#4615): the workout they or
	 * their coach put on today, one big press from riding it. The next one to
	 * ride leads the page as its own shape; the rest, and one already ridden,
	 * are lines that open the ride or ride it again.
	 */
	import Check from '@lucide/svelte/icons/check';
	import Play from '@lucide/svelte/icons/play';
	import WorkoutShape from '#lib/components/WorkoutShape.svelte';
	import { account } from '#lib/account.svelte.ts';
	import { formatDuration } from '#lib/format.ts';
	import { rideClick } from '#lib/nav/ask-ride.ts';
	import { customWorkouts } from '#lib/workout/custom.svelte.ts';
	import { flatten } from '#lib/workout/engine.ts';
	import type { TodayRow } from './today';

	let {
		rows,
		lead,
	}: {
		rows: TodayRow[];
		/** The first ride not ridden yet leads the page. */
		lead: boolean;
	} = $props();
	const next = $derived(lead ? rows.find((row) => !row.ridden) : undefined);
	const rest = $derived(rows.filter((row) => row !== next));

	// Its shape is the shelf's. Its room is kept while that is read, so the
	// button under it stays under the finger; a road, which asks for no watts,
	// has none.
	const shelf = customWorkouts();
	void shelf.fresh();
	const segments = $derived.by(() => {
		const saved = shelf.byId(next?.plan.workoutId ?? '');
		return saved
			? flatten(saved.workout).filter((seg) => seg.kind !== 'road')
			: [];
	});
</script>

{#snippet go({ plan, ridden }: TodayRow, cls: string)}
	<a
		href="/ride?w={plan.workoutId}"
		onclick={(e) => rideClick(e, { pick: plan.workoutId })}
		class="btn {cls}"
	>
		<Play size={15} />
		{ridden ? 'Ride it again' : 'Ride it'}
	</a>
{/snippet}

<section data-testid="today-ride">
	{#if next}
		<div class="lead-card grid items-end sm:grid-cols-[minmax(0,1fr)_auto]">
			<div class="px-4 pt-5 pb-5 sm:px-6 sm:pt-6">
				<p class="text-muted num text-sm">
					Today{next.plan.minutes
						? ` · ${formatDuration(next.plan.minutes * 60)}`
						: ''}
				</p>
				<h2 class="lead-title">{next.plan.workoutName}</h2>
			</div>
			<div class="p-4 max-sm:order-last sm:p-6">
				{@render go(next, 'btn-primary btn-lg w-full sm:min-w-36')}
			</div>
			{#if segments.length > 0 || !shelf.loaded}
				<!-- It fades into the ground it stands on. -->
				<div
					class="to-neon/25 relative bg-linear-to-b from-transparent sm:col-span-2"
				>
					<WorkoutShape
						{segments}
						ftp={account.me?.ftpWatts ?? 200}
						class="h-32 w-full opacity-90 sm:h-44"
					/>
					<div
						class="to-surface-raised/70 absolute inset-0 bg-linear-to-b from-transparent"
					></div>
				</div>
			{/if}
		</div>
	{/if}
	{#if rest.length > 0}
		<ul class="divide-frame divide-y {next ? 'mt-1' : ''}">
			{#each rest as row (row.plan.id)}
				{@const { plan, ridden } = row}
				<li class="flex min-h-16 items-center gap-3 py-2.5">
					<div class="min-w-0 flex-1">
						<p class="font-display truncate font-bold">{plan.workoutName}</p>
						{#if ridden}
							<a
								href="/history/{ridden.id}"
								class="btn-link link-standalone gap-1.5 text-xs tabular-nums pointer-coarse:min-h-11"
							>
								<Check size={13} class="text-ok shrink-0" />
								<span>
									Ridden today · {formatDuration(ridden.seconds)}
									{#if ridden.executionScored !== false}
										·
										<span class="whitespace-nowrap">
											{Math.round(ridden.execution * 100)}% on target
										</span>
									{/if}
								</span>
							</a>
						{:else}
							<p class="text-muted text-xs tabular-nums">
								Today{plan.minutes
									? ` · ${formatDuration(plan.minutes * 60)}`
									: ''}
							</p>
						{/if}
					</div>
					{@render go(row, 'btn-secondary shrink-0')}
				</li>
			{/each}
		</ul>
	{/if}
</section>
