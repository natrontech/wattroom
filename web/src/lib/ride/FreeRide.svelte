<script lang="ts">
	// The free ride (ADR-0059): the channel's riding surface with no workout
	// and no session — you set the watts or the grade, stay in the call, and
	// End ride saves it like any ride. ADR-0046's one surface: the riding
	// surface a road free ride draws (FreeRiding, #3669), with the rider's
	// own control where the workout's transport would be.
	import { onDestroy, onMount, untrack } from 'svelte';
	import { useChannel } from '#lib/channel/context.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { channelRide } from '#lib/ride/channel-ride.svelte.ts';
	import { joinSessionPath, ridePath } from '#lib/channel/address.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import { liveSessionId } from '#lib/channel/tick-session.ts';
	import Banner from '#lib/components/Banner.svelte';
	import HrShare from '#lib/channel/HrShare.svelte';
	import SessionControls from '#lib/session/SessionControls.svelte';
	import TrainerOverview from '#lib/session/TrainerOverview.svelte';
	import { trainerTargetsNote } from '#lib/session/sensor-status.ts';
	import { device, deviceWord } from '#lib/device.svelte.ts';
	import { createRideFlags } from '#lib/ride/flags.svelte.ts';
	import FreeRiding from '#lib/ride/FreeRiding.svelte';
	import FreeRideTv from '#lib/ride/FreeRideTv.svelte';
	import { freeRideLabel, notSavedLine } from '#lib/ride/free-ride.svelte.ts';
	import { gearsEnabled } from '#lib/ride/gears-enabled.ts';
	import { createGhostSplit } from '#lib/ride/ghost-split.svelte.ts';
	import RemoteOffer from '#lib/ride/RemoteOffer.svelte';
	import RoadPick from '#lib/ride/RoadPick.svelte';
	import { createRoadMates, rideWith } from '#lib/channel/road-mates.ts';
	import Radio from '@lucide/svelte/icons/radio';
	import ChartColumn from '@lucide/svelte/icons/chart-column';

	const channel = useChannel();
	const conn = $derived(channelConnection.current);
	const free = $derived(conn?.freeRide);
	onMount(() => channelConnection.current?.freeRide.arm());

	const targetsNote = $derived(
		trainerTargetsNote(channel.pairing, deviceWord()),
	);
	// A session beside you (ADR-0059): it leaves your trainer alone until you
	// join, and joining saves this ride first.
	// Riding together is a free ride inside a session (docs/SESSIONS.md):
	// nothing here hands the trainer over.
	const session = $derived(
		channel.phase !== 'lounge' && !conn?.live.tick?.state.together
			? liveSessionId(conn?.live.tick?.state)
			: undefined,
	);
	// The crew's own session (docs/SESSIONS.md), when none runs here: the
	// way in from the call, which joining keeps.
	const crewSession = $derived(
		session || !channel.address.channel
			? undefined
			: crewLive.crews.find((c) => c.id === channel.address.crew)
					?.sessions?.[0],
	);
	// Riding the session instead: the trainer follows it, so the controls
	// here would set nothing.
	const riding = $derived(!!session && channel.you.inSession);
	// A phone while another of the rider's screens has the trainer or the
	// voice: RemoteOffer draws its buttons (#4816).
	const remote = $derived.by(() => {
		const elsewhere = conn?.live.pairing.elsewhere;
		return device.narrow && !!(elsewhere?.trainer || elsewhere?.voice);
	});
	// A card stands over the riding surface: the remote, a session to join, or
	// a ride that failed to save. The surface bleeds to the page's edges, and over
	// its top one too only when nothing stands there: bled up under a card, it
	// covered the card's bottom edge (#4561).
	const above = $derived(
		remote || !!conn?.ownRide.error || riding || !!session || !!crewSession,
	);
	// Your ghost on your own road, raced alone — never in a session (#3615,
	// ADR-0068), and only from the road's start: never after riding in at a
	// mate's metre (#3117).
	const ghost = createGhostSplit(() =>
		riding || (free?.road?.from ?? 0) > 0 ? null : free,
	);
	// Channel-mates free-riding your road (#3117): the hub puts them on it.
	const roadMates = createRoadMates();
	const mates = $derived(
		free?.road
			? roadMates(conn?.live.tick, channel.riders, channel.you.id)
			: [],
	);

	// The ⚑ as a workout ride has it (#3894): the channel's own recorder
	// ticks from pairing on, so the ride only marks where it began; flags go
	// out when the page does, or when the ride ends.
	const flags = createRideFlags(channel.address.training, channel.recorder);
	let tv = $state(false);
	let began = untrack(() => !!free?.recording);
	$effect(() => {
		const recording = !!free?.recording;
		untrack(() => {
			if (recording && !began) {
				began = true;
				flags.riding(channel.trainerName || 'none', freeRideLabel(free?.road));
			} else if (!recording && began) {
				began = false;
				tv = false;
				flags.flush();
			}
		});
	});
	// Walking away from an End still open saves it now (UX-07), flags after.
	onDestroy(() => {
		channelRide.current?.settleEnd();
		flags.flush();
	});
