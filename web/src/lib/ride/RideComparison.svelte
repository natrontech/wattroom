<script lang="ts">
	// This ride against your own best of it (#996). The only comparison on the
	// ride page that needs no privacy argument: no other rider's data is
	// involved, so it touches nothing rides-private-by-default protects.
	//
	// Describe, never grade (ADR-0016). A negative delta takes the muted token,
	// never --color-danger: danger means something is wrong, and a lighter day
	// is not wrong.
	import Banner from '#lib/components/Banner.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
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
		<h2 class="eyebrow">Against your best</h2>
		<!-- ADR-0016: every load-derived surface says what it is scoped to. -->
		<span class="text-muted-dim text-[11px]">based on your WattRoom rides</span>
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
		<p class="text-muted mt-3 text-xs" aria-busy="true">Loading your rides…</p>
	{:else if !best}
		<div class="mt-3">
			<EmptyState>
				First time you have ridden {riddenName(ride)}. Ride it again and this is
				where the two sit side by side.
			</EmptyState>
		</div>
	{:else}
		<div class="panel panel-flush mt-3 overflow-x-auto">
			<table
				class="w-full text-sm max-sm:[&_:is(td,th)]:px-2 [&_td]:whitespace-nowrap"
			>
				<thead>
					<tr class="eyebrow text-left">
						<th class="px-4 py-2"></th>
						<th class="px-4 py-2 text-right whitespace-nowrap">this ride</th>
						<th class="px-4 py-2 text-right">your best · {bestWhen}</th>
						<th class="px-4 py-2 text-right">Δ</th>
					</tr>
				</thead>
				<tbody>
					{#each rows as row (row.label)}
						<tr class="border-ink/5 border-t">
							<td class="text-muted px-4 py-2 text-xs">{row.label}</td>
							<td
								class="font-display px-4 py-2 text-right font-semibold tabular-nums"
							>
								{row.today}
							</td>
							<td class="text-muted px-4 py-2 text-right tabular-nums">
								{row.best}
							</td>
							<td class="text-muted px-4 py-2 text-right text-xs tabular-nums">
								{row.delta}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}

	{#if curve}
		<p class="text-muted mt-3 text-xs">{curve}</p>
	{/if}
</section>
