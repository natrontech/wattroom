<script lang="ts">
	// What the crew gets from you: the mic, whether it is heard, and the
	// camera. The Sound panel and /settings/equipment both draw this, in a call
	// and out of one, so the picker sits on the meter that shows what it picked.
	import Select from '#lib/components/Select.svelte';
	import GateTune from '#lib/channel/GateTune.svelte';
	import HandheldMicNote from '#lib/channel/HandheldMicNote.svelte';
	import { deviceChoices } from '#lib/channel/av-devices.svelte.ts';
	import { deviceOptions } from '#lib/channel/device-options.ts';
	import { describeMediaError } from '#lib/channel/media-error.ts';
	import type { SoundControls } from '#lib/channel/mic-check.ts';
	import { device } from '#lib/device.svelte.ts';

	let { av }: { av: SoundControls } = $props();

	const choices = deviceChoices();
	// The computer's mic, opened in place of the default while Bluetooth
	// headphones play (#4161). The empty option names it even while another mic
	// is picked, since picking that option is what opens it.
	const automatic = $derived(choices.automaticMic);
	const unnamed = $derived(
		choices.mics.length > 0 && !choices.mics.some((d) => d.label),
	);

	// Before the first grant the browser hands back blank names. One audio
	// grant, released at once, is enough for enumerateDevices to name them.
	let refused = $state<string | null>(null);
	async function nameDevices() {
		refused = null;
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			for (const track of stream.getTracks()) track.stop();
		} catch (cause) {
			refused =
				describeMediaError(cause, 'microphone') ??
				'The browser did not allow the microphone, so its name stays hidden.';
		}
		await choices.refresh();
	}
</script>

<p class="text-sm">Microphone</p>
<div class="mt-1">
	<Select
		label="Microphone"
		value={choices.micId}
		options={deviceOptions(
			choices.mics,
			'Microphone',
			automatic ? `Automatic: ${automatic.label}` : undefined,
		)}
		onchange={(id) => void av.mic.setDevice(id)}
	/>
</div>
{#if unnamed}
	<p class="text-muted mt-1 text-[13px]">
		Your browser hides device names until it may use the mic.
		<button type="button" class="btn-link" onclick={() => void nameDevices()}>
			Show the names
		</button>
	</p>
{:else if av.mic.chain.instead}
	<p class="text-danger mt-1 text-[13px]">
		This mic did not open, so you are on {av.mic.chain.instead}. Close what else
		uses it, then pick it again.
	</p>
{:else if choices.besideBluetooth}
	<p class="text-muted mt-1 text-[13px]">
		Your computer's mic, so Bluetooth headphones keep music quality.
	</p>
{/if}
{#if refused}
	<p class="text-danger mt-1 text-[13px]" role="alert">{refused}</p>
{/if}

<div class="mt-2">
	{#if device.coarse}
		<!-- No meter and no line on a handheld (#2142): its mic button is all
		     there is, so nothing here may draw one. -->
		<HandheldMicNote />
	{:else}
		<GateTune mic={av.mic} micOn={av.micOn} />
	{/if}
</div>

<p class="mt-5 text-sm">Camera</p>
<div class="mt-1">
	<Select
		label="Camera"
		value={choices.camId}
		options={deviceOptions(choices.cams, 'Camera')}
		onchange={(id) => void av.setCam(id)}
	/>
</div>
