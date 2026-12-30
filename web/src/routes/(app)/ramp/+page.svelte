<script lang="ts">
	import { page } from '$app/state';
	import { backOr } from '#lib/back-link.ts';
	import BackLink from '#lib/components/BackLink.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import RecoveredRides from '#lib/ride/RecoveredRides.svelte';
	import { theRide } from '#lib/ride/the-ride.svelte.ts';
	import TheRide from '#lib/ride/TheRide.svelte';
	import { canSimulate } from '#lib/ble/can-simulate.ts';
	import { FtmsTrainer } from '#lib/ble/ftms.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import Stat from '#lib/components/Stat.svelte';
	import WorkoutShape from '#lib/components/WorkoutShape.svelte';
	import { account } from '#lib/account.svelte.ts';
	import { flatten } from '#lib/workout/engine.ts';
	import SensorOverview from '#lib/session/SensorOverview.svelte';
	import { heldTrainer } from '#lib/session/sensor-status.ts';
	import { soloTrainer } from '#lib/ride/solo-trainer.svelte.ts';
	import { device } from '#lib/device.svelte.ts';
	import { SimulatedTrainer } from '#lib/ble/simulated.ts';
	import type { Trainer } from '#lib/ble/trainer.ts';
	import { buildRampTest, RAMP, RAMP_TAKES } from '#lib/workout/ramp.ts';

	let error = $state<string | null>(null);
	// An unfinished ride's, drawn beside its card: Start's stands far above it.
	let recoverError = $state<string | null>(null);

	// Paired before the test, not by starting it (#611): the paired-devices
	// grid owns the trainer until Start hands it to the ride.
	const solo = soloTrainer();
	// A voice channel's trainer counts as paired here too, and Start rides it
	// (#2635) — the pre-ride's rule, from the same helper.
	const held = $derived(heldTrainer(solo, channelConnection.current?.ride));

	// The test is the app's ride (ADR-0093): this page draws it and never
	// owns it, so leaving mid-test leaves it running.
	const session = $derived(theRide.session);
	const riding = $derived(
		!!theRide.road ||
			(!!session && session.state !== 'idle') ||
			!!theRide.channel?.riding,
	);

	// The riding surface's frame, as /ride has it: the surface undoes these
	// margins and fills the page. The setup and every result are a page.
	const onSurface = $derived(
		riding &&
			session?.state !== 'done' &&
			!theRide.ramp?.done &&
			!theRide.road?.ended,
	);

	async function begin(trainer: Trainer) {
		error = null;
		try {
			await theRide.beginRamp(trainer);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		}
	}

	// The test as a picture: its warm-up, the steps up to where most riders
	// stop (the thirteenth, ramp.ts), and the cool-down.
	const test = buildRampTest();
	const picture = flatten({
		...test,
		steps: [...test.steps.slice(0, 14), ...test.steps.slice(-1)],
	});

	// The page that sent the rider here (Settings' FTP line, Devices, the
	// ride's pre-ride card), else Workouts, the row the test sits under.
	const back = $derived(
		backOr(page.url.searchParams.get('back'), {
			href: '/workouts',
			label: 'Workouts',
		}),
	);
</script>

<svelte:head><title>Ramp test · WattRoom</title></svelte:head>

<main
	class="flex flex-col {onSurface
		? 'h-full px-4 py-5 sm:px-6'
		: 'page min-h-full'}"
>
	<!-- A ride already under way is the screen, whatever the address asks
	     for: the device has one ride (ADR-0093). -->
	{#if riding}
		<TheRide />
	{:else}
		<BackLink {back} class="mb-3" />
		<h1 class="page-title">Ramp test</h1>
		<p class="page-sub">
			Finds your FTP in {RAMP_TAKES}. When you can't hold a step, stop
			pedalling.
		</p>
		<div class="lead-card mt-6 max-w-3xl">
			<WorkoutShape
				segments={picture}
				ftp={account.me?.ftpWatts || 265}
				class="h-32 w-full pt-5 sm:h-44"
			/>
			<dl
				class="border-frame grid grid-cols-3 items-start gap-x-4 border-t p-4 sm:p-6"
			>
				<Stat label="First step" value={String(RAMP.startWatts)} unit="W" />
				<Stat label="Every minute" value="+{RAMP.stepWatts}" unit="W" />
				<Stat
					label="Of your best minute"
					value={String(Math.round(RAMP.ftpFraction * 100))}
					unit="%"
				/>
			</dl>
			<!-- Beside the test it starts, not under the devices: there it stood
			     below the fold on a phone and at the very edge of a laptop. -->
			<div
				class="border-frame flex flex-wrap items-center gap-x-4 gap-y-2 border-t p-4 sm:px-6"
			>
				<!-- Never render a button that will fail (errors.md): with no
			     trainer there is no step to hold. -->
				<button
					onclick={() => {
						const trainer = solo.handOff();
						if (trainer) void begin(trainer);
					}}
					disabled={!held.paired || held.fault === 'reconnecting'}
					class="btn btn-primary btn-lg max-sm:w-full"
				>
					Start ramp test
				</button>
				<p class="text-muted text-sm empty:hidden">
					{#if held.fault === 'reconnecting'}
						Waiting for the trainer to come back.
					{:else if device.spectator}
						<!-- The list below is hidden on a spectator device, so the disabled
					     button needs its own reason (errors.md). -->
						This browser has no Web Bluetooth, so it can't reach a trainer. Use a
						desktop, or Chrome on Android.
					{:else if !held.paired}
						Pair your trainer to start.
					{/if}
				</p>
			</div>
		</div>
		{#if error}
			<div class="mt-4"><Banner tone="error">{error}</Banner></div>
		{/if}

		<!-- The same paired-devices list a voice channel's Training place draws
		     (#611). A ramp is the one test whose number you keep, so seeing the
		     trainer report watts before it starts matters more here than
		     anywhere. -->
		<div class="mt-8 max-w-3xl">
			<SensorOverview
				trainer={{
					state: held.state,
					device: held.device,
					reading: held.reading,
					// The one place a trainer fault is put into words
					// (sensor-status.ts): this card retyped the 'silent' case
					// and had nothing at all for 'no-power', which is the fault
					// this whole screen most needs to name (#2158).
					hint: held.hint,
					error: held.error,
					onPair: () => void solo.pair(new FtmsTrainer()),
					onForget: held.forget,
					// Simulated watts pair like any other trainer rather than
					// starting the test outright: the card is where a rider sees
					// a trainer reporting before Start.
					onSimulate: canSimulate()
						? () => void solo.pair(new SimulatedTrainer({ baseWatts: 150 }))
						: undefined,
				}}
			/>
		</div>

		{#if recoverError}
			<div class="mt-4"><Banner tone="error">{recoverError}</Banner></div>
		{/if}
		<RecoveredRides onError={(message) => (recoverError = message)} />
	{/if}
</main>
