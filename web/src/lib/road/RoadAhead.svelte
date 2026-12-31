<script lang="ts">
	/**
	 * The next 2 km from the side: the hill as you will ride it, each 100 m in
	 * its grade's step, you at its left edge. A flat road stays flat: the
	 * heights fill the box over at least 40 m, 2 % of the 2 km.
	 */
	import { GRADE_FILL, gradeStep } from '#lib/road/skyline.ts';

	let {
		grades,
		class: cls = '',
	}: {
		/** The readout's `ahead`: each 100 m's grade in %, nearest first. */
		grades: number[];
		class?: string;
	} = $props();

	const BARS = 20;
	const SPAN_FLOOR_M = 40;
	const heights = $derived(
		grades.reduce((all, g) => [...all, all[all.length - 1] + g], [0]),
	);
	const lo = $derived(Math.min(...heights));
	const span = $derived(Math.max(Math.max(...heights) - lo, SPAN_FLOOR_M));
	const y = (h: number) => 82 - ((h - lo) / span) * 70;
</script>

<div class="relative {cls}" data-testid="road-ahead">
	<svg
		viewBox="0 0 {BARS} 100"
		preserveAspectRatio="none"
		width="100%"
		height="100%"
		class="block"
		role="img"
		aria-label="The road's height over the next 2 km"
	>
		{#each grades as grade, i (i)}
			<polygon
				points="{i},100 {i},{y(heights[i])} {i + 1},{y(heights[i + 1])} {i +
					1},100"
				class="{GRADE_FILL[gradeStep(grade)]} forced-colors:fill-[GrayText]"
			/>
		{/each}
		<polyline
			points={heights.map((h, i) => `${i},${y(h)}`).join(' ')}
			fill="none"
			stroke-width="1.5"
			stroke-linejoin="round"
			vector-effect="non-scaling-stroke"
			class="stroke-ink/75 forced-colors:stroke-[CanvasText]"
		/>
	</svg>
	<!-- You: HTML, as the stretched viewBox makes an egg of a circle. -->
	<span
		aria-hidden="true"
		class="bg-ink ring-surface absolute left-0 size-2 -translate-1/2 rounded-full ring-2 forced-colors:bg-[Highlight]"
		style:top="{y(0)}%"
	></span>
</div>
