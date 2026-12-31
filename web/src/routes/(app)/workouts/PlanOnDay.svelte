<script lang="ts">
	/**
	 * Put one shelf workout on a day of the rider's own week (#4615): seven
	 * big buttons, today first. No typing, no time: a plan is a day. A plan
	 * names a workout on the rider's own shelf, so a library one is put there
	 * first, once.
	 */
	import Modal from '#lib/components/Modal.svelte';
	import { toasts } from '#lib/toast.svelte.ts';
	import { customWorkouts } from '#lib/workout/custom.svelte.ts';
	import { flatten } from '#lib/workout/engine.ts';
	import type { Workout } from '#lib/workout/types.ts';
	import { dayLabel, myPlan, weekFrom } from '#lib/workout/plan.svelte.ts';

	let {
		workoutId,
		workout,
		onclose,
	}: {
		/** Its id on the rider's shelf; absent for a library workout. */
		workoutId?: string;
		workout: Workout;
		onclose: () => void;
	} = $props();

	const plan = myPlan();
	const shelf = customWorkouts();
	const now = new Date();
	let busy = $state(false);

	/** The rider's own copy of a library workout: the one planned before, or a new one. */
	async function copy(): Promise<{ id: string; error: string | null }> {
		const steps = JSON.stringify(flatten(workout));
		const kept = shelf.all.find(
			(e) =>
				e.workout.name === workout.name &&
				JSON.stringify(flatten(e.workout)) === steps,
		);
		return kept ? { id: kept.id, error: null } : shelf.save(workout);
	}

	async function pick(day: string) {
		busy = true;
		const { id, error } = workoutId
			? { id: workoutId, error: null }
			: await copy();
		const err = error ?? (await plan.plan(id, day));
		busy = false;
		if (err) {
			toasts.push(err, { tone: 'error' });
			return;
		}
		toasts.push(
			`“${workout.name}” planned for ${dayLabel(day, now).toLowerCase()}.`,
		);
		onclose();
	}
</script>

<Modal label="Plan it on a day" {onclose} class="max-w-sm">
	<h2 class="section-title break-words">Plan {workout.name}</h2>
	<p class="text-muted mt-1 text-sm">
		Only you see your plan.{workoutId ? '' : ' A copy goes on your shelf.'}
	</p>
	<div class="mt-4 grid grid-cols-2 gap-2">
		{#each weekFrom(now) as day (day)}
			<button
				disabled={busy}
				onclick={() => void pick(day)}
				class="btn btn-secondary"
			>
				{dayLabel(day, now)}
			</button>
		{/each}
	</div>
</Modal>
