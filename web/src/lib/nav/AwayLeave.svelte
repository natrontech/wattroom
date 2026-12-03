<script lang="ts">
	// Away and the way out of the call. `docked` is the sidebar's foot on a
	// desk, where the two split buttons take the row; riding or on a phone they
	// sit at the end of the now bar.
	import { leaveCall } from '#lib/channel/leave.ts';
	import { account } from '#lib/account.svelte.ts';
	import { contextMenu, openMenu } from '#lib/context-menu.svelte.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { rideBar } from '#lib/nav/ride-bar.svelte.ts';
	import { awayState } from '#lib/away.ts';
	import {
		awayItems,
		awayShown,
		leaveItems,
		setAway,
	} from '#lib/nav/call-menu.svelte.ts';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import LogOut from '@lucide/svelte/icons/log-out';

	let { docked = false }: { docked?: boolean } = $props();

	const conn = $derived(channelConnection.call);
	// What Leave leaves: the call. A session ridden beside it has its own
	// Leave on the ride's row; with no call, the session is the place.
	const place = $derived(conn ?? channelConnection.session);
	const away = $derived(awayShown());
	// The button wears the state's glyph only once it says "I'm back".
	const myAwayReason = $derived(
		conn?.live.tick?.roster.find((rider) => rider.id === account.me?.id)
			?.awayReason ?? '',
	);
	const awayFace = $derived(awayState(away ? myAwayReason : ''));
	const label = $derived(
		docked ? '' : rideBar.on ? 'sr-only' : 'max-md:sr-only',
	);
	// The foot is a container (YouPanel): a sidebar dragged narrow keeps
	// Leave's door and drops its word before anything spills.
	const leaveLabel = $derived(docked ? '@max-[12.5rem]:sr-only' : label);
	// Hanging up, and the session beside the call: Leave's arrow, when
	// there is either. A phone holds them in the bar's More.
	const leaveMore = $derived(leaveItems().length > 0);
	const FACE = $derived(docked ? 'gap-1.5 px-2' : 'px-2');
	const ARROW = $derived(
		`btn btn-secondary min-h-11 shrink-0 rounded-l-none ${docked ? 'w-7 px-0' : 'min-w-11 px-2 max-sm:hidden'}`,
	);

	function arrow(items: typeof awayItems) {
		return (event: MouseEvent & { currentTarget: HTMLElement }) => {
			const box = event.currentTarget.getBoundingClientRect();
			openMenu(items(), box.right, box.top, event.currentTarget);
		};
	}
</script>

<!-- A split button (#706): the face is always Away, the arrow the named
     states. -->
{#if conn}<div class="flex {docked ? 'min-w-0 grow' : ''}">
		<button
			onclick={() => setAway(!away, '')}
			aria-pressed={away}
			{@attach contextMenu(awayItems)}
			class="btn min-h-11 {docked ? `min-w-0 grow ${FACE}` : ''} {away
				? 'btn-primary'
				: 'btn-secondary'} {away
				? ''
				: docked
					? 'rounded-r-none'
					: 'sm:rounded-r-none'}"
		>
			<awayFace.icon size={14} class="shrink-0" />
			<span class={label}>{away ? "I'm back" : 'Away'}</span>
		</button>
		{#if !away}
			<button
				onclick={arrow(awayItems)}
				aria-label="Choose a state"
				aria-haspopup="menu"
				class={ARROW}
			>
				<ChevronDown size={14} />
			</button>
		{/if}
	</div>{/if}
<!-- The way out of the call (#2447). Quiet: leaving is re-doable. -->
{#if place}<div class="flex shrink-0">
		<button
			onclick={leaveCall}
			{@attach contextMenu(leaveItems)}
			class="btn btn-secondary min-h-11 min-w-11 {FACE} {leaveMore
				? 'sm:rounded-r-none'
				: ''} {leaveMore && docked ? 'rounded-r-none' : ''}"
			title="Leave {place.address.name}"
			aria-label="Leave {place.address.name}"
		>
			<LogOut size={14} class="shrink-0" />
			<span class={leaveLabel} aria-hidden="true">Leave</span>
		</button>
		{#if leaveMore}
			<button
				onclick={arrow(leaveItems)}
				aria-label="More ways to leave"
				aria-haspopup="menu"
				class={ARROW}
			>
				<ChevronDown size={14} />
			</button>
		{/if}
	</div>{/if}
