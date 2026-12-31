<script lang="ts">
	import { page } from '$app/state';
	import { theRide } from '#lib/ride/the-ride.svelte.ts';

	let { children } = $props();

	// Before the page below opens again, or it would open on the closing card
	// of the ride this address leaves behind. One still running stays.
	$effect.pre(() => {
		void page.url.search;
		return () => theRide.dismiss();
	});
</script>

<!-- Keyed: /ride reads its address once, when it opens, so a link from it to
     another ride ("Carry on from km …", "Resume at km …") opens it again. -->
{#key page.url.search}
	{@render children()}
{/key}
