<script lang="ts">
	// The sound settings, reachable without leaving the call (#477): you only
	// find out a level is wrong when someone is talking over music you cannot
	// hear them through, which is mid-interval. /settings/equipment draws the
	// same controls with no call (ux.md: a shortcut, never the only way).
	//
	// Two questions, and everything sits under the one it answers: what the
	// crew gets from you, and what you hear. A modal rather than a popover
	// because the targets have to survive being tapped from a bike.
	//
	// It rises from the you-panel that opens it, over the sidebar, and leaves
	// the ride beside it undimmed (#4170). On a desk the columns keep it short
	// enough to clear the bike computer's head at 900 px; a phone stacks them.
	import Sliders from '@lucide/svelte/icons/sliders';
	import Modal from '#lib/components/Modal.svelte';
	import MicAndCamera from '#lib/channel/MicAndCamera.svelte';
	import RiderVolumes from '#lib/channel/RiderVolumes.svelte';
	import WhatYouHear from '#lib/channel/WhatYouHear.svelte';
	import RecentSounds from '#lib/sound/RecentSounds.svelte';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { device } from '#lib/device.svelte.ts';
	import {
		openSoundPanel,
		soundPanel,
	} from '#lib/channel/sound-panel.svelte.ts';

	// `compact` is the sidebar's you-panel: an icon in a row of icons, next to
	// the mic and the camera it belongs with.
	let { compact = false }: { compact?: boolean } = $props();

	const av = $derived(channelConnection.call?.av);
	// The mic's menu opens this too (#914), so the flag lives outside.
	const open = $derived(soundPanel.open);
	const close = () => (soundPanel.open = false);
</script>

{#snippet heading(title: string, hint: string)}
	<h3 class="text-base font-semibold">{title}</h3>
	<p class="text-muted mt-0.5 mb-4 text-[13px] leading-snug">{hint}</p>
{/snippet}

{#if av}
	<button
		onclick={openSoundPanel}
		aria-expanded={open}
		class={compact
			? 'text-muted-dim hover:text-muted flex min-h-11 min-w-11 flex-1 items-center justify-center rounded'
			: 'btn btn-secondary btn-sm'}
		title="Sound and camera"
		aria-label="sound and camera settings"
	>
		{#if compact}<Sliders size={16} />{:else}<Sliders size={13} /> Sound{/if}
	</button>
{/if}

{#if open && av}
	<Modal
		label="Sound and camera"
		onclose={close}
		placement="corner"
		class="riding sm:w-[28rem] lg:w-[68rem]"
	>
		<div class="flex items-center gap-4">
			<h2 class="section-title">Sound and camera</h2>
			<button onclick={close} class="btn btn-lg btn-secondary ml-auto">
				Done
			</button>
		</div>

		<div
			class="mt-3 grid grid-cols-1 gap-y-8 lg:grid-cols-[1fr_1.1fr_1.1fr] lg:gap-x-9"
		>
			<section>
				{@render heading(
					'Your mic and camera',
					'What the crew hears and sees from you.',
				)}
				<MicAndCamera {av} />
			</section>
			<section>
				{@render heading(
					'What you hear',
					'Only for you. Nobody else hears a change.',
				)}
				<WhatYouHear {av} />
			</section>
			<section>
				{@render heading(
					"Each rider's voice",
					`Only for you. ${device.coarse ? 'Hold' : 'Right-click'} a rider anywhere for the same.`,
				)}
				<RiderVolumes {av} />
				<h3 class="mt-8 mb-3 text-base font-semibold">Recent sounds</h3>
				<RecentSounds />
			</section>
		</div>
	</Modal>
{/if}
