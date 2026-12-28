<script lang="ts">
	import FitnessChart from '#lib/components/FitnessChart.svelte';
	import { confirm } from '#lib/confirm.svelte.ts';
	import FtpTrendChart from '#lib/components/FtpTrendChart.svelte';
	import { trendSparse } from '#lib/components/ftp-trend.ts';
	import FtpPrompt from '#lib/components/FtpPrompt.svelte';
	import { account } from '#lib/account.svelte.ts';
	import LthrPrompt from '#lib/components/LthrPrompt.svelte';
	import {
		declineSuggestion,
		declinedSuggestion,
		suggestionDeclined,
	} from '#lib/suggestion-decline.ts';
	import { pushProfile } from '#lib/profile-sync.svelte.ts';
	import { createProfileStore } from '#lib/profile.svelte.ts';
	import PowerCurveChart from '#lib/components/PowerCurveChart.svelte';
	import {
		fetchProgression,
		FORM_SENTENCES,
		type Progression,
	} from '#lib/progression.ts';
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import Banner from '#lib/components/Banner.svelte';
	import RecoveredRides from '#lib/ride/RecoveredRides.svelte';
	import { outbox } from '#lib/ride/outbox.svelte.ts';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { api } from '#lib/api.ts';
	import { createHistoryStore, type RideRecord } from '#lib/history.svelte.ts';
	import DeviceRide from '#lib/ride/DeviceRide.svelte';
	import { toasts } from '#lib/toast.svelte.ts';
	import { createRideList } from '#lib/ride/older-rides.svelte.ts';
	import RideRow from '#lib/ride/RideRow.svelte';
	import { byWeek, weekBars, weekLabel } from '#lib/ride/weeks.ts';
	import { formatDuration } from '#lib/format.ts';
	import { untrack } from 'svelte';
	import type { PageData } from './$types';
	import {
		NO_RIDES_YET,
		type RidesPage,
		type ServerRide,
	} from '#lib/ride/list.ts';

	let { data }: { data: PageData } = $props();

	// The FTP prompt where the rider is looking at the curve (#1552):
	// WATTROOM.md has the server prompt when the curve outgrows the setting,
	// and a settings sub-page was the only place that did. The decline is
	// remembered, keyed on the value.
	const profile = createProfileStore();
	// The suggestion rides on /api/me, which a ride just saved has moved:
	// read it again on the way in, as Home does (#2626).
	void account.arrive();
	let declined = $state(declinedSuggestion('ftp'));
	let applied = $state(false);
	const suggestion = $derived(
		account.me?.suggestedFtp &&
			!applied &&
			!suggestionDeclined(account.me.suggestedFtp, declined)
			? account.me.suggestedFtp
			: null,
	);
	async function applySuggestion(next: number) {
		const message =
			(await pushProfile({ ftpWatts: next })) ??
			profile.update({ ftp: next, ftpMeasuredAt: Date.now() });
		if (message) {
			toasts.push(message, { tone: 'error' });
			return;
		}
		applied = true;
		toasts.push(`FTP set to ${next} W — every workout now scales to it.`);
	}
	// The same, for the LTHR a hard solo ride suggests (#1620). Its own decline
	// memory: keeping an FTP says nothing about a heart rate.
	let lthrDeclined = $state(declinedSuggestion('lthr'));
	let lthrApplied = $state(false);
	const lthrSuggestion = $derived(
		account.me?.suggestedLthr &&
			account.me.lthr &&
			!lthrApplied &&
			!suggestionDeclined(account.me.suggestedLthr, lthrDeclined)
			? account.me.suggestedLthr
			: null,
	);
	async function applyLthr(next: number) {
		// The account first, this browser second (#1543, #1571).
		const message =
			(await pushProfile({ lthr: next })) ?? profile.update({ lthr: next });
		if (message) {
			toasts.push(message, { tone: 'error' });
			return;
		}
		lthrApplied = true;
		toasts.push(`LTHR set to ${next} bpm — your heart-rate zones follow it.`);
	}
	// Device-only leftovers: summaries the server did not take — refused for
	// being under a minute, saved while it was unreachable, or from before
	// #110. They stay listed here until cleared; one whose seconds the ride
	// buffer still holds opens to save them (#4262).
	const device = createHistoryStore(() => account.me?.id);
	let opened = $state<RideRecord | null>(null);

	async function clearDevice() {
		const n = device.all.length;
		const ok = await confirm({
			title: `Clear ${n} device ride${n === 1 ? '' : 's'}?`,
			body: 'These summaries exist only on this device — nothing can bring them back.',
			action: 'Clear them',
		});
		if (ok) device.clear();
	}

	// The list is paged (#1549). An older page's failure is its own inline
	// line — the page banner is for the page.
	const list = untrack(() => createRideList(data));
	const rides = $derived(list.rides);
	let error = $state<string | null>(untrack(() => data.ridesError));
	const weeks = $derived(byWeek(rides ?? []));
	const bars = $derived(weekBars(weeks, list.more));
	const tallest = $derived(Math.max(...bars.map((bar) => bar.seconds), 0));

	// What the row's menu leaves to this page once a ride is gone.
	function forget(ride: ServerRide) {
		list.remove(ride.id);
		// The charts count this ride — they have to be asked again.
		void loadProgression();
	}

	// A ride from this device reached the account: its summary goes, and the
	// list and the charts are asked again for it.
	function savedHere(summaryId: string) {
		device.remove(summaryId);
		void load();
		void loadProgression();
	}

	// The outbox sent a ride this device kept (#4600), since the list was read
	// or while it was: the list has it now.
	let sentSeen = untrack(() => data.sent);
	$effect(() => {
		if (outbox.sent === sentSeen) return;
		sentSeen = outbox.sent;
		void load();
		void loadProgression();
	});

	// A chart's drilldown (the rides chart above, once /progression's) lands here with ?ride=<id> — ring it.
	const linked = $derived(page.url.searchParams.get('ride'));
	let highlightId = $state<string | null>(null);

	// A ride that never reached the account waits here (#2616): Home and the
	// channel's banner point at this page, not at /ride's setup screen.
	let recoverError = $state<string | null>(null);

	async function load() {
		const res = await api<RidesPage>('/api/rides');
		if (res.ok) {
			list.restart(res.data);
			error = null;
			await ring(linked);
		} else {
			error = res.error.message;
		}
	}

	// The rides arrive seeded from load() (#772) and nothing calls load()
	// until Retry — so the mount is where the ring happens now (#824). It
	// follows the address alone: following the list too, every older page
	// looked for the ride again and took the view back to it.
	$effect(() => {
		const picked = linked;
		untrack(() => void ring(picked));
	});

	async function ring(picked: string | null) {
		if (picked && (await list.find(picked))) {
			highlightId = picked;
			await tick();
			// Instant, retried: smooth scrolling gets cancelled by the route
			// transition, and arriving from another page needs a position,
			// not an animation.
			for (const delay of [50, 400]) {
				setTimeout(() => {
					const row = document.getElementById(`ride-${picked}`);
					if (!row) return;
					const box = row.getBoundingClientRect();
					if (box.top > window.innerHeight * 0.8 || box.top < 0) {
						row.scrollIntoView({ behavior: 'instant', block: 'center' });
					}
				}, delay);
			}
		}
	}

	// ── Progression, absorbed (ADR-0020) ─────────────────────────────────────
	// The charts and the rides they are drawn from were two pages, and every
	// drilldown was a navigation between them.
	let progression = $state<Progression | null>(untrack(() => data.progression));
	let progressionError = $state<string | null>(
		untrack(() => data.progressionError),
	);
	async function loadProgression() {
		const res = await fetchProgression();
		if (res.ok) {
			progression = res.data;
			progressionError = null;
		} else {
			progressionError = res.error.message;
		}
	}

	// The drilldowns stay put now: the ride they point at is further down this
	// same page, so they ring it instead of navigating.
	async function ringRide(id: string) {
		if (!(await list.find(id))) return;
		highlightId = id;
		await tick();
		document.getElementById(`ride-${id}`)?.scrollIntoView({ block: 'center' });
	}
	/** How far a day's click may snap to a neighbouring ride (#1692): most
	 *  days carry none, and ringing a ride weeks away read as wrong. */
	const DAY_SNAP = 3;
	function openDay(date: string) {
		const target = new Date(date + 'T12:00:00Z').getTime();
		let best: string | null = null;
		let dist = Infinity;
		for (const ride of progression?.rides ?? []) {
			const d = Math.abs(new Date(ride.date).getTime() - target);
			if (d < dist) {
				dist = d;
				best = ride.id;
			}
		}
		if (best && dist <= DAY_SNAP * 24 * 3600 * 1000) {
			void ringRide(best);
			return;
		}
		const [y, m, d] = date.split('-').map(Number);
		toasts.push(
			`No rides on ${new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}.`,
		);
	}
