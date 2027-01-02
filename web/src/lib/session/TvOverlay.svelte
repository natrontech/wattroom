<script lang="ts">
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { mixer } from '#lib/sound/mixer.svelte.ts';
	import SprintMoment from '#lib/session/SprintMoment.svelte';
	import GamePanel from '#lib/session/GamePanel.svelte';
	import TvMode from '#lib/session/TvMode.svelte';
	import CountdownScreen from '#lib/session/CountdownScreen.svelte';
	import { focusTrap } from '#lib/components/focus-trap.ts';
	import { rideOffers } from '#lib/ride/ride-offers.svelte.ts';
	import type { SprintState, GameState } from '#lib/protocol.ts';
	import { TV_SEAT, offerSeat } from '#lib/channel/stage-slot.svelte.ts';
	import type { Block } from '#lib/workout/block.ts';
	import type { LiveRider } from '#lib/channel/types.ts';
	import type { Segment } from '#lib/workout/types.ts';
	import type { LiveStats } from '#lib/ride/live-stats.svelte.ts';
	import type { MapView } from '#lib/ride/map-view.ts';
	import type { RoadReadout } from '#lib/road/readout.ts';
	import type { SkylineView } from '#lib/road/skyline.ts';
	import type { Snippet } from 'svelte';

	// TV mode's frame (#460, #686): the fullscreen surface, the way out of it,
	// and the seat the jukebox dock flies to while it is up. `TvMode` itself
	// draws the numbers and knows nothing about seats.
	//
	// Lifted out of ChannelShell with the seat offer, which is the point of the
	// split: the geometry channel is one of the seams that file was tangling
	// together, and a seat offered from a component that also owns the sheet,
	// the stage and the panel is a seat nobody can reason about.

	let {
		riders,
		idle = false,
		segments,
		total = 0,
		elapsed = 0,
		block,
		placeName,
		code = '',
		live = false,
		workoutName = '',
		sprint = null,
		game = null,
		countdown,
		status,
		onJoin,
		onExit,
		stats,
		skyline = null,
		road,
		map = null,
		lthr,
	}: {
		riders: LiveRider[];
		/** Your instrument has nothing paired to read (#2941). */
		idle?: boolean;
		segments: Segment[];
		total?: number;
		elapsed?: number;
		block: Block | null;
		placeName: string;
		code?: string;
		/** The session is running — TvMode draws live numbers rather than a lounge. */
		live?: boolean;
		workoutName?: string;
		/** The armed sprint, drawn over the numbers — the TV had none. */
		sprint?: SprintState | null;
		/** The running game (#1589): a session on the TV sees the HUD through it. */
		game?: GameState | null;
		/** The session's count-in (#2601): the digit, where the idle screen
		 *  said nobody had started one while the cues counted down. */
		countdown?: { remaining: number; title: string };
		/**
		 * Ride-critical status. A snippet, not `ChannelStatus` outright, because
		 * this frame is the solo ride's TV too now (#1632) and ChannelStatus reads
		 * a voice channel's context a solo ride has no business having.
		 */
		status?: Snippet;
		/** A session runs in the channel and you are not on it (ADR-0059):
		 *  the way in, from three metres, without leaving the TV. */
		onJoin?: () => void;
		onExit: () => void;
		/** Your live numbers, for the bike computer's POWER page (#3088). */
		stats?: LiveStats;
		/** A ride on a road: its horizon is the Skyline (#3641). */
		skyline?: SkylineView | null;
		/** Where on its road the ride is, and that road from above. */
		road?: RoadReadout;
		map?: MapView | null;
		/** Your LTHR, the graph's heart line's anchor (#4426). */
		lthr?: number;
	} = $props();

	// A video on the call's deck takes a seat here, whichever ride drew the
	// overlay: it was a prop, and the rides that left it out had the player
	// over their numbers.
	const playing = $derived(
		!!channelConnection.call?.live.tick?.jukebox?.current?.videoId &&
			!mixer.muted,
	);

	const you = $derived(riders.find((r) => r.you));

	// The phone's TV is a toggle (ride-controls.ts): while this frame is up
	// it says so, and its TV press is the way out, over the button that
	// opened it.
	$effect(() => {
		rideOffers.tv = true;
		const off = rideOffers.offer('tv', () => onExit(), true);
		return () => {
			off();
			rideOffers.tv = false;
		};
	});
</script>

{#snippet exit()}
	<button
		onclick={onExit}
		class="btn btn-secondary min-h-11 px-[1.5vw] text-[3vh] leading-none"
	>
		Exit TV mode (esc)
	</button>
{/snippet}

<!-- TV mode is the cave whatever the theme says — it exists for the ride. -->
<!-- A dialog (audit 2026-09-09): the one surface where the page behind is
     entirely hidden, and Tab still walked it. -->
<div
	class="cave bg-surface safe-frame fixed inset-0 z-50"
	role="dialog"
	aria-modal="true"
	aria-label="TV mode"
	tabindex="-1"
	use:focusTrap
>
	{#if playing}
		<!-- The player takes the TV's top-right corner (#460): the dock
		     outranks this overlay and used to land wherever it was, over the
		     numbers. A seat here makes it part of the layout — ≥200×200 for
		     RMF, and it outranks the column's and the stage's seats. -->
		<div
			class="absolute top-[3vh] right-[3vw] z-10 aspect-video w-[24vw] min-w-[240px]"
			style="min-height: 200px"
			{@attach (node) => offerSeat(node, TV_SEAT)}
		></div>
	{/if}
	{#if countdown}
		<!-- Ride-critical status on the TV too (audit 2026-09-09): the overlay
		     used to paint over a trainer drop, a reconnect and the rider's own
		     auto-pause while the instrument kept looking confident. Live, TvMode
		     gives it a row above the panels; the count-in has it clear of the
		     player's seat in the top-right. -->
		<div
			class="absolute top-[2vh] left-[3vw] z-10 {playing
				? 'right-[47vw]'
				: 'right-[30vw]'}"
		>
			{@render status?.()}
		</div>
	{/if}
	{#if sprint}
		<!-- Beside the player's seat, or under it where the window is narrow. -->
		<div
			class="absolute inset-x-[12vw] z-10 {playing
				? 'top-[calc(3vh+216px)] md:top-[14vh] md:right-[calc(max(24vw,240px)+5vw)]'
				: 'top-[14vh]'}"
		>
			<SprintMoment {sprint} myWatts={you?.watts ?? 0} roster={riders} />
		</div>
	{:else if game}
		<div class="absolute bottom-[10vh] left-[3vw] z-10 w-[42vw] min-w-[320px]">
			<GamePanel
				{game}
				roster={riders}
				canControl={false}
				end={() => {}}
				me={you?.id}
			/>
		</div>
	{/if}
	{#if onJoin}
		<button
			onclick={onJoin}
			class="btn btn-accent btn-lg absolute bottom-[4vh] left-1/2 z-10 -translate-x-1/2"
		>
			Join the ride
		</button>
	{/if}
	{#if countdown}
		<!-- TvMode carries the way out in its top row; the count-in has none. -->
		<div class="absolute bottom-[3vh] left-[3vw] z-10">{@render exit()}</div>
		<div class="h-full">
			<CountdownScreen
				remaining={countdown.remaining}
				title={countdown.title}
			/>
		</div>
	{:else}
		<TvMode
			{riders}
			{idle}
			{segments}
			{total}
			{elapsed}
			{block}
			{placeName}
			{code}
			{live}
			{workoutName}
			{stats}
			{skyline}
			{road}
			{map}
			{lthr}
			{exit}
			{status}
			seated={playing}
		/>
	{/if}
</div>
