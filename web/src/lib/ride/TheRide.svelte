<script lang="ts">
	/**
	 * The app's ride alone, drawn (ADR-0093): a workout's riding screen, its
	 * TV and its summary, the ramp test, or a free ride on a road, wherever
	 * the rider opens it. /ride and /ramp draw it, and so does a voice
	 * channel's Training page while it runs. The ride is `theRide`'s;
	 * this view only reads it. A voice channel's ride is drawn by its
	 * Training page (`channel`); anywhere else this sends the rider there.
	 */
	import { mapView } from '#lib/ride/map-view.ts';
	import { onDestroy, type Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { apiBlob } from '#lib/api.ts';
	import { fitRows } from '#lib/ride/recovered.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import Banner from '#lib/components/Banner.svelte';
	import { createProfileStore } from '#lib/profile.svelte.ts';
	import { cardLabel } from '#lib/ride/card.ts';
	import RideCardChooser from '#lib/ride/RideCardChooser.svelte';
	import RampRiding from '#lib/ride/RampRiding.svelte';
	import RideFlags from '#lib/ride/RideFlags.svelte';
	import RideStatus from '#lib/ride/RideStatus.svelte';
	import RidingScreen from '#lib/ride/RidingScreen.svelte';
	import RoadRiding from '#lib/ride/RoadRiding.svelte';
	import SessionSummary from '#lib/ride/SessionSummary.svelte';
	import { theRide } from '#lib/ride/the-ride.svelte.ts';
	import WorldPicture from '#lib/ride/WorldPicture.svelte';
	import TvOverlay from '#lib/session/TvOverlay.svelte';
	import GamePanel from '#lib/session/GamePanel.svelte';
	import { createGameSounds } from '#lib/session/session-sounds.svelte.ts';
	import { account } from '#lib/account.svelte.ts';
	import { shareFile } from '#lib/share.ts';
	import { describeBlock } from '#lib/workout/block.ts';
	import { customWorkouts } from '#lib/workout/custom.svelte.ts';
	import { skylineOf } from '#lib/workout/road-workout.ts';
	import { isOpenRoad } from '#lib/workout/ridden.ts';
	import { buildShelf } from '#lib/workout/shelf.ts';

	let {
		doneHref = '/home',
		channel,
	}: {
		/** Where Done goes. */
		doneHref?: string;
		/** The voice channel's own ride, drawn inside its shell (#4259). */
		channel?: Snippet;
	} = $props();

	const profile = createProfileStore();
	const ftp = $derived(profile.current.ftp);
	const custom = customWorkouts();
	const shelf = $derived(buildShelf(custom.all, account.me?.lthr));
	const flags = theRide.flags;

	const session = $derived(theRide.session);
	// A game alone (#4539): its panel in the ride's focus, its cues heard as
	// a session's game's are.
	const game = $derived(theRide.game);
	const me = $derived(account.me?.id);
	createGameSounds({ game: () => game?.state, me: () => me });
	const signalLost = $derived(theRide.signalLost);
	const noCrashSafety = $derived(theRide.noCrashSafety);
	let tv = $state(false);
	let downloading = $state(false);
	let choosingCard = $state(false);
	let error = $state<string | null>(null);

	// A save that answers with no page drawing the ride lands as a toast (#1544).
	$effect(() => (theRide.held ? theRide.showing() : undefined));
	// The device has one ride (ADR-0093): the channel's is drawn on its
	// Training page, so /ride and /ramp open that rather than a second Start.
	$effect(() => {
		const training = channelConnection.current?.address.training;
		if (!channel && !theRide.held && theRide.channel?.riding && training)
			void goto(training, { replace: true });
	});
	// Leaving the riding screen never ends the ride (ADR-0093). A summary the
	// rider walked away from is done with, so the next one opens on the setup.
	onDestroy(() => theRide.dismiss());

	// The road for the TV's horizon (#3641): a free ride's. A workout's TV
	// horizon is its graph, on a road too, as the riding screen's is (#4426).
	const onRoad = $derived(
		session ? skylineOf(session.road, session.segments, ftp) : null,
	);
	const tvSkyline = $derived(
		session && isOpenRoad(session.workout) ? onRoad : null,
	);

	// The block, derived once for both screens that draw it: the riding
	// surface and the TV (ADR-0046).
	const block = $derived(
		session && session.segments.length > 0
			? describeBlock(
					session.info,
					session.segments,
					session.workout,
					ftp,
					session.trace,
					// On a route whose blocks run by the clock the road is only
					// shown (ADR-0062's scenery); a road that pins them is ridden
					// in ERG to its metres, the chip as ever (#3485).
					session.road && !session.road.pinned
						? { kind: 'scenery' }
						: { kind: 'erg' },
					session.road?.readout,
				)
			: null,
	);
	// No workout, the road on: the TV draws a free ride's, no block (#4277).
	const tvBlock = $derived(
		session && isOpenRoad(session.workout) ? null : block,
	);

	/**
	 * You, in the shape the TV renders (#1632). A session's TV takes a roster
	 * and a solo ride is a roster of one: one TV screen, the tiles simply
	 * absent when nobody else is riding.
	 */
	const tvRider = $derived({
		id: 'you',
		name: 'You',
		ftp,
		kg: profile.current.kg,
		you: true,
		coach: false,
		cameraOn: false,
		muted: false,
		speaking: false,
		hue: 0,
		watts: session?.sample?.watts ?? 0,
		cadence: session?.sample?.cadence ?? 0,
		hr: session?.sample?.heartRate ?? 0,
		// The tile greys out when the trainer goes quiet, the way a session's
		// does (#2156): a hard-coded false drew a confident 0 W through a dropout.
		stale: signalLost,
		target: session?.target ?? 0,
		trace: session?.trace ?? [],
	});

	/** The server owns .fit encoding (muktihari/fit is Go); the client owns the ride. */
	async function downloadFit() {
		if (!session) return;
		downloading = true;
		error = null;
		try {
			const res = await apiBlob('/api/rides/export', {
				method: 'POST',
				json: {
					startedAt: session.startedAt.toISOString(),
					// The fields a .fit row is made of, named rather than the whole
					// recording: the encoder's decoder disallows unknown fields, so
					// anything else the recording grows (the bias added for #1530
					// was the first) refuses the export outright.
					samples: fitRows(session.recording),
				},
			});
			if (!res.ok) throw new Error(res.error.message);
			await shareFile(res.data.blob, res.data.filename ?? 'ride.fit');
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			downloading = false;
		}
	}
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (tv = false)} />

