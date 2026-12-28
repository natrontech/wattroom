<script lang="ts">
	import { people } from '#lib/people.svelte.ts';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	// What a session left behind (ADR-0034): who was here, when they came, and
	// how long they stayed. The only durable thing a session leaves the crew,
	// and so the only entry with a border — everything around it stays as
	// quiet as it is now.
	//
	// Chrome, not live data (ADR-0005): --color-neon draws the edge and the
	// header and nothing here glows. The --color-watt pips mark riders who
	// rode, at rest.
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
	import Clock from '@lucide/svelte/icons/clock';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';

	let { recap }: { recap: SessionRecap } = $props();

	const bars = $derived(recapBars(recap));
</script>

<details
	class="border-neon/25 bg-surface-raised/40 group @container rounded-lg border"
>
	<summary
		class="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs"
	>
		<Clock size={13} class="text-neon shrink-0" />
		<!-- Under the name in a narrow card: beside it the day, the riders and
		     the length left the name a word. -->
		<span
			class="flex min-w-0 flex-1 flex-col gap-x-2 @md:flex-row @md:justify-between"
		>
			<span class="min-w-0 truncate font-medium">
				{recap.workout || 'Session'} ended
			</span>
			<span class="text-muted shrink-0 tabular-nums">
				{recapSummary(recap)}
			</span>
		</span>
		<ChevronDown
			size={13}
			class="text-muted shrink-0 transition-transform group-open:rotate-180"
		/>
	</summary>

	<div class="border-neon/15 border-t px-3 py-3">
		<p class="text-muted mb-2 text-[11px] tabular-nums">
			{formatTime(recap.startedAt)} – {formatTime(recap.endedAt)}
		</p>
		<ul class="grid gap-1.5">
			{#each bars as bar (bar.id)}
				<li class="flex items-center gap-2 text-[11px]">
					<span
						class="size-1.5 shrink-0 rounded-full {bar.rode
							? 'bg-watt'
							: 'border-muted/60 border'}"
						aria-hidden="true"
					></span>
					<span class="flex w-16 shrink-0 items-center gap-0.5 @md:w-40">
						<span class="truncate">{bar.rider}</span>
						<StatusMark line={people.face(bar.id)?.statusLine} size={10} />
					</span>
					<!-- The bar is the sentence: where it starts says when they
					     arrived, without anyone reading a number. -->
					<span class="bg-muted/10 relative h-2 min-w-0 flex-1 rounded-full">
						<span
							class="absolute inset-y-0 rounded-full {bar.rode
								? 'bg-watt/60'
								: 'bg-muted/40'}"
							style="left: {bar.left}%; width: {bar.width}%"
						></span>
					</span>
					<span class="text-muted w-14 shrink-0 text-right tabular-nums">
						{bar.stayed}
					</span>
				</li>
			{/each}
		</ul>
		{#if recap.rideId}
			<a
				href="/history/{recap.rideId}"
				class="text-ink mt-3 inline-flex items-center gap-1 text-[11px] underline-offset-2 hover:underline"
			>
				Your numbers from this session <ArrowRight
					size={12}
					class="text-neon"
				/>
			</a>
		{/if}
		<p class="text-muted-dim mt-2 flex items-center gap-3 text-[10px]">
			<span class="flex items-center gap-1">
				<span class="bg-watt size-1.5 rounded-full" aria-hidden="true"></span>
				rode
			</span>
			<span class="flex items-center gap-1">
				<span
					class="border-muted/60 size-1.5 rounded-full border"
					aria-hidden="true"
				></span>
				here, did not ride
			</span>
		</p>
	</div>
</details>
