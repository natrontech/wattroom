<script lang="ts">
	// Being there is not a role (#450): two words, no maybe, and aria-pressed
	// says which is yours; beside them, SPEC's tally. The crew's Home and
	// Schedule and a voice channel's plan card (#2606) draw the same row.
	// The tally opens the names it leaves out — for the plan's organiser, who
	// is out and who has not answered (#2797).
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import {
		rosterOf,
		rsvpSummary,
		tallyOf,
		whoIsInOf,
		type PlanAnswers,
		type RsvpAnswer,
	} from '#lib/session/rsvp.ts';

	let {
		plan,
		onChoose,
	}: { plan: PlanAnswers; onChoose: (word: RsvpAnswer) => void } = $props();
	const roster = $derived(rosterOf(plan));
	const summary = $derived(rsvpSummary(tallyOf(plan), whoIsInOf(plan)));
</script>

<div class="flex flex-wrap items-start gap-x-3 gap-y-1">
	<div class="flex gap-2">
		{#each ['in', 'out'] as const as word (word)}
			{@const yours = plan.yourAnswer === word}
			<!-- Your answer is a state, not a call to act: ticked and tinted,
			     never the page's filled button. -->
			<button
				onclick={() => onChoose(word)}
				aria-pressed={yours}
				class="btn btn-secondary btn-xs {yours
					? 'bg-ink/10 border-muted font-medium'
					: ''}"
			>
				{#if yours}<Check size={13} />{/if}
				{word === 'in' ? "I'm in" : "I'm out"}
			</button>
		{/each}
	</div>
	{#if roster.length}
		<details class="group text-muted min-w-0 flex-1 basis-36 text-xs">
			<summary
				class="hover:text-ink flex min-h-7.5 cursor-pointer list-none items-center gap-1 pointer-coarse:min-h-11"
			>
				<span class="min-w-0">{summary}</span>
				<ChevronDown
					size={13}
					class="shrink-0 transition-transform duration-(--dur-quick) group-open:rotate-180"
				/>
			</summary>
			<dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 pb-1">
				{#each roster as group (group.word)}
					<dt>{group.word}</dt>
					<dd class="text-ink">{group.names}</dd>
				{/each}
			</dl>
		</details>
	{:else}
		<p
			class="text-muted flex min-h-7.5 min-w-0 flex-1 basis-36 items-center text-xs pointer-coarse:min-h-11"
		>
			{summary}
		</p>
	{/if}
</div>
