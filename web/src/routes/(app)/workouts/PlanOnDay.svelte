<script lang="ts">
	/**
	 * Put a workout on a day of the rider's own plan (#4615), or move one that
	 * is on another: seven big buttons, today first, and a date for later. No
	 * typing, no time: a plan is a day.
	 */
	import Modal from '#lib/components/Modal.svelte';
	import { toasts } from '#lib/toast.svelte.ts';
	import {
		dayLabel,
		localDay,
		myPlan,
		PLAN_AHEAD_DAYS,
		weekFrom,
		type PlannedRide,
		type PlanWhat,
	} from '#lib/workout/plan.svelte.ts';

	let {
		name,
		what,
		moving,
		onclose,
	}: {
		name: string;
		/** What goes on the day; or `moving`, a ride that is on one. */
		what?: PlanWhat;
		moving?: PlannedRide;
		onclose: () => void;
	} = $props();

	const plan = myPlan();
	const now = new Date();
	const latest = weekFrom(now, PLAN_AHEAD_DAYS).at(-1);
	let busy = $state(false);

	async function pick(day: string) {
		busy = true;
		const from = moving?.day;
		const err = moving
			? await plan.move(moving.id, day)
			: what
				? await plan.plan(what, day)
				: null;
		busy = false;
		if (err) {
			toasts.push(err, { tone: 'error' });
			return;
		}
		const id = moving?.id;
		toasts.push(
			`“${name}” ${moving ? 'moved to' : 'planned for'} ${dayLabel(day, now).replace(/^To/, 'to')}.`,
			id && from && from >= localDay(now)
				? {
						undo: () =>
							void plan.move(id, from).then((e) => {
								if (e) toasts.push(e, { tone: 'error' });
							}),
					}
				: undefined,
		);
		onclose();
	}
</script>

<Modal
	label={moving ? 'Move to another day' : 'Plan it on a day'}
	{onclose}
	class="max-w-sm"
>
	<h2 class="section-title break-words">
		{moving ? 'Move' : 'Plan'}
		{name}
	</h2>
	<p class="text-muted mt-1 text-sm">Only you see your plan.</p>
	<div class="mt-4 grid grid-cols-2 gap-2">
		{#each weekFrom(now) as day (day)}
			<button
				disabled={busy || day === moving?.day}
				onclick={() => void pick(day)}
				class="btn btn-secondary first:col-span-2"
			>
				{dayLabel(day, now)}
			</button>
		{/each}
	</div>
	<label class="text-muted mt-4 block text-[13px]">
		Or a later day
		<input
			type="date"
			min={localDay(now)}
			max={latest}
			disabled={busy}
			onchange={(e) => {
				const input = e.currentTarget;
				if (input.value && input.checkValidity()) void pick(input.value);
			}}
			class="input num mt-1.5 w-full min-w-0"
		/>
	</label>
</Modal>
