<script lang="ts">
	import Copy from '@lucide/svelte/icons/copy';
	import FileUp from '@lucide/svelte/icons/file-up';
	import Banner from '#lib/components/Banner.svelte';
	import TimeSelect from '#lib/components/TimeSelect.svelte';
	import HeartPulse from '@lucide/svelte/icons/heart-pulse';
	import Gauge from '@lucide/svelte/icons/gauge';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Play from '@lucide/svelte/icons/play';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { tick } from 'svelte';
	import { goto, snapshot } from '$app/navigation';
	import { page } from '$app/state';
	import { api } from '#lib/api.ts';
	import { homeRoad } from '#lib/ride/home-roads.ts';
	import { account } from '#lib/account.svelte.ts';
	import type { MenuEntry, MenuItem } from '#lib/context-menu.svelte.ts';
	import RideOnRoute from './RideOnRoute.svelte';
	import RouteIcon from '@lucide/svelte/icons/route';
	import Users from '@lucide/svelte/icons/users';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import WithCrew from '#lib/session/WithCrew.svelte';
	import { presence } from '#lib/presence.svelte.ts';
	import { spread } from '#lib/workout/spread.ts';
	import { device, isSpectator } from '#lib/device.svelte.ts';
	import WorkoutCard from './WorkoutCard.svelte';
	import { askRide, rideClick } from '#lib/nav/ask-ride.ts';
	import WorkoutDetail from './WorkoutDetail.svelte';
	import YourWeek from './YourWeek.svelte';
	import PlanOnDay from './PlanOnDay.svelte';
	import CalendarPlus from '@lucide/svelte/icons/calendar-plus';
	import { durationSeconds, flatten } from '#lib/workout/engine.ts';
	import {
		byFocus,
		FOCUS_ABOUT,
		focuses,
		libraryFor,
		PHASES,
		type Focus,
		type LibraryWorkout,
		type Phase,
	} from '#lib/workout/library.ts';
	import {
		EFFORT_WORDS,
		effortOf,
		type EffortLevel,
	} from '#lib/workout/effort.ts';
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
	import { fetchProgression, type Progression } from '#lib/progression.ts';
	import { suggestWorkouts } from '#lib/workout/suggest.ts';
	import {
		dayLabel,
		localDay,
		myPlan,
		type PlanWhat,
	} from '#lib/workout/plan.svelte.ts';
	import { RAMP_TEST } from '#lib/workout/training.ts';

	// The same FTP the editor draws with (#1003), so one workout is not two
	// different pictures; 265 only covers the flicker before `me` lands.
	const previewFtp = $derived(account.me?.ftpWatts || 265);
	// The heart-rate workouts are written in this rider's own zones.
	const lthr = $derived(account.me?.lthr);

	const custom = customWorkouts();
	// Opening Workouts reads the shelf again (#4614): it may have been
	// written from outside the app since it was read.
	void custom.fresh();
	let active = $state<Focus | 'All'>('All');
	// How hard, and the week of a plan it is for; null for any.
	let effort = $state<EffortLevel | null>(null);
	let phase = $state<Phase | null>(null);

	// SPEC's "suggested for today" (#222): a badge with its one-clause why —
	// hidden through the cold start (the server withholds it), never a gate.
	let progression = $state.raw<Progression | null>(null);
	void fetchProgression().then((r) => {
		if (r.ok) progression = r.data;
	});
	const suggestion = $derived(progression?.load?.suggestion);

	// Undo over confirm (errors.md): delete now, offer the way back.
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

	// The workout opened from its card: what it is for and every verb.
	let opened = $state<{
		id: string;
		workout: Workout;
		focus?: string;
		summary?: string;
		phases?: Phase[];
		menu: () => MenuEntry[];
	} | null>(null);

	// A card's verbs, as a menu (#486).
	const rideItem = (id: string, workout: Workout) => ({
		label: day ? 'Plan' : 'Ride',
		icon: day ? CalendarPlus : Play,
		onSelect: () =>
			day
				? void place(whatOf(id, workout), workout.name, day)
				: on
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
	// Picking one for a day of the plan, from the Plan page: each card's
	// button puts it there and goes back.
	const plan = myPlan();
	const today = new Date();
	const day = $derived.by(() => {
		const asked = page.url.searchParams.get('day') ?? '';
		return !on && /^\d{4}-\d{2}-\d{2}$/.test(asked) && asked >= localDay(today)
			? asked
			: null;
	});
	let placing = $state(false);
	async function place(what: PlanWhat, name: string, to: string) {
		placing = true;
		const err = await plan.plan(what, to);
		placing = false;
		if (err) return void toasts.push(err, { tone: 'error' });
		toasts.push(
			`“${name}” planned for ${dayLabel(to, today).replace(/^To/, 'to')}.`,
		);
		await goto(`/workouts/plan?week=${to}`);
	}
	/** A workout of this page as the plan names it: on the shelf, or the library's. */
	const whatOf = (id: string, workout: Workout): PlanWhat =>
		custom.byId(id)
			? { workoutId: id }
			: {
					libraryId: id,
					name: workout.name,
					minutes: Math.round(durationSeconds(workout) / 60),
				};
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
		onRoads && !on && !day
			? [
					{
						label: 'Ride on a route',
						icon: RouteIcon,
						onSelect: () => (routeFor = { id, workout }),
					},
				]
			: [];
	// Put it on a day of your own; picking for one, the card's button does.
	const planItems = (id: string, workout: Workout): MenuEntry[] =>
		day
			? []
			: [
					{
						label: 'Plan it on a day',
						icon: CalendarPlus,
						onSelect: () =>
							(planFor = { what: whatOf(id, workout), name: workout.name }),
					},
				];
	// With a crew: none to take it to, or a heart-rate hold, which rides
	// alone, and there is no such verb.
	let crewFor = $state<{ pick: string; name: string } | null>(null);
	const crewItems = (id: string, workout: Workout): MenuEntry[] =>
		presence.crews.length > 0 &&
		!on &&
		!day &&
		!flatten(workout).some((seg) => seg.hrHold)
			? [
					{
						label: 'Ride with a crew',
						icon: Users,
						onSelect: () => (crewFor = { pick: id, name: workout.name }),
					},
				]
			: [];
	const libraryMenu = (id: string, workout: Workout): MenuEntry[] => [
		rideItem(id, workout),
		...crewItems(id, workout),
		...routeItems(id, workout),
		...planItems(id, workout),
		{
			label: 'Save a copy',
			icon: Copy,
			onSelect: () => void goto(`/workouts/edit?from=${id}`),
		},
	];
	const customMenu = (entry: CustomWorkout): MenuEntry[] => [
		rideItem(entry.id, entry.workout),
		...crewItems(entry.id, entry.workout),
		...routeItems(entry.id, entry.workout),
		...planItems(entry.id, entry.workout),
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
	let planFor = $state<{ what: PlanWhat; name: string } | null>(null);
	// Find it by name or by what it trains — the picker had this and the
	// page did not (#1713): your own shelf is the one list with no ceiling.
	let query = $state('');
	// The time you have, over both shelves as the search is.
	let limit = $state<TimeLimit>(null);
	// Back returns to the same place on this page, so it needs the same list.
	snapshot({
		id: 'workouts-found',
		capture: () => ({ active, effort, phase, query, limit }),
		restore: (found) =>
			({ active, effort = null, phase = null, query, limit } = found),
	});
	const inLibrary = (focus: Focus | 'All', within: TimeLimit, rated = true) => {
		const found = (
			focus === 'All' ? libraryFor(lthr) : byFocus(focus, lthr)
		).filter(
			(e) =>
				workoutFound(query, e.workout.name, e.focus, e.summary) &&
				(!rated ||
					((effort === null || effortOf(e.workout, previewFtp) === effort) &&
						(phase === null || e.phases.includes(phase)))) &&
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
	// As many cards as one row holds; a phone's rows, three.
	let shelfWidth = $state(0);
	const CARD = { min: 224, gap: 12 };
	const columns = $derived(
		device.narrow
			? 3
			: Math.max(
					2,
					Math.floor((shelfWidth + CARD.gap) / (CARD.min + CARD.gap)),
				),
	);
	// What suits today leads the library, one row of it; the rest stay in
	// place. With a ride on today or a plan to follow, that is what suits.
	const lead = $derived(
		active === 'All' &&
			!query.trim() &&
			effort === null &&
			phase === null &&
			!on &&
			!day &&
			plan.loaded &&
			plan.on(localDay(today)).length === 0 &&
			!(plan.following && plan.following.endDay >= localDay(today))
			? suggestWorkouts(
					shown,
					suggestion,
					progression?.rides ?? [],
					previewFtp,
					columns,
					today,
				)
			: [],
	);
	// Nothing asked for yet: a row of each focus, from its shortest to its
	// longest, and the way to all of it. Any question is answered in full.
	const browsing = $derived(
		active === 'All' &&
			!query.trim() &&
			limit === null &&
			effort === null &&
			phase === null,
	);
	const sections = $derived(
		focuses
			.map((focus) => ({ focus, all: byFocus(focus, lthr) }))
			.filter((section) => section.all.length > 0),
	);
	let libraryTop = $state<HTMLElement>();
	/** One focus in full, from its row: the list starts at its top. */
	async function openFocus(focus: Focus | 'All') {
		active = focus;
		await tick();
		libraryTop?.scrollIntoView({ block: 'start' });
	}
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
	// The same for the library's own selects.
	const picked = $derived(
		[
			active !== 'All' && `in ${active}`,
			effort !== null && `rated ${EFFORT_WORDS[effort - 1].toLowerCase()}`,
			phase !== null && `for ${phase} weeks`,
		]
			.filter(Boolean)
			.join(', '),
	);
	// Without an LTHR there are no heart-rate workouts to list, only the way to them.
	const heartless = $derived(
		!!account.me &&
			!lthr &&
			(active === 'All' || active === 'Heart rate') &&
			workoutFound(query, 'Heart rate zone workouts'),
	);
	// A search is for a workout: what is not one steps aside, or on a phone it
	// stands between the field and the answers.
	const searching = $derived(!!query.trim());

	// Rows on a phone, a wall of shapes from `sm` up.
	const shelfGrid =
		'max-sm:divide-frame mt-3 grid max-sm:divide-y sm:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] sm:gap-3';
</script>

<svelte:head><title>Workouts · WattRoom</title></svelte:head>

<main class="page">
	<div class="page-header">
		<div>
			<h1 class="page-title">Workouts</h1>
			<p class="page-sub">Every target scales to your FTP.</p>
		</div>
		{#if !custom.full}
			<!-- Both doors sit behind the same ceiling: an import lands on the
			     shelf exactly as a built workout does (#2327). -->
			<div class="flex gap-2 sm:flex-row-reverse">
				<a href="/workouts/edit" class="btn btn-secondary">New workout</a>
				<a
					href="/workouts/import"
					class="btn btn-ghost"
					aria-label="Import a file"
				>
					<FileUp size={16} /> Import
				</a>
			</div>
		{/if}
	</div>

	{#if on}
		<div
			class="bg-ink/5 mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-4 py-2 text-sm"
			role="status"
		>
			<p class="min-w-0 flex-1 break-words">
				Pick a workout for <span class="font-semibold">
					{onName ?? 'your road'}
				</span>
			</p>
			<a
				href="/workouts/routes/{encodeURIComponent(on)}"
				class="btn btn-ghost btn-xs"
			>
				Cancel
			</a>
		</div>
	{/if}

	{#if day}
		<div
			class="bg-ink/5 mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-4 py-2 text-sm"
			role="status"
		>
			<p class="min-w-0 flex-1">
				Pick a workout for <span class="font-semibold">
					{dayLabel(day, today).replace(/^To/, 'to')}
				</span>
			</p>
			<a href="/workouts/plan?week={day}" class="btn btn-ghost btn-xs">
				Cancel
			</a>
		</div>
	{/if}

	<!-- Its own row, above every shelf it filters (#3685). -->
	<div class="mt-6 flex gap-2">
		<input
			bind:value={query}
			type="search"
			placeholder="Find a workout"
			aria-label="Find a workout"
			class="input min-w-0 flex-1 sm:max-w-sm"
		/>
		<TimeSelect bind:value={limit} />
	</div>

	<!-- The rider's own week (#4615) above what it is planned from; absent
	     while picking a workout for one road or one day. -->
	{#if !searching && !on && !day}
		<YourWeek />
	{/if}

	{#if suggestion && lead.length > 0}
		<section class="mt-10" data-testid="suggested-workouts">
			<div class="flex flex-wrap items-baseline gap-x-3">
				<h2 class="section-title">Suggested today</h2>
				<p class="text-muted text-sm first-letter:uppercase">
					{suggestion.why}
				</p>
			</div>
			{@render shelf(lead)}
		</section>
	{/if}

	<!-- Yours before the library: they are the ones you had to make on purpose.
	     Only once there are any (or the read failed): an empty shelf is the
	     doors above. -->
	{#if custom.error || custom.all.length > 0 || custom.dropped > 0}
		<section class="mt-10">
			<div class="flex flex-wrap items-baseline gap-x-3">
				<h2 class="section-title">Your workouts</h2>
				{#if custom.full}
					<!-- The ceiling is said where the shelf is, not discovered on the
					     editor's Save (#1414, errors.md). -->
					<span class="text-muted text-sm">
						Full at {custom.max}. Delete one to build another.
					</span>
				{/if}
			</div>
			{#if custom.error}
				<!-- A shelf that could not be read is not an empty shelf (errors.md). -->
				<div class="mt-3">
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
				<ul class={shelfGrid}>
					{#each shownCustom as entry (entry.id)}
						<WorkoutCard
							workout={entry.workout}
							ftp={previewFtp}
							focus={entry.coach && `From ${entry.coach}`}
							menu={() => customMenu(entry)}
							onopen={() =>
								(opened = {
									id: entry.id,
									workout: entry.workout,
									focus: entry.coach && `From ${entry.coach}`,
									menu: () => customMenu(entry),
								})}
						>
							{#snippet ride()}
								{@render rides(entry.id, entry.workout, 'btn-secondary')}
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

	<section class="mt-10 scroll-mt-4" bind:this={libraryTop}>
		<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
			<h2 class="section-title">
				Library
				<span class="text-muted num ml-1 text-sm font-normal">
					{browsing ? libraryFor(lthr).length : shown.length}
				</span>
			</h2>
			<!-- How hard, and the week of a plan it is for. -->
			<div class="grid grid-cols-2 gap-2 max-sm:w-full sm:flex">
				<select bind:value={effort} aria-label="Effort" class="input min-w-0">
					<option value={null}>Any effort</option>
					{#each EFFORT_WORDS as word, i (word)}
						<option value={i + 1}>{word}</option>
					{/each}
				</select>
				<select
					bind:value={phase}
					aria-label="Week of a plan"
					class="input min-w-0"
				>
					<option value={null}>Any week</option>
					{#each PHASES as week (week)}
						<option value={week}>
							{week[0].toUpperCase() + week.slice(1)} week
						</option>
					{/each}
				</select>
			</div>
		</div>
		<!-- What it trains, each one tap away. A phone scrolls them as one line,
		     edge to edge. -->
		<div
			class="mt-3 flex gap-1 max-sm:-mx-4 max-sm:overflow-x-auto max-sm:px-4 max-sm:pb-1 sm:flex-wrap"
			role="group"
			aria-label="Focus"
		>
			{#each ['All', ...focuses] as const as focus (focus)}
				<button
					onclick={() => (active = focus)}
					aria-pressed={active === focus}
					class="shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap pointer-coarse:min-h-11 {active ===
					focus
						? 'bg-ink text-paper'
						: 'bg-ink/6 text-muted hover:bg-ink/12 hover:text-ink'}"
				>
					{focus}
				</button>
			{/each}
		</div>
		{#if active !== 'All'}
			<p class="text-muted mt-3 text-sm">{FOCUS_ABOUT[active]}</p>
		{/if}
		{#if shown.length === 0 && !(heartless && active === 'Heart rate')}
			<p class="text-muted mt-3 text-sm">
				No library workout {[picked, asked].filter(Boolean).join(' ')}.
				{#if limit !== null && inLibrary(active, null).length > 0}
					{@render anyTime()}
				{/if}
				{#if picked && inLibrary('All', limit, false).length > 0}
					<button
						onclick={() => {
							active = 'All';
							effort = phase = null;
						}}
						class="btn-link pointer-coarse:min-h-11"
					>
						Look in all of them
					</button>
				{/if}
			</p>
		{/if}
		<div bind:clientWidth={shelfWidth}>
			{#if browsing}
				{#each sections as { focus, all } (focus)}
					<section class="mt-8 first:mt-6" aria-label={focus}>
						<div class="flex items-end justify-between gap-4">
							<div class="min-w-0">
								<h3 class="text-base font-semibold">{focus}</h3>
								<p class="text-muted text-[13px]">{FOCUS_ABOUT[focus]}</p>
							</div>
							{#if all.length > columns}
								<button
									onclick={() => void openFocus(focus)}
									class="btn btn-ghost btn-xs -mr-3 shrink-0"
									aria-label="All {all.length} {focus} workouts"
								>
									All {all.length}
									<ChevronRight size={14} />
								</button>
							{/if}
						</div>
						{@render shelf(spread(all, columns), true)}
					</section>
				{/each}
			{:else}
				{@render shelf(shown)}
			{/if}
		</div>
		{#if heartless}
			<div
				class="border-frame mt-4 flex items-center gap-3 border-t pt-4 sm:gap-4"
			>
				<HeartPulse size={20} class="text-muted shrink-0" />
				<div class="min-w-0 flex-1">
					<p class="text-[15px] font-semibold">Heart rate workouts</p>
					<p class="text-muted text-[13px]">
						The trainer keeps you in a heart zone, whatever the watts. They need
						your threshold heart rate.
					</p>
				</div>
				<a
					href="/settings/profile#lthr"
					class="btn btn-secondary btn-xs shrink-0"
				>
					Set it
				</a>
			</div>
		{/if}

		<!-- /ramp retires here (ADR-0020): a ramp test is a workout you start, not
		     a destination. It keeps its own ride screen, because it writes your
		     FTP, but it is reached from the shelf. -->
		{#if workoutFound(query, 'Ramp test', 'FTP test')}
			<div
				class="border-frame mt-4 flex items-center gap-3 border-t pt-4 sm:gap-4"
			>
				<Gauge size={20} class="text-muted shrink-0" />
				<div class="min-w-0 flex-1">
					<p class="text-[15px] font-semibold">Ramp test</p>
					<p class="text-muted text-[13px]">Finds your FTP in {RAMP_TAKES}.</p>
				</div>
				{#if day}
					<button
						onclick={() =>
							void place(
								{
									libraryId: RAMP_TEST.id,
									name: RAMP_TEST.name,
									minutes: RAMP_TEST.minutes,
								},
								RAMP_TEST.name,
								day,
							)}
						disabled={placing}
						class="btn btn-secondary btn-xs shrink-0"
					>
						Plan
					</button>
				{:else}
					<a href="/ramp" class="btn btn-secondary btn-xs shrink-0">Start</a>
				{/if}
			</div>
		{/if}
	</section>

	{#if opened}
		{@const { id, workout, menu, focus, summary, phases } = opened}
		<WorkoutDetail
			{workout}
			{focus}
			{summary}
			{phases}
			ftp={previewFtp}
			items={menu().filter(
				(item): item is MenuItem =>
					item !== 'separator' &&
					item.kind !== 'slider' &&
					item.label !== 'Ride' &&
					item.label !== 'Plan',
			)}
			onclose={() => (opened = null)}
		>
			{#snippet ride()}
				{@render rides(id, workout, 'btn-primary btn-lg')}
			{/snippet}
		</WorkoutDetail>
	{/if}
	{#if routeFor}
		<RideOnRoute
			{...routeFor}
			road={on ?? undefined}
			onclose={() => (routeFor = null)}
		/>
	{/if}
	{#if crewFor}
		<WithCrew {...crewFor} onclose={() => (crewFor = null)} />
	{/if}
	{#if planFor}
		<PlanOnDay {...planFor} onclose={() => (planFor = null)} />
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

<!-- Under its focus's own heading a card need not say it again. -->
{#snippet shelf(entries: LibraryWorkout[], headed = false)}
	<ul class={shelfGrid}>
		{#each entries as entry (entry.id)}
			<WorkoutCard
				workout={entry.workout}
				ftp={previewFtp}
				focus={headed || active !== 'All' ? undefined : entry.focus}
				cadence={entry.focus === 'Cadence'}
				menu={() => libraryMenu(entry.id, entry.workout)}
				onopen={() =>
					(opened = {
						...entry,
						menu: () => libraryMenu(entry.id, entry.workout),
					})}
			>
				{#snippet ride()}
					{@render rides(entry.id, entry.workout, 'btn-secondary')}
				{/snippet}
			</WorkoutCard>
		{/each}
	</ul>
{/snippet}

<!-- The one visible action, on a card and in what it opens. Picking for a
     road, Ride is that road's (#3681); for a day, it plans it there. -->
{#snippet rides(id: string, workout: Workout, look: string)}
	{#if day}
		<button
			onclick={() => {
				opened = null;
				void place(whatOf(id, workout), workout.name, day);
			}}
			disabled={placing}
			class="btn {look}"
		>
			Plan
		</button>
	{:else if on}
		<button
			onclick={() => {
				opened = null;
				routeFor = { id, workout };
			}}
			class="btn {look}"
		>
			Ride
		</button>
	{:else}
		<!-- In a call, Ride asks with whom first (#4616); out of one it rides. -->
		<a
			href="/ride?w={id}"
			onclick={(e) => {
				rideClick(e, { pick: id });
				if (e.defaultPrevented) opened = null;
			}}
			class="btn {look}"
		>
			Ride
		</a>
	{/if}
{/snippet}
