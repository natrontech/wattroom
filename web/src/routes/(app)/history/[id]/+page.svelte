<script lang="ts">
	// One past ride, opened (#503). The Rides list was a line per ride that
	// went nowhere; this is the ride itself — the trace over its workout's blocks,
	// where the time went, the numbers it was scored on, and what it won.
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import BackLink from '#lib/components/BackLink.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import MoreButton from '#lib/components/MoreButton.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import Stat from '#lib/components/Stat.svelte';
	import ZoneBar from '#lib/components/ZoneBar.svelte';
	import ZoneLegend from '#lib/components/ZoneLegend.svelte';
	import { ZONE_BG, zoneOf } from '#lib/components/zones.ts';
	import { MEDAL_META, medalName } from '#lib/medals.ts';
	import { cardLabel } from '#lib/ride/card.ts';
	import RideCardChooser from '#lib/ride/RideCardChooser.svelte';
	import { fetchRide, type RideDetail } from '#lib/ride/detail.ts';
	import FitImportHelp from '#lib/ride/FitImportHelp.svelte';
	import { rideFigures, rideKind } from '#lib/ride/recap-frame.ts';
	import RideDelivery from '#lib/ride/RideDelivery.svelte';
	import { rideRoadName, rideTitle } from '#lib/ride/list.ts';
	import { rideRowMenu } from '#lib/ride/row-menu.ts';
	import { contextMenu } from '#lib/context-menu.svelte.ts';
	import { rideBackLink } from '#lib/back-link.ts';
	import { bestQuery } from '#lib/ride/compare.ts';
	import RideComparison from '#lib/ride/RideComparison.svelte';
	import RideSkyline from '#lib/ride/RideSkyline.svelte';
	import RideTrace from '#lib/ride/RideTrace.svelte';
	import { bodyNumbers } from '#lib/ride/trace-of.ts';
	import type { RideRecord } from '#lib/history.svelte.ts';
	import { api } from '#lib/api.ts';
	import {
		fetchProgression,
		SHOWN_WINDOWS,
		type Progression,
	} from '#lib/progression.ts';
	import { apiBlob } from '#lib/api.ts';
	import { shareFile } from '#lib/share.ts';
	import { zoneSeconds } from '#lib/ride/stats.ts';
	import Award from '@lucide/svelte/icons/award';
	import Download from '@lucide/svelte/icons/download';
	import RideFeel from '#lib/ride/RideFeel.svelte';
	import RidePhotos from '#lib/ride/RidePhotos.svelte';
	import RideName from '#lib/ride/RideName.svelte';
	import ShareToggle from '#lib/ride/ShareToggle.svelte';

	const id = $derived(page.params.id ?? '');
	let ride = $state<RideDetail | null>(null);
	// Flows rules 2 and 4 (#3874): a ride on the rider's own road is named as
	// its route page is, and goes back to the page that opened it.
	const back = $derived(
		rideBackLink(page.url.searchParams.get('back'), ride?.road),
	);
	const title = $derived(ride ? rideTitle(ride) : null);
	// A workout on a road is titled by the workout; the road is said under it (#4248).
	const roadName = $derived(ride ? rideRoadName(ride) : undefined);
	// The rename box (#4209), opened from the header or the ride's menu.
	let renaming = $state(false);
	let error = $state<string | null>(null);
	// A ride that is not yours reads as absent, and retrying will not find it —
	// so it gets the empty state, not the error-with-retry one.
	let missing = $state(false);
	const entriesOf = (shown: RideDetail) =>
		rideRowMenu(
			shown,
			() => void goto('/history'),
			() => (renaming = true),
			{ label: cardLabel(shown), onSelect: () => (choosingCard = true) },
			shown.samples.length > 0 ? () => void downloadFit() : undefined,
		);
	let exporting = $state(false);
	// One banner for both downloads, carrying the retry that belongs to
	// whichever one failed — two near-identical banners is the duplication
	// the second download would have added.
	let downloadError = $state<{ message: string; retry: () => void } | null>(
		null,
	);

	// The comparison (#996) reads two lists the app already serves — every ride
	// for "your best of this workout", and the curve for the 20-minute line.
	// Both are secondary to the ride itself, so they load beside it and their
	// absence costs one section rather than the page.
	let best = $state<RideRecord | null>(null);
	let bestLoaded = $state(false);
	let ridesError = $state<string | null>(null);
	let progression = $state<Progression | null>(null);
	function loadRides() {
		ridesError = null;
		if (!ride) return;
		void api<{ ride: RideRecord | null }>(bestQuery(ride)).then((res) => {
			if (res.ok) {
				best = res.data.ride;
				bestLoaded = true;
			} else ridesError = res.error.message;
		});
	}
	// Its failure is one line under the comparison, not vanished bests (#1555).
	let progressionError = $state<string | null>(null);
	function loadProgression() {
		progressionError = null;
		void fetchProgression().then((res) => {
			if (res.ok) progression = res.data;
			else progressionError = res.error.message;
		});
	}
	loadProgression();

	async function downloadFit() {
		if (!ride || ride.samples.length === 0) return;
		exporting = true;
		downloadError = null;
		const res = await apiBlob(`/api/rides/${encodeURIComponent(id)}/export`);
		if (res.ok) {
			await shareFile(res.data.blob, res.data.filename ?? `wattroom-${id}.fit`);
		} else downloadError = { message: res.error.message, retry: downloadFit };
		exporting = false;
	}

	// The picture of this ride (#2112) — the one a rider adds to the Strava
	// activity by hand, because Strava's API takes the ride and not a photo
	// of it. Drawn from the numbers on this page, so it needs no samples.
	let choosingCard = $state(false);

	async function load(which: string) {
		const res = await fetchRide(which);
		if (res.ok) {
			ride = res.data;
			error = null;
			missing = false;
			// The best of this workout needs the workout's name (#1687): asked
			// before the ride had loaded, the server refused an empty one.
			loadRides();
			return;
		}
		missing = res.error.error === 'not_found';
		error = res.error.message;
	}

	$effect(() => {
		const which = id;
		ride = null;
		error = null;
		missing = false;
		renaming = false;
		downloadError = null;
		best = null;
		bestLoaded = false;
		if (which) void load(which);
	});

	const zones = $derived(ride ? zoneSeconds(ride.samples, ride.ftp) : []);
	/** SPEC's four curve windows the ride is long enough for (#1691). */
	const curve = $derived.by<[string, number][]>(() => {
		const best = ride?.curve;
		return best
			? SHOWN_WINDOWS.map((w): [string, number] => [
					w.label,
					best[w.key],
				]).filter(([, watts]) => watts > 0)
			: [];
	});
	const strongest = $derived(Math.max(1, ...curve.map(([, watts]) => watts)));
	const figures = $derived(
		ride
			? rideFigures({
					...ride,
					execution:
						ride.executionScored === false ? undefined : ride.execution,
					...bodyNumbers(ride.samples),
				})
			: null,
	);
