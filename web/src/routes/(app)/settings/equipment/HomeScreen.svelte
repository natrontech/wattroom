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
		class="border-ink/5 mt-8 grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-3 border-b pb-6"
		aria-label="home screen"
		data-testid="install"
	>
		<Smartphone size={18} class="text-muted mt-0.5" aria-hidden="true" />
		<p class="text-sm">
			On your home screen, WattRoom opens full screen, and your phone is your
			ride's remote in one tap.
		</p>
		{#if way === 'prompt'}
			<button
				type="button"
				class="btn btn-secondary col-start-2 justify-self-start"
				onclick={() => void install.prompt()}
			>
				Add to home screen
			</button>
		{:else}
			<p
				class="text-muted col-start-2 flex flex-wrap items-center gap-1.5 text-sm"
			>
				In Safari, tap <Share size={14} aria-label="Share" /> Share, then Add to Home
				Screen.
			</p>
		{/if}
	</section>
{/if}
