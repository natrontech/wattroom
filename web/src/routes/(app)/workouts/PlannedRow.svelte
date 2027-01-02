<script lang="ts">
	/**
	 * One planned ride, on Workouts and on Plan: what it is, its steps a press
	 * away, and the one button that rides it. Once ridden it says so and opens
	 * the ride.
	 */
	import Check from '@lucide/svelte/icons/check';
	import { account } from '#lib/account.svelte.ts';
	import EffortMark from '#lib/components/EffortMark.svelte';
	import MoreButton from '#lib/components/MoreButton.svelte';
	import WorkoutShape from '#lib/components/WorkoutShape.svelte';
	import { confirm } from '#lib/confirm.svelte.ts';
	import type { MenuItem } from '#lib/context-menu.svelte.ts';
	import { formatDuration } from '#lib/format.ts';
	import { rideClick } from '#lib/nav/ask-ride.ts';
	import type { ServerRide } from '#lib/ride/list.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { customWorkouts } from '#lib/workout/custom.svelte.ts';
	import { flatten } from '#lib/workout/engine.ts';
	import {
		canPutBack,
		dayLabel,
		myPlan,
		planWhat,
		type PlannedRide,
	} from '#lib/workout/plan.svelte.ts';
	import { plannedWorkout } from '#lib/workout/planned.ts';
	import { RAMP_TEST } from '#lib/workout/training.ts';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import X from '@lucide/svelte/icons/x';
	import PlanOnDay from './PlanOnDay.svelte';
	import WorkoutDetail from './WorkoutDetail.svelte';

	let {
		ride,
		label,
		ridden = null,
		past = false,
		leads = false,
		onchange,
	}: {
		ride: PlannedRide;
		/** The day, where no heading says it. */
		label?: string;
		ridden?: ServerRide | null;
		/** Its day is over. */
		past?: boolean;
		/** The page's filled button. */
		leads?: boolean;
		/** After it moved or left: a page that reads more than the plan's own list. */
		onchange?: () => void;
	} = $props();

	const plan = myPlan();
	const shelf = customWorkouts();
	const ftp = $derived(account.me?.ftpWatts || 265);
	const { workout, href, pick } = $derived(
		plannedWorkout(ride, shelf, ftp, account.me?.lthr),
	);
	const test = $derived(ride.libraryId === RAMP_TEST.id);
	// A road asks for no watts and has no shape.
	const segments = $derived(
		workout ? flatten(workout).filter((seg) => seg.kind !== 'road') : [],
	);
	const day = $derived(dayLabel(ride.day, new Date()));
	let opened = $state(false);
	let moving = $state(false);

	// Reversible, so at once with an undo (AGENTS.md product rules). On a
	// day the server no longer takes nothing can be put back, so it asks first.
	async function unplan() {
		const what = planWhat(ride);
		const back = canPutBack(ride.day);
		if (
			!back &&
			!(await confirm({
				title: `Unplan ${ride.workoutName}?`,
				body: 'Its day is over, so you cannot put it back there. To ride it after all, move it to another day.',
				action: 'Unplan it',
			}))
		)
			return;
		const err = await plan.remove(ride.id);
		if (err) return void toasts.push(err, { tone: 'error' });
		onchange?.();
		toasts.push(
			`Unplanned “${ride.workoutName}”.`,
			!back
				? undefined
				: {
						undo: () =>
							void plan.plan(what, ride.day).then((e) => {
								if (e) toasts.push(e, { tone: 'error' });
								onchange?.();
							}),
					},
		);
	}
	const items = (): MenuItem[] => [
		{
			label: 'Move to another day',
			icon: CalendarClock,
			onSelect: () => (moving = true),
		},
		{ label: 'Unplan', icon: X, onSelect: () => void unplan() },
	];
</script>

{#snippet go(look: string)}
	<a {href} onclick={(e) => pick && rideClick(e, { pick })} class="btn {look}">
		Ride
	</a>
{/snippet}

<div class="flex min-w-0 items-center gap-3" data-testid="planned-ride">
	<svelte:element
		this={segments.length > 0 ? 'button' : 'div'}
		role={segments.length > 0 ? 'button' : undefined}
		onclick={segments.length > 0 ? () => (opened = true) : undefined}
		aria-label={segments.length > 0
			? `${ride.workoutName}, step by step`
			: undefined}
		class="group -my-1 -ml-2 flex min-w-0 flex-1 items-center gap-4 rounded-lg px-2 py-1 text-left {segments.length >
		0
			? 'hover:bg-ink/5'
			: ''}"
	>
		<WorkoutShape
			{segments}
			{ftp}
			class="h-10 w-16 shrink-0 rounded-sm sm:w-20 {ridden || past
				? 'opacity-45'
				: ''}"
		/>
		<span class="min-w-0 flex-1">
			<span
				class="line-clamp-2 text-[15px] leading-5 font-semibold break-words {past &&
				!ridden
					? 'text-muted'
					: ''}"
				title={ride.workoutName}
			>
				{ride.workoutName}
			</span>
			<span
				class="text-muted num mt-0.5 flex flex-wrap gap-x-2.5 text-[13px] break-words"
			>
				<span>
					{[
						label,
						ride.minutes && formatDuration(ride.minutes * 60),
						ride.coach && `from ${ride.coach}`,
						past && !ridden && 'not ridden',
					]
						.filter(Boolean)
						.join(' · ')}
				</span>
				{#if workout && !test}<EffortMark {workout} {ftp} />{/if}
			</span>
		</span>
	</svelte:element>
	{#if ridden}
		<a
			href="/history/{ridden.id}"
			class="btn btn-ghost shrink-0 gap-1.5 px-3"
			aria-label="Ridden. Open the ride"
		>
			<Check size={16} class="text-ok shrink-0" />
			{#if ridden.executionScored !== false}
				<span class="num">
					{Math.round(ridden.execution * 100)}%<span class="max-sm:sr-only">
						{' on target'}
					</span>
				</span>
			{:else}
				<span class="max-sm:sr-only">Ridden</span>
			{/if}
		</a>
	{:else}
		<div class="flex shrink-0 items-center">
			{#if !past}{@render go(leads ? 'btn-primary' : 'btn-secondary')}{/if}
			<MoreButton
				label="More for {ride.workoutName} on {day}"
				{items}
				class="-mr-2 pointer-coarse:h-11 pointer-coarse:w-11"
			/>
		</div>
	{/if}
</div>

{#if opened && workout}
	<WorkoutDetail
		{workout}
		{ftp}
		focus={day}
		items={ridden ? [] : items()}
		onclose={() => (opened = false)}
	>
		{#snippet ride()}{@render go('btn-primary btn-lg')}{/snippet}
	</WorkoutDetail>
{/if}
{#if moving}
	<PlanOnDay
		name={ride.workoutName}
		moving={ride}
		onclose={() => {
			moving = false;
			onchange?.();
		}}
	/>
{/if}
