<script lang="ts">
	/**
	 * The ramp test under way, drawn (ADR-0093): its count-in, its riding
	 * surface, its TV and its result. The test is `theRide`'s; this view only
	 * reads it, so the rider can leave it for the crew and come back to it on
	 * /ramp or /ride.
	 */
	import { goto } from '$app/navigation';
	import Banner from '#lib/components/Banner.svelte';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import IntervalGraph from '#lib/components/IntervalGraph.svelte';
	import { formatClock } from '#lib/format.ts';
	import { createProfileStore } from '#lib/profile.svelte.ts';
	import { askToStopRamp } from '#lib/ride/end-ride.ts';
	import FlagButton from '#lib/ride/FlagButton.svelte';
	import { FLAG_NOTICE_MS, FLAG_SAID } from '#lib/ride/flag.ts';
	import RampResult from '#lib/ride/RampResult.svelte';
	import RideControlButton from '#lib/ride/RideControlButton.svelte';
	import { END_ARMED_MS, END_BUTTON } from '#lib/ride/ride-controls.ts';
	import { rideOffers } from '#lib/ride/ride-offers.svelte.ts';
	import RideFlags from '#lib/ride/RideFlags.svelte';
	import RideStatus from '#lib/ride/RideStatus.svelte';
	import { theRide } from '#lib/ride/the-ride.svelte.ts';
	import BiasTrim from '#lib/session/BiasTrim.svelte';
	import CountdownScreen from '#lib/session/CountdownScreen.svelte';
	import RideRail from '#lib/session/RideRail.svelte';
	import RidingSurface from '#lib/session/RidingSurface.svelte';
	import TvOverlay from '#lib/session/TvOverlay.svelte';
	import { describeBlock } from '#lib/workout/block.ts';
	import { RAMP, rampUsable } from '#lib/workout/ramp.ts';

	const profile = createProfileStore();
	const flags = theRide.flags;
	const session = $derived(theRide.session);
	const ramp = $derived(theRide.ramp);
	const done = $derived(!!ramp?.done);
	const signalLost = $derived(theRide.signalLost);
	const noCrashSafety = $derived(theRide.noCrashSafety);

	// The ⚑ and the TV, as /ride has them (#1799, ADR-0046): a ramp that goes
	// wrong is exactly what the flag exists to report.
	let tv = $state(false);
	let flagNotice = $state(false);
	function flag() {
		flags.recorder.flag();
		flagNotice = true;
		setTimeout(() => (flagNotice = false), FLAG_NOTICE_MS);
	}

	// "Test again" used to be a link to this page, which a same-route
	// navigation leaves exactly as it was (#1797). The finished test is let
	// go, and /ramp opens on its setup with the trainer back in the grid.
	function restart() {
		// From the cool-down (#4558), Test again ends this ride first.
		if (session && session.state !== 'done') session.stop();
		theRide.dismiss();
		void goto('/ramp');
	}

	// The ramp part's clock: the cool-down after it is never a step (#4558).
	const rampElapsed = $derived(ramp?.elapsed ?? session?.elapsed ?? 0);
	const usable = $derived(rampUsable(rampElapsed));
	const stepsDone = $derived(
		Math.min(
			RAMP.steps,
			Math.max(
				0,
				Math.floor((rampElapsed - RAMP.warmupSeconds) / RAMP.stepSeconds),
			),
		),
	);
	// Test over, ride not (#4558): the trainer eases the rider down while the
	// result is read. End ride, or the cool-down running out, ends it.
	const cooling = $derived(done && session?.state !== 'done');
	// The same block every other ride reads (ADR-0046). The ramp counts its own
	// steps, because the warm-up is segment one and "step 1" must not name it;
	// everything else in the block — the next step's ABSOLUTE watts above all —
	// falls out of the shared view model.
	const place = $derived(
		(session?.elapsed ?? 0) < RAMP.warmupSeconds
			? 'Warm-up'
			: `Step ${stepsDone + 1} of ${RAMP.steps}`,
	);
	const block = $derived(
		session && session.segments.length > 0
			? {
					...describeBlock(
						session.info,
						session.segments,
						session.workout,
						profile.current.ftp,
						session.trace,
					),
					place,
				}
			: null,
	);
	/** The test's own top, in FTP fractions — the graph's scale, as #1565 gave
	 *  the gauge one. */
	const rampCeiling = $derived(
		(RAMP.startWatts + RAMP.steps * RAMP.stepWatts) / profile.current.ftp,
	);

	// A stray "I'm done" at step 8 ended the test and offered an under-read
	// FTP behind a big Save (#2623). The ramp ends itself when the rider
	// blows, so the button is for stopping early — and that asks first.
	async function stopTest() {
		if (await askToStopRamp()) theRide.ramp?.stop();
	}

	// The phone's TV and End are this screen's (ride-controls.ts). Its second
	// tap is the confirm, so End stops the test at once here, and in the
	// cool-down it ends the ride. That second End waits out the phone's two
	// taps: a test that ends itself between them, or a third tap, must not
	// end the cool-down with it.
	const testing = $derived(
		!!session &&
			!done &&
			!['idle', 'countdown', 'done'].includes(session.state),
	);
	$effect(() => {
		if (!testing) return;
		const offs = [
			rideOffers.offer('tv', () => (tv = true)),
			rideOffers.offer('end', () => theRide.ramp?.stop()),
		];
		return () => offs.forEach((off) => off());
	});
	$effect(() => {
		if (!cooling) return;
		let off: (() => void) | undefined;
		const wait = setTimeout(
			() => (off = rideOffers.offer('end', () => theRide.session?.stop())),
			END_ARMED_MS,
		);
		return () => {
			clearTimeout(wait);
			off?.();
		};
	});
