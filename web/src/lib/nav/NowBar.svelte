<script lang="ts">
	// The now bar: the voice channel you are connected to, along the bottom of
	// the content on every page. Ride, the music and reactions. Voice, Away and
	// Leave sit under your name in the sidebar's foot on a desk, and here while
	// you ride or on a phone, where the sidebar is out of reach. While you ride,
	// the ride's own controls join it (rideBar), on a solo ride with no channel
	// too. It replaced the channel's right column (Shell Rethink): who is here
	// is the stage's tiles and the sidebar's voice rows, the jukebox and the
	// cheers open above this bar.
	import { untrack } from 'svelte';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import { goto } from '$app/navigation';
	import { nowPanel } from '#lib/nav/now-panel.svelte.ts';
	import { rideBar } from '#lib/nav/ride-bar.svelte.ts';
	import { rideDock } from '#lib/nav/ride-dock.svelte.ts';
	import { rideRoom } from '#lib/channel/ride-room.svelte.ts';
	import AwayLeave from '#lib/nav/AwayLeave.svelte';
	import VoiceControls from '#lib/nav/VoiceControls.svelte';
	import { account, voiceUp } from '#lib/account.svelte.ts';
	import {
		menu,
		openMenu,
		type MenuEntry,
		type MenuItem,
	} from '#lib/context-menu.svelte.ts';
	import { fitControls, KEPT } from '#lib/ride/bar-fit.ts';
	import { barRow } from '#lib/nav/bar-row.ts';
	import { CONTROLS, type RideControl } from '#lib/ride/ride-controls.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { navDrawer } from '#lib/nav/drawer.svelte.ts';
	import { device } from '#lib/device.svelte.ts';
	import { enter, exit } from '#lib/motion/transitions.ts';
	import Bike from '@lucide/svelte/icons/bike';
	import { askRide } from '#lib/nav/ask-ride.ts';
	import RideChoice from '#lib/session/RideChoice.svelte';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Menu from '@lucide/svelte/icons/menu';
	import EllipsisVertical from '@lucide/svelte/icons/ellipsis-vertical';
	import Music from '@lucide/svelte/icons/music';
	import Radio from '@lucide/svelte/icons/radio';
	import Sliders from '@lucide/svelte/icons/sliders';
	import SmilePlus from '@lucide/svelte/icons/smile-plus';
	import SwitchCamera from '@lucide/svelte/icons/switch-camera';
	import Video from '@lucide/svelte/icons/video';
	import VideoOff from '@lucide/svelte/icons/video-off';
	import { openSoundPanel } from '#lib/channel/sound-panel.svelte.ts';
	import {
		awayItems,
		awayShown,
		leaveItems,
	} from '#lib/nav/call-menu.svelte.ts';
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import VolumeX from '@lucide/svelte/icons/volume-x';

	let { pathname, riding }: { pathname: string; riding: boolean } = $props();

	// The call you are in, and the place your ride is: the crew session you
	// ride, else the call (docs/SESSIONS.md). Voice, the deck, away and Leave
	// are the call's, and so is the name here: a session beside the call has
	// its own page and its own Leave. With no call the session is named.
	const conn = $derived(channelConnection.call);
	const place = $derived(conn ?? channelConnection.session);
	const av = $derived(conn?.av);
	// The server has to offer voice at all (#219), and the call server has to
	// be up (#2850): down, Join voice is drawn disabled with the reason.
	const showAv = $derived(!!account.me?.avEnabled && !!conn);
	const voiceDown = $derived(!voiceUp(account.me));
	const onPlace = $derived(channelConnection.onPlacePath(pathname));
	// A crew session rides on while you look at another page, and no dock says
	// so: the bar holds the way back on all of them. Not on the ride itself.
	const canGoBack = $derived(
		(riding || !!channelConnection.session?.riding()) &&
			!rideBar.on &&
			pathname !== rideDock.screen,
	);
	// On a desk the sidebar's foot carries voice, Away and Leave (YouPanel).
	const docked = $derived(!riding && !device.narrow);

	const voiceStatus = $derived(av?.status ?? 'off');
	const inVoice = $derived(voiceStatus === 'live');
	const camOn = $derived(av?.camOn ?? false);
	const handedOff = $derived(av?.handedOff ?? false);
	const voiceError = $derived(av?.error ?? null);
	const playbackBlocked = $derived(av?.playbackBlocked ?? false);
	// Another of your screens carries your voice (ADR-0089): this one moves it.
	const voiceElsewhere = $derived(conn?.live.pairing.elsewhere?.voice ?? '');

	const track = $derived(conn?.live.tick?.jukebox?.current?.title ?? '');
	const notice = $derived(
		showAv &&
			((voiceStatus !== 'off' && (playbackBlocked || handedOff)) ||
				(!!voiceError && !(voiceStatus === 'failed' && onPlace))),
	);

	// Ride opens the ride sheet (#4616): with whom, the one way
	// into a ride from a call, joining included. A phone has no trainer, so
	// none (#412).

	// One panel open at a time, drawn by the channel's shell. Off the channel,
	// the music button goes to it and opens there.
	function toggle(which: 'music' | 'react') {
		nowPanel.open = nowPanel.open === which ? null : which;
		if (!onPlace && conn && nowPanel.open) void goto(conn.address.home);
	}

	// A phone keeps the mic, Ride, Away and Leave on the bar; the rest of the
	// call is one press away under its More: the camera, the sound, the
	// music and cheers (not mid-ride, #4347), the named states and Leave's
	// second choices.
	function callMore(): MenuEntry[] {
		const voice: MenuEntry[] = [];
		if (showAv && av) {
			if (inVoice) {
				voice.push({
					label: camOn ? 'Turn camera off' : 'Turn camera on',
					icon: camOn ? VideoOff : Video,
					onSelect: () => void av.toggleCam(),
				});
				if (camOn && device.coarse)
					voice.push({
						label: 'Front or back camera',
						icon: SwitchCamera,
						onSelect: () => void av.flipCam(),
					});
			}
			voice.push({
				label: 'Sound…',
				icon: Sliders,
				onSelect: openSoundPanel,
			});
		}
		const lounge: MenuEntry[] = rideBar.on
			? []
			: [
					{
						label: track ? `Music · ${track}` : 'Music',
						icon: Music,
						onSelect: () => toggle('music'),
					},
					...(onPlace
						? [
								{
									label: 'Cheers and the soundboard',
									icon: SmilePlus,
									onSelect: () => toggle('react'),
								},
							]
						: []),
				];
		const groups = [
			voice,
			lounge,
			awayShown() ? [] : awayItems(),
			leaveItems(),
		].filter((group) => group.length > 0);
		return groups.flatMap((group, at) =>
			at === 0 ? group : ['separator' as const, ...group],
		);
	}

	// Floating chrome (the jukebox dock) keeps clear of the bar.
	function publishHeight(node: HTMLElement) {
		const root = document.documentElement.style;
		const ro = new ResizeObserver(() =>
			root.setProperty('--now-bar-h', `${node.offsetHeight}px`),
		);
		ro.observe(node);
		return () => {
			ro.disconnect();
			root.removeProperty('--now-bar-h');
		};
	}

	// The ride's row never scrolls (docs/spec/riding.md): what it has no room
	// for is hidden where it stands, still mounted so its keys and the phone
	// remote's offers keep working, and listed under More. Measured, not
	// guessed from the viewport: the room the row gets depends on what else
	// the bar holds.
	let tucked = $state.raw<HTMLElement[]>([]);
	let moreButton = $state<HTMLElement | null>(null);
	const TUCKED = 'data-bar-tucked';

	/** The row's controls: its boxes, through the `contents` wrappers. */
	function controlsIn(row: HTMLElement): HTMLElement[] {
		const found: HTMLElement[] = [];
		const walk = (parent: Element) => {
			for (const el of parent.children) {
				if (!(el instanceof HTMLElement) || el === moreButton) continue;
				const display = getComputedStyle(el).display;
				if (display === 'contents') walk(el);
				// Words with nothing to press (a notice) are not the bar's to move.
				else if (display !== 'none' && el.matches('button, a, :has(button)'))
					found.push(el);
			}
		};
		walk(row);
		return found;
	}

	// The kept controls do not fit beside the bar's other things: those go
	// under the row's More, and the bar stays one line (barRow). The
	// navigation button is More's first row; the call's voice, Away and Leave
	// (`aside`) follow it, hidden where they stand like a tucked control.
	// Only a bar too narrow for the row alone stacks it above them.
	let stacked = $state(false);
	let folded = $state(false);
	let aside = $state.raw<HTMLElement[]>([]);
	let navButton = $state<HTMLElement | null>(null);

	/** Hides `next` where it stands and shows what `now` hid; false when nothing moved. */
	function tuck(now: HTMLElement[], next: HTMLElement[]): boolean {
		if (next.length === now.length && next.every((el, i) => el === now[i]))
			return false;
		for (const el of now) el.removeAttribute(TUCKED);
		for (const el of next) el.setAttribute(TUCKED, '');
		return true;
	}

	function fitRow(row: HTMLElement) {
		const bar = row.parentElement as HTMLElement;
		let frame = 0;
		const fit = () => {
			frame = 0;
			const style = getComputedStyle(bar);
			const inner =
				bar.clientWidth -
				parseFloat(style.paddingLeft) -
				parseFloat(style.paddingRight);
			// What the bar's other things leave on one line. They keep their
			// width whatever the row holds, so this never chases itself: the
			// navigation button counts at its 44 px even while folded away.
			const barGap = parseFloat(style.columnGap || '0');
			const others = [...bar.children].filter(
				(el): el is HTMLElement =>
					el instanceof HTMLElement &&
					el !== row &&
					(el === navButton || el.offsetWidth > 0),
			);
			const beside =
				inner -
				others.reduce(
					(sum, el) => sum + (el === navButton ? 44 : el.offsetWidth),
					0,
				) -
				others.length * barGap;
			const gap = parseFloat(getComputedStyle(row).columnGap || '0');
			// A hidden control keeps its box (out of the flow), so it measures.
			const controls = controlsIn(row).map((el, at) => ({
				el,
				key: String(at),
				id: el.dataset.rideControl ?? '',
				width: el.offsetWidth,
			}));
			const kept = controls.filter((c) => KEPT.has(c.id));
			const layout = barRow({
				inner,
				beside,
				kept: kept.reduce((sum, c) => sum + c.width + gap, -gap),
				extra: controls.length > kept.length,
				more: 44 + gap,
				others: others.length,
			});
			// Folded, More always shows: it holds what went.
			const { more } =
				layout === 'fold'
					? fitControls(inner - 44 - gap, controls, { gap, more: 0 })
					: fitControls(layout === 'stack' ? inner : beside, controls, {
							gap,
						});
			const gone = more.map((key) => controls[Number(key)].el);
			if ((layout === 'stack') !== stacked) stacked = layout === 'stack';
			if ((layout === 'fold') !== folded) folded = layout === 'fold';
			// Out of the flow they keep their width, so the next fit measures them.
			const away =
				layout === 'fold' ? others.filter((el) => el !== navButton) : [];
			if (tuck(aside, away)) aside = away;
			if (tuck(tucked, gone)) tucked = gone;
		};
		const ask = () => (frame ||= requestAnimationFrame(fit));
		const resized = new ResizeObserver(ask);
		resized.observe(bar);
		// Controls come and go with the ride and the call, and their words
		// change width. Attributes are not watched: hiding a control is one.
		const changed = new MutationObserver(ask);
		changed.observe(bar, {
			childList: true,
			subtree: true,
			characterData: true,
		});
		// Not this attachment's dependencies: it fits, it does not follow.
		untrack(fit);
		return () => {
			cancelAnimationFrame(frame);
			resized.disconnect();
			changed.disconnect();
			untrack(() => {
				tuck(tucked, []);
				tuck(aside, []);
				tucked = [];
				aside = [];
				stacked = false;
				folded = false;
			});
		};
	}

	/** One row per hidden control; a switch's segments are a row each. */
	function moreItems(boxes: HTMLElement[]): MenuItem[] {
		const name = (el: HTMLElement) =>
			el.getAttribute('aria-label') ||
			el.title ||
			el.textContent?.replace(/\s+/g, ' ').trim() ||
			'';
		return boxes.flatMap((box) => {
			// What the bar would not draw at this width (a phone's camera) is
			// not offered either.
			const buttons = box.matches('button, a')
				? [box]
				: [...box.querySelectorAll<HTMLElement>('button')].filter(
						(button) => button.getClientRects().length > 0,
					);
			return buttons.map((button) => {
				const label = name(button);
				const off = (button as HTMLButtonElement).disabled === true;
				return {
					label: label.charAt(0).toUpperCase() + label.slice(1),
					icon: CONTROLS[button.dataset.rideControl as RideControl]?.icon,
					disabled: off,
					hint: off
						? (button.dataset.hint ?? button.title) || undefined
						: button.getAttribute('aria-pressed') === 'true'
							? 'on'
							: undefined,
					onSelect: () => {
						button.click();
						// A control that opens a menu of its own opens it here: it
						// has no place on screen to open from.
						if (menu.items.length && moreButton) {
							const at = moreButton.getBoundingClientRect();
							menu.x = at.right;
							menu.y = at.top;
							menu.anchor = moreButton;
						}
					},
				};
			});
		});
	}

	/** Folded, the navigation button is More's first row (barRow). */
	const OPEN_NAV: MenuItem = {
		label: 'Open navigation',
		icon: Menu,
		onSelect: () => (navDrawer.open = true),
	};

	/** The row's More: folded, the bar's own things first, then the ride's. */
	function moreMenu(): MenuEntry[] {
		const ride = moreItems(tucked);
		if (!folded) return ride;
		// The navigation is there only while riding (a ride before its start
		// has none).
		const bar = [...(navButton ? [OPEN_NAV] : []), ...moreItems(aside)];
		return aside.length && ride.length
			? [...bar, 'separator', ...ride]
			: [...bar, ...ride];
	}

	const ICON =
		'grid h-11 w-11 shrink-0 place-items-center rounded hover:bg-ink/5';
