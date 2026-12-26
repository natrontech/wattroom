<script lang="ts">
	import type { PickerIntent } from '#lib/channel/context.ts';
	// "What are we doing tonight" (#115, redesigned on #181 feedback): workouts
	// and games are explicit tabs — no guessing which one you're starting — and
	// a workout answers the questions a coach actually has before committing the
	// session to it: how long, which zones, any cadence/HR bands.
	import IntervalGraph from '#lib/components/IntervalGraph.svelte';
	import TimeSelect from '#lib/components/TimeSelect.svelte';
	import WhenPicker from '#lib/components/WhenPicker.svelte';
	import { nextHourInput } from '#lib/components/when.ts';
	import ZoneDot from '#lib/components/ZoneDot.svelte';
	import { formatClock } from '#lib/format.ts';
	import {
		fetchProgression,
		suggestedFocuses,
		type Suggestion,
	} from '#lib/progression.ts';
	import { untrack, type Snippet } from 'svelte';
	import Bike from '@lucide/svelte/icons/bike';
	import { countModal, modals } from '#lib/modals.svelte.ts';
	import { focusTrap } from '#lib/components/focus-trap.ts';
	import type { GameStart } from '#lib/session/modes.ts';
	import { durationSeconds, flatten } from '#lib/workout/engine.ts';
	import { lengthLabel } from '#lib/workout/road-workout.ts';
	import type { ShelfEntry } from '#lib/workout/shelf.ts';
	import type { Workout } from '#lib/workout/types.ts';
	import {
		fitsIn,
		fitsWords,
		workoutFound,
		type TimeLimit,
	} from '#lib/workout/search.ts';
	import { api } from '#lib/api.ts';
	import { page } from '$app/state';
	import { buildFromPicker } from './doors';
	import type { ControlRoute } from '#lib/protocol.ts';
	import { onRoute } from '#lib/road/compile.ts';
	import type { Road } from '#lib/road/road.ts';
	import type { StoredRoute } from '#lib/road/stored.ts';
	import { wattroomRoads } from '#lib/ride/home-roads.ts';
	import GameList from './GameList.svelte';
	import PairFirst from './PairFirst.svelte';
	import RaceStart from './RaceStart.svelte';
	import RoadRow from './RoadRow.svelte';
	import RoutePicker, { type RoadChoice } from './RoutePicker.svelte';
	import { bandChips, zoneChips } from './workout-chips';

	let {
		shelf,
		ftp,
		intent = 'start',
		busy = false,
		gameRunning = false,
		sessionOpen = false,
		onStart,
		onRide,
		onPlan,
		onStartGame,
		onTogether,
		onClose,
		shelfError = null,
		onRetryShelf,
		where,
		trainer,
		channelName = 'this voice channel',
		pick,
		road,
		opens,
		usual,
	}: {
		shelf: ShelfEntry[];
		/** Why your own workouts are missing from the shelf, when they are. */
		shelfError?: string | null;
		onRetryShelf?: () => void;
		ftp: number;
		/** Which question opened it: ride now, or put it on the calendar. The
		 *  old single modal answered both at once, in two stacked sections
		 *  under the preview — which is how riders stopped finding either. */
		intent?: PickerIntent;
		busy?: boolean;
		gameRunning?: boolean;
		/** A session holds the channel: a race, which opens its own, waits. */
		sessionOpen?: boolean;
		/** Absent when this picker only plans: no voice channel to start it in. */
		onStart?: (workout: Workout, route?: ControlRoute) => void;
		/** Your own workout, ridden beside the session (#2329); the 'ride' intent's one action. */
		onRide?: (workout: Workout) => void;
		/** Resolves to the server's refusal, which the picker shows under the
		 *  when field (#2613); resolves to nothing once the plan is made. */
		onPlan: (
			name: string,
			json: string,
			startsAtIso: string,
		) => void | string | Promise<void | string>;
		/** Absent hides the Games tab — games are a voice channel's, not a
		 *  calendar's — and holds Race it. */
		onStartGame?: (game: GameStart) => void;
		/** A session with no workout (#4564): everyone rides their own free
		 *  ride and sees the others. Its first choice, never a second button
		 *  beside Start a session. Absent where nothing can start. */
		onTogether?: () => void;
		/** Where a plan runs, beside when (#2572): the crew's Schedule offers
		 *  its voice channels here. Absent in a voice channel, which plans
		 *  into itself. */
		where?: Snippet;
		/** The card that pairs one, present only while this rider has no
		 *  trainer (#2594): /ride puts pairing before Start, and a session
		 *  started unpaired rode its first interval with nothing holding it. */
		trainer?: Snippet;
		/** The voice channel a session started here runs in (#2634). */
		channelName?: string;
		/** The workout it opens on: one just built from here (#4082). */
		pick?: string;
		/** The road it opens on (#4224): the one the rider is already on. */
		road?: string;
		/** The tab it opens on, when the ride sheet already chose (#4616). */
		opens?: 'workouts' | 'roads';
		/** The time (HH:MM) a plan for another day starts on: the crew's own,
		 *  where the caller knows it. */
		usual?: string;
		onClose: () => void;
	} = $props();

	/** Its place in the modal stack: Escape is its while it is the top
	 *  (#2513), the kit Modal's rule — the crew's Schedule draws it with no
	 *  shell around it to answer the key. */
	let depth = $state(0);

	// svelte-ignore state_referenced_locally
	let tab = $state<'workouts' | 'roads' | 'games'>(opens ?? 'workouts');
	// svelte-ignore state_referenced_locally
	let mode = $state<PickerIntent>(
		intent === 'ride' && onRide ? 'ride' : onStart ? intent : 'plan',
	);
	const title = $derived(
		mode === 'ride'
			? 'Ride a workout'
			: mode === 'start'
				? 'Start a session'
				: 'Plan a session',
	);

	// Find it by name or by what it trains — a shelf of 27 is a list, not a
	// menu (#115 feedback).
	let query = $state('');
	let limit = $state<TimeLimit>(null);
	const found = $derived(
		shelf.filter((e) => workoutFound(query, e.workout.name, e.focus)),
	);
	const shown = $derived(
		found.filter((e) => fitsIn(durationSeconds(e.workout), limit)),
	);
	// Grouped the way a rider thinks: what I rode lately, what today calls
	// for, what I built, then the library. A flat list of 27 sorted by a
	// recency number nobody can see reads as random.
	const groups = $derived.by(() => {
		const recent = shown.filter((e) => e.recent);
		const today = shown.filter(
			(e) => !e.recent && e.focus && suggested.includes(e.focus),
		);
		const yours = shown.filter(
			(e) => !e.recent && e.yours && !today.includes(e),
		);
		const rest = shown.filter(
			(e) => !recent.includes(e) && !today.includes(e) && !yours.includes(e),
		);
		return [
			{ label: 'recently ridden', entries: recent },
			{ label: 'suggested today', entries: today },
			{ label: 'yours', entries: yours },
			{ label: 'library', entries: rest },
		].filter((g) => g.entries.length > 0);
	});

	// SPEC's "suggested for today" marks matching shelf entries (#222) —
	// a hint with its why; the recency ordering and every pick stay the rider's.
	let suggestion = $state<Suggestion | null>(null);
	void fetchProgression().then((r) => {
		if (r.ok) suggestion = r.data?.load?.suggestion ?? null;
	});
	const suggested = $derived<string[]>(suggestedFocuses(suggestion));
	// Initial selection only — picked falls back to shelf[0] if the shelf
	// re-sorts under it (recency loads async).
	// svelte-ignore state_referenced_locally
	let pickedId = $state(pick ?? shelf[0]?.id ?? '');
	const picked = $derived(
		shelf.find((entry) => entry.id === pickedId) ?? shelf[0],
	);
	const segments = $derived(picked ? flatten(picked.workout) : []);
	// A heart-rate hold rides alone (#67): the hub refuses it, so the picker
	// says so rather than offering a start that would fail (ux.md).
	const ridesAlone = $derived(segments.some((seg) => seg.hrHold));
	const total = $derived(picked ? durationSeconds(picked.workout) : 0);

	// A one-off workout, built without finding the channel again (#4082):
	// the editor comes back here with the picker open on it.
	// svelte-ignore state_referenced_locally
	let roadId = $state(road ?? '');
	const buildHref = $derived(
		buildFromPicker(page.url, mode, roadId || undefined),
	);

	const zones = $derived(zoneChips(segments, ftp));
	const bands = $derived(bandChips(segments));

	// Roads (#3105), never in the solo 'ride' mode — riding your own workout
	// on a road is its own door (#3594).
	const roadsOn = $derived(mode !== 'ride');
	// Workouts, then your roads, then games — the tabs this picker has.
	const tabs = $derived([
		{ id: 'workouts' as const, label: 'Workouts' },
		...(roadsOn ? [{ id: 'roads' as const, label: 'Roads' }] : []),
		...(mode === 'start' && onStartGame
			? [{ id: 'games' as const, label: 'Games' }]
			: []),
	]);
	let routes = $state<StoredRoute[] | null>(null);
	let routesError = $state<string | null>(null);
	async function loadRoutes() {
		routesError = null;
		const [res, home] = await Promise.all([
			api<{ routes: StoredRoute[] }>('/api/routes'),
			wattroomRoads(),
		]);
		if (res.ok) routes = [...home, ...res.data.routes];
		else routesError = res.error.message;
	}
	void loadRoutes();
	let roadChoice = $state<RoadChoice | null>(null);
	let roadHow = $state<'together' | 'race'>('together');

	// The Road row on a workout pick (#3100): which of your roads it rides.
	let workoutRoad = $state<{ id: string; road: Road } | null>(null);
	const onItsRoad = $derived(
		picked && workoutRoad ? onRoute(picked.workout, workoutRoad) : null,
	);

	// svelte-ignore state_referenced_locally
	let planAt = $state(nextHourInput(usual));
	// Held here, not in the field: the Roads tab draws a field of its own, and
	// the time typed on Workouts is still the rider's there.
	let planTimeSet = $state(false);
	// A refused time is answered beside the field (errors.md), for as long as
	// it is still the time chosen: picking another one is the rider's answer.
	let refused = $state<{ at: string; message: string } | null>(null);
	async function planIt(workout: Workout) {
		const at = planAt;
		const message = await onPlan(
			workout.name,
			JSON.stringify(workout),
			new Date(at).toISOString(),
		);
		refused = message ? { at, message } : null;
	}
