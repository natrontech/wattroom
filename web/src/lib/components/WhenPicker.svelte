<script lang="ts">
	// The crew-ride when-picker (#180): rides get planned days ahead, so a
	// chip per day this week plus a time field covers the 95 %, in the kit's
	// language instead of the browser's grey popup. "Later" (#325) hands the
	// remaining 5 % to the native date input rather than growing a calendar.
	import { localDay } from '#lib/workout/plan.svelte.ts';
	import { pickDay, USUAL_TIME } from './when';

	let {
		value = $bindable(''),
		usual = USUAL_TIME,
		timeSet = $bindable(false),
	}: {
		/** datetime-local format (YYYY-MM-DDTHH:MM), like the input it replaces. */
		value?: string;
		/** The time (HH:MM) a day other than today starts on. */
		usual?: string;
		/** The time was chosen, so picking a day keeps it: true once the rider
		 *  types one, and from the start for a plan that already has its time. */
		timeSet?: boolean;
	} = $props();

	const days = $derived.by(() => {
		const out: { label: string; date: string }[] = [];
		const today = new Date();
		for (let i = 0; i < 7; i++) {
			const d = new Date(today);
			d.setDate(today.getDate() + i);
			out.push({
				label:
					i === 0
						? 'Today'
						: i === 1
							? 'Tomorrow'
							: d.toLocaleDateString(undefined, { weekday: 'short' }),
				date: localDay(d),
			});
		}
		return out;
	});

	const picked = $derived(value.split('T')[0] ?? '');
	const time = $derived(value.split('T')[1] ?? usual);

	// The server plans up to three months out; the input says so too.
	const latest = $derived.by(() => {
		const d = new Date();
		d.setMonth(d.getMonth() + 3);
		return localDay(d);
	});
	let showDate = $state(false);
	// A date already outside the week opens the field on its own — otherwise
	// moving a far-off session would look unset.
	const dateOpen = $derived(
		showDate || (!!picked && !days.some((day) => day.date === picked)),
	);

	function setDay(date: string) {
		value = pickDay(date, { setTime: timeSet ? time : undefined, usual });
	}
	// A rejected time says so (#1967): the box used to snap back with no word.
	let timeRefused = $state(false);
	const timeErrorId = `when-time-${Math.random().toString(36).slice(2, 8)}`;
	function setTime(raw: string) {
		const clock = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(raw.trim());
		timeRefused = !clock;
		if (!clock) return;
		timeSet = true;
		value = `${picked || days[0].date}T${String(clock[1]).padStart(2, '0')}:${clock[2]}`;
	}
</script>

<div class="flex flex-wrap items-center gap-1.5">
	<!-- The chips are one choice among seven (#1967): radios, as IconPicker
	     draws the same shape, so the chosen day is not a border colour alone. -->
	<div role="radiogroup" aria-label="day" class="contents">
		{#each days as day (day.date)}
			<button
				type="button"
				role="radio"
				aria-checked={picked === day.date}
				onclick={() => setDay(day.date)}
				class="btn btn-secondary px-2.5 py-1.5 text-[13px] {picked === day.date
					? 'ring-ink/35 bg-ink/14 ring-1'
					: 'text-muted hover:text-ink'}"
			>
				{day.label}
			</button>
		{/each}
	</div>
	{#if dateOpen}
		<input
			type="date"
			value={picked || days[0].date}
			min={days[0].date}
			max={latest}
			onchange={(e) => {
				if (e.currentTarget.value) setDay(e.currentTarget.value);
			}}
			aria-label="Date"
			class="input input-xs text-[13px]"
		/>
	{:else}
		<button
			type="button"
			onclick={() => (showDate = true)}
			class="btn btn-secondary text-muted hover:text-ink px-2.5 py-1.5 text-[13px]"
		>
			Later…
		</button>
	{/if}
	<input
		value={time}
		onchange={(e) => {
			setTime(e.currentTarget.value);
			e.currentTarget.value = value.split('T')[1] ?? time;
		}}
		aria-label="Time"
		aria-invalid={timeRefused ? 'true' : undefined}
		aria-describedby={timeRefused ? timeErrorId : undefined}
		class="input input-xs num w-16 text-center text-[13px] pointer-coarse:w-20"
	/>
	{#if timeRefused}
		<p id={timeErrorId} role="alert" class="text-danger w-full text-[13px]">
			Write a time like 19:30. Kept {time}.
		</p>
	{/if}
</div>