</script>

<svelte:head><title>{title ?? 'Ride'} · Rides · WattRoom</title></svelte:head>

<main class="page">
	<div class="flex min-h-11 items-center justify-between gap-3">
		<BackLink {back} />
		{#if ride}
			<!-- The header's actions keep the narrowing in their closures. -->
			{@const shown = ride}
			<div data-testid="recap-actions" class="flex items-center gap-2">
				<!-- The per-ride opt-in, where a rider decides a ride is worth
				     showing (#1691, ADR-0024): undo over confirm. -->
				<ShareToggle ride={shown} class="btn btn-secondary min-h-11" />
				<!-- On a phone it is under "…". -->
				<button
					onclick={() => void downloadFit()}
					disabled={exporting || shown.samples.length === 0}
					title="Download this ride as a FIT file"
					class="btn btn-secondary min-h-11 disabled:opacity-50 max-sm:hidden"
				>
					<Download size={14} />
					{exporting ? 'Preparing…' : 'Export .fit'}
				</button>
				<!-- Rename, the ride card, the export and Delete. -->
				<MoreButton
					label="More for this ride"
					items={() => entriesOf(shown)}
					class="pointer-coarse:icon-btn-lg"
				/>
			</div>
		{/if}
	</div>

	{#if missing}
		<div class="mt-8">
			<!-- Empty states teach (ux.md): what happened, then the way on. -->
			<EmptyState>
				<p class="text-ink text-sm">This ride isn't here.</p>
				<p class="mx-auto mt-2 max-w-sm text-xs leading-relaxed">
					It was deleted, or it belongs to another rider. Your own rides are all
					on the Rides page.
				</p>
				{#snippet cta()}
					<a href="/history" class="btn btn-secondary">Open Rides</a>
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
	{:else if ride === null}
		<div class="mt-4">
			<Skeleton class="h-7 w-64" />
			<Skeleton class="mt-2 h-3 w-44" />
			<Skeleton class="mt-6 h-28" />
			<div class="mt-3 grid gap-3 sm:grid-cols-3">
				{#each { length: 6 } as _, i (i)}
					<Skeleton class="h-20" />
				{/each}
			</div>
		</div>
	{:else}
		{@const shown = ride}
		<!-- Right-click or long-press: the ride's own menu, the one its row
		     opens, with Delete last there too (ux.md, Right-click). -->
		<header class="mt-3" {@attach contextMenu(() => entriesOf(shown))}>
			<h1
				class="font-display text-3xl leading-tight font-bold tracking-tight break-words sm:text-4xl"
			>
				{title ?? ride.workoutName}
			</h1>
			<p class="text-muted mt-1 text-sm">
				{new Date(ride.startedAt).toLocaleString(undefined, {
					weekday: 'long',
					day: 'numeric',
					month: 'long',
					year: 'numeric',
					hour: 'numeric',
					minute: '2-digit',
				})}
				· {rideKind(ride)}
				{#if roadName}· on {roadName}{/if}
				<!-- The crew is the link (#2457), the channel the words; a crew the
				     rider left is not linked, its page is not theirs to open
				     (#2630). -->
				{#if ride.crew && ride.crewMember}
					· <a
						href="/crew/{ride.crew.id}"
						class="hover:text-ink underline underline-offset-2"
					>
						{ride.crew.name}
					</a>{#if ride.channel}&nbsp;in {ride.channel.name}{/if}
				{:else}
					· {ride.crew?.name ?? 'solo'}
				{/if}
			</p>
		</header>
		{#if choosingCard}
			<RideCardChooser
				rideId={id}
				label={cardLabel(ride)}
				onclose={() => (choosingCard = false)}
			/>
		{/if}
		{#if renaming}
			<RideName ride={shown} onclose={() => (renaming = false)} />
		{/if}
		{#if downloadError}<div class="mt-3">
				<Banner tone="error">
					{downloadError.message}
					{#snippet action()}<button
							class="btn-link text-xs"
							onclick={() => downloadError?.retry()}
						>
							Retry
						</button>{/snippet}
				</Banner>
			</div>
		{/if}

		<!-- One number leads, two stand beside it. -->
		{#if figures?.lead}
			<dl
				class="mt-7 flex flex-wrap items-end gap-x-7 gap-y-5 sm:gap-x-12"
				aria-label="the ride in numbers"
			>
				<Stat {...figures.lead} lead />
				{#each figures.beside as figure (figure.label)}
					<Stat {...figure} />
				{/each}
			</dl>
		{/if}

		<section class="mt-6" aria-label="how it went">
			{#if ride.samples.length > 0}
				<RideTrace {ride} />
			{:else}
				<p class="text-muted text-sm">
					No power trace was stored for this ride, so there is no graph and no
					FIT file to export. Its numbers are still the ones it was scored on.
				</p>
			{/if}
			{#if zones.some((seconds) => seconds > 0)}
				<!-- The graph's colours, by the time they came to. -->
				<div class="mt-5"><ZoneBar seconds={zones} /></div>
				<div class="mt-3"><ZoneLegend seconds={zones} /></div>
			{/if}
		</section>

		{#if figures && figures.rest.length > 0}
			<dl
				class="border-frame mt-8 grid grid-cols-3 gap-x-4 gap-y-6 border-t pt-6 sm:grid-cols-6"
			>
				{#each figures.rest as figure (figure.label)}
					<Stat {...figure} />
				{/each}
			</dl>
		{/if}

		<!-- The photos the rider took on the ride: the closing card sends them
		     here, and so does the phone that took them. -->
		<RidePhotos id={ride.id} startedAt={ride.startedAt} />

		<RideSkyline samples={ride.samples} distanceM={ride.distanceM} />

		<div class="mt-10 grid items-start gap-10 xl:grid-cols-2">
			{#if curve.length > 0}
				<!-- The ride's own curve (SPEC's four windows, #1691). -->
				<section>
					<h2 class="section-title">Best power</h2>
					<dl class="mt-3 space-y-2.5">
						{#each curve as [label, watts] (label)}
							<div class="flex items-center gap-3 text-sm">
								<dt class="text-muted w-12 shrink-0 text-xs">{label}</dt>
								<dd class="contents">
									<span class="h-2.5 flex-1" aria-hidden="true">
										<span
											class="block h-full rounded-full {ZONE_BG[
												zoneOf(watts, ride.ftp)
											]}"
											style:width="{(watts / strongest) * 100}%"
										></span>
									</span>
									<span class="num w-14 text-right font-bold">
										{watts}
										<span class="text-muted text-xs font-medium">W</span>
									</span>
								</dd>
							</div>
						{/each}
					</dl>
				</section>
			{/if}

			<div>
				<RideComparison
					{ride}
					{best}
					loading={!bestLoaded}
					error={ridesError}
					onRetry={loadRides}
					d30={progression?.curve.d30.best20m}
					d90={progression?.curve.d90.best20m}
				/>
				{#if progressionError}
					<p class="text-muted mt-2 text-xs">
						Your 30- and 90-day bests could not be loaded — {progressionError}
						<button onclick={loadProgression} class="btn-link">Retry</button>
					</p>
				{/if}
			</div>

			<!-- What the rider says about it (#2328), after the numbers it
			     answers. Private whatever the share toggle says — ADR-0055. -->
			<RideFeel id={ride.id} feel={ride.feel} />

			<div class="space-y-10">
				{#if ride.medals.length > 0}
					<section>
						<h2 class="section-title">What it won</h2>
						<ul class="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
							{#each ride.medals as medal (medal.kind)}
								<li class="flex items-center gap-2.5">
									<Award size={18} class="text-neon shrink-0" />
									<span class="min-w-0">
										<span class="block truncate text-sm font-medium">
											{medalName(medal.kind)}
										</span>
										<span class="text-muted block text-xs">
											{MEDAL_META[medal.kind]?.criterion ?? medal.crewName}
										</span>
									</span>
								</li>
							{/each}
						</ul>
					</section>
				{/if}
				{#if ride.export}
					<RideDelivery
						id={ride.id}
						delivery={ride.export}
						onRetried={() => load(id)}
					/>
				{/if}
				{#if ride.samples.length > 0}
					<FitImportHelp />
				{/if}
			</div>
		</div>
	{/if}
</main>
