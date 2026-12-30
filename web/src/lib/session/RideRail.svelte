<script lang="ts">
	/**
	 * The ride's glance (the ride HUD): one row of numbers on the world, no
	 * panel, read left to right in the same order on every ride. The lead
	 * stands left: the watts, the target and a workout's time left with what is
	 * next, or a road's grade. The rest stands right: speed and distance on a
	 * road, and cadence, heart and the ride's time always. The rail's chevron
	 * (the riding surface's) adds its second row, the power details.
	 *
	 * Every number stands on one baseline with its label under it, so the eye
	 * finds a number by its place. Three sizes and one label: the watts, the
	 * one number beside them, and every other number. Sized in vh, the TV's
	 * column, and capped by the rail's own width, so a sidebar or a player
	 * beside it makes the row smaller instead of breaking it
	 * (docs/spec/riding.md).
	 */
	import { untrack, type Snippet } from 'svelte';
	import { ZONE_BG, ZONE_NAMES, zoneOf } from '#lib/components/zones.ts';
	import { formatClock, wkg } from '#lib/format.ts';
	import { pulse } from '#lib/motion/transitions.ts';
	import type { LiveStats } from '#lib/ride/live-stats.svelte.ts';
	import { aheadLine } from '#lib/ride/road-readout.ts';
	import type { RoadReadout } from '#lib/road/readout.ts';
	import { computerShown } from '#lib/session/computer-shown.svelte.ts';
	import PowerTrack from '#lib/session/PowerTrack.svelte';
	import { nextFor, ridesTheRoad, type Block } from '#lib/workout/block.ts';

	let {
		watts,
		stale = false,
		target = 0,
		ftp,
		kg = 0,
		stats,
		block = null,
		road,
		grade,
		speedKph,
		cadence,
		hr,
		elapsed,
		gear,
		status,
		strip,
		title = '',
		more,
		children,
	}: {
		/** The 3 s power. */
		watts: number;
		/** Nothing measured: the numbers go to a dash and lose their glow. */
		stale?: boolean;
		/** The block's target watts; 0 while none is asked. */
		target?: number;
		ftp: number;
		/** For W/kg in the details. */
		kg?: number;
		/** The ride's live stats, for the details. */
		stats?: LiveStats;
		block?: Block | null;
		/** Where on a road: the grade, the grade ahead, the distance. */
		road?: RoadReadout;
		/** Off a road, the grade the rider set (a free ride's − and +). */
		grade?: number;
		/** The dot's speed on a road, in km/h. */
		speedKph?: number;
		cadence: number;
		hr: number;
		/** The ride's time, in seconds. */
		elapsed: number;
		/** The virtual gear, while one shifts. */
		gear?: string;
		/** The ride's persistent status line, while one holds. */
		status?: Snippet;
		/** The workout's strip over the world. */
		strip?: Snippet;
		/** The ride's name, the details row's first word: the road or the workout. */
		title?: string;
		/** The details row's controls: a session's HR share and execution meter. */
		more?: Snippet;
		/** A line under the numbers that stays in view: a race's radio, a ride's notes. */
		children?: Snippet;
	} = $props();

	const dash = (v: string) => (stale ? '—' : v);
	// v2-erg's window round the target, as the head draws it.
	const round5 = (w: number) => Math.round(w / 5) * 5;
	const ahead = $derived(road ? aheadLine(road) : null);
	const hasGrade = $derived(!!road || grade !== undefined);
	// The last three seconds of a block light its clock (v2-erg's 3-2-1).
	const counting = $derived(!!block && block.secondsLeft <= 3);
	// A harder block's 3-2-1 is heard as well: the clock beats with each tick.
	const leadIn = $derived(block?.leadIn ?? 0);
	let leftNode = $state<HTMLElement>();
	$effect(() => {
		if (leadIn > 0) pulse(leftNode);
	});
	const left = $derived(
		road && road.toTopM !== undefined
			? { label: 'To top', m: road.toTopM }
			: road
				? { label: 'To go', m: (road.totalKm - road.km) * 1000 }
				: null,
	);
	const km = (m: number) =>
		m < 1000
			? { value: `${Math.round(m / 100) * 100}`, unit: 'm' }
			: { value: (m / 1000).toFixed(1), unit: 'km' };
	const details = $derived(computerShown.details);
	// The zone you ride in now: none while nothing is measured or at 0 W.
	const zone = $derived(
		stale || watts <= 0 || ftp <= 0 ? 0 : zoneOf(watts, ftp),
	);

	// The gear pulses once when it changes (ADR-0084), never on arrival.
	let gearNode = $state<HTMLElement>();
	let gearSeen = untrack(() => gear);
	$effect(() => {
		if (gear === gearSeen) return;
		gearSeen = gear;
		pulse(gearNode);
	});

	// SPEC's TV column, never under the desk's floors. A desk's row is capped by
	// the rail's own width (cqw), a phone's pair by the screen's; a sprint's
	// four digits give a little more.
	const hero = $derived(
		!stale && watts >= 1000
			? 'text-[min(max(4.75rem,12vh),13vw)] md:text-[max(4.75rem,min(12vh,7cqw))]'
			: 'text-[min(max(4.75rem,12vh),17.5vw)] md:text-[max(4.75rem,min(12vh,8.5cqw))]',
	);
	// Under 360 px the pair, a minus and a decimal need a little more room.
	const TWO =
		'text-[min(max(3.25rem,9vh),12vw)] max-[22.4rem]:text-[10vw] md:text-[max(3.25rem,min(9vh,6cqw))]';
	const SEC =
		'text-[min(max(1.5rem,5vh),7.5vw)] md:text-[max(1.5rem,min(5vh,max(2.25rem,3cqw)))]';
	const WORDS = 'text-[min(max(0.875rem,3vh),5vw)] leading-tight';
	// Words where a number stands, on its baseline: `truncate` would clip a
	// descender the cap-box leaves outside.
	const NAME = `${WORDS} cap-box text-ink overflow-x-clip font-semibold text-ellipsis whitespace-nowrap`;
	const LABEL =
		'text-ink/75 max-w-full truncate text-[max(13px,1.9vh)] leading-tight font-medium';
	// Ink, not muted: over the world a muted grey is the sky's own colour.
	const UNIT = 'text-ink/75 ml-[0.15em] text-[0.42em] font-semibold';
	// The figures' own box, no line around it: the baseline is the box's foot,
	// so a label stands as far under a big number as under a small one.
	const NUM = 'font-display cap-box font-bold tabular-nums whitespace-nowrap';
	const BAR = 'mt-[0.5vh] h-[max(6px,0.9vh)]';
	// Both tracks, edged: on the light theme their ground alone is lost.
	const TRACK = `${BAR} ring-ink/20 rounded-full ring-1`;
	// One cell: its number over its label, the same on every cell.
	const CELL = 'flex min-w-0 flex-col gap-[max(6px,1.2vh)]';
	const GAP = 'gap-x-[max(1.25rem,2cqw)]';
	// The rest, one grid on a phone, one row on a desk: short of room beside
	// the lead it moves under it whole, and wraps only where that is too narrow.
	// A phone's grid runs on under the chevron (`--rail-edge`, the surface's),
	// so three numbers with their units keep to their own columns.
	const ROW =
		'max-md:-mr-(--rail-edge,0px) grid grid-cols-3 items-baseline gap-x-4 gap-y-[2vh] md:flex md:flex-wrap md:gap-x-[max(1.25rem,2cqw)]';
