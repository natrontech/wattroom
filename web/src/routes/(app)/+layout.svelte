<script lang="ts">
	import { hideSidebar, navDrawer, navFold } from '#lib/nav/drawer.svelte.ts';
	import { modals } from '#lib/modals.svelte.ts';
	import { untrack } from 'svelte';
	import { dev } from '$app/env';
	import { goto, onNavigate } from '$app/navigation';
	import { prefersReducedMotion } from 'svelte/motion';
	import { navigating, page } from '$app/state';
	import { device } from '#lib/device.svelte.ts';
	import { account } from '#lib/account.svelte.ts';
	import { noteNewAccount } from '#lib/auth/new-account.ts';
	import { landing, takeNext } from '#lib/auth/next.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { pingFollower } from '#lib/stale.ts';
	import { chosenCrew } from '#lib/nav/chosen-crew.svelte.ts';
	import { pageKeys } from '#lib/nav/page-keys.ts';
	import { pageScroll } from '#lib/nav/page-scroll.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	// Side-effect imports: both apply their stored choice to :root the moment
	// they load, so they belong to the shell rather than to whichever screen
	// happens to render their control. The palette reached only /profile and
	// /dev/components before this (#329); the scheme was correct only because
	// the rail the shell drew back then happened to import it.
	import '#lib/palette.svelte.ts';
	import { theme } from '#lib/theme.svelte.ts';
	import { palette } from '#lib/palette.svelte.ts';
	import { themeFor } from '#lib/themes.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { rideFrame } from '#lib/ride/ride-frame.svelte.ts';
	import { keepPages, keepPagesWhenIdle } from '#lib/ride/keep-pages.ts';
	import { outbox } from '#lib/ride/outbox.svelte.ts';
	import { theRide } from '#lib/ride/the-ride.svelte.ts';
	import { createProfileStore } from '#lib/profile.svelte.ts';
	import { pullProfile } from '#lib/profile-sync.svelte.ts';
	import { dmHeads } from '#lib/dm/heads.svelte.ts';
	import { divertWhileRiding } from '#lib/messages/announce.ts';
	import { friends } from '#lib/friends/friends.svelte.ts';
	import Logo from '#lib/brand/Logo.svelte';
	import Sidebar from '#lib/nav/Sidebar.svelte';
	import RideDock from '#lib/nav/RideDock.svelte';
	import RideElsewhere from '#lib/ride/RideElsewhere.svelte';
	import NowBar from '#lib/nav/NowBar.svelte';
	import { rideBar } from '#lib/nav/ride-bar.svelte.ts';
	import Menu from '@lucide/svelte/icons/menu';
	import Toasts from '#lib/components/Toasts.svelte';
	import LevelUp from '#lib/level-up/LevelUp.svelte';
	import NewAccountNotice from '#lib/components/NewAccountNotice.svelte';
	import VerifyEmailGate from '#lib/components/VerifyEmailGate.svelte';
	import ContextMenuHost from '#lib/components/ContextMenuHost.svelte';
	import TooltipHost from '#lib/components/TooltipHost.svelte';
	import RiderCardHost from '#lib/rider-card/RiderCardHost.svelte';
	import ConfirmHost from '#lib/components/ConfirmHost.svelte';
	import StatusEditor from '#lib/status-line/StatusEditor.svelte';
	import { statusEditor } from '#lib/status-line/editor.svelte.ts';
	import ConnectionInfo from '#lib/channel/ConnectionInfo.svelte';
	import ImageViewer from '#lib/chat/ImageViewer.svelte';
	import DevicePicker from '#lib/ble/DevicePicker.svelte';
	import { devicePicker } from '#lib/ble/device-picker.svelte.ts';
	import {
		onShellHandoff,
		onShellNavigate,
		onShellVisibility,
		setShellBadge,
		setShellPlace,
		mayRefuseLeaving,
		shellTitleBar,
	} from '#lib/desktop.ts';
	import { sidebarUnread } from '#lib/nav/sidebar-unread.ts';
	import { hangUpOnHide } from '#lib/channel/hang-up-on-hide.ts';
	import { keepAwakeWhile } from '#lib/workout/keep-awake.svelte.ts';
	import { notify } from '#lib/notify.svelte.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { perfOn } from '#lib/perf/flag.ts';
	import { listenForLaunches } from '#lib/launch.ts';
	import { push } from '#lib/push.svelte.ts';
	// Side-effect import: the browser offers its install prompt once, early,
	// and Settings · Devices raises it later from a click.
	import '#lib/install.svelte.ts';
	import { bootDone } from '#lib/boot.ts';

	let { children } = $props();

	// A ride keeps the screen and the machine awake, on whichever page the
	// rider reads meanwhile: only a solo ride held the lock (#4219).
	keepAwakeWhile(() => !!channelConnection.current?.riding());

	// The desktop shell hides the OS title bar and this app draws the strip
	// (#1188): the window's handle, in the app's own colour. 0 in a browser.
	const titleBar = shellTitleBar();
	// Notifications answer back (ADR-0042): a click lands in the
	// conversation, a reply from the shell's own notification is sent.
	notify.listen((href) => void goto(href));
	// The Bluetooth chooser Electron does not ship (#1716). Subscribed from
	// the shell rather than from the pairing screens: a scan opened on /ride
	// has to keep drawing if the rider walks somewhere else mid-search. A
	// no-op in a browser, where Chrome draws its own.
	devicePicker.start();

	void account.load();
	// Before the routing effect below replaces the URL and takes ?new= with it.
	noteNewAccount(page.url.search);

	// DM arrivals blip and badge on every page, not just where the friends
	// panel mounts (audit #219).
	$effect(() => {
		if (!account.me) return;
		dmHeads.start();
		return () => dmHeads.stop();
	});
	// …and follow the lobby ping (#2937): a line or a read pings the riders it
	// concerns, so the list is current without a poll.
	$effect(() => {
		if (account.me) dmHeads.follow(presence.version);
	});
	// Web Push this device asked for, told to the server again: a
	// subscription its push service dropped, or a rotated key, renews quietly.
	$effect(() => {
		const key = account.me?.pushKey;
		if (key) untrack(() => void push.sync(key));
	});

	// Friend events arrive the same way (#876): someone asking, someone
	// accepting. Off the lobby ping — the friends endpoints ping it now — so
	// it reaches the other side while they watch, wherever they are.
	let friendsPinged = pingFollower();
	$effect(() => {
		if (!account.me) {
			friendsPinged = pingFollower();
			return;
		}
		if (friendsPinged(presence.version)) void friends.reload();
	});

	// Every page's code, fetched once the window is idle (#4600): a deploy
	// mid-ride would otherwise turn the next link into a reload that ends the
	// ride. A ride that starts sooner fetches it at once. A phone never rides
	// (a spectator, WATTROOM.md), so it never fetches what it would not open.
	$effect(() => {
		if (theRide.live) keepPages();
		else if (framed && !device.spectator) keepPagesWhenIdle();
	});

	// Rides this device kept because a save failed go up on their own once the
	// server answers (#4600), and a rider who signs in sends theirs.
	$effect(() => {
		if (!account.me?.id) return;
		outbox.start();
		void outbox.run();
	});

	// Account → local profile cache, once me arrives (ADR-0009: server truth).
	const profile = createProfileStore();
	$effect(() => {
		if (account.me) pullProfile(profile);
	});

	// Appearance follows the account (#326): the server's choice wins over
	// this device's; a device that chose first pushes its choice up. Untracked:
	// adopting writes the stores it reads, and this effect is about `me`.
	$effect(() => {
		const me = account.me;
		if (!me) return;
		untrack(() => {
			palette.adopt(me.accentPalette);
			theme.adopt(me.colorScheme);
		});
	});

	// ADR-0009: everything behind sign-in. /login and what hangs off it are
	// the only public routes; /dev mocks stay open in dev builds (they 404 in production anyway).
	// '/' is the prerendered landing outside this shell (ADR-0061); /enter,
	// where a signed-in '/' goes, sends a stale session back to it itself.
	const publicPath = $derived(
		page.url.pathname.startsWith('/login') ||
			page.url.pathname === '/enter' ||
			page.url.pathname === '/legal' ||
			page.url.pathname === '/legal/licenses' ||
			page.url.pathname === '/terms' ||
			page.url.pathname === '/privacy' ||
			page.url.pathname === '/download' || // The HUD says "sign in on the main window" itself (#1667).
			page.url.pathname === '/hud' ||
			(dev && page.url.pathname.startsWith('/dev')),
	);

	const gated = $derived(account.loaded && !account.me && !publicPath);

	// app.html's opening frame covers the shell's waits — /api/me, the
	// redirect to sign-in, /enter choosing the rider's place — and leaves
	// once a page is drawn under it, so the mark never swaps for a second one.
	$effect(() => {
		const waiting =
			(!account.loaded && !publicPath) ||
			gated ||
			page.url.pathname === '/enter';
		if (!waiting) bootDone();
	});

	// Signing out leaves the voice channel. The connection holds the socket,
	// the call and — since #521 — the trainer, and a signed-out tab must hold
	// none of them: the channel's pages are gone, so nothing else would.
	$effect(() => {
		if (account.loaded && !account.me) channelConnection.leave('signedOut');
	});

	// ONE sidebar, owned here, on every page — a voice channel's included
	// (#191): navigating out of one must not swap sidebar instances. Only login
	// is its own frame: the spectator view used to be the other one, and a
	// phone stands in the framed voice channel itself now (#412).
	// Public decides whether sign-in is required; framed decides whether the
	// shell draws (#1859). The legal, privacy and download pages are public
	// so a stranger can read them — but a signed-in rider who follows the
	// sidebar's own "Get the desktop app" row used to lose the sidebar, the
	// crew, the jukebox dock and the way back, for a page that has a row in
	// the column (ADR-0020's sixth amendment, rule 1).
	const framed = $derived(
		!!account.me &&
			!page.url.pathname.startsWith('/login') &&
			// Signed in, /enter is the hold the routing effect leaves from.
			page.url.pathname !== '/enter' &&
			// The HUD is a window of its own (#296): numbers only, no sidebar.
			page.url.pathname !== '/hud' &&
			// An app's consent page (docs/spec/coach.md) stands alone: the
			// rider came from Claude and goes straight back to it.
			!page.url.pathname.startsWith('/oauth') &&
			!(dev && page.url.pathname.startsWith('/dev')),
	);

	// A reload keeps you in your voice channel and your session, and away if
	// you were away, whatever page it opens on (docs/spec/voice.md).
	let cameBack = false;
	$effect(() => {
		if (!framed || cameBack) return;
		cameBack = true;
		untrack(() => void channelConnection.comeBack(page.url.pathname));
	});

	// The ride is running, here or on the live place's pages — the frame's
	// `data-ride` below and, in the desktop shell, the floating HUD (ADR-0041): it opens when a
	// ride starts and closes when it ends, and the shell shows it only while
	// WattRoom is not the front window. A free ride is a ride (#2843).
	// The ride alone outlives its screens (ADR-0093): the frame is the ride
	// only while one of them draws it, and a desk frame everywhere else. One
	// answer, `rideFrame`, which the lounge reads too (#4472).
	const alone = $derived(rideFrame.alone);
	const riding = $derived(rideFrame.riding);

	// A solo ride has no timeline to write a DM into (#1743), so it takes the
	// line and leaves it to the unread badge in the sidebar, which was already
	// carrying it. Registered from here rather than from /ride and /ramp:
	// `soloRide` is the app-wide answer to "is a ride under way", and this
	// layout already reads it for the ride's frame and the HUD.
	$effect(() => divertWhileRiding(() => untrack(() => alone)));

	// A desk page cross-fades into the next over --dur-quick (View
	// Transitions, app.css): the page body only, while the sidebar and the now
	// bar hold still. Never during a ride, nor for a rider who asked for
	// stillness, nor for a change that stays on the same page.
	onNavigate((nav) => {
		if (
			!document.startViewTransition ||
			!framed ||
			riding ||
			theRide.live ||
			prefersReducedMotion.current ||
			nav.from?.url.pathname === nav.to?.url.pathname
		)
			return;
		const root = document.documentElement;
		return new Promise((ready) => {
			root.classList.add('page-fade');
			const fade = document.startViewTransition(async () => {
				ready();
				await nav.complete.catch(() => {});
			});
			fade.ready.catch(() => {});
			void fade.finished.finally(() => root.classList.remove('page-fade'));
		});
	});

	// A new page opens at its top, and Back returns to where the rider was.
	const keepsPlace = pageScroll();
	const takesPageKeys = pageKeys(
		() => riding || theRide.live || modals.open > 0 || navDrawer.open,
	);

	// The shell's sign-in hand-off (#1941): the token arrives over IPC and the
	// app decides — /login redeems it; a signed-in shell says so and stays put.
	$effect(() => {
		onShellHandoff((token) => {
			if (account.me) {
				toasts.push('You are already signed in here.');
				return;
			}
			void goto(`/login?handoff=${encodeURIComponent(token)}`);
		});
	});
	$effect(() => {
		// The HUD window runs this layout too (#1938): with no ride in its own
		// renderer it told the shell hud(false) and closed itself on load.
		if (page.url.pathname === '/hud') return;
		// The cave's surface, so the window opens in the rider's identity.
		const cave = themeFor(palette.active.identity, 'dark').tokens.surface;
		(
			globalThis as {
				wattroom?: { hud?: (on: boolean, background: string) => void };
			}
		).wattroom?.hud?.(riding || theRide.live, cave);
	});

	// The shell's tray (#1313): the place it can take the rider back to, and
	// the menu item coming back as a path. The CONNECTION, not the page —
	// it holds across the place's own screens, so the way back is still
	// offered from anywhere else, and goes away with the connection rather
	// than with the URL. The HUD speaks for no place.
	$effect(() => {
		if (page.url.pathname === '/hud') return;
		const conn = channelConnection.current;
		setShellPlace(
			conn ? { path: conn.address.home, name: conn.address.name } : null,
		);
	});
	$effect(() => {
		onShellNavigate((to) => void goto(to));
	});
	// An installed WattRoom launched again, from a shortcut, a link the OS
	// hands it or a tapped push: the window already up goes there in-app,
	// keeping its call and its ride (the manifest's launch_handler, sw.js).
	$effect(() => {
		listenForLaunches((to) => void goto(to));
	});
	// The status bar and an installed app's title bar wear the surface under
	// them: the rider's own on the frame, the cave's on the unframed pages
	// (login, the HUD), which are always dark. ADR-0090 had left them the
	// dark default over a light theme.
	$effect(() => {
		const surface = (
			framed ? palette.active : themeFor(palette.active.identity, 'dark')
		).tokens.surface;
		for (const meta of document.querySelectorAll('meta[name="theme-color"]'))
			meta.setAttribute('content', surface);
	});
	// The Dock and taskbar badge (#3008): the sidebar's own unread, summed,
	// so the icon never says something the sidebar does not. The HUD speaks
	// for nothing, as above; signed out, nothing is waiting.
	$effect(() => {
		if (page.url.pathname === '/hud') return;
		setShellBadge(
			account.me
				? sidebarUnread(crewLive.crews, dmHeads.heads, friends.waiting)
				: 0,
		);
	});
	// A closed desktop window hides rather than dying (#3005), and hangs up.
	$effect(() => {
		onShellVisibility(hangUpOnHide);
	});

	// Presence is pushed, not polled (#251): the lobby socket pings, the store
	// re-fetches — this replaced the shell's 10 s poll.
	$effect(() => {
		if (!framed) return;
		presence.start();
		return () => {
			presence.stop();
			crewLive.reset();
		};
	});

	// Below md the sidebar is a drawer (#391). It closes on navigation —
	// leaving it open over the page you just asked for is the classic
	// mobile-nav bug.
	// `navDrawer` holds it, and the voice channel's shell shares it (#1625):
	// one Escape, one layer. It used to be a local $state mirrored INTO the
	// store, one way — so anything outside this file that closed the drawer
	// had it reopened by the next flush, which is why a menu item could not
	// step it aside (#2153).
	// Focus follows the drawer (ux.md): into its first row on open, back to
	// the button that opened it on close, and Escape closes it.
	let drawerBox = $state<HTMLElement | null>(null);
	let hamburger = $state<HTMLElement | null>(null);
	let drawerWasOpen = false;
	$effect(() => {
		const open = navDrawer.open;
		if (open === drawerWasOpen) return;
		drawerWasOpen = open;
		if (open) {
			queueMicrotask(() =>
				drawerBox
					?.querySelector<HTMLElement>('a[href], button')
					?.focus({ preventScroll: true }),
			);
		} else {
			hamburger?.focus({ preventScroll: true });
		}
	});
	$effect(() => {
		page.url.pathname;
		navDrawer.open = false;
	});
	// And it steps aside for any dialog opened from inside it. Below md the
	// drawer is z-50 while dialogs are z-40 — they stay there for the
	// player's sake — so a modal opened from a control in the drawer mounted
	// UNDERNEATH it: invisible, with every tap meant for it landing on the
	// drawer instead. #1199 fixed that for the sidebar's own sheet by hand,
	// which left the Sound panel and everything else the you-panel reaches
	// still buried (#2142: the settings modals do not open on a phone). The
	// count answers for every dialog, with no wiring per button.
	$effect(() => {
		if (modals.open > 0) navDrawer.open = false;
	});

	$effect(() => {
		if (gated) {
			const next = page.url.pathname + page.url.search;
			void goto(`/login?next=${encodeURIComponent(next)}`, {
				replace: true,
			});
		}
	});

	// The OAuth round-trip lands on "/", which the server sends on to /enter
	// (ADR-0061) — pick up the stashed deep link, and with no stash, a
	// signed-in /enter goes Home (#126), or to the door of the
	// crew the rider was invited to (#2144). One effect owns
	// both so the redirect can never race the deep link (it did, twice).
	// Exactly once per page load: goto() is async, the effect can re-run
	// before the URL changes, and a second run with the stash already consumed
	// used to fire the fallback over the in-flight deep link.
	let routed = false;
	let askedCrews = false;
	$effect(() => {
		if (!account.me || routed) return;
		const next = takeNext();
		if (next) {
			routed = true;
			void goto(next, { replace: true });
		} else if (page.url.pathname === '/enter') {
			// Open in the crew the sidebar would (#2144, #2576) — which needs
			// the crew list, and /enter is outside the frame that starts it. Read
			// it once and wait: a crew since left lands Home, not on a page
			// saying it is not there. A failed read lands Home too.
			const chosen = chosenCrew.id;
			const wantsCrew = !!chosen && chosen !== 'you';
			if (wantsCrew && !presence.loaded && !presence.error) {
				if (!askedCrews) {
					askedCrews = true;
					presence.reload();
				}
				return;
			}
			routed = true;
			void goto(landing(account.me.pendingInvite, chosen, presence.crews), {
				replace: true,
			});
		}
	});
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && navDrawer.open) navDrawer.open = false;
	}}
	onbeforeunload={(e) => {
		// A reload, a closed tab or a full-page link would end the ride or lose
		// it (#4600): the browser asks first, and so does a shell that knows to.
		// An older shell would refuse its own Quit in silence.
		if (!theRide.atRisk || !mayRefuseLeaving()) return;
		e.preventDefault();
		// Safari asks only when this is set.
		e.returnValue = '';
	}}
