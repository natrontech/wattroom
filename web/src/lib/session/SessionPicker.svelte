<script lang="ts">
	import type { PickerIntent } from '#lib/channel/context.ts';
	// "What are we doing tonight" (#115, redesigned on #181 feedback): workouts
	// and games are explicit tabs — no guessing which one you're starting — and
	// a workout answers the questions a coach actually has before committing the
	// session to it: how long, which zones, any cadence/HR bands.
	import CadenceLane from '#lib/components/CadenceLane.svelte';
	import EffortMark from '#lib/components/EffortMark.svelte';
	import IntervalGraph from '#lib/components/IntervalGraph.svelte';
	import TimeSelect from '#lib/components/TimeSelect.svelte';
	import WorkoutSteps from '#lib/components/WorkoutSteps.svelte';
	import WhenPicker from '#lib/components/WhenPicker.svelte';
	import { nextHourInput } from '#lib/components/when.ts';
	import ZoneDot from '#lib/components/ZoneDot.svelte';
	import {
		fetchProgression,
		suggestedFocuses,
		type Suggestion,
	} from '#lib/progression.ts';
	import { untrack, type Snippet } from 'svelte';
	import Bike from '@lucide/svelte/icons/bike';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import { countModal, modals } from '#lib/modals.svelte.ts';
	import { focusTrap } from '#lib/components/focus-trap.ts';
	import type { GameStart } from '#lib/session/modes.ts';
	import { durationSeconds, flatten } from '#lib/workout/engine.ts';
	import { focuses } from '#lib/workout/library.ts';
	import { workoutLength } from '#lib/workout/length.ts';
	import type { ShelfEntry } from '#lib/workout/shelf.ts';
	import type { Workout } from '#lib/workout/types.ts';
	import {
		fitsIn,
		fitsWords,
		workoutFound,
		type TimeLimit,
	} from '#lib/workout/search.ts';
	import { api } from '#lib/api.ts';
	import { device } from '#lib/device.svelte.ts';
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

	// Find it by name or by what it trains (#115 feedback).
	let query = $state('');
	let limit = $state<TimeLimit>(null);
	const found = $derived(
		shelf.filter((e) => workoutFound(query, e.workout.name, e.focus)),
	);
	const shown = $derived(
		found.filter((e) => fitsIn(durationSeconds(e.workout), limit)),
	);
	// Grouped the way a rider thinks: what I rode lately, what today calls
	// for, what I built, then the library. A flat list sorted by a recency
	// number nobody can see reads as random.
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
			{ label: 'Recently ridden', entries: recent },
			{ label: 'Suggested today', entries: today },
			{ label: 'Yours', entries: yours },
			// The library by what each trains: ninety in one list is a wall.
			...focuses.map((focus) => ({
				label: focus,
				entries: rest.filter((e) => e.focus === focus),
			})),
		].filter((g) => g.entries.length > 0);
	});

	// SPEC's "suggested for today" marks matching shelf entries (#222) —
	// a hint with its why; the recency ordering and every pick stay the rider's.
	let suggestion = $state<Suggestion | null>(null);
	void fetchProgression().then((r) => {
		if (r.ok) suggestion = r.data?.load?.suggestion ?? null;
	});
	const suggested = $derived<string[]>(suggestedFocuses(suggestion));
	// Until the rider picks, the first row they see: the groups are not the
	// shelf's order, and the shelf lands after the picker opens, so the
	// shelf's own first was a workout somewhere down the list.
	// svelte-ignore state_referenced_locally
	let pickedId = $state(pick ?? '');
	const picked = $derived(
		shelf.find((entry) => entry.id === pickedId) ??
			groups[0]?.entries[0] ??
			shelf[0],
	);
	/**
	 * A workout picked before this opened can be far down the list. The list
	 * alone scrolls: scrollIntoView moved the dialog's own header off it too.
	 */
	const inView = (row: HTMLElement) =>
		untrack(() => {
			const list = row.closest('ul');
			if (!list || !pick || row.dataset.id !== pick) return;
			list.scrollTop =
				row.offsetTop -
				list.offsetTop -
				(list.clientHeight - row.offsetHeight) / 2;
		});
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
		<div class="flex flex-wrap items-center gap-x-4 gap-y-3">
			<p class="text-muted min-w-48 flex-1 text-[13px]">
				On your own clock, beside anything running here.
			</p>
			{@render go(`Ride ${workout.name}`, () => onRide(workout), true)}
		</div>
	{:else if alone}
		<p class="text-muted text-[13px]">
			This workout holds your heart rate, so it rides alone. Ride it on your
			own, or take the hold off its steps.
		</p>
	{:else if mode === 'start' && onStart}
		<PairFirst {trainer} why="the targets need something to hold them" />
		<div class="flex flex-wrap items-center justify-end gap-x-2 gap-y-3">
			<p
				class="text-muted min-w-48 flex-1 text-[13px] {route
					? ''
					: 'max-md:hidden'}"
			>
				Anyone in {channelName} can join.
				{#if route}It waits on the start line until you start the ride.{/if}
			</p>
			<button onclick={() => (mode = 'plan')} class="btn btn-ghost btn-lg">
				Plan for later
			</button>
			<!-- Still offered unpaired: a coach may lead without
			     riding. Secondary, so it is a choice rather than
			     the default. -->
			{@render go(
				trainer ? 'Start without a trainer' : `Start ${workout.name}`,
				() => onStart(workout, route),
				!trainer,
			)}
		</div>
	{:else}
		<div class="flex flex-wrap items-end gap-x-4 gap-y-3">
			<div class="max-md:basis-full">
				<span class="eyebrow max-md:sr-only">When</span>
				<div class="md:mt-1">
					<WhenPicker bind:value={planAt} bind:timeSet={planTimeSet} {usual} />
				</div>
			</div>
			<!-- A private channel's plan reaches its people, not the whole
			     crew (#2634). -->
			<p class="text-muted flex-1 text-[13px] md:order-last md:basis-full">
				Everyone who can join hears about it.
			</p>
			<div class="ml-auto flex items-center gap-2">
				{#if onStart}
					<button onclick={() => (mode = 'start')} class="btn btn-ghost btn-lg">
						Start now
					</button>
				{/if}
				<button
					onclick={() => void planIt(workout)}
					disabled={busy || !planAt}
					class="btn btn-primary btn-lg shrink-0"
				>
					Plan it
				</button>
			</div>
			{#if refused && refused.at === planAt}
				<p class="text-danger basis-full text-[13px]" role="alert">
					{refused.message}
				</p>
			{/if}
		</div>
	{/if}
{/snippet}

<!-- The one way on. It names what it starts, whose name may be long. -->
{#snippet go(words: string, onclick: () => void, primary: boolean)}
	<button
		{onclick}
		disabled={busy && mode !== 'ride'}
		class="btn btn-lg max-w-full {primary ? 'btn-primary' : 'btn-secondary'}"
	>
		<span class="line-clamp-2 min-w-0 break-words">{words}</span>
	</button>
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
     and focus stays inside until it closes. Choice on the left, what it is on
     the right, the way on at the foot; a phone stacks the three, and the foot
     never leaves the screen. -->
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
	class="border-frame bg-surface-raised fixed inset-x-3 top-[max(4dvh,calc(0.75rem+var(--safe-top)))] z-50 flex flex-col overflow-hidden rounded-xl border shadow-2xl shadow-black/40 md:right-auto md:left-1/2 md:w-[64rem] md:max-w-[calc(100vw-2rem)] md:-translate-x-1/2"
	style="bottom: max(4dvh, calc(0.75rem + var(--safe-bottom)))"
>
	<header
		class="border-frame flex flex-wrap items-center gap-x-5 gap-y-1 border-b py-2.5 pr-2.5 pl-4 md:pl-5"
	>
		<h2 class="section-title">{title}</h2>
		{#if tabs.length > 1}
			<!-- A phone gives them their own line, a third of it each. -->
			<div class="flex gap-1 max-md:order-last max-md:basis-full max-md:pr-1.5">
				{#each tabs as t (t.id)}
					<button
						onclick={() => (tab = t.id)}
						aria-pressed={tab === t.id}
						class="rounded px-3 py-1.5 text-sm font-medium max-md:flex-1 pointer-coarse:min-h-11 {tab ===
						t.id
							? 'bg-ink/10 text-ink'
							: 'text-muted hover:bg-ink/5 hover:text-ink'}"
					>
						{t.label}
					</button>
				{/each}
			</div>
		{/if}
		<button
			onclick={onClose}
			aria-label="Close"
			title="Close"
			class="icon-btn pointer-coarse:icon-btn-lg text-muted hover:text-ink hover:bg-ink/5 ml-auto"
		>
			<X size={18} />
		</button>
	</header>

	{#if mode === 'start' && onTogether}
		<button
			onclick={onTogether}
			disabled={busy}
			class="border-frame hover:bg-ink/5 flex items-center gap-3 border-b px-4 py-2.5 text-left md:px-5"
		>
			<Bike size={20} class="text-muted shrink-0" />
			<span class="min-w-0 flex-1">
				<span class="block text-sm font-semibold">Each on their own</span>
				<span class="text-muted block text-[13px] leading-snug">
					Everyone rides their own watts.
				</span>
			</span>
			<span class="btn btn-secondary shrink-0">Start</span>
		</button>
	{/if}

	{#if tab === 'roads' && roadsOn}
		<RoutePicker
			{routes}
			error={routesError}
			onRetry={() => void loadRoutes()}
			pick={road}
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
		     per line (#634). Below md they stack: the list takes the height the
		     picked workout and the foot leave. -->
		<div class="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row">
			<div
				class="border-frame flex min-h-36 w-full flex-1 flex-col border-b md:min-h-0 md:w-72 md:flex-none md:border-r md:border-b-0"
			>
				<div class="flex gap-2 p-3 pb-2">
					<!-- Never focused by hand: that ran before the focus trap looked,
					     which then handed focus back to this box, gone with the
					     dialog, instead of to the button that opened it. -->
					<input
						bind:value={query}
						placeholder="Find a workout…"
						class="input input-xs min-w-0 flex-1"
						aria-label="find a workout"
					/>
					<TimeSelect bind:value={limit} class="input-xs" />
				</div>
				{#if shelfError}
					<!-- The curated list still draws; the rider is told theirs are
					     missing rather than picking the wrong thing (errors.md). -->
					<p class="text-danger px-4 py-2 text-xs">
						Your own workouts could not be loaded.
						{#if onRetryShelf}
							<button onclick={onRetryShelf} class="btn-link ml-1">
								Retry
							</button>
						{/if}
					</p>
				{/if}
				<ul class="min-h-0 flex-1 overflow-y-auto px-2">
					{#each groups as group (group.label)}
						<li class="eyebrow px-2 pt-2 pb-1">{group.label}</li>
						{#each group.entries as entry (entry.id)}
							<li data-id={entry.id} {@attach inView}>
								<button
									onclick={() => (pickedId = entry.id)}
									title={entry.workout.name}
									aria-current={picked?.id === entry.id ? 'true' : undefined}
									class="w-full rounded px-2 py-2 text-left {picked?.id ===
									entry.id
										? 'bg-ink/10'
										: 'hover:bg-ink/5'}"
								>
									<span class="block truncate text-sm font-medium">
										{entry.workout.name}
									</span>
									<span class="text-muted block truncate text-xs">
										<span class="num">{workoutLength(entry.workout)}</span>
										· {entry.focus ?? (entry.yours ? 'Yours' : '')}
										<EffortMark workout={entry.workout} {ftp} class="ml-2" />
									</span>
								</button>
							</li>
						{/each}
					{:else}
						<li class="text-muted px-2 py-4 text-[13px]">
							{#if limit !== null && found.length > 0}
								Nothing here {fitsWords(limit)}.
								<button
									onclick={() => (limit = null)}
									class="btn-link pointer-coarse:min-h-11"
								>
									Any time
								</button>
							{:else if query.trim()}
								Nothing matches. Try a zone, like "threshold".
							{:else if shelf.length === 0 && !shelfError}
								<!-- The shelf has not answered yet (#1766). -->
								<span aria-busy="true">Loading workouts…</span>
							{:else}
								Your own workouts land here beside the library.
							{/if}
						</li>
					{/each}
					<!-- In view under a desk's list; a phone, short of height, has it
					     at the list's end. -->
					<li class="bg-surface-raised pt-1 pb-2 md:sticky md:bottom-0">
						<a href={buildHref} class="btn btn-ghost w-full justify-start px-2">
							<Plus size={15} /> Build a workout
						</a>
					</li>
				</ul>
			</div>

			{#if picked}
				<!-- The foot stays in view under the scrolling detail. A window too
				     short to hold both (a phone on its side) scrolls them as one. -->
				<div
					class="flex min-w-0 flex-col max-md:shrink-0 md:min-h-0 md:flex-1 md:overflow-y-auto"
				>
					<div
						class="px-4 py-3 md:min-h-40 md:flex-1 md:overflow-y-auto md:p-5"
					>
						<h3
							class="text-base font-semibold tracking-tight break-words md:text-xl"
						>
							{picked.workout.name}
						</h3>
						{#if picked.summary}
							<p class="text-muted mt-0.5 text-sm max-md:hidden">
								{picked.summary}
							</p>
						{/if}
						<div
							class="bg-surface mt-2 overflow-hidden rounded-lg md:mt-4 md:[&_svg]:h-48"
						>
							<IntervalGraph
								{segments}
								{total}
								elapsed={0}
								{ftp}
								trace={[]}
								compact={device.narrow}
							/>
						</div>
						<CadenceLane {segments} class="mt-2 max-md:hidden" />

						<!-- How long, which zones, which bands — before you commit a session. -->
						<div
							class="text-muted mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] md:mt-3"
						>
							<span class="num text-ink">{workoutLength(picked.workout)}</span>
							<EffortMark workout={picked.workout} {ftp} />
							{#each zones as chip (chip.zone)}
								<span class="flex items-center gap-1.5">
									<ZoneDot zone={chip.zone} />Z{chip.zone}
									<span class="num">{chip.minutes}</span> min
								</span>
							{/each}
							{#each bands as chip (chip)}
								<span class="num">{chip}</span>
							{/each}
							{#if roadsOn && routes && routes.some((r) => !r.ownerOnly)}
								<RoadRow
									{routes}
									bind:chosen={roadId}
									bind:road={workoutRoad}
								/>
							{/if}
						</div>
						<!-- Block by block, where there is room to read it. -->
						<div class="mt-4 max-md:hidden">
							<WorkoutSteps workout={picked.workout} {ftp} />
						</div>
					</div>
					<div
						class="border-frame bg-surface-raised shrink-0 border-t px-4 py-3 max-md:sticky max-md:bottom-0 md:px-5 md:py-4"
					>
						{@render actions(
							onItsRoad ?? picked.workout,
							onItsRoad && workoutRoad
								? { id: workoutRoad.id, fromM: 0 }
								: undefined,
							ridesAlone,
						)}
					</div>
				</div>
			{/if}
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
				<p class="text-muted text-[13px]">
					A game started now plays inside the session running here.
				</p>
			{:else if routes && routes.some((r) => !r.ownerOnly)}
				<RoadRow {routes} bind:chosen={roadId} bind:road={workoutRoad} />
			{/if}
		</GameList>
	{/if}
</div>