</script>

{#snippet controls()}
	<!-- "Ride with <name>" (#3117): one jump to a channel-mate's metre on
	     your road, their way, then ride freely. -->
	{#each mates as mate (mate.id)}
		{@const jump = mate.name ? rideWith(mate, free) : null}
		{#if jump}
			<button
				onclick={jump}
				data-ride-control="ride-with"
				class="btn btn-secondary btn-ride"
			>
				Ride with {mate.name}
			</button>
		{/if}
	{/each}
	<SessionControls compact />
	<!-- Your own workout, beside anything running here (#2329): the same
	     picker, the ride-alone lifecycle. It needs the trainer to hold
	     its targets, so without one it says so rather than failing. -->
	{#if !riding && channel.trainer}
		<!-- Appears with the trainer, which holds its targets; until then the
		     setup below is the one thing to do. -->
		<button
			onclick={() => channel.openPicker('ride')}
			aria-label="Ride a workout"
			title="Ride a workout"
			data-ride-control="workout"
			class="btn btn-secondary btn-ride"
		>
			<ChartColumn size={18} /><span class="max-2xl:hidden">
				Ride a workout
			</span>
		</button>
	{/if}
{/snippet}

{#snippet setup()}
	<div class="flex flex-col gap-3 p-4">
		{#if !channel.trainer || targetsNote}<TrainerOverview compact />{/if}
		{#if free}
			<RoadPick {free} />
		{/if}
		{#if free?.armed}
			<!-- Armed, not yet ridden: one line on what happens — the setup is not
			     the ride yet. -->
			<p class="text-muted text-2xl leading-6">
				Pedal to start. It records while you ride and saves when you press End
				ride — you stay in the call the whole time.
			</p>
		{:else if free && !free.saving}
			<!-- Ended: pedalling on is no second ride until the rider says so. -->
			<button
				onclick={() => free?.arm()}
				class="btn btn-primary btn-ride min-h-[44px] self-start"
			>
				Ride again
			</button>
		{/if}
	</div>
{/snippet}

{#snippet foot()}
	<!-- A free ride shows the call your numbers (ADR-0059), heart rate
	     included, so it says so under them (ADR-0008, #2804). -->
	<HrShare ride class="px-4 pb-3" />
{/snippet}

<svelte:window
	onkeydown={(e) => e.key === 'Escape' && (tv = false)}
	onpagehide={() => {
		channelRide.current?.settleEnd();
		flags.flush(true);
	}}
/>

<div class="page flex h-full min-h-0 flex-col gap-6 overflow-y-auto">
	{#if conn?.ownRide.error}
		<Banner tone="error">{conn.ownRide.error}</Banner>
	{/if}
	<!-- Always mounted: an open remote comes back after a short drop. -->
	<RemoteOffer class="shrink-0" />

	{#if riding}
		<!-- In the session already: its screen is where the ride is, and the
		     trainer follows it rather than anything set here. -->
		<div
			class="border-muted/20 flex flex-wrap items-center gap-3 rounded-lg border p-3"
		>
			<p class="text-sm">
				You're riding <strong>
					{channel.shared?.workoutName || 'the session'}
				</strong> here. Leave the ride on its screen to free-ride instead.
			</p>
			<div class="ml-auto flex flex-wrap items-center gap-2">
				<SessionControls compact />
				<a
					href={ridePath(channel.address, session)}
					class="btn btn-accent btn-ride"
				>
					<Radio size={15} /> Go to the ride
				</a>
			</div>
		</div>
	{:else if session}
		<div
			class="border-muted/20 flex flex-wrap items-center gap-3 rounded-lg border p-3"
		>
			<p class="text-sm">
				{channel.shared?.coachName || 'Someone'} is running
				<strong>{channel.shared?.workoutName || 'a session'}</strong> here. It leaves
				your trainer alone; joining saves this ride first.
			</p>
			<a
				href={ridePath(channel.address, session)}
				class="btn btn-accent btn-ride ml-auto"
			>
				<Radio size={15} /> Join the ride
			</a>
		</div>
	{:else if crewSession}
		<div
			class="border-muted/20 flex flex-wrap items-center gap-3 rounded-lg border p-3"
		>
			<p class="text-sm">
				{crewSession.coachName || 'Someone'} is running
				<strong>{crewSession.workout}</strong> for the crew. Joining keeps your call
				and your trainer, and saves this ride first.
			</p>
			<a
				href={joinSessionPath(channel.address.crew, crewSession.id)}
				class="btn btn-accent btn-ride ml-auto"
			>
				<Radio size={15} /> Join the ride
			</a>
		</div>
	{/if}

	{#if !riding && free && conn}
		<FreeRiding
			{free}
			watts={channel.you.watts}
			cadence={channel.you.cadence}
			hr={channel.you.hr}
			kg={channel.you.kg}
			lthr={conn.profile.current.lthr}
			ftp={channel.you.ftp}
			stale={channel.youStale}
			idle={channel.youUnmeasured}
			gear={gearsEnabled() ? conn.ride.gear : undefined}
			shift={conn.shift}
			shiftOff={conn.ride.shiftOff}
			cassette={!conn.profile.current.singleSpeed}
			{ghost}
			onend={free.recording && !channelRide.current?.closing
				? () => channelRide.current?.endFree()
				: undefined}
			ending={free.saving}
			{controls}
			{setup}
			{foot}
			onflag={() => flags.recorder.flag()}
			ontv={() => (tv = true)}
			worldClass={above
				? '-mx-4 -mb-6 sm:-mx-8 sm:-mb-8'
				: '-mx-4 -my-6 sm:-mx-8 sm:-my-8'}
			mates={() => mates}
			together={conn.live.tick?.state.together
				? (conn.live.tick.everestTogether ?? 0)
				: undefined}
		/>
		{#if tv}
			<FreeRideTv
				{free}
				rider={channel.you}
				ftp={channel.you.ftp}
				placeName={freeRideLabel(free.road)}
				onExit={() => (tv = false)}
			/>
		{/if}

		{#if ghost.newBest && !free.recording}
			<!-- Your best beaten, end to end (#3246): a record, so the neon ramp (G2). -->
			<p
				data-testid="new-best"
				class="font-display text-neon text-lg font-bold"
			>
				{ghost.newBest}
			</p>
		{/if}
		{#if channelRide.current?.closing}
			<!-- End's undo window (UX-07): the toast holds Undo, the save waits. -->
			<p class="text-muted text-sm" role="status">
				Saving it in a few seconds.
			</p>
		{:else if free.saving}
			<p class="text-muted text-sm" role="status">Saving your free ride…</p>
		{:else if free.outcome && 'saved' in free.outcome}
			<p class="text-sm" role="status">
				Saved. <a href="/history/{free.outcome.saved.id}" class="underline">
					See it in your history
				</a> — and on Strava, if you connected it.
			</p>
		{:else if free.outcome && 'failure' in free.outcome}
			{@const { failure, kept } = free.outcome}
			<div class="flex flex-wrap items-center gap-3" role="alert">
				<p class="text-danger text-sm">
					It did not save — {failure.message}
					{notSavedLine(failure, kept)}
				</p>
				{#if !failure.final}
					<button onclick={() => void free.retry()} class="btn btn-secondary">
						Try again
					</button>
				{/if}
			</div>
		{:else if free.outcome && 'short' in free.outcome}
			<p class="text-muted text-sm" role="status">
				Under a minute — nothing to save.
			</p>
		{/if}
	{/if}
</div>
