<script lang="ts">
	// The trophy case (#467): a rider's own medals and their badges. Pure —
	// hand it a Trophies payload and it draws. The own rider page's trophy case uses it (#1330);
	// rider's page shows BadgeGrid alone, because these medal counts are
	// lifetime and ADR-0024 lets that page show only the ones from crews you
	// share (#701).
	import Award from '@lucide/svelte/icons/award';
	import { MEDAL_KINDS, MEDAL_META } from '#lib/medals.ts';
	import BadgeGrid from './BadgeGrid.svelte';
	import { MEDAL_COUNT_KEY, type Trophies } from './trophies';

	let { trophies }: { trophies: Trophies } = $props();

	const medalTotal = $derived(
		MEDAL_KINDS.reduce(
			(n, kind) => n + trophies.medals[MEDAL_COUNT_KEY[kind]],
			0,
		),
	);
</script>

<section>
	<div class="flex items-baseline gap-3">
		<h2 class="eyebrow">Medals</h2>
		<span class="text-muted-dim text-[11px]">
			{medalTotal === 0
				? 'awarded after group sessions of three or more'
				: `${medalTotal} from group sessions`}
		</span>
	</div>
	<ul class="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
		{#each MEDAL_KINDS as kind (kind)}
			{@const n = trophies.medals[MEDAL_COUNT_KEY[kind]]}
			<li class="panel">
				<p class="eyebrow flex items-center gap-1">
					<Award size={11} class="shrink-0" />
					{MEDAL_META[kind].name}
				</p>
				<!-- None yet reads in the count, not a faded card (#2888). -->
				<p
					class="font-display text-2xl font-bold tabular-nums {n === 0
						? 'text-muted'
						: ''}"
				>
					{n}
				</p>
				<p class="text-muted text-[11px]">{MEDAL_META[kind].criterion}</p>
			</li>
		{/each}
	</ul>
</section>

<BadgeGrid achievements={trophies.achievements} />