</script>

{#snippet actions(
	workout: Workout,
	route: ControlRoute | undefined,
	alone: boolean,
)}
	{#if mode === 'ride' && onRide}
		<!-- Beside the session, not in it (ADR-0059 amended): the one
		     thing a rider needs to know before tapping. -->
		<div class="flex flex-wrap items-center gap-3">
			<div class="min-w-0 flex-1">
				<p class="text-sm font-medium">
					You ride it yourself, beside anything running here.
				</p>
				<p class="text-muted mt-1 text-xs">
					A 3 s count-in, then your own clock. The call sees your numbers; the
					workout stays yours.
				</p>
			</div>
			<button
				onclick={() => onRide(workout)}
				class="btn btn-accent btn-lg shrink-0"
			>
				Ride {workout.name}
			</button>
		</div>
	{:else if alone}
		<p class="text-muted text-sm">
			This workout holds your heart rate, and that rides alone: ride it on your
			own, or take the hold off its steps.
		</p>
	{:else if mode === 'start' && onStart}
		<PairFirst {trainer} why="the targets need something to hold them" />
		<div class="flex flex-wrap items-center gap-3">
			<div class="min-w-0 flex-1">
				<p class="text-sm font-medium">
					It runs in {channelName}: anyone there can join it and ride with you.
				</p>
				<p class="text-muted mt-0.5 text-xs">
					{route
						? 'It opens on the start line: Start the ride once a trainer there is ready.'
						: 'A 10 s countdown, then the shared timeline starts.'}
				</p>
			</div>
			<!-- Still offered unpaired: a coach may lead without
			     riding. Secondary, so it is a choice rather than
			     the default. -->
			<button
				onclick={() => onStart(workout, route)}
				disabled={busy}
				class="btn {trainer ? 'btn-secondary' : 'btn-accent'} btn-lg shrink-0"
			>
				{trainer ? 'Start without a trainer' : `Start ${workout.name}`}
			</button>
		</div>
		<button onclick={() => (mode = 'plan')} class="btn-link mt-3 text-xs">
			Plan it for later instead
		</button>
	{:else}
		<div class="flex flex-wrap items-end gap-3">
			<div class="max-md:basis-full">
				<span class="eyebrow max-md:sr-only">when</span>
				<div class="md:mt-1">
					<WhenPicker bind:value={planAt} bind:timeSet={planTimeSet} {usual} />
				</div>
			</div>
			{@render where?.()}
			<!-- On a phone it stands beside the note, not above it: the footer is
			     pinned there, and each line it takes is one the workout loses. -->
			<button
				onclick={() => void planIt(workout)}
				disabled={busy || !planAt}
				class="btn btn-primary btn-lg ml-auto shrink-0 disabled:opacity-40 max-md:order-1"
			>
				Plan it
			</button>
			{#if refused && refused.at === planAt}
				<p class="text-danger basis-full text-xs" role="alert">
					{refused.message}
				</p>
			{/if}
			<div class="text-muted min-w-0 flex-1 text-xs md:-mt-1 md:basis-full">
				<!-- A private channel's plan reaches its people, not the whole
				     crew (#2634). -->
				<p>
					Everyone who can join it hears about it, and it lands in their
					calendars.
				</p>
				{#if onStart}
					<button
						onclick={() => (mode = 'start')}
						class="btn-link mt-1 md:mt-3"
					>
						Start it now instead
					</button>
				{/if}
			</div>
		</div>
	{/if}
{/snippet}

<button
	class="bg-paper/50 fixed inset-0 z-40"
	aria-label="Close session setup"
	onclick={onClose}
></button>
<svelte:window
	onkeydown={(event) =>
		event.key === 'Escape' && depth === modals.open && onClose()}
/>
<!-- A dialog like the kit's Modal and the TV overlay (#1593): named, modal,
     and focus stays inside until it closes. -->
<div
	{@attach () => {
		const off = countModal();
		// untrack, as the Modal's: the count this just bumped is a fact of the
		// mount, not a dependency to re-run on.
		depth = untrack(() => modals.open);
		return off;
	}}
	role="dialog"
	aria-modal="true"
	aria-label={title}
	tabindex="-1"
	use:focusTrap
	class="border-frame bg-surface fixed inset-x-4 top-[max(6dvh,calc(1rem+var(--safe-top)))] z-50 flex flex-col overflow-hidden rounded-xl border md:right-auto md:left-1/2 md:w-[64rem] md:max-w-[calc(100vw-2rem)] md:-translate-x-1/2"
	style="bottom: max(6dvh, calc(1rem + var(--safe-bottom)))"
>
	<header class="border-ink/5 flex items-center gap-4 border-b px-5 py-3.5">
		<h2 class="font-display text-lg font-bold">{title}</h2>
		{#if tabs.length > 1}
			<div class="border-muted/20 flex gap-1 rounded border p-0.5">
				{#each tabs as t (t.id)}
					<button
						onclick={() => (tab = t.id)}
						aria-pressed={tab === t.id}
						class="rounded px-3 py-1 text-xs pointer-coarse:min-h-11 {tab ===
						t.id
							? 'bg-surface-raised text-ink'
							: 'text-muted hover:text-ink'}"
					>
						{t.label}
					</button>
				{/each}
			</div>
		{/if}
		<button onclick={onClose} class="btn btn-secondary btn-xs ml-auto">
			Close
		</button>
	</header>

	{#if mode === 'start' && onTogether}
		<button
			onclick={onTogether}
			disabled={busy}
			class="border-ink/5 hover:bg-surface-raised flex items-center gap-4 border-b px-5 py-4 text-left"
		>
			<Bike size={28} class="text-neon shrink-0" />
			<span class="min-w-0 flex-1">
				<span class="font-display block text-lg font-bold">
					Each on their own
				</span>
				<span class="text-muted block text-sm">
					Everyone rides their own watts and weight, and you see each other. On
					a road you spread out: for one bunch, pick a road below.
				</span>
			</span>
			<span class="btn btn-primary btn-lg shrink-0">Start</span>
		</button>
		<p class="eyebrow px-5 pt-3">or one workout, or one road in one bunch</p>
	{/if}

	{#if tab === 'roads' && roadsOn}
		<RoutePicker
			{routes}
			error={routesError}
			onRetry={() => void loadRoutes()}
			bind:choice={roadChoice}
			bind:how={roadHow}
			racing={mode === 'start' && !!onStartGame}
		>
			{#snippet footer(choice)}
				{#if 'race' in choice && onStartGame}
					<RaceStart
						race={choice.race}
						{channelName}
						{gameRunning}
						{sessionOpen}
						{busy}
						{trainer}
						onStart={onStartGame}
					/>
				{:else if 'workout' in choice}
					{@render actions(choice.workout, choice.route, false)}
				{/if}
			{/snippet}
		</RoutePicker>
	{:else if tab === 'workouts' || mode === 'plan'}
		<!-- Two panes side by side is a desk layout: at 375px the dialog is
		     343px wide, so a fixed w-72 list left the detail 53px and one word
		     per line (#634). Below md they stack — list first, since picking is
		     what the phone came for, and the detail reads at full width under
		     it. The list gives up height so the detail is never off-screen. -->
		<div class="flex min-h-0 flex-1 flex-col md:flex-row">
			<div
				class="border-ink/5 flex w-full shrink-0 flex-col border-b md:max-h-none md:w-72 md:border-r md:border-b-0 {mode ===
				'plan'
					? 'max-h-[30dvh]'
					: 'max-h-[38dvh]'}"
			>
				<!-- On a phone the list is short: the time shares the search's line,
				     and Build a workout waits at the list's end. -->
				<div class="flex gap-2 p-2 md:flex-wrap">
					<!-- Never focused by hand: that ran before the focus trap looked,
					     which then handed focus back to this box, gone with the
					     dialog, instead of to the button that opened it. -->
					<input
						bind:value={query}
						placeholder="Find a workout…"
						class="input input-xs min-w-0 flex-1"
						aria-label="find a workout"
					/>
					<a
						href={buildHref}
						class="btn btn-secondary btn-xs shrink-0 max-md:hidden"
					>
						Build a workout
					</a>
					<TimeSelect bind:value={limit} class="input-xs md:basis-full" />
				</div>
				{#if shelfError}
					<!-- The curated list still draws; the rider is told theirs are
					     missing rather than picking the wrong thing (errors.md). -->
					<p class="text-danger px-3 py-2 text-xs">
						Your own workouts could not be loaded.
						{#if onRetryShelf}
							<button onclick={onRetryShelf} class="btn-link ml-1">
								Retry
							</button>
						{/if}
					</p>
				{/if}
				<ul class="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
					{#each groups as group (group.label)}
						<li class="eyebrow px-3 pt-3 pb-1">{group.label}</li>
						{#each group.entries as entry (entry.id)}
							<li>
								<button
									onclick={() => (pickedId = entry.id)}
									class="w-full rounded px-3 py-2.5 text-left {picked?.id ===
									entry.id
										? 'bg-surface-raised text-ink'
										: 'text-muted hover:text-ink'}"
								>
									<span class="block truncate text-sm font-medium">
										{entry.workout.name}
									</span>
									<span class="num block text-[11px]">
										{lengthLabel(entry.workout)}
										<span class="text-muted-dim font-sans">
											· {entry.focus ?? (entry.yours ? 'yours' : '')}
										</span>
									</span>
								</button>
							</li>
						{/each}
					{:else}
						<li class="text-muted px-3 py-4 text-xs">
							{#if limit !== null && found.length > 0}
								Nothing here {fitsWords(limit)}.
								<button
									onclick={() => (limit = null)}
									class="btn-link pointer-coarse:min-h-11"
								>
									Any time
								</button>
							{:else if query.trim()}
								Nothing matches — try a zone name, like "threshold".
							{:else if shelf.length === 0 && !shelfError}
								<!-- The shelf has not answered yet (#1766). -->
								<span aria-busy="true">Loading workouts…</span>
							{:else}
								<!-- Teach, do not apologise (ux.md): the shelf carries the
								     curated library plus your own, so an empty one means
								     there is one to build. -->
								Your own workouts land here beside the curated ones.
								<a href={buildHref} class="btn-link">Build a workout</a>
							{/if}
						</li>
					{/each}
					{#if shelf.length > 0}
						<li class="px-3 py-2 md:hidden">
							<a href={buildHref} class="btn btn-secondary btn-xs">
								Build a workout
							</a>
						</li>
					{/if}
				</ul>
			</div>

			{#snippet pickedActions(workout: Workout)}
				{@render actions(
					onItsRoad ?? workout,
					onItsRoad && workoutRoad
						? { id: workoutRoad.id, fromM: 0 }
						: undefined,
					ridesAlone,
				)}
			{/snippet}
			<!-- A plan's When and Plan it stay in view under the scrolling detail:
			     on a phone they sat below the fold. A window too short to hold
			     both (a phone on its side) scrolls them as one, and so does one
			     the footer alone outgrows: a small phone with the date and a
			     refusal showing. -->
			<div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
				{#if picked}
					<div
						class="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 [@media(max-height:30rem)]:flex-none"
					>
						<p class="font-display font-bold">{picked.workout.name}</p>
						<p class="text-muted mt-1 text-xs">{picked.summary ?? ''}</p>
						<div class="panel panel-flush mt-3 shrink-0 overflow-hidden">
							<IntervalGraph {segments} {total} elapsed={0} {ftp} trace={[]} />
						</div>

						<!-- How long, which zones, which bands — before you commit a session. -->
						<div
							class="text-muted mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]"
						>
							<span class="num">{formatClock(total)}</span>
							{#each zones as chip (chip.zone)}
								<span class="num flex items-center gap-1">
									<ZoneDot zone={chip.zone} />Z{chip.zone}
									{chip.minutes}m
								</span>
							{/each}
							{#each bands as chip (chip)}
								<span
									class="border-muted/25 num rounded-full border px-2 py-0.5"
								>
									{chip}
								</span>
							{/each}
						</div>

						<!-- ONE primary action, for the question that opened the picker.
						     The other intent is a link, not a second section: two equal
						     panels under the preview is what made this feel weird. -->
						{#if roadsOn && routes && routes.some((r) => !r.ownerOnly)}
							<RoadRow {routes} bind:chosen={roadId} bind:road={workoutRoad} />
						{/if}
						{#if mode !== 'plan'}
							<div class="border-ink/5 mt-auto border-t pt-4">
								{@render pickedActions(picked.workout)}
							</div>
						{/if}
					</div>
					{#if mode === 'plan'}
						<div class="border-ink/5 shrink-0 border-t p-4 max-md:p-3">
							{@render pickedActions(picked.workout)}
						</div>
					{/if}
				{/if}
			</div>
		</div>
	{:else if onStartGame}
		<!-- A game opens its session on the road the row shows (#3794): never
		     a Strava route, which rides with its owner alone, and none inside
		     a running session, whose road the hub already holds. -->
		<GameList
			running={gameRunning}
			route={!sessionOpen &&
			routes?.some((r) => r.id === roadId && !r.ownerOnly)
				? { id: roadId }
				: undefined}
			onStart={onStartGame}
			onRace={() => {
				tab = 'roads';
				roadHow = 'race';
			}}
		>
			{#if sessionOpen}
				<p class="text-muted text-xs">
					A game started now plays inside the session running here.
				</p>
			{:else if routes && routes.some((r) => !r.ownerOnly)}
				<RoadRow {routes} bind:chosen={roadId} bind:road={workoutRoad} />
			{/if}
		</GameList>
	{/if}
</div>
