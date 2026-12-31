<script lang="ts">
	/**
	 * A workout to start from, yours first and then the library: picking one
	 * puts a copy of it on the sheet.
	 */
	import Modal from '#lib/components/Modal.svelte';
	import WorkoutShape from '#lib/components/WorkoutShape.svelte';
	import { formatClock } from '#lib/format.ts';
	import type { CustomWorkout } from '#lib/workout/custom.svelte.ts';
	import { durationSeconds, flatten } from '#lib/workout/engine.ts';
	import { account } from '#lib/account.svelte.ts';
	import EffortMark from '#lib/components/EffortMark.svelte';
	import { libraryFor } from '#lib/workout/library.ts';
	import { workoutFound } from '#lib/workout/search.ts';
	import type { Workout } from '#lib/workout/types.ts';

	let {
		own,
		ftp,
		onpick,
		onclose,
	}: {
		own: CustomWorkout[];
		ftp: number;
		onpick: (workout: Workout, id: string) => void;
		onclose: () => void;
	} = $props();

	let query = $state('');
	const rows = $derived(
		[
			...own.map((e) => ({ ...e, focus: 'Yours' })),
			...libraryFor(account.me?.lthr).map(({ id, workout, focus }) => ({
				id,
				workout,
				focus,
			})),
		].filter((e) => workoutFound(query, e.workout.name, e.focus)),
	);
</script>

<Modal label="Start from a workout" {onclose} class="max-w-lg">
	<h2 class="section-title">Start from a workout</h2>
	<input
		bind:value={query}
		type="search"
		placeholder="Find a workout"
		aria-label="Find a workout"
		class="input mt-3 w-full"
	/>
	<ul class="-mx-3 mt-3 grid min-h-80 content-start">
		{#each rows as entry (entry.id)}
			<li>
				<button
					onclick={() => {
						onpick(entry.workout, entry.id);
						onclose();
					}}
					class="hover:bg-ink/5 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left"
				>
					<WorkoutShape
						segments={flatten(entry.workout)}
						{ftp}
						class="h-9 w-16 shrink-0"
					/>
					<span class="min-w-0 flex-1">
						<span
							class="line-clamp-2 text-[15px] leading-5 font-semibold break-words"
						>
							{entry.workout.name}
						</span>
						<span class="text-muted num block text-[13px]">
							{formatClock(durationSeconds(entry.workout))} · {entry.focus}
							<EffortMark workout={entry.workout} {ftp} class="ml-2" />
						</span>
					</span>
				</button>
			</li>
		{:else}
			<li class="text-muted px-3 py-2 text-sm">
				No workout matches “{query.trim()}”.
			</li>
		{/each}
	</ul>
</Modal>
