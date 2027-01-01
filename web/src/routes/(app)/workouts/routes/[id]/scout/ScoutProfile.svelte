<script lang="ts">
	/**
	 * The route's heights as the scout's handle: drag along them and you are
	 * there. What is left out of the route is faint, the stretch being chosen
	 * is framed, and each spot worth a look is a mark over it.
	 */
	import type { Check, Span } from '#lib/road/edit.ts';
	import { heightAt } from '#lib/road/at-metre.ts';
	import { formatKm } from '#lib/format.ts';
	import { kmTicks, profileArea, profilePath } from '#lib/road/draw.ts';
	import type { Road } from '#lib/road/road.ts';
	import { GRADE_FILL } from '#lib/road/skyline.ts';

	let {
		road,
		m,
		out,
		marked,
		checks,
		onseek,
	}: {
		road: Road;
		m: number;
		out: Span[];
		marked: Span | null;
		checks: Check[];
		onseek: (m: number) => void;
	} = $props();

	const W = 1000;
	const H = 100;
	const PAD = 8;
	const runs = $derived(profileArea(road.heights, road.length, W, H, PAD));
	const line = $derived(profilePath(road.heights, W, H, PAD));
	const lo = $derived(Math.min(...road.heights));
	const hi = $derived(Math.max(...road.heights));
	const pct = (at: number) => `${((at / road.length) * 100).toFixed(3)}%`;
	const top = $derived(
		((H - PAD - ((heightAt(road, m) - lo) / (hi - lo || 1)) * (H - 2 * PAD)) /
			H) *
			100,
	);

	function drag(event: PointerEvent & { currentTarget: HTMLElement }) {
		if (event.type === 'pointerdown')
			event.currentTarget.setPointerCapture(event.pointerId);
		else if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
		const box = event.currentTarget.getBoundingClientRect();
		onseek(((event.clientX - box.left) / box.width) * road.length);
	}
	const STEPS: Record<string, number> = {
		ArrowLeft: -20,
		ArrowDown: -20,
		ArrowRight: 20,
		ArrowUp: 20,
		PageDown: -500,
		PageUp: 500,
		Home: -Infinity,
		End: Infinity,
	};
	function key(event: KeyboardEvent) {
		const step = STEPS[event.key];
		if (step === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		onseek(m + step);
	}
</script>

<div>
	<div
		role="slider"
		tabindex="0"
		aria-label="Where on the route"
		aria-valuemin={0}
		aria-valuemax={Math.round(road.length)}
		aria-valuenow={Math.round(m)}
		aria-valuetext="km {formatKm(m)} of {formatKm(road.length)}"
		class="bg-ink/4 relative h-20 cursor-ew-resize touch-none overflow-hidden rounded-lg select-none sm:h-24"
		onpointerdown={drag}
		onpointermove={drag}
		onkeydown={key}
	>
		<svg
			viewBox="0 0 {W} {H}"
			preserveAspectRatio="none"
			class="absolute inset-0 block h-full w-full"
			aria-hidden="true"
		>
			{#each runs as r, i (i)}
				<path d={r.d} class={GRADE_FILL[r.step]} />
			{/each}
			<path
				d={line}
				fill="none"
				class="stroke-ink"
				stroke-width="2"
				vector-effect="non-scaling-stroke"
			/>
		</svg>
		{#each out as [from, to] (from)}
			<span
				class="bg-surface/80 absolute inset-y-0"
				style="left:{pct(from)};width:{pct(to - from)}"
			></span>
		{/each}
		{#if marked}
			<span
				data-testid="scout-marked"
				class="border-ink bg-ink/15 absolute inset-y-0 min-w-0.5 border-x-2"
				style="left:{pct(marked[0])};width:{pct(marked[1] - marked[0])}"
			></span>
		{/if}
		{#each checks as c (c.kind + c.at)}
			<span
				class="bg-warn border-surface absolute top-1 size-2.5 -translate-x-1/2 rounded-full border"
				style="left:{pct(c.at)}"
			></span>
		{/each}
		<span
			class="bg-ink absolute inset-y-0 w-0.5 -translate-x-1/2"
			style="left:{pct(m)}"
		></span>
		<span
			class="border-ink bg-surface absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px]"
			style="left:{pct(m)};top:{top.toFixed(1)}%"
		></span>
	</div>
	<div
		class="text-muted font-display relative mt-1 h-4 text-xs tabular-nums"
		aria-hidden="true"
	>
		<span class="absolute left-0">0</span>
		{#each kmTicks(road.length).filter((k) => road.length - k * 1000 > road.length * 0.12) as k (k)}
			<span class="absolute -translate-x-1/2" style="left:{pct(k * 1000)}">
				{k}
			</span>
		{/each}
		<span class="absolute right-0">{formatKm(road.length)} km</span>
	</div>
</div>
