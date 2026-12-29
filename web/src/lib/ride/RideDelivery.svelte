<script lang="ts">
	// Where a ride was sent (#799): a rider who turned auto-upload on has had
	// no way to know whether the ride actually arrived. Delivery is durable
	// now, so the page can simply say.
	import { api } from '#lib/api.ts';
	import type { RideExport } from '#lib/ride/detail.ts';

	let {
		id,
		delivery,
		onRetried,
	}: {
		id: string;
		delivery: RideExport;
		/** The retry was queued; the page reloads the ride to show it. */
		onRetried: () => Promise<void>;
	} = $props();

	// #1158. A delivery that ran out of attempts used to be a dead row and a
	// sentence blaming a disconnection that had usually not happened. This is
	// the one big button errors.md asks for; the server's own sweep does the
	// rest, so there is no second delivery path.
	let retrying = $state(false);
	let retryError = $state<string | null>(null);
	async function retryExport() {
		retrying = true;
		retryError = null;
		const res = await api(`/api/rides/${encodeURIComponent(id)}/export/retry`, {
			method: 'POST',
		});
		if (res.ok) await onRetried();
		else retryError = res.error.message;
		retrying = false;
	}
</script>

<section>
	<h2 class="section-title">Where it went</h2>
	<p class="text-muted mt-2 text-sm">
		{#if delivery.state === 'delivered'}
			<!-- {' '}: Svelte trims a block's leading whitespace, so the
			     newline before "as" vanished and the sentence read "On
			     Stravaas activity …" on every exported ride (#1532). The
			     space cannot live outside the block — there is none to
			     spare before the full stop when there is no id. -->
			On Strava{#if delivery.remoteId}{' '}as
				<a
					class="underline"
					href="https://www.strava.com/activities/{delivery.remoteId}"
					target="_blank"
					rel="noreferrer noopener"
				>
					activity {delivery.remoteId}
				</a>{/if}.
			{#if delivery.staleSince}
				<!-- #2281: the ride grew after it was delivered, and the
				     copy on Strava never catches up — StartRideExport will
				     not re-open a delivered row, and re-posting is refused
				     as a duplicate. Saying so is the whole fix; replacing
				     the activity would mean deleting it, and its kudos and
				     comments with it. -->
				<span class="mt-2 block">
					The ride got longer after it was sent, so Strava has the shorter
					version. Replacing it would lose its kudos and comments. Export the
					.fit and add it to Strava yourself for the whole ride.
				</span>
			{/if}
		{:else if delivery.state === 'pending'}
			Waiting to reach Strava. It is tried again on its own.
		{:else}
			<!-- The cause is almost always Strava being briefly away,
			     not a disconnection — so the copy no longer guesses at
			     one, and the action it offers is the one that helps. -->
			Strava did not take it after several tries. Your ride is safe here.
			<button
				onclick={retryExport}
				disabled={retrying}
				class="btn btn-secondary mt-3 block"
			>
				{retrying ? 'Queueing…' : 'Try sending it again'}
			</button>
			{#if retryError}
				<span class="text-danger mt-2 block">{retryError}</span>
			{/if}
		{/if}
	</p>
</section>
