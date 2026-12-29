<script lang="ts">
	import type { RaceBracket } from '#lib/protocol.ts';
	import { account } from '#lib/account.svelte.ts';
	import { confirmWeight as sendConfirm } from '#lib/profile-sync.svelte.ts';
	import { finishMark, unrankedWhy, yoursFirst } from './closing-card';

	// The race's section of the closing card (#3779, ADR-0067): per Category,
	// yours first; never stored. Nothing here is live, so nothing is in watt.
	let { results, you }: { results: RaceBracket[]; you: string } = $props();

	const brackets = $derived(yoursFirst(results, you));
	let confirm = $state<'idle' | 'busy' | 'done'>('idle');
	let error = $state<string | null>(null);

	// The commissaire's tap (#3629).
	async function confirmWeight() {
		confirm = 'busy';
		error = await sendConfirm();
		confirm = error ? 'idle' : 'done';
	}
</script>

<section class="lg:col-span-2" data-testid="race-results">
	<h2 class="section-title">Race results</h2>
	{#each brackets as bracket (bracket.category)}
		{@const placed = bracket.placed ?? []}
		{@const unranked = bracket.unranked ?? []}
		<div class="mt-4" data-testid="race-bracket">
			<h3 class="eyebrow">
				Category {bracket.category}
			</h3>
			{#if bracket.alone}
				{@const lone = [...placed, ...unranked][0]}
				<p class="text-muted mt-1 text-[13px]">
					{lone?.riderId === you ? 'You' : lone?.name} rode alone in {bracket.category}.
				</p>
			{/if}
			<ol class="divide-frame mt-1 divide-y">
				{#each placed as finisher, i (finisher.riderId)}
					<li
						class="flex items-baseline gap-3 py-2.5 text-sm"
						data-testid="race-placed"
					>
						{#if !bracket.alone}
							<span class="num w-6 shrink-0 text-lg leading-none font-bold">
								{i + 1}
							</span>
						{/if}
						<span
							class="min-w-0 truncate {finisher.riderId === you
								? 'font-semibold'
								: ''}"
							title={finisher.name}
						>
							{finisher.riderId === you ? 'You' : finisher.name}
						</span>
						<span class="num ml-auto shrink-0 font-bold">
							{finishMark(finisher)}
						</span>
					</li>
				{/each}
			</ol>
			{#if unranked.length > 0}
				<ul class="divide-frame border-frame divide-y border-t">
					{#each unranked as finisher (finisher.riderId)}
						<li class="py-2.5 text-sm" data-testid="race-unranked">
							<div class="flex items-baseline gap-3">
								<span
									class="min-w-0 truncate {finisher.riderId === you
										? 'font-semibold'
										: ''}"
									title={finisher.name}
								>
									{finisher.riderId === you ? 'You' : finisher.name}
								</span>
								<span class="text-muted shrink-0 text-xs">Unranked</span>
								<span class="num ml-auto shrink-0">{finishMark(finisher)}</span>
							</div>
							{#if finisher.riderId === you && finisher.why}
								{@const told = unrankedWhy(finisher.why)}
								<p class="text-muted mt-1 text-[13px]">{told.text}</p>
								{#if told.way === 'confirm'}
									<div class="mt-2 flex flex-wrap items-center gap-3">
										{#if confirm === 'done'}
											<p class="text-[13px]">
												Confirmed. The next race places you.
											</p>
										{:else if account.me}
											<button
												onclick={confirmWeight}
												disabled={confirm === 'busy'}
												class="btn btn-secondary btn-lg"
											>
												Still {account.me.weightKg} kg? That's right
											</button>
										{/if}
										{#if error}
											<p class="text-danger text-[13px]" role="alert">
												{error}
											</p>
										{/if}
									</div>
								{:else if told.way}
									<a href={told.way.href} class="btn btn-secondary btn-lg mt-2">
										{told.way.label}
									</a>
								{/if}
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/each}
</section>
