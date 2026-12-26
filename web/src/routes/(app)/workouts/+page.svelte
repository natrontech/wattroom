<script lang="ts">
	import Copy from '@lucide/svelte/icons/copy';
	import Banner from '#lib/components/Banner.svelte';
	import TimeSelect from '#lib/components/TimeSelect.svelte';
	import Gauge from '@lucide/svelte/icons/gauge';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Play from '@lucide/svelte/icons/play';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { goto, snapshot } from '$app/navigation';
	import { page } from '$app/state';
	import { api } from '#lib/api.ts';
	import { homeRoad } from '#lib/ride/home-roads.ts';
	import { account } from '#lib/account.svelte.ts';
	import { type MenuEntry } from '#lib/context-menu.svelte.ts';
	import RideOnRoute from './RideOnRoute.svelte';
	import RouteIcon from '@lucide/svelte/icons/route';
	import { device, isSpectator } from '#lib/device.svelte.ts';
	import WorkoutCard from './WorkoutCard.svelte';
	import { askRide, rideClick } from '#lib/nav/ask-ride.ts';
	import YourWeek from './YourWeek.svelte';
	import PlanOnDay from './PlanOnDay.svelte';
	import CalendarPlus from '@lucide/svelte/icons/calendar-plus';
	import { durationSeconds } from '#lib/workout/engine.ts';
	import {
		byFocus,
		focuses,
		library,
		type Focus,
	} from '#lib/workout/library.ts';
	import {
		customWorkouts,
		type CustomWorkout,
	} from '#lib/workout/custom.svelte.ts';
	import {
		fitsIn,
		fitsWords,
		workoutFound,
		type TimeLimit,
	} from '#lib/workout/search.ts';
	import type { Workout } from '#lib/workout/types.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { RAMP_TAKES } from '#lib/workout/ramp.ts';
	import {
		fetchProgression,
		suggestedFocuses,
		type Suggestion,
	} from '#lib/progression.ts';

	// The same FTP the editor draws with (#1003), so one workout is not two
	// different pictures; 265 only covers the flicker before `me` lands.
	const previewFtp = $derived(account.me?.ftpWatts || 265);

	const custom = customWorkouts();
	// Opening Workouts reads the shelf again (#4614): it may have been
	// written from outside the app since it was read.
	void custom.fresh();
	let active = $state<Focus | 'All'>('All');

	// SPEC's "suggested for today" (#222): a badge with its one-clause why —
	// hidden through the cold start (the server withholds it), never a gate.
	let suggestion = $state<Suggestion | null>(null);
	void fetchProgression().then((r) => {
		if (r.ok) suggestion = r.data?.load?.suggestion ?? null;
	});
	const suggested = $derived(suggestedFocuses(suggestion));

	// Undo over confirm (errors.md): delete now, offer the way back. Shared by
	// the card's Delete and its menu.
	function removeCustom(entry: CustomWorkout) {
		const workout = $state.snapshot(entry.workout) as Workout;
		void custom.remove(entry.id).then((err) => {
			if (err) toasts.push(err, { tone: 'error' });
			else
				toasts.push(`Deleted “${workout.name}”.`, {
					// The undo re-creates it; a refusal has to be said, or the
					// workout is gone with the toast.
					undo: () =>
						void custom.save(workout).then((r) => {
							if (r.error) toasts.push(r.error, { tone: 'error' });
						}),
				});
		});
	}

	// A card's verbs, as a menu (#486) — the same buttons the card carries.
	const rideItem = (id: string, workout: Workout) => ({
		label: 'Ride',
		icon: Play,
		onSelect: () =>
			on
				? (routeFor = { id, workout })
				: askRide({ pick: id }) || void goto(`/ride?w=${id}`),
	});
	// Any workout on one of your roads (#3594) — not from a phone spectator,
	// who rides nothing.
	const onRoads = $derived(!isSpectator(device));
	let routeFor = $state<{ id: string; workout: Workout } | null>(null);
	// Picking a workout for one road, from its route page (#3681): each
	// card's Ride opens RideOnRoute already on that road.
	const on = $derived(onRoads ? page.url.searchParams.get('on') : null);
	let onName = $state<string | null>(null);
	$effect(() => {
		onName = null;
		const id = on;
		if (!id) return;
		// One of WattRoom's roads has no route row to read (#4257).
		const home = homeRoad(id);
		if (home) {
			onName = home.name;
			return;
		}
		// ponytail: a name that could not be read leaves "your road"; picking
		// a workout reads the road again and says why it failed.
		void api<{ name: string }>(`/api/routes/${encodeURIComponent(id)}`).then(
			(res) => {
				if (id === on) onName = res.ok ? res.data.name : null;
			},
		);
	});
	const routeItems = (id: string, workout: Workout): MenuEntry[] =>
		onRoads && !on
			? [
					{
						label: 'Ride it on a route',
						icon: RouteIcon,
						onSelect: () => (routeFor = { id, workout }),
					},
				]
			: [];
	const libraryMenu = (id: string, workout: Workout): MenuEntry[] => [
		rideItem(id, workout),
		...routeItems(id, workout),
		{
			label: 'Save a copy',
			icon: Copy,
			onSelect: () => void goto(`/workouts/edit?from=${id}`),
		},
	];
	const customMenu = (entry: CustomWorkout): MenuEntry[] => [
		rideItem(entry.id, entry.workout),
		...routeItems(entry.id, entry.workout),
		{
			label: 'Plan it on a day',
			icon: CalendarPlus,
			onSelect: () => (planFor = { id: entry.id, name: entry.workout.name }),
		},
		{
			label: 'Edit',
			icon: Pencil,
			onSelect: () => void goto(`/workouts/edit?w=${entry.id}`),
		},
		'separator',
		{
			label: 'Delete',
			icon: Trash2,
			onSelect: () => removeCustom(entry),
			danger: true,
		},
	];
	// The workout being put on a day of the rider's own week (#4615).
	let planFor = $state<{ id: string; name: string } | null>(null);
	// Find it by name or by what it trains — the picker had this and the
	// page did not (#1713): your own shelf is the one list with no ceiling.
	let query = $state('');
	// The time you have, over both shelves as the search is.
	let limit = $state<TimeLimit>(null);
	// Back returns to the same place on this page, so it needs the same list.
	snapshot({
		id: 'workouts-found',
		capture: () => ({ active, query, limit }),
		restore: (found) => ({ active, query, limit } = found),
	});
	const inLibrary = (focus: Focus | 'All', within: TimeLimit) => {
		const found = (focus === 'All' ? library : byFocus(focus)).filter(
			(e) =>
				workoutFound(query, e.workout.name, e.focus, e.summary) &&
				fitsIn(durationSeconds(e.workout), within),
		);
		// With a time set, the one that fills it leads.
		return focus === 'All' || within !== null
			? found.sort(
					(a, b) =>
						(durationSeconds(a.workout) - durationSeconds(b.workout)) *
						(within === null ? 1 : -1),
				)
			: found;
	};
	const shown = $derived(inLibrary(active, limit));
	const shownCustom = $derived(
		custom.all.filter(
			(e) =>
				workoutFound(query, e.workout.name) &&
				fitsIn(durationSeconds(e.workout), limit),
		),
	);
	// What emptied a shelf, for the line that says so.
	const asked = $derived(
		[
			query.trim() && `matches “${query.trim()}”`,
			limit !== null && fitsWords(limit),
		]
			.filter(Boolean)
			.join(' and '),
	);
	// A search is for a workout: what is not one steps aside, or on a phone it
	// stands between the field and the answers.
	const searching = $derived(!!query.trim());
