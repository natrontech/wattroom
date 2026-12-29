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
			<!-- Your answer is a state, not a call to act: ticked and ringed,
			     never the page's filled button; the other word steps back. -->
			<button
				onclick={() => onChoose(word)}
				aria-pressed={yours}
				class="btn btn-secondary px-3 py-1.5 {yours
					? 'ring-ink/35 ring-1'
					: plan.yourAnswer
						? 'text-muted hover:text-ink'
						: ''}"
			>
				{#if yours}<Check size={14} />{/if}
				{word === 'in' ? "I'm in" : "I'm out"}
			</button>
		{/each}
	</div>
	{#if roster.length}
		<details class="group text-muted min-w-0 flex-1 basis-40 text-[13px]">
			<summary
				class="hover:text-ink flex min-h-8 cursor-pointer list-none items-center gap-1 pointer-coarse:min-h-11"
			>
				<span class="block min-w-0 break-words first-letter:uppercase">
					{summary}
				</span>
				<ChevronDown
					size={13}
					class="shrink-0 transition-transform duration-(--dur-quick) group-open:rotate-180"
				/>
			</summary>
			<dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 pb-1">
				{#each roster as group (group.word)}
					<dt class="first-letter:uppercase">{group.word}</dt>
					<dd class="text-ink min-w-0 break-words">{group.names}</dd>
				{/each}
			</dl>
		</details>
	{:else}
		<p
			class="text-muted flex min-h-8 min-w-0 flex-1 basis-40 items-center text-[13px] pointer-coarse:min-h-11"
		>
			<span class="block min-w-0 break-words first-letter:uppercase">
				{summary}
			</span>
		</p>
	{/if}
</div>
