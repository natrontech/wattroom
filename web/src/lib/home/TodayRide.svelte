<script lang="ts">
	/**
	 * Today's ride from the rider's own plan (#4615): the workout they or
	 * their coach put on today, one big press from riding it. Once it is
	 * ridden the row says so and opens the ride, and riding it again is the
	 * quiet button.
	 */
	import CalendarCheck from '@lucide/svelte/icons/calendar-check';
	import Check from '@lucide/svelte/icons/check';
	import Play from '@lucide/svelte/icons/play';
	import { formatDuration } from '#lib/format.ts';
	import { rideClick } from '#lib/nav/ask-ride.ts';
	import type { TodayRow } from './today';

	let {
		rows,
		lead,
	}: {
		rows: TodayRow[];
		/** Fill the button of the first ride not ridden yet. */
		lead: boolean;
	} = $props();
	const next = $derived(rows.find((row) => !row.ridden));
</script>

<section class="panel flex flex-col gap-2" data-testid="today-ride">
	<p class="eyebrow flex items-center gap-1.5">
		<CalendarCheck size={12} /> today's ride
	</p>
	{#each rows as row (row.plan.id)}
		{@const { plan, ridden } = row}
		<div class="flex flex-wrap items-center gap-3">
			<div class="min-w-0 flex-1">
				<p class="font-display truncate text-lg font-bold">
					{plan.workoutName}
				</p>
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
									{Math.round(ridden.execution * 100)}% execution
								</span>
							{/if}
						</span>
					</a>
				{:else if plan.minutes}
					<p class="text-muted text-xs tabular-nums">
						{formatDuration(plan.minutes * 60)}
					</p>
				{/if}
			</div>
			<a
				href="/ride?w={plan.workoutId}"
				onclick={(e) => rideClick(e, { pick: plan.workoutId })}
				class="btn {ridden ? '' : 'btn-lg'} {lead && row === next
					? 'btn-primary'
					: 'btn-secondary'}"
			>
				<Play size={15} />
				{ridden ? 'Ride it again' : 'Ride it'}
			</a>
		</div>
	{/each}
</section>
