<script lang="ts">
	// "Am I on target", as one instrument — used by every surface where you are
	// riding, which is the point: the group session, the solo ride and the ramp
	// test were three different designs for one activity.
	//
	// The number is a needle. It travels horizontally with your power over a
	// track that marks the tolerance band, so "left or right of the bright
	// slot" reads before any digit does. clamp() keeps it on screen at 0 W and
	// at a sprint without a resize observer.
	import {
		CEILING,
		fillPct,
		ZONE_NAMES,
		zoneOf,
	} from '#lib/components/zones.ts';
	import { targetState } from '#lib/channel/types.ts';
	import { wkg } from '#lib/format.ts';
	import TabularFigures from '#lib/components/TabularFigures.svelte';
	import ZoneDot from '#lib/components/ZoneDot.svelte';
	import PowerTrack from '#lib/session/PowerTrack.svelte';

	// Primitives, not a LiveRider: the solo ride and the ramp test have watts
	// and a target without a roster to belong to, and coupling the instrument
	// to the voice channel's view model is what kept them on a separate design.
	let {
		watts,
		target,
		ftp,
		compact = false,
		tv = false,
		targetLabel = 'target',
		fullScale = undefined,
		stale = false,
		idle = false,
		kg = undefined,
	}: {
		watts: number;
		target: number;
		ftp: number;
		/** Collapsed to a single bar — what it becomes under a shared player. */
		compact?: boolean;
		/** TV mode: the same instrument sized in vh, so it holds at 3 m on any
		 *  panel. One design at two distances, not two designs. */
		tv?: boolean;
		/** The ramp test prescribes a step, not a target. */
		targetLabel?: string;
		/** The right-hand end of the track in watts; FTP × 1.5 unless said (#1565). */
		fullScale?: number;
		/**
		 * Nothing is being measured (#2851): the trainer went quiet, and what
		 * is left is its last number. Glow means live (ADR-0005), so it goes,
		 * the number with it, and the line says why — a rider three metres
		 * away reads the number, not the banner above it.
		 */
		stale?: boolean;
		/**
		 * Nothing is paired that could measure (#2941). The same quiet face as
		 * `stale`, but not a fault, so it says what to do instead of "no
		 * signal" — capability gating, not an error (ux.md).
		 */
		idle?: boolean;
		/** Weight, when the surface keeps W/kg beside the watts (TARGETS D17). */
		kg?: number | null;
	} = $props();

	const quiet = $derived(stale || idle);
	const pct = (w: number) => fillPct(w, ftp, fullScale);
	const shown = $derived(quiet ? 0 : watts);
	const state = $derived(targetState({ watts: shown, target }));
	const zone = $derived(zoneOf(shown, ftp));
	const numeral = $derived(quiet ? 'text-muted' : 'text-watt glow-text-strong');
</script>

