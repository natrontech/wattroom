<script lang="ts" module>
	import type { ControlRoute } from '#lib/protocol.ts';
	import type { Workout } from '#lib/workout/types.ts';
	import type { GameStart } from './modes';

	/** The road picked, ridden together as its own workout or raced (#3777). */
	export type RoadChoice =
		| { workout: Workout; route: ControlRoute; legs: number }
		| { race: GameStart };
</script>

<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { page } from '$app/state';
	import { withBack } from '#lib/back-link.ts';
	import type { Snippet } from 'svelte';
	import RouteProfile from '#lib/components/RouteProfile.svelte';
	import RouteRow from '#lib/components/RouteRow.svelte';
	import { formatDuration } from '#lib/format.ts';
	import { MaxLegSeconds } from '#lib/protocol.ts';
	import { loadRoad } from '#lib/ride/roads.ts';
	import { crewSeconds, rideTogether } from '#lib/road/ride-together.ts';
	import { roadStep, type Road } from '#lib/road/road.ts';
	import type { StoredRoute } from '#lib/road/stored.ts';
	import { durationSeconds } from '#lib/workout/engine.ts';
	import RaceChoice from './RaceChoice.svelte';

	/**
	 * Roads in the session picker (#3105): which of your routes, how the crew
	 * rides it, and which stretch. Its answer is `choice` — the road's own
	 * workout and the route the pick names, or a race on it (#3777) — which
	 * the picker's one action starts or plans, like a workout. A route from
	 * Strava is listed and never pickable: it rides with its owner alone
	 * (ADR-0063).
	 */
	let {
		routes,
		error,
		onRetry,
		pick,
		choice = $bindable(),
		how = $bindable('together'),
		racing = false,
		footer,
	}: {
		/** Null while the list is read. */
		routes: StoredRoute[] | null;
		error: string | null;
		onRetry: () => void;
		/** The road it opens on: one the rider came from. */
		pick?: string;
		choice: RoadChoice | null;
		how?: 'together' | 'race';
		/** Whether a race can start here: now, from the screen you ride on. */
		racing?: boolean;
		/** The picker's one action, for the choice made here. */
		footer: Snippet<[RoadChoice]>;
	} = $props();
	const list = $derived(routes ?? []);

	// Every road, read once, for the time filter and the profile. What was
	// asked for is not state: the effect re-runs on the list, never on the
	// answers, so a road in flight or refused is not asked for again.
	let roads = $state<Record<string, Road>>({});
	let roadError = $state<string | null>(null);
	const asked = new Set<string>();
	$effect(() => {
		for (const r of list)
			if (!r.ownerOnly && !asked.has(r.id)) {
				asked.add(r.id);
				void loadRoad(r.id).then((res) => {
					if (res.ok) roads = { ...roads, [r.id]: res.route.road };
					else roadError = res.error;
				});
			}
	});
	// The crew's pace for each road (#3105): the road workout the bunch rides.
	const minutes = (id: string) => {
		const r = list.find((route) => route.id === id);
		return r && roads[id]
			? Math.round(
					crewSeconds({
						id,
						genName: r.generatedName,
						road: roads[id],
						climbs: r.climbs,
					}) / 60,
				)
			: null;
	};

	// At most this far, this high, this long at the crew’s pace; empty is no bound.
	const BOUNDS = [
		{ id: 'km', unit: 'km', name: 'km at most', step: '1' },
		{ id: 'up', unit: 'm up', name: 'm up at most', step: '1' },
		{ id: 'hours', unit: 'h', name: 'hours at most', step: '0.5' },
	] as const;
	const most = $state<Record<(typeof BOUNDS)[number]['id'], number | null>>({
		km: null,
		up: null,
		hours: null,
	});
	const shown = $derived(
		list.filter((r) => {
			const min = minutes(r.id);
			return (
				(most.km === null || r.lengthM <= most.km * 1000) &&
				(most.up === null || r.gainM <= most.up) &&
				(most.hours === null || min === null || min <= most.hours * 60)
			);
		}),
	);

	// The first route anyone may ride with the crew, until one is picked.
	// svelte-ignore state_referenced_locally
	let pickedId = $state(pick ?? '');
	const picked = $derived(
		list.find((r) => r.id === pickedId) ?? list.find((r) => !r.ownerOnly),
	);
	const road = $derived(picked ? roads[picked.id] : undefined);
	const classed = $derived(picked?.climbs.filter((c) => c.cls) ?? []);

	let stretch = $state<'whole' | 'climb' | 'from'>('whole');
	let climbAt = $state(0);
	let fromKm = $state(0);
	// A race rides the whole road, which the hub reads (ADR-0067).
	let race = $state<Omit<GameStart, 'route'> | null>(null);
	const racingIt = $derived(how === 'race' && racing);
	$effect(() => {
		if (racingIt) {
			choice =
				picked && race ? { race: { ...race, route: { id: picked.id } } } : null;
			return;
		}
		if (!picked || !road) {
			choice = null;
			return;
		}
		const climb = classed[climbAt];
		const ridden =
			stretch === 'climb' && climb
				? { fromM: climb.startM, toM: climb.topM }
				: stretch === 'from'
					? {
							fromM: Math.min(
								Math.max(fromKm || 0, 0) * 1000,
								road.length - roadStep(road),
							),
							toM: road.length,
						}
					: { fromM: 0, toM: road.length };
		choice = rideTogether(
			{
				id: picked.id,
				genName: picked.generatedName,
				road,
				climbs: picked.climbs,
				whole: picked.src === 'wattroom',
			},
			ridden,
		);
	});
