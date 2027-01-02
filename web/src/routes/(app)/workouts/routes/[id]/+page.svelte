<script lang="ts">
	import Lock from '@lucide/svelte/icons/lock';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { api } from '#lib/api.ts';
	import { routeBackLink } from '#lib/back-link.ts';
	import BackLink from '#lib/components/BackLink.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import ClimbTable from '#lib/components/ClimbTable.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import RouteAttempts from '#lib/components/RouteAttempts.svelte';
	import RouteProfile from '#lib/components/RouteProfile.svelte';
	import RouteLandMap from '#lib/components/RouteLandMap.svelte';
	import RouteRealMap from '#lib/components/RouteRealMap.svelte';
	import RouteShape from '#lib/components/RouteShape.svelte';
	import RouteStatRow from '#lib/components/RouteStatRow.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { confirm } from '#lib/confirm.svelte.ts';
	import { device, isSpectator } from '#lib/device.svelte.ts';
	import { routeNameLine } from '#lib/privacy-copy.ts';
	import {
		homeRoad,
		homeRoute,
		homeRow,
		homeShape,
	} from '#lib/ride/home-roads.ts';
	import { carryOnOf } from '#lib/ride/roads.ts';
	import type { Attempt, ClimbBest } from '#lib/road/attempts.ts';
	import { classedOf } from '#lib/road/climbs.ts';
	import { isLoop } from '#lib/road/line.ts';
	import type { Road } from '#lib/road/road.ts';
	import {
		roadOf,
		shapeLine,
		statRow,
		type StoredRoute,
	} from '#lib/road/stored.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import RideHow from './RideHow.svelte';

	/**
	 * One route, as its owner sees it (#3061, #3680): the road on the left —
	 * the map only they may open, the profile, its climbs and their rides of
	 * it — and how to ride it on the right. Delete asks first — stored plans
	 * pay for it (errors.md) — and How shows only where this screen may ride a
	 * road (ux.md: a control it cannot use is not drawn).
	 */
	const id = $derived(page.params.id ?? '');
	// One of WattRoom's roads (#4257): built here, the same How, and nothing
	// of an owner's — no rides of it kept, no rename, no delete.
	const home = $derived(homeRoad(id));
	// Back where the rider came from: a picker's row carries its page (#3683).
	const back = $derived(routeBackLink(page.url.searchParams.get('back')));

	let route = $state<StoredRoute | null>(null);
	let road = $state.raw<Road | null>(null);
	let error = $state<string | null>(null);
	// Gone or someone else's: an empty state that says so, not an error.
	let missing = $state(false);
	let shape = $state<{ x: number[]; z: number[] } | null>(null);
	let shapeNote = $state<string | null>(null);

	type Attempts = { attempts: Attempt[]; climbBests: ClimbBest[] };
	let attempts = $state<Attempts | null>(null);
	let attemptsError = $state<string | null>(null);

	let name = $state('');
	let renaming = $state(false);
	let renameError = $state<string | null>(null);

	async function load(which: string) {
		error = null;
		const built = homeRoad(which);
		if (built) {
			const read = await Promise.all([
				homeRow(built),
				homeRoute(built),
				homeShape(built),
			]).catch(() => null);
			if (which !== id) return;
			if (!read) {
				error = 'That road could not be built here. Try again.';
				return;
			}
			const [row, ridden, line] = read;
			route = { ...row, loop: ridden.loop };
			road = ridden.road;
			shape = line;
			return;
		}
		const res = await api<StoredRoute>(`/api/routes/${which}`);
		if (!res.ok) {
			missing = res.error.error === 'not_found';
			error = res.error.message;
			return;
		}
		route = res.data;
		road = roadOf(res.data);
		name = res.data.name;
		if (!res.data.hasPlace) {
			shapeNote = res.data.hint ?? 'This route kept its heights, not its map.';
			return;
		}
		const place = await api<{ shape: string }>(`/api/routes/${which}/shape`);
		if (place.ok) shape = shapeLine(place.data.shape);
		else shapeNote = place.error.message;
	}

	// Read once: Your rides, the climbs' bests and where to carry on all use it.
	async function loadAttempts(which: string) {
		if (homeRoad(which)) return;
		attemptsError = null;
		const res = await api<Attempts>(`/api/routes/${which}/attempts`);
		if (res.ok) attempts = res.data;
		else attemptsError = res.error.message;
	}

	$effect(() => {
		const which = id;
		route = null;
		road = null;
		error = null;
		missing = false;
		shape = null;
		shapeNote = null;
		attempts = null;
		if (which) void load(which).then(() => loadAttempts(which));
	});

	const loop = $derived(
		route?.loop ?? (shape ? isLoop({ ...shape, e: [] }) : undefined),
	);
	const carry = $derived(
		attempts && road ? carryOnOf(attempts.attempts, road.length) : null,
	);
	const renamed = $derived(
		route !== null && name.trim() !== '' && name.trim() !== route.name,
	);

	async function rename() {
		if (!route || !renamed) return;
		renaming = true;
		renameError = null;
		const res = await api<{ name: string }>(`/api/routes/${route.id}`, {
			method: 'PATCH',
			json: { name: name.trim() },
		});
		renaming = false;
		if (!res.ok) {
			renameError = res.error.message;
			return;
		}
		route = { ...route, name: res.data.name };
		toasts.push(`Renamed to “${res.data.name}”.`);
	}

	async function remove() {
		if (!route) return;
		const gone = route;
		const ok = await confirm({
			title: `Delete “${gone.name}”?`,
			body: 'Plans that carry it lose their road. Your rides keep theirs.',
			action: 'Delete the route',
		});
		if (!ok) return;
		const res = await api(`/api/routes/${gone.id}`, { method: 'DELETE' });
		if (!res.ok) {
			toasts.push(res.error.message, { tone: 'error' });
			return;
		}
		toasts.push(`Deleted “${gone.name}”.`);
		await goto('/workouts/routes');
	}
