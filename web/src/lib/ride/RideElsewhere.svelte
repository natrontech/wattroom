<script lang="ts">
	/**
	 * The way into the phone remote for a ride alone (#4425): on a phone-width
	 * screen, whatever page it is on, while another of the rider's screens
	 * rides alone. A voice channel's ride offers the same on its own pages
	 * (RemoteOffer.svelte); a ride alone has no page the phone would open, so
	 * the frame carries this one, under the top bar.
	 */
	import Smartphone from '@lucide/svelte/icons/smartphone';
	import { device } from '#lib/device.svelte.ts';
	import PhoneRemote from '#lib/ride/PhoneRemote.svelte';
	import { theRide } from '#lib/ride/the-ride.svelte.ts';
	import { riderLane } from '#lib/rider-lane.svelte.ts';

	let open = $state(false);
	const where = $derived(
		device.narrow && !theRide.live ? riderLane.elsewhere : '',
	);
	// The ride ended or moved here: the remote has nothing to press. A riding
	// screen that only lost its connection is back in seconds, and the remote
	// with it, without the rider finding the button again.
	const BACK_WITHIN_MS = 30_000;
	$effect(() => {
		if (where) return;
		const gone = setTimeout(() => (open = false), BACK_WITHIN_MS);
		return () => clearTimeout(gone);
	});
</script>

{#if where}
	<div
		class="border-frame flex shrink-0 flex-col gap-3 border-b px-4 py-4"
		data-testid="ride-elsewhere"
	>
		<p class="text-muted text-base">Your ride is on your {where}.</p>
		<button
			type="button"
			class="btn btn-primary btn-ride w-full"
			onclick={() => (open = true)}
		>
			<Smartphone size={22} aria-hidden="true" /> Use as your remote
		</button>
	</div>
	{#if open}
		<PhoneRemote link={riderLane} {where} onclose={() => (open = false)} />
	{/if}
{/if}