</script>

<svelte:head><title>Workouts · WattRoom</title></svelte:head>

<main class="page">
	<h1 class="page-title">Workouts</h1>
	<p class="page-sub">
		{library.length} curated workouts · every target scales to your FTP
	</p>

	{#if on}
		<div
			class="border-frame mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-4 py-3 text-sm"
			role="status"
		>
			<p class="min-w-0">
				Pick a workout for <span class="font-semibold">
					{onName ?? 'your road'}
				</span> · Terrain Match picks the start
			</p>
			<a
				href="/workouts/routes/{encodeURIComponent(on)}"
				class="btn btn-ghost btn-xs"
			>
				Cancel
			</a>
		</div>
	{/if}

	<!-- Its own row, above every shelf it filters (#3685), with the two doors
	     onto your shelf: here whether or not it holds anything yet, so a new
	     rider's page opens on the library and not on an empty shelf. -->
	<div class="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
		<input
			bind:value={query}
			type="search"
			placeholder="Find a workout"
			aria-label="Find a workout"
			class="input min-w-44 flex-1 sm:max-w-sm"
		/>
		<TimeSelect bind:value={limit} class="self-stretch" />
		{#if !custom.full}
			<!-- Both doors sit behind the same ceiling: an import lands on the
			     shelf exactly as a built workout does (#2327). -mr-4: the last
			     door's text, not its padding, meets the cards' right edge. -->
			<span class="-ml-4 flex flex-wrap gap-1 sm:-mr-4 sm:ml-auto">
				<a href="/workouts/edit" class="btn btn-ghost">Build a workout</a>
				<a href="/workouts/import" class="btn btn-ghost">Import a file</a>
			</span>
		{/if}
	</div>

	<!-- The rider's own week (#4615) above the shelf it is planned from;
	     absent until the shelf holds something to plan. -->
	{#if custom.loaded && custom.all.length > 0 && !searching}
		<YourWeek />
	{/if}

	<!-- Yours first: they are the ones you had to make on purpose. Only once
	     there are any (or the read failed): an empty shelf is the doors above. -->
	{#if custom.error || custom.all.length > 0 || custom.dropped > 0}
		<section class="mt-8">
			<div class="flex min-h-7 flex-wrap items-center justify-between gap-3">
				<h2 class="eyebrow">your workouts</h2>
				{#if custom.full}
					<!-- The ceiling is said where the shelf is, not discovered on the
					     editor's Save (#1414, errors.md). -->
					<span class="text-muted text-xs">
						{custom.max} workouts — the shelf is full. Delete one to build another.
					</span>
				{/if}
			</div>
			{#if custom.error}
				<!-- A shelf that could not be read is not an empty shelf (errors.md). -->
				<div class="mt-2">
					<Banner tone="error">
						{custom.error}
						{#snippet action()}
							<button
								onclick={() => void custom.retry()}
								class="btn-link text-xs"
							>
								Retry
							</button>
						{/snippet}
					</Banner>
				</div>
			{:else}
				<!-- Each shelf says when the search emptied it (#3685). -->
				{#if shownCustom.length === 0 && custom.all.length > 0}
					<p class="text-muted mt-2 text-sm">
						No workout of yours {asked}.
						{#if custom.all.some((e) => workoutFound(query, e.workout.name))}
							{@render anyTime()}
						{/if}
					</p>
				{/if}
				<ul class="mt-2 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
					{#each shownCustom as entry (entry.id)}
						<WorkoutCard
							workout={entry.workout}
							href="/ride?w={entry.id}"
							onopen={(e) => rideClick(e, { pick: entry.id })}
							ftp={previewFtp}
							summary={entry.coach && `From ${entry.coach}`}
							menu={() => customMenu(entry)}
						>
							{#snippet actions()}
								<a
									href="/workouts/edit?w={entry.id}"
									class="btn btn-ghost btn-xs"
								>
									Edit
								</a>
								{@render ride(entry.id, entry.workout)}
								<span
									role="separator"
									aria-orientation="vertical"
									class="bg-muted/40 h-4 w-px shrink-0"
								></span>
								<button
									onclick={() => removeCustom(entry)}
									class="btn btn-ghost btn-xs text-danger"
								>
									Delete
								</button>
							{/snippet}
						</WorkoutCard>
					{/each}
				</ul>
			{/if}
			{#if custom.dropped > 0}
				<p class="text-muted mt-2 text-xs">
					{custom.dropped === 1
						? 'One saved workout'
						: `${custom.dropped} saved workouts`} could not be read by this version
					and {custom.dropped === 1 ? 'is' : 'are'} not shown.
				</p>
			{/if}
		</section>
	{/if}

	<!-- /ramp retires here (ADR-0020): a ramp test is a workout you start, not
	     a destination. It keeps its own ride screen — it writes your FTP — but
	     it is reached from the shelf. -->
	{#if workoutFound(query, 'Ramp test', 'FTP test')}
		<div class="mt-8 flex min-h-7 items-center">
			<h2 class="eyebrow">measure</h2>
		</div>
		<ul class="mt-2">
			<li class="panel panel-lg flex flex-wrap items-center gap-x-4 gap-y-2">
				<Gauge size={16} class="text-muted shrink-0" />
				<div class="min-w-0 flex-1">
					<p class="font-display truncate text-base font-bold">Ramp test</p>
					<p class="text-muted mt-0.5 text-xs">
						Takes {RAMP_TAKES}. Sets your FTP, and suggests an LTHR from how it
						ended.
					</p>
				</div>
				<a href="/ramp" class="btn btn-accent btn-xs shrink-0">Start</a>
			</li>
		</ul>
	{/if}

	<div class="mt-8 flex min-h-7 items-center">
		<h2 class="eyebrow">curated</h2>
	</div>
	{#if suggestion && suggested.length > 0}
		<p class="text-muted mt-2 text-xs">
			Suggested for today:
			<span class="text-ink font-semibold">{suggested.join(' / ')}</span>
			— {suggestion.why}. Your call, always.
		</p>
	{/if}
	<div class="mt-2 flex flex-wrap gap-1">
		{#each ['All', ...focuses] as option (option)}
			<button
				onclick={() => (active = option as Focus | 'All')}
				aria-pressed={active === option}
				class="rounded px-3 py-1.5 text-xs pointer-coarse:min-h-11 {active ===
				option
					? 'bg-surface-raised text-ink'
					: 'text-muted hover:text-ink'}"
			>
				{option}
			</button>
		{/each}
	</div>

	{#if shown.length === 0}
		<p class="text-muted mt-4 text-sm">
			No curated workout {active === 'All' ? '' : `in ${active} `}{asked}.
			{#if limit !== null && inLibrary(active, null).length > 0}
				{@render anyTime()}
			{/if}
			{#if active !== 'All' && inLibrary('All', limit).length > 0}
				<button
					onclick={() => (active = 'All')}
					class="btn-link pointer-coarse:min-h-11"
				>
					Look in all of them
				</button>
			{/if}
		</p>
	{/if}
	<ul class="mt-4 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
		{#each shown as entry (entry.id)}
			<WorkoutCard
				workout={entry.workout}
				href="/ride?w={entry.id}"
				onopen={(e) => rideClick(e, { pick: entry.id })}
				ftp={previewFtp}
				focus={entry.focus}
				summary={entry.summary}
				menu={() => libraryMenu(entry.id, entry.workout)}
			>
				{#snippet badge()}
					{#if suggestion && suggested.includes(entry.focus)}
						<span class="eyebrow text-ok" title={suggestion.why}>
							suggested today
						</span>
					{/if}
				{/snippet}
				{#snippet actions()}
					{@render ride(entry.id, entry.workout)}
				{/snippet}
			</WorkoutCard>
		{/each}
	</ul>
	{#if routeFor}
		<RideOnRoute
			{...routeFor}
			road={on ?? undefined}
			onclose={() => (routeFor = null)}
		/>
	{/if}
	{#if planFor}
		<PlanOnDay
			workoutId={planFor.id}
			name={planFor.name}
			onclose={() => (planFor = null)}
		/>
	{/if}
</main>

<!-- The way back where a time emptied a shelf. -->
{#snippet anyTime()}
	<button
		onclick={() => (limit = null)}
		class="btn-link pointer-coarse:min-h-11"
	>
		Any time
	</button>
{/snippet}

<!-- A card's one visible action. Picking for a road, Ride is that road's
     (#3681); On a route and Save a copy are in the card's menu. -->
{#snippet ride(id: string, workout: Workout)}
	{#if on}
		<button
			onclick={() => (routeFor = { id, workout })}
			class="btn btn-primary btn-xs"
		>
			Ride
		</button>
	{:else}
		<!-- In a call, Ride asks with whom first (#4616); out of one it rides. -->
		<a
			href="/ride?w={id}"
			onclick={(e) => rideClick(e, { pick: id })}
			class="btn btn-primary btn-xs"
		>
			Ride
		</a>
	{/if}
{/snippet}
