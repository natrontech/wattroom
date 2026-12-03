<script lang="ts" module>
	export type RideKind = 'free' | 'workout';
</script>

<script lang="ts">
	/**
	 * /ride's Ride card (#3671, v3-modes' “/ride, alone”): which ride — a free
	 * ride or a workout (ADR-0062's modes) — and the road any of them can
	 * carry, then where on it to start. It owns the choosing; the page owns
	 * what the choice starts, so it binds the three answers back.
	 */
	import IntervalGraph from '#lib/components/IntervalGraph.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { formatClock, formatKm } from '#lib/format.ts';
	import { gradeAt } from '#lib/road/at-metre.ts';
	import { classedOf, climbsOf } from '#lib/road/climbs.ts';
	import { feltGrade } from '#lib/ride/ride-grade.ts';
	import RoadPick from '#lib/ride/RoadPick.svelte';
	import {
		carryOnFrom,
		INTRO_ROAD_ID,
		loadRoad,
		type RideableRoute,
	} from '#lib/ride/roads.ts';
	import SoloGames from '#lib/ride/SoloGames.svelte';
	import { GAME_MODES } from '#lib/session/modes.ts';
	import { COUNTDOWN_SECONDS } from '#lib/workout/ride-state.ts';
	import { durationSeconds, flatten } from '#lib/workout/engine.ts';
	import type { Workout } from '#lib/workout/types.ts';
	import { untrack } from 'svelte';

	let {
		kind = $bindable(),
		road = $bindable(),
		from = $bindable(),
		pending = $bindable(false),
		game = $bindable(null),
		roadId,
		remembered,
		workout,
		summary,
		lastWorkout,
		ftp,
	}: {
		kind: RideKind;
		road: RideableRoute | null;
		from: number;
		/** The road to open on is still loading: nothing may start yet. */
		pending?: boolean;
		/** A game alone picked instead (#4539): Start counts it in. */
		game?: string | null;
		/** The road to open on: the link's, or the one remembered. */
		roadId?: string;
		/** The road last ridden on this device, said as “your last road”. */
		remembered?: string;
		workout: Workout;
		summary: string;
		/** The workout last ridden on this device, when it is the one below. */
		lastWorkout?: string;
		ftp: number;
	} = $props();

	const gameShown = $derived(GAME_MODES.find((mode) => mode.id === game));
	let roadError = $state<string | null>(null);
	let picking = $state(false);
	let carry = $state<number | null>(null);

	untrack(() => {
		if (!roadId) return;
		const id = roadId;
		pending = true;
		void loadRoad(id).then((result) => {
			pending = false;
			if (result.ok) onto(result.route, from);
			// A remembered road that is gone is no road; one a link asked for
			// says why it is not here.
			else if (id !== remembered) roadError = result.error;
		});
	});

	// A free ride alone rides a road, so it never waits on a pick: with none
	// asked for or remembered, the intro road, the one Home's first-run row
	// rides. Start is live at once (UX-01). A road a link asked for that did
	// not load keeps its error rather than turning into another one.
	let introFailed = false;
	$effect(() => {
		if (kind !== 'free' || game || road || pending || roadError || introFailed)
			return;
		pending = true;
		void loadRoad(INTRO_ROAD_ID)
			.catch(() => null)
			.then((result) => {
				pending = false;
				if (!result?.ok) introFailed = true;
				else if (!road && kind === 'free') onto(result.route);
			});
	});

	function onto(next: RideableRoute, at = 0) {
		road = next;
		from = at;
		picking = false;
		roadError = null;
		carry = null;
		if (!next.borrowed)
			void carryOnFrom(next.id, next.road.length).then((m) => {
				if (road?.id === next.id) carry = m;
			});
	}

	// The ways to start it that exist (ADR-0062): the whole road, where your
	// last ride of it stopped short (#3205) or a link said to start, and the
	// foot of a classed climb, as the route page offers (#4235).
	const classed = $derived(road ? classedOf(climbsOf(road.road)) : []);
	const starts = $derived.by(() => {
		const out = new Map<number, string>();
		for (const m of [0, carry, from])
			if (m !== null && !out.has(m))
				out.set(m, m === 0 ? 'Whole road' : `From km ${formatKm(m)}`);
		// Whole metres, as the route page's link carries them.
		classed.forEach((c, i) => {
			if (Math.round(c.startM) > 0)
				out.set(
					Math.round(c.startM),
					classed.length === 1 ? 'One climb' : `Climb ${i + 1} · ${c.cls}`,
				);
		});
		return [...out].sort(([a], [b]) => a - b);
	});
	const felt = $derived.by(() => {
		if (!road) return null;
		const pct = gradeAt(road.road, from);
		return { road: pct, you: feltGrade(pct) };
	});

	const KINDS: { id: RideKind; name: string }[] = [
		{ id: 'free', name: 'Free ride' },
		{ id: 'workout', name: 'Workout' },
	];
	const pct = (v: number) => `${v.toFixed(1)} %`;
	const tile =
		'flex min-h-11 flex-col items-start rounded-lg border p-4 text-left';
