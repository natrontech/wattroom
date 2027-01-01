<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { account } from '#lib/account.svelte.ts';
	import LevelBar from '#lib/components/LevelBar.svelte';
	import { play } from '#lib/sound/cues.ts';
	import { pulse } from '#lib/motion/transitions.ts';
	import MedalCard, { type Medal } from '#lib/components/MedalCard.svelte';
	import Stat from '#lib/components/Stat.svelte';
	import ZoneBar from '#lib/components/ZoneBar.svelte';
	import { ZONE_BG, ZONE_VAR, zoneOf } from '#lib/components/zones.ts';
	import type { LiveStats } from '#lib/ride/live-stats.svelte.ts';
	import RecapHeader from '#lib/ride/RecapHeader.svelte';
	import RoadRecap from '#lib/ride/RoadRecap.svelte';
	import { BATZEN_DAY_CAP, type RideBatzen } from '#lib/ride/batzen.ts';
	import {
		roadRecap,
		withBests,
		type RoadSample,
	} from '#lib/ride/road-recap.ts';
	import type { ClimbBest } from '#lib/road/attempts.ts';
	import type { Road } from '#lib/road/road.ts';
	import RaceResults from '#lib/race/RaceResults.svelte';
	import type { RaceBracket } from '#lib/protocol.ts';
	import {
		recapEyebrow,
		rideFigures,
		type RideKind,
	} from '#lib/ride/recap-frame.ts';
	import {
		averageWatts,
		curvePoints,
		normalizedPower,
		powerTrace,
		xpLines,
		zoneSeconds,
		type RideSample,
	} from '#lib/ride/stats.ts';

	// The closing card (#39's summary design, framed by #3686): what you did,
	// how well, what it earned — every number a SPEC formula over the rider's
	// own samples. It spans the column it is given; the actions ride the
	// header and the numbers sit under it, so neither waits below the fold.
	let {
		title,
		titleHref,
		kind = 'Workout',
		crew,
		samples,
		ftp,
		execution,
		stats,
		medal,
		placeName = 'WattRoom',
		riders,
		race,
		you = '',
		actions,
		status,
		unsaved = false,
		savedXp,
		batzen,
		road,
	}: {
		/** The ride's name: the workout's, or the road's. */
		title: string;
		titleHref?: string;
		kind?: RideKind;
		/** The crew a session rode with; absent on a ride alone. */
		crew?: string;
		samples: RideSample[];
		ftp: number;
		/** Absent when nothing scorable was ridden: shown as a dash, no bonus (#1454). */
		execution?: number;
		/** The ride's live stats, for its time inside the cadence and heart-rate bands. */
		stats?: Pick<LiveStats, 'onCadence' | 'onHeart'>;
		medal?: Medal;
		placeName?: string;
		/**
		 * Who rode it with you (#1559): the session's roster at the close.
		 * Absent on a solo ride, and the card adapts rather than forking — solo
		 * and session are one card (#1531).
		 */
		riders?: { id: string; name: string; execution?: number; you?: boolean }[];
		/** A race's results per Category (#3779), and who "You" is on them. */
		race?: RaceBracket[];
		you?: string;
		/** Secondary actions first, Done last (RecapHeader). */
		actions?: Snippet;
		/** What the save or the export said, under the header (errors.md). */
		status?: Snippet;
		/** The save failed (#2634): none of the XP below reached the account. */
		unsaved?: boolean;
		/** The saved ride's own XP, streak bonus in it (#3753): what the ride page reads. */
		savedXp?: number;
		/**
		 * What the saved ride put in the wallet (#4515), as the server answered
		 * it. This card is the rider's own; nothing shared ever carries it.
		 */
		batzen?: RideBatzen;
		/**
		 * The road, on a ride along one (#4516). `samples` are the rider's own
		 * seconds with their metres, where the card's own carry none (a
		 * session's); `route` the stored road, for its climbs' own metres;
		 * `timed` is ADR-0074's word, false on a bunch; `bests` the route's
		 * climb bests read after the save, and `rideId` the ride they name.
		 * Without it the card reads its own samples, untimed. A ride that
		 * placed no second on a road has no road section either way.
		 */
		road?: {
			samples?: RoadSample[];
			route?: Road;
			timed: boolean;
			bests?: ClimbBest[];
			rideId?: string;
		};
	} = $props();

	const roadSection = $derived.by(() => {
		const recap = roadRecap(road?.samples ?? samples, {
			ftp,
			timed: road?.timed ?? false,
			route: road?.route,
		});
		if (!recap || !road?.bests || !road.rideId) return recap;
		return {
			...recap,
			climbs: withBests(recap.climbs, road.bests, road.rideId),
		};
	});

	// The ride second by second (#1559): the screen a rider looks at while
	// catching their breath drew nothing, and the data was in memory.
	const TRACE_W = 600;
	const TRACE_H = 120;
	const trace = $derived(powerTrace(samples, ftp, TRACE_W, TRACE_H));
	// The trace, coloured by effort (#1559): a flat stroke said how hard it was
	// only to someone reading the FTP line against it. Every column takes the
	// colour of the zone it was ridden at — the same mark the downloadable ride
	// card draws, from the same buckets the path above is drawn from.
	const columns = $derived(
		(trace?.columns ?? []).map((column) => ({
			...column,
			y: TRACE_H - (column.watts / (trace?.top ?? 1)) * TRACE_H,
			zone: zoneOf(column.watts, ftp),
		})),
	);

	const seconds = $derived(samples.length);
	// Floored like the server's column — XP derives from it on both sides.
	const kj = $derived(
		Math.floor(samples.reduce((sum, s) => sum + s.watts, 0) / 1000),
	);
	const np = $derived(normalizedPower(samples));
	const zones = $derived(zoneSeconds(samples, ftp));
	const totalZoneSeconds = $derived(zones.reduce((a, b) => a + b, 0));
	const curve = $derived(curvePoints(samples));
	// The windows the ride was long enough for (#1559): two of four slots
	// were dashes on any ride under five minutes, which read as broken.
	const reached = $derived(curve.filter((point) => point.watts > 0));
	const strongest = $derived(Math.max(1, ...reached.map((p) => p.watts)));
	const together = $derived(
		riders
			? [...riders].sort(
					(a, b) =>
						Number(!!b.you) - Number(!!a.you) ||
						(b.execution ?? -1) - (a.execution ?? -1),
				)
			: [],
	);
	const xp = $derived(xpLines(kj, execution ?? 0, savedXp));
	// The day it closed, kept: a card left open past midnight stays Monday's.
	const closedAt = new Date();
	const eyebrow = $derived(recapEyebrow(closedAt, kind, crew));
	// The ride page's own numbers (`rideFigures`), one of them leading. An
	// unsaved ride earned nothing on the account, so its XP goes rather than
	// promise it.
	const figures = $derived(
		rideFigures({
			seconds,
			kj,
			avgWatts: averageWatts(samples),
			normWatts: np,
			execution,
			onCadence: stats?.onCadence,
			onHeart: stats?.onHeart,
			xp: unsaved ? undefined : xp.total,
		}),
	);
	/** What the XP is made of, each a line of its own. */
	const earned = $derived<[string, number][]>([
		[`${kj} kJ ridden`, kj],
		['On target', Math.round((execution ?? 0) * 50)],
		...(xp.extra > 0
			? ([['Streak bonus', xp.extra]] as [string, number][])
			: xp.extra < 0
				? ([['Over the day’s XP ceiling', xp.extra]] as [string, number][])
				: []),
	]);

	// The save landing (#4515's answer) pulses the XP it put on the account,
	// once, and only for a card that was showing the estimate before.
	let xpLine = $state<HTMLElement>();
	let estimated = untrack(() => savedXp === undefined);
	$effect(() => {
		if (savedXp === undefined || !estimated) return;
		estimated = false;
		pulse(xpLine);
	});

	// A medal announces itself once (SPEC: promotions announce, drops do not):
	// the fanfare, and the card stamping in on the same frame.
	let cheered = false;
	$effect(() => {
		if (medal && !cheered) {
			cheered = true;
			play('fanfare');
		}
	});
