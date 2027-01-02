<script lang="ts">
	// Your level and the line it has to pass, on one axis (#289). Every text
	// here is about that line, which is on screen, and none says "gate". The
	// words over the meter are what the crew gets right now, because a mic
	// that sends nothing looks identical to a dead one.
	//
	// Placed by the app, the meter shows the line that is holding you right
	// now; placed by hand, its track is the slider.
	//
	// Noise cancellation shows its work on the same axis: the pale bar is what
	// the mic picks up, the bright one what is left of it.
	import Segmented from '#lib/components/Segmented.svelte';
	import GateMeter from '#lib/channel/GateMeter.svelte';
	import type { Mic } from '#lib/channel/av-mic.ts';
	import { NOISE_CHOICES, noiseSays } from '#lib/channel/noise-says.ts';

	let { mic, micOn }: { mic: Mic; micOn: boolean } = $props();

	const chain = $derived(mic.chain);
	const metering = $derived(micOn || chain.testing);
	const raised = $derived(
		!chain.auto && chain.effectiveThreshold !== chain.threshold,
	);

	const noise = $derived(noiseSays(chain, metering));

	// A test plays the rider back to themselves, so it ends with the panel that
	// can stop it: closed over a running one, they went on hearing it.
	$effect(() => {
		const tested = mic.chain;
		return () => tested.stopTest();
	});
</script>

{#snippet toggle(
	label: string,
	hint: string,
	on: boolean,
	set: (on: boolean) => void,
)}
	<label class="flex min-h-6 items-start gap-2.5 pointer-coarse:min-h-11">
		<input
			type="checkbox"
			class="mt-0.5"
			checked={on}
			onchange={(e) => set(e.currentTarget.checked)}
		/>
		<span class="text-sm">
			{label}
			<span class="text-muted block text-[13px] leading-snug">{hint}</span>
		</span>
	</label>
{/snippet}

<div class="flex min-h-9 items-center gap-3 in-[.riding]:-mb-1">
	<p class="min-w-0 flex-1 text-sm font-medium" data-testid="mic-says">
		{#if !metering}
			<span class="text-muted">Your mic is off</span>
		{:else if chain.silent}
			<span class="text-danger">No sound from this mic</span>
		{:else if chain.transmitting}
			<span class="text-ok">
				{chain.testing ? 'The crew would hear this' : 'The crew hears you'}
			</span>
		{:else}
			Quiet, so nothing is sent
		{/if}
	</p>
	{#if !micOn}
		<button
			onclick={() => void mic.toggleTest()}
			class="btn btn-secondary shrink-0"
		>
			{chain.testing ? 'Stop the test' : 'Test my mic'}
		</button>
	{/if}
</div>
<!-- No line while nothing is measured: the app places it from the room, and
     the last hand-set one is not what will hold the rider. -->
<GateMeter
	level={chain.level}
	before={chain.before}
	effective={metering || !chain.auto ? chain.effectiveThreshold : undefined}
	setting={chain.threshold}
	transmitting={chain.transmitting}
	onThreshold={chain.auto ? undefined : chain.setThreshold}
/>
<p class="text-muted mt-1 text-[13px] leading-snug">
	{#if chain.testing}
		You hear yourself, the crew does not.
	{/if}
	{#if !metering}
		Test it to see how loud you are and what the crew would hear.
	{:else if chain.silent}
		Check its mute switch, or pick another mic.
	{:else if raised}
		The line sits higher while music plays, so the music is not sent.
	{:else}
		Anything louder than the line is sent.
	{/if}
</p>
<div class="mt-4 flex flex-col gap-3">
	<div>
		<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
			<p class="text-sm">Remove background noise</p>
			<Segmented
				options={NOISE_CHOICES}
				value={chain.noise}
				label="Remove background noise"
				onpick={chain.setNoise}
			/>
		</div>
		<p
			class="mt-1.5 text-[13px] leading-snug {noise.fault
				? 'text-danger'
				: 'text-muted'}"
			data-testid="noise-says"
		>
			{noise.text}
		</p>
		{#if chain.noiseRunning && metering}
			<p
				class="text-muted mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]"
			>
				<span class="flex items-center gap-1.5">
					<span class="bg-ink/35 h-2 w-4 rounded-full"></span>
					Your mic picks up
				</span>
				<span class="flex items-center gap-1.5">
					<span class="bg-z4 h-2 w-4 rounded-full"></span>
					What is left
				</span>
			</p>
			{#if chain.noise !== 'light'}
				<p class="text-muted mt-1 text-[13px] leading-snug">
					When you talk, both should reach about as far. If the bright one stays
					well short, your voice is being taken too: pick a lighter one.
				</p>
			{/if}
		{/if}
	</div>
	{@render toggle(
		'Place the line for me',
		chain.auto
			? 'Just above the noise in your room.'
			: 'Off: drag the line to just below your talking voice.',
		chain.auto,
		chain.setAuto,
	)}
</div>
