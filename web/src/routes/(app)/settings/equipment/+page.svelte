<script lang="ts">
	// The screen a rider opens to ask "what am I paired to?" — and, since
	// #1000, to answer it: pairing a trainer here used to be disabled with a
	// note sending the rider into a room, on the one page named for pairing.
	// The machinery was already there; only this page was never wired to it.
	//
	// One card everywhere (#1000): the same `SensorOverview` /ride, /ramp and
	// the Training place draw, so the answer reads identically wherever a
	// rider happens to be standing.
	import { withBack } from '#lib/back-link.ts';
	import { canSimulate } from '#lib/ble/can-simulate.ts';
	import { FtmsTrainer } from '#lib/ble/ftms.ts';
	import { SimulatedTrainer } from '#lib/ble/simulated.ts';
	import { createProfileStore, PROFILE_LIMITS } from '#lib/profile.svelte.ts';
	import { soloTrainer } from '#lib/ride/solo-trainer.svelte.ts';
	import { theRide } from '#lib/ride/the-ride.svelte.ts';
	import { DONT_SHIFT_SETTING } from '#lib/ride/mode-copy.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import SensorOverview from '#lib/session/SensorOverview.svelte';
	import { deviceWord } from '#lib/device.svelte.ts';
	import {
		heldTrainer,
		pairedElsewhereAll,
	} from '#lib/session/sensor-status.ts';
	import { sensors } from '#lib/sensors.svelte.ts';
	import Gauge from '@lucide/svelte/icons/gauge';
	import { RAMP_TAKES } from '#lib/workout/ramp.ts';
	import VoiceAudio from '#lib/profile/VoiceAudio.svelte';
	import Controllers from './Controllers.svelte';
	import HomeScreen from './HomeScreen.svelte';

	// A voice channel holds the trainer's BLE connection for as long as you
	// stand in it (#521), and this page could not see it (#565) — so when
	// there IS a channel, its trainer is the one to show. With none, it is the
	// app's one solo trainer (#1716), the same object /ride and /ramp read:
	// `solo.pair` takes the hardware back from the channel first, so the two
	// owners can never both hold it.
	const solo = soloTrainer();
	const profile = createProfileStore();
	const ride = $derived(channelConnection.current?.ride);
	// And what the rider's OTHER screens hold (#610) — answering only for this
	// tab would be the same half-truth #565 fixed.
	const elsewhere = $derived(
		pairedElsewhereAll(channelConnection.current?.live.pairing, deviceWord()),
	);

	const held = $derived(heldTrainer(solo, ride));

	async function pairTrainer() {
		await solo.pair(new FtmsTrainer());
	}

	async function pairSimulated() {
		await solo.pair(
			new SimulatedTrainer({ baseWatts: profile.current.ftp * 0.75 }),
		);
	}

	// How a sprint moment drives the trainer (#1860). It lived on Profile, which
	// is who you are and the numbers a ride scales from — these two are
	// statements about a drivetrain and a trainer, and this is the page with the
	// trainer on it. Each saves itself: there is no other field here to press a
	// Save for, and a checkbox a rider ticks and walks away from has to have
	// taken (errors.md).
	let singleSpeed = $state(profile.current.singleSpeed);
	let sprintGrade = $state(profile.current.sprintGrade);
	let sprintError = $state<string | null>(null);

	function saveSprint(next: { singleSpeed?: boolean; sprintGrade?: number }) {
		sprintError = profile.update(next);
		// A refused number is not the stored one: put the stored one back, so the
		// field never shows a value the ride will not use. An emptied box lands
		// here too — there is no "no grade", and stored as nothing it would read
		// back later as the 5 % default with nothing having said so.
		if (sprintError) {
			singleSpeed = profile.current.singleSpeed;
			sprintGrade = profile.current.sprintGrade;
		}
	}
</script>

