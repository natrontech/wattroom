<script lang="ts">
	/**
	 * The range the flat views stand in front of (#4536): the 3D world's ridges,
	 * still as far hills are, drawn once. The road's Skyline and the workout's
	 * graph share it, so a flat ride is a place whichever it draws.
	 */
	let {
		/** The valley's floor before them, for a road to run through. */
		land = false,
	}: { land?: boolean } = $props();

	let width = $state(0);
	let height = $state(0);
	// The ridges keep their shape at any width: a narrow window sees less of
	// the range rather than the range squeezed into spikes. Their 1200 units
	// span a desk window about 2.6 times as wide as the ground is tall.
	const span = $derived(
		width && height
			? Math.min(1200, Math.round((1200 * width) / height / 3.1))
			: 1200,
	);
</script>

<div
	bind:clientWidth={width}
	bind:clientHeight={height}
	aria-hidden="true"
	class="pointer-events-none absolute inset-x-0 top-[16%] bottom-0 forced-colors:hidden"
>
	<svg
		viewBox="0 0 {span} 100"
		preserveAspectRatio="none"
		class="block h-full w-full"
	>
		<path
			d="M0,100V40L70,26L130,34L210,12L290,30L350,22L430,4L520,28L600,20L680,32L760,8L850,26L920,18L1010,34L1090,14L1160,24L1200,20V100Z"
			class="fill-ridge-far"
		/>
		<path
			d="M0,100V50L90,38L170,46L260,30L360,44L450,34L540,48L640,32L730,42L830,28L930,40L1030,34L1120,44L1200,36V100Z"
			class="fill-ridge-near"
		/>
		{#if land}<path
				d="M0,100V66L160,62L340,68L520,63L700,69L880,62L1060,67L1200,64V100Z"
				class="fill-land"
			/>{/if}
	</svg>
</div>
