<script lang="ts">
	// One workout the crew rode together (#2583), as a row: its shape, its name
	// and what the crew made of it. It opens on who rode it, its graph and the
	// sessions themselves. Presence and time only (ADR-0034): who and when,
	// never anybody's numbers but your own, behind the recap.
	import type { Snippet } from 'svelte';
	import WorkoutPreview from '#lib/components/WorkoutPreview.svelte';
	import WorkoutShape from '#lib/components/WorkoutShape.svelte';
	import type { RiddenWorkout } from '#lib/crew-workouts.ts';
	import { formatDuration, formatShortDate } from '#lib/format.ts';
	import SessionRecapCard from '#lib/session/SessionRecapCard.svelte';
	import { segmentsDuration } from '#lib/workout/engine.ts';
	import { parseSharedSegments } from '#lib/workout/shared.ts';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Users from '@lucide/svelte/icons/users';

	let {
		workout,
		json,
		ftp,
		action,
		form,
	}: {
		workout: RiddenWorkout;
		/** Its definition, when a plan or your shelf holds it — the graph. */
		json: string | null;
		ftp: number;
		/** Plan it again: the page's, beside the row. */
		action?: Snippet;
		/** The plan form it opens, under the row. */
		form?: Snippet;
	} = $props();

	const segments = $derived(json ? parseSharedSegments(json) : []);
	let open = $state(false);

	// You first, then four names and a count: a crew of twelve all riding it
	// is a sentence, not a roster.
	const NAMES = 4;
	const names = $derived(
		[
			...(workout.yours
				? [workout.yours === 1 ? 'you' : `you ${workout.yours}×`]
				: []),
			...workout.riders.slice(0, NAMES),
		].join(', ') +
			(workout.riders.length > NAMES
				? ` +${workout.riders.length - NAMES}`
				: ''),
	);
	const last = $derived(formatShortDate(workout.lastAt));
</script>

<li class="py-2">
	<div class="flex flex-wrap items-center gap-x-4 gap-y-1">
		<button
			onclick={() => (open = !open)}
			aria-expanded={open}
			class="hover:bg-ink/5 -mx-2 flex min-h-16 min-w-0 flex-1 basis-64 items-center gap-4 rounded px-2 py-2 text-left"
		>
			<!-- A mark where nobody here holds the workout, so names line up. -->
			{#if segments.length > 0}
				<WorkoutShape
					{segments}
					{ftp}
					class="h-10 w-16 shrink-0 sm:h-12 sm:w-28"
				/>
			{:else}
				<span
					class="text-muted grid h-10 w-16 shrink-0 place-items-center sm:h-12 sm:w-28"
				>
					<Users size={18} />
				</span>
			{/if}
			<span class="min-w-0 flex-1">
				<span
					class="line-clamp-2 leading-6 font-semibold break-words"
					title={workout.name}
				>
					{workout.name}
				</span>
				<span class="text-muted block text-[13px] tabular-nums">
					{workout.times === 1 ? 'Once' : `${workout.times} sessions`} · last
					<span class="whitespace-nowrap">{last}</span>
				</span>
			</span>
			<ChevronDown
				size={16}
				class="text-muted shrink-0 transition-transform motion-reduce:transition-none {open
					? 'rotate-180'
					: ''}"
			/>
		</button>
		<!-- A phone's row is the name; its button comes with the row opened. -->
		<div class={open ? '' : 'max-sm:hidden'}>{@render action?.()}</div>
	</div>

	{@render form?.()}

	{#if open}
		<div class="pt-2 pb-4">
			<p
				class="text-muted text-sm break-words"
				title={workout.riders.join(', ')}
			>
				{[
					`${formatDuration(workout.seconds)} together`,
					names,
					segments.length &&
						`${formatDuration(segmentsDuration(segments))} long`,
				]
					.filter(Boolean)
					.join(' · ')}
			</p>
			{#if segments.length}
				<div class="mt-3">
					<WorkoutPreview
						{segments}
						{ftp}
						compact
						names={false}
						legendClass="mb-1.5"
					/>
				</div>
			{/if}
			<ul
				class="divide-frame mt-2 divide-y"
				aria-label="sessions of {workout.name}"
			>
				{#each workout.recaps as recap (recap.id)}
					<li><SessionRecapCard {recap} named={false} /></li>
				{/each}
			</ul>
		</div>
	{/if}
</li>
