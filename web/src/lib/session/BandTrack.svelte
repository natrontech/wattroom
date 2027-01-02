<script lang="ts">
	/**
	 * A cadence or heart-rate band as a slot on a track, your reading as its
	 * needle: PowerTrack's drawing for a number with no zones. Half the track
	 * is the band, or `reach` either side of a band with one end.
	 */
	import type { Band } from '#lib/workout/block.ts';

	let {
		band,
		value,
		reach = 15,
		class: extra = '',
	}: {
		band: Band;
		/** 0 while nothing is measured: no needle. */
		value: number;
		reach?: number;
		/** Its height, the caller's. */
		class?: string;
	} = $props();

	const low = $derived(band.low ?? band.high! - reach);
	const high = $derived(band.high ?? band.low! + reach);
	const from = $derived(low - (high - low) / 2);
	const pct = (v: number) =>
		Math.min(100, Math.max(0, ((v - from) / ((high - low) * 2)) * 100));
	const slot = $derived([
		band.low === undefined ? 0 : pct(low),
		band.high === undefined ? 100 : pct(high),
	]);
</script>

<div
	class="bg-surface-raised ring-ink/20 relative rounded-full ring-1 {extra}"
	aria-hidden="true"
	data-testid="band-track"
>
	<div
		class="absolute inset-y-0 rounded-full forced-color-adjust-none forced-colors:bg-[Highlight]/40 {band.inBand
			? 'bg-ok/70'
			: 'bg-neon/45'}"
		style="left:{slot[0]}%;width:{slot[1] - slot[0]}%"
	></div>
	{#if value > 0}
		<div
			class="bg-ink absolute -inset-y-1 w-1 -translate-x-1/2 rounded-full forced-colors:bg-[CanvasText]"
			style="left:{pct(value)}%"
		></div>
	{/if}
</div>
