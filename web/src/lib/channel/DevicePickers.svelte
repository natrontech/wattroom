<script lang="ts">
	// The three device selects (#1858): /settings/equipment draws them with and
	// without a call, and the Sound panel draws them too (#1883). One
	// component, so the two never disagree on what an unnamed device is called.
	import Select from '#lib/components/Select.svelte';
	import { deviceOptions } from '#lib/channel/device-options.ts';
	import { deviceChoices } from '#lib/channel/av-devices.svelte.ts';

	let {
		devices = { mics: [], cams: [], outs: [] },
		micId = '',
		camId = '',
		outId = '',
		micInstead = '',
		canPickOutput = false,
		stacked = false,
		onDevice,
		onName,
	}: {
		devices?: {
			mics: { deviceId: string; label: string }[];
			cams: { deviceId: string; label: string }[];
			outs: { deviceId: string; label: string }[];
		};
		micId?: string;
		camId?: string;
		outId?: string;
		/** The mic in use by name, when the picked one would not open. */
		micInstead?: string;
		canPickOutput?: boolean;
		/** One column, for a dialog too narrow for three: the labels and the
		 * selects stay on one line each, and line up. */
		stacked?: boolean;
		onDevice?: (kind: 'mic' | 'cam' | 'out', id: string) => void;
		/** With no call there is no mic test or join to name the devices; this
		 * grants the mic once so the names show. */
		onName?: () => void;
	} = $props();

	// The computer's mic, opened in place of the default while Bluetooth
	// headphones play (#4161). Read off the one device store every caller's
	// lists come from. The empty option names it even while another mic is
	// picked, since picking that option is what opens it.
	const automatic = $derived(deviceChoices().automaticMic);
	const beside = $derived(micId ? null : automatic);
</script>

<div class="grid gap-4 {stacked ? '' : 'lg:grid-cols-3'}">
	<label class="block">
		<span class="text-sm">Microphone</span>
		<div class="mt-1">
			<Select
				label="Microphone"
				value={micId}
				options={deviceOptions(
					devices.mics,
					'Microphone',
					automatic ? `Automatic: ${automatic.label}` : undefined,
				)}
				onchange={(id) => onDevice?.('mic', id)}
			/>
		</div>
		{#if micInstead}
			<p class="text-danger mt-1 text-[13px]">
				This mic did not open, so you are on {micInstead}. Close what else uses
				it, then pick it again.
			</p>
		{:else if beside}
			<p class="text-muted mt-1 text-[13px]">
				Your computer's mic, so Bluetooth headphones keep music quality.
			</p>
		{/if}
	</label>
	<label class="block">
		<span class="text-sm">Camera</span>
		<div class="mt-1">
			<Select
				label="Camera"
				value={camId}
				options={deviceOptions(devices.cams, 'Camera')}
				onchange={(id) => onDevice?.('cam', id)}
			/>
		</div>
	</label>
	{#if canPickOutput}
		<label class="block">
			<span class="text-sm">
				Speakers <span class="text-muted">for voice</span>
			</span>
			<div class="mt-1">
				<Select
					label="Speakers"
					value={outId}
					options={deviceOptions(devices.outs, 'Speakers')}
					onchange={(id) => onDevice?.('out', id)}
				/>
			</div>
		</label>
	{/if}
</div>
{#if devices.mics.length > 0 && !devices.mics.some((d) => d.label)}
	<p class="text-muted mt-2 text-[13px]">
		{#if onName}
			Names appear once the browser grants the mic.
			<button type="button" class="btn-link" onclick={onName}>
				Name them now
			</button>
		{:else}
			Names appear once the browser grants the mic.
		{/if}
	</p>
{/if}