{#if compact}
	<div class="flex items-center gap-6">
		<span class="flex shrink-0 items-baseline gap-1.5">
			<span
				class="font-display {numeral} text-4xl leading-none font-bold tabular-nums"
			>
				{quiet ? '—' : watts}
			</span>
			<span class="eyebrow">
				w{#if kg !== undefined}
					· {quiet ? '—' : wkg(watts, kg)} W/kg{/if}
			</span>
		</span>
		<span class="min-w-0 flex-1">
			<PowerTrack watts={shown} {target} {ftp} {fullScale} class="h-3" />
		</span>
		<span
			class="shrink-0 text-xs tabular-nums {state.inBand
				? 'text-ok'
				: 'text-muted'}"
		>
			{idle
				? 'no trainer'
				: stale
					? 'no signal'
					: state.has
						? `${targetLabel} ${target} W`
						: 'no target'}
		</span>
	</div>
{:else}
	<!-- In flow, not pinned to the foot of a fixed box (#2888): 112 px held
	     about 130 of number, "watts" and zone line, and the rest spilled up
	     over whatever named the number — a phone's "watching …". The floor
	     reserves all three lines so the zone line arriving moves nothing. -->
	<!-- The number glides by `transform`, measured in the readout's own width
	     (cqw), never by `left` (#2998): moving it by layout repainted its
	     glow's two large blurs on every frame of each second's glide, ~24%
	     GPU on a MacBook. A transform only moves what was drawn. The glide
	     is 250 ms, as is the fill's (#3199): while the big glowing number
	     moves, a 5K 165 Hz display is recomposited at its full rate. Its
	     centre stops half its own width (the 50 %) from either edge, so four
	     digits stay inside the box (#3869). -->
	<div
		data-testid="instrument-readout"
		class="@container flex items-end {tv ? 'min-h-[22vh]' : 'min-h-32'}"
	>
		<div
			class="ease-live w-max text-center transition-transform duration-[250ms] {watts >=
			1000
				? 'flex flex-col items-center'
				: ''}"
			style="transform: translateX(calc(clamp(50%, {pct(
				shown,
			)}cqw, 100cqw - 50%) - 50%))"
		>
			<div
				class={watts >= 1000
					? 'contents'
					: 'flex items-end justify-center gap-4'}
			>
				<span
					class="font-display {numeral} block leading-[0.85] font-bold tabular-nums {tv
						? 'text-[16vh]'
						: 'text-watts'}"
				>
					<TabularFigures value={quiet ? '—' : watts} />
				</span>
				{#if kg !== undefined}
					<!-- W/kg beside the 3 s power, under it from 1000 W (D17, ride-road-world item 9). -->
					<span
						class="flex flex-col text-left {watts >= 1000
							? 'order-2 mt-2 items-center'
							: 'items-start'}"
					>
						<span class="ride-label {tv ? 'text-[3vh]' : ''}">W/kg</span>
						<span
							class="font-display text-ink leading-none font-bold tabular-nums {tv
								? 'text-[6vh]'
								: 'text-4xl'}"
						>
							{quiet ? '—' : wkg(watts, kg)}
						</span>
					</span>
				{/if}
			</div>
			<span class="eyebrow order-1 {tv ? 'text-[3vh]' : ''}">watts</span>
			<!-- The zone you are actually in, named (#1531, ADR-0046): the gauge
			     has been tinted by it since #386 and never said which one, so the
			     colour was a code with no key on the one screen that could give
			     it one. Silent at 0 W — Z1 for a rider who stopped is a lie. -->
			{#if shown > 0}
				<!-- Muted words and a zone dot (#2856): the ramp is fitted to a
				     fill's floor, and Z1 written in its own colour was 2.1:1. -->
				<span
					class="ride-label order-3 flex items-center justify-center gap-1 {tv
						? 'text-[3vh]'
						: ''}"
				>
					<ZoneDot {zone} class={tv ? 'size-[1.8vh]' : 'size-1.5'} />z{zone}
					{ZONE_NAMES[zone]}
				</span>
			{/if}
		</div>
	</div>

	<div class={tv ? 'mt-[1.5vh]' : 'mt-3'}>
		<PowerTrack
			watts={shown}
			{target}
			{ftp}
			{fullScale}
			class={tv ? 'h-[4vh]' : 'h-12'}
		/>
	</div>

	<div
		class="text-muted flex items-baseline tabular-nums {tv
			? 'mt-[1vh] text-[3vh]'
			: 'mt-2 text-xs'}"
	>
		<span>0</span>
		<span
			class="mx-auto {tv ? 'text-[3vh]' : 'text-sm'} {state.inBand
				? 'text-ok'
				: state.delta > 0
					? 'text-warn'
					: 'text-muted'}"
		>
			{#if idle}
				no trainer — pair one to see your watts
			{:else if stale}
				no signal
			{:else if !state.has}
				no {targetLabel} — spin easy
			{:else if state.inBand}
				on {targetLabel} · {target} W
			{:else}
				{state.delta > 0 ? '+' : ''}{state.delta} W · aim for {target}
			{/if}
		</span>
		<span>{Math.round(fullScale ?? ftp * CEILING)}</span>
	</div>
{/if}
