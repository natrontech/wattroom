<script lang="ts">
	import RoadMap from '#lib/ride/RoadMap.svelte';
	import { board } from '#lib/board/clips.svelte.ts';
	import { bindViewKeys } from '#lib/ride/keys.ts';
	// The Training place — the 3 m surface (ADR-0020). Was a tab inside
	// RoomLive, then a URL of the room's own; since #2449 a voice channel's.
	//
	// A FOCUS SLOT, not a fixed layout: sprint › game › shared screen › your
	// instrument. A sprint takes the screen and gives it back, a game replaces
	// the workout, a shared screen replaces both, and the instrument is what
	// returns. The player is never overlaid — RMF — so the numbers go below it.
	import NowPlaying from '#lib/channel/NowPlaying.svelte';
	import { rideRoom } from '#lib/channel/ride-room.svelte.ts';
	import RideRoom from '#lib/ride/RideRoom.svelte';
	import CountdownScreen from '#lib/session/CountdownScreen.svelte';
	import CrewStrip from '#lib/session/CrewStrip.svelte';
	import CrewRows from '#lib/session/CrewRows.svelte';
	import { crewOf } from '#lib/session/follow.ts';
	import { bottleFor } from '#lib/roadside.ts';
	import RoadsideDeck from '#lib/channel/RoadsideDeck.svelte';
	import GamePanel from '#lib/session/GamePanel.svelte';
	import RidingSurface from '#lib/session/RidingSurface.svelte';
	import ViewSwitch from '#lib/world/ViewSwitch.svelte';
	import WorldLoading from '#lib/world/WorldLoading.svelte';
	import { createWorldView } from '#lib/world/world-view.svelte.ts';
	import IntervalGraph from '#lib/components/IntervalGraph.svelte';
	import { climbView, landed } from '#lib/ride/climb-view.ts';
	import { NO_GATES } from '#lib/road/gates.ts';
	import { NO_MATES } from '#lib/channel/road-mates.ts';
	import { mapView } from '#lib/ride/map-view.ts';
	import RideNarrator from '#lib/ride/RideNarrator.svelte';
	import { watchClimbCues } from '#lib/ride/climb-cues.svelte.ts';
	import RaceRadio from '#lib/race/RaceRadio.svelte';
	import RideBand from '#lib/session/RideBand.svelte';
	import RideRail from '#lib/session/RideRail.svelte';
	import HrShare from '#lib/channel/HrShare.svelte';
	import ExecutionMeter from '#lib/session/ExecutionMeter.svelte';
	import BiasTrim from '#lib/session/BiasTrim.svelte';
	import MomentCard from '#lib/session/MomentCard.svelte';
	import Skyline from '#lib/ride/Skyline.svelte';
	import { rideContext } from './ride-context';
	import RideControlButton from '#lib/ride/RideControlButton.svelte';
	import { NEEDS_3D, PHOTOS_FULL } from '#lib/ride/ride-controls.ts';
	import { worldPicture } from '#lib/world/picture.svelte.ts';
	import { askCamera, askPhoto } from '#lib/world/ride-view.ts';
	import SessionFlag from '#lib/session/SessionFlag.svelte';
	import TrainerOverview from '#lib/session/TrainerOverview.svelte';
	import SessionControls from '#lib/session/SessionControls.svelte';
	import SprintMoment from '#lib/session/SprintMoment.svelte';
	import Stage from '#lib/channel/Stage.svelte';
	import RemoteOffer from '#lib/ride/RemoteOffer.svelte';
	import SessionNumbers from '#lib/session/SessionNumbers.svelte';
	import { followedRider } from '#lib/channel/followed-rider.ts';
	import TrainingLounge from '#lib/session/TrainingLounge.svelte';
	import { device, deviceWord } from '#lib/device.svelte.ts';
	import { trainerTargetsNote } from '#lib/session/sensor-status.ts';
	import { pictureKey } from '#lib/channel/stage.ts';
	import { useChannel } from '#lib/channel/context.ts';
	import { endGame } from '#lib/session/end-game.ts';
	import { account } from '#lib/account.svelte.ts';
	import { SESSION_COUNTDOWN_SECONDS } from '#lib/workout/ride-state.ts';
	import { ridesTheRoad } from '#lib/workout/block.ts';
	import { serverNow } from '#lib/server-clock.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';

	const channel = useChannel();
	// Another of the rider's screens drives the trainer (#2075). This one
	// keeps the link, the watts and Forget (ADR-0025, amended) and writes no
	// control point, so the trim is disabled and the card gets a place to say
	// why — it is otherwise hidden the moment a trainer is linked, which is
	// exactly the state this is about.
	const targetsNote = $derived(
		trainerTargetsNote(channel.pairing, deviceWord()),
	);
	const total = $derived(channel.shared?.totalSeconds ?? 0);
	const elapsed = $derived(channel.shared?.elapsed ?? 0);

	// A shared SCREEN takes the focus; the jukebox never does — it has one
	// player instance and it lives on the dock (RMF: no auto-advance offscreen).
	const share = $derived(
		channel.onStage && channel.onStage.key !== 'jukebox'
			? channel.onStage
			: null,
	);
	// The podium keeps the focus for a few seconds after the window — the
	// server holds the sprint on the board for 30 s, and the screen used to
	// hold the podium that long too: half a minute back in a block with no
	// watts, no target and no clock (audit 2026-09-09).
	const PODIUM_MS = 8_000;
	let now = $state(serverNow());
	$effect(() => {
		if (!channel.sprint) return;
		const id = setInterval(() => (now = serverNow()), 250);
		return () => clearInterval(id);
	});
	const sprintFocus = $derived(
		!!channel.sprint && now < channel.sprint.endsAtMs + PODIUM_MS,
	);
	// The session's own riders (ADR-0059). Everyone else in the channel is a
	// spectator: on the Lounge's tiles, never in the session's lists.
	const inRide = $derived(channel.riders.filter((r) => r.inSession));
	// Who this screen's bottle goes to, from the roadside (#3022).
	const watched = $derived(bottleFor(channel.riders, channel.focusId));
	// Leaving the ride keeps the page: the rider watches from here, and only
	// their Join puts them back on (#4469).
	const leaveRide = () => channel.control('leave');
	const joinRide = () => channel.control('join');
	// A rider at a bike who is watching: Join is theirs to press. A phone
	// spectates (ADR-0089) and is offered none.
	const mayJoin = $derived(!channel.you.inSession && !device.spectator);
	const inFocus = $derived(
		sprintFocus ? 'sprint' : channel.game ? 'game' : share ? 'media' : 'you',
	);
	// A race's panel names it and holds the coach's End game, and lists nobody
	// until its podium: the crew stays, the race heading its panel (#4210).
	const racing = $derived(!!channel.game?.race);
	const crewShown = $derived(inFocus !== 'game' || racing);
	// Only people actually turning the pedals are ranked. The server scores
	// nothing for a rider with no samples and returns 1 for them, which is
	// right for "before the first hard block" and absurd on a leaderboard:
	// a spectator sitting in the channel reads 100% and beats everyone riding.
	// `riding` is the server's word (#1016) — a coast holds it — so a rider
	// who freewheels for one sample no longer drops off the list and the
	// ranking stops re-sorting under their eyes (#1411).
	const riding = $derived(inRide.filter((r) => r.riding));
	// The world in slot 2, where this device has it on (#3031, ADR-0066): it
	// has the focus when nothing else takes it, holds under a shared screen,
	// and a world that cannot draw, or stops, leaves the slots as they were
	// until the rider asks for 3D again (#3080).
	const world = createWorldView();
	// Its return to 3D (#4423) ends with the ride.
	$effect(() => () => world.dispose());
	// Only on a session that rides a road (ADR-0066, #3663).
	const inWorld = $derived(world.on && !!channel.ridden);
	// The climb card on a session's road (#3645), on either layout.
	const climb = $derived(
		landed(climbView(channel.ridden), channel.ridden?.lands),
	);
	const map = $derived(mapView(channel.ridden));
	// The other racers in a race on the road, on the Skyline and the Map as
	// in the world (#4536); a racer whose screen has gone is left out.
	const racers = $derived(
		(channel.ridden?.racers ?? [])
			.filter((r) => r.name && !r.faded)
			.map((r) => ({ m: r.m, mps: r.mps, label: r.name })),
	);
	// Called only where the trainer rides the grade (#4426): in a workout's
	// ERG block the watts are the work.
	watchClimbCues(() => (ridesTheRoad(channel.block) ? climb : null));
	// A phone rides the solo phone layout (#4233, TARGETS phone-ride): one
	// column of panels, the world a band where this device draws it, and the
	// numbers the FOLLOWED rider's — a phone is a spectator, so whoever was
	// tapped in the crew, else whoever works hardest (#412).
	const phone = $derived(device.narrow);
	const phoneRoad = $derived(phone && !!channel.ridden);
	const followed = $derived(
		phone
			? followedRider(
					channel.riders.filter((r) => r.inSession || r.you),
					channel.focusId,
				)
			: null,
	);
	const rider = $derived(followed ?? channel.you);
	const stats = $derived(channelConnection.current?.recording.live);
	// The sprint carries its own numbers and Watt Golf hides the meter:
	// slots 3 to 5 stand empty while either has the focus.
	// Over the world a sprint is a moment card and your numbers stay (D12).
	const quiet = $derived(
		(inFocus === 'sprint' && !inWorld && !phone) ||
			(inFocus === 'game' && !!channel.game?.meterHidden),
	);
	// On a desk the world rides behind the slots, and the jukebox takes a seat
	// in them (#3668).
	const docked = $derived(
		inWorld && !device.narrow && channel.phase === 'live',
	);
	const inRoom = $derived(rideRoom.on && rideRoom.offered);
	// The horizon's graph is the workout's one picture, its blocks in words,
	// and slot 1 drops its strip (#4159). On a road too (#4426): a workout's
	// horizon is its blocks, your power and your heart, never the road's
	// profile. Flat it gives way to a shared screen, which is the ground then;
	// over the world it is the strip under one. Where a sprint or a hidden
	// meter takes it, slot 1's strip is the picture again.
	const graphed = $derived(
		!quiet &&
			channel.segments.length > 0 &&
			(inFocus !== 'media' || inWorld || phoneRoad),
	);
	// A race or a game has no workout, so slot 1 has no strip of one either.
	const stripped = $derived(!graphed && channel.segments.length > 0);
	// A road with no graph to draw (#4192): a race or a game on a road has no
	// segments, so the Skyline stands in the horizon where the workout's graph
	// would, and slot 1 carries the road line instead of a block.
	const roadHorizon = $derived(
		!inWorld &&
			!phoneRoad &&
			!quiet &&
			inFocus !== 'media' &&
			channel.segments.length === 0 &&
			!!channel.ridden,
	);
	// The count-in over the world: the reveal flies, the digit hangs on the arch's banner (#3087, ADR-0046).
	const countingIn = $derived(inWorld && channel.phase === 'countdown');
	// M and V from a key or a bridged controller (#4236).
	$effect(() => bindViewKeys((k) => !!board.onKey(k)));
