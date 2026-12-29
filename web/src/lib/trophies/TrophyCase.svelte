<script lang="ts">
	// The trophy case (#1330): your level's receipts — the badges and medals,
	// what you have done with others, and where the XP came from. It was a page
	// of its own; it is the own rider's page now (identity, not settings). The
	// numbers it used to lead with are that page's: the level sits in its
	// header and energy beside the rides, so the case says neither twice.
	import EmptyState from '#lib/components/EmptyState.svelte';
	import { MEDAL_KINDS } from '#lib/medals.ts';
	import BadgeGrid from '#lib/trophies/BadgeGrid.svelte';
	import MedalGrid from '#lib/trophies/MedalGrid.svelte';
	import RiderCounts from '#lib/trophies/RiderCounts.svelte';
	import {
		MEDAL_COUNT_KEY,
		XP_SOURCES,
		type Trophies,
	} from '#lib/trophies/trophies.ts';

	let { trophies }: { trophies: Trophies } = $props();

	// One empty state for the whole case (ux.md): a rider with no XP has
	// nothing counted either.
	const nothingYet = $derived(
		trophies.xp.total === 0 && trophies.energyKj === 0,
	);
	const medals = $derived(
		MEDAL_KINDS.map((kind): [string, number] => [
			kind,
			trophies.medals[MEDAL_COUNT_KEY[kind]],
		]).filter(([, count]) => count > 0),
	);
</script>

{#if nothingYet}
	<EmptyState>
		Every kJ you ride is an XP. Your first ride starts the count.
		{#snippet cta()}
			<a href="/ride?alone" class="btn btn-primary">Ride alone</a>
		{/snippet}
	</EmptyState>
{:else}
	<div>
		<BadgeGrid achievements={trophies.achievements} />
		{#if medals.length === 0}
			<p class="text-muted mt-6 text-sm">
				Medals come from sessions of three or more.
			</p>
		{/if}
	</div>
	{#if medals.length > 0}<MedalGrid {medals} />{/if}

	<RiderCounts counts={trophies.counts} />

	<!-- The rules are looked up, not read on every visit: folded. -->
	<details class="border-frame border-t">
		<summary class="cursor-pointer py-3.5">
			<h2 class="inline text-sm font-medium">Where XP comes from</h2>
		</summary>
		<ul class="divide-frame divide-y">
			{#each XP_SOURCES as row (row.key)}
				<li class="setting-row">
					<span class="min-w-0">
						<span class="block text-sm">{row.source}</span>
						<span class="text-muted block text-[13px]">{row.rule}</span>
					</span>
					<span class="num shrink-0 text-sm font-semibold">
						{(trophies.xp[row.key] ?? 0).toLocaleString()} XP
					</span>
				</li>
			{/each}
			<li class="setting-row text-sm font-medium">
				All together
				<span class="num shrink-0 font-bold">
					{trophies.xp.total.toLocaleString()} XP
				</span>
			</li>
		</ul>
	</details>
{/if}
