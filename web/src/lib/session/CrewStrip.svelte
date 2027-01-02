<script lang="ts">
	// The crew under the focus slot (ADR-0020): a camera thumb and live watts,
	// w/kg, rpm and bpm for everyone in the voice channel. A group-training
	// surface that shows only your own numbers is a solo app with a chat
	// window attached. Your own tile, when `crewOf` lets you in, is a mirror
	// like every call's self-view: raise your left hand and the left side of
	// the picture moves.
	//
	// Fixed-width thumbnails scrolling past the edge, never `flex-1` (#410): a
	// tile that grows to fill turns one crewmate into a 16:9 slab and starves
	// the instrument above it.
	//
	// Lifted out of the Training place when the phone got the same strip
	// (#412) — one definition, so the desktop and the phone cannot drift.
	import RidingBars from '#lib/components/RidingBars.svelte';
	import ZoneDot from '#lib/components/ZoneDot.svelte';
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import { fillPct, ZONE_BG, zoneOf } from '#lib/components/zones.ts';
	import { wkg } from '#lib/format.ts';
	import { useChannel } from '#lib/channel/context.ts';
	import { contextMenu } from '#lib/context-menu.svelte.ts';
	import { crewMenu } from '#lib/session/crew-menu.ts';
	import type { LiveRider } from '#lib/channel/types.ts';

	let {
		riders,
		followedId = null,
		onFollow,
		pad = 'px-6',
	}: {
		riders: LiveRider[];
		/** Marked as the one the focus slot is showing — the phone's strip. */
		followedId?: string | null;
		/** Absent where the strip is presence only, as it is on the desktop. */
		onFollow?: (id: string) => void;
		/** The column's own gutter, so the strip scrolls to the screen edge. */
		pad?: string;
	} = $props();

	const channel = useChannel();
	const menuOf = (rider: LiveRider) => crewMenu(channel, rider);
	// With no camera on, a picture frame is an empty box round small words: the
	// crew is rows, as on the TV, their watts large enough to read from the bike.
	const pictured = $derived(
		!!onFollow || riders.some((rider) => channel.videoOf(rider.id)),
	);
</script>

{#snippet numbers(rider: LiveRider)}
	{#if rider.stale}No signal{:else}{wkg(rider.watts, rider.kg)} w/kg · {rider.cadence}
		rpm{#if rider.hr > 0}
			· {rider.hr} bpm{/if}{/if}
{/snippet}

{#snippet tile(rider: LiveRider, followed: boolean)}
	{@const zone = zoneOf(rider.watts, rider.ftp)}
	<div
		class="bg-surface-raised relative aspect-video overflow-hidden rounded outline-1 {followed
			? 'outline-neon'
			: 'outline-ink/10'}"
	>
		{#if channel.videoOf(rider.id)}
			{#key channel.videoOf(rider.id)}
				<div
					class="absolute inset-0 {rider.you ? '-scale-x-100' : ''}"
					{@attach (node) => channel.attachVideo(rider.id, node)}
				></div>
			{/key}
		{:else}
			<div class="grid h-full w-full place-items-center">
				{#if rider.watts > 0 && !rider.stale}<RidingBars size={16} />{/if}
			</div>
		{/if}
		<span
			class="from-paper/85 absolute inset-x-0 bottom-0 flex items-baseline gap-1 bg-gradient-to-t to-transparent px-1.5 pt-4 pb-1"
		>
			<!-- Their trainer went quiet (#2851): the coach sees it, instead of
			     the last number standing in for a rider holding target. -->
			<!-- Ink numerals and a zone dot (#2856): in a zone colour a warm-up's
			     watts were 1.9:1 on the tile. -->
			<!-- The followed rider's numbers are the instrument above it on the
			     phone (#2882 L6-13); their tile keeps the ring and the name, the
			     tap that stops following (#1627). -->
			{#if !followed}
				{#if !rider.stale}<ZoneDot {zone} class="size-1.5 self-center" />{/if}
				<span
					class="font-display {rider.stale
						? 'text-muted'
						: 'text-ink'} text-xl leading-none font-bold tabular-nums"
					data-testid="crew-watts"
				>
					{rider.stale ? '—' : rider.watts}
				</span>
				<span class="text-muted text-xs">W</span>
			{/if}
			<span
				class="text-ink/85 ml-auto truncate text-xs"
				data-testid="crew-name"
			>
				{rider.name}
			</span>
		</span>
	</div>
	<!-- bpm only when something is reporting it (#2160): a permanent "0 bpm"
	     reads as a broken strap rather than as no strap, which is the call
	     #1057 made for the solo ride and the bike computer, TvMode and RiderTile
	     all keep. This strip printed it under every crewmate without one. -->
	{#if !followed}
		<p class="text-muted num mt-1 truncate text-xs">
			{@render numbers(rider)}
		</p>
	{/if}
{/snippet}

{#if !pictured}
	<ul aria-label="the crew" class="w-96 max-w-full space-y-5 {pad}">
		{#each riders as rider (rider.id)}
			<li
				{@attach contextMenu(() => menuOf(rider))}
				class="flex items-center gap-4"
				data-testid="crew-tile"
			>
				<div class="min-w-0 flex-1">
					<p class="flex items-baseline justify-between gap-3">
						<span
							class="truncate text-[max(18px,2.2vh)] leading-7 font-semibold"
							data-testid="crew-name"
						>
							{rider.name}
						</span>
						<span class="text-ink/75 num shrink-0 text-base">
							{@render numbers(rider)}
						</span>
					</p>
					<ProgressBar
						pct={rider.stale ? 0 : fillPct(rider.watts, rider.ftp)}
						h="h-2.5"
						fill="{ZONE_BG[
							zoneOf(rider.watts, rider.ftp)
						]} transition-[width] duration-(--dur-live) ease-live"
						class="mt-1.5"
					/>
				</div>
				<span
					class="font-display w-[3ch] shrink-0 text-right text-5xl leading-none font-bold tabular-nums {rider.stale
						? 'text-muted'
						: 'text-ink'}"
					data-testid="crew-watts"
				>
					{rider.stale ? '—' : rider.watts}
				</span>
			</li>
		{/each}
	</ul>
{:else}
	<div class="flex gap-2 overflow-x-auto {pad}">
		{#each riders as rider (rider.id)}
			{@const followed = rider.id === followedId}
			{#if onFollow}
				<!-- The whole tile is the target: following is a tap on a bike, not a
			     press on a 10 px label (ux.md). -->
				<button
					onclick={() => onFollow(rider.id)}
					{@attach contextMenu(() => menuOf(rider))}
					aria-pressed={followed}
					title="follow {rider.name}"
					class="w-44 shrink-0 text-left"
					data-testid="crew-tile"
				>
					{@render tile(rider, followed)}
				</button>
			{:else}
				<div
					{@attach contextMenu(() => menuOf(rider))}
					class="w-44 shrink-0"
					data-testid="crew-tile"
				>
					{@render tile(rider, followed)}
				</div>
			{/if}
		{/each}
	</div>
{/if}
