<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { formatClock, formatKm } from '#lib/format.ts';
	import { isStale, subscribeHud, type HudSnapshot } from '#lib/hud/feed.ts';
	import { account } from '#lib/account.svelte.ts';
	import ZoneDot from '#lib/components/ZoneDot.svelte';
	import { bestTurn } from '#lib/ride/map-view.ts';
	import { planPoints, walk } from '#lib/road/draw.ts';
	import { ZONE_BG, ZONE_NAMES, ZONE_VAR } from '#lib/components/zones.ts';
	import GradeWedge from '#lib/road/GradeWedge.svelte';
	import RoadAhead from '#lib/road/RoadAhead.svelte';
	import { cadenceBand, heartBand, type Band } from '#lib/workout/block.ts';
	import { toleranceBand } from '#lib/workout/guards.ts';

	// The HUD (#296, ADR-0041): the rider's own numbers in a window of their
	// own — the shell floats it over whatever else is on screen while a ride
	// runs and WattRoom is not in front. A mirror of the riding screen through
	// the HUD feed; it reads no sensor and joins no channel.
	let snapshot = $state<HudSnapshot | null>(null);
	let now = $state(Date.now());
	$effect(() => {
		const stop = subscribeHud((s) => (snapshot = s));
		const clock = setInterval(() => (now = Date.now()), 1000);
		return () => {
			stop();
			clearInterval(clock);
		};
	});
	const quiet = $derived(isStale(snapshot, now));
	const shell = (globalThis as { wattroom?: { hud?: (on: boolean) => void } })
		.wattroom;
	// The band the riding screen uses, not a fourth copy of it (#2159): this
	// one dropped docs/SPEC.md's ±10 W floor, so under a 200 W target the HUD
	// read "off target" while the instrument it mirrors read "on target".
	// The clock that matters now: the block's time left; off a workout the
	// ride's, or the time ridden on a ride with no end.
	const block = $derived(snapshot?.block);
	const clock = $derived(
		!snapshot
			? null
			: block
				? { time: formatClock(block.left), word: 'left' }
				: snapshot.elapsed === undefined
					? { time: formatClock(snapshot.remaining), word: 'left' }
					: { time: formatClock(snapshot.elapsed), word: 'ridden' },
	);
	/** What comes takes the block's name from here on; before it, it stands beside it. */
	const NEXT_SECONDS = 20;
	const soon = $derived(!!block?.next && block.left <= NEXT_SECONDS);
	const label = $derived(block?.label ?? snapshot?.label ?? '');
	// What the block asks of your legs and your heart; a block that holds your
	// heart rate gives it the watts' place.
	const legs = $derived(cadenceBand(block, snapshot?.cadence ?? 0));
	const heart = $derived(heartBand(block, snapshot?.heartRate ?? 0));
	const hold = $derived(block?.hold && !snapshot?.fault ? heart : null);
	const road = $derived(snapshot?.road);
	// The window's ground takes your zone's colour, so a glance from across the
	// room says how hard you are riding before any number does.
	const tint = $derived(
		snapshot?.zone && !snapshot.fault && !quiet
			? `--zone:${ZONE_VAR[snapshot.zone]}`
			: '',
	);
	// The road from above, turned to fill its box. The shape is the same every
	// second and only the dot moves, so it is fitted again only when it changes.
	const MAP = { w: 96, h: 56, pad: 6 };
	const shapeKey = $derived(
		snapshot?.map && JSON.stringify([snapshot.map.x, snapshot.map.z]),
	);
	const mapLine = $derived.by(() => {
		if (!shapeKey) return null;
		const [x, z] = JSON.parse(shapeKey) as [number[], number[]];
		if (x.length < 2) return null;
		const fit = bestTurn(x, z, MAP.w, MAP.h, MAP.pad);
		return walk(planPoints(fit.x, fit.z, MAP.w, MAP.h, MAP.pad));
	});
	const mapAt = $derived(snapshot?.map?.at ?? 0);
	const zoneWords = $derived(
		snapshot?.zone
			? `Zone ${snapshot.zone}, ${ZONE_NAMES[snapshot.zone]}`
			: 'Coasting',
	);

	const onTarget = $derived(
		!!snapshot &&
			snapshot.target > 0 &&
			Math.abs(snapshot.watts - snapshot.target) <=
				toleranceBand(snapshot.target),
	);
</script>

