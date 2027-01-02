<script lang="ts">
	/**
	 * A free ride on the TV (#1632, #3894): the frame a workout ride has,
	 * handed a roster of one with no block and no segments — the 3 s power,
	 * the clock and the road line, no block and no NEXT. One frame for the
	 * road ride at /ride and a voice channel's free ride (ADR-0046).
	 */
	import type { LiveRider } from '#lib/channel/types.ts';
	import type { FreeRide } from '#lib/ride/free-ride.svelte.ts';
	import { mapView } from '#lib/ride/map-view.ts';
	import TvOverlay from '#lib/session/TvOverlay.svelte';
	import { skylineOf } from '#lib/workout/road-workout.ts';

	let {
		free,
		rider,
		ftp,
		placeName,
		onExit,
	}: {
		free: FreeRide;
		rider: LiveRider;
		ftp: number;
		placeName: string;
		onExit: () => void;
	} = $props();

	const skyline = $derived(
		free.road
			? skylineOf(
					{
						road: free.road.profile,
						along: free.road.m,
						mps: free.road.virtualMps,
						reverse: free.road.reverse,
						startM: 0,
					},
					[],
					ftp,
				)
			: null,
	);
</script>

<TvOverlay
	stats={free.live}
	{skyline}
	road={free.road?.readout}
	map={mapView(
		skyline,
		free.road ? { id: free.road.id, cut: free.road.borrowed } : undefined,
	)}
	riders={[rider]}
	segments={[]}
	total={0}
	elapsed={free.seconds}
	block={null}
	{placeName}
	live
	{onExit}
/>
