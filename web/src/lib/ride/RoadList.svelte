<script lang="ts">
	/**
	 * Every road a rider alone can pick, a whole row a tap (#3027, #4257): their
	 * own routes first, then WattRoom's (#4248), which every rider has, so no
	 * list starts empty. It reads the road picked, and hands it over whole.
	 */
	import { onDestroy } from 'svelte';
	import Check from '@lucide/svelte/icons/check';
	import Plus from '@lucide/svelte/icons/plus';
	import { page } from '$app/state';
	import { withBack } from '#lib/back-link.ts';
	import Banner from '#lib/components/Banner.svelte';
	import RouteRow from '#lib/components/RouteRow.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { LISTED_ROADS, homeRow } from '#lib/ride/home-roads.ts';
	import { loadRoad, myRoutes, type RideableRoute } from '#lib/ride/roads.ts';
	import type { StoredRoute } from '#lib/road/stored.ts';

	let {
		current,
		onpick,
		onsame,
	}: {
		/** The road ridden now, marked. */
		current?: string;
		onpick: (route: RideableRoute) => void;
		/** The road ridden now, tapped again. */
		onsame?: () => void;
	} = $props();

	let routes = $state<StoredRoute[] | null>(null);
	let home = $state<StoredRoute[] | null>(null);
	let listError = $state<string | null>(null);
	let pickError = $state<string | null>(null);
	let loading = $state<string | null>(null);
	const storyOf = new Map(LISTED_ROADS.map((r) => [r.id, r.story]));

	void Promise.all(LISTED_ROADS.map(homeRow)).then((rows) => (home = rows));
	async function show() {
		listError = null;
		routes = null;
		const result = await myRoutes();
		if (result.ok) routes = result.routes;
		else listError = result.error;
	}
	void show();

	// A road that arrives once the list is shut was not waited for.
	let gone = false;
	onDestroy(() => (gone = true));
	async function pick(id: string) {
		if (id === current) return onsame?.();
		loading = id;
		pickError = null;
		const result = await loadRoad(id);
		if (gone) return;
		loading = null;
		if (result.ok) onpick(result.route);
		else pickError = result.error;
	}
</script>

{#snippet rows(label: string, list: StoredRoute[])}
	<ul class="mt-1" aria-label={label}>
		{#each list as route (route.id)}
			<li class="min-w-0">
				<RouteRow
					{route}
					note={storyOf.get(route.id)}
					selected={route.id === current}
					disabled={loading !== null}
					onpick={() => void pick(route.id)}
				>
					{#snippet action()}
						{#if loading === route.id}
							<span class="text-muted text-sm">Loading…</span>
						{:else if route.id === current}
							<Check size={20} aria-hidden="true" />
						{/if}
					{/snippet}
				</RouteRow>
			</li>
		{/each}
	</ul>
{/snippet}

{#snippet importOne()}
	<a
		href={withBack(
			'/workouts/import?as=route',
			page.url.pathname + page.url.search,
		)}
		class="btn btn-secondary"
	>
		<Plus size={16} /> Import a route
	</a>
{/snippet}

{#if pickError}
	<div class="mb-3"><Banner tone="error">{pickError}</Banner></div>
{/if}
<section>
	<div class="flex min-h-9 items-center justify-between gap-3 px-3">
		<h3 class="eyebrow">Your routes</h3>
		{#if routes?.length}{@render importOne()}{/if}
	</div>
	{#if listError}
		<div class="mt-2">
			<Banner tone="error">
				{listError}
				{#snippet action()}
					<button onclick={show} class="btn-link text-xs">Try again</button>
				{/snippet}
			</Banner>
		</div>
	{:else if routes === null}
		<Skeleton class="mt-2 h-14" rows={2} />
	{:else if routes.length === 0}
		<p class="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2 text-sm">
			<span class="text-muted">
				None yet. Ride one of your own from a GPX, TCX or FIT.
			</span>
			{@render importOne()}
		</p>
	{:else}
		{@render rows('your routes', routes)}
	{/if}
</section>
<section class="mt-5">
	<h3 class="eyebrow px-3">WattRoom roads</h3>
	{#if home}
		{@render rows('WattRoom roads', home)}
	{:else}
		<Skeleton class="mt-2 h-14" rows={3} />
	{/if}
</section>
