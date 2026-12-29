<script lang="ts">
	// Level and gate on one axis (#289): the slider's track IS the meter, so
	// tuning is "drag the mark under my voice". The hint under it says what
	// the gate is doing right now, because a closed gate looks identical to a
	// dead mic.
	//
	// Rendered by both homes of the gate (#477): the Sound panel and
	// /settings/equipment.
	import GateMeter from '#lib/channel/GateMeter.svelte';

	let {
		micOn = false,
		micLevel = 0,
		transmitting = false,
		voiceMode = 'gate',
		gateThreshold = 0.02,
		effectiveThreshold = 0,
		onGateThreshold,
		micTesting = false,
		gateAuto = true,
		onGateAuto,
		noiseSuppression = true,
		onNoiseSuppression,
		noiseFault = false,
	}: {
		micOn?: boolean;
		micLevel?: number;
		transmitting?: boolean;
		voiceMode?: 'gate' | 'ptt';
		gateThreshold?: number;
		effectiveThreshold?: number;
		onGateThreshold?: (threshold: number) => void;
		micTesting?: boolean;
		/** The gate sets its own mark from the room (SPEC); dragging it sets it by hand. */
		gateAuto?: boolean;
		onGateAuto?: (on: boolean) => void;
		noiseSuppression?: boolean;
		onNoiseSuppression?: (on: boolean) => void;
		noiseFault?: boolean;
	} = $props();

	const gateNow = $derived(effectiveThreshold || gateThreshold);
	const metering = $derived(micOn || micTesting);
</script>

<span class="text-sm">{voiceMode === 'gate' ? 'Level and gate' : 'Level'}</span>
<GateMeter
	level={micLevel}
	effective={gateNow}
	setting={gateAuto ? gateNow : gateThreshold}
	{transmitting}
	onThreshold={voiceMode === 'gate' ? onGateThreshold : undefined}
	class="mt-1.5"
/>
<!-- One status line (#4170). SPEC doubles the gate under music; the mark
     shows where it actually sits, and the line says why it moved. -->
<p class="text-muted mt-1 text-[13px] leading-snug">
	{#if !metering}
		Turn your mic on or test it to see your level.
	{:else if voiceMode === 'ptt'}
		{transmitting ? 'Transmitting' : 'Hold Space to talk'}
	{:else}
		{#if transmitting}<span class="text-ok">Gate open</span>{:else}Gate closed{/if}
		·
		{gateAuto
			? transmitting
				? 'the call hears you'
				: 'set by the noise around you'
			: gateNow !== gateThreshold
				? 'held higher under music'
				: transmitting
					? 'the call hears you'
					: 'speak up or drag the mark left'}
	{/if}
</p>
{#if onNoiseSuppression}
	<!-- The defaults are right for nearly every rider; these stay folded. -->
	<details class="mt-2 text-[13px]">
		<summary class="text-muted cursor-pointer pointer-coarse:py-3.5">
			Advanced
		</summary>
		{#if voiceMode === 'gate' && onGateAuto}
			<label
				class="mt-2 flex min-h-6 items-start gap-2 pointer-coarse:min-h-11"
			>
				<input
					type="checkbox"
					checked={gateAuto}
					onchange={(e) => onGateAuto(e.currentTarget.checked)}
				/>
				<span>
					Automatic gate
					<span class="text-muted block">
						Follows the noise around you. Drag the mark to set it yourself.
					</span>
				</span>
			</label>
		{/if}
		<label class="mt-2 flex min-h-6 items-start gap-2 pointer-coarse:min-h-11">
			<input
				type="checkbox"
				checked={noiseSuppression}
				onchange={(e) => onNoiseSuppression(e.currentTarget.checked)}
			/>
			<span>
				Noise cancellation
				<span class="text-muted block">
					{noiseFault
						? 'Not running on this machine, so the gate works alone.'
						: 'Takes out fan, drivetrain and breathing.'}
				</span>
			</span>
		</label>
	</details>
{/if}
