<script lang="ts">
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import { tooltip } from '#lib/tooltip.svelte.ts';

	// The ERG trim, beside the bike computer rather than on one of its pages:
	// it is the one control a rider reaches for mid-interval, so turning a
	// page must never hide it, and it keeps thumb-sized targets (ux.md).
	let {
		bias,
		onBias,
		hint,
		ride = false,
	}: {
		bias: number;
		/** Absent with no trainer paired: nothing to trim (ux.md gating). */
		onBias?: (step: number) => void;
		/**
		 * Why the trim is off, when the reason is not the usual one (#2075) —
		 * a screen that holds the trainer but does not drive it has one
		 * paired, and "pair a trainer" would send the rider to look for a
		 * problem that is not there.
		 */
		hint?: string;
		/**
		 * At the riding floor over the world (#3668): the trim's number at
		 * SPEC's 36 px and its label at 24 px (G4). The flat layout keeps its
		 * sizes until #3670.
		 */
		ride?: boolean;
	} = $props();

	// A dead control with no reason reads as a broken feature — riders report
	// "bias does nothing" when what is missing is the trainer it trims (#565).
	const NO_TRAINER = 'Pair a trainer to trim its target';
	const off = $derived(hint ?? NO_TRAINER);
</script>

<div
	data-ride-control="trim"
	class="flex shrink-0 items-center {ride ? 'gap-2' : 'bg-ink/8 rounded-lg'}"
>
	<button
		onclick={() => onBias?.(-0.01)}
		disabled={!onBias}
		{@attach tooltip('Ease the target by one percent', onBias ? null : off)}
		class="hover:bg-ink/14 active:bg-ink/20 grid h-11 w-11 place-items-center rounded-lg transition-colors disabled:opacity-40"
		aria-label="ease the target by one percent"
	>
		<Minus size={20} />
	</button>
	<span class="text-center">
		<!-- Wide enough for 100 %: at 99 % the buttons after it moved. -->
		<span
			class="num block min-w-[4.6ch] leading-none font-bold {ride
				? 'text-4xl'
				: 'text-lg'}"
		>
			{Math.round(bias * 100)}%
		</span>
		<span
			class={ride
				? 'ride-label'
				: 'text-muted text-[13px] leading-4 font-medium'}
		>
			target
		</span>
	</span>
	<button
		onclick={() => onBias?.(0.01)}
		disabled={!onBias}
		{@attach tooltip('Raise the target by one percent', onBias ? null : off)}
		class="hover:bg-ink/14 active:bg-ink/20 grid h-11 w-11 place-items-center rounded-lg transition-colors disabled:opacity-40"
		aria-label="raise the target by one percent"
	>
		<Plus size={20} />
	</button>
</div>
