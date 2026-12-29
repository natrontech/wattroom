<script lang="ts">
	// What a crew adds up to (#995, RESEARCH.md §14.4/§14.7), on its Members
	// page: time ridden together, its streak, its sessions against its own last
	// month, and the viewer's own turnout. Sums and your own dots; nobody is
	// ordered here. A figure with nothing to say yet is left out, and all of
	// them before the crew's first session.
	import Stat from '#lib/components/Stat.svelte';
	import type { Together } from '#lib/crew-types.ts';

	let {
		together,
		streakWeeks,
	}: {
		together?: Together | null;
		streakWeeks: number;
	} = $props();

	const hours = $derived(Math.round((together?.seconds ?? 0) / 3600));
	const now = $derived(together?.sessionsThisMonth ?? 0);
	const then = $derived(together?.sessionsLastMonth ?? 0);
	const attended = $derived(together?.attended ?? []);
	const been = $derived(attended.filter(Boolean).length);
</script>

{#if hours || streakWeeks || now || then || attended.length}
	<dl class="flex flex-wrap items-end gap-x-10 gap-y-5 sm:gap-x-14">
		{#if hours}
			<Stat label="ridden together" value={hours.toLocaleString()} unit="h" />
		{/if}
		{#if streakWeeks}
			<Stat
				label="in a row"
				value={String(streakWeeks)}
				unit={streakWeeks === 1 ? 'week' : 'weeks'}
			/>
		{/if}
		{#if now || then}
			<!-- Describe, never grade (RESEARCH.md §14.8): the crew beside its own
			     last month, with no arrow that reads as a verdict on a quiet one. -->
			<Stat
				label={then ? `this month, ${then} last month` : 'this month'}
				value={String(now)}
				unit={now === 1 ? 'session' : 'sessions'}
			/>
		{/if}
		{#if attended.length}
			<div class="flex min-w-0 flex-col-reverse gap-1.5">
				<dt class="text-muted text-[13px] leading-5">
					You, last {attended.length === 1
						? 'session'
						: `${attended.length} sessions`}
				</dt>
				<dd class="flex h-6 flex-wrap items-center gap-1.5">
					<span class="sr-only">{been} of {attended.length}</span>
					{#each attended as here, i (i)}
						<!-- A dim fill, not a thin ring: a 10 px outline disappears at
						     the arm's length this screen is read from (ux.md). -->
						<span
							class="size-2.5 rounded-full {here ? 'bg-neon' : 'bg-muted/30'}"
							aria-hidden="true"
						></span>
					{/each}
				</dd>
			</div>
		{/if}
	</dl>
{/if}
