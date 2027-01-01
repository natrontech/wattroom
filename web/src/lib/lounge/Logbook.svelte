<script lang="ts">
	// The logbook on the cozy room's desk (docs/spec/lounge.md "Your
	// numbers"): the rider's own level, rider streak, hours ridden and voice
	// time, read from GET /api/me/logbook and seen by nobody else. The
	// arcade's game bests are its next page: `arcade` is where they go.
	import type { Snippet } from 'svelte';
	import Banner from '#lib/components/Banner.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import LevelBar from '#lib/components/LevelBar.svelte';
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { api } from '#lib/api.ts';
	import { formatDuration } from '#lib/format.ts';

	interface Book {
		totalXp: number;
		streakWeeks: number;
		rides: number;
		rideSec: number;
		voiceSec: number;
		/** What today's minutes in voice paid, and the most they can. */
		loungeXpToday: number;
		loungeXpCap: number;
	}

	let { onclose, arcade }: { onclose: () => void; arcade?: Snippet } = $props();

	let book = $state<Book | null>(null);
	let error = $state('');
	void api<Book>('/api/me/logbook').then((res) => {
		if (res.ok) book = res.data;
		else error = res.error.message;
	});
</script>

<Modal label="Your logbook" {onclose} class="max-w-md">
	<h2 class="section-title">Your logbook</h2>
	<p class="text-muted mt-1 text-sm">Only you see it.</p>
	{#if error}
		<div class="mt-4"><Banner tone="error">{error}</Banner></div>
	{:else if !book}
		<Skeleton class="mt-4 h-40" />
	{:else}
		<LevelBar xp={book.totalXp} class="mt-4" />
		<section class="mt-5" aria-label="In the lounge today">
			<p class="flex items-baseline justify-between gap-3 text-sm">
				<span class="font-medium">In the lounge today</span>
				<span class="text-muted text-[13px]">
					<span class="num">{book.loungeXpToday} / {book.loungeXpCap}</span> XP
				</span>
			</p>
			<ProgressBar
				class="mt-1.5"
				pct={(book.loungeXpToday / book.loungeXpCap) * 100}
			/>
			<p class="text-muted mt-1.5 text-[13px]">
				1 XP a minute in voice, 2 with company.
			</p>
		</section>
		<dl class="mt-5 grid grid-cols-3 gap-4">
			<div>
				<dt class="text-muted text-[13px]">Rider streak</dt>
				<dd class="font-display text-xl font-bold tabular-nums">
					{book.streakWeeks}<span class="text-muted ml-1 text-sm">
						wk{book.streakWeeks === 1 ? '' : 's'}
					</span>
				</dd>
			</div>
			<div>
				<dt class="text-muted text-[13px]">Ridden</dt>
				<dd class="font-display text-xl font-bold tabular-nums">
					{formatDuration(book.rideSec)}
				</dd>
				<dd class="text-muted text-[13px] tabular-nums">
					{book.rides.toLocaleString()} ride{book.rides === 1 ? '' : 's'}
				</dd>
			</div>
			<div>
				<dt class="text-muted text-[13px]">In voice</dt>
				<dd class="font-display text-xl font-bold tabular-nums">
					{formatDuration(book.voiceSec)}
				</dd>
			</div>
		</dl>
		{#if arcade}
			<section class="mt-5" aria-label="Arcade">
				<h3 class="mb-2 text-sm font-semibold">Arcade</h3>
				{@render arcade()}
			</section>
		{/if}
	{/if}
</Modal>
