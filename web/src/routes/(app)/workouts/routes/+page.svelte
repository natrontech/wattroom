<script lang="ts">
	import { untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { account } from '#lib/account.svelte.ts';
	import { api } from '#lib/api.ts';
	import { withBack } from '#lib/back-link.ts';
	import Banner from '#lib/components/Banner.svelte';
	import RouteProfile from '#lib/components/RouteProfile.svelte';
	import RouteLandMap from '#lib/components/RouteLandMap.svelte';
	import RouteRealMap from '#lib/components/RouteRealMap.svelte';
	import RouteRow from '#lib/components/RouteRow.svelte';
	import RouteShape from '#lib/components/RouteShape.svelte';
	import RouteStatRow from '#lib/components/RouteStatRow.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { device, isSpectator } from '#lib/device.svelte.ts';
	import { fileDrop, handFiles } from '#lib/file-drop.svelte.ts';
	import { formatDuration } from '#lib/format.ts';
	import {
		LISTED_ROADS,
		homeRoad,
		homeRow,
		homeShape,
	} from '#lib/ride/home-roads.ts';
	import { loadRoad, myRoutes } from '#lib/ride/roads.ts';
	import { isLoop } from '#lib/road/line.ts';
	import type { Road } from '#lib/road/road.ts';
	import {
		fitsBounds,
		ROUTE_BOUNDS,
		secondsAtPace,
		type RouteBounds,
	} from '#lib/road/route-filter.ts';
	import { shapeLine, statRow, type StoredRoute } from '#lib/road/stored.ts';
	import { workoutFound } from '#lib/workout/search.ts';
	import RideHow from './[id]/RideHow.svelte';

	/**
	 * Every road a rider can ride, under Workouts (#3692): pick one in the
	 * rail, see it, then how to ride it. On a desk the road and its How sit
	 * beside the rail and the pick lives in `?r=`; a phone has the rail only,
	 * and a row opens the route's own page.
	 */
	const desk = new MediaQuery('min-width: 1024px');
	const HERE = '/workouts/routes';

	let routes = $state<StoredRoute[] | null>(null);
	let error = $state<string | null>(null);
	async function load() {
		error = null;
		const res = await myRoutes();
		if (res.ok) routes = res.routes;
		else error = res.error;
	}
	void load();

	let homes = $state<StoredRoute[] | null>(null);
	void Promise.all(LISTED_ROADS.map(homeRow)).then((r) => (homes = r));

	// Every road, read once, for its time at your pace and its drawing. What
	// was asked for is not state, so a road in flight is not asked for again.
	let roads = $state.raw<Record<string, Road>>({});
	let roadErrors = $state<Record<string, string>>({});
	const asked = new Set<string>();
	$effect(() => {
		for (const r of [...(routes ?? []), ...(homes ?? [])])
			if (!asked.has(r.id)) {
				asked.add(r.id);
				void loadRoad(r.id).then((res) => {
					if (res.ok) roads = { ...roads, [r.id]: res.route.road };
					else roadErrors = { ...roadErrors, [r.id]: res.error };
				});
			}
	});

	// Without both an FTP and a weight there is no "your pace" to filter by.
	const ftp = $derived(account.me?.ftpWatts || null);
	const kg = $derived(account.me?.weightKg || null);
	const times = $derived.by(() => {
		const out: Record<string, number> = {};
		if (!ftp || !kg) return out;
		for (const r of [...(routes ?? []), ...(homes ?? [])]) {
			const road = roads[r.id];
			if (road)
				out[r.id] = secondsAtPace(
					{ id: r.id, genName: r.generatedName, road, climbs: r.climbs },
					ftp,
					kg,
				);
		}
		return out;
	});

	let bounds = $state<RouteBounds>({ km: null, up: null, hours: null });
	// A list longer than a screen is found by name.
	const LONG = 8;
	let query = $state('');

	// A source is a tab only where it has roads; one source needs no tabs.
	const r = $derived(page.url.searchParams.get('r'));
	let chosen = $state<'yours' | 'wattroom' | null>(null);
	const hasOwn = $derived((routes?.length ?? 0) > 0);
	const source = $derived(
		hasOwn ? (chosen ?? (r && homeRoad(r) ? 'wattroom' : 'yours')) : 'wattroom',
	);
	const rows = $derived(source === 'yours' ? routes : homes);
	const shown = $derived(
		(rows ?? []).filter(
			(x) =>
				workoutFound(query, x.name) &&
				fitsBounds(x, times[x.id] ?? null, bounds),
		),
	);
	const selected = $derived(shown.find((x) => x.id === r) ?? shown[0] ?? null);
	const selectedId = $derived(selected?.id ?? null);
	const road = $derived(selectedId ? roads[selectedId] : undefined);

	let shape = $state<{ x: number[]; z: number[] } | null>(null);
	let shapeNote = $state<string | null>(null);
	$effect(() => {
		const id = selectedId;
		shape = null;
		shapeNote = null;
		if (!id || !desk.current) return;
		const sel = untrack(() => selected);
		const home = homeRoad(id);
		if (home) {
			void homeShape(home).then((s) => {
				if (selectedId === id) shape = s;
			});
		} else if (sel && !sel.hasPlace) {
			shapeNote = sel.hint ?? 'This route kept its heights, not its map.';
		} else {
			void api<{ shape: string }>(
				`/api/routes/${encodeURIComponent(id)}/shape`,
			).then((res) => {
				if (selectedId !== id) return;
				if (res.ok) shape = shapeLine(res.data.shape);
				else shapeNote = res.error.message;
			});
		}
	});
	const loop = $derived(shape ? isLoop({ ...shape, e: [] }) : undefined);

	const rideHref = (x: StoredRoute) =>
		`/ride?road=${encodeURIComponent(x.id)}${x.carryOnM !== undefined ? `&from=${Math.floor(x.carryOnM)}` : ''}`;

	// What How's primary is, for the bar that holds it between lg and xl: there
	// How sits under the road, a screen below the fold, and Ride it with it.
	let action = $state<{ id: string; href: string; label: string } | null>(null);

	// The page takes a route file by drag and hands it to the importer.
	const drop = fileDrop((files) => {
		handFiles(files);
		void goto('/workouts/import?as=route');
	});

	const groups = $derived([
		{
			key: 'km' as const,
			label: 'Distance',
			values: ROUTE_BOUNDS.km,
			say: (v: number) => `up to ${v} km`,
		},
		{
			key: 'up' as const,
			label: 'Climbing',
			values: ROUTE_BOUNDS.up,
			say: (v: number) => `up to ${v.toLocaleString('en')} m`,
		},
		...(ftp && kg
			? [
					{
						key: 'hours' as const,
						label: 'Time',
						values: ROUTE_BOUNDS.hours,
						say: (v: number) => `up to ${v} h`,
					},
				]
			: []),
	]);
</script>

<svelte:head><title>Routes · WattRoom</title></svelte:head>

<main
	class="page {drop.over
		? 'outline-neon outline-2 -outline-offset-8 outline-solid'
		: ''}"
	{...drop.on}
