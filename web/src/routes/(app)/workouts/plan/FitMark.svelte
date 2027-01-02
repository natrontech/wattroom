<script lang="ts">
	/** How a plan's biggest week sits beside what the rider does now. */
	import type { Fit } from '#lib/workout/training.ts';

	let { fit, class: cls = '' }: { fit?: Fit; class?: string } = $props();
	const WORDS: Record<Fit, string> = {
		fits: 'Fits what you ride now',
		more: 'A step up from what you ride now',
		less: 'Less than you ride now',
	};
</script>

{#if fit}
	<span
		class="block text-xs {fit === 'fits' ? 'text-ink' : 'text-muted'} {cls}"
	>
		{WORDS[fit]}
	</span>
{/if}
