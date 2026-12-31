<script lang="ts">
	/**
	 * The Map view (the ride HUD, 2026-11): the road from above as the ground
	 * between the rail and the Skyline, no panel. The road ahead takes the
	 * Skyline's grade ramp and is wider the steeper it is, on a bed so the
	 * ramp's pale steps read on the land under it (#4536). The road ridden is
	 * a thin muted line, you are a ring, the riders around you are ink dots
	 * with their names, each classed climb names its class at its top, and the
	 * road's end says how far there is to go. No north, no names of places, no
	 * coordinates: the shape a crew is sent (ADR-0063). A loop of one of
	 * WattRoom's designed lands (Wattalp, the Valley's Rahmental) is the
	 * exception: WattRoom's own land, no place of anyone's, so it is drawn on
	 * the map it runs through (LandMap.svelte), its loop on top: zoomed to the
	 * loop with the land round it, or the whole land, one tap on the map
	 * turning it (map-zoom.svelte.ts).
	 */
	import Flag from '@lucide/svelte/icons/flag';
	import ZoomIn from '@lucide/svelte/icons/zoom-in';
	import ZoomOut from '@lucide/svelte/icons/zoom-out';
	import { play } from '#lib/sound/cues.ts';
	import { mapZoom } from '#lib/ride/map-zoom.svelte.ts';
	import { untrack } from 'svelte';
	import type { Road } from '#lib/road/road.ts';
	import type { Route } from '#lib/road/route.ts';
	import { heightAt } from '#lib/road/at-metre.ts';
	import { planPoints, walk } from '#lib/road/draw.ts';
	import { roadReadout } from '#lib/road/readout.ts';
	import RoadAhead from '#lib/road/RoadAhead.svelte';
	import { formatKm } from '#lib/format.ts';
	import { GRADE_STROKE, gradeStep } from '#lib/road/skyline.ts';
	import { bestTurn, shapeOf, type MapView } from '#lib/ride/map-view.ts';

	let {
		view,
		mates = [],
		mini = false,
	}: {
		view: MapView;
		/** The riders around you on this road (#4536): metres along the road as you ride it, and names. */
		mates?: { m: number; label: string }[];
		/** The rail's small map: the same drawing without its words, no button of its own, over the next 2 km from the side. */
		mini?: boolean;
	} = $props();

	// ponytail: the road in 160 even pieces, each its grade; finer if a short
	// steep ramp ever disappears in a long piece.
	// A loop of a land's map, once its road is known: the map and the line it
	// is drawn on there, loaded with the maps' pictures only for such a road.
	let placed = $state.raw<{
		road: Road;
		map: import('#lib/world/land-map.ts').LandMapOf;
		line: Route;
		reverse: boolean;
		Map: typeof import('#lib/world/LandMap.svelte').default;
		loopBox: typeof import('#lib/world/land-map.ts').loopBox;
	} | null>(null);
	$effect(() => {
		const road = view.road;
		if (untrack(() => placed?.road) === road) return;
		let gone = false;
		void import('#lib/world/land-map.ts').then(
			async ({ onLandMap, loopBox }) => {
				const on = onLandMap(road);
				const Map = on && (await import('#lib/world/LandMap.svelte')).default;
				if (!gone) placed = on && Map ? { road, ...on, Map, loopBox } : null;
			},
		);
		return () => {
			gone = true;
		};
	});
	const land = $derived(placed?.road === view.road ? placed : null);
	/** Metres along the road as ridden, as metres along the map's line. */
	const onLine = (m: number) => (land?.reverse ? land.line.length - m : m);
	/** The loop with the land round it, to the screen's shape: none where that draws the land less than 1.25 times as large, as a loop round the land's edge (Kette, the Valley) does. */
	const loopView = $derived.by(() => {
		if (!land || w <= 0 || h <= 0) return undefined;
		const b = land.map.data.bounds;
		const box = land.loopBox(land.line, b, w / h);
		const whole = Math.min(w / (b.east - b.west), h / (b.north - b.south));
		return Math.min(w / box.w, h / box.h) >= 1.25 * whole ? box : undefined;
	});
	/** The map's own rectangle inside this box, as drawn (centred, its shape kept): the chip sits in its corner. */
	const margins = $derived.by(() => {
		if (!land || !loopView) return { x: 0, y: 0 };
		const b = land.map.data.bounds;
		const [bw, bh] = mapZoom.loop
			? [loopView.w, loopView.h]
			: [b.east - b.west, b.north - b.south];
		const px = Math.min(w / bw, h / bh);
		return { x: (w - bw * px) / 2, y: (h - bh * px) / 2 };
	});
	function zoom() {
		mapZoom.toggle();
		play('block', mapZoom.loop ? {} : { semitones: -5 });
	}

	const PIECES = 160;
	const PAD = $derived(mini ? 14 : 28);
	/** Every stroke and dot, against the full map's. */
	const s = $derived(mini ? 0.5 : 1);
	let w = $state(0);
	let h = $state(0);
	const shape = $derived(shapeOf(view.road));
	const line = $derived.by(() => {
		if (w <= 0 || h <= 0 || shape.x.length < 2) return null;
		const best = bestTurn(shape.x, shape.z, w, h, PAD);
		return walk(planPoints(best.x, best.z, w, h, PAD));
	});
	const length = $derived(view.road.length || 1);
	const pieces = $derived.by(() => {
		if (!line) return [];
		const each = length / PIECES;
		return Array.from({ length: PIECES }, (_, i) => {
			const rise =
				heightAt(view.road, (i + 1) * each) - heightAt(view.road, i * each);
			return {
				a: i / PIECES,
				b: (i + 1) / PIECES,
				step: gradeStep((rise / each) * 100),
			};
		});
	});
	const at = $derived(Math.min(1, Math.max(0, view.m / length)));
	const dot = $derived(line ? line.point(at) : null);
	const tops = $derived(
		line
			? view.climbs.map((c) => ({ cls: c.cls, p: line.point(c.topM / length) }))
			: [],
	);
	const around = $derived(
		line
			? mates.map((mate) => ({
					label: mate.label,
					p: line.point(Math.min(1, Math.max(0, mate.m / length))),
				}))
			: [],
	);
	const end = $derived(line ? line.point(1) : null);
	const toGo = $derived(Math.max(0, (length - view.m) / 1000));
	const readout = $derived(
		mini ? roadReadout(view.road, view.climbs, view.m) : null,
	);
	const ROUND = {
		'stroke-linejoin': 'round',
		'stroke-linecap': 'round',
	} as const;
