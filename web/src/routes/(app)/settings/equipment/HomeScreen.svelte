<script lang="ts">
	// The one place WattRoom offers to be installed (lib/install.svelte.ts):
	// at the top of Devices, on a touch screen that can, and never again
	// once it is. A desk has the desktop app for what a browser cannot do,
	// so a mouse gets no offer.
	import { device } from '#lib/device.svelte.ts';
	import { install } from '#lib/install.svelte.ts';
	import Share from '@lucide/svelte/icons/share';
	import Smartphone from '@lucide/svelte/icons/smartphone';

	const way = $derived(device.coarse ? install.way : null);
</script>

{#if way}
	<section
		class="panel mt-8 flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-3"
		aria-label="home screen"
		data-testid="install"
	>
		<Smartphone size={20} class="text-muted shrink-0" aria-hidden="true" />
		<div class="min-w-0 flex-1 basis-48">
			<p class="text-sm font-medium">WattRoom on your home screen</p>
			<p class="text-muted mt-0.5 text-[13px]">
				Full screen, and your ride's remote in one tap.
			</p>
			{#if way !== 'prompt'}
				<p class="mt-2 flex flex-wrap items-center gap-1.5 text-[13px]">
					In Safari: <Share size={14} aria-label="Share" /> Share, then Add to Home
					Screen.
				</p>
			{/if}
		</div>
		{#if way === 'prompt'}
			<button
				type="button"
				class="btn btn-secondary btn-xs"
				onclick={() => void install.prompt()}
			>
				Add to home screen
			</button>
		{/if}
	</section>
{/if}
