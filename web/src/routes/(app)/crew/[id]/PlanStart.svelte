<script lang="ts">
	// A plan's way to the bikes once it is due, on the crew's Home and its
	// Schedule: a plan opens a session of the crew's own, in no voice channel
	// (docs/SESSIONS.md), so there is one Start for every plan.
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { planDue, type CrewPlan } from '#lib/crew-schedule.ts';
	import { device } from '#lib/device.svelte.ts';
	import { minuteClock } from '#lib/minute-clock.svelte.ts';
	import { needsTrainer } from '#lib/session/sensor-status.ts';

	let {
		plan,
		busy,
		onstart,
		class: cls = '',
	}: {
		plan: CrewPlan;
		busy: boolean;
		onstart: () => void;
		class?: string;
	} = $props();

	// The gear first (#2594, #2880), read the way the plan's card in the voice
	// channel reads it: the trainer this screen's connection holds, or one
	// another screen of yours holds. Starting unpaired stays a choice — a
	// coach may lead without riding — but a named one, not an accident.
	const unpaired = $derived(
		needsTrainer(
			channelConnection.current?.ride.trainer,
			channelConnection.current?.live.pairing,
		),
	);
	// Due is a moment, not a render: a page left open grows its Start.
	const due = $derived.by(() => {
		void minuteClock.now;
		return planDue(plan.startsAt);
	});
</script>

{#if due}
	<div class="flex flex-wrap items-center gap-2 {cls}">
		{#if device.spectator}
			<!-- The cockpit stays on the screen a coach rides on (#1767): a phone
			     plans, and does not start. -->
			<span class="text-sm font-medium">Starting soon</span>
		{:else}
			{#if unpaired}
				<a href="/settings/equipment" class="btn btn-primary">
					Pair your trainer first
				</a>
			{/if}
			<button
				onclick={onstart}
				disabled={busy}
				class="btn {unpaired ? 'btn-secondary' : 'btn-primary'}"
			>
				{unpaired ? 'Start without a trainer' : 'Start now'}
			</button>
		{/if}
	</div>
{/if}