<!-- The Equipment section of Settings (#1330): the sensors, and the test
     that sets the number they are scored against. -->
<HomeScreen />

<div>
	<h2 class="font-display mt-8 text-xl font-bold">Sensors</h2>
	<p class="text-muted text-xs">
		Your trainer, and whatever else you strap on.
	</p>

	<div class="mt-8">
		<SensorOverview
			{elsewhere}
			trainer={{
				state: held.state,
				device: held.device,
				// Live-ness is the honest confirmation: paired but silent is not
				// working (#520), and this is the screen a rider checks it on.
				reading: held.reading,
				hint: held.hint,
				error: held.error,
				onPair: () => void pairTrainer(),
				onForget: held.forget,
				// The ride alone's trainer is its own (ADR-0093); the other
				// sensors still pair here mid-ride.
				onRide: theRide.live,
			}}
		/>
	</div>

	<!-- What each optional sensor actually buys the rider — capability gating
	     needs a reason, not a shrug (ux.md), and for two of these the honest
	     answer is "probably nothing, your trainer already does it". It sits
	     under the grid rather than inside the cards because this is the screen
	     a rider reads, not the one they glance at mid-ride. -->
	<dl class="text-muted mt-6 grid gap-2 text-xs sm:grid-cols-3">
		<div>
			<dt class="text-ink font-medium">Heart rate</dt>
			<dd>
				Adds bpm to your dashboard and your .fit export. If your strap is
				already paired to your trainer, it comes through without this. In a
				voice channel the call sees it too — Stop sharing, under your numbers,
				turns that off.
			</dd>
		</div>
		<div>
			<dt class="text-ink font-medium">Power meter</dt>
			<dd>
				Pair one only if you trust it over your trainer — it takes over as the
				power your ride is scored on.
			</dd>
		</div>
		<div>
			<dt class="text-ink font-medium">Cadence</dt>
			<dd>
				Most trainers report cadence already. Worth pairing if yours drops out
				when you stop sprinting.
			</dd>
		</div>
	</dl>

	<!-- Pairing is this page's one primary, on the trainer's card: a "Pick a
	     workout" here outranked it. -->
	{#if canSimulate()}
		<!-- Same reason SimulatedTrainer exists: the dashboard has to be
		     buildable without a trainer under you or a strap on your chest.
		     Dev equipment (#123), behind the one gate every surface now
		     shares. Named for what it does here: it pairs, nothing rides. -->
		<div class="mt-8 flex flex-wrap items-center gap-3">
			{#if !elsewhere.trainer && !theRide.live}
				<button onclick={() => void pairSimulated()} class="btn btn-secondary">
					Simulate a trainer
				</button>
			{/if}
			<button
				onclick={() => void sensors.pair('heart-rate', true)}
				class="btn btn-secondary"
			>
				Simulate a strap
			</button>
		</div>
	{/if}

	<!-- docs/SPEC.md's word for the thing being configured: a sprint moment is
	     "coach- or workout-armed 15 s all-out window; trainer flips ERG→slope".
	     Which is why it is filed with the trainer. -->
	<section class="panel panel-xl mt-8">
		<h2 class="font-display font-bold">Sprint moments</h2>
		<p class="text-muted mt-1 text-xs">
			What your trainer does when a sprint is armed.
		</p>
		<!-- Labelled by what it does (#1573, ADR-0084): a Cog rider shifts
		     virtual gears now, so the hardware left the label (#3333). -->
		<label class="mt-4 block">
			<span class="flex items-center gap-2 text-sm">
				<input
					type="checkbox"
					bind:checked={singleSpeed}
					onchange={() => saveSprint({ singleSpeed })}
				/>
				{DONT_SHIFT_SETTING.label}
			</span>
			<span class="text-muted mt-1 block text-[11px]">
				{DONT_SHIFT_SETTING.hint}
			</span>
		</label>
		{#if !singleSpeed}
			<!-- One number, and the default is right for almost everyone (ux.md's
			     95% rule): folded, the way the calendar link's reset is. -->
			<details class="mt-3 pointer-coarse:mt-0">
				<summary
					class="text-muted hover:text-ink cursor-pointer text-[11px] pointer-coarse:py-3.5"
				>
					Sprint grade
				</summary>
				<label class="mt-2 block max-w-40">
					<span class="eyebrow">sprint grade (%)</span>
					<input
						type="number"
						bind:value={sprintGrade}
						min={PROFILE_LIMITS.minSprintGrade}
						max={PROFILE_LIMITS.maxSprintGrade}
						onchange={() => saveSprint({ sprintGrade })}
						class="input num mt-1 w-full"
					/>
					<span class="text-muted mt-1 block text-[11px]">
						The slope a sprint moment throws you onto.
					</span>
				</label>
			</details>
		{/if}
		{#if sprintError}
			<p class="text-danger mt-2 text-xs">{sprintError}</p>
		{/if}
	</section>

	<section class="panel panel-xl mt-8">
		<h2 class="font-display font-bold">Measurement</h2>
		<a
			href={withBack('/ramp', '/settings/equipment')}
			class="border-frame hover:border-muted/40 mt-4 flex items-center gap-3 rounded-lg border px-4 py-3"
		>
			<Gauge size={16} class="text-muted shrink-0" />
			<span class="min-w-0">
				<span class="block text-sm font-medium">Ramp test</span>
				<span class="text-muted block text-xs">
					Measure your FTP — {RAMP_TAKES}
				</span>
			</span>
		</a>
	</section>
</div>

<section id="controllers" class="mt-10">
	<h2 class="font-display mb-4 text-xl font-bold">Controllers</h2>
	<Controllers />
</section>

<section id="voice">
	<VoiceAudio />
</section>
