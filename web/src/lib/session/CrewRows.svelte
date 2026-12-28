<script lang="ts">
	/**
	 * The crew beside the road (TARGETS ride-session-road 1, #3668): one 44 px
	 * row each at the riding floor's 24 px, yours tinted, and no number in
	 * watt — the 3 s power is G2's one figure. What more a row carries (gap,
	 * Category) is the peloton list's (#3107). Over the flat surface the crew
	 * keeps its camera strip (CrewStrip).
	 */
	import { useChannel } from '#lib/channel/context.ts';
	import type { LiveRider } from '#lib/channel/types.ts';
	import { contextMenu } from '#lib/context-menu.svelte.ts';
	import { zoneOf } from '#lib/components/zones.ts';
	import { wkg } from '#lib/format.ts';
	import { crewMenu } from '#lib/session/crew-menu.ts';
	import { computerShown } from '#lib/session/computer-shown.svelte.ts';
	import { offsetWindow, pelotonRows } from '#lib/session/peloton-list.ts';

	let {
		riders,
		offsets = {},
		followedId = null,
		onFollow,
	}: {
		riders: LiveRider[];
		/** Metres from the bunch by rider: the list's distance (#3215). */
		offsets?: Record<string, number>;
		/** The rider a phone follows (#4233): their row pressed, in neon. */
		followedId?: string | null;
		/** A phone's tap to follow, the whole row the target (ux.md). */
		onFollow?: (id: string) => void;
	} = $props();
	const channel = useChannel();

	// You and the 3 nearest while the bunch is steady, everyone while it moves.
	const steady = offsetWindow();
	let settled = $state(true);
	$effect(() => {
		settled = steady.settled(Date.now(), offsets);
	});
	const rows = $derived(pelotonRows(riders, offsets, settled));
	// Whose numbers the head shows: the followed rider's on a phone, else yours.
	const inHead = (rider: LiveRider) =>
		followedId ? rider.id === followedId : rider.you;
	// Their W/kg too, while the head's second row is open.
	const wkgInHead = (rider: LiveRider) =>
		inHead(rider) && computerShown.details;
	// 44 px for a thumb: the ride's scale made min-h-11 33 px on a phone.
	const ROW =
		'flex min-h-11 items-center gap-3 px-3 text-2xl leading-7 max-sm:min-h-[44px]';
</script>

{#snippet row(rider: LiveRider)}
	<span data-testid="crew-name" class="min-w-0 flex-1 truncate">
		{rider.name}
	</span>
	{#if !rider.stale && rider.ftp > 0}
		<!-- The zone as a digit: ink, never colour alone (#3213, WCAG 1.4.1). -->
		<span data-testid="crew-zone" class="num text-muted shrink-0 text-2xl">
			Z{zoneOf(rider.watts, rider.ftp)}
		</span>
	{/if}
	<!-- The head's rider's W/kg has one home, beside the 3 s power (D17):
	     their row keeps the place, unseen, so the zones stay one column. -->
	<span
		aria-hidden={wkgInHead(rider)}
		class="num shrink-0 text-4xl leading-none {wkgInHead(rider)
			? 'invisible'
			: ''}"
	>
		{rider.stale ? '—' : wkg(rider.watts, rider.kg)}
	</span>
{/snippet}

<!-- Two abreast on a phone, so a crew of four fits under the graph. -->
<ul
	aria-label="the crew"
	class="grid max-sm:grid-cols-2 sm:w-max sm:max-w-full sm:min-w-60"
>
	{#each rows as rider (rider.id)}
		<li
			{@attach contextMenu(() => crewMenu(channel, rider))}
			data-testid="crew-tile"
			class="border-l-2 {inHead(rider) ? 'border-neon' : 'border-transparent'}"
		>
			{#if onFollow}
				<button
					onclick={() => onFollow(rider.id)}
					aria-pressed={rider.id === followedId}
					title="follow {rider.name}"
					class="{ROW} w-full text-left"
				>
					{@render row(rider)}
				</button>
			{:else}
				<div class={ROW}>{@render row(rider)}</div>
			{/if}
		</li>
	{/each}
</ul>
