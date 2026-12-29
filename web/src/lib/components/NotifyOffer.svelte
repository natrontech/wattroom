<script lang="ts">
	// Notifications, offered once where they would matter (#1485, ADR-0042).
	//
	// Until now the only way to switch them on was the button in Settings, so
	// the rider who most needs them — joined a crew, closed the tab — was
	// never told the app could tap them on the shoulder. ADR-0042 assumes
	// they are on; this is what makes that assumption reachable.
	//
	// The offer rides along with the first session a rider sees planned in one
	// of their crews: the caller renders it there, this decides whether it can
	// do anything at all (notify.offered — never over an already-on switch,
	// never in a browser that has blocked them, never twice). No permission
	// dialog until the rider presses the button; the 95% rule cuts against a
	// prompt nobody asked for.
	//
	// Wherever a rider meets a plan outside a ride (ux.md — never mid-ride):
	// Home's This week, the crew Home's next-up card and the crew's
	// Schedule (#2612). WattRoom opens in a crew since #2576, so Home alone
	// was a page a rider in one crew might never visit.
	import { toasts } from '#lib/toast.svelte.ts';
	import { notify } from '#lib/notify.svelte.ts';
	import BellRing from '@lucide/svelte/icons/bell-ring';

	// Either answer retires the offer, and waveOffer is what takes the line
	// away — a prompt waved away without an answer is answered too. The switch
	// in Settings is where a permission is picked up again, and the toast says
	// so rather than the line asking a second time.
	async function turnOn() {
		const verdict = await notify.enable();
		notify.waveOffer();
		if (verdict === 'granted' || verdict === 'shell')
			toasts.push(
				'Notifications on. A session starting, a message or someone walking in reaches you while WattRoom is behind another window.',
				{ href: '/settings/data' },
			);
		else if (verdict === 'unavailable')
			toasts.push(
				'This browser could not set up notifications. Check your connection, then turn them on in Settings. A private window never can.',
				{ tone: 'error', href: '/settings/data', seconds: 10 },
			);
		else if (verdict === 'denied')
			toasts.push(
				"This browser blocked notifications and will not ask again. Allow them for this site in the browser's site settings, then turn them on in Settings.",
				{ tone: 'error', href: '/settings/data', seconds: 10 },
			);
		else
			toasts.push('No answer given — you can turn them on in Settings.', {
				href: '/settings/data',
			});
	}
	const no = () => notify.waveOffer();
</script>

{#if notify.offered}
	<!-- A line under the plan it rides along with, not a box beside it. -->
	<div
		class="text-muted mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
		role="status"
	>
		<p class="flex min-w-0 items-center gap-2">
			<BellRing size={15} class="shrink-0" />
			Get told when your crew rides or writes to you.
		</p>
		<span class="flex flex-wrap gap-1">
			<button
				class="btn btn-secondary btn-xs text-ink"
				onclick={() => void turnOn()}
			>
				Turn on notifications
			</button>
			<button class="btn btn-ghost btn-xs" onclick={no}>No thanks</button>
		</span>
	</div>
{/if}