</script>

{#if readout}
	<div class="flex h-full w-full flex-col">
		<div class="min-h-0 flex-1">{@render drawing()}</div>
		{#if readout.ahead}
			<!-- Two lines by the card's width alone, never by the figure's: a line
			     that came and went would redraw the map above it mid-ride. -->
			<div
				class="bg-surface/85 @container px-3 pt-1.5 text-left text-[max(12px,1.7vh)]"
				data-testid="mini-ahead"
			>
				<p
					class="text-ink flex flex-col justify-between gap-x-2 leading-tight font-medium whitespace-nowrap @[13em]:flex-row"
				>
					<span class="text-ink/75">Next 2 km</span>
					<span class="num">
						{#if readout.toTopM !== undefined}{formatKm(readout.toTopM)} km to top{:else}{toGo.toFixed(
								1,
							)} km to go{/if}
					</span>
				</p>
				<RoadAhead
					grades={readout.ahead}
					class="-mx-3 mt-1 h-[max(28px,4.6vh)]"
				/>
			</div>
		{/if}
	</div>
{:else}
	{@render drawing()}
{/if}

{#snippet drawing()}
	<div
		data-testid={mini ? 'mini-map' : 'road-map'}
		class="relative h-full w-full"
		bind:clientWidth={w}
		bind:clientHeight={h}
	>
		{#if land}
			{#snippet drawn(box?: import('#lib/world/land-map.ts').MapBox)}
				<land.Map
					map={land.map}
					line={land.line}
					m={onLine(view.m)}
					reverse={land.reverse}
					mates={mates.map((mate) => ({ ...mate, m: onLine(mate.m) }))}
					you="ink"
					{toGo}
					view={box}
					{mini}
				/>
			{/snippet}
			{#if mini}
				{@render drawn(loopView)}
			{:else if loopView}
				<!-- The whole map is the target: one tap turns it, a sound and the
			     map gliding there say so, and the corner says what a tap does. -->
				<button
					type="button"
					data-testid="map-zoom"
					class="relative block h-full w-full cursor-pointer"
					aria-label={mapZoom.loop ? 'Show the whole map' : 'Show your loop'}
					onclick={zoom}
				>
					{@render drawn(mapZoom.loop ? loopView : undefined)}
					<span
						style:right="{margins.x + 12}px"
						style:bottom="{margins.y + 12}px"
						class="border-frame bg-surface/90 text-ink pointer-events-none absolute flex items-center gap-1.5 rounded border px-[0.5em] py-[0.15em] text-[max(16px,2.4vh)] leading-snug font-bold whitespace-nowrap"
					>
						{#if mapZoom.loop}<ZoomOut aria-hidden="true" class="size-[1em]" />
							Whole map{:else}<ZoomIn aria-hidden="true" class="size-[1em]" />
							Your loop{/if}
					</span>
				</button>
			{:else}
				{@render drawn()}
			{/if}
		{:else if line && dot}
			<svg
				viewBox="0 0 {w} {h}"
				width="100%"
				height="100%"
				class="block forced-color-adjust-none"
				role="img"
				aria-label="the road from above, and where you are on it: {toGo.toFixed(
					1,
				)} km to go"
			>
				<!-- The road's bed, its whole length and edged as a map's road is:
			     the road on the land. -->
				<path
					d={line.between(0, 1)}
					fill="none"
					class="stroke-muted-dim/60 forced-colors:stroke-[CanvasText]"
					stroke-width={16 * s}
					{...ROUND}
				/>
				<path
					d={line.between(0, 1)}
					fill="none"
					class="stroke-paper forced-colors:stroke-[Canvas]"
					stroke-width={12 * s}
					{...ROUND}
				/>
				<!-- Ridden: a thin muted line. -->
				{#if at > 0}
					<path
						d={line.between(0, at)}
						fill="none"
						class="stroke-muted-dim forced-colors:stroke-[GrayText]"
						stroke-width={3 * s}
						{...ROUND}
					/>
				{/if}
				<!-- Ahead: each piece in its grade's step, and wider the steeper it
			     is (6 px flat, 18 px over 12 %), flat ends so no two overlap. -->
				{#each pieces as p (p.a)}
					{#if p.b > at}
						<path
							d={line.between(Math.max(p.a, at), p.b)}
							fill="none"
							class="{GRADE_STROKE[p.step]} forced-colors:stroke-[CanvasText]"
							stroke-width={(6 + p.step * 3) * s}
							stroke-linecap="butt"
							stroke-linejoin="round"
						/>
					{/if}
				{/each}
				<!-- The riders around you: ink, smaller than you, never watt. -->
				{#each around as mate, i (i)}
					<circle
						data-testid="map-mate"
						cx={mate.p[0]}
						cy={mate.p[1]}
						r={8 * s}
						class="fill-ink stroke-surface forced-colors:fill-[CanvasText]"
						stroke-width="3"
					/>
				{/each}
				<!-- You: a ring round a dot, ink as on the climb's profile (G2). -->
				<circle
					cx={dot[0]}
					cy={dot[1]}
					r={mini ? 9 : 15}
					fill="none"
					class="stroke-ink forced-colors:stroke-[Highlight]"
					stroke-width="3"
				/>
				<circle
					data-testid="map-dot"
					cx={dot[0]}
					cy={dot[1]}
					r={mini ? 5 : 7}
					class="fill-ink forced-colors:fill-[Highlight]"
				/>
			</svg>
			{#if !mini}
				{#each tops as top, i (i)}
					<span
						class="border-neon bg-surface text-ink absolute -translate-x-1/2 -translate-y-[160%] rounded border px-[0.4em] text-[max(16px,2.4vh)] leading-snug font-bold"
						style:left="{top.p[0]}px"
						style:top="{top.p[1]}px"
					>
						{top.cls}
					</span>
				{/each}
				{#each around as mate, i (i)}
					<span
						data-testid="map-mate-label"
						class="bg-surface/85 text-ink absolute translate-x-3 -translate-y-1/2 rounded px-1.5 text-[max(15px,2vh)] leading-snug font-semibold whitespace-nowrap"
						style:left="{mate.p[0]}px"
						style:top="{mate.p[1]}px"
					>
						{mate.label}
					</span>
				{/each}
				{#if end}
					<!-- The road's end, and how far there is to go to it. -->
					<span
						data-testid="map-to-go"
						class="border-frame bg-surface text-ink absolute flex -translate-x-1/2 translate-y-3 items-center gap-1 rounded border px-[0.4em] text-[max(16px,2.4vh)] leading-snug font-bold whitespace-nowrap"
						style:left="{end[0]}px"
						style:top="{end[1]}px"
					>
						<Flag aria-hidden="true" class="size-[0.9em]" /><span class="num">
							{toGo.toFixed(1)} km
						</span>
					</span>
				{/if}
			{/if}
		{/if}
	</div>
{/snippet}
