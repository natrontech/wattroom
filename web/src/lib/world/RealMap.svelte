<script lang="ts">
	/**
	 * A route on the real map (docs/spec/world.md "Real scenery"): the land it
	 * runs through as the 3D world has it, from above and north up, drawn once
	 * (real/map.ts), and the road over it in the Skyline's grade ramp. It shows
	 * the whole route, or `across` metres round where you are. Only the route's
	 * owner has one: the server tells nobody else where a route runs, and
	 * tells nobody what stands round its two ends. One map in every theme, as
	 * the world is: its marks are drawn light.
	 */
	import Flag from '@lucide/svelte/icons/flag';
	import Plane from '@lucide/svelte/icons/plane';
	import { untrack } from 'svelte';
	import { heightAt } from '#lib/road/at-metre.ts';
	import type { ClassedClimb } from '#lib/road/climbs.ts';
	import type { Road } from '#lib/road/road.ts';
	import { GRADE_STROKE, gradeStep } from '#lib/road/skyline.ts';
	import type { MapBox } from './land-map';
	import { heightOn } from './real/data';
	import { lineOn, mapPainter } from './real/map';
	import type { RidePlace } from './road-route';

	let {
		place,
		road,
		climbs = [],
		m = 0,
		you = true,
		ridden = false,
		mates = [],
		toGo,
		across: asked,
		ticks = [],
		out = [],
		marked = null,
		mini = false,
		inset = { top: 0, right: 0, bottom: 0, left: 0 },
		onpick,
	}: {
		place: RidePlace;
		/** The road as it is ridden; every metre here is along it. */
		road: Road;
		/** Classed climbs, each named at its top. */
		climbs?: ClassedClimb[];
		/** Where you are. */
		m?: number;
		/** Your ring; none where nobody is on the road. */
		you?: boolean;
		/** What lies behind you is behind you: a thin line. */
		ridden?: boolean;
		mates?: { m: number; label: string }[];
		/** Kilometres to the finish, written at it. */
		toGo?: number;
		/** Metres across the smaller side, round where you are: the whole route where not given, and on the small map while the land where you are is kept back. */
		across?: number;
		/** Kilometre markers. */
		ticks?: number[];
		/** Stretches taken out of the route: faint, dashed. */
		out?: [from: number, to: number][];
		/** The stretch being chosen. */
		marked?: [from: number, to: number] | null;
		/** The ride's small map: no words, larger marks. */
		mini?: boolean;
		/** Pixels of it something stands over: the land runs on under that, the road keeps clear. */
		inset?: { top: number; right: number; bottom: number; left: number };
		/** A tap on the map: the road's metre nearest it. */
		onpick?: (m: number) => void;
	} = $props();

	/** Metres between the points the road is drawn and tapped by. */
	const STEP = 10;
	const line = $derived(
		lineOn(place.place, place.turned, 0, road.length, STEP),
	);
	const each = $derived(road.length / (line.length - 1));
	const spot = (at: number): [x: number, z: number] => {
		const f = Math.min(Math.max(at / each, 0), line.length - 1);
		const i = Math.min(Math.floor(f), line.length - 2);
		const [a, b] = [line[i], line[i + 1]];
		return [a[0] + (b[0] - a[0]) * (f - i), a[1] + (b[1] - a[1]) * (f - i)];
	};
	const path = (from: number, to: number) => {
		const inner = line.slice(Math.floor(from / each) + 1, Math.ceil(to / each));
		return `M${[spot(from), ...inner, spot(to)].map(([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}`).join('L')}`;
	};
	/** The road in runs of one grade step, each at least this long or one in 300 of it. */
	const PIECE_M = 100;
	const runs = $derived.by(() => {
		const n = Math.max(
			1,
			Math.round(road.length / Math.max(PIECE_M, road.length / 300)),
		);
		const piece = road.length / n;
		const found: { from: number; to: number; step: number }[] = [];
		for (let i = 0; i < n; i++) {
			const [a, b] = [i * piece, (i + 1) * piece];
			const rise = heightAt(road, b) - heightAt(road, a);
			const step = gradeStep((rise / piece) * 100);
			const last = found.at(-1);
			if (last?.step === step) last.to = b;
			else found.push({ from: a, to: b, step });
		}
		return found.map((r) => ({ step: r.step, d: path(r.from, r.to) }));
	});
	const whole = $derived(path(0, road.length));
	// A long route is thousands of points: drawn on every 20 m, its end under your ring.
	const doneM = $derived(ridden ? Math.floor(m / 20) * 20 : 0);
	const done = $derived(doneM > 0 ? path(0, doneM) : '');

	let w = $state(0);
	let h = $state(0);
	const bounds = $derived.by(() => {
		let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
		for (const [x, z] of line) {
			x0 = Math.min(x0, x);
			x1 = Math.max(x1, x);
			z0 = Math.min(z0, z);
			z1 = Math.max(z1, z);
		}
		return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, h: z1 - z0 };
	});
	const here = $derived(spot(m));
	const blank = $derived(mini && heightOn(place.place.far, ...here) === null);
	const across = $derived(blank ? undefined : asked);
	/** Its size in pixels, less what stands over it. */
	const clear = $derived({
		w: w - inset.left - inset.right,
		h: h - inset.top - inset.bottom,
	});
	/** Pixels to a metre: what fits the route with its marks clear of the edge, or `across`. */
	const k = $derived.by(() => {
		if (w <= 0 || h <= 0) return 0;
		const pad = mini ? 16 : 44;
		const all = Math.min(
			(clear.w - 2 * pad) / (bounds.w || 1),
			(clear.h - 2 * pad) / (bounds.h || 1),
		);
		return Math.max(
			0,
			across ? Math.max(all, Math.min(clear.w, clear.h) / across) : all,
		);
	});
	const view = $derived.by((): MapBox | null => {
		if (k <= 0) return null;
		// It follows you only where the route runs past the edge that way.
		const centre = (at: number, mid: number, size: number, box: number) =>
			!across || size * k + 88 <= box ? mid : at;
		return {
			x:
				centre(here[0], bounds.x, bounds.w, clear.w) -
				(inset.left + clear.w / 2) / k,
			z:
				centre(here[1], bounds.z, bounds.h, clear.h) -
				(inset.top + clear.h / 2) / k,
			w: w / k,
			h: h / k,
		};
	});

	// The land: drawn past the view where the view moves, and again only once
	// it has moved off what was drawn.
	const painter = $derived.by(() => {
		const style = getComputedStyle(document.documentElement);
		return mapPainter(place.place, (token) =>
			style.getPropertyValue(`--${token}`).trim(),
		);
	});
	let canvas = $state<HTMLCanvasElement>();
	let drawn = $state.raw<{ box: MapBox; k: number; by: unknown } | null>(null);
	$effect(() => {
		const ctx = view && canvas?.getContext('2d');
		if (!ctx || !canvas) return;
		const had = untrack(() => drawn);
		if (
			had?.by === painter &&
			had.k === k &&
			had.box.x <= view.x &&
			had.box.z <= view.z &&
			had.box.x + had.box.w >= view.x + view.w &&
			had.box.z + had.box.h >= view.z + view.h
		)
			return;
		const pad = across ? (mini ? 0.5 : 0.25) : 0;
		const box = {
			x: view.x - pad * view.w,
			z: view.z - pad * view.h,
			w: view.w * (1 + 2 * pad),
			h: view.h * (1 + 2 * pad),
		};
		const dense = Math.min(2, window.devicePixelRatio || 1);
		canvas.width = Math.round(box.w * k * dense);
		canvas.height = Math.round(box.h * k * dense);
		painter(ctx, box, k * dense);
		drawn = { box, k, by: painter };
	});

	/** A screen pixel in metres: what every mark is sized in. */
	const px = $derived(k > 0 ? 1 / k : 1);
	const s = $derived(mini ? 0.6 : 1);
	const NAME_PX = 13;
	/** Metres to a pixel past which an airfield is a plane alone: its name would cover the land round it. */
	const AIRFIELD_NAME_MOST = 12;
	/** The places named, each where it covers no name before it. */
	const names = $derived.by(() => {
		if (mini || !view) return [];
		// A climb's badge stands over its top, and keeps its place.
		const taken: [x: number, z: number, half: number][] = climbs.map((c) => {
			const [x, z] = spot(c.topM);
			return [x, z - 26 * px, 16 * px];
		});
		return place.place.villages.filter((v) => {
			const half = (v.name.length * 0.33 * NAME_PX + 6) * px;
			if (
				Math.abs(v.x - view.x - view.w / 2) > view.w / 2 - half ||
				v.z < view.z + (inset.top + NAME_PX) * px ||
				v.z > view.z + view.h - (inset.bottom + NAME_PX) * px ||
				taken.some(
					([x, z, other]) =>
						Math.abs(x - v.x) < half + other &&
						Math.abs(z - v.z) < 1.5 * NAME_PX * px,
				)
			)
				return false;
			taken.push([v.x, v.z, half]);
			return true;
		});
	});
	/** A mark's words stand in HTML over the drawing, at its type's own size. */
	const on = ([x, z]: [number, number]) =>
		view
			? `left:${((x - view.x) * k).toFixed(1)}px;top:${((z - view.z) * k).toFixed(1)}px`
			: '';
	const inView = ([x, z]: [number, number]) =>
		!!view &&
		x > view.x &&
		x < view.x + view.w &&
		z > view.z &&
		z < view.z + view.h;

	function tap(event: MouseEvent & { currentTarget: Element }) {
		if (!view || !onpick) return;
		const at = event.currentTarget.getBoundingClientRect();
		const x = view.x + (event.clientX - at.left) * px;
		const z = view.z + (event.clientY - at.top) * px;
		const off = line.map((p) => Math.hypot(p[0] - x, p[1] - z));
		const near = Math.min(...off) + 8 * px;
		// A road ridden twice: the pass nearest where you are already.
		let best = -1;
		off.forEach((d, i) => {
			if (
				d <= near &&
				(best < 0 || Math.abs(i * each - m) < Math.abs(best * each - m))
			)
				best = i;
		});
		onpick(best * each);
	}
	const LINE = {
		fill: 'none',
		'stroke-linejoin': 'round',
		'vector-effect': 'non-scaling-stroke',
	} as const;
</script>

<div
	class="daylight relative h-full w-full overflow-hidden"
	bind:clientWidth={w}
	bind:clientHeight={h}
	data-testid="real-map"
	data-drawn={drawn ? '' : undefined}
>
	<canvas
		bind:this={canvas}
		aria-hidden="true"
		class="absolute max-w-none"
		style={drawn && view
			? `left:${(drawn.box.x - view.x) * k}px;top:${(drawn.box.z - view.z) * k}px;width:${drawn.box.w * k}px;height:${drawn.box.h * k}px`
			: 'visibility:hidden'}
	></canvas>
	{#if view}
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
		<svg
			viewBox="{view.x} {view.z} {view.w} {view.h}"
			class="absolute inset-0 h-full w-full forced-color-adjust-none {onpick
				? 'cursor-crosshair'
				: ''}"
			role="img"
			aria-label={you
				? 'the map of your route, and where you are on it'
				: 'the map of your route'}
			onclick={onpick ? tap : undefined}
		>
			<!-- The road's bed, edged, so the ramp's pale steps read on any land. -->
			<path
				d={whole}
				{...LINE}
				stroke-linecap="round"
				class="stroke-ink/70"
				stroke-width={13 * s}
			/>
			<path
				d={whole}
				{...LINE}
				stroke-linecap="round"
				class="stroke-paper"
				stroke-width={10 * s}
			/>
			{#each runs as r, i (i)}
				<path
					d={r.d}
					{...LINE}
					class={GRADE_STROKE[r.step]}
					stroke-width={(5 + r.step) * s}
				/>
			{/each}
			{#if done}
				<path
					d={done}
					{...LINE}
					stroke-linecap="round"
					class="stroke-paper"
					stroke-width={10 * s}
				/>
				<path
					d={done}
					{...LINE}
					stroke-linecap="round"
					class="stroke-muted-dim"
					stroke-width={3 * s}
				/>
			{/if}
			{#each out as [from, to] (from)}
				<path
					d={path(from, to)}
					{...LINE}
					class="stroke-paper"
					stroke-width="10"
				/>
				<path
					d={path(from, to)}
					{...LINE}
					class="stroke-muted"
					stroke-width="3"
					stroke-dasharray="2 7"
					stroke-linecap="round"
				/>
			{/each}
			{#if marked}
				<path
					d={path(marked[0], marked[1])}
					{...LINE}
					class="stroke-ink"
					stroke-width="6"
				/>
			{/if}
			{#if names.length}
				<g
					class="fill-ink stroke-surface font-sans"
					font-size={NAME_PX * px}
					font-weight="600"
					text-anchor="middle"
					dominant-baseline="central"
					paint-order="stroke"
					stroke-width={4 * px}
					stroke-linejoin="round"
				>
					{#each names as v (`${v.x},${v.z}`)}
						<text x={v.x} y={v.z}>{v.name}</text>
					{/each}
				</g>
			{/if}
			{#each ticks as km (km)}
				{@const [x, z] = spot(km * 1000)}
				<circle
					cx={x}
					cy={z}
					r={10 * px}
					class="fill-surface-raised stroke-ink"
					stroke-width={1.5 * px}
				/>
				<text
					{x}
					y={z}
					text-anchor="middle"
					dominant-baseline="central"
					font-size={11 * px}
					class="fill-ink font-display font-bold"
				>
					{km}
				</text>
			{/each}
			<!-- Where it starts: a loop's finish is the same mark. -->
			{#each [road.length, 0] as end (end)}
				<circle
					cx={spot(end)[0]}
					cy={spot(end)[1]}
					r={6 * s * px}
					class={end
						? 'fill-surface-raised stroke-ink'
						: 'fill-ink stroke-surface'}
					stroke-width={2.5 * s * px}
				/>
			{/each}
			{#each mates as mate, i (i)}
				<circle
					data-testid="map-mate"
					cx={spot(mate.m)[0]}
					cy={spot(mate.m)[1]}
					r={8 * s * px}
					class="fill-ink stroke-surface"
					stroke-width={3 * px}
				/>
			{/each}
			{#if you}
				<circle
					cx={here[0]}
					cy={here[1]}
					r={15 * s * px}
					class="fill-surface stroke-ink"
					stroke-width={3 * px}
				/>
				<circle
					data-testid="map-dot"
					cx={here[0]}
					cy={here[1]}
					r={7 * s * px}
					class="fill-ink"
				/>
			{/if}
		</svg>
		{#if !mini}
			{#each climbs as c (c.topM)}
				{#if inView(spot(c.topM))}
					<span
						class="border-neon bg-surface text-ink pointer-events-none absolute -translate-x-1/2 -translate-y-[160%] rounded border px-[0.4em] text-[max(14px,2vh)] leading-snug font-bold"
						style={on(spot(c.topM))}
					>
						{c.cls}
					</span>
				{/if}
			{/each}
			{#each mates as mate, i (i)}
				<span
					data-testid="map-mate-label"
					class="bg-surface/85 text-ink pointer-events-none absolute translate-x-3 -translate-y-1/2 rounded px-1.5 text-[max(15px,2vh)] leading-snug font-semibold whitespace-nowrap"
					style={on(spot(mate.m))}
				>
					{mate.label}
				</span>
			{/each}
			{#if toGo !== undefined && inView(spot(road.length))}
				<span
					data-testid="map-to-go"
					class="border-frame bg-surface text-ink pointer-events-none absolute flex -translate-x-1/2 translate-y-3 items-center gap-1 rounded border px-[0.4em] text-[max(16px,2.4vh)] leading-snug font-bold whitespace-nowrap"
					style={on(spot(road.length))}
				>
					<Flag aria-hidden="true" class="size-[0.9em]" />
					<span class="num">{toGo.toFixed(1)} km</span>
				</span>
			{/if}
			{#each place.place.airfields as a (a.name)}
				{#if inView([a.x, a.z])}
					<span
						data-testid="map-airfield"
						class="bg-surface/85 text-ink pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded px-1.5 text-[13px] leading-snug font-semibold whitespace-nowrap"
						style={on([a.x, a.z])}
					>
						<Plane aria-hidden="true" class="size-[1em] shrink-0" />
						{#if px <= AIRFIELD_NAME_MOST}{a.name}{:else}<span class="sr-only">
								{a.name}
							</span>{/if}
					</span>
				{/if}
			{/each}
			<p
				class="text-ink bg-surface/80 pointer-events-none absolute left-0 max-w-[55%] rounded-r px-1.5 py-0.5 text-[11px] leading-tight"
				style:bottom="{inset.bottom}px"
			>
				<span class="hatch mr-1 inline-block size-2.5 align-[-1px]"></span>Kept
				private round your start and finish · © OpenStreetMap contributors ·
				Mapterhorn
			</p>
		{/if}
	{/if}
</div>

<style>
	.hatch {
		background: repeating-linear-gradient(
			135deg,
			var(--world-px-biome-meadow) 0 2px,
			var(--world-px-biome-forest) 2px 3px
		);
	}
</style>