</script>

<RideNarrator
	view={channel.ridden}
	watts={channel.you.watts}
	ftp={channel.you.ftp}
	crew={inRide.filter((r) => !r.you)}
	sprintStartsAt={channel.sprint?.startsAtMs ?? null}
/>

<!-- The world, on the desk docked behind the slots and on a phone a band
     in its column (#4218): one RideWorld, whichever layout draws it. -->
{#snippet road()}
	{#await world.load()}
		<WorldLoading />
	{:then { default: RideWorld }}
		{#if channel.ridden}
			<RideWorld
				road={channel.ridden.road}
				metre={() => channel.ridden ?? { m: 0, mps: 0 }}
				bunch={() => channel.ridden?.bunch ?? null}
				mates={() => channel.ridden?.racers ?? NO_MATES}
				loop={channel.ridden.loop}
				gates={() => channel.ridden?.gates ?? NO_GATES}
				watts={channel.you.watts}
				silent={channel.youStale}
				ftp={channel.you.ftp}
				progress={total > 0 ? elapsed / total : null}
				paused={inFocus === 'media'}
				countIn={countingIn
					? {
							left: channel.shared?.countdownRemaining ?? 0,
							total: SESSION_COUNTDOWN_SECONDS,
						}
					: null}
				look={world.look}
				onfail={world.fail}
				onflat={world.flatten}
			/>
		{/if}
	{/await}
{/snippet}

{#if channel.phase === 'lounge'}
	<TrainingLounge {targetsNote} />
{:else if channel.phase === 'countdown' && !inWorld}
	<!-- One count-in for the surface (ADR-0046, #1800): the same screen a solo
	     ride draws, with a rider count instead of what is first up. -->
	<CountdownScreen
		remaining={channel.shared?.countdownRemaining ?? 0}
		title={channel.shared?.workoutName ?? ''}
		note="{inRide.length} rider{inRide.length === 1 ? '' : 's'}"
	>
		{#snippet controls()}
			<!-- The running header's card, ten seconds early (#2594): a rider
			     pulled in by someone else's start pairs during the count-in
			     rather than during the first interval. -->
			<div class="flex flex-wrap items-center justify-center gap-3">
				{#if mayJoin}
					<button onclick={joinRide} class="btn btn-accent btn-lg">
						Join the ride
					</button>
				{/if}
				{#if !channel.trainer || targetsNote}<TrainerOverview compact />{/if}
				<SessionControls />
			</div>
		{/snippet}
	</CountdownScreen>
{:else}
	{#snippet worldControls()}
		<!-- One row in the now bar. -->
		<div class="contents">
			{#if channel.you.inSession && channel.trainer}
				<!-- Easier and Harder, in the bar since the rail holds only numbers. -->
				<BiasTrim
					bias={channel.bias}
					onBias={channel.actuating
						? (step) => channel.nudgeBias(step)
						: undefined}
					hint={targetsNote ? `${targetsNote} — trim them there` : undefined}
				/>
			{/if}
			{#if channel.ridden}
				<ViewSwitch {world} drawn={inWorld} />
				<!-- The ride's controls, as the phone remote draws them (ride-controls.ts). -->
				<RideControlButton
					control="camera"
					onclick={() => askCamera()}
					disabled={!inWorld}
					hint={NEEDS_3D}
				/>
				<RideControlButton
					control="photo"
					onclick={() => askPhoto()}
					disabled={!inWorld || !worldPicture.canTake}
					hint={inWorld ? PHOTOS_FULL : NEEDS_3D}
				/>
			{/if}
			<!-- What the bar has no room for goes under its More (bar-fit.ts). -->
			<RideControlButton
				control="tv"
				onclick={() => channel.openTv()}
				offer="tv"
			/>
			<SessionFlag />
			{#if channel.you.inSession}
				<!-- One short word, so the eyebrow keeps the row (slot 1's 860 px). -->
				<button
					onclick={leaveRide}
					data-ride-control="end"
					class="btn btn-secondary btn-ride"
					aria-label="Leave the ride"
					title="Leave the ride"
				>
					Leave
				</button>
			{:else if mayJoin}
				<button
					onclick={joinRide}
					data-ride-control="end"
					class="btn btn-accent btn-ride"
					aria-label="Join the ride"
					title="Join the ride"
				>
					Join
				</button>
			{/if}
			<!-- The coach's controls last, End last among them in its own box: a
			     destructive action comes last, after a separator (G8, #4235). -->
			<SessionControls compact />
		</div>
	{/snippet}
	{#snippet trainerLine()}
		{#if !channel.trainer || targetsNote}
			<div data-status-line><TrainerOverview compact /></div>
		{/if}
	{/snippet}
	{#snippet strip()}
		<IntervalGraph
			segments={channel.segments}
			{total}
			{elapsed}
			ftp={channel.you.ftp}
			trace={channel.you.trace}
			compact
			marker={false}
		/>
	{/snippet}
	{#snippet nowPlaying()}<NowPlaying />{/snippet}
	{#snippet roomSlot()}<RideRoom />{/snippet}
	{#snippet gamePanel()}
		{#if channel.game}
			<GamePanel
				flat
				game={channel.game}
				roster={channelConnection.current?.live.tick?.roster ?? []}
				canControl={channel.canControl}
				end={() => void endGame(channel)}
				me={account.me?.id}
			>
				{#snippet roadside()}<RoadsideDeck to={watched} />{/snippet}
			</GamePanel>
		{/if}
	{/snippet}
	{#snippet sessionMore()}
		<HrShare ride icon />
		{#if riding.length > 1}
			<!-- The live half of the execution score (#543), alone not a
			     leaderboard (#2635). -->
			<div class="max-h-32 w-64 overflow-y-auto">
				<ExecutionMeter riders={riding} />
			</div>
		{/if}
	{/snippet}
	{#snippet glance()}
		<RideRail
			watts={rider.you && stats?.seconds
				? stats.power3
				: Math.round(rider.watts)}
			stale={rider.you
				? channel.youStale || (phone && channel.youUnmeasured)
				: rider.stale}
			target={rider.target}
			ftp={rider.ftp}
			kg={rider.kg}
			stats={rider.you ? stats : undefined}
			block={channel.block}
			road={rider.you
				? (channel.block?.road ?? channel.roadReadout ?? undefined)
				: undefined}
			speedKph={rider.you && channel.ridden
				? channel.ridden.mps * 3.6
				: undefined}
			cadence={rider.cadence}
			hr={rider.hr}
			{elapsed}
			title={channel.shared?.workoutName ?? ''}
			more={rider.you && channel.you.inSession ? sessionMore : undefined}
			status={trainerLine}
			strip={stripped ? strip : undefined}
		>
			{#if !rider.you}<span class="text-muted">
					following {rider.name}
				</span>{/if}{#if channel.race}<RaceRadio race={channel.race} />{/if}
		</RideRail>
	{/snippet}
	{#snippet moment()}
		{#if channel.sprint}<MomentCard
				sprint={channel.sprint}
				roster={inRide}
			/>{/if}
	{/snippet}
	{#snippet digit()}
		<!-- A count to the start, not a reading: ink, no glow (G2). -->
		<p class="sr-only" role="status">
			Starting {channel.shared?.workoutName ?? 'the session'} in a moment
		</p>
		<span
			aria-hidden="true"
			data-testid="count-in"
			class="font-display text-ink text-[9rem] leading-none font-bold tabular-nums"
		>
			{channel.shared?.countdownRemaining}
		</span>
	{/snippet}
	{#snippet roadMapView()}{#if map}<RoadMap
				view={map}
				mates={racers}
			/>{/if}{/snippet}
	<RidingSurface
		roadMap={map ? roadMapView : undefined}
		class="h-full"
		world={inWorld && !inRoom ? road : undefined}
		room={inRoom ? roomSlot : undefined}
		stage={inFocus === 'media'}
		moment={inWorld && inFocus === 'sprint' ? moment : undefined}
		centre={countingIn ? digit : undefined}
		dockIn={countingIn}
		seat={docked && !inRoom ? nowPlaying : undefined}
		bar={worldControls}
		rail={quiet ? undefined : glance}
	>
		{#snippet header()}
			<!-- A game that hides the meter keeps the band, without the rail. -->
			{#if quiet}
				<RideBand
					block={channel.block}
					road={channel.roadReadout ?? undefined}
					{elapsed}
					{total}
					title={channel.shared?.workoutName ?? ''}
					context={rideContext(
						'Session',
						channel.shared?.workoutName ?? '',
						inRide.length,
					)}
					drives={!!channel.trainer && channel.actuating}
					status={trainerLine}
					strip={stripped ? strip : undefined}
				/>
				{#if channel.race}
					<div class="px-4 pb-3">
						<RaceRadio race={channel.race} />
					</div>
				{/if}
			{/if}
		{/snippet}

		{#snippet focus()}
			{#if phone && inFocus === 'sprint'}
				<!-- A sprint on a phone is its moment card, the head under it
				     keeping the one watts figure (D12), as a solo phone ride's. -->
				{@render moment()}
			{:else if inFocus === 'sprint' && channel.sprint && !inWorld}
				<!-- Wide enough for a name beside its bar and two numbers. -->
				<section class="min-h-0 w-[26rem] max-w-full px-6 py-4">
					<SprintMoment
						sprint={channel.sprint}
						myWatts={channel.you.watts}
						roster={inRide}
					/>
				</section>
			{:else if inFocus === 'game' && !racing}
				<section
					class="min-h-0 overflow-y-auto {inWorld ? 'px-4 py-3' : 'px-4'}"
				>
					{@render gamePanel()}
				</section>
			{:else if inFocus === 'media' && share}
				<section class="grid min-h-0 place-items-center px-6">
					<Stage
						sources={channel.stageSources}
						activeKey={share.key}
						trackKey={pictureKey(share)}
						onPick={(key) => channel.pickStage(key)}
						attach={(node) => channel.attachStage(node, share.key)}
					/>
				</section>
			{:else if phone && !channel.you.inSession}
				<!-- A phone beside the bike is the roadside (#3022), and says
				     once why there is nothing to pair (ux.md: teach). -->
				<section class="p-4">
					<RoadsideDeck to={watched} />
					{#if device.spectator}
						<p class="text-muted mt-3 text-2xl leading-7">
							Spectating. Your cheers land in the voice channel.
						</p>
					{/if}
				</section>
			{/if}
		{/snippet}

		{#snippet numbers()}
			{#if !quiet}
				<SessionNumbers
					{rider}
					{phone}
					{climb}
					{map}
					{riding}
					meter={!phone &&
						inFocus !== 'media' &&
						inFocus !== 'game' &&
						!inWorld}
					{targetsNote}
				/>
			{/if}
		{/snippet}

		{#snippet crew()}
			{#if racing}
				<!-- The race heads its crew's panel, as v3-race's groups (#4210). -->
				<div class="px-4">{@render gamePanel()}</div>
			{/if}
			{#if phone && crewShown}
				<!-- A phone's crew is the rows (no watts figure beside the head's,
				     G2/G4), and a tap follows a rider, a second tap lets go (#1627). -->
				<div class="py-2">
					<CrewRows
						riders={inRide}
						offsets={channel.ridden?.bunch?.offsets}
						followedId={followed?.id ?? null}
						onFollow={(id) =>
							channel.setFocus(id === channel.focusId ? null : id)}
					/>
					<RemoteOffer class="mt-2" />
				</div>
			{:else if inWorld && crewShown}
				<!-- Beside the road the crew stays under the seat, a sprint's card
				     included (the box table): rows at the riding floor. -->
				<div class="py-2">
					<CrewRows riders={inRide} offsets={channel.ridden?.bunch?.offsets} />
				</div>
			{:else if !quiet && crewShown}
				<!-- The crew. A group-training surface that shows only your own
			     numbers is a solo app with a chat window attached. A game's panel
			     already lists everyone; a second list of the same people is what
			     the sprint branch refuses too. -->
				<!-- The panel's own 12 px in, as the numbers beside it (#4159). -->
				<div class="p-4">
					<CrewStrip riders={crewOf(inRide, false)} pad="" />
				</div>
			{/if}
		{/snippet}

		{#snippet horizon()}
			{#if graphed}
				{@const media = inFocus === 'media'}
				<!-- The horizon: the session is the ground the numbers stand on,
			     not another card. A workout's horizon is its graph on a road
			     too (#4426), over the world the band along the bottom, under a
			     shared screen the strip; flat it gives way to the player — two
			     grounds is one too many — and a game's session has no timeline
			     to draw (#2597). -->
				<div
					class={inWorld
						? 'h-full'
						: `relative ${phoneRoad ? 'min-h-40' : 'min-h-28'} flex-1`}
				>
					<div class={inWorld ? 'h-full' : 'absolute inset-0'}>
						<IntervalGraph
							ride
							compact={media}
							words={media || (phone && crewShown)
								? undefined
								: { bias: channel.bias }}
							marker={!channel.youStale}
							segments={channel.segments}
							{total}
							{elapsed}
							ftp={channel.you.ftp}
							lthr={channelConnection.current?.profile.current.lthr}
							trace={channel.you.trace}
						/>
					</div>
				</div>
			{:else if inWorld && channel.ridden}
				<!-- With no workout to draw, the horizon is the road ahead
				     (ADR-0046 as amended, #3641). -->
				<div class="h-full">
					<Skyline
						road={channel.ridden.road}
						watts={channel.you.watts}
						ftp={channel.you.ftp}
						m={channel.ridden.m}
						mps={channel.ridden.mps}
						mates={racers}
						strip={inFocus === 'media'}
					/>
				</div>
			{:else if phoneRoad && channel.ridden}
				<!-- A phone on a road: the Skyline full width (TARGETS phone-ride-road 4). -->
				<div class="relative min-h-40 flex-1">
					<div class="absolute inset-0">
						<Skyline
							road={channel.ridden.road}
							mates={racers}
							watts={channel.you.watts}
							ftp={channel.you.ftp}
							m={channel.ridden.m}
							mps={channel.ridden.mps}
						/>
					</div>
				</div>
			{:else if roadHorizon && channel.ridden}
				<!-- A block-less road session — a race or a game on a road — has
				     no graph to draw, so the Skyline is the horizon of every ride
				     on a road (#4192). -->
				<div class="relative min-h-40 flex-1">
					<div class="absolute inset-0">
						<Skyline
							road={channel.ridden.road}
							mates={racers}
							watts={channel.you.watts}
							ftp={channel.you.ftp}
							m={channel.ridden.m}
							mps={channel.ridden.mps}
						/>
					</div>
				</div>
			{/if}
		{/snippet}
	</RidingSurface>
{/if}
