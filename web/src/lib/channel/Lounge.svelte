<script lang="ts">
	import { whenIdle } from '#lib/idle.ts';
	// The Lounge: what a voice channel's page and a session's page both show
	// (#2449) — the same stage, tiles and deck on either address. It began as
	// a tab inside RoomLive and was then the room's default place (ADR-0020).
	//
	// One fused grid — camera and metrics on the same tile (#181) — with the
	// stage above it only when someone is actually sharing. Tapping a tile
	// focuses that rider: what "video-first" used to be a whole layout for,
	// as a tap rather than a mode you have to remember you are in.
	import RiderTile from '#lib/channel/RiderTile.svelte';
	import Stage from '#lib/channel/Stage.svelte';
	import { pickStage, pictureKey } from '#lib/channel/stage.ts';
	import { useChannel } from '#lib/channel/context.ts';
	import { endGame } from '#lib/session/end-game.ts';
	import AnnouncementStrip from '#lib/announce/AnnouncementStrip.svelte';
	import MarkedIn from '#lib/announce/MarkedIn.svelte';
	import LoungeCrewSessions from '#lib/channel/LoungeCrewSessions.svelte';
	import PlanCard from '#lib/session/PlanCard.svelte';
	import { showsStartLine } from '#lib/session/start-line.ts';
	import HrShare from '#lib/channel/HrShare.svelte';
	import RoomView from '#lib/channel/RoomView.svelte';
	import SessionCallout from '#lib/channel/SessionCallout.svelte';
	import RoadsideDeck from '#lib/channel/RoadsideDeck.svelte';
	import { bottleFor } from '#lib/roadside.ts';
	import { device } from '#lib/device.svelte.ts';
	import { account } from '#lib/account.svelte.ts';
	import Bike from '@lucide/svelte/icons/bike';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { rideFrame } from '#lib/ride/ride-frame.svelte.ts';
	import { type MenuEntry } from '#lib/context-menu.svelte.ts';
	import { mateOnRoad, rideWith } from '#lib/channel/road-mates.ts';
	import { personMenu } from '#lib/person-menu.ts';
	import { clampSize, dividerDrag } from '#lib/divider.ts';
	import { goto } from '$app/navigation';
	import Armchair from '@lucide/svelte/icons/armchair';
	import Focus from '@lucide/svelte/icons/focus';
	import LayoutGrid from '@lucide/svelte/icons/layout-grid';
	import Columns2 from '@lucide/svelte/icons/columns-2';
	import MonitorPlay from '@lucide/svelte/icons/monitor-play';
	import MonitorUp from '@lucide/svelte/icons/monitor-up';
	import PanelRight from '@lucide/svelte/icons/panel-right';
	import ScreenShare from '@lucide/svelte/icons/screen-share';

	const channel = useChannel();
	// While a ride runs the frame is the ride and this stage a riding surface
	// (TARGETS G1): a rider a game put out uses it on the bike, so its words
	// take riding size through the `ride-stage:` variant (#3890, #3882).
	const riding = $derived(rideFrame.riding);
	const av = $derived(channelConnection.call?.av);
	const isOwner = $derived(channel.myRole === 'owner');

	// The tile's right-click (#465): focus is the click, the rest is what
	// every person in WattRoom offers — their page, the DM, the friend ask,
	// and — for the owner — the ban a griefer needs met where they are, not
	// three screens away in Settings (#666).
	function tileEntries(
		rider: () => (typeof channel.riders)[number],
		focus = true,
	): MenuEntry[] {
		return [
			...(focus
				? [
						{
							label:
								rider().id === channel.focusId
									? 'Unfocus'
									: `Focus ${rider().name}`,
							icon: Focus,
							onSelect: () =>
								channel.setFocus(
									rider().id === channel.focusId ? null : rider().id,
								),
						},
					]
				: []),
			// The glyph on the tile says they are sharing; this is the shortcut
			// to the stage pick the chip under the stage already offers (#664).
			...channel.stageSources
				.filter(
					(source) =>
						source.kind === 'screen' &&
						source.riderId === rider().id &&
						!rider().you,
				)
				.map((source) => ({
					label: `Watch ${rider().name}'s screen`,
					icon: ScreenShare,
					onSelect: () => channel.pickStage(source.key),
				})),
			...rideWithEntries(rider()),
			...personMenu(rider().id, goto, {
				you: rider().you,
				volume: rider().inVoice ? { name: rider().name } : undefined,
				ban: channel.banOf(rider().id, rider().name),
				handoff: channel.handOffOf(rider().id, rider().name),
			}),
		];
	}

	// A channel-mate on your free ride's road, off where you ride (#3117):
	// the shortcut to the Free ride surface's own Ride with button.
	function rideWithEntries(
		rider: (typeof channel.riders)[number],
	): MenuEntry[] {
		const conn = channelConnection.call;
		const place = mateOnRoad(conn?.live.tick, channel.you.id, rider.id);
		const jump = place && rideWith(place, conn?.freeRide);
		return jump
			? [{ label: `Ride with ${rider.name}`, icon: Bike, onSelect: jump }]
			: [];
	}

	// Quick layouts for watching together (#464, reworked #427): what deserves
	// the screen differs per rider — the picture for some, the cams for others,
	// and for a third the video belongs in the people column where it plays on
	// every other page anyway. Three presets, one tap, remembered per device.
	type Layout = 'stage' | 'split' | 'sidebar';
	const LAYOUT_KEY = 'wattroom.lounge.layout.v1';
	const LAYOUTS: {
		id: Layout;
		label: string;
		hint: string;
		icon: typeof MonitorPlay;
	}[] = [
		{
			id: 'stage',
			label: 'Stage',
			hint: 'the picture big, the riders below',
			icon: MonitorPlay,
		},
		{
			id: 'split',
			label: 'Split',
			hint: 'picture and riders side by side',
			icon: Columns2,
		},
		{
			id: 'sidebar',
			label: 'Sidebar',
			hint: 'the video plays in the people column only',
			icon: PanelRight,
		},
	];
	let layout = $state<Layout>('stage');
	try {
		const saved = localStorage.getItem(LAYOUT_KEY);
		if (saved === 'split' || saved === 'sidebar') layout = saved;
	} catch {
		/* desk preference; the default is fine */
	}
	function setLayout(next: Layout) {
		layout = next;
		try {
			if (next === 'stage') localStorage.removeItem(LAYOUT_KEY);
			else localStorage.setItem(LAYOUT_KEY, next);
		} catch {
			/* fine — the choice just won't survive a reload */
		}
	}
	// Sidebar is only a choice while there IS a video to send there; a shared
	// screen cannot play in a 240 px column and never moves.
	const options = $derived(
		LAYOUTS.filter(
			(option) =>
				option.id !== 'sidebar' ||
				channel.stageSources.some((source) => source.kind === 'jukebox'),
		),
	);

	// The lounge's own stage, not the shell's: in the Sidebar layout the video
	// is simply not a source here, so a shared screen takes the surface and
	// with nothing shared the lounge is all crew.
	const sources = $derived(
		layout === 'sidebar'
			? channel.stageSources.filter((source) => source.kind !== 'jukebox')
			: channel.stageSources,
	);
	const onStage = $derived(pickStage(sources, av?.stagePick ?? null));
	const tick = $derived(channelConnection.call?.live.tick);
	// StartLine's own test, on its own place's tick: its chunk is fetched
	// only once a session waits on its line (PERF-09).
	const lineUp = $derived(
		showsStartLine(channelConnection.at(channel.address)?.live.tick),
	);
	/**
	 * The lounge's room (ADR-0094): a voice channel between sessions. It stays
	 * through a video, a shared screen, a camera and your own ride; only you
	 * leave it, for the tiles, and this device remembers (Jan, 2026-11-06).
	 */
	const VIEW_KEY = 'wattroom.lounge.view.v1';
	let tilesPicked = $state(false);
	try {
		tilesPicked = localStorage.getItem(VIEW_KEY) === 'tiles';
	} catch {
		/* desk preference; the default is fine */
	}
	function pickView(tiles: boolean) {
		tilesPicked = tiles;
		try {
			if (tiles) localStorage.setItem(VIEW_KEY, 'tiles');
			else localStorage.removeItem(VIEW_KEY);
		} catch {
			/* fine — the choice just won't survive a reload */
		}
	}
	const roomOffered = $derived(
		channel.phase === 'lounge' && !!channel.address.channel && !!tick,
	);
	const inRoom = $derived(roomOffered && !tilesPicked);
	/**
	 * What a scrollbar takes off the place's width: Tiles can be taller than
	 * the window and the room never is, so its toolbar gives that much back
	 * out of its own inset and the view switch stays put. 0 where scrollbars
	 * float over the page.
	 */
	let scrollbar = $state(0);
	function besideScrollbar(row: HTMLElement) {
		const place = row.closest<HTMLElement>('[data-testid="place-body"]');
		if (!place) return;
		const watch = new ResizeObserver(() => {
			scrollbar = place.offsetWidth - place.clientWidth;
		});
		watch.observe(row);
		return () => watch.disconnect();
	}
	/** Stage above, riders below — the shape both Stage and Sidebar draw. */
	const stacked = $derived(layout !== 'split');
	const wrap = $derived(
		!onStage || stacked
			? ''
			: // The frame has a 320 px floor (RMF's 200×200 with chrome): the
				// stage column must never shrink below it, or it runs under the
				// people column.
				'grid items-start gap-3 lg:grid-cols-[minmax(20rem,1fr)_minmax(0,1fr)]',
	);

	// How tall the picture is, in the one layout where there is space to argue
	// about it (#427). It is a divider between the stage and the crew, not a
	// grip on the frame: the frame keeps the picture's own shape at whatever
	// height this is, centred in the column.
	const STAGE_H_KEY = 'wattroom.lounge.stage-h.v1';
	/** RMF's floor, and the frame's own min-height. */
	const STAGE_H_MIN = 200;
	function storedHeight() {
		try {
			const saved = Number(localStorage.getItem(STAGE_H_KEY));
			if (saved >= STAGE_H_MIN) return saved;
		} catch {
			/* desk preference */
		}
		return 420;
	}
	let stageH = $state(storedHeight());
	/** What the frame reports it can reach before its column caps the width. */
	let stageFit = $state(Infinity);
	/** Never so tall that the crew is pushed off the bottom entirely. */
	function tallest() {
		return Math.max(STAGE_H_MIN, Math.min(stageFit, window.innerHeight - 260));
	}
	function stageDivider(grip: HTMLElement) {
		return dividerDrag(grip, {
			axis: 'y',
			from: () => stageH,
			to: (h) => (stageH = clampSize(h, STAGE_H_MIN, tallest())),
			done: () => {
				try {
					localStorage.setItem(STAGE_H_KEY, String(stageH));
				} catch {
					/* fine — the drag just won't survive a reload */
				}
			},
		});
	}

	// Whoever's camera is ON the stage is not also a tile (#506): the page
	// showed the same person twice, big and small, which reads as a bug the
	// moment the tiles are a grid rather than a strip under the picture.
	const staged = $derived(
		onStage?.kind === 'cam' ? onStage.riderId : undefined,
	);
	const tiles = $derived(channel.riders.filter((r) => r.id !== staged));
	// Focus belongs to the Stage layout, where there IS a big slot to focus
	// into. Side by side and the grid already show everyone at one size, so a
	// focused rider there was a third size for no reason.
	const focusable = $derived(!onStage || stacked);
	// No picture anywhere — no camera on a tile, nothing on the stage: a
	// 16:9 frame per rider is a name and an initial in a lot of empty space,
	// and on a phone three of them pushed everything else below the fold
	// (#2882 L6-16). Two to a row there instead.
	const pictureless = $derived(
		!onStage && tiles.every((r) => !channel.videoOf(r.id)),
	);
	const focused = $derived(
		focusable ? tiles.find((r) => r.id === channel.focusId) : undefined,
	);
	const others = $derived(tiles.filter((r) => r.id !== focused?.id));
	// The tick's roster carries no face, so the tile's avatar comes from the
	// member list — the same lookup the people column does (SidePanel).
	const faceOf = $derived(new Map(channel.members.map((m) => [m.id, m])));
	// In the room everyone is a figure; a camera still needs a picture, so
	// the room gives up a strip along its bottom to whoever has one on.
	const cams = $derived(tiles.filter((r) => channel.videoOf(r.id)));
	/** A figure's menu: the tile's, less focus, which the room has no tile for. */
	function figureMenu(id: string): MenuEntry[] {
		const rider = channel.riders.find((r) => r.id === id);
		return rider ? tileEntries(() => rider, false) : [];
	}
	// Lazy so the lounge paints sooner (PERF-09), and fetched once the window
	// is idle: after a deploy this build's chunks are gone from the server, and
	// a session started hours later here must still count in and draw its line.
	$effect(() =>
		whenIdle(() => {
			const keep = () => {};
			import('#lib/session/StartLine.svelte').catch(keep);
			import('#lib/channel/lounge-session.ts').catch(keep);
		}),
	);
