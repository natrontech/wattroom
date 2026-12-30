<script lang="ts">
	// The one ⚑ (#52, #2180): one tap, no dialog, keep pedalling. Three
	// surfaces had drawn this button themselves, and only the session's carried the consent the tap needs.
	// The phone remote's Flag is this button (ride-controls.ts): it is
	// offered while the button is live, and counted when it takes. Its width is
	// fixed: a flag that grew took the room that keeps End apart (END_BUTTON).
	import { tooltip } from '#lib/tooltip.svelte.ts';
	import { CONTROLS } from './ride-controls';
	import { rideOffers } from './ride-offers.svelte';
	import { FLAG_ASKS } from './flag';

	let {
		onflag,
		sends,
		disabled = false,
	}: {
		onflag: () => void;
		/** Whether the tap sends (a session) or marks for the summary (solo). */
		sends: 'now' | 'after';
		disabled?: boolean;
	} = $props();

	const { label, icon: Icon } = CONTROLS.flag;
	function press() {
		onflag();
		rideOffers.flagged();
	}
	$effect(() => (disabled ? undefined : rideOffers.offer('flag', press)));
</script>

<button
	onclick={press}
	{disabled}
	data-ride-control="flag"
	{@attach tooltip(label, FLAG_ASKS[sends])}
	class="btn btn-secondary h-11 w-11 shrink-0 p-0"
	aria-label={label}
>
	<Icon size={20} />
</button>
