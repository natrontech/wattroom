<script lang="ts">
	import { learnCrewFaces } from '#lib/crew.ts';
	// What the crew has ridden together (#2455, ADR-0058), derived from its
	// last 90 days of recaps, then what it has planned next. "Plan it again"
	// puts a ridden workout back on the schedule, in one of the crew's voice
	// channels or none yet; starting it is the channel's.
	import { refreshAll } from '$app/navigation';
	import { navigating } from '$app/state';
	import BackLink from '#lib/components/BackLink.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Stat from '#lib/components/Stat.svelte';
	import WhenPicker from '#lib/components/WhenPicker.svelte';
	import { nextHourInput } from '#lib/components/when.ts';
	import { account } from '#lib/account.svelte.ts';
	import { crewTime, planCrewSession, planPath } from '#lib/crew-schedule.ts';
	import {
		riddenTogether,
		riddenTotals,
		workoutByName,
	} from '#lib/crew-workouts.ts';
	import { formatWhen } from '#lib/format.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { pingFollower } from '#lib/stale.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { customWorkouts } from '#lib/workout/custom.svelte.ts';
	import { buildShelf } from '#lib/workout/shelf.ts';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import Repeat from '@lucide/svelte/icons/repeat';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import RiddenCard from './RiddenCard.svelte';
	import { untrack } from 'svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	// The faces and statuses its session recaps read (ADR-0060).
	$effect(() => learnCrewFaces(data.crew?.people));

	const custom = customWorkouts();
	const ridden = $derived(riddenTogether(data.recaps, account.me?.id));
	const totals = $derived(riddenTotals(ridden));
	const ftp = $derived(account.me?.ftpWatts ?? 200);
	// Where a ridden workout's definition can come from: a plan still on the
	// schedule first — it is the crew's own copy — then the rider's shelf.
	const sources = $derived([
		...data.plans.map((p) => ({ name: p.workoutName, json: p.workoutJson })),
		...buildShelf(custom.all).map((entry) => ({
			name: entry.workout.name,
			json: JSON.stringify(entry.workout),
		})),
	]);

	// A plan or a cancellation elsewhere pings the lobby (#570): re-read —
	// unless the rider is already on their way out. SvelteKit hands an
	// invalidation the navigation token, so a ping during a click's load
	// cancelled the click and kept the rider here (#2591).
	const pinged = pingFollower(untrack(() => presence.version));
	$effect(() => {
		if (!pinged(presence.version)) return;
		if (untrack(() => navigating.to)) return;
		untrack(() => void refreshAll());
	});

	// The Schedule has them all; here they say what comes after the list above.
	const NEXT = 3;

	// One plan form open at a time, under the row it plans.
	let planning = $state<string | null>(null);
	let when = $state('');
	const usual = $derived(crewTime(data.plans));
	let channel = $state('');
	let busy = $state(false);
	let refusal = $state<string | null>(null);

	// The Schedule's picker, in one row (#2628): the next hour to start
	// from, the crew's usual time on another day, the first voice channel or none yet.
	function open(name: string) {
		planning = name;
		when = nextHourInput(usual);
		channel = data.voice[0]?.id ?? '';
		refusal = null;
	}

	async function plan(name: string, json: string) {
		if (!data.crew) return;
		busy = true;
		const res = await planCrewSession(data.crew.id, {
			workoutName: name,
			workoutJson: json,
			startsAt: new Date(when).toISOString(),
			channelId: channel || undefined,
		});
		busy = false;
		if (!res.ok) {
			refusal = res.error.message;
			return;
		}
		planning = null;
		toasts.push(`${name} is planned for ${formatWhen(res.data.startsAt)}.`);
		await refreshAll();
	}
</script>

<svelte:head>
	<title>Ridden together · {data.crew?.name ?? 'Crew'} · WattRoom</title>
</svelte:head>