</script>

{#snippet freeRide()}
	<!-- Riding the channel with no session (ADR-0059), beside one too: a
	     session leaves a free rider alone. Hidden on a phone, which has no
	     trainer to ride — the same gate Join the ride has (ux.md). -->
	{#if !device.spectator && !channel.you.inSession}
		<a
			href={channel.address.training}
			class="btn btn-secondary btn-lg ride-stage:ride-word ride-stage:py-2"
		>
			<Bike size={15} /> Free ride
		</a>
	{/if}
{/snippet}

{#snippet startLine()}
	{#if lineUp}
		{#await import('#lib/session/StartLine.svelte') then { default: StartLine }}
			<StartLine />
		{/await}
	{/if}
{/snippet}

{#snippet notices()}
	<!-- A session someone here just started, with its Join (docs/SESSIONS.md).
	     The owner and admins see every one of the crew's sessions instead,
	     with End (#4562): one left running holds nothing else to end it by. -->
	{#if channel.canManage}
		<LoungeCrewSessions />
	{:else}
		<SessionCallout />
	{/if}
	<!-- The crew's announcement, above everything (#2408), and only while
	     no session runs: mid-session the Lounge is tiles, the sprint and the
	     stage, and a notice about next Thursday pushing them down is the
	     opposite of what a rider on a bike needs. It is waiting when the
	     session ends. -->
	{#if channel.phase === 'lounge'}
		<AnnouncementStrip
			announcement={channel.announcement}
			canClear={isOwner || channel.myRole === 'admin'}
			onclear={() => channel.clearAnnouncement()}
		/>
		{#if channel.announcement}
			<MarkedIn
				crewId={channel.address.crew}
				announcement={channel.announcement}
				class={inRoom
					? 'bg-surface/95 self-start rounded px-2 py-1'
					: '-mt-2 mb-4'}
			/>
		{/if}
	{/if}
{/snippet}

{#snippet controls()}
	<!-- One box for both views, so a press on Lounge or Tiles leaves the switch
	     under the pointer: the same inset, the same order, right-aligned. Each
	     view only puts it in a `p-3 sm:px-4` row at the top of the page. -->
	<div
		class="pointer-events-auto ml-auto flex shrink-0 flex-wrap items-center justify-end gap-1 rounded-xl p-1 max-sm:max-w-full max-sm:shrink {inRoom
			? 'bg-surface/95 shadow-lg'
			: ''}"
	>
		<!-- Away moved to the you-panel (#807): it is a statement about you,
	     like the mic and the camera, and those are pinned bottom-left in
	     every place rather than only in the Lounge's header. -->
		<!-- Your tile shows the call your bpm whenever the trainer is paired
	     (ADR-0008, #2804). -->
		<HrShare />
		{#if channel.stageSources.length > 0 && !inRoom}
			<!-- Only Tiles has it, so it stands left of the view switch, and under it
		     on a phone: coming and going, it moves neither the switch nor TV. -->
			<div class="flex justify-end max-sm:order-last max-sm:basis-full">
				<div
					class="bg-ink/6 flex gap-0.5 rounded-lg p-0.5"
					role="group"
					aria-label="layout"
				>
					<!-- 28 px, the kit's (#2179): p-1 around a 13 px icon was 21,
				     the same shape the jukebox rail's transport had before
				     #1899, and these are pressed mid-ride. -->
					{#each options as option (option.id)}
						<button
							onclick={() => setLayout(option.id)}
							aria-pressed={layout === option.id}
							title="{option.label}: {option.hint}"
							aria-label="{option.label} layout"
							class="icon-btn icon-btn-sm ride-stage:icon-btn-lg max-sm:icon-btn-lg {layout ===
							option.id
								? 'bg-ink/15 text-ink'
								: 'text-muted hover:text-ink'}"
						>
							<option.icon size={13} />
						</button>
					{/each}
				</div>
			</div>
		{/if}
		{#if roomOffered}
			<div
				class="{inRoom ? '' : 'bg-ink/6'} flex gap-0.5 rounded-lg p-0.5"
				role="group"
				aria-label="view"
			>
				{#each [{ tiles: false, label: 'Lounge', icon: Armchair }, { tiles: true, label: 'Tiles', icon: LayoutGrid }] as option (option.label)}
					<button
						onclick={() => pickView(option.tiles)}
						aria-pressed={tilesPicked === option.tiles}
						class="btn btn-ghost btn-xs ride-stage:min-h-11 ride-stage:ride-word rounded-lg max-sm:min-h-11 max-sm:min-w-11 {tilesPicked ===
						option.tiles
							? 'bg-ink/15 text-ink'
							: 'text-muted hover:text-ink'}"
					>
						<option.icon size={13} />
						{option.label}
					</button>
				{/each}
			</div>
		{/if}
		<button
			onclick={() => channel.openTv()}
			class="btn btn-ghost btn-xs ride-stage:min-h-11 ride-stage:ride-word rounded-lg max-sm:min-h-11 max-sm:min-w-11"
		>
			<MonitorUp size={13} /> TV
		</button>
	</div>
{/snippet}

{#snippet tile(rider: (typeof channel.riders)[number])}
	<RiderTile
		{rider}
		phase={channel.phase}
		face={faceOf.get(rider.id)}
		menu={() => tileEntries(() => rider)}
		videoKey={channel.videoOf(rider.id) ?? 0}
		videoAttach={channel.videoOf(rider.id)
			? (node) => channel.attachVideo(rider.id, node)
			: undefined}
	/>
{/snippet}

{#if inRoom}
	<!-- The lounge (ADR-0094): a voice channel is its room, and the room is the
	     whole place, with everyone in the call in it as a figure. The page's
	     notices and buttons float over its wall; with a picture on that wall
	     they stand above the room, so nothing is ever drawn over the player
	     (RMF). -->
	<div class="relative flex h-full flex-col">
		<div class="contents" data-ride-stage={riding || undefined}>
			<div
				class="pointer-events-none {onStage
					? 'bg-surface order-first'
					: 'absolute inset-x-0 top-0 z-10'} flex items-start gap-2 p-3 max-sm:flex-col-reverse sm:px-4"
			>
				<div
					class="pointer-events-auto flex max-w-md min-w-0 flex-col max-sm:max-w-full sm:flex-1 [&>*]:mb-2 [&>*]:max-w-full [&>*]:shadow-lg"
				>
					{@render notices()}
					{@render startLine()}
					<PlanCard compact />
				</div>
				{@render controls()}
			</div>
		</div>
		<RoomView menuOf={figureMenu} />
		{#if cams.length}
			<div
				class="bg-surface flex shrink-0 gap-2 overflow-x-auto p-2"
				aria-label="cameras"
			>
				{#each cams as rider (rider.id)}
					<div class="w-40 shrink-0 sm:w-56">{@render tile(rider)}</div>
				{/each}
			</div>
		{/if}
	</div>
{:else}
	<div class="flex h-full flex-col" data-ride-stage={riding || undefined}>
		<!-- No page header: the sidebar says which channel this is and the people
	     column says who is in it. What is left is what the lounge can DO. It
	     stands first, where the room has it, so a notice pushes it nowhere. -->
		<div
			class="flex p-3 pr-[calc(--spacing(3)-var(--scrollbar))] sm:pr-[calc(--spacing(4)-var(--scrollbar))] sm:pl-4"
			style:--scrollbar="{scrollbar}px"
			{@attach besideScrollbar}
		>
			{@render controls()}
		</div>

		<!-- In line with the toolbar's own box: 16 px on a phone, 20 from `sm`.
	     px-8 left 311 px for a stage floored at 320, and the Lounge scrolled
	     sideways on a phone the moment anything was on stage (#1623). The
	     bottom clears the drawer and people buttons floating in the corners
	     (#1627). -->
		<div class="flex flex-1 flex-col px-4 pb-20 sm:px-5 xl:pb-8">
			<div class="flex flex-col [&>*]:mb-4">{@render notices()}</div>
			<div class={wrap}>
				{#if onStage}
					<!-- The stage (#280): many people may share at once, so the picker
			     chooses; the frame zooms and pans. Stacked it takes the height
			     the divider below sets and centres itself at the picture's own
			     shape; side by side it simply fills its column (#427). -->
					<div class="min-w-0 shrink-0">
						<Stage
							{sources}
							activeKey={onStage.key}
							trackKey={pictureKey(onStage)}
							height={stacked
								? clampSize(stageH, STAGE_H_MIN, tallest())
								: undefined}
							onFit={(max) => (stageFit = max)}
							onPick={(key) => channel.pickStage(key)}
							attach={(node) => channel.attachStage(node, onStage!.key)}
						/>
					</div>
					{#if stacked}
						<!-- The one way the picture is resized (#427): the seam between it
				     and the crew, dragged. There is no grip on the frame itself —
				     a corner of diagonal lines nobody could find, and one that
				     RMF would not let us draw over the player anyway. -->
						<div
							{@attach stageDivider}
							class="group mb-3 flex h-4 w-full cursor-row-resize touch-none items-center justify-center"
							role="separator"
							aria-orientation="horizontal"
							aria-label="resize the stage"
							title="drag to resize the picture"
						>
							<!-- The strip is the target; the pill is what says so. Chrome, so
					     it takes the structural accent and never glows (ADR-0005). -->
							<span
								class="bg-muted/30 group-hover:bg-neon group-active:bg-neon h-1 w-16 rounded-full transition-colors"
							></span>
						</div>
					{/if}
				{/if}
				<div class="min-w-0">
					{#if focused}
						<!-- Focus narrows what you are looking at; it does not empty the
				     grid, so everyone else stays beside them. -->
						<div
							class="grid min-h-0 shrink-0 gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]"
						>
							<div>
								<button
									onclick={() => channel.setFocus(null)}
									class="block w-full text-left"
									title="tap to unfocus"
								>
									{@render tile(focused)}
								</button>
								<p class="text-muted ride-stage:ride-word mt-2 text-xs">
									Tap to let go of
									<span class="text-ink font-medium">{focused.name}</span>
								</p>
							</div>
							<div class="grid grid-cols-3 gap-2 lg:grid-cols-1">
								{#each others as rider (rider.id)}
									<button
										onclick={() => channel.setFocus(rider.id)}
										class="block text-left"
										title="focus {rider.name}"
									>
										{@render tile(rider)}
									</button>
								{/each}
							</div>
						</div>
					{:else}
						<div
							class="grid shrink-0 {(onStage && !stacked) || pictureless
								? 'grid-cols-2 gap-3 2xl:grid-cols-3'
								: 'gap-3 sm:grid-cols-2 2xl:grid-cols-3'}"
						>
							{#each tiles as rider (rider.id)}
								{#if focusable}
									<button
										onclick={() => channel.setFocus(rider.id)}
										class="block text-left"
										title="focus {rider.name}"
									>
										{@render tile(rider)}
									</button>
								{:else}
									<div>{@render tile(rider)}</div>
								{/if}
							{/each}
						</div>
					{/if}
				</div>
			</div>

			{#if channel.sprint || channel.game || channel.phase !== 'lounge'}
				<!-- Loaded the first time any of it shows (lounge-session.ts). -->
				{#await import('#lib/channel/lounge-session.ts') then { CountdownScreen, GamePanel, LoungeSession, SprintMoment }}
					{#if channel.sprint}
						<!-- The sprint's visual half on the Lounge (#1589): the cues reach
				     every place from the shell, so a rider here heard a klaxon and a
				     fanfare with nothing to look at. Compact — the Training place
				     draws the roster. -->
						<div class="mt-4">
							<SprintMoment
								sprint={channel.sprint}
								myWatts={channel.you.watts}
							/>
						</div>
					{/if}
					{#if channel.game}
						<div class="mt-4">
							<GamePanel
								game={channel.game}
								roster={channelConnection.call?.live.tick?.roster ?? []}
								canControl={channel.canDrive}
								end={() => void endGame(channel)}
								me={account.me?.id}
							>
								{#snippet roadside()}<RoadsideDeck
										to={bottleFor(channel.riders, channel.focusId)}
									/>{/snippet}
							</GamePanel>
						</div>
					{/if}
					{#if channel.phase === 'countdown'}
						<!-- The count-in for whoever stayed here (#2599): the cues play on
				     every page, and the digit they count belongs beside them. -->
						<div class="mt-4">
							<CountdownScreen
								compact
								remaining={channel.shared?.countdownRemaining ?? 0}
								title={channel.shared?.workoutName ?? ''}
							/>
						</div>
					{/if}
					{#if channel.phase !== 'lounge'}
						<LoungeSession {freeRide} />
					{/if}
				{/await}
			{/if}
			{#if channel.phase === 'lounge'}
				<!-- Between sessions the stage is the call: Ride and Start a session
		     are the now bar's. A session picked on a road waits on its start
		     line (#3228). -->
				{@render startLine()}
				<PlanCard />
			{/if}
		</div>
	</div>
{/if}
