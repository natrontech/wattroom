<script lang="ts">
	/**
	 * The cadence a workout asks for, under its shape and on the same clock: a
	 * bar for each block that asks, as high as the rpm. Drawn only when it
	 * changes on the way; one cadence throughout is said in words.
	 */
	import { segmentsDuration } from '#lib/workout/engine.ts';
	import type { Segment } from '#lib/workout/types.ts';

	let {
		segments,
		class: cls = '',
		textClass = '',
	}: {
		segments: Segment[];
		class?: string;
		/** Padding for the words: the bars are often bled to a card's edge, under its shape. */
		textClass?: string;
	} = $props();

	// Past these no library workout asks; a rider's own is drawn at the edge.
	const LOW = 50;
	const HIGH = 120;
	const at = (rpm: number) =>
		((Math.min(HIGH, Math.max(LOW, rpm)) - LOW) / (HIGH - LOW)) * 100;
	const total = $derived(segmentsDuration(segments));
	const asked = $derived(
		segments
			.filter((s) => s.cadenceLow !== undefined || s.cadenceHigh !== undefined)
			.map((s) => ({
				x: s.startSeconds,
				width: s.seconds,
				low: s.cadenceLow ?? LOW,
				high: s.cadenceHigh ?? HIGH,
			})),
	);
	const changes = $derived(
		new Set(asked.map((b) => `${b.low}-${b.high}`)).size > 1,
	);
</script>

{#if changes}
	<div class={cls}>
		<p class="text-muted num flex justify-between text-xs {textClass}">
			<span>Cadence</span>
			<span>
				{Math.min(...asked.map((b) => b.low))}–{Math.max(
					...asked.map((b) => b.high),
				)} rpm
			</span>
		</p>
		<svg
			viewBox="0 0 {total || 1} 100"
			preserveAspectRatio="none"
			aria-hidden="true"
			class="mt-1 block h-8 w-full"
		>
			{#each asked as bar (bar.x)}
				<rect
					x={bar.x}
					width={bar.width}
					y={100 - at(bar.high)}
					height={Math.max(8, at(bar.high) - at(bar.low))}
					class="fill-ink/60"
				/>
			{/each}
		</svg>
	</div>
{/if}