</script>

{#if place || rideBar.on}
	<!-- It slides in and out at a desk rather than shoving the page by its
	     height in one frame; a ride's own bar just stands (riding.md). -->
	<div
		{@attach publishHeight}
		in:enter={riding || rideBar.on ? false : { axis: 'y' }}
		out:exit={riding || rideBar.on ? false : { axis: 'y' }}
		data-testid="now-bar"
		class="relative shrink-0"
	>
		{#if notice}
			<!-- Above the bar, so the bar keeps the sidebar foot's height. -->
			<div
				class="bg-surface border-ink/10 absolute inset-x-0 bottom-full flex flex-col gap-1 border-t px-3 py-1.5"
			>
				{#if showAv && voiceStatus !== 'off' && playbackBlocked}
					<!-- The browser refused to start audio with no gesture behind it
			     (#645). Persistent: read a minute later from three metres. -->
					<div class="text-muted flex items-center gap-2 text-xs">
						<VolumeX size={14} class="shrink-0" />
						<span class="min-w-0 flex-1">You cannot hear the call.</span>
						<button
							onclick={() => void av?.startPlayback()}
							class="btn btn-secondary btn-xs shrink-0"
						>
							Let me hear
						</button>
					</div>
				{/if}
				{#if showAv && voiceError && !(voiceStatus === 'failed' && onPlace)}
					<!-- What the browser refused and where to allow it (#642). -->
					<div class="flex items-center gap-2 text-xs">
						<span class="text-danger min-w-0 flex-1">{voiceError.message}</span>
						{#if voiceError.signIn}
							<a href="/login" class="btn btn-secondary btn-xs shrink-0">
								Sign in
							</a>
						{/if}
					</div>
				{/if}
				{#if showAv && voiceStatus !== 'off' && handedOff}
					<div class="text-muted flex items-center gap-2 text-xs">
						<span class="min-w-0 flex-1">
							Your mic and camera moved to the voice channel open in another
							tab.
						</span>
						<button
							onclick={() => av?.takeOver()}
							class="btn btn-secondary btn-xs shrink-0"
						>
							Use this tab instead
						</button>
					</div>
				{/if}
			</div>
		{/if}

		<!-- A phone's bar has no room for the Music button (#4709): what plays
		     is a line of its own above it, and a tap opens the jukebox. Not
		     mid-ride, where a phone has no jukebox (#4347). -->
		{#if conn && !rideBar.on}
			<button
				onclick={() => toggle('music')}
				aria-expanded={nowPanel.open === 'music'}
				aria-haspopup="dialog"
				class="border-ink/10 bg-surface hover:bg-ink/5 flex min-h-11 w-full items-center gap-2 border-t px-4 text-left text-sm sm:hidden {nowPanel.open ===
				'music'
					? 'text-ink'
					: 'text-muted'}"
				aria-label={track ? `the jukebox, playing ${track}` : 'the jukebox'}
			>
				<Music size={16} class="shrink-0" />
				<span class="min-w-0 flex-1 truncate">
					{track || 'Music: nothing is playing'}
				</span>
				<ChevronUp size={16} class="shrink-0" />
			</button>
		{/if}

		<!-- 4rem, the sidebar foot's height, so the two top borders meet. A
		     phone has no sidebar beside it: in voice its full-size buttons
		     take a second line rather than run off the screen (#4569). No
		     home-indicator padding of its own: the frame it sits in already
		     keeps clear of it, and a second inset left an iPhone 74 px of
		     empty bar under the buttons. -->
		<div
			class="border-ink/10 bg-surface flex items-center gap-1 border-t px-2 md:gap-2 md:px-3 [&>[data-bar-tucked]]:invisible! [&>[data-bar-tucked]]:absolute! [&>[data-bar-tucked]]:top-0 [&>[data-bar-tucked]]:left-0 {stacked
				? 'flex-wrap gap-y-1 pt-1.5 pb-1.5'
				: 'min-h-16 max-sm:flex-wrap max-sm:gap-y-1 max-sm:pt-1.5 max-sm:pb-1.5 sm:h-16'}"
		>
			{#if riding}
				<!-- The ride hides the sidebar at every width; this is the way back
				     to it. Folded, it is the first row under the ride's More. -->
				<button
					bind:this={navButton}
					onclick={() => (navDrawer.open = true)}
					class="{ICON} text-muted hover:text-ink {folded ? 'hidden' : ''}"
					aria-label="open navigation"
					aria-expanded={navDrawer.open}
				>
					<Menu size={18} />
				</button>
			{/if}

			<!-- Where you are connected, and the way back to it from any page.
			     A phone riding gives its room to the ride's controls, and a
			     phone on the channel's own page to full-size buttons: the
			     page's header names the channel, the drawer still leads back. -->
			{#if place}<a
					href={place.address.home}
					class="hover:bg-ink/5 flex min-w-0 items-center gap-2 rounded px-2 py-1 {rideBar.on
						? 'max-w-48 shrink-0 max-lg:h-11 max-lg:w-11 max-lg:justify-center max-lg:px-0 max-sm:hidden'
						: 'shrink-[8]'} {onPlace ? 'max-sm:hidden' : ''}"
					title="Back to {place.address.name}"
					aria-label="Back to the {conn ? 'voice channel' : 'session'} {place
						.address.name}"
					onclick={(event) => {
						// Your ride stays on screen: the room opens under its numbers.
						if (!conn || !rideRoom.offered) return;
						event.preventDefault();
						rideRoom.on = true;
					}}
				>
					{#if conn}<Volume2
							size={16}
							class="shrink-0 {inVoice ? 'text-ok' : 'text-muted'}"
						/>{:else}<Radio size={16} class="text-muted shrink-0" />{/if}
					<span class="min-w-0 {rideBar.on ? 'max-lg:sr-only' : ''}">
						<span class="block truncate text-sm font-medium">
							{place.address.name}
						</span>
						<span class="text-muted block truncate text-[11px] max-sm:hidden">
							{#if !conn}
								session
							{:else if voiceStatus === 'live'}
								<span class="text-ok">in voice</span>{camOn
									? ' · camera on'
									: ''}
							{:else if voiceStatus === 'connecting'}
								joining voice…
							{:else if voiceStatus === 'reconnecting'}
								<span class="text-warn">voice reconnecting…</span>
							{:else if voiceStatus === 'failed'}
								<span class="text-danger">voice failed</span>
							{:else if voiceElsewhere}
								your voice is on your {voiceElsewhere}
							{:else if voiceDown}
								voice is down on this server
							{:else}
								connected, not in voice
							{/if}
						</span>
					</span>
				</a>{/if}

			{#if showAv && !docked}
				<VoiceControls {riding} />
			{/if}

			{#if rideBar.on}
				<!-- One row of 44 px controls, the riding surface's (rideBar). It
				     takes the room the bar has left and never scrolls: End last,
				     and what does not fit under More before it (fitRow). -->
				<div
					bind:this={rideBar.target}
					{@attach fitRow}
					data-testid="ride-controls"
					class="relative flex min-w-0 items-center gap-1.5 overflow-hidden [&_.btn]:min-w-11 [&_.btn]:px-2.5 [&_.btn]:text-base [&_[data-bar-tucked]]:invisible! [&_[data-bar-tucked]]:absolute! [&_[data-ride-control=end]]:order-2 [&_[data-ride-control]]:shrink-0 [&_button]:shrink-0 {stacked
						? 'order-first basis-full'
						: 'flex-[1_1_0]'}"
				>
					{#if tucked.length || folded}
						<button
							bind:this={moreButton}
							onclick={(event) => {
								const box = event.currentTarget.getBoundingClientRect();
								openMenu(moreMenu(), box.right, box.top, event.currentTarget);
							}}
							aria-label="More ride controls"
							aria-haspopup="menu"
							class="btn btn-secondary order-1 h-11 w-11 p-0!"
						>
							<Ellipsis size={20} />
						</button>
					{/if}
				</div>
			{/if}

			{#if place}<div class="ml-auto flex shrink-0 items-center gap-1">
					{#if canGoBack}
						<a
							href={rideDock.screen}
							data-testid="back-to-ride"
							class="btn btn-secondary min-h-11"
						>
							<Bike size={14} />
							<span class="max-md:sr-only">Back to ride</span>
						</a>
					{:else if conn && !riding && !device.spectator && pathname !== conn.address.training}
						<div class="flex">
							<button
								onclick={() => askRide()}
								class="btn btn-secondary min-h-11"
								title="Ride: alone, or with {conn.address.name}"
							>
								<Bike size={14} />
								<span class="max-md:sr-only">Ride</span>
							</button>
						</div>
					{/if}
					<!-- No jukebox mid-ride on a phone (#4347), on its side too:
					     a 390 px tall screen has no room for the pop-up and the
					     player both. 30rem is above every phone held sideways
					     and below every tablet and desk window. -->
					{#if conn}<button
							bind:this={nowPanel.music}
							onclick={() => toggle('music')}
							aria-expanded={nowPanel.open === 'music'}
							aria-haspopup="dialog"
							class="hover:bg-ink/5 flex h-11 max-w-56 min-w-11 shrink items-center justify-center gap-2 rounded px-2 text-sm max-sm:hidden {rideBar.on
								? '[@media(max-height:30rem)]:hidden'
								: ''} {nowPanel.open === 'music'
								? 'text-ink bg-ink/5'
								: 'text-muted'}"
							title={track ? `Playing: ${track}` : 'The jukebox'}
						>
							<Music size={18} class="shrink-0" /><span
								class="truncate {rideBar.on ? 'sr-only' : 'max-lg:sr-only'}"
							>
								{track || 'Music'}
							</span>
						</button>{/if}
					{#if onPlace}
						<button
							bind:this={nowPanel.react}
							onclick={() => toggle('react')}
							aria-expanded={nowPanel.open === 'react'}
							aria-haspopup="dialog"
							class="{ICON} max-sm:hidden {nowPanel.open === 'react'
								? 'text-ink bg-ink/5'
								: 'text-muted hover:text-ink'}"
							title="Cheers and the soundboard"
							aria-label="cheers and the soundboard"
						>
							<SmilePlus size={18} />
						</button>
					{/if}
					{#if conn && !docked}
						<button
							onclick={(event) => {
								const box = event.currentTarget.getBoundingClientRect();
								openMenu(callMore(), box.right, box.top, event.currentTarget);
							}}
							aria-label="More of the call"
							aria-haspopup="menu"
							class="{ICON} text-muted hover:text-ink sm:hidden"
						>
							<EllipsisVertical size={18} />
						</button>
					{/if}
					{#if !docked}<AwayLeave />{/if}
				</div>{/if}
		</div>
	</div>
{/if}

<!-- The ride sheet (#4616), over whatever page its door is on. -->
<RideChoice />