</script>

{#snippet cell(label: string, value: string, unit = '', testid?: string)}
	<div class={CELL} data-cell={label}>
		<span data-testid={testid} class="{NUM} {SEC} text-ink min-w-[2.6ch]">
			{value}{#if unit}<span class={UNIT}>{unit}</span>{/if}
		</span>
		<span class={LABEL}>{label}</span>
	</div>
{/snippet}

{#snippet gradeCell(size: string)}
	<div class={CELL} data-cell="Grade">
		<span data-testid="rail-grade" class="{NUM} {size} text-ink min-w-[3.4ch]">
			{(road?.grade ?? grade ?? 0).toFixed(1)}<span class={UNIT}>%</span>
		</span>
		<!-- What the road does ahead, where it changes: in ink, on the grade. -->
		<span class={LABEL}>
			Grade{#if ahead && !block}{' '}·
				<span data-testid="rail-ahead" class="text-ink font-semibold">
					{ahead}
				</span>{/if}
		</span>
	</div>
{/snippet}

<div
	data-testid="ride-rail"
	class="@container flex flex-col gap-[max(12px,2vh)] py-2"
>
	{#if status}
		<div class="[&:not(:has(*))]:hidden">{@render status()}</div>
	{/if}
	<div
		class="flex flex-col gap-y-[max(12px,2vh)] md:flex-row md:flex-wrap md:items-baseline md:justify-between {GAP}"
	>
		<!-- The lead: the watts and the one number a rider reads beside them. -->
		<div class="flex min-w-0 items-baseline justify-between {GAP}">
			<div class="{CELL} shrink-0" data-cell="Watts">
				<span
					data-testid="rail-watts"
					class="{NUM} {hero} min-w-[2.6ch] tracking-[-0.03em] {stale
						? 'text-muted'
						: 'text-watt glow-text'}"
				>
					{dash(`${Math.round(watts)}`)}
				</span>
				<span class={LABEL}>
					Watts{#if target <= 0 && zone}{' '}· Z{zone}
						<!-- A phone's grade stands beside it: the bar below names it. -->
						<span class="max-md:sr-only">{ZONE_NAMES[zone]}</span>{/if}
				</span>
				{#if target > 0}
					<PowerTrack
						watts={stale ? 0 : watts}
						{target}
						{ftp}
						from={round5(target * 0.8)}
						fullScale={round5(target * 1.2)}
						needle={!stale}
						class={TRACK}
					/>
				{:else if ftp > 0}
					<!-- The seven zones in a row, yours lit (Zwift's power bar). -->
					<div
						data-testid="rail-zones"
						role="img"
						aria-label={zone ? `zone ${zone}, ${ZONE_NAMES[zone]}` : 'no zone'}
						class="flex gap-[3px] {BAR}"
					>
						{#each [1, 2, 3, 4, 5, 6, 7] as z (z)}
							<span
								class="{ZONE_BG[z]} flex-1 rounded-full {z === zone
									? ''
									: 'opacity-25'}"
							></span>
						{/each}
					</div>
				{/if}
			</div>
			<!-- What the block asks, beside what you give. A phone has no room for
			     it here and draws it first in the row below. -->
			{#if target > 0}
				<div class="hidden shrink-0 md:block">
					{@render cell('Target', `${target}`, 'W')}
				</div>
			{/if}
			{#if block}
				<div class="{CELL} shrink-0" data-cell="Time left">
					<span
						bind:this={leftNode}
						data-testid="rail-left"
						class="{NUM} {TWO} min-w-[4.4ch] origin-left {counting
							? 'text-neon'
							: 'text-ink'}"
					>
						{formatClock(block.secondsLeft)}
					</span>
					<span class={LABEL}>
						{block.place ??
							`${block.label || 'Block'} · ${block.index} of ${block.count}`}
					</span>
					{#if block.done !== undefined}
						<!-- How far through the block, under its clock as the track is
						     under the watts. -->
						<div
							data-testid="rail-done"
							aria-hidden="true"
							class="bg-surface-raised overflow-hidden forced-colors:border {TRACK}"
						>
							<div
								class="bg-ink h-full w-full origin-left rounded-full forced-colors:bg-[CanvasText]"
								style="transform:scaleX({block.done})"
							></div>
						</div>
					{/if}
				</div>
			{:else if hasGrade}
				{@render gradeCell(TWO)}
			{/if}
			{#if block?.next}
				<div class="hidden min-w-0 lg:block">
					{@render nextCell(block.next)}
				</div>
			{/if}
		</div>
		<div class={ROW}>
			{#if target > 0}
				<div class="md:hidden">{@render cell('Target', `${target}`, 'W')}</div>
			{/if}
			{#if block?.next}
				<div class="{target > 0 ? 'col-span-2' : 'col-span-3'} lg:hidden">
					{@render nextCell(block.next)}
				</div>
			{/if}
			<!-- In a workout the grade shows only where the trainer rides it
			     (#4426): in ERG the watts are the work. -->
			{#if block && hasGrade && ridesTheRoad(block)}{@render gradeCell(
					SEC,
				)}{/if}
			{#if speedKph !== undefined && !block}
				{@render cell('Speed', dash(speedKph.toFixed(1)), 'km/h')}
			{/if}
			{#if left && !block}
				{@const d = km(left.m)}
				{@render cell(left.label, d.value, d.unit)}
			{/if}
			{@render cell('Cadence', dash(`${cadence}`), 'rpm')}
			{#if hr > 0}{@render cell('Heart', dash(`${hr}`), 'bpm')}{/if}
			{@render cell('Time', formatClock(elapsed), '', 'ride-clock')}
			{#if gear}
				<div class={CELL} data-cell="Gear">
					<span
						bind:this={gearNode}
						aria-live="polite"
						class="{NUM} {SEC} text-neon min-w-[2ch]"
					>
						{gear.replace(/^Gear /, '')}
					</span>
					<span class={LABEL}>Gear</span>
				</div>
			{/if}
		</div>
	</div>
	{#if details}
		<!-- The second row, behind the chevron: the same cells, the power's details. -->
		<div
			id="rail-details"
			data-testid="rail-details"
			class="border-ink/15 border-t pt-[max(12px,2vh)] {ROW}"
		>
			{#if title}
				<div class="{CELL} col-span-3 md:max-w-[24ch]" data-cell="Ride">
					<span class={NAME}>{title}</span>
					<span class={LABEL}>Ride</span>
				</div>
			{/if}
			{#if kg > 0}{@render cell('W/kg', dash(wkg(watts, kg)))}{/if}
			{#if ftp > 0}{@render cell('Zone', dash(`Z${zoneOf(watts, ftp)}`))}{/if}
			{#if stats?.seconds}
				{@render cell('10 s', dash(`${stats.power10}`), 'W')}
				{@render cell('30 s', dash(`${stats.power30}`), 'W')}
				{@render cell('NormPower', `${stats.normPower}`, 'W')}
				{@render cell('Intensity', stats.intensity.toFixed(2))}
				{@render cell('Work', `${stats.kj}`, 'kJ')}
			{/if}
			{#if more}
				<div class="col-span-3 flex items-end gap-4">
					{@render more()}
				</div>
			{/if}
		</div>
	{/if}
	{#if strip}<div class="h-[max(2rem,4vh)]">{@render strip()}</div>{/if}
	{#if children}
		<!-- Unlifted: it spans the rail, and a card under the seat must stay on top of it. -->
		<div class="flex flex-wrap gap-x-4 {WORDS} [&:not(:has(*))]:hidden">
			{@render children()}
		</div>
	{/if}
</div>

{#snippet nextCell(next: NonNullable<Block['next']>)}
	<div class={CELL} data-cell="Next">
		<span data-testid="rail-next" class={NAME}>
			{next.label}{#if next.watts > 0}{' '}{next.watts} W{/if}
		</span>
		<span class={LABEL}>Next · {nextFor(next.seconds)}</span>
	</div>
{/snippet}
