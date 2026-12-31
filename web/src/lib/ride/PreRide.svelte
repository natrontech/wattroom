<script lang="ts">
	import { page } from '$app/state';
	import { withBack } from '#lib/back-link.ts';
	import { PROFILE_LIMITS } from '#lib/profile.svelte.ts';
	import Banner from '#lib/components/Banner.svelte';
	/**
	 * Everything before the ride starts (#1057): what you are about to do, what
	 * is going to measure it, and the one number the targets scale to.
	 *
	 * The ride screen was two screens in one file, and a rider is never looking
	 * at both. This is the half with no session behind it — which is also what
	 * makes it the half that can be exercised without a trainer.
	 *
	 * It owns no state. The page keeps the session, the profile and the error,
	 * because the riding half needs all three; this takes what it draws and
	 * hands back what the rider pressed.
	 */
	import { canSimulate } from '#lib/ble/can-simulate.ts';
	import { FtmsTrainer } from '#lib/ble/ftms.ts';
	import { SimulatedTrainer } from '#lib/ble/simulated.ts';
	import type { Trainer } from '#lib/ble/trainer.ts';
	import { device, spectatorRideLine } from '#lib/device.svelte.ts';
	import RecoveredRides from '#lib/ride/RecoveredRides.svelte';
	import RideCard, { type RideKind } from '#lib/ride/RideCard.svelte';
	import SessionDoor from '#lib/ride/SessionDoor.svelte';
	import type { RideableRoute } from '#lib/ride/roads.ts';
	import type { createSoloTrainer } from '#lib/ride/solo-trainer.svelte.ts';
	import SensorOverview from '#lib/session/SensorOverview.svelte';
	import type { Workout } from '#lib/workout/types.ts';
	import { flatten } from '#lib/workout/engine.ts';
	import { sensors } from '#lib/sensors.svelte.ts';
	import { heldTrainer } from '#lib/session/sensor-status.ts';
	import { gameMode } from '#lib/session/modes.ts';
	import { account, unchosen } from '#lib/account.svelte.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';

	let {
		kind = $bindable(),
		road = $bindable(),
		from = $bindable(),
		game = $bindable(null),
		roadId,
		remembered,
		lastWorkout,
		workout,
		summary,
		ftp,
		solo,
		replayName,
		error,
		onStart,
		onReplay,
		onFtp,
		onError,
		onSaved,
		pick,
		pickRoad,
	}: {
		/** The Ride card's three answers (#3671), the page's to start. */
		kind: RideKind;
		road: RideableRoute | null;
		from: number;
		/** A game alone, picked on the card instead (#4539). */
		game?: string | null;
		roadId?: string;
		remembered?: string;
		lastWorkout?: string;
		workout: Workout;
		/** What this effort is, in one line — the library's own words. */
		summary: string;
		ftp: number;
		/** The pairing store, so the card below stays one wiring (#611). */
		solo: ReturnType<typeof createSoloTrainer>;
		/** A fixture the rider may ride instead, when one is named in the URL. */
		replayName: string | null;
		/** The page's persistent status — never a toast (errors.md). */
		error: string | null;
		onStart: (trainer: Trainer) => void;
		onReplay: () => void;
		onFtp: (next: number) => void;
		onError: (message: string | null) => void;
		/** A recovered ride reached the account (#1544). */
		onSaved?: (ride: { startedAt: number }) => void;
		/** The card's workout by its shelf id, and its road: a session in the
		 *  lounge opens on both (#4224). Absent for a road's own legs. */
		pick?: string;
		pickRoad?: string;
	} = $props();

	// The trainer a voice channel holds counts as paired here too (#2635),
	// and Start rides it (solo.handOff takes it over, still connected).
	const held = $derived(heldTrainer(solo, channelConnection.current?.ride));
	// The FTP nobody chose (docs/SPEC.md, "The rider's two numbers"): said so,
	// and asked above Start rather than after it.
	const guessed = $derived(unchosen(account.me?.ftpSource));
	// A free ride alone rides one of your roads: there is no flat one here.
	// A game alone needs none: it rides the free ride's drive, flat.
	const roadless = $derived(kind === 'free' && !road && !game);
	const startLabel = $derived(
		game ? `Start ${gameMode(game)?.label ?? 'the game'}` : 'Start the ride',
	);
	// A workout that follows your heart needs to hear it (#67). It still rides
	// without a strap, at its starting watts, so Start stays.
	const deaf = $derived(
		kind === 'workout' &&
			!game &&
			sensors.slot('heart-rate').status !== 'connected' &&
			flatten(workout).some((seg) => seg.hrHold),
	);
	let pending = $state(false);
</script>

