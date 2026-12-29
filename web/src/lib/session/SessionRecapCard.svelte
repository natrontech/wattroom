<script lang="ts">
	import { people } from '#lib/people.svelte.ts';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	// What a session left behind (ADR-0034): who was here, when they came, and
	// how long they stayed. A row that opens; the list around it draws the
	// lines between two of them.
	//
	// Chrome, not live data (ADR-0005): nothing here glows and nothing is
	// watt, because nobody in it is riding any more.
	//
	// The card carries no numbers and is not about to (ADR-0034, point 2) —
	// but the session did produce some, and every one of them is already on
	// the rider's own ride page. So the card ends with the way there (#1560):
	// your ride, never anybody else's, and only when you rode.
	//
	// A <details> rather than a toggle: collapsed by default is what the
	// element already does, and it opens without a line of JavaScript.
	import { formatTime } from '#lib/format.ts';
	import type { SessionRecap } from '#lib/protocol.ts';
	import { recapBars, recapSummary } from '#lib/session/recap.ts';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';

	let {
		recap,
		named = true,
	}: {
		recap: SessionRecap;
		/** Off in a list that is all one workout, where the day tells them apart. */
		named?: boolean;
	} = $props();

	const bars = $derived(recapBars(recap));
</script>

<details class="group @container">
	<summary
		class="hover:bg-ink/5 -mx-2 flex min-h-12 cursor-pointer list-none items-center gap-3 rounded px-2 py-2"
	>
		<!-- Under the name in a narrow row: beside it the day, the riders and
		     the length left the name a word. -->
		<span
			class="flex min-w-0 flex-1 flex-col gap-x-4 @lg:flex-row @lg:items-baseline @lg:justify-between"
		>
			{#if named}
				<span
					class="min-w-0 truncate text-sm font-medium"
					title={recap.workout || 'Session'}
				>
					{recap.workout || 'Session'}
				</span>
			{/if}
			<span class="text-muted shrink-0 text-[13px] tabular-nums">
				{recapSummary(recap)}
			</span>
		</span>
		<ChevronDown
			size={15}
			class="text-muted shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
		/>
	</summary>

	<div class="pt-1 pb-4">
		<ul class="grid gap-2">
			{#each bars as bar (bar.id)}
				<li class="flex items-center gap-3 text-[13px]">
					<span
						class="flex w-20 shrink-0 items-center gap-0.5 @md:w-40 {bar.rode
							? ''
							: 'text-muted'}"
					>
						<span class="truncate" title={bar.rider}>{bar.rider}</span>
						<StatusMark line={people.face(bar.id)?.statusLine} size={11} />
					</span>
					<!-- The bar is the sentence: where it starts says when they
					     arrived, without anyone reading a number. -->
					<span class="bg-ink/8 relative h-2 min-w-0 flex-1 rounded-full">
						<span
							class="absolute inset-y-0 rounded-full {bar.rode
								? 'bg-neon'
								: 'bg-muted/50'}"
							style="left: {bar.left}%; width: {bar.width}%"
						></span>
					</span>
					<span class="text-muted w-14 shrink-0 text-right tabular-nums">
						{bar.stayed}
					</span>
				</li>
			{/each}
		</ul>
		<div
			class="text-muted mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums"
		>
			<span>
				{formatTime(recap.startedAt)} – {formatTime(recap.endedAt)}
			</span>
			{#if bars.some((bar) => !bar.rode)}
				<!-- Named only where there is one: every other bar is a ride. -->
				<span class="flex items-center gap-1.5">
					<span class="bg-muted/50 h-2 w-3 rounded-full" aria-hidden="true"
					></span>
					Here, did not ride
				</span>
			{/if}
			{#if recap.rideId}
				<a
					href="/history/{recap.rideId}"
					class="btn-link link-standalone ml-auto gap-1 text-[13px] pointer-coarse:min-h-11"
				>
					Your ride <ArrowRight size={13} />
				</a>
			{/if}
		</div>
	</div>
</details>
