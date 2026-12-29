<script lang="ts">
	// This ride against your own best of it (#996). The only comparison on the
	// ride page that needs no privacy argument: no other rider's data is
	// involved, so it touches nothing rides-private-by-default protects.
	//
	// Describe, never grade (ADR-0016). A negative delta takes the muted token,
	// never --color-danger: danger means something is wrong, and a lighter day
	// is not wrong.
	import Banner from '#lib/components/Banner.svelte';
	import type { RideRecord } from '#lib/history.svelte.ts';
	import { compareRows, curveSentence } from './compare';
	import { riddenName, type RideRoad } from './list';

	let {
		ride,
		best,
		loading = false,
		d30,
		d90,
		error = null,
		onRetry,
	}: {
		ride: RideRecord & { road?: RideRoad };
		/** The hardest ride of the same workout over the whole history, from
		 * the server (#1687): scanning one page of the list called a year-old
		 * workout a first. Null when there is none. */
		best: RideRecord | null;
		loading?: boolean;
		/** Why they could not be loaded, when they could not (audit 2026-09-09). */
		error?: string | null;
		onRetry?: () => void;
		d30?: number;
		d90?: number;
	} = $props();

	const rows = $derived(best ? compareRows(ride, best) : []);
	const bestWhen = $derived(
		best
			? new Date(best.startedAt).toLocaleDateString(undefined, {
					month: 'short',
					day: 'numeric',
				})
			: '',
	);
	const curve = $derived(curveSentence(d30 ?? 0, d90 ?? 0));
</script>

<section>
	<div class="flex items-baseline gap-3">
		<h2 class="section-title">Against your best</h2>
		<!-- ADR-0016: every load-derived surface says what it is scoped to. -->
		<span class="text-muted text-[13px]">from your WattRoom rides</span>
	</div>

	{#if error}
		<div class="mt-3">
			<Banner tone="error">
				{error}
				{#snippet action()}
					{#if onRetry}
						<button onclick={onRetry} class="btn-link text-xs">Retry</button>
					{/if}
				{/snippet}
			</Banner>
		</div>
	{:else if loading}
		<p class="text-muted mt-3 text-[13px]" aria-busy="true">
			Loading your rides…
		</p>
	{:else if !best}
		<p class="text-muted mt-2 text-sm">
			Your first {riddenName(ride)}. Ride it again to compare.
		</p>
	{:else}
		<div class="mt-2 overflow-x-auto">
			<table
				class="w-full text-sm [&_:is(td,th)]:py-2 [&_:is(td,th)]:pl-3 [&_:is(td,th):first-child]:pl-0 [&_td]:whitespace-nowrap"
			>
				<thead>
					<tr class="text-muted text-[13px] [&>th]:font-normal">
						<td></td>
						<th class="text-right whitespace-nowrap">This ride</th>
						<th class="text-right">Your best, {bestWhen}</th>
						<th class="text-right">
							<span class="sr-only">difference</span>
						</th>
					</tr>
				</thead>
				<tbody>
					{#each rows as row (row.label)}
						<tr class="border-frame border-t">
							<th
								scope="row"
								class="text-muted text-left text-[13px] font-normal"
							>
								{row.label}
							</th>
							<td class="num text-right font-semibold">
								{row.today}
							</td>
							<td class="text-muted num text-right">
								{row.best}
							</td>
							<td class="text-muted num text-right text-[13px]">
								{row.delta}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}

	{#if curve}
		<p class="text-muted mt-3 text-[13px]">{curve}</p>
	{/if}
</section>