</script>

<article class="w-full" data-testid="closing-card">
	<RecapHeader {eyebrow} {title} {titleHref} {actions} />

	{#if status}
		<div class="has-[*]:mt-4">{@render status()}</div>
	{/if}

	<!-- Laid out as the ride's own page is: one number leads, two stand beside
	     it, then the picture, then the rest. -->
	{#if figures.lead}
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

	<section class="mt-6" data-testid="recap-trace" aria-label="how it went">
		{#if trace}
			<div class="relative -mx-4 sm:mx-0">
				<!-- viewBox and a percentage width, never a pixel width beside a
				     measured container (ux.md): it has to fit a phone. -->
				<svg
					viewBox="0 0 {TRACE_W} {TRACE_H}"
					width="100%"
					preserveAspectRatio="none"
					class="block h-40 sm:h-56"
					role="img"
					aria-label="power over the ride, against your FTP"
				>
					<!-- A column per bucket, in the colour of the zone it was
					     ridden at — not a gradient up the axis, which paints the
					     bottom of a threshold effort Z1 because that is the height
					     it passes through. Column by column is how hard it was
					     *then*, which is the question. -->
					{#each columns as column (column.x)}
						<rect
							x={column.x}
							y={column.y}
							width={column.width}
							height={TRACE_H - column.y}
							fill={ZONE_VAR[column.zone]}
							fill-opacity="0.55"
						/>
						<!-- The lit edge, at rest: the same mark the downloadable
						     card draws, and the only thing here at full strength. -->
						<rect
							x={column.x}
							y={column.y}
							width={column.width}
							height={Math.min(2, TRACE_H - column.y)}
							fill={ZONE_VAR[column.zone]}
						/>
					{/each}
					<line
						x1="0"
						x2={TRACE_W}
						y1={trace.ftpY}
						y2={trace.ftpY}
						stroke="currentColor"
						stroke-width="1"
						stroke-dasharray="4 4"
						vector-effect="non-scaling-stroke"
						class="text-muted opacity-70"
					/>
				</svg>
				<!-- HTML, not <text>: the viewBox stretches. -->
				<span
					class="text-muted absolute right-0 -translate-y-full pb-0.5 text-xs leading-none max-sm:right-4"
					style:top="{(trace.ftpY / TRACE_H) * 100}%"
				>
					FTP <span class="num">{ftp}</span> W
				</span>
			</div>
		{/if}
		{#if totalZoneSeconds > 0}
			<div class="mt-5"><ZoneBar seconds={zones} legend /></div>
		{:else}
			<p class="text-muted text-sm">No riding recorded.</p>
		{/if}
	</section>

	{#if figures.rest.length > 0}
		<dl
			class="border-frame mt-8 grid grid-cols-3 gap-x-4 gap-y-6 border-t pt-6 sm:grid-cols-6"
		>
			{#each figures.rest as figure (figure.label)}
				<Stat {...figure} />
			{/each}
		</dl>
	{/if}

	<!-- Everything else, two to a row: the road's climbs, the crew's climb
	     board and the photos land here as more sections (#3141, #3147,
	     #3230), never as a new column. -->
	<div class="mt-10 grid items-start gap-10 lg:grid-cols-2">
		{#if race?.length}
			<RaceResults results={race} {you} />
		{/if}
		{#if roadSection}
			<RoadRecap recap={roadSection} />
		{/if}

		{#if together.length > 1}
			<!-- The moment the session ends is when who was there matters
			     (#1559): the card used to report one person's numbers. -->
			<section>
				<div class="flex items-baseline justify-between gap-3">
					<h2 class="section-title">Who rode</h2>
					{#if together.some((rider) => rider.execution !== undefined)}
						<span class="text-muted text-[13px]">On target</span>
					{/if}
				</div>
				<ul class="divide-frame mt-1 divide-y">
					{#each together as rider (rider.id)}
						<li class="flex items-baseline gap-3 py-2.5 text-sm">
							<span
								class="min-w-0 truncate {rider.you ? 'font-semibold' : ''}"
								title={rider.name}
							>
								{rider.you ? 'You' : rider.name}
							</span>
							{#if rider.execution !== undefined}
								<span class="num ml-auto font-bold">
									{Math.round(rider.execution * 100)}<span
										class="text-muted ml-0.5 text-xs font-medium"
									>
										%
									</span>
								</span>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if reached.length > 0}
			<section>
				<h2 class="section-title">Best power</h2>
				<dl class="mt-3 space-y-2.5">
					{#each reached as point (point.label)}
						<div class="flex items-center gap-3 text-sm">
							<dt class="text-muted w-12 shrink-0 text-xs">{point.label}</dt>
							<dd class="contents">
								<span class="h-2.5 flex-1" aria-hidden="true">
									<span
										class="block h-full rounded-full {ZONE_BG[
											zoneOf(point.watts, ftp)
										]}"
										style:width="{(point.watts / strongest) * 100}%"
									></span>
								</span>
								<span class="num w-14 text-right font-bold whitespace-nowrap">
									{point.watts}
									<span class="text-muted text-xs font-medium">W</span>
								</span>
							</dd>
						</div>
					{/each}
				</dl>
			</section>
		{/if}

		<section>
			<div class="flex items-baseline justify-between gap-3">
				<h2 class="section-title">Earned</h2>
				<span
					bind:this={xpLine}
					class="num origin-right text-sm font-bold whitespace-nowrap"
				>
					+{xp.total} <span class="text-muted text-xs font-medium">XP</span>
				</span>
			</div>
			<ul class="divide-frame mt-1 divide-y text-sm">
				{#each earned as [what, points] (what)}
					<li class="flex justify-between gap-3 py-2">
						<span class="text-muted">{what}</span>
						<span class="num">{points < 0 ? '' : '+'}{points}</span>
					</li>
				{/each}
				{#if batzen && !unsaved}
					<!-- What the ride paid (#4515): the save's own answer, never a
					     sum of our own, and only ever on this card. -->
					<li class="py-2" data-testid="recap-batzen">
						<div class="flex justify-between gap-3">
							<span class="text-muted">Batzen</span>
							<span class="num">+{batzen.earned}</span>
						</div>
						{#if batzen.held}
							<p class="text-muted mt-0.5 text-xs">
								{BATZEN_DAY_CAP} a day is the most riding pays.
							</p>
						{/if}
					</li>
				{/if}
			</ul>
			{#if unsaved}
				<p class="text-muted mt-1 text-[13px]">
					Not on your account: the ride has not been saved.
				</p>
			{:else if savedXp !== undefined && account.me?.totalXp !== undefined}
				<!-- It climbs as the save's XP lands (rider-lane.svelte.ts). -->
				<LevelBar xp={account.me.totalXp} class="mt-3" />
			{/if}
		</section>

		{#if medal}
			<section>
				<h2 class="section-title">Your medal</h2>
				<div class="stamp-in mt-3">
					<MedalCard {medal} {placeName} />
				</div>
			</section>
		{/if}
	</div>
</article>