</script>

<svelte:head><title>Rides · WattRoom</title></svelte:head>

<main class="page">
	<h1 class="page-title">Rides</h1>

	{#if recoverError}
		<div class="mt-6"><Banner tone="error">{recoverError}</Banner></div>
	{/if}
	<RecoveredRides
		onError={(message) => (recoverError = message)}
		onSaved={(ride) => savedHere(String(ride.startedAt))}
	/>

	<!-- The prompts stand on their own (#2626): drawn inside the charts'
	     branch, a failed progression read hid them as well. -->
	{#if (lthrSuggestion && account.me?.lthr) || ((suggestion || account.me?.weightConfirmDue) && account.me)}
		<div class="mt-6 grid gap-3">
			{#if lthrSuggestion && account.me?.lthr}
				<LthrPrompt
					current={account.me.lthr}
					suggested={lthrSuggestion}
					onApply={() => void applyLthr(lthrSuggestion)}
					onKeep={() => {
						declineSuggestion('lthr', lthrSuggestion);
						lthrDeclined = lthrSuggestion;
					}}
				/>
			{/if}
			{#if (suggestion || account.me?.weightConfirmDue) && account.me}
				<FtpPrompt
					current={account.me.ftpWatts}
					suggested={suggestion}
					best20={account.me.best20m ?? 0}
					weightKg={account.me.weightConfirmDue ? account.me.weightKg : null}
					onApply={() => suggestion && void applySuggestion(suggestion)}
					onKeep={() => {
						if (!suggestion) return;
						declineSuggestion('ftp', suggestion);
						declined = suggestion;
					}}
				/>
			{/if}
		</div>
	{/if}

	{#if error}
		<div class="mt-8">
			<Banner tone="error">
				{error}
				{#snippet action()}
					<button onclick={() => void load()} class="btn-link text-xs">
						Retry
					</button>
				{/snippet}
			</Banner>
		</div>
	{:else if rides === null}
		<div class="mt-8 grid gap-3">
			{#each { length: 3 } as _, i (i)}
				<div class="border-frame rounded-lg border px-5 py-4">
					<Skeleton class="h-4 w-48" />
					<Skeleton class="mt-2 h-3 w-28" />
				</div>
			{/each}
		</div>
	{:else if rides.length === 0}
		<!-- Empty states teach (AGENTS.md), and this one is about
		     the ACCOUNT's rides: gated on the device list too, a rider with
		     one device-only summary and no account ride got an empty <ul>
		     under no heading instead (#2181). The device section below says
		     its own piece either way. -->
		<div class="mt-8">
			<EmptyState>
				{NO_RIDES_YET}
				{#snippet cta()}
					<a href="/ride?alone" class="btn btn-primary">Ride alone</a>
				{/snippet}
			</EmptyState>
		</div>
	{:else}
		{@const failed = rides.filter(
			(ride) => ride.exportState === 'failed',
		).length}
		{#if failed > 0}
			<div class="mt-8">
				<Banner tone="warn">
					{failed === 1 ? 'One ride' : `${failed} rides`} could not be sent to Strava.
					Open a marked ride to try again.
				</Banner>
			</div>
		{/if}
		<!-- The newest week with a ride in it leads: this one, or on a Monday
		     morning the last. -->
		{@const newest = weeks[0]}
		<div class="mt-5 flex items-end justify-between gap-6">
			<p class="shrink-0">
				<span
					class="font-display block text-5xl leading-none font-bold tracking-tight tabular-nums sm:text-6xl"
				>
					{formatDuration(newest.seconds)}
				</span>
				<span class="text-muted mt-2 block text-sm">
					{weekLabel(newest.at)}, {newest.rides.length}
					{newest.rides.length === 1 ? 'ride' : 'rides'}
				</span>
			</p>
			{#if tallest > 0}
				<div
					class="flex h-20 max-w-xl flex-1 items-end gap-1 sm:h-24 sm:gap-2"
					role="img"
					aria-label="Your time on the bike, week by week, this week last"
				>
					{#each bars as bar (bar.at)}
						<span
							class="max-w-16 flex-1 rounded-t {bar.at === newest.at
								? 'bg-ink'
								: 'bg-neon/50'}"
							style:height="max(3px, {(bar.seconds / tallest) * 100}%)"
							title="{weekLabel(bar.at)}: {formatDuration(bar.seconds)}"
						></span>
					{/each}
				</div>
			{/if}
		</div>
		{#each weeks as week, i (week.at)}
			<section class="mt-8">
				<div class="border-frame flex items-baseline gap-3 border-b pb-2">
					<h2 class="font-display font-bold">{weekLabel(week.at)}</h2>
					<!-- With older rides to load, the last week may not be whole. -->
					{#if !list.more || i < weeks.length - 1}
						<p class="text-muted num ml-auto text-xs">
							{week.rides.length}
							{week.rides.length === 1 ? 'ride' : 'rides'} · {formatDuration(
								week.seconds,
							)}
						</p>
					{/if}
				</div>
				<ul class="divide-frame divide-y">
					{#each week.rides as ride (ride.id)}
						<RideRow
							{ride}
							server={ride}
							highlighted={highlightId === ride.id}
							{forget}
						/>
					{/each}
				</ul>
			</section>
		{/each}
		{#if list.more}
			<div class="mt-3">
				{#if list.error}
					<div class="mb-2">
						<Banner tone="error">
							{list.error}
							{#snippet action()}
								<button
									onclick={() => void list.loadMore()}
									class="btn-link text-xs"
								>
									Retry
								</button>
							{/snippet}
						</Banner>
					</div>
				{/if}
				<button
					onclick={() => void list.loadMore()}
					disabled={list.loading}
					class="btn btn-secondary"
				>
					{list.loading ? 'Loading…' : 'Load older rides'}
				</button>
			</div>
		{/if}
	{/if}

	{#if device.all.length > 0}
		<h2 class="section-title mt-10">On this device only</h2>
		<p class="text-muted mt-1 text-xs">
			Summaries the server did not take. Open one to save it to your account
			while this device still has its seconds. A ride under a minute stays here.
		</p>
		<ul class="divide-frame mt-3 divide-y">
			{#each device.all as ride (ride.id)}
				<RideRow
					{ride}
					highlighted={highlightId === ride.id}
					{forget}
					open={() => (opened = ride)}
				/>
			{/each}
		</ul>
		{#if opened}
			{@const ride = opened}
			<DeviceRide
				{ride}
				onclose={() => (opened = null)}
				onSaved={() => {
					savedHere(ride.id);
					// A slow save must not close another ride opened meanwhile.
					if (opened?.id === ride.id) opened = null;
				}}
			/>
		{/if}
		<!-- The only copy there is: a confirm, as errors.md keeps for the
		     genuinely destructive (audit 2026-09-09). -->
		<button onclick={() => void clearDevice()} class="btn btn-danger mt-4">
			Clear device rides
		</button>
	{/if}

	<!-- Progression, absorbed (ADR-0020): the charts and the rides they are
	     drawn from were two pages, and every drilldown was a navigation
	     between them. The list comes first, as the page's name says; the
	     charts follow it and ring a ride up the page. -->
	{#if progressionError}
		<div class="mt-8">
			<Banner tone="error">
				{progressionError}
				{#snippet action()}
					<button
						onclick={() => void loadProgression()}
						class="btn-link text-xs"
					>
						Retry
					</button>
				{/snippet}
			</Banner>
		</div>
	{:else if progression === null}
		<div class="mt-8 grid gap-3">
			{#each { length: 2 } as _, i (i)}
				<div class="border-frame rounded-lg border p-6">
					<Skeleton class="h-4 w-48" />
					<Skeleton class="mt-4 h-40" />
				</div>
			{/each}
		</div>
	{:else if progression.rides.length > 0}
		<h2 class="section-title mt-10">Progression</h2>
		<div class="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
			<span class="text-muted text-xs">
				Category
				<span class="text-ink font-display text-sm font-bold">
					{progression.category}
				</span>
				{#if progression.wkg > 0}
					· {progression.wkg.toFixed(1)} w/kg, 90-day best 20 min
				{/if}
			</span>
		</div>

		<!-- Side by side only when both have something to draw: beside a sparse
		     FTP card the chart's height would leave a hole in the row (#3814). -->
		<div
			class="mt-3 grid gap-3 {trendSparse(progression.rides)
				? ''
				: 'xl:grid-cols-2'}"
		>
			<div class="panel panel-xl">
				<h2 class="text-ink text-sm font-semibold">Best power by duration</h2>
				<!-- ADR-0016: every load-derived surface says what it is scoped to (#1692). -->
				<span class="text-muted-dim text-[11px]">
					based on your WattRoom rides
				</span>
				<!-- Interpretation lives in the UI, not the rider's head: every
				     panel says what its numbers mean in one line. -->
				<p class="text-muted mt-0.5 mb-4 max-w-2xl text-xs">
					Your hardest average power held for each duration. The shades compare
					now with your past: a darker bar reaching its lighter neighbours means
					you're back at your best.
				</p>
				<PowerCurveChart
					d30={progression.curve.d30}
					d90={progression.curve.d90}
					all={progression.curve.all}
				/>
			</div>
			<div class="panel panel-xl">
				<h2 class="text-ink text-sm font-semibold">FTP over the last year</h2>
				<!-- ADR-0016: every load-derived surface says what it is scoped to (#1692). -->
				<span class="text-muted-dim text-[11px]">
					based on your WattRoom rides
				</span>
				<p class="text-muted mt-0.5 mb-4 max-w-2xl text-xs">
					The line is the FTP your rides were scored against; each dot is a
					ride's best 20 minutes, and each diamond the FTP a ramp test set. Dots
					climbing away above the line mean your FTP is due a retest.
				</p>
				<FtpTrendChart
					rides={progression.rides}
					onpick={(ride) => ringRide(ride.id)}
				/>
			</div>
			{#if progression.load && progression.load.series.length > 1}
				{@const load = progression.load}
				<div class="panel panel-xl xl:col-span-2">
					<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
						<h2 class="text-ink text-sm font-semibold">Training load</h2>
						<!-- ADR-0016: every load-derived surface says what it is scoped to (#1692). -->
						<span class="text-muted-dim text-[11px]">
							based on your WattRoom rides
						</span>
						{#if load.building}
							<span class="text-muted text-xs italic">
								building history — form shows after your first month
							</span>
						{:else}
							<span class="text-ink font-display text-sm font-semibold">
								form {load.formPct > 0 ? '+' : ''}{Math.round(load.formPct)}%
							</span>
							<span class="text-muted text-xs">
								{FORM_SENTENCES[load.zone] ?? load.zone}
							</span>
						{/if}
					</div>
					<p class="text-muted mt-0.5 mb-4 max-w-2xl text-xs">
						Every ride adds load. Fitness is the load your body is used to (a
						slow 42-day average); fatigue is the last week (fast). Training with
						fatigue a little above fitness is what builds — far above it is
						where recovery earns more than riding.
					</p>
					<FitnessChart series={load.series} onpick={openDay} />
				</div>
			{/if}
		</div>
	{/if}
</main>
