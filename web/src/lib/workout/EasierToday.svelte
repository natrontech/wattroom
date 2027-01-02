<script lang="ts">
	/**
	 * A hard ride planned for a day the rider's form says to go easy: why, and
	 * an easier one in its place, one press and an undo. A hint: the planned
	 * ride's own button stays where it is.
	 */
	import Feather from '@lucide/svelte/icons/feather';
	import { account } from '#lib/account.svelte.ts';
	import { fetchProgression, type Progression } from '#lib/progression.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { effortOf } from './effort';
	import { library } from './library';
	import { myPlan, planWhat, type PlannedRide } from './plan.svelte';
	import { suggestWorkouts, tooMuch } from './suggest';
	import { planRide } from './training';
	import type { Workout } from './types';

	let { ride, workout }: { ride: PlannedRide; workout: Workout } = $props();

	const plan = myPlan();
	const ftp = $derived(account.me?.ftpWatts || 265);
	let progression = $state.raw<Progression | null>(null);
	void fetchProgression().then((r) => {
		if (r.ok) progression = r.data;
	});
	const suggestion = $derived(progression?.load?.suggestion);
	const easier = $derived(
		progression && tooMuch(effortOf(workout, ftp), suggestion)
			? suggestWorkouts(library, suggestion, progression.rides, ftp, 1)[0]
			: undefined,
	);
	let busy = $state(false);

	async function swap(id: string) {
		const { name, minutes } = planRide(id, ftp);
		const was = planWhat(ride);
		const day = ride.day;
		busy = true;
		const err = await plan.swap(ride, { libraryId: id, name, minutes });
		busy = false;
		if (err) return void toasts.push(err, { tone: 'error' });
		toasts.push(`“${name}” today instead.`, {
			undo: () => {
				const placed = plan
					.on(day)
					.find((r) => r.libraryId === id && r.id !== ride.id);
				if (!placed) return;
				void plan.swap(placed, was).then((e) => {
					if (e) toasts.push(e, { tone: 'error' });
				});
			},
		});
	}
</script>

{#if easier && suggestion}
	<div
		class="bg-ink/5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-3 py-2"
		data-testid="easier-today"
	>
		<Feather size={16} class="text-muted shrink-0" />
		<p class="min-w-32 flex-1 text-[13px]">
			<span class="inline-block first-letter:uppercase">{suggestion.why}.</span>
			<span class="text-muted">
				{easier.workout.name} would suit today better.
			</span>
		</p>
		<button
			onclick={() => void swap(easier.id)}
			disabled={busy}
			class="btn btn-secondary btn-xs shrink-0"
		>
			Swap it
		</button>
	</div>
{/if}
