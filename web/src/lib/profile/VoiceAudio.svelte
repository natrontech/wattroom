<script lang="ts">
	// Devices, transmit mode and the mix, for the machine you are sitting at.
	//
	// Its own file because it is the one section that belongs to the AV chain
	// rather than to the profile: it reads `channelConnection` directly and owns
	// the device refresh, and none of that is the page's business (#686).
	import DevicePickers from '#lib/channel/DevicePickers.svelte';
	import MixFaders from '#lib/channel/MixFaders.svelte';
	import RiderVolumes from '#lib/channel/RiderVolumes.svelte';
	import VoiceSettings from '#lib/channel/VoiceSettings.svelte';
	import SettingRow from '#lib/components/SettingRow.svelte';
	import SettingsSection from '#lib/components/SettingsSection.svelte';
	import { account } from '#lib/account.svelte.ts';
	import { deviceChoices } from '#lib/channel/av-devices.svelte.ts';
	import { canPickOutput } from '#lib/channel/av-output.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { describeMediaError } from '#lib/channel/media-error.ts';

	// The AV chain only exists while you are in a voice channel. The device picks
	// do not (#1858): they are the one store the next join applies, so a rider
	// with a USB mic beside the built-in one chooses before going live on the
	// wrong one. The gate meter stays behind a live connection.
	const av = $derived(channelConnection.call?.av);
	const choices = deviceChoices();
	// The store only re-reads devices after a connect or a hot-plug; a rider
	// choosing a mic here has usually done neither yet (#658).
	$effect(() => {
		void (av ? av.refreshDevices() : choices.refresh());
	});

	// Before the first grant the browser hands back blank names. One audio
	// grant, released at once, is enough for enumerateDevices to name them.
	let grant = $state<string | null>(null);
	async function nameDevices() {
		grant = null;
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			for (const track of stream.getTracks()) track.stop();
		} catch (cause) {
			grant =
				describeMediaError(cause, 'microphone') ??
				'The browser did not grant the microphone, so the devices stay unnamed.';
		}
		await choices.refresh();
	}
</script>

<SettingsSection title="Voice and audio" id="voice">
	{#if !account.me?.avEnabled}
		<!-- Capability gating (ux.md): no LiveKit, no voice, so no controls
		     that would tune something that cannot run. -->
		<SettingRow
			label="Off on this server"
			hint="Voice and camera are not set up here, so there is nothing to tune."
		/>
	{:else if av}
		<div class="py-4">
			<VoiceSettings
				micOn={av.micOn}
				micLevel={av.micLevel}
				transmitting={av.transmitting}
				voiceMode={av.mode}
				gateThreshold={av.gateThreshold}
				effectiveThreshold={av.effectiveGateThreshold}
				onVoiceMode={(m) => av.setMode(m)}
				onGateThreshold={(t) => av.setGateThreshold(t)}
				gateAuto={av.gateAuto}
				onGateAuto={(on) => av.setGateAuto(on)}
				noiseSuppression={av.noiseSuppression}
				onNoiseSuppression={(on) => av.setNoiseSuppression(on)}
				noiseFault={av.noiseFault}
				micTesting={av.micTesting}
				onMicTest={() => void av.toggleMicTest()}
				onRiderGain={(id, gain) => av.setRiderGain(id, gain)}
				onShareGain={(gain) => av.setShareGain(gain)}
				devices={{ mics: av.mics, cams: av.cams, outs: av.outs }}
				micId={av.micId}
				camId={av.camId}
				outId={av.outId}
				canPickOutput={av.canPickOutput}
				onDevice={(kind, id) =>
					kind === 'mic'
						? void av.setMic(id)
						: kind === 'cam'
							? void av.setCam(id)
							: av.setOut(id)}
			/>
		</div>
	{:else}
		<div class="py-4">
			<DevicePickers
				devices={{ mics: choices.mics, cams: choices.cams, outs: choices.outs }}
				micId={choices.micId}
				camId={choices.camId}
				outId={choices.outId}
				{canPickOutput}
				onDevice={(kind, id) =>
					kind === 'mic'
						? choices.setMic(id)
						: kind === 'cam'
							? choices.setCam(id)
							: choices.setOut(id)}
				onName={() => void nameDevices()}
			/>
			{#if grant}
				<p class="text-danger mt-2 text-[13px]" role="alert">{grant}</p>
			{/if}
			<!-- The meter needs a live mic to show a level. -->
			<p class="text-muted mt-3 text-[13px]">
				Your mic's gate is set in a voice channel.
			</p>
		</div>
		<!-- The mix needs no voice channel either: the cues ring for a DM and a
		     friend request too, and the you-panel's cue fader (#898) must
		     not be the only way to reach one (ux.md). -->
		<div class="py-4"><MixFaders /></div>
		<div class="py-4"><RiderVolumes /></div>
	{/if}
</SettingsSection>
