<script lang="ts">
	// Level and gate on one axis (#289). Automatic, the meter shows the mark
	// that is gating you right now; set by hand, its track is the slider, so
	// tuning is "drag the mark under my voice". The line under it says what
	// the gate is doing, because a closed gate looks identical to a dead mic.
	//
	// Rendered by both homes of the gate (#477): the Sound panel and
	// /settings/equipment.
	import GateMeter from '#lib/channel/GateMeter.svelte';
	import type { channelAvApi } from '#lib/channel/av-api.ts';

	let { voice }: { voice: ReturnType<typeof channelAvApi> } = $props();

	const metering = $derived(voice.micOn || voice.micTesting);
	const raised = $derived(
		!voice.gateAuto && voice.effectiveGateThreshold !== voice.gateThreshold,
	);

	// A test plays the rider back to themselves, so it ends with the panel that
	// can stop it: closed over a running one, they went on hearing it.
	$effect(() => {
		const { toggleMicTest } = voice;
		const tested = voice;
		return () => {
			if (tested.micTesting) void toggleMicTest();
		};
	});
</script>

{#snippet toggle(
	label: string,
	hint: string,
	on: boolean,
	set: (on: boolean) => void,
)}
	<label class="mt-2 flex min-h-6 items-start gap-2 pointer-coarse:min-h-11">
		<input
			type="checkbox"
			checked={on}
			onchange={(e) => set(e.currentTarget.checked)}
		/>
		<span>
			{label}
			<span class="text-muted block">{hint}</span>
		</span>
	</label>
{/snippet}

<span class="text-sm">Level and gate</span>
<!-- No mark for an automatic gate that is not running: there is no room to
     measure, and the last hand-set one is not what will gate the rider. -->
<GateMeter
	level={voice.micLevel}
	effective={metering || !voice.gateAuto
		? voice.effectiveGateThreshold
		: undefined}
	setting={voice.gateThreshold}
	transmitting={voice.transmitting}
	onThreshold={voice.gateAuto ? undefined : voice.setGateThreshold}
	class="mt-1.5 min-h-5 in-[.riding]:min-h-11"
/>
<!-- One status line (#4170). SPEC doubles a hand-set gate under music; the
     mark shows where it actually sits, and the line says why it moved. -->
<p class="text-muted mt-1 text-[13px] leading-snug">
	{#if !metering}
		Turn your mic on or test it to see your level.
	{:else if voice.micSilent}
		<span class="text-danger">No sound from this mic.</span>
		Check its mute switch, or pick another.
	{:else}
		{#if voice.transmitting}<span class="text-ok">Gate open</span>{:else}Gate
			closed{/if}
		·
		{raised
			? 'held higher under music'
			: voice.transmitting
				? voice.micTesting
					? 'the call would hear this'
					: 'the call hears you'
				: voice.gateAuto
					? 'opens when you speak'
					: 'speak up or drag the mark left'}
	{/if}
</p>
{#if !voice.micOn}
	<button
		onclick={() => void voice.toggleMicTest()}
		class="btn btn-secondary mt-3"
	>
		{voice.micTesting ? 'Stop the test, you hear yourself' : 'Test my mic'}
	</button>
{/if}
<div class="mt-3 text-[13px]">
	{@render toggle(
		'Automatic gate',
		voice.gateAuto
			? 'Follows the noise around you.'
			: 'Off: drag the mark to just under your voice.',
		voice.gateAuto,
		voice.setGateAuto,
	)}
	{@render toggle(
		'Noise cancellation',
		voice.noiseSuppression && voice.noiseLoading
			? 'Loading. The gate works alone until it is in.'
			: voice.noiseSuppression && voice.noiseFault
				? 'Not running on this machine, so the gate works alone.'
				: 'Takes out fan, drivetrain and breathing.',
		voice.noiseSuppression,
		voice.setNoiseSuppression,
	)}
</div>