<!-- Pre-ride (#3671): the Ride card first, then what measures it, then the
     one number the targets scale to. A desk page: it fills the column from
     the top left (ADR-0020 amended), and from xl the pairing and Start sit
     beside the card, so Start is on the first screen (G7). -->
<div class="flex w-full flex-col gap-6">
	<!-- First, not at the foot under FTP (#2616): a ride to rescue outranks
	     the one about to start, and the column is taller than a laptop. -->
	<RecoveredRides {onError} {onSaved} />
	<h1 class="page-title">Ride</h1>
	<div
		class="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:items-start"
	>
		<RideCard
			bind:kind
			bind:game
			bind:road
			bind:from
			bind:pending
			{roadId}
			{remembered}
			{lastWorkout}
			{workout}
			{summary}
			{ftp}
		/>

		<div class="flex min-w-0 flex-col gap-6">
			<!-- The same paired-devices grid a voice channel's Training place draws
	     (#611). Pairing lives here, so Start does one thing — and the
	     trainer reports watts before the ride rather than after. -->
			<div>
				<SensorOverview
					large
					trainer={{
						state: held.state,
						device: held.device,
						reading: held.reading,
						hint: held.hint,
						error: held.error,
						onPair: () => void solo.pair(new FtmsTrainer()),
						onForget: held.forget,
						// Simulated watts pair like any other trainer rather than
						// starting the ride outright: the card is where a rider
						// (and the e2e) sees a trainer reporting before Start.
						onSimulate: canSimulate()
							? () =>
									void solo.pair(new SimulatedTrainer({ baseWatts: ftp * 0.8 }))
							: undefined,
					}}
				/>
			</div>

			{#if error}
				<Banner tone="error">{error}</Banner>
			{/if}

			<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
				<!-- Never render a button that will fail (errors.md): with no
		     trainer there is nothing to hold a target, and with no road a
		     free ride alone has nothing to ride. -->
				<button
					onclick={() => {
						const trainer = solo.handOff();
						if (trainer) onStart(trainer);
					}}
					disabled={!held.paired ||
						held.fault === 'reconnecting' ||
						pending ||
						roadless}
					class="btn btn-primary btn-lg min-h-14 w-full text-base"
				>
					{startLabel}
				</button>
				{#if kind === 'workout' && pick && !game}
					<SessionDoor {pick} road={pickRoad} />
				{/if}
				{#if held.fault === 'reconnecting'}
					<!-- Never a control that will fail (ux.md, #1851): a start on a
			     trainer mid-reattach opened a second chooser over the ride. -->
					<p class="text-muted text-sm">
						Waiting for the trainer to come back.
					</p>
				{/if}
				{#if device.spectator}
					<!-- The grid above is hidden on a spectator device, so the
			     disabled button needs its own reason (errors.md). -->
					<p class="text-muted text-sm">{spectatorRideLine}</p>
				{:else if !held.paired}
					<!-- One line, naming its button (TARGETS ride-preride 6): beside the
					     session door it read as that door's reason too. -->
					<p class="text-muted text-sm">Pair your trainer to start.</p>
				{:else if roadless && !pending}
					<!-- Only when no road would load: the card opens a free ride on
					     the intro road by itself (UX-01). -->
					<p class="text-muted text-sm">Pick a road to start.</p>
				{/if}
				{#if deaf}
					<p class="text-warn text-sm">
						This workout follows your heart rate. Pair a strap, or the watts
						stay where they start.
					</p>
				{/if}
				{#if guessed && held.paired && !roadless}
					<!-- The guess no longer stands between a rider and Start
					     (#4568): one line here, the field below. -->
					<p class="text-muted text-sm">
						Targets use {ftp} W, a guess.
						<button
							class="btn-link"
							onclick={() => document.getElementById('ride-ftp')?.focus()}
						>
							Set your FTP
						</button>
					</p>
				{/if}
				{#if replayName}
					<button
						onclick={onReplay}
						data-testid="ride-replay"
						class="btn btn-accent btn-lg"
					>
						Replay {replayName}
					</button>
				{/if}
			</div>

			<!-- Below Start on purpose: the grid made this column taller than a
	     laptop window, and FTP is a number you correct once in a month
	     while Start is what you came for. A guess says so beside Start and
	     points here (#4568). -->
			{@render ftpField()}
		</div>
	</div>
</div>

{#snippet ftpField()}
	<div
		class="border-frame flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-4"
	>
		<div class="min-w-0">
			<label for="ride-ftp" class="block text-sm font-medium">Your FTP</label>
			<p class="text-muted mt-0.5 text-[13px]">
				{#if guessed}
					<!-- Profile's words (#1484): an unchosen number never reads as a
				     measured one. -->
					Where we start everyone, not a measurement.
				{/if}
				<a
					href={withBack('/ramp', page.url.pathname + page.url.search)}
					class="hover:text-ink inline-flex min-h-6 items-center underline"
				>
					Measure it
				</a>
			</p>
		</div>
		<span class="flex items-center gap-2">
			<input
				id="ride-ftp"
				type="number"
				value={ftp}
				onchange={(event) => onFtp(Number(event.currentTarget.value))}
				min={PROFILE_LIMITS.minFtp}
				max={PROFILE_LIMITS.maxFtp}
				class="input num w-24"
			/>
			<span class="text-muted text-sm">W</span>
		</span>
	</div>
{/snippet}
