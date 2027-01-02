<script lang="ts">
	import {
		GATE_MAX_DB,
		GATE_MIN_DB,
		gateDb,
		gateLevel,
		gatePct,
	} from '#lib/channel/gate-scale.ts';

	let {
		level = 0,
		before = 0,
		effective,
		setting,
		transmitting = false,
		onThreshold,
		class: cls = '',
		title,
	}: {
		/** Own mic level this instant, analyser RMS 0..1. */
		level?: number;
		/** The same before noise cancellation took its part: the pale bar. */
		before?: number;
		/** The mark actually gating you: the room's, or yours doubled under
		 *  music. None while nothing is gating you. */
		effective?: number;
		/** The threshold you set: where the slider's thumb sits. */
		setting: number;
		/** The gate's verdict right now: is audio leaving this machine? */
		transmitting?: boolean;
		/** Given, the meter's track becomes the threshold slider. */
		onThreshold?: (threshold: number) => void;
		class?: string;
		title?: string;
	} = $props();

	/**
	 * The slider thumb (app.css, 6 px) travels between its own half-widths,
	 * so the meter is inset by exactly that half: a level and a threshold of
	 * the same value then land on the same pixel, which is the whole point.
	 */
	const HALF_THUMB = 3;
	const travel = (pct: number) =>
		`calc(${HALF_THUMB}px + (100% - ${2 * HALF_THUMB}px) * ${pct / 100})`;

	// Only worth a mark of its own when it is somewhere the thumb is not.
	const mark = $derived(
		onThreshold && effective === setting ? undefined : effective,
	);
</script>

<div class="relative h-7 in-[.riding]:h-11 {cls}" {title}>
	<!-- Named (#1966): whether the call hears you was colour on a bar and
	     nothing else — the one mid-ride state a rider checks for that reason. -->
	<div
		role="img"
		aria-label={transmitting
			? 'your voice gets through'
			: 'quiet, nothing gets through'}
		class="bg-muted/25 absolute top-1/2 h-2 -translate-y-1/2 overflow-hidden rounded-full"
		style="left: {HALF_THUMB}px; right: {HALF_THUMB}px"
	>
		<div
			class="bg-ink/25 absolute inset-y-0 left-0 rounded-full transition-[width] duration-(--dur-press)"
			style="width: {gatePct(before)}%"
		></div>
		<div
			class="relative h-full rounded-full {transmitting
				? 'bg-z4'
				: 'bg-muted/60'} transition-[width] duration-(--dur-press)"
			style="width: {gatePct(level)}%"
		></div>
	</div>
	{#if mark !== undefined}
		<!-- The line, on the level's own scale. -->
		<div
			class="bg-ink absolute top-1/2 h-5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
			style="left: {travel(gatePct(mark))}"
		></div>
	{/if}
	{#if onThreshold}
		<input
			type="range"
			class="gate-slider absolute top-1/2 left-0 m-0 w-full -translate-y-1/2"
			min={GATE_MIN_DB}
			max={GATE_MAX_DB}
			step="1"
			value={Math.round(gateDb(setting))}
			oninput={(e) => onThreshold(gateLevel(Number(e.currentTarget.value)))}
			aria-label="the line your voice has to pass"
			aria-valuetext="{Math.round(gateDb(setting))} decibels"
		/>
	{/if}
</div>
