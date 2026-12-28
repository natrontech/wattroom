<script lang="ts">
	// What YOU have done with others here (#993), as figures. The server counted
	// all of it to judge achievements and then threw the numbers away; this is
	// where the count itself becomes readable. Counts still at zero are left out.
	//
	// Your own case only, and the server enforces it: four of these counts are
	// the integers Lounge Lizard, DJ, Crew Chief and Sprint Snob are judged
	// from, which ADR-0027 keeps private even once the badge is earned — "a
	// badge is a binary, never the value that earned it". #1025 asks whether
	// that should change; until it does, no caller passes someone else's.
	//
	// Wording is locked (docs/SPEC.md): the server cannot hear who talks, so
	// presence is measured, and every surface says "in voice" — never
	// "talking", and never a microphone.
	import Stat from '#lib/components/Stat.svelte';
	import { formatDuration } from '#lib/format.ts';
	import { ACHIEVEMENTS } from './catalogue';
	import { RIDER_COUNTS, type TrophyCounts } from './trophies';

	let { counts }: { counts: TrophyCounts } = $props();

	const badge = new Map(ACHIEVEMENTS.map((a) => [a.key, a.name]));
	const rows = $derived(RIDER_COUNTS.filter((row) => counts[row.key] > 0));

	// formatDuration takes seconds and says "9 h 40"; the ledger counts blocks
	// of whole minutes.
	const show = (row: (typeof RIDER_COUNTS)[number]) =>
		row.hours
			? formatDuration(counts[row.key] * 60)
			: counts[row.key].toLocaleString();
</script>

{#if rows.length > 0}
	<section>
		<h2 class="section-title">Together</h2>
		<dl class="mt-5 flex flex-wrap gap-x-10 gap-y-6">
			{#each rows as row (row.key)}
				<div
					title={row.achievement
						? `Counts toward ${badge.get(row.achievement)}`
						: undefined}
				>
					<Stat label={row.label} value={show(row)} />
				</div>
			{/each}
		</dl>
	</section>
{/if}