</script>

<section class="panel panel-lg" aria-label="the ride">
	<div class="grid gap-3 sm:grid-cols-2" role="group" aria-label="how you ride">
		{#each KINDS as k (k.id)}
			<button
				onclick={() => {
					kind = k.id;
					game = null;
				}}
				aria-pressed={kind === k.id && !game}
				class="{tile} {kind === k.id && !game
					? 'border-neon'
					: 'border-frame hover:border-muted'}"
			>
				<span class="font-display text-2xl font-bold">{k.name}</span>
				<span class="text-muted mt-1 text-sm">
					{#if k.id === 'free'}
						You drive the trainer. Hold a grade, or hold your watts.
					{:else}
						The plan drives it in ERG, on a road or none.{lastWorkout
							? ` Last: ${lastWorkout}.`
							: ''}
					{/if}
				</span>
			</button>
		{/each}
	</div>

	{#if gameShown}
		<!-- The game picked (#4539): what it asks, and where it runs. No road:
		     a game alone rides the free ride's drive, flat. -->
		<div class="mt-4" data-testid="solo-game-pick">
			<h2 class="page-title-sm">{gameShown.label}</h2>
			<p class="text-muted mt-1 text-sm">{gameShown.blurb}</p>
			<p class="text-muted mt-2 text-sm">
				On your own ride, after a {COUNTDOWN_SECONDS} s count-in. Nobody else sees
				it, and the ride is saved as yours.
			</p>
		</div>
	{:else}
		<div class="border-frame mt-4 rounded-lg border p-4">
			<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
				<span class="eyebrow">road</span>
				{#if pending}
					<Skeleton class="h-5 w-48" />
				{:else if road}
					<span class="min-w-0 truncate font-semibold">{road.name}</span>
					{#if road.id === remembered}
						<span class="text-muted text-sm">your last road</span>
					{/if}
				{:else}
					<span class="text-muted">No road</span>
					{#if kind === 'workout'}
						<!-- A workout rides any road (#3594): ERG holds the targets,
						     the road only places you on it. Said, or nobody finds it. -->
						<span class="text-muted text-sm">
							Pick one and the workout rides along it.
						</span>
					{/if}
				{/if}
			</div>
			<div class="mt-3 flex flex-wrap gap-2">
				<button
					onclick={() => (picking = !picking)}
					aria-expanded={picking}
					class="btn btn-secondary btn-lg"
				>
					{picking ? 'Close' : 'Change'}
				</button>
				{#if road && kind === 'workout'}
					<!-- A workout rides any road or none; a free ride always rides one. -->
					<button
						onclick={() => {
							road = null;
							from = 0;
						}}
						class="btn btn-secondary btn-lg"
					>
						No road
					</button>
				{/if}
			</div>
			{#if roadError}
				<p class="text-danger mt-2 text-sm">{roadError}</p>
			{/if}
			{#if picking}
				<div class="mt-3"><RoadPick onpick={(next) => onto(next)} /></div>
			{/if}
			{#if road}
				<!-- A road's own workout starts where its leg does (#3601). -->
				{#if kind !== 'workout' || !workout.road?.stepEndM}
					<div
						class="mt-3 flex flex-wrap gap-2"
						role="group"
						aria-label="where to start"
					>
						{#each starts as [m, name] (m)}
							<button
								onclick={() => (from = m)}
								aria-pressed={from === m}
								class="btn btn-lg rounded-full border {from === m
									? 'border-neon text-ink'
									: 'border-muted/30 hover:border-muted/60'}"
							>
								{name}
							</button>
						{/each}
					</div>
				{/if}
				{#if kind === 'free' && felt}
					<p class="text-muted num mt-3 text-sm">
						Feel: road {pct(felt.road)}, you feel {pct(felt.you)}
					</p>
				{/if}
			{/if}
		</div>
	{/if}

	{#if kind === 'workout' && !game}
		<div class="mt-4">
			<h2 class="page-title-sm">{workout.name}</h2>
			<p class="text-muted num mt-1 text-sm">
				{formatClock(durationSeconds(workout))} · targets scale to your FTP
			</p>
			<p class="text-muted mt-2 text-sm">{summary}</p>
			<!-- What the session looks like — the one thing to see before Start. -->
			<div class="panel panel-flush mt-3 overflow-hidden">
				<IntervalGraph
					segments={flatten(workout)}
					total={durationSeconds(workout)}
					elapsed={0}
					{ftp}
					trace={[]}
				/>
			</div>
			<a href="/workouts" class="btn btn-secondary btn-lg mt-3">
				Choose a different workout
			</a>
		</div>
	{/if}

	<!-- One line, whichever ride is chosen (ride-preride 9). -->
	<div class="border-frame mt-4 border-t pt-3">
		<SoloGames
			picked={game}
			onpick={(mode) => (game = game === mode ? null : mode)}
		/>
	</div>
</section>
