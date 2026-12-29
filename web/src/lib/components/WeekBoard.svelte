<script lang="ts">
	import { people } from '#lib/people.svelte.ts';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	// The weekly board (ADR-0036) on the crew's Members page: this week only,
	// and only because someone turned it on. Category sits beside each name
	// because it says who is comparable — the useful half of a rank without the
	// ordering doing the talking.
	import { account } from '#lib/account.svelte.ts';
	import type { BoardRow } from '#lib/crew-types.ts';

	let { rows }: { rows: BoardRow[] } = $props();
</script>

<section>
	<div class="flex items-baseline justify-between gap-3">
		<h2 class="section-title">This week</h2>
		<p class="text-muted text-[13px]">Resets Monday</p>
	</div>
	{#if rows.length === 0}
		<p class="text-muted mt-1 text-sm">Nobody on the board has ridden yet.</p>
	{:else}
		<ol class="divide-frame mt-1 divide-y">
			{#each rows as row, i (row.id)}
				{@const you = row.id === account.me?.id}
				<li
					class="flex min-h-11 items-center gap-3 py-2 text-sm {you
						? 'font-semibold'
						: ''}"
				>
					<span class="text-muted num w-4 shrink-0">{i + 1}</span>
					<span class="flex min-w-0 flex-1 items-center gap-1.5">
						<span class="truncate" title={row.displayName}>
							{row.displayName}
						</span>
						<StatusMark line={people.face(row.id)?.statusLine} size={12} />
						{#if row.category}
							<span
								class="text-muted shrink-0 text-[13px] font-normal"
								title="Category: who you are comparable with"
							>
								{row.category}
							</span>
						{/if}
					</span>
					<span class="num shrink-0">
						{row.kj.toLocaleString()}
						<span class="text-muted text-xs font-normal">kJ</span>
					</span>
				</li>
			{/each}
		</ol>
	{/if}
</section>
