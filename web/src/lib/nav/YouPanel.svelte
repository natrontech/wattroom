<script lang="ts">
	// You, pinned at the sidebar's foot: your name, your status and Settings.
	// Connected on a desk, your voice, Away and Leave sit under them. Riding or
	// on a phone the sidebar is out of reach, so the now bar carries those.
	import { goto } from '$app/navigation';
	import Avatar from '#lib/components/Avatar.svelte';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	import { account } from '#lib/account.svelte.ts';
	import { contextMenu, MENU_HINT } from '#lib/context-menu.svelte.ts';
	import { activeHref } from '#lib/nav/pages.ts';
	import { chosenCrew } from '#lib/nav/chosen-crew.svelte.ts';
	import { friends } from '#lib/friends/friends.svelte.ts';
	import AwayLeave from '#lib/nav/AwayLeave.svelte';
	import VoiceControls from '#lib/nav/VoiceControls.svelte';
	import { UNREAD_DOT } from '#lib/messages/unread-marks.ts';
	import { youMenu } from '#lib/nav/you-menu.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { statusOfRider } from '#lib/status.ts';
	import { device } from '#lib/device.svelte.ts';
	import Settings from '@lucide/svelte/icons/settings';

	// The route is the one thing the store cannot answer.
	let { pathname, riding }: { pathname: string; riding: boolean } = $props();

	const conn = $derived(channelConnection.current);
	const docked = $derived(!!conn && !riding && !device.narrow);
	const showAv = $derived(!!account.me?.avEnabled && !!channelConnection.call);
	const destination = $derived(activeHref(pathname));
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
	<div class="flex w-full items-center gap-2" title={MENU_HINT}>
		<!-- You, one click from any crew (#2581): the switcher's You, without
		     opening the switcher — the YOU section that tried to be this
		     listed Workouts twice. Your rider page has its own row in You mode
		     (#4617). A row above is always the lit one, so this never is. -->
		<a
			href="/home"
			onclick={() => chosenCrew.set('you')}
			class="hover:bg-ink/5 mr-auto -ml-1 flex min-w-0 items-center gap-2 rounded py-0.5 pr-2 pl-1"
			title="you — your own Home, workouts, rides and music"
		>
			<span class="relative shrink-0">
				<Avatar
					name={account.me?.displayName ?? ''}
					avatarUrl={account.me?.avatarUrl}
					xp={account.me?.totalXp}
					status={myStatus}
					size={26}
				/>
				{#if news}
					<span
						class="{UNREAD_DOT} ring-surface absolute -top-0.5 -right-0.5 ring-2"
						title={news}
						data-testid="you-news"
					></span>
					<span class="sr-only">{news}</span>
				{/if}
			</span>
			<span class="min-w-0">
				<span class="flex min-w-0 items-center gap-1 text-xs font-medium">
					<span class="truncate">{account.me?.displayName ?? ''}</span>
					<StatusMark line={account.me?.statusLine} size={12} />
				</span>
			</span>
		</a>
		<!-- Everything that is a setting rather than a destination: profile,
		     sensors, ramp test, devices, the mixer, the gate, the theme. -->
		<a
			href="/settings"
			class="grid h-11 w-11 shrink-0 place-items-center rounded md:h-7 md:w-7 {destination ===
				undefined && pathname.startsWith('/settings')
				? 'text-ink'
				: 'text-muted hover:bg-ink/5 hover:text-ink'}"
			title="Your settings"
			aria-label="Your settings"
		>
			<Settings size={16} />
		</a>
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
