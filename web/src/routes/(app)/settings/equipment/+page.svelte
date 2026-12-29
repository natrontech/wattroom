<script lang="ts">
	// The screen a rider opens to ask "what am I paired to?" — and, since
	// #1000, to answer it: pairing a trainer here used to be disabled with a
	// note sending the rider into a room, on the one page named for pairing.
	// The machinery was already there; only this page was never wired to it.
	//
	// One list everywhere (#1000): the same `SensorOverview` /ride, /ramp and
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
	import {
		heldTrainer,
		pairedElsewhereAll,
	} from '#lib/session/sensor-status.ts';
	import { sensors } from '#lib/sensors.svelte.ts';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import SettingRow from '#lib/components/SettingRow.svelte';
	import SettingsSection from '#lib/components/SettingsSection.svelte';
	import { device, deviceWord } from '#lib/device.svelte.ts';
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

<!-- The Equipment section of Settings (#1330): the sensors, what the trainer
     does with them, and the test that sets the number they are scored against. -->
<HomeScreen />

<SettingsSection title="Sensors" bare>
	{#if device.spectator}
		<!-- The list draws nothing here (SensorOverview): say where it is. -->
		<p class="text-muted text-sm">
			This device's browser cannot reach a trainer. Pair on a computer, or in
			Chrome on Android.
		</p>
	{/if}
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
	{#if canSimulate()}
		<!-- Same reason SimulatedTrainer exists: the dashboard has to be
		     buildable without a trainer under you or a strap on your chest.
		     Dev equipment (#123), behind the one gate every surface now
		     shares. Named for what it does here: it pairs, nothing rides. -->
		<div class="mt-2 flex flex-wrap gap-2">
			{#if !elsewhere.trainer && !theRide.live}
				<button
					onclick={() => void pairSimulated()}
					class="btn btn-ghost btn-xs"
				>
					Simulate a trainer
				</button>
			{/if}
			<button
				onclick={() => void sensors.pair('heart-rate', true)}
				class="btn btn-ghost btn-xs"
			>
				Simulate a strap
			</button>
		</div>
	{/if}
</SettingsSection>

<SettingsSection title="Your trainer">
	<!-- Labelled by what it does (#1573, ADR-0084): a Cog rider shifts
	     virtual gears now, so the hardware left the label (#3333). -->
	<SettingRow
		label={DONT_SHIFT_SETTING.label}
		hint={DONT_SHIFT_SETTING.hint}
		for="single-speed"
		error={sprintError}
	>
		<input
			id="single-speed"
			type="checkbox"
			class="switch"
			bind:checked={singleSpeed}
			onchange={() => saveSprint({ singleSpeed })}
		/>
	</SettingRow>
	{#if !singleSpeed}
		<!-- docs/SPEC.md: a sprint moment is a "15 s all-out window; trainer
		     flips ERG→slope". One number, and the default is right for almost
		     everyone (ux.md's 95% rule): folded. -->
		<details>
			<summary class="cursor-pointer py-3.5 text-sm font-medium">
				Sprint grade
			</summary>
			<div class="-mt-3.5 pl-5">
				<SettingRow label="Slope in a sprint" for="sprint-grade">
					<span class="flex shrink-0 items-center gap-2">
						<input
							id="sprint-grade"
							type="number"
							bind:value={sprintGrade}
							min={PROFILE_LIMITS.minSprintGrade}
							max={PROFILE_LIMITS.maxSprintGrade}
							onchange={() => saveSprint({ sprintGrade })}
							class="input num w-20 text-right"
						/>
						<span class="text-muted text-[13px]">%</span>
					</span>
				</SettingRow>
			</div>
		</details>
	{/if}
	<a
		href={withBack('/ramp', '/settings/equipment')}
		class="setting-row hover:bg-ink/4 -mx-4 px-4 sm:-mx-5 sm:px-5"
	>
		<span class="min-w-0">
			<span class="block text-sm font-medium">Ramp test</span>
			<span class="text-muted mt-0.5 block text-[13px] leading-snug">
				Measures your FTP: {RAMP_TAKES}.
			</span>
		</span>
		<ChevronRight size={16} class="text-muted shrink-0" aria-hidden="true" />
	</a>
</SettingsSection>

<Controllers />
<VoiceAudio />
