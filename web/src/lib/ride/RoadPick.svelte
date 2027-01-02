<script lang="ts">
	/**
	 * The road picker's dialog, before a rider alone rides (#3027, #3671). The
	 * ride behind it keeps its road, and its world, until another is picked.
	 */
	import Check from '@lucide/svelte/icons/check';
	import X from '@lucide/svelte/icons/x';
	import Modal from '#lib/components/Modal.svelte';
	import RoadList from '#lib/ride/RoadList.svelte';
	import type { RideableRoute } from '#lib/ride/roads.ts';

	let {
		current,
		none,
		onpick,
		onclose,
	}: {
		/** The road ridden now. */
		current?: string;
		/** What riding without a road means here; absent where the ride needs one. */
		none?: string;
		/** The road picked, or null for none. */
		onpick: (route: RideableRoute | null) => void;
		onclose: () => void;
	} = $props();
</script>

<Modal label="Pick a road" {onclose} class="max-w-xl">
	<div class="mb-3 flex items-center justify-between gap-3 pl-3">
		<h2 class="section-title">Pick a road</h2>
		<button onclick={onclose} aria-label="Close" class="icon-btn">
			<X size={18} />
		</button>
	</div>
	<RoadList {current} {onpick} onsame={onclose} />
	{#if none}
		<div class="border-frame mt-4 border-t pt-3">
			<button
				onclick={() => onpick(null)}
				aria-pressed={!current}
				class="flex min-h-14 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors {current
					? 'hover:bg-ink/5'
					: 'bg-ink/10'}"
			>
				<span class="min-w-0 flex-1">
					<span class="block text-[15px] leading-5 font-semibold">No road</span>
					<span class="text-muted mt-0.5 block text-[13px]">{none}</span>
				</span>
				{#if !current}<Check size={20} aria-hidden="true" />{/if}
			</button>
		</div>
	{/if}
</Modal>
