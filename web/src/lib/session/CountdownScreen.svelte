<script lang="ts">
	import type { Snippet } from 'svelte';
	import Ridges from '#lib/components/Ridges.svelte';

	/**
	 * The count-in, on every riding surface (ADR-0046's parity rule, #1800).
	 * Built for the session's shared countdown and lifted out of the Training
	 * place when a solo ride got its own: one screen, so counting in looks the
	 * same whether ten people are waiting or nobody is.
	 *
	 * Read at three metres by someone already clipped in — one digit, nothing
	 * else moving, before the same still range the ride then stands in. The digit is a count to the start, not a measured reading,
	 * so it is drawn in ink and does not glow (G2, ADR-0005: watt marks live
	 * data and is the only thing that glows).
	 */
	interface Props {
		/** Seconds left. */
		remaining: number;
		/** What is about to start — the workout's name. */
		title: string;
		/** One quiet line under the title: who is riding, or what is first up. */
		note?: string;
		/** Whatever can still be done about it — end it, cancel it. */
		controls?: Snippet;
		/** One line, for a page that is not the ride (#2599): the voice
		 *  channel's lobby, where riders who stayed get the count-in too. */
		compact?: boolean;
		/** How it fills its page: a riding page undoes its own padding. */
		class?: string;
	}
	let {
		remaining,
		title,
		note,
		controls,
		compact = false,
		class: extra = 'rounded-2xl',
	}: Props = $props();
</script>

{#if compact}
	<div class="flex items-baseline gap-3">
		<p class="sr-only" role="status">
			Starting {title || 'the session'} in a moment
		</p>
		<span
			aria-hidden="true"
			class="font-display text-ink text-5xl leading-none font-bold tabular-nums"
		>
			{remaining}
		</span>
		<span class="min-w-0">
			<span class="text-muted block text-[13px]">Starting</span>
			<span class="block truncate text-base font-semibold" {title}>
				{title}
			</span>
		</span>
	</div>
{:else}
	<!-- `flex-1` so the count-in fills the ride page's column, where the
     surrounding main is a flex-col and a bare `h-full` collapses to the
     digit's own height; ignored by the Training place's grid parent. -->
	<div
		class="flat-sky relative grid h-full min-h-0 flex-1 place-items-center overflow-hidden forced-colors:bg-[Canvas] {extra}"
	>
		<Ridges />
		<!-- Announced once (#1970): the start is the biggest state change in the
	     product, and a reader heard only the cue. The ticking digit is hidden
	     from it, or the whole block re-reads every second. -->
		<p class="sr-only" role="status">
			Starting {title || 'the session'} in a moment
		</p>
		<div class="relative px-4 py-8 text-center">
			<p class="text-ink/75 text-lg">Starting</p>
			<p
				aria-hidden="true"
				data-testid="count-in"
				class="font-display text-ink text-[10rem] leading-none font-bold tabular-nums"
			>
				{remaining}
			</p>
			<p class="mt-4 text-2xl font-bold text-balance break-words">{title}</p>
			{#if note}
				<p class="text-ink/75 num mt-1 text-base">{note}</p>
			{/if}
			{#if controls}
				<div class="mt-4 flex justify-center">{@render controls()}</div>
			{/if}
		</div>
	</div>
{/if}
