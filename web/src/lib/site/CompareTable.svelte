<script lang="ts">
	import { OURS, type Rival } from './rivals';
	import { CHECKED, monthYear } from './seo';

	// WattRoom beside one rival or several, row by row (#2995). On a phone each
	// row is a block, its products named beside their answers, so nothing
	// scrolls sideways; the roles are spelled out because `display` drops them.
	// `brief` keeps the rows with a short answer, for the landing.
	let { rivals, brief = false }: { rivals: readonly Rival[]; brief?: boolean } =
		$props();

	const all: { key: keyof typeof OURS & keyof Rival; label: string }[] = [
		{ key: 'price', label: 'Price' },
		{ key: 'runsOn', label: 'Runs on' },
		{ key: 'together', label: 'One workout, together' },
		{ key: 'voice', label: 'Talking while you ride' },
		{ key: 'world', label: 'Virtual world' },
		{ key: 'openSource', label: 'Open source' },
	];
	const rows = $derived(
		brief
			? all.filter((r) => ['price', 'voice', 'openSource'].includes(r.key))
			: all,
	);
</script>

{#snippet named(name: string)}
	<span class="text-muted sm:hidden" aria-hidden="true">{name}</span>
{/snippet}

<!-- svelte-ignore a11y_no_redundant_roles -->
<table
	role="table"
	class="w-full border-collapse text-left text-sm max-sm:block sm:table-fixed"
>
	<caption class="sr-only">WattRoom beside other apps</caption>
	<thead role="rowgroup" class="max-sm:sr-only">
		<tr role="row" class="border-frame border-b">
			<th role="columnheader" scope="col" class="w-36 py-3 pr-4">
				<span class="sr-only">What</span>
			</th>
			<th
				role="columnheader"
				scope="col"
				class="bg-surface-raised rounded-t-lg px-5 py-4 text-base font-semibold"
			>
				WattRoom
			</th>
			{#each rivals as r (r.slug)}
				<th
					role="columnheader"
					scope="col"
					class="px-5 py-4 text-base font-semibold"
				>
					<a href="/vs/{r.slug}" class="hover:underline">{r.name}</a>
				</th>
			{/each}
		</tr>
	</thead>
	<tbody role="rowgroup" class="max-sm:block">
		{#each rows as row (row.key)}
			<tr
				role="row"
				class="border-frame max-sm:block max-sm:py-4 max-sm:not-last:border-b sm:border-b sm:last:border-0"
			>
				<th
					role="rowheader"
					scope="row"
					class="py-4 pr-4 align-top font-medium max-sm:block max-sm:pt-0 max-sm:pb-2 max-sm:text-base"
				>
					{row.label}
				</th>
				<td
					role="cell"
					class="sm:bg-surface-raised py-1.5 align-top font-medium max-sm:grid max-sm:grid-cols-[6.5rem_1fr] max-sm:gap-3 sm:px-5 sm:py-4"
				>
					{@render named('WattRoom')}{OURS[row.key]}
				</td>
				{#each rivals as r (r.slug)}
					<td
						role="cell"
						class="text-muted py-1.5 align-top max-sm:grid max-sm:grid-cols-[6.5rem_1fr] max-sm:gap-3 sm:px-5 sm:py-4"
					>
						{@render named(r.name)}{r[row.key]}
					</td>
				{/each}
			</tr>
		{/each}
	</tbody>
</table>
<p class="text-muted mt-4 text-xs">
	Checked {monthYear(CHECKED)} against each product’s own pages. We make WattRoom.
</p>
