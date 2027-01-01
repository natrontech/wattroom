<script lang="ts">
	/**
	 * The way into the phone remote (#3217): on a phone-width screen that sees
	 * another of the rider's screens hold the trainer (ADR-0025). Beside
	 * TrainerOverview rather than inside it, because a phone with no Web
	 * Bluetooth draws no trainer card at all, and that is the phone that needs
	 * this most.
	 *
	 * The phone is a controller while another of the rider's screens carries
	 * their voice (ADR-0089): it says where the voice is, and the one tap that
	 * moves it here.
	 */
	import Smartphone from '@lucide/svelte/icons/smartphone';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { device } from '#lib/device.svelte.ts';
	import PhoneRemote from '#lib/ride/PhoneRemote.svelte';

	let { class: cls = '' }: { class?: string } = $props();

	let open = $state(false);
	const conn = $derived(channelConnection.current);
	const live = $derived(conn?.live);
	const where = $derived(
		device.narrow ? (live?.pairing.elsewhere?.trainer ?? '') : '',
	);
	const voiceElsewhere = $derived(
		device.narrow ? (live?.pairing.elsewhere?.voice ?? '') : '',
	);
	const joining = $derived(conn?.av.status === 'connecting');
</script>

{#if (where || voiceElsewhere) && live}
	<div class="flex w-full flex-col gap-2 {cls}" data-testid="controller">
		{#if where}
			<p class="text-muted text-base">Your ride is on your {where}.</p>
			<button
				type="button"
				class="btn btn-primary btn-ride w-full"
				onclick={() => (open = true)}
			>
				<Smartphone size={22} aria-hidden="true" /> Use as your remote
			</button>
		{/if}
		{#if voiceElsewhere}
			<p class="text-muted text-base">
				Your voice is on your {voiceElsewhere}.
			</p>
			<button
				type="button"
				class="btn btn-secondary btn-ride w-full"
				disabled={joining}
				onclick={() => void conn?.av.join({ take: true })}
			>
				Use this device for voice
			</button>
		{/if}
	</div>
	{#if open && where}
		<PhoneRemote link={live} {where} cheer onclose={() => (open = false)} />
	{/if}
{/if}