/>

<svelte:head>
	{#if !publicPath}
		<!-- Crawlers that run JS: a rider's URL is not a page to index (#1734). -->
		<meta name="robots" content="noindex" />
	{/if}
	<!-- The default every page inherits; a page names itself over it. -->
	<title>WattRoom</title>
	<!-- No rel="icon" here (#2136): the icons are declared by the head the Go
	     server writes, because the crawlers that read them never run this
	     bundle. A link here would only be a second, hashed copy. -->
</svelte:head>

{#if navigating.to}
	<!-- A client navigation waits for the next page's reads, and the page it
	     leaves stays up meanwhile (#2845): without this, a tap in the sidebar
	     looked like it had done nothing. Chrome, so neon and no glow
	     (ADR-0005); it shows only once a navigation outlasts a blink. -->
	<div
		role="progressbar"
		aria-label="Loading the page"
		class="nav-pending bg-neon fixed inset-x-0 z-[70] h-0.5"
		style="top: {titleBar}px"
	></div>
{/if}

{#if titleBar}
	<!-- The window's handle: drag, double-click to zoom. It sits over every
	     page, and the framed layout below starts under it so the traffic
	     lights and the Windows controls never land on the sidebar's logo. -->
	<div
		class="fixed inset-x-0 top-0 z-60"
		style="height: {titleBar}px; -webkit-app-region: drag"
		aria-hidden="true"
	></div>
{/if}

{#if !account.loaded && !publicPath}
	<!-- Hold the frame while /api/me answers — no gated flash, no login flash.
	     Held with the mark, not a void (errors.md): a cold server takes
	     seconds and an empty viewport read as broken (audit 2026-09-09). -->
	<div class="grid min-h-dvh place-items-center" aria-busy="true">
		<div class="text-center">
			<Logo size={40} />
			<p class="text-muted mt-4 text-sm">Opening WattRoom…</p>
		</div>
	</div>
{:else if gated}
	<!-- redirecting -->
{:else if framed}
	<!-- The first Tab on any page offers the page itself: the sidebar is
	     forty rows deep on a desk and a keyboard rider walked all of them to
	     reach the workout list (audit 2026-09-09). -->
	<a
		href="#page-body"
		class="focus:bg-surface-raised focus:text-ink sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-70 focus:rounded focus:px-3 focus:py-2 focus:text-sm"
		onclick={(e) => {
			e.preventDefault();
			document.getElementById('page-body')?.focus();
		}}
	>
		Skip to the page
	</a>
	<!-- Right after the skip link, so Undo is two tabs from the top (#1961).
	     Outside the frame, so it marks the ride itself (#3788). -->
	<div class="contents" data-ride={riding ? '' : undefined}>
		<Toasts />
	</div>
	<LevelUp riding={riding || theRide.live} />
	<!-- The whole frame is the ride, sidebar included: a session, a solo ride
	     or a ramp test (ADR-0020). It keeps the rider's scheme, as a desk
	     surface does (Jan, 2026-10-25, #4160); `data-ride` is what the
	     sidebar's `ride:hidden` and a modal opened mid-ride read. -->
	<div
		class="safe-frame flex h-dvh overflow-hidden"
		data-app-frame
		data-ride={riding ? '' : undefined}
		style={titleBar ? `padding-top: ${titleBar}px` : ''}
	>
		<!-- The sidebar is the app's whole navigation (ADR-0020): destinations,
		     the crew and its channels, messages and you. Owned here so
		     navigating out of a voice channel does not swap instances (#191).
		     Below md it slides in as a drawer — same instance, same order: a
		     small window gets the shape, not a different app (#391). A PHONE
		     is a different question and already has its answer — a voice
		     channel reaches a phone directly (#412), with $lib/device.svelte's
		     capability gating hiding affordances that need a trainer instead of
		     redirecting to a separate spectator view (ADR-0020 amendment,
		     2026-09-05). -->
		{#if navDrawer.open}
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
			<div
				class="bg-paper/60 fixed inset-0 z-40 {riding ? '' : 'md:hidden'}"
				onclick={() => (navDrawer.open = false)}
			></div>
		{/if}
		<!-- Off-screen is not gone (audit 2026-09-09): translated away, the
		     closed drawer stayed focusable and in the accessibility tree, so
		     Tab on a phone walked forty invisible rows before the page — and
		     focusing one scrolled the viewport. inert takes it out of both
		     until it is open. -->
		<div
			bind:this={drawerBox}
			inert={(device.narrow || riding) && !navDrawer.open}
			class="bg-surface fixed inset-y-0 left-0 z-50 shrink-0 transition-transform duration-(--dur-base) max-md:pt-(--safe-top) max-md:pb-(--safe-bottom) max-md:pl-(--safe-left) {riding
				? ''
				: navFold.hidden
					? 'md:hidden'
					: 'md:static md:z-auto md:translate-x-0'} {navDrawer.open
				? 'translate-x-0'
				: '-translate-x-full'}"
			style={titleBar ? `top: ${titleBar}px` : ''}
		>
			<!-- One call, connected or not (#1047). The AV row inside reads the
			     chain itself now. -->
			<Sidebar
				pathname={page.url.pathname}
				live={channelConnection.current?.live.tick?.state.phase === 'running'}
				{riding}
			/>
		</div>
		<!-- inert while the drawer is open (#1969): Tab past its last row used
		     to walk under the backdrop. -->
		<div
			inert={(device.narrow || riding) && navDrawer.open}
			class="flex min-w-0 flex-1 flex-col overflow-hidden"
		>
			{#if !riding}
				<!-- The only chrome the drawer needs. It goes while riding: the
				     ride owns the whole screen (#113) — below md the button
				     reappears in the thumb zone instead (see the FAB below), or a
				     phone would have no navigation at all once a session starts. -->
				<div
					class="border-ink/5 flex shrink-0 items-center gap-2 border-b px-3 py-2 {navFold.hidden
						? ''
						: 'md:hidden'}"
				>
					<!-- Below md this opens the drawer; on a desk it brings back the
					     sidebar the rider hid. -->
					<button
						bind:this={hamburger}
						onclick={() =>
							device.narrow ? (navDrawer.open = true) : hideSidebar(false)}
						class="text-muted hover:text-ink -m-1 grid h-11 w-11 place-items-center rounded"
						aria-label={device.narrow ? 'open navigation' : 'show the sidebar'}
						aria-expanded={navDrawer.open}
					>
						<Menu size={20} />
					</button>
					<Logo
						size={18}
						live={channelConnection.current?.live.tick?.state.phase ===
							'running'}
					/>
					<!-- Where you are, on the voice channel's own pages: its heading is
					     for screen readers there, and the brand word said nothing
					     about which channel this is (#2882 L6-16). -->

					<span class="font-display min-w-0 truncate text-sm font-bold">
						{(channelConnection.onPlacePath(page.url.pathname) &&
							channelConnection.current?.address.name) ||
							'WattRoom'}
					</span>

					<!-- The ride dock's short form (ADR-0093 point 5): the drawer
					     holds the dock, this one tap opens the ride. -->
					<RideDock pathname={page.url.pathname} short />
				</div>
				<!-- A ride alone on another of the rider's screens, and the phone
				     as its remote (#4425). -->
				<RideElsewhere />
			{/if}
			<!-- Persistent, above whatever page you are on and outside its
			     scroll: your screen being live is ride-critical status, and the
			     one AV state that can leak a private tab (#563, errors.md). -->
			{#if channelConnection.current}
				<!-- The call's: a crew session has none to share (docs/SESSIONS.md). -->
				{@const share = channelConnection.call ?? channelConnection.current}
				{@const av = share.av}
				<!-- Loaded once a voice channel is joined (#1514), like the two docks
				     below: it draws nothing before one, and its chunk has no
				     business in the closure every route pays for. -->
				{#await import('#lib/channel/ScreenShareNotice.svelte') then { default: ScreenShareNotice }}
					<ScreenShareNotice
						place={share.address}
						inside={channelConnection.onPlacePath(page.url.pathname)}
						sharing={av.sharing}
						sharingAudio={av.sharingAudio}
						onStop={() => void av.toggleShare()}
						onSound={(on) => void av.setShareSound(on)}
					/>
				{/await}
				{#if channelConnection.rideStatusUnshown()}
					<!-- The ride's status wherever no page draws it: off its place
					     (#2885), where the ride records on while the rider reads
					     chat, and on it when the place's page failed to load and
					     its shell never mounted (#2986). A dropped connection or a
					     lost trainer is ride-critical wherever the rider is
					     (errors.md). -->
					{#await import('#lib/channel/ChannelStatus.svelte') then { default: ChannelStatus }}
						<ChannelStatus frame />
					{/await}
				{/if}
			{/if}
			<!-- The page body. It scrolls down, never sideways: wide content
			     wraps itself in its own overflow-x container (AGENTS.md).
			     Named so the phone-width spec can assert exactly that — the
			     document cannot, because this element absorbs the overflow and
			     leaves documentElement.scrollWidth equal to its clientWidth (#1008). -->
			<div
				id="page-body"
				data-testid="page-body"
				tabindex="-1"
				class="min-h-0 flex-1 overflow-y-auto outline-none"
				{@attach keepsPlace}
				{@attach takesPageKeys}
			>
				<!-- On the shell, not on Home (#1862): the invite path never
				     passes Home, and "if you meant to sign into one you already
				     had" has to arrive while undoing it is still cheap. -->
				<NewAccountNotice />
				{@render children()}
			</div>
			<NowBar pathname={page.url.pathname} {riding} />
		</div>
		{#if riding && !channelConnection.current && !rideBar.on}
			<!-- A ride hides the sidebar at every width. The now bar opens it
			     while it shows; a solo ride's count-in has none, so this does. -->
			<button
				onclick={() => (navDrawer.open = true)}
				class="bg-surface-raised border-ink/15 fixed bottom-[calc(1rem+var(--safe-bottom))] left-[calc(1rem+var(--safe-left))] z-40 grid h-12
				w-12 place-items-center rounded-full border"
				aria-label="open navigation"
			>
				<Menu size={20} />
			</button>
		{/if}
		<!-- The jukebox dock lives on the frame (#216) and has to: RMF forbids
		     auto-advance while the player is offscreen, so it cannot be a place.
		     Threads became places instead (ADR-0020) — /messages (#468). -->
		{#if channelConnection.current}
			<!-- Both derive everything from the connection and draw nothing
			     without one, so they load with the voice channel (#1514): the jukebox
			     player, the YouTube API glue and the pool deck used to ride
			     every route's eager closure — the signed-out landing page,
			     /history, a phone spectator. -->
			{#await import('#lib/channel/JukeboxDock.svelte') then { default: JukeboxDock }}
				<JukeboxDock />
			{/await}
			<!-- The other half of one queue (#267): a pool track is heard here,
			     beside the dock rather than inside it, because it needs none of
			     the iframe's geometry. -->
			{#await import('#lib/channel/AudioDeck.svelte') then { default: AudioDeck }}
				<AudioDeck />
			{/await}
			<!-- And house radio, a third source on the same deck (ADR-0094). -->
			{#await import('#lib/lounge/HouseRadioDeck.svelte') then { default: HouseRadioDeck }}
				<HouseRadioDeck />
			{/await}
		{/if}
	</div>
{:else}
	<!-- Unframed pages toast too (#2406): /login, a signed-in /, /hud and the
	     /dev mocks. First in the tab order here, as it is second — after the
	     skip link — in the frame (#1961). layout-hosts.test.ts holds both. -->
	<Toasts />
	{@render children()}
{/if}

<!-- App-wide, framed or not — a toast must be able to land anywhere, and a
     picture opens over whatever chat sent it: a text channel's, a DM's, a
     thread's. -->
<VerifyEmailGate />

<ImageViewer />
<!-- These mount outside the frame, so they mark the ride themselves: a
     menu, a rider card or a confirm opened mid-ride is part of it (#3788).
     `contents` leaves their fixed layout alone. -->

<div class="contents" data-ride={riding ? '' : undefined}>
	<ContextMenuHost {riding} />
	<TooltipHost />
	<RiderCardHost />
	<ConfirmHost />
</div>
{#if statusEditor.open}
	<StatusEditor />
{/if}
<!-- One rider's connection, raised from `personMenu` on any surface (#2131).
     Here rather than in the voice channel's shell: the sidebar and the
     friends panel draw people too, and the channel it reads is the one you
     are standing in. -->
<ConnectionInfo />
<!-- `?perf` (#4541): what the page spends, for whoever chases a slow screen; loaded only with the flag on. -->
{#if perfOn}
	{#await import('#lib/perf/PerfOverlay.svelte') then { default: PerfOverlay }}
		<PerfOverlay />
	{/await}
{/if}
<DevicePicker
	devices={devicePicker.devices}
	onpick={(id) => devicePicker.pick(id)}
/>

<style>
	/* Past a blink only: a navigation the hover preload already answered
	   should not flash a bar. */
	.nav-pending {
		opacity: 0;
		animation: nav-pending-show 0s 150ms forwards;
	}
	@keyframes nav-pending-show {
		to {
			opacity: 1;
		}
	}
</style>
