<script lang="ts">
	// You, pinned at the sidebar's foot: your name opens Settings, and the
	// chip beside it says what this screen has paired and opens Devices.
	// Connected on a desk, your voice, Away and Leave sit under them. Riding or
	// on a phone the sidebar is out of reach, so the now bar carries those.
	import { goto } from '$app/navigation';
	import Avatar from '#lib/components/Avatar.svelte';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	import { account } from '#lib/account.svelte.ts';
	import { contextMenu, MENU_HINT } from '#lib/context-menu.svelte.ts';
	import { chosenCrew } from '#lib/nav/chosen-crew.svelte.ts';
	import { friends } from '#lib/friends/friends.svelte.ts';
	import AwayLeave from '#lib/nav/AwayLeave.svelte';
	import VoiceControls from '#lib/nav/VoiceControls.svelte';
	import { UNREAD_COUNT, unreadCount } from '#lib/messages/unread-marks.ts';
	import { youMenu } from '#lib/nav/you-menu.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { statusOfRider } from '#lib/status.ts';
	import { device } from '#lib/device.svelte.ts';
	import { theRide } from '#lib/ride/the-ride.svelte.ts';
	import { myDevices } from '#lib/session/my-devices.svelte.ts';
	import { devicesLine, pairTone } from '#lib/session/device-chip.ts';
	import Bike from '@lucide/svelte/icons/bike';
	import Heart from '@lucide/svelte/icons/heart';

	// The route is the one thing the store cannot answer.
	let { pathname, riding }: { pathname: string; riding: boolean } = $props();

	const conn = $derived(channelConnection.current);
	const docked = $derived(!!conn && !riding && !device.narrow);
	const showAv = $derived(!!account.me?.avEnabled && !!channelConnection.call);
	// One lit slab: Devices lights its chip, the rest of Settings your name.
	const onDevices = $derived(pathname.startsWith('/settings/equipment'));
	const inSettings = $derived(pathname.startsWith('/settings') && !onDevices);
	const devices = $derived(devicesLine(myDevices.trainer, myDevices.heart));
	// Your Home has news (#2586): a friend waiting on your answer.
	const news = $derived(
		pathname !== '/home' && friends.waiting > 0
			? `${friends.waiting} waiting for you to answer`
			: '',
	);
	// The dot on your own avatar: away is yours to set, riding is the voice
	// channel's to report (#1016).
	const myStatus = $derived(
		conn
			? statusOfRider({
					away: conn.av.away,
					riding: conn.live.tick?.roster.find(
						(rider) => rider.id === account.me?.id,
					)?.riding,
				})
			: null,
	);
</script>

<!-- 4rem, the now bar's height, so the two top borders meet: this row alone,
     or Away and Leave under your voice. Its edges are the rows' above: the
     left on their 16 px line, the right where their lit slab ends. -->
<div
	class="border-ink/10 flex shrink-0 items-center border-t pr-2 pl-4 {docked
		? 'h-12'
		: 'h-16'}"
	{@attach contextMenu(() => youMenu(goto))}
>
	<div class="flex w-full items-center gap-1" title={MENU_HINT}>
		<!-- Your settings are behind your own name, as Discord's user area
		     has them: the cog beside it was a second door to the same place,
		     and read as a twin of the mixer under it. Your own Home is the
		     switcher's You (#2581). -->
		<a
			href="/settings"
			aria-current={inSettings ? 'page' : undefined}
			class="-ml-1 flex min-w-0 flex-1 items-center gap-2 rounded py-0.5 pr-2 pl-1 {inSettings
				? 'bg-ink/10'
				: 'hover:bg-ink/5'}"
			title="Your settings: profile, devices, look and data"
		>
			<Avatar
				name={account.me?.displayName ?? ''}
				avatarUrl={account.me?.avatarUrl}
				xp={account.me?.totalXp}
				status={myStatus}
				size={26}
			/>
			<span class="flex min-w-0 items-center gap-1 text-xs font-medium">
				<span class="truncate">{account.me?.displayName ?? ''}</span>
				<StatusMark line={account.me?.statusLine} size={12} />
			</span>
		</a>
		<!-- A friend waiting on your answer (#2586), the one news Home holds
		     for a rider inside a crew: its own door, now your name opens
		     Settings. Drawn only while someone waits. -->
		{#if news}
			<a
				href="/home"
				onclick={() => chosenCrew.set('you')}
				class="hover:bg-ink/5 flex h-11 shrink-0 items-center rounded px-1.5 md:h-7"
				title={news}
				data-testid="you-news"
			>
				<span class={UNREAD_COUNT}>{unreadCount(friends.waiting)}</span>
				<span class="sr-only">{news}</span>
			</a>
		{/if}
		<!-- What this screen has paired, one click from pairing (Devices). A
		     screen that cannot pair draws nothing here. -->
		{#if myDevices.canPair}
			<a
				href="/settings/equipment"
				aria-current={onDevices ? 'page' : undefined}
				class="flex h-11 shrink-0 items-center gap-1 rounded px-1.5 md:h-7 {onDevices
					? 'bg-ink/10'
					: 'hover:bg-ink/5'}"
				title="{devices}{theRide.live ? '' : '. Pair in Devices'}"
				aria-label="Devices: {devices}"
				data-testid="you-devices"
			>
				<Bike size={16} class={pairTone(myDevices.trainer)} />
				<Heart size={14} class={pairTone(myDevices.heart)} />
			</a>
		{/if}
	</div>
</div>
{#if docked}
	{#if showAv}
		<div class="shrink-0 pr-2 pb-1 pl-4"><VoiceControls docked /></div>
	{/if}
	<div
		class="border-ink/10 @container flex h-16 shrink-0 items-center gap-1 border-t pr-2 pl-4"
	>
		<AwayLeave docked />
	</div>
{/if}