</script>

<svelte:head>
	<title>{route ? `${route.name} · ` : ''}Routes · WattRoom</title>
</svelte:head>

<main class="page">
	<BackLink {back} />

	{#if missing}
		<div class="mt-8">
			<EmptyState>
				<p class="text-ink text-sm">This route isn't here.</p>
				<p class="mt-1 text-sm">It was deleted, or it is not one of yours.</p>
				{#snippet cta()}
					<a href="/workouts/routes" class="btn btn-secondary">Open Routes</a>
				{/snippet}
			</EmptyState>
		</div>
	{:else if error}
		<div class="mt-8">
			<Banner tone="error">
				{error}
				{#snippet action()}
					<button onclick={() => void load(id)} class="btn-link text-xs">
						Retry
					</button>
				{/snippet}
			</Banner>
		</div>
	{:else if route === null}
		<div class="mt-4">
			<Skeleton class="h-7 w-64" />
			<Skeleton class="mt-2 h-3 w-44" />
			<div class="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
				<Skeleton class="h-[220px] sm:h-[280px]" />
				<Skeleton class="h-40" />
			</div>
		</div>
	{:else}
		<div class="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
			<h1 class="page-title min-w-0 break-words">{route.name}</h1>
			{#if route.ownerOnly}
				<span class="text-muted inline-flex items-center gap-1 text-sm">
					<Lock size={14} /> Only you
				</span>
			{/if}
		</div>
		<RouteStatRow parts={statRow(route, loop)} />
		{#if home}
			<p class="text-muted mt-2 max-w-prose text-sm">{home.story}</p>
		{/if}

		<!-- On a phone How comes first, its primary at the top; then the
		     profile, the shape, the climbs and the rides (TARGETS route 14). -->
		<div
			class="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start"
		>
			{#if road}
				<aside
					class="lg:col-start-2 lg:row-start-1"
					aria-label="how to ride it"
				>
					<RideHow
						id={route.id}
						length={road.length}
						climbs={route.climbs}
						{carry}
						crew={route.ownerOnly ? undefined : route.name}
						spectator={isSpectator(device)}
					/>
				</aside>
			{/if}
			<div class="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">
				<div class="order-2 lg:order-1">
					{#snippet outline()}
						{#if shape || shapeNote}
							<RouteShape
								x={shape?.x}
								z={shape?.z}
								climbs={route?.climbs}
								length={road?.length}
								note={shapeNote ?? undefined}
								mine={!home}
							/>
						{:else}
							<Skeleton class="h-[220px] sm:h-[280px]" />
						{/if}
					{/snippet}
					<!-- WattRoom's designed loops on the land they run through, a rider's own route on the real one; where there is neither, its outline. -->
					{#if road && home}
						<RouteLandMap {road}>{@render outline()}</RouteLandMap>
					{:else if road}
						<RouteRealMap id={route.id} {road} climbs={route.climbs}>
							{@render outline()}
						</RouteRealMap>
					{:else}
						{@render outline()}
					{/if}
				</div>
				{#if road}
					<div class="order-1 lg:order-2">
						<RouteProfile {road} climbs={route.climbs} facts={false} />
					</div>
				{/if}
				{#if classedOf(route.climbs).length > 0}
					<section class="order-3 mt-4">
						<h2 class="section-title mb-1">Climbs</h2>
						<ClimbTable
							climbs={route.climbs}
							bests={home
								? undefined
								: (attempts?.climbBests ?? (attemptsError ? [] : null))}
						/>
					</section>
				{/if}
				{#if !home}
					<div class="order-4 mt-4">
						<RouteAttempts
							data={attempts}
							error={attemptsError}
							onretry={() => void loadAttempts(route?.id ?? id)}
						/>
					</div>
				{/if}
			</div>
		</div>

		{#if !home}
			<div
				class="border-frame mt-10 flex flex-wrap items-start justify-between gap-x-8 gap-y-6 border-t pt-6"
			>
				<form
					class="w-full max-w-[30rem]"
					onsubmit={(event) => {
						event.preventDefault();
						void rename();
					}}
				>
					<label for="route-name" class="eyebrow">Your name for it</label>
					<div class="mt-1 flex flex-wrap gap-2">
						<input
							id="route-name"
							bind:value={name}
							maxlength="80"
							class="input min-w-0 flex-1"
						/>
						<button disabled={!renamed || renaming} class="btn btn-secondary">
							Rename
						</button>
					</div>
					{#if renameError}
						<!-- Field-level, under the field (errors.md). -->
						<p class="text-danger mt-1 text-xs" role="alert">{renameError}</p>
					{/if}
					<p class="text-muted mt-2 text-xs">
						{routeNameLine(route.generatedName)}
					</p>
				</form>
				<button
					onclick={() => void remove()}
					class="btn btn-ghost text-danger max-sm:-ml-4"
				>
					<Trash2 size={16} /> Delete the route
				</button>
			</div>
		{/if}
	{/if}
</main>
