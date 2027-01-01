<script lang="ts">
	import RecentSounds from '#lib/sound/RecentSounds.svelte';
	// The mix and the gate, reachable without leaving the call (#477). ADR-0020
	// sent these behind the cog as "set once at a desk"; riders reported the
	// opposite — you only find out the mix is wrong when someone is talking
	// over music you cannot hear them through, which is mid-interval, and the
	// cog is a navigation out of the voice channel onto a page that also
	// holds FTP.
	//
	// A shortcut, never the only way (ux.md): /settings/equipment keeps the
	// full page. A modal rather than a popover because the targets have to survive being tapped
	// from a bike, and `Modal` already keeps the jukebox dock clear of it.
	//
	// It rises from the you-panel that opens it, over the sidebar, and leaves
	// the ride beside it undimmed (#4170). On a desk three columns (what you
	// send, what you hear, whom) over one row of devices keep it short enough
	// to clear the bike computer's head at 900 px. A phone stacks them, the
	// devices second, so they never sit below everything else.
	import { MediaQuery } from 'svelte/reactivity';
	import Sliders from '@lucide/svelte/icons/sliders';
	import Modal from '#lib/components/Modal.svelte';
	import DevicePickers from '#lib/channel/DevicePickers.svelte';
	import GateTune from '#lib/channel/GateTune.svelte';
	import MixFaders from '#lib/channel/MixFaders.svelte';
	import RiderVolumes from '#lib/channel/RiderVolumes.svelte';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { device } from '#lib/device.svelte.ts';
	import HandheldMicNote from '#lib/channel/HandheldMicNote.svelte';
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
	// Tailwind's `lg`: where the three columns and the row of devices start.
	const desk = new MediaQuery('min-width: 1024px');
</script>

{#if av}
	<button
		onclick={openSoundPanel}
		aria-expanded={open}
		class={compact
			? 'text-muted-dim hover:text-muted flex min-h-11 min-w-11 flex-1 items-center justify-center rounded'
			: 'btn btn-secondary btn-sm'}
		title="the mix, the gate and your devices"
		aria-label="sound: the mix, the gate and your devices"
	>
		{#if compact}<Sliders size={16} />{:else}<Sliders size={13} /> Sound{/if}
	</button>
{/if}

{#if open && av}
	{@const voice = av}
	<Modal
		label="Sound: the mix and your gate"
		onclose={close}
		placement="corner"
		class="riding sm:w-[26rem] lg:w-[62rem]"
	>
		<div class="flex items-center gap-4">
			<h2 class="section-title">Sound</h2>
			<a
				href="/settings/equipment#gate"
				onclick={close}
				class="btn btn-ghost btn-lg ml-auto"
			>
				All settings
			</a>
			<button onclick={close} class="btn btn-lg btn-secondary">Done</button>
		</div>

		<div class="mt-4 grid grid-cols-1 gap-y-7 lg:grid-cols-3 lg:gap-x-8">
			<section>
				<h3 class="text-sm font-semibold">How you talk</h3>
				{#if device.coarse}
					<HandheldMicNote />
				{:else}
					<div class="mt-2"><GateTune {voice} /></div>
				{/if}
			</section>
			<!-- The camera sits here too (#945): the you-panel puts its button
			     next to the mic's, so the device it opens belongs next to the
			     mic's device, not one page away. The same pickers as
			     /settings/equipment (#1883). On a desk they are one row under the
			     three columns, on the columns' gap so each select starts on a
			     column's edge; the unnamed-device hint stays on the settings page,
			     where a rider names them (G4: no teaching sentence mid-ride). -->
			<section class="lg:order-last lg:col-span-3 [&>div]:gap-x-8 [&>p]:hidden">
				<DevicePickers
					stacked={!desk.current}
					devices={{ mics: voice.mics, cams: voice.cams, outs: voice.outs }}
					micId={voice.micId}
					camId={voice.camId}
					outId={voice.outId}
					micInstead={voice.micInstead}
					canPickOutput={voice.canPickOutput}
					onDevice={(kind, id) =>
						kind === 'mic'
							? void voice.setMic(id)
							: kind === 'cam'
								? void voice.setCam(id)
								: voice.setOut(id)}
				/>
			</section>
			<section>
				<h3 class="text-sm font-semibold">Mix, for you only</h3>
				<div class="mt-2">
					<MixFaders onShareGain={(gain) => voice.setShareGain(gain)} />
				</div>
			</section>
			<section>
				<h3 class="text-sm font-semibold">Recent sounds</h3>
				<div class="mt-2">
					<RecentSounds />
				</div>
			</section>
			<section>
				<RiderVolumes
					onRiderGain={(id, gain) => voice.setRiderGain(id, gain)}
				/>
			</section>
		</div>
	</Modal>
{/if}
