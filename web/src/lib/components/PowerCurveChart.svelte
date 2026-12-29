<script lang="ts">
	// Best-effort power per SPEC curve window, three recency ranges (#222).
	// Recency is ordered (30 d ⊂ 90 d ⊂ all-time), so the series are one hue
	// at three opacity steps — sequential, not categorical, and readable for
	// every kind of color vision by lightness alone. Drawn 1:1 in container
	// pixels; neon grid per ADR-0005.
	import ChartTip from '#lib/components/ChartTip.svelte';
	import { SHOWN_WINDOWS as WINDOWS, type Curve } from '#lib/progression.ts';
	import { BAR_GAP, GUTTER, powerCurveGeometry } from './power-curve-geometry';

	let { d30, d90, all }: { d30: Curve; d90: Curve; all: Curve } = $props();
	const RANGES = [
		{ curve: () => all, label: 'All time', opacity: 0.25 },
		{ curve: () => d90, label: '90 days', opacity: 0.55 },
		{ curve: () => d30, label: '30 days', opacity: 1 },
	];

	let width = $state(600);
	const geo = $derived(powerCurveGeometry(width, WINDOWS.length));
	const W = $derived(geo.width);
	const H = 260;
	const PAD = { top: 30, bottom: 30 };
	const plotH = H - PAD.top - PAD.bottom;
	const barW = $derived(geo.barW);

	const max = $derived(
		Math.max(
			1,
			...WINDOWS.flatMap((w) => [d30[w.key], d90[w.key], all[w.key]]),
		),
	);
	const barH = (watts: number) => (watts / max) * plotH;

	// A direct label is centred on its bar, and the last group's bar sits close
	// enough to the right edge that the number ran past the viewBox once the
	// chart could actually be narrow (#1008). Clamp the anchor so the whole
	// label stays inside; 18 covers four digits at 15px.
	const LABEL_HALF = 18;
	const labelX = (x: number) =>
		Math.min(Math.max(x, GUTTER + LABEL_HALF), W - LABEL_HALF);

	let hovered = $state<{ wi: number; ri: number } | null>(null);
</script>

<div
	class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]"
	role="list"
	aria-label="legend"
>
	{#each RANGES as range (range.label)}
		<span class="text-muted flex items-center gap-1.5" role="listitem">
			<span
				class="bg-neon inline-block h-2.5 w-2.5 rounded-xs"
				style="opacity: {range.opacity}"
			></span>
			{range.label}
		</span>
	{/each}
</div>

<div class="mt-3 w-full" bind:clientWidth={width}>
	<svg
		viewBox="0 0 {W} {H}"
		width="100%"
		height={H}
		class="block"
		role="img"
		aria-label="Best power by duration, 30 days vs 90 days vs all time"
	>
		<!-- One mid gridline only: the top line collides with the direct labels
		     and the bars carry their own numbers anyway. Its label sits in the
		     left gutter, where no bar can be. -->
		<line
			x1="0"
			x2={W}
			y1={H - PAD.bottom - plotH * 0.5}
			y2={H - PAD.bottom - plotH * 0.5}
			stroke="currentColor"
			stroke-width="1"
			class="text-neon opacity-20"
		/>
		<text
			x="0"
			y={H - PAD.bottom - plotH * 0.5 - 6}
			class="fill-muted font-display text-[12px]"
		>
			{Math.round(max * 0.5)} W
		</text>
		{#each WINDOWS as win, wi (win.key)}
			{@const cx = geo.groupCentre(wi)}
			{#each RANGES as range, ri (range.label)}
				{@const watts = range.curve()[win.key]}
				{@const x = geo.barX(wi, ri)}
				<rect
					{x}
					y={H - PAD.bottom - barH(watts)}
					width={barW}
					height={Math.max(barH(watts), watts > 0 ? 2 : 0)}
					rx="5"
					class="fill-neon"
					style="opacity: {hovered?.wi === wi && hovered?.ri === ri
						? 1
						: range.opacity}"
					role="presentation"
					onpointerenter={() => (hovered = { wi, ri })}
					onpointerleave={() => (hovered = null)}
				/>
			{/each}
			<!-- Direct label on the current-capability bar only — selective, not a
			     number on every mark. -->
			{#if d30[win.key] > 0}
				<text
					x={labelX(cx + barW + BAR_GAP)}
					y={H - PAD.bottom - barH(d30[win.key]) - 8}
					text-anchor="middle"
					class="fill-ink font-display text-[15px] font-semibold"
				>
					{d30[win.key]}
				</text>
			{/if}
			<text
				x={labelX(cx)}
				y={H - 8}
				text-anchor="middle"
				class="fill-muted font-display text-[13px]"
			>
				{win.label}
			</text>
		{/each}
		<line
			x1="0"
			x2={W}
			y1={H - PAD.bottom}
			y2={H - PAD.bottom}
			stroke="currentColor"
			stroke-width="1.5"
			class="text-neon opacity-40"
		/>
		{#if hovered}
			{@const win = WINDOWS[hovered.wi]}
			{@const range = RANGES[hovered.ri]}
			{@const watts = range.curve()[win.key]}
			<ChartTip
				x={geo.barX(hovered.wi, hovered.ri) + barW / 2}
				y={H - PAD.bottom - barH(watts)}
				maxX={W}
				lines={[
					`Best ${win.label} · ${range.label.toLowerCase()}`,
					`${watts} W`,
				]}
			/>
		{/if}
	</svg>
</div>