>
	<div class="page-header">
		<div>
			<h1 class="page-title">Routes</h1>
			{#if routes && !hasOwn}
				<!-- Teach, do not apologise: one line, and the door is beside it. -->
				<p class="page-sub">Import a GPX, TCX or FIT to ride your own.</p>
			{/if}
		</div>
		<a
			href="/workouts/import?as=route"
			class="btn btn-secondary"
			title="Or drop a GPX, TCX or FIT on this page"
		>
			Import a route
		</a>
	</div>

	{#if error}
		<!-- A list that could not be read is not an empty list. -->
		<div class="mt-6">
			<Banner tone="error">
				{error}
				{#snippet action()}
					<button
						onclick={() => void load()}
						class="btn-link link-standalone text-xs pointer-coarse:min-h-11"
					>
						Retry
					</button>
				{/snippet}
			</Banner>
		</div>
	{:else if routes === null || homes === null}
		<div
			class="mt-6 grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)_280px]"
			aria-busy="true"
		>
			<Skeleton class="h-16" rows={3} />
			<Skeleton class="hidden h-[280px] lg:block" />
			<Skeleton class="hidden h-40 xl:block" />
		</div>
	{:else}
		<div class="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
			{#if hasOwn}
				<div class="flex gap-1" role="group" aria-label="source">
					{#each [{ key: 'yours', label: 'Your routes' }, { key: 'wattroom', label: 'WattRoom roads' }] as const as s (s.key)}
						<button
							onclick={() => (chosen = s.key)}
							aria-pressed={source === s.key}
							class="rounded px-3 py-1.5 text-sm font-medium pointer-coarse:min-h-11 {source ===
							s.key
								? 'bg-ink/10 text-ink'
								: 'text-muted hover:bg-ink/5 hover:text-ink'}"
						>
							{s.label}
						</button>
					{/each}
				</div>
			{/if}
			{#if (routes?.length ?? 0) > LONG}
				<input
					bind:value={query}
					type="search"
					placeholder="Find a route"
					aria-label="Find a route"
					class="input w-48 max-sm:w-full"
				/>
			{/if}
			<!-- Each an "at most"; field-sizing keeps the three on a phone's line. -->
			<div class="flex flex-wrap gap-2">
				{#each groups as g (g.key)}
					<select
						bind:value={bounds[g.key]}
						aria-label={g.label}
						title={g.key === 'hours' ? 'At your pace' : undefined}
						class="input field-sizing-content"
					>
						<option value={null}>{g.label}</option>
						{#each g.values as v (v)}
							<option value={v}>{g.say(v)}</option>
						{/each}
					</select>
				{/each}
			</div>
		</div>

		<div
			class="mt-4 grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)] lg:items-start xl:grid-cols-[280px_minmax(0,1fr)_280px]"
		>
			<div class="min-w-0 max-lg:-mx-3 lg:row-span-2 xl:row-span-1">
				<ul
					class="grid gap-1"
					aria-label={source === 'yours' ? 'your routes' : 'WattRoom roads'}
					data-sveltekit-reset="false"
				>
					{#each shown as x (x.id)}
						{@const t = times[x.id]}
						<li class="min-w-0">
							<RouteRow
								route={x}
								card
								selected={desk.current && selected?.id === x.id}
								extra={t !== undefined ? formatDuration(t) : undefined}
								note={homeRoad(x.id) ? '' : undefined}
								href={desk.current
									? `${HERE}?r=${encodeURIComponent(x.id)}`
									: undefined}
								action={desk.current ? undefined : ride}
							/>
							{#snippet ride()}
								<a href={rideHref(x)} class="btn btn-secondary">
									{x.carryOnM !== undefined ? 'Carry on' : 'Ride'}
								</a>
							{/snippet}
						</li>
					{:else}
						<li class="text-muted px-3 py-4 text-sm">
							No route {query.trim()
								? `matches “${query.trim()}” within those limits`
								: 'fits those limits'}.
							<button
								onclick={() => {
									query = '';
									bounds = { km: null, up: null, hours: null };
								}}
								class="btn btn-secondary btn-xs text-ink mt-2 flex"
							>
								Show every route
							</button>
						</li>
					{/each}
				</ul>
				{#if source === 'yours'}
					<p class="text-muted mt-3 px-3 text-xs">
						Only you see where your routes are.
					</p>
				{/if}
			</div>

			{#if desk.current && selected}
				<section
					class="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-1"
					aria-label="the road"
				>
					<div>
						<h2 class="page-title-sm break-words">
							<a
								href={withBack(
									`${HERE}/${encodeURIComponent(selected.id)}`,
									`${HERE}?r=${encodeURIComponent(selected.id)}`,
								)}
								class="hover:underline"
							>
								{selected.name}
							</a>
						</h2>
						<RouteStatRow parts={statRow(selected, loop)} />
						{#if homeRoad(selected.id)}
							<p class="text-muted mt-2 max-w-prose text-sm">
								{homeRoad(selected.id)?.story}
							</p>
						{/if}
					</div>
					{#snippet outline()}
						{#if shape || shapeNote}
							<RouteShape
								x={shape?.x}
								z={shape?.z}
								climbs={selected.climbs}
								length={road?.length}
								note={shapeNote ?? undefined}
								mine={!homeRoad(selected.id)}
							/>
						{:else}
							<Skeleton class="h-[220px] sm:h-[280px]" />
						{/if}
					{/snippet}
					<!-- WattRoom's designed loops on the land they run through, a rider's own route on the real one; where there is neither, its outline. -->
					{#if road && homeRoad(selected.id)}
						<RouteLandMap {road}>{@render outline()}</RouteLandMap>
					{:else if road}
						<RouteRealMap id={selected.id} {road} climbs={selected.climbs}>
							{@render outline()}
						</RouteRealMap>
					{:else}
						{@render outline()}
					{/if}
					{#if road}
						<RouteProfile {road} climbs={selected.climbs} />
					{:else if roadErrors[selected.id]}
						<Banner tone="error">{roadErrors[selected.id]}</Banner>
					{:else}
						<Skeleton class="h-36" />
					{/if}
				</section>
				<aside
					class="lg:col-start-2 lg:row-start-2 xl:col-start-3 xl:row-start-1"
					aria-label="how to ride it"
				>
					{#if road}
						{#key selected.id}
							<RideHow
								id={selected.id}
								length={road.length}
								climbs={selected.climbs}
								carry={selected.carryOnM ?? null}
								crew={selected.ownerOnly ? undefined : selected.name}
								spectator={isSpectator(device)}
								onaction={isSpectator(device) ? undefined : (a) => (action = a)}
							/>
						{/key}
					{:else if !roadErrors[selected.id]}
						<Skeleton class="h-40" />
					{/if}
				</aside>
			{/if}
		</div>
		{#if desk.current && selected && road && action?.id === selected.id}
			<!-- Ride it stays in view below xl (Peloton's sticky Start): the bar
			     sits under the road's column and stops at the page's end. -->
			<div
				class="bg-surface border-frame sticky bottom-0 z-10 -mx-8 mt-6 hidden border-t px-8 py-3 lg:max-xl:grid lg:max-xl:grid-cols-[280px_minmax(0,1fr)] lg:max-xl:gap-8"
			>
				<a href={action.href} class="btn btn-primary btn-lg col-start-2">
					{action.label}
				</a>
			</div>
		{/if}
	{/if}
</main>
