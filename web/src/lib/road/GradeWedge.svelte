<script lang="ts">
	/**
	 * The slope under your wheels as a picture: a wedge that rises or falls to
	 * the right as the road does, taller and stronger the steeper it is, full
	 * from 12 % on, where the grade ramp ends. The number stands beside it.
	 */
	import { GRADE_FILL, gradeStep, SKYLINE } from '#lib/road/skyline.ts';

	let { grade, class: cls = '' }: { grade: number; class?: string } = $props();

	const FULL = SKYLINE.gradeEdges[3];
	const rise = $derived((Math.min(Math.abs(grade), FULL) / FULL) * 13);
	const line = $derived(
		grade >= 0 ? `1,15 23,${15 - rise}` : `1,${15 - rise} 23,15`,
	);
</script>

<svg
	viewBox="0 0 24 16"
	aria-hidden="true"
	data-testid="grade-wedge"
	class="inline-block {cls}"
>
	<polygon
		points="{line} {grade >= 0 ? '23,15' : '1,15'}"
		class="{GRADE_FILL[gradeStep(grade)]} forced-colors:fill-[GrayText]"
	/>
	<polyline
		points={line}
		fill="none"
		stroke-width="2"
		stroke-linecap="round"
		class="stroke-ink forced-colors:stroke-[CanvasText]"
	/>
	<line x1="1" y1="15" x2="23" y2="15" stroke-width="1" class="stroke-ink/40" />
</svg>