<main class="page">
	{#if data.error && data.errorCode === 'not_found'}
		<Banner tone="error">
			{data.error}
			{#snippet action()}
				<a href="/home" class="btn-link text-xs">Home</a>
			{/snippet}
		</Banner>
	{:else if data.error || !data.crew}
		<Banner tone="error">
			{data.error ?? 'The crew could not be loaded.'}
			{#snippet action()}
				<button onclick={() => void refreshAll()} class="btn-link text-xs">
					Retry
				</button>
			{/snippet}
		</Banner>
	{:else}
		<BackLink
			back={{ href: `/crew/${data.crew.id}/schedule`, label: 'Schedule' }}
			class="mb-3"
		/>
		<!-- Planning starts from the crew it belongs to (ADR-0058, #2624), so a
		     crew with a history can plan something it has not ridden yet. The
		     empty state carries it below instead. -->
		<header class="page-header">
			<div class="min-w-0">
				<h1 class="page-title">Ridden together</h1>
				<p class="page-sub line-clamp-2 break-words">
					{data.crew.name} · last 90 days
				</p>
			</div>
			{#if data.plans.length > 0 || ridden.length > 0}
				<a href="/crew/{data.crew.id}/schedule?plan" class="btn btn-secondary">
					<CalendarClock size={15} /> Plan a session
				</a>
			{/if}
		</header>

		{#if ridden.length === 0}
			<div class="mt-6">
				<EmptyState>
					Workouts the crew finishes together gather here.
					{#snippet cta()}
						{#if data.plans.length === 0}
							<a
								href="/crew/{data.crew?.id}/schedule?plan"
								class="btn btn-primary"
							>
								<CalendarClock size={15} /> Plan a session
							</a>
						{/if}
					{/snippet}
				</EmptyState>
			</div>
		{:else}
			<!-- The crew's sums and your own turnout (ADR-0036), over what the
			     recaps keep: 90 days (docs/SPEC.md). -->
			<dl class="mt-8 flex flex-wrap items-end gap-x-10 gap-y-5 sm:gap-x-14">
				<Stat
					label="together"
					value={totals.seconds < 3600
						? String(Math.round(totals.seconds / 60))
						: Math.round(totals.seconds / 3600).toLocaleString()}
					unit={totals.seconds < 3600 ? 'min' : 'h'}
				/>
				<Stat
					label={totals.sessions === 1 ? 'session' : 'sessions'}
					value={String(totals.sessions)}
				/>
				<Stat
					label="you rode"
					value={String(totals.yours)}
					unit="of {totals.sessions}"
				/>
			</dl>

			<ul class="divide-frame mt-8 divide-y">
				<!-- Keyed by its newest session: a session belongs to one workout, so
				     it is unique here, and a name is nobody's key (rider-keys.test). -->
				{#each ridden as workout (workout.recaps[0].id)}
					{@const json = workoutByName(workout.name, sources)}
					{#snippet action()}
						<button
							onclick={() =>
								planning === workout.name
									? (planning = null)
									: open(workout.name)}
							aria-expanded={planning === workout.name}
							class="btn btn-secondary btn-xs shrink-0"
						>
							<Repeat size={13} /> Plan it again
						</button>
					{/snippet}
					{#snippet form()}
						{#if json && planning === workout.name}
							<div class="flex flex-wrap items-end gap-x-6 gap-y-3 pt-2 pb-4">
								<div class="min-w-0">
									<span class="eyebrow">When</span>
									<div class="mt-1">
										<WhenPicker bind:value={when} {usual} />
									</div>
								</div>
								<label class="block min-w-0">
									<span class="eyebrow">Where</span>
									<select
										bind:value={channel}
										class="input input-xs mt-1 block w-full max-w-64 text-[13px]"
									>
										{#each data.voice as v (v.id)}
											<option value={v.id}>{v.name}</option>
										{/each}
										<option value="">No channel yet</option>
									</select>
								</label>
								<button
									onclick={() => void plan(workout.name, json)}
									disabled={busy || !when}
									class="btn btn-primary shrink-0 py-1.5"
								>
									Plan it
								</button>
								{#if refusal}
									<p class="text-danger basis-full text-sm" role="alert">
										{refusal}
									</p>
								{/if}
							</div>
						{/if}
					{/snippet}
					<RiddenCard
						{workout}
						{json}
						{ftp}
						action={json ? action : undefined}
						{form}
					/>
				{/each}
			</ul>
			{#if ridden.some((workout) => !workoutByName(workout.name, sources))}
				<p class="text-muted mt-3 text-[13px]">
					“Plan it again” needs the workout on your shelf or the Schedule.
				</p>
			{/if}
		{/if}

		{#if data.plans.length > 0}
			<section class="mt-10">
				<h2 class="section-title">Planned</h2>
				<ul class="divide-frame mt-1 divide-y">
					{#each data.plans.slice(0, NEXT) as p (p.id)}
						<li>
							<!-- To its row on the Schedule, where it is answered (#2608). -->
							<a
								href={planPath(data.crew.id, p.id)}
								class="hover:bg-ink/5 -mx-2 flex min-h-14 items-center gap-3 rounded px-2 py-2"
							>
								<span class="min-w-0 flex-1">
									<span
										class="block truncate font-medium"
										title={p.workoutName}
									>
										{p.workoutName}
									</span>
									<span
										class="text-muted block truncate text-[13px] tabular-nums"
									>
										{formatWhen(
											p.startsAt,
											true,
										)}{#if p.channelName}{` · ${p.channelName}`}{/if}
									</span>
								</span>
								<ChevronRight size={16} class="text-muted shrink-0" />
							</a>
						</li>
					{/each}
				</ul>
				{#if data.plans.length > NEXT}
					<a
						href="/crew/{data.crew.id}/schedule"
						class="btn-link link-standalone mt-2 text-[13px] pointer-coarse:min-h-11"
					>
						All {data.plans.length} planned
					</a>
				{/if}
			</section>
		{/if}
	{/if}
</main>
