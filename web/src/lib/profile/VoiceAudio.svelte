<script lang="ts">
	// The sound settings for the machine you are sitting at: the same controls
	// the in-call panel has, and they work before a call too (#1858), so a
	// rider with a USB mic beside the built-in one picks it and tests it
	// before going live on the wrong one.
	import MicAndCamera from '#lib/channel/MicAndCamera.svelte';
	import RiderVolumes from '#lib/channel/RiderVolumes.svelte';
	import WhatYouHear from '#lib/channel/WhatYouHear.svelte';
	import SettingRow from '#lib/components/SettingRow.svelte';
	import SettingsSection from '#lib/components/SettingsSection.svelte';
	import { account } from '#lib/account.svelte.ts';
	import { deviceChoices } from '#lib/channel/av-devices.svelte.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { createMicCheck } from '#lib/channel/mic-check.ts';

	const check = createMicCheck();
	const call = $derived(channelConnection.call?.av);
	const av = $derived(call ?? check);
	// The store only re-reads devices after a connect or a hot-plug; a rider
	// choosing a mic here has usually done neither yet (#658).
	void deviceChoices().refresh();
</script>

<SettingsSection
	title="Your mic and camera"
	hint="What the crew hears and sees from you."
	id="voice"
>
	{#if account.me?.avEnabled}
		<div class="py-4">
			<MicAndCamera {av} />
			<!-- In a call the sidebar says it; here there is nobody else to. -->
			{#if !call && check.error}
				<p class="text-danger mt-3 text-[13px]" role="alert">
					{check.error.message}
				</p>
			{/if}
		</div>
	{:else}
		<!-- Capability gating (ux.md): no LiveKit, no voice, so no controls
		     that would tune something that cannot run. -->
		<SettingRow
			label="Off on this server"
			hint="Voice and camera are not set up here, so there is nothing to tune."
		/>
	{/if}
</SettingsSection>

<SettingsSection
	title="What you hear"
	hint="Only for you, on this device. Nobody else hears a change."
>
	<div class="py-4"><WhatYouHear {av} /></div>
	{#if account.me?.avEnabled}
		<div class="py-4">
			<p class="mb-2 text-sm font-medium">Each rider's voice</p>
			<RiderVolumes {av} />
		</div>
	{/if}
</SettingsSection>