<svelte:head><title>HUD · WattRoom</title></svelte:head>

<!-- Fills the shell's frameless window; draggable by its whole face, the
     close button excepted, so it can be moved without a title bar. The
     window is the container: the block inside is the shell's 320×152 at
     16 px, and any larger window scales that same block as one centred unit
     (#3678), so a browser tab on a second screen reads from the saddle. -->
{#snippet clockText()}
	{#if clock}<span class="num">{clock.time}</span>
		<span class="word">{clock.word}</span>{/if}
{/snippet}
<!-- The rail's cells (docs/spec/riding.md): the number over its word, all on
     the watts' baseline. A reading with nothing behind it is not drawn. -->
{#snippet stat(
	value: number,
	word: string,
	testid: string,
	tone = 'text-ink',
	zone = 0,
	digits = 0,
	band: Band | null = null,
)}
	<p class="flex flex-col items-end gap-[0.375em]" data-testid={testid}>
		<span
			class="stat num cap-box {band?.side
				? 'text-warn'
				: band?.inBand
					? 'text-ok'
					: tone}"
		>
			{value.toFixed(digits)}
		</span>
		{#if band}
			<!-- The target takes the unit's place: 85–95 beside a cadence is rpm. -->
			<span class="word text-ink font-semibold">
				<span class="sr-only">{word}, target </span>{band.side < 0
					? '↑ '
					: band.side > 0
						? '↓ '
						: ''}{band.text.replace(` ${band.unit}`, '')}
			</span>
		{:else}
			<span class="word text-ink/75 flex items-center gap-[0.25em]">
				{#if zone}<ZoneDot {zone} class="size-[0.5em]" />{/if}{word}
			</span>
		{/if}
	</p>
{/snippet}
<!-- Seven segments in the zone ramp, the current one lit, and how long
     it has been held. The ramp marks; the time is written in ink. A fault
     takes its row: the watts it would zone are not to be trusted. -->
{#snippet zones()}
	{#if snapshot?.zone !== undefined && !snapshot.fault}
		<div
			class="mt-[0.625em] flex items-center gap-[0.5em]"
			data-testid="hud-zones"
		>
			<div class="flex flex-1 gap-[0.125em]" role="img" aria-label={zoneWords}>
				{#each [1, 2, 3, 4, 5, 6, 7] as z (z)}
					<span
						class="h-[0.375em] flex-1 rounded-full {ZONE_BG[z]} {z ===
						snapshot.zone
							? ''
							: 'opacity-40'}"
						data-lit={z === snapshot.zone || undefined}
					></span>
				{/each}
			</div>
			{#if snapshot.zone > 0}
				<p class="zone-time text-ink shrink-0" data-testid="hud-zone-time">
					<span class="word text-ink/75">Z{snapshot.zone}</span>
					<span class="num">{formatClock(snapshot.zoneSeconds ?? 0)}</span>
				</p>
			{/if}
		</div>
	{/if}
{/snippet}

<main
	class="cave ground bg-surface text-ink safe-frame [container-type:size] relative grid h-dvh place-items-center overflow-hidden select-none"
	style="-webkit-app-region:drag;{tint}"
>
	{#if block && !quiet}
		<!-- How far through the block, along the window's whole foot. -->
		<div
			class="bg-ink/15 absolute inset-x-0 bottom-0 h-[max(4px,2cqh)]"
			data-testid="hud-block"
			aria-hidden="true"
		>
			<div
				class="bg-ink h-full origin-left motion-safe:transition-transform motion-safe:duration-1000 motion-safe:ease-linear forced-colors:bg-[CanvasText]"
				style="transform:scaleX({block.done})"
			></div>
		</div>
	{/if}
	{#if shell?.hud}
		<button
			onclick={() => shell.hud?.(false)}
			class="text-muted hover:text-ink absolute top-2 right-2 grid h-6 w-6 place-items-center rounded"
			style="-webkit-app-region: no-drag"
			aria-label="Close the HUD"
		>
			<X size={14} />
		</button>
	{/if}
	<div class="hud flex flex-col justify-center">
		{#if account.loaded && !account.me}
			<!-- #1667: the layout's gate would open the sign-in page in this
			     320 px box, and the shell cannot complete one anyway (ADR-0040). -->
			<p class="label">WattRoom</p>
			<p
				class="text-muted mt-[0.25em] text-[0.875em]"
				data-testid="hud-signed-out"
			>
				Sign in on the main window.
			</p>
		{:else if quiet || !snapshot}
			<p class="label">WattRoom</p>
			<p class="text-muted mt-[0.25em] text-[0.875em]" data-testid="hud-quiet">
				Waiting for a ride…
			</p>
		{:else}
			<!-- The label never widens the block (contain: inline-size): the
			     numbers set its width, and the label truncates to it. -->
			<div
				class="rows flex items-baseline gap-[0.5em] {shell?.hud
					? 'closes'
					: ''}"
			>
				<p
					class="label min-w-0 flex-1 truncate [contain:inline-size]"
					data-testid="hud-label"
				>
					{#if soon}<span class="text-ink font-bold">
							Next: {block?.next}
						</span>{:else}{label}{#if block?.next}<span
								class="ml-[0.5em] font-normal"
								data-testid="hud-next"
							>
								then {block.next}
							</span>{/if}{/if}
				</p>
				<p
					class="clock {block ? 'block-clock' : 'text-ink/75'}"
					data-testid="hud-remaining"
				>
					{@render clockText()}
				</p>
			</div>
			<div class="mt-[0.75em] flex items-baseline justify-between gap-[0.75em]">
				{#if hold}
					<div class="flex flex-col gap-[0.375em]">
						<p
							class="font-display cap-box text-[3.25em] font-bold tracking-[-0.03em] tabular-nums {snapshot.heartRate
								? 'text-watt glow-text'
								: 'text-muted'}"
							data-testid="hud-heart-lead"
						>
							{snapshot.heartRate || '—'}
						</p>
						<p
							class="word {hold.inBand
								? 'text-ok'
								: hold.side
									? 'text-warn'
									: 'text-ink/75'}"
						>
							<span class="sr-only">Heart rate,</span>
							Target {hold.text}
						</p>
					</div>
				{:else}
					<p class="flex flex-col gap-[0.375em]">
						<span
							class="font-display cap-box text-[3.25em] font-bold tracking-[-0.03em] tabular-nums {snapshot.fault
								? 'text-muted'
								: 'text-watt glow-text'}"
							data-testid="hud-watts"
						>
							{Math.round(snapshot.watts)}
						</span>
						<!-- What the block asks, else your zone, as on the ride's rail. -->
						<span
							class="word {onTarget && !snapshot.fault
								? 'text-ok'
								: 'text-ink/75'}"
							data-testid="hud-target"
						>
							{#if snapshot.target > 0}<span class="sr-only">Watts,</span>
								Target {Math.round(snapshot.target)} W
							{:else if snapshot.zone && !snapshot.fault}<span class="sr-only">
									Watts,
								</span>
								Z{snapshot.zone}
								{ZONE_NAMES[snapshot.zone]}
							{:else}Watts{/if}
						</span>
					</p>
				{/if}
				<div
					class="flex items-baseline gap-[0.75em]"
					data-testid="hud-secondary"
				>
					{#if snapshot.speedKph !== undefined}
						{@render stat(
							snapshot.speedKph,
							'km/h',
							'hud-speed',
							'text-ink',
							0,
							1,
						)}
					{/if}
					{#if snapshot.cadence !== undefined}
						{@render stat(
							snapshot.cadence,
							'rpm',
							'hud-cadence',
							'text-ink',
							0,
							0,
							legs,
						)}
					{/if}
					{#if hold}
						{@render stat(Math.round(snapshot.watts), 'W', 'hud-power')}
					{:else if snapshot.heartRate}
						{@render stat(
							snapshot.heartRate,
							'bpm',
							'hud-heart',
							'text-ink',
							snapshot.heartZone,
							0,
							heart,
						)}
					{/if}
				</div>
			</div>
			{#if snapshot.fault}
				<p
					class="text-danger mt-[0.25em] text-[0.75em]"
					data-testid="hud-fault"
				>
					{snapshot.fault === 'trainer'
						? 'Trainer signal lost — reconnecting'
						: 'Channel connection lost — reconnecting'}
				</p>
			{/if}
			{#if road && !snapshot.fault}
				<!-- On a road: the road from above with you on it, the grade under
				     you, and the next 2 km from the side with how far to the top or
				     the end. It takes the zone strip's row; the ground and the word
				     above say the zone. -->
				<div class="mt-[0.5em] flex items-center gap-[0.75em]">
					{#if mapLine}
						{@const [x, y] = mapLine.point(mapAt)}
						<svg
							viewBox="0 0 {MAP.w} {MAP.h}"
							class="h-[2.25em] w-[3.9em] shrink-0"
							role="img"
							aria-label="the road from above, and where you are on it"
							data-testid="hud-map"
						>
							<g
								fill="none"
								stroke-width="4"
								stroke-linejoin="round"
								stroke-linecap="round"
							>
								<path
									d={mapLine.between(0, 1)}
									class="stroke-ink/35 forced-colors:stroke-[GrayText]"
								/>
								{#if mapAt > 0}<path
										d={mapLine.between(0, mapAt)}
										class="stroke-ink forced-colors:stroke-[CanvasText]"
									/>{/if}
							</g>
							<circle
								cx={x}
								cy={y}
								r="6"
								stroke-width="3"
								class="fill-ink stroke-surface forced-colors:fill-[Highlight]"
							/>
						</svg>
					{/if}
					<p
						class="flex shrink-0 flex-col gap-[0.375em]"
						data-testid="hud-road"
					>
						<span class="stat num cap-box text-ink whitespace-nowrap">
							<GradeWedge
								grade={road.grade}
								class="mr-[0.15em] h-[0.8em]"
							/>{road.grade.toFixed(1)}<span class="word ml-[0.15em]">%</span>
						</span>
						<span class="word text-ink/75">grade</span>
					</p>
					{#if road.ahead}
						<div class="min-w-0 flex-1" data-testid="hud-ahead">
							<RoadAhead grades={road.ahead} class="h-[1.25em]" />
							<p
								class="word text-ink/75 mt-[0.375em] text-right whitespace-nowrap"
							>
								{formatKm(road.toTopM ?? (road.totalKm - road.km) * 1000)} km to
								{road.toTopM === undefined ? 'go' : 'the top'}
							</p>
						</div>
					{/if}
				</div>
			{:else}
				{@render zones()}
			{/if}
		{/if}
	</div>
</main>

<style>
	/* The close button's corner, where the block reaches into it: never the clock. */
	.closes {
		padding-right: max(0px, calc(2.25rem - (100cqw - 17.5em) / 2));
	}
	/* Solid mixes, not a glow: only your watts glow. */
	.ground {
		background-image: linear-gradient(
			to top,
			color-mix(in oklab, var(--zone, transparent) 28%, var(--color-surface)),
			color-mix(in oklab, var(--zone, transparent) 8%, var(--color-surface))
		);
	}
	/* The shell's 320×152 window at 16 px is the design (ADR-0041): every
	   size inside is in em, and the font size is whatever fits that block
	   into the window, never less than the shell's. */
	.hud {
		--em: max(16px, min(100cqw / 20, 100cqh / 9.5));
		font-size: var(--em);
		box-sizing: border-box;
		width: 20em;
		height: 9.5em;
		max-width: 100cqw;
		max-height: 100cqh;
		padding: 0.75em 1.25em;
	}
	.label {
		color: color-mix(in oklab, var(--color-ink) 75%, transparent);
		font-size: 0.8125em;
		font-weight: 500;
	}
	.stat {
		font-size: 1.125em;
		font-weight: 700;
	}
	.clock,
	.zone-time {
		font-size: 0.875em;
	}
	/* The block's time left is the second number you ride by. */
	.block-clock {
		font-size: 1.125em;
		font-weight: 700;
	}
	/* A word is a word: 11 px in the shell's window, never half a small number. */
	.word {
		font-size: calc(0.6875 * var(--em));
		line-height: 1;
	}
	/* A larger window (#3857) scales the same rows: 18em holds the widest, a
	   four-digit sprint beside a target, a cadence and a heart rate, so a
	   narrower window shrinks the block whole, never clips it. */
	@container (min-width: 480px) and (min-height: 200px) {
		.hud {
			--em: min(9cqh, 100cqw / 18);
			width: 16em;
			height: auto;
			padding: 0;
		}
		/* SPEC's time-left floor, kept when the width binds the block. */
		.clock {
			font-size: max(0.875em, 9cqh);
		}
		/* A road's name too long for one line wraps onto a second. */
		.label {
			line-height: 1.25;
			white-space: normal;
			display: -webkit-box;
			-webkit-box-orient: vertical;
			-webkit-line-clamp: 2;
			line-clamp: 2;
		}
	}
</style>