</script>

{#if error}
	<p class="text-danger p-4 text-[13px]" role="alert">
		{error}
		<button onclick={onRetry} class="btn-link ml-1">Retry</button>
	</p>
{:else if routes === null}
	<p class="text-muted p-4 text-[13px]" aria-busy="true">
		Loading your routes…
	</p>
{:else if routes.length === 0}
	<!-- Teach, do not apologise (ux.md): one line and the way in (#3683). -->
	<p class="text-muted flex flex-wrap items-center gap-x-3 gap-y-2 p-4 text-sm">
		Your routes ride here: import a GPX, TCX or FIT.
		<a
			href={withBack(
				'/workouts/import?as=route',
				page.url.pathname + page.url.search,
			)}
			class="btn btn-secondary"
		>
			Import a route
		</a>
	</p>
{:else}
	<div class="flex min-h-0 flex-1 flex-col">
		<!-- It scrolls where the footer leaves less than the list needs: on a small
		     phone the road was drawn over the footer's days. -->
		<div
			class="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-visible"
		>
			<div
				class="border-frame flex max-h-[34dvh] w-full shrink-0 flex-col border-b md:max-h-none md:w-80 md:border-r md:border-b-0"
			>
				<!-- A few roads need no filter, so it is folded until it is asked for. -->
				<details class="text-muted shrink-0 px-4 pt-1 text-[13px]">
					<summary class="hover:text-ink cursor-pointer py-2 select-none">
						Filter
					</summary>
					<div class="grid grid-cols-3 gap-2 pb-2">
						{#each BOUNDS as bound (bound.id)}
							<label class="flex min-w-0 items-center gap-1.5">
								<input
									type="number"
									min="0"
									step={bound.step}
									placeholder="max"
									aria-label={bound.name}
									bind:value={most[bound.id]}
									class="input input-xs num w-full min-w-0 px-2"
								/>
								<span class="shrink-0">{bound.unit}</span>
							</label>
						{/each}
					</div>
				</details>
				<ul
					class="min-h-0 flex-1 overflow-y-auto px-2 pb-2"
					aria-label="your routes"
				>
					{#each shown as r (r.id)}
						{@const min = minutes(r.id)}
						{@const on = picked?.id === r.id}
						<li>
							<RouteRow
								route={r}
								selected={on}
								extra={min !== null
									? formatDuration(min * 60).replaceAll(' ', '\u00a0')
									: undefined}
							>
								{#snippet action()}
									{#if r.ownerOnly}
										<!-- A route from Strava rides with its owner alone (ADR-0063). -->
										<span class="text-muted text-xs">Rides with you alone</span>
									{:else}
										<button
											onclick={() => (pickedId = r.id)}
											aria-pressed={on}
											class="btn btn-xs {on ? 'btn-ghost' : 'btn-secondary'}"
										>
											{#if on}
												<Check size={16} aria-hidden="true" />
												<span class="sr-only">Picked</span>
											{:else}Pick{/if}
										</button>
									{/if}
								{/snippet}
							</RouteRow>
						</li>
					{:else}
						<li class="text-muted px-3 py-4 text-[13px]">
							No route fits those bounds.
						</li>
					{/each}
				</ul>
			</div>

			<div
				class="flex min-w-0 flex-1 flex-col max-md:shrink-0 md:overflow-y-auto"
			>
				<div class="p-4 md:p-5">
					{#if !picked}
						<p class="text-muted text-sm">
							Your routes from Strava ride with you alone. Import another to
							ride one together.
						</p>
					{:else}
						<h3
							class="text-base font-semibold tracking-tight break-words md:text-xl"
						>
							{picked.name}
						</h3>
						{#if road}
							<div class="mt-3">
								<RouteProfile {road} climbs={picked.climbs} />
							</div>
						{:else if roadError}
							<p class="text-danger mt-3 text-[13px]" role="alert">
								{roadError}
							</p>
						{:else}
							<p class="text-muted mt-3 text-[13px]" aria-busy="true">
								Reading the road…
							</p>
						{/if}

						<p class="eyebrow mt-5">How</p>
						<div class="mt-1.5 flex flex-wrap gap-1">
							<button
								onclick={() => (how = 'together')}
								aria-pressed={!racingIt}
								class="btn {racingIt ? 'btn-ghost' : 'btn-secondary'}"
							>
								One road, one bunch
							</button>
							<button
								onclick={() => (how = 'race')}
								aria-pressed={racingIt}
								disabled={!racing}
								class="btn {racingIt ? 'btn-secondary' : 'btn-ghost'}"
							>
								Race it
							</button>
						</div>
						{#if racingIt}
							<RaceChoice bind:race />
						{:else}
							<p class="text-muted mt-1.5 text-[13px]">
								Everyone rides the same road, ERG by its grade.
								{#if !racing}A race starts now, from the screen you ride on.{/if}
							</p>

							<p class="eyebrow mt-5">Stretch</p>
							<div class="mt-1.5 flex flex-wrap items-center gap-1">
								<button
									onclick={() => (stretch = 'whole')}
									aria-pressed={stretch === 'whole'}
									class="btn {stretch === 'whole'
										? 'btn-secondary'
										: 'btn-ghost'}"
								>
									The whole road
								</button>
								<button
									onclick={() => (stretch = 'climb')}
									aria-pressed={stretch === 'climb'}
									disabled={classed.length === 0}
									class="btn {stretch === 'climb'
										? 'btn-secondary'
										: 'btn-ghost'}"
								>
									One climb
								</button>
								<button
									onclick={() => (stretch = 'from')}
									aria-pressed={stretch === 'from'}
									class="btn {stretch === 'from'
										? 'btn-secondary'
										: 'btn-ghost'}"
								>
									From a km
								</button>
							</div>
							{#if stretch === 'climb' && classed.length > 0}
								<select
									bind:value={climbAt}
									class="input mt-2 max-w-full"
									aria-label="which climb"
								>
									{#each classed as c, i (c.startM)}
										<option value={i}>
											{c.cls} · {((c.topM - c.startM) / 1000).toFixed(1)} km from
											km {(c.startM / 1000).toFixed(1)}
										</option>
									{/each}
								</select>
							{:else if stretch === 'from'}
								<label
									class="text-muted mt-2 flex items-center gap-2 text-[13px]"
								>
									Start at km
									<input
										type="number"
										min="0"
										step="0.5"
										bind:value={fromKm}
										class="input num w-24"
									/>
								</label>
							{/if}

							{#if choice && 'workout' in choice}
								<p class="text-muted mt-3 text-[13px]">
									<span class="num text-ink">
										{formatDuration(durationSeconds(choice.workout))}
									</span>
									at the crew’s pace{choice.legs > 1
										? `, the first of ${choice.legs} legs of at most ${MaxLegSeconds / 3600} h`
										: ''}.
								</p>
							{/if}
						{/if}
					{/if}
				</div>
			</div>
		</div>
		{#if choice}
			<div class="border-frame shrink-0 border-t p-4 md:px-5">
				{@render footer(choice)}
			</div>
		{/if}
	</div>
{/if}
