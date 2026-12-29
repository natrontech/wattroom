<script lang="ts">
	// The full Voice & audio page: devices, how you transmit, the gate and the
	// mixer. /settings/equipment keeps all of it — the Sound panel (`QuickAudio`)
	// is the shortcut to the parts you reach for while riding (ADR-0020's
	// amendment, #477), never the only way to them, and it renders the same
	// `GateTune` and `MixFaders` this page does.
	import GateTune from '#lib/channel/GateTune.svelte';
	import HandheldMicNote from '#lib/channel/HandheldMicNote.svelte';
	import { device } from '#lib/device.svelte.ts';
	import Segmented from '#lib/components/Segmented.svelte';
	import MixFaders from '#lib/channel/MixFaders.svelte';
	import RiderVolumes from '#lib/channel/RiderVolumes.svelte';
	import DevicePickers from '#lib/channel/DevicePickers.svelte';

	let {
		micOn = false,
		micLevel = 0,
		transmitting = false,
		voiceMode = 'gate',
		gateThreshold = 0.02,
		effectiveThreshold = 0,
		onVoiceMode,
		onGateThreshold,
		gateAuto = true,
		onGateAuto,
		noiseSuppression = true,
		onNoiseSuppression,
		noiseFault = false,
		micTesting = false,
		onMicTest,
		onRiderGain,
		onShareGain,
		devices = { mics: [], cams: [], outs: [] },
		micId = '',
		camId = '',
		outId = '',
		canPickOutput = false,
		onDevice,
	}: {
		micOn?: boolean;
		micLevel?: number;
		transmitting?: boolean;
		voiceMode?: 'gate' | 'ptt';
		gateThreshold?: number;
		effectiveThreshold?: number;
		onVoiceMode?: (mode: 'gate' | 'ptt') => void;
		onGateThreshold?: (threshold: number) => void;
		gateAuto?: boolean;
		onGateAuto?: (on: boolean) => void;
		noiseSuppression?: boolean;
		onNoiseSuppression?: (on: boolean) => void;
		noiseFault?: boolean;
		micTesting?: boolean;
		onMicTest?: () => void;
		/** Resets go through av, so a rider still in voice hears the change. */
		onRiderGain?: (id: string, gain: number) => void;
		onShareGain?: (gain: number) => void;
		devices?: {
			mics: { deviceId: string; label: string }[];
			cams: { deviceId: string; label: string }[];
			outs: { deviceId: string; label: string }[];
		};
		micId?: string;
		camId?: string;
		outId?: string;
		canPickOutput?: boolean;
		onDevice?: (kind: 'mic' | 'cam' | 'out', id: string) => void;
	} = $props();
</script>

<DevicePickers {devices} {micId} {camId} {outId} {canPickOutput} {onDevice} />

<div class="border-frame mt-5 border-t pt-4">
	{#if device.coarse}
		<!-- Same rule as the Sound panel: a handheld runs no gate, so
		     the mode, the meter and the mic test all describe something that
		     is not there (#2142). -->
		<p class="text-sm font-medium">How you talk</p>
		<HandheldMicNote />
	{:else}
		<div class="flex flex-wrap items-center justify-between gap-3">
			<p class="text-sm font-medium">How you talk</p>
			<Segmented
				label="How you talk"
				value={voiceMode === 'ptt' ? 'ptt' : 'gate'}
				options={[
					{ value: 'gate', label: 'Voice activation' },
					{
						value: 'ptt',
						label: 'Push to talk',
						title: 'Hold Space, for spectating from a desk',
					},
				]}
				onpick={(mode) => onVoiceMode?.(mode)}
			/>
		</div>

		<div class="mt-4">
			<span id="gate"></span>
			<GateTune
				{micOn}
				{micLevel}
				{transmitting}
				{voiceMode}
				{gateThreshold}
				{effectiveThreshold}
				{onGateThreshold}
				{gateAuto}
				{onGateAuto}
				{noiseSuppression}
				{onNoiseSuppression}
				{noiseFault}
				{micTesting}
			/>
		</div>
		{#if onMicTest && !micOn}
			<button onclick={onMicTest} class="btn btn-secondary mt-3">
				{micTesting ? 'Stop the test, you hear yourself' : 'Test my mic'}
			</button>
		{/if}
	{/if}
</div>

<div class="border-frame mt-5 border-t pt-4">
	<p class="text-sm font-semibold">Mix, for you only</p>
	<div class="mt-2">
		<span id="mixer"></span>
		<MixFaders {onShareGain} />
	</div>
	<div class="mt-5">
		<RiderVolumes {onRiderGain} />
	</div>
</div>
