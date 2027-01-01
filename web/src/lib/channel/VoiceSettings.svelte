<script lang="ts">
	// The full Voice & audio page: devices, the gate and the mixer.
	// /settings/equipment keeps all of it — the Sound panel (`QuickAudio`)
	// is the shortcut to the parts you reach for while riding (ADR-0020's
	// amendment, #477), never the only way to them, and it renders the same
	// `GateTune` and `MixFaders` this page does.
	import GateTune from '#lib/channel/GateTune.svelte';
	import HandheldMicNote from '#lib/channel/HandheldMicNote.svelte';
	import { device } from '#lib/device.svelte.ts';
	import MixFaders from '#lib/channel/MixFaders.svelte';
	import RiderVolumes from '#lib/channel/RiderVolumes.svelte';
	import DevicePickers from '#lib/channel/DevicePickers.svelte';
	import type { channelAvApi } from '#lib/channel/av-api.ts';

	let { av }: { av: ReturnType<typeof channelAvApi> } = $props();
</script>

<DevicePickers
	devices={{ mics: av.mics, cams: av.cams, outs: av.outs }}
	micId={av.micId}
	camId={av.camId}
	outId={av.outId}
	micInstead={av.micInstead}
	canPickOutput={av.canPickOutput}
	onDevice={(kind, id) =>
		kind === 'mic'
			? void av.setMic(id)
			: kind === 'cam'
				? void av.setCam(id)
				: av.setOut(id)}
/>

<div class="border-frame mt-5 border-t pt-4">
	<p class="text-sm font-medium">How you talk</p>
	{#if device.coarse}
		<!-- Same rule as the Sound panel: a handheld runs no gate, so the meter
		     and the mic test describe something that is not there (#2142). -->
		<HandheldMicNote />
	{:else}
		<div class="mt-4">
			<span id="gate"></span>
			<GateTune voice={av} />
		</div>
	{/if}
</div>

<div class="border-frame mt-5 border-t pt-4">
	<p class="text-sm font-semibold">Mix, for you only</p>
	<div class="mt-2">
		<span id="mixer"></span>
		<MixFaders onShareGain={(gain) => av.setShareGain(gain)} />
	</div>
	<div class="mt-5">
		<!-- Resets go through av, so a rider still in voice hears the change. -->
		<RiderVolumes onRiderGain={(id, gain) => av.setRiderGain(id, gain)} />
	</div>
</div>