{#if theRide.road}
	<RoadRiding route={theRide.road.route} {doneHref} />
{:else if theRide.ramp}
	<!-- The ramp test draws its own steps and its own result (#1799). -->
	<RampRiding />
{:else if session && session.state !== 'done'}
	<!-- The count-in is the ride's own screen (ADR-0046, #1800): flat, the
	     one digit; over the world, the slots already in place (#3668). -->
	<!-- Under the TV the riding screen keeps running, unseen and unread: the
	     TV is then the one home of every number (D17, #3677). -->
	<div class="contents {tv ? 'invisible' : ''}" inert={tv}>
		<RidingScreen
			countIn={session.state === 'countdown'
				? {
						remaining: session.countdownRemaining,
						cancel: theRide.cancelCountdown,
					}
				: undefined}
			{session}
			{block}
			workout={session.workout}
			{ftp}
			kg={profile.current.kg}
			lthr={profile.current.lthr}
			watts={session.sample?.watts ?? 0}
			target={session.target}
			{signalLost}
			{noCrashSafety}
			onFlag={() => flags.recorder.flag()}
			onTv={() => (tv = true)}
			shelf={game ? undefined : shelf}
			onChangeWorkout={game ? undefined : theRide.changeWorkout}
			game={game ? gamePanel : undefined}
			quiet={!!game?.state?.meterHidden}
		/>
	</div>

	{#snippet gamePanel()}
		{#if game?.lost}
			<!-- Persistent status, never a toast (errors.md): the score is gone,
			     the ride is not. -->
			<div class="py-4" role="status">
				<p class="text-sm font-medium">
					The game was lost with the connection.
				</p>
				<p class="text-muted mt-1 text-sm">
					Your ride goes on and is saved as a free ride.
				</p>
				<button
					onclick={theRide.endGame}
					class="btn btn-secondary mt-3 min-h-11"
				>
					Close the game
				</button>
			</div>
		{:else if game?.state}
			<GamePanel
				flat
				game={game.state}
				roster={me ? [{ id: me, name: 'You' }] : []}
				{me}
				canControl
				end={theRide.endGame}
			/>
		{:else if game}
			<p class="text-muted py-4 text-sm" role="status">Starting the game…</p>
		{/if}
	{/snippet}

	{#if tv}
		<!-- A session's TV, riding alone (#1632, ADR-0046): the same screen at
		     3 m, with the roster column absent because there is nobody in it. -->
		<!-- A snippet is a function, so the `session &&` above does not narrow
		     inside it (#2156). -->
		{@const ride = session}
		<TvOverlay
			stats={session.live}
			skyline={tvSkyline}
			road={session.road?.readout}
			map={mapView(
				onRoad,
				session.road
					? { id: session.road.routeId, cut: session.road.cut }
					: undefined,
			)}
			lthr={profile.current.lthr}
			riders={[tvRider]}
			segments={session.segments}
			total={session.total}
			elapsed={session.elapsed}
			block={tvBlock}
			placeName={session.workout.name}
			workoutName={tvBlock?.label ?? ''}
			sprint={session.sprint}
			live
			onExit={() => (tv = false)}
		>
			<!-- Ride-critical status on the TV, the way a session's TV has had
			     it since #1665 (errors.md: persistent status, never a toast),
			     with the one big "Pair the trainer again" button (#2156). -->
			{#snippet status()}
				<RideStatus session={ride} {signalLost} {noCrashSafety} />
			{/snippet}
		</TvOverlay>
	{/if}
{:else if session}
	<!-- The ride is over: the summary IS the screen, with no dead HUD glowing
	     zeros behind it (#126). -->
	<div>
		<SessionSummary
			title={session.ridden.name}
			unsaved={theRide.saveStatus !== null && !theRide.savedId}
			savedXp={theRide.savedXp}
			batzen={theRide.savedBatzen}
			samples={session.recording}
			{ftp}
			execution={session.scored ? session.execution : undefined}
			stats={session.live}
		>
			{#snippet actions()}
				<!-- The end links forward (#1331): the ride's own page first, the
				     export and the next workout after it, Done last. -->
				{#if theRide.savedId}
					<a href="/history/{theRide.savedId}" class="btn btn-secondary">
						See your ride
					</a>
				{:else if theRide.saving}
					<!-- The row keeps its shape while the save is in flight: the
					     button under the thumb never changes role (#1544). -->
					<button disabled class="btn btn-secondary">Saving…</button>
				{/if}
				<button
					onclick={downloadFit}
					disabled={downloading || !session?.recording.length}
					data-testid="download-fit"
					class="btn btn-secondary"
				>
					{downloading ? 'Preparing…' : 'Export .fit'}
				</button>
				<!-- The picture of the ride that just ended (#2112), offered where
				     the rider is standing: Strava's API takes the activity and never
				     a photo for it. Needs the saved ride, since the server draws it
				     from the row. -->
				{#if theRide.savedId}
					<button
						onclick={() => (choosingCard = true)}
						data-testid="download-card"
						class="btn btn-secondary"
					>
						{cardLabel({})}
					</button>
					{#if choosingCard}
						<RideCardChooser
							rideId={theRide.savedId}
							label={cardLabel({})}
							onclose={() => (choosingCard = false)}
						/>
					{/if}
				{/if}
				<WorldPicture rideId={theRide.savedId} />
				{#if theRide.next}
					<a
						href={theRide.next.href}
						data-sveltekit-reload
						class="btn btn-secondary"
					>
						{theRide.next.label}
					</a>
				{/if}
				<a href="/workouts" class="btn btn-secondary">Pick another workout</a>
				<a href={doneHref} class="btn btn-primary">Done</a>
			{/snippet}
			{#snippet status()}
				{#if theRide.saveStatus}
					<Banner tone="warn">
						{theRide.saveStatus}
						{#snippet action()}
							{#if theRide.retrySave}
								<button onclick={theRide.retrySave} class="btn btn-secondary">
									Try again
								</button>
							{/if}
						{/snippet}
					</Banner>
				{/if}
				{#if error}
					<div class="mt-2"><Banner tone="error">{error}</Banner></div>
				{/if}
				<RideFlags {flags} />
			{/snippet}
		</SessionSummary>
	</div>
{:else if channel}
	{@render channel()}
{/if}