</script>

{#snippet rideLine()}
	{#if theRide.savedId}
		<p class="mt-1 text-sm">
			<a
				href="/history/{theRide.savedId}"
				class="inline-flex min-h-11 items-center underline"
			>
				See your ride
			</a>
		</p>
	{:else if theRide.saveStatus}
		<div class="mt-3">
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
		</div>
	{/if}
	{#if ramp?.ftpMarkStatus}
		<div class="mt-3"><Banner tone="warn">{ramp.ftpMarkStatus}</Banner></div>
	{/if}
{/snippet}

{#snippet rampStatus()}
	<!-- The guard states and the dropout, as /ride says them (#1799). -->
	{#if session}<RideStatus {session} {signalLost} {noCrashSafety} line />{/if}
{/snippet}

{#snippet rail()}
	{#if session}
		<!-- The test records heart rate for its whole length and reads the peak
		     to suggest an LTHR, so the rider sees the bpm too (#1531). -->
		<RideRail
			watts={session.live.seconds
				? session.live.power3
				: (session.sample?.watts ?? 0)}
			stale={signalLost}
			target={session.target}
			ftp={profile.current.ftp}
			kg={profile.current.kg}
			stats={session.live}
			{block}
			cadence={session.sample?.cadence ?? 0}
			hr={session.sample?.heartRate ?? 0}
			elapsed={session.live.seconds}
			title={session.workout.name}
			status={rampStatus}
		>
			{#if flagNotice}
				<!-- Consent in plain words, at the moment of the tap, never blocking. -->
				<p class="text-muted">{FLAG_SAID.after}</p>
			{/if}
		</RideRail>
	{/if}
{/snippet}

{#snippet bar()}
	{#if session}
		<BiasTrim bias={session.bias} onBias={(step) => session.nudgeBias(step)} />
		<FlagButton onflag={flag} sends="after" />
		<RideControlButton control="tv" onclick={() => (tv = true)} />
		<button onclick={stopTest} data-ride-control="end" class={END_BUTTON}>
			I'm done
		</button>
	{/if}
{/snippet}

<svelte:window onkeydown={(e) => e.key === 'Escape' && (tv = false)} />

{#if session}
	<!-- Read out, and drawn over the result only: the count-in and the riding
	     surface already name the test, and riding is the whole screen (#4235). -->
	<h1 class="page-title {done ? '' : 'sr-only'}">Ramp test</h1>
	<!-- A riding surface has no sentences but its status line (G4). -->
	{#if done}
		<p class="text-muted num mt-1 max-w-xl text-sm">
			From {RAMP.startWatts} W, {RAMP.stepWatts} W more every minute
		</p>
	{/if}

	<!-- Mounted before it has words, so a screen reader hears them, and apart
	     from the panel, whose clock would be read out every second. -->
	<p class="sr-only" role="status">
		{cooling ? 'Test over. The cool-down has started.' : ''}
	</p>
	{#if cooling}
		<div class="panel mt-8 flex max-w-3xl flex-wrap items-center gap-4 p-5">
			<div class="min-w-0 flex-1">
				<p class="text-muted text-sm">Test over · cool-down</p>
				<p class="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1">
					<span class="whitespace-nowrap">
						<span class="font-display text-4xl font-bold tabular-nums">
							{session.target > 0 ? session.target : '–'}
						</span>
						<span class="text-muted text-sm">W, easing down</span>
					</span>
					<span class="whitespace-nowrap">
						<span class="font-display text-muted text-2xl tabular-nums">
							{formatClock(Math.max(0, session.total - session.elapsed))}
						</span>
						<span class="text-muted text-sm">left</span>
					</span>
				</p>
			</div>
			<button
				onclick={() => session.stop()}
				class="btn btn-secondary btn-ride max-sm:w-full"
			>
				End ride
			</button>
		</div>
		<RideStatus {session} {signalLost} {noCrashSafety} />
	{/if}

	{#if session.state === 'countdown'}
		<!-- One count-in for the surface (ADR-0046, #1800): the same screen a
		     session and /ride draw, so the test starts the way every ride does. -->
		<div class="min-h-[24rem]">
			<CountdownScreen
				remaining={session.countdownRemaining}
				title={session.workout.name}
				note={block ? `First up · ${block.label} ${block.watts} W` : undefined}
			>
				{#snippet controls()}
					<!-- The trainer goes back to the pre-ride, still paired (#2615). -->
					<button
						onclick={theRide.cancelCountdown}
						class="btn btn-secondary btn-ride"
					>
						Cancel
					</button>
				{/snippet}
			</CountdownScreen>
		</div>
	{:else if !done}
		<!-- One riding surface (ADR-0046): the rail, the bar and the horizon a
		     session and the solo ride have. The ramp's one difference is a word:
		     it counts steps. Under the TV it keeps running, unseen and unread:
		     the TV is then the one home of every number (D17). -->
		<div class="contents {tv ? 'invisible' : ''}" inert={tv}>
			<RidingSurface class="-mx-4 -my-5 flex-1 sm:-mx-6" {rail} {bar}>
				{#snippet focus()}{/snippet}
				{#snippet horizon()}
					<!-- The staircase, and how far up it you are. Scaled to the test's
					     own top, not the FTP it exists to correct (#1565). -->
					<div class="relative min-h-28 flex-1">
						<div class="absolute inset-0">
							<IntervalGraph
								ride
								marker={!signalLost}
								segments={session.segments}
								total={session.total}
								elapsed={session.elapsed}
								ftp={profile.current.ftp}
								ceiling={rampCeiling}
								lthr={profile.current.lthr}
								trace={session.trace}
							/>
						</div>
					</div>
				{/snippet}
			</RidingSurface>
		</div>
	{:else if !usable}
		<div class="panel panel-lg mt-6 max-w-3xl">
			<h2 class="section-title">Not enough to measure</h2>
			<p class="text-muted num mt-2 max-w-md text-sm">
				You stopped after {formatClock(rampElapsed)}. The test needs the
				{formatClock(RAMP.warmupSeconds)} warm-up and at least {RAMP.minSteps} steps.
			</p>
			{@render rideLine()}
			<RideFlags {flags} />
			<div class="mt-6 flex flex-wrap gap-2">
				<button onclick={restart} class="btn btn-primary btn-lg">
					Test again
				</button>
				<a href="/workouts" class="btn btn-secondary btn-lg">
					Ride something else
				</a>
			</div>
		</div>
	{:else}
		<!-- The number, and what to do with it: its own component (#1799). -->
		<RampResult
			watts={ramp?.watts ?? []}
			heartRates={ramp?.heartRates ?? []}
			elapsed={rampElapsed}
			{stepsDone}
			onRestart={restart}
			onFtpSaved={(ftp) => theRide.ramp?.accept(ftp)}
		>
			{@render rideLine()}
			<RideFlags {flags} />
		</RampResult>
	{/if}
	{#if cooling && !channelConnection.current}
		<!-- Room for the frame's floating menu, which stood on the last button. -->
		<div class="h-14 shrink-0"></div>
	{/if}

	{#if !done && session.state !== 'done' && tv}
		<!-- A session's TV, on the ramp (#1799, ADR-0046): the same screen at 3 m. -->
		<!-- A snippet is a function, so the `session` above does not narrow
		     inside it (#2156). -->
		{@const ride = session}
		<TvOverlay
			stats={session.live}
			lthr={profile.current.lthr}
			riders={[
				{
					id: 'you',
					name: 'You',
					ftp: profile.current.ftp,
					kg: profile.current.kg,
					you: true,
					coach: false,
					cameraOn: false,
					muted: false,
					speaking: false,
					hue: 0,
					watts: session.sample?.watts ?? 0,
					cadence: session.sample?.cadence ?? 0,
					hr: session.sample?.heartRate ?? 0,
					// Grey when the trainer is quiet (#2156), not a confident 0 W.
					stale: signalLost,
					target: session.target,
					trace: session.trace,
				},
			]}
			segments={session.segments}
			total={session.total}
			elapsed={session.elapsed}
			{block}
			placeName={session.workout.name}
			workoutName={block?.label ?? ''}
			live
			onExit={() => (tv = false)}
		>
			<!-- The same status the page draws, on the screen the rider is
			     actually watching (#2156). A ramp is the test whose number you
			     keep: a dropout that goes unsaid here costs the whole test. -->
			{#snippet status()}
				<RideStatus session={ride} {signalLost} {noCrashSafety} />
			{/snippet}
		</TvOverlay>
	{/if}
{/if}
