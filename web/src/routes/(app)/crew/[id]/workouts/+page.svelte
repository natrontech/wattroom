<script lang="ts">
	import { learnCrewFaces } from '#lib/crew.ts';
	// The crew's Workouts (#2455, ADR-0058): what it has planned and what it
	// has ridden together, derived from its schedule and its last 90 days of
	// recaps. "Plan it again" puts a ridden workout back on the schedule, in
	// one of the crew's voice channels or none yet; starting it is the
	// channel's.
	import { refreshAll } from '$app/navigation';
	import { navigating } from '$app/state';
	import BackLink from '#lib/components/BackLink.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import WhenPicker from '#lib/components/WhenPicker.svelte';
	import { nextHourInput } from '#lib/components/when.ts';
	import { account } from '#lib/account.svelte.ts';
	import { crewTime, planCrewSession, planPath } from '#lib/crew-schedule.ts';
	import {
		riddenTogether,
		riddenTotals,
		workoutByName,
	} from '#lib/crew-workouts.ts';
	import { formatDuration, formatWhen } from '#lib/format.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { pingFollower } from '#lib/stale.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { customWorkouts } from '#lib/workout/custom.svelte.ts';
	import { buildShelf } from '#lib/workout/shelf.ts';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import Repeat from '@lucide/svelte/icons/repeat';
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
	<title>Workouts · {data.crew?.name ?? 'Crew'} · WattRoom</title>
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
		<!-- Planning starts from the crew it belongs to (ADR-0058, #2624): the
		     same button CrewNow and Home use, so a crew with a history can
		     plan something it has not ridden yet. The empty state carries it
		     below instead. -->
		<BackLink
			back={{ href: `/crew/${data.crew.id}/schedule`, label: 'Schedule' }}
			class="mb-3"
		/>
		<header class="page-header mb-6">
			<div class="min-w-0">
				<h1 class="page-title">Workouts</h1>
				<p class="page-sub">
					What {data.crew.name} has planned and ridden together in the last 90 days.
				</p>
			</div>
			{#if data.plans.length > 0 || ridden.length > 0}
				<a
					href="/crew/{data.crew.id}/schedule?plan"
					class="btn btn-secondary btn-xs"
				>
					<CalendarClock size={13} /> Plan a session
				</a>
			{/if}
		</header>

		{#if ridden.length > 0}
			<!-- The crew's sums and your own turnout (ADR-0036), over what the
			     recaps keep: 90 days (docs/SPEC.md). -->
			<div class="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
				<div class="panel">
					<p class="eyebrow">sessions</p>
					<p class="font-display text-2xl font-bold tabular-nums">
						{totals.sessions}
					</p>
					<p class="text-muted text-[11px]">ridden together</p>
				</div>
				<div class="panel">
					<p class="eyebrow">workouts</p>
					<p class="font-display text-2xl font-bold tabular-nums">
						{totals.workouts}
					</p>
					<p class="text-muted text-[11px]">
						{totals.workouts === 1 ? 'one on repeat' : 'different ones'}
					</p>
				</div>
				<div class="panel">
					<p class="eyebrow">together</p>
					<p class="font-display text-2xl font-bold tabular-nums">
						{formatDuration(totals.seconds)}
					</p>
					<p class="text-muted text-[11px]">on the shared timeline</p>
				</div>
				<div class="panel">
					<p class="eyebrow">you rode</p>
					<p class="font-display text-2xl font-bold tabular-nums">
						{totals.yours}<span class="text-muted ml-1 text-sm">
							of {totals.sessions}
						</span>
					</p>
					<p class="text-muted text-[11px]">sessions</p>
				</div>
			</div>
		{/if}

		{#if data.plans.length === 0 && ridden.length === 0}
			<!-- Teaches, never apologizes (ux.md): what this is, and the way to
			     the first one. -->
			<div class="panel panel-xl text-center">
				<p class="text-sm">
					The workouts your crew rides together gather here — every session it
					plans, and every one it finishes.
				</p>
				<a
					href="/crew/{data.crew.id}/schedule?plan"
					class="btn btn-primary btn-lg mt-4"
				>
					<CalendarClock size={15} /> Plan a session
				</a>
			</div>
		{/if}

		{#if data.plans.length > 0}
			<h2 class="eyebrow mb-2">Planned</h2>
			<ul class="mb-8 space-y-2">
				{#each data.plans as p (p.id)}
					<li class="panel flex items-center gap-3">
						<!-- To its row on the Schedule, where it is answered (#2608). -->
						<a
							href={data.crew ? planPath(data.crew.id, p.id) : undefined}
							class="min-w-0 flex-1 hover:underline"
						>
							<span class="block truncate text-sm font-medium">
								{p.workoutName}
							</span>
							<span class="text-muted block truncate text-xs">
								{formatWhen(
									p.startsAt,
									true,
								)}{#if p.channelName}{` · ${p.channelName}`}{/if}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}

		{#if ridden.length > 0}
			<h2 class="eyebrow">Ridden together</h2>
			{#if ridden.some((workout) => !workoutByName(workout.name, sources))}
				<p class="text-muted mt-1 text-xs">
					“Plan it again” shows on a workout that is on your shelf or the crew's
					schedule. The others belong to whoever coached them.
				</p>
			{/if}
			<ul class="mt-2 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
				<!-- Keyed by its newest session: a session belongs to one workout, so
				     it is unique here, and a name is nobody's key (rider-keys.test). -->
				{#each ridden as workout (workout.recaps[0].id)}
					{@const json = workoutByName(workout.name, sources)}
					<RiddenCard {workout} {json} {ftp}>
						{#snippet actions()}
							{#if json}
								<button
									onclick={() =>
										planning === workout.name
											? (planning = null)
											: open(workout.name)}
									aria-expanded={planning === workout.name}
									class="btn btn-secondary btn-xs"
								>
									<Repeat size={13} /> Plan it again
								</button>
							{/if}
							{#if json && planning === workout.name}
								<!-- Last, or it pushes "Show its sessions" off its row. -->
								<div class="border-ink/5 order-last basis-full border-t pt-3">
									<div class="flex flex-wrap items-end gap-3">
										<div>
											<span class="eyebrow">when</span>
											<div class="mt-1">
												<WhenPicker bind:value={when} {usual} />
											</div>
										</div>
										<label class="block">
											<span class="eyebrow">where</span>
											<select bind:value={channel} class="input mt-1 block">
												{#each data.voice as v (v.id)}
													<option value={v.id}>{v.name}</option>
												{/each}
												<option value="">No channel yet</option>
											</select>
										</label>
										<button
											onclick={() => void plan(workout.name, json)}
											disabled={busy || !when}
											class="btn btn-primary btn-lg ml-auto shrink-0 disabled:opacity-40"
										>
											Plan it
										</button>
									</div>
									{#if refusal}
										<p class="text-danger mt-2 text-xs" role="alert">
											{refusal}
										</p>
									{/if}
								</div>
							{/if}
						{/snippet}
					</RiddenCard>
				{/each}
			</ul>
		{/if}
	{/if}
</main>
