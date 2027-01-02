<script lang="ts">
	/**
	 * The ride's glance (the ride HUD): the numbers on the world, no panel, in
	 * the same places on every ride. How hard: the watts over their target or
	 * zone. How long, in a workout: the block's time left over its name and
	 * what is next; off one, how fast. Then two rows of one size: speed,
	 * distance and time over cadence, heart and grade. A block that asks for a
	 * cadence or a heart rate says so on that number, and one that holds your
	 * heart rate gives it the watts' place. The road's map stands at
	 * the right (the riding surface's), and its chevron adds the power details.
	 *
	 * Three sizes: the watts, the one number beside them, and every other. Sized in vh, the TV's
	 * column, and capped by the rail's own width, so a sidebar or a player
	 * beside it makes the row smaller instead of breaking it
	 * (docs/spec/riding.md).
	 */
	import { untrack, type Snippet } from 'svelte';
	import { ZONE_BG, ZONE_NAMES, zoneOf } from '#lib/components/zones.ts';
	import { formatClock, formatClockLong, wkg } from '#lib/format.ts';
	import { pulse } from '#lib/motion/transitions.ts';
	import type { LiveStats } from '#lib/ride/live-stats.svelte.ts';
	import type { RoadReadout } from '#lib/road/readout.ts';
	import { computerShown } from '#lib/session/computer-shown.svelte.ts';
	import PowerTrack from '#lib/session/PowerTrack.svelte';
	import BandTrack from '#lib/session/BandTrack.svelte';
	import GradeWedge from '#lib/road/GradeWedge.svelte';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import { createBandOff } from '#lib/workout/band-off.svelte.ts';
	import {
		cadenceBand,
		heartBand,
		nextFor,
		type Band,
		type Block,
	} from '#lib/workout/block.ts';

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
		/** The dot's speed on a road, in km/h; off one the stats say it. */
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
	// Off a road the stats' own, on the flat; a rider who stopped stands still.
	const kph = $derived(speedKph ?? (stats && (watts > 0 ? stats.speedKph : 0)));
	const km = (m: number) =>
		m < 1000
			? { value: `${Math.round(m / 100) * 100}`, unit: 'm' }
			: { value: (m / 1000).toFixed(1), unit: 'km' };
	const details = $derived(computerShown.details);
	// The zone you ride in now: none while nothing is measured or at 0 W.
	const zone = $derived(
		stale || watts <= 0 || ftp <= 0 ? 0 : zoneOf(watts, ftp),
	);

	// What the block asks of your legs and heart (#66, #67), and whether you
	// have been off it long enough to be told.
	const legs = $derived(cadenceBand(block, stale ? 0 : cadence));
	const heart = $derived(heartBand(block, hr));
	const hold = $derived(block?.hold ? heart : null);
	const legsOff = createBandOff(
		() => legs?.side,
		() => block?.index,
	);
	const heartOff = createBandOff(
		() => heart?.side,
		() => block?.index,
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
		'text-[min(max(1.5rem,5vh),6.8vw)] md:text-[max(1.5rem,min(5vh,max(min(2.25rem,4.1cqw),3.8cqw)))]';
	const WORDS = 'text-[min(max(0.875rem,3vh),5vw)] leading-tight';
	// Words where a number stands, on its baseline: `truncate` would clip a
	// descender the cap-box leaves outside.
	const NAME = `${WORDS} cap-box text-ink overflow-x-clip font-semibold text-ellipsis whitespace-nowrap`;
	/** What comes next: a word to read, where a phone has the room only for a label. */
	const NEXT =
		'text-ink/75 max-w-full truncate text-[max(13px,1.9vh)] leading-tight font-medium md:text-[max(0.875rem,min(3vh,2cqw))]';
	const LABEL =
		'text-ink/75 max-w-full truncate text-[max(13px,1.9vh)] leading-tight font-medium';
	// Ink, not muted: over the world a muted grey is the sky's own colour.
	const UNIT = 'text-ink/75 ml-[0.15em] text-[0.42em] font-semibold';
	// The figures' own box, no line around it: the baseline is the box's foot,
	// so a label stands as far under a big number as under a small one.
	const NUM = 'font-display cap-box font-bold tabular-nums whitespace-nowrap';
	/** The line under a lead number: what it is measured against. */
	const SUB = `${WORDS} md:text-[max(0.875rem,min(3vh,2.6cqw))] text-ink max-w-full truncate font-semibold`;
	const BAR = 'mt-[0.5vh] h-[max(6px,0.9vh)]';
	// Both tracks, edged: on the light theme their ground alone is lost.
	const TRACK = `${BAR} ring-ink/20 rounded-full ring-1`;
	// One cell: its number over its label, the same on every cell.
	const CELL = 'flex min-w-0 flex-col gap-[max(6px,1.2vh)]';
	const GAP = 'gap-x-[max(1.25rem,2cqw)]';
	/** Which of the two rows a number stands in, where the rail has them. */
	const ROWS = ['', '@[44rem]:row-start-1', '@[44rem]:row-start-2'];
	// The details, one grid on a phone, one row on a desk: short of room beside
	// the lead it moves under it whole, and wraps only where that is too narrow.
	// A phone's grid runs on under the chevron (`--rail-edge`, the surface's),
	// so three numbers with their units keep to their own columns.
	const ROW =
		'max-md:-mr-(--rail-edge,0px) grid grid-cols-3 items-baseline gap-x-4 gap-y-[2vh] md:flex md:flex-wrap md:gap-x-[max(1.25rem,2cqw)]';
</script>

{#snippet cell(
	label: string,
	value: string,
	unit = '',
	row: 0 | 1 | 2 = 0,
	testid?: string,
)}
	<div class="{CELL} {ROWS[row]}" data-cell={label}>
		<span data-testid={testid} class="{NUM} {SEC} text-ink min-w-[2.6ch]">
			{value}{#if unit}<span class={UNIT}>{unit}</span>{/if}
		</span>
		<span class={LABEL}>{label}</span>
	</div>
{/snippet}

<!-- A number the block has a target for: the same cell, the target in its
     label and its track under it, and an arrow for the way back into it. -->
{#snippet aimed(
	label: string,
	value: string,
	band: Band,
	off: -1 | 0 | 1,
	faster: string,
	slower: string,
)}
	<div class="{CELL} {ROWS[2]}" data-cell={label}>
		<span
			class="{NUM} {SEC} min-w-[2.6ch] {band.side
				? 'text-warn'
				: band.inBand
					? 'text-ok'
					: 'text-ink'}"
		>
			{value}<span class={UNIT}>{band.unit}</span>
		</span>
		<span class="{LABEL} flex items-center gap-1" data-testid="rail-aim">
			{label}
			<span class="text-ink font-semibold">
				{band.text.replace(` ${band.unit}`, '')}
			</span>
			<span class="text-warn size-[1.1em] shrink-0">
				{#if off}
					{@const Way = off < 0 ? ArrowUp : ArrowDown}
					<Way aria-hidden="true" class="size-full" strokeWidth={3} />
					<span class="sr-only">{off < 0 ? faster : slower}</span>
				{/if}
			</span>
		</span>
		<BandTrack {band} value={Number(value) || 0} class="h-[max(5px,0.8vh)]" />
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
		class="flex flex-col gap-y-[max(16px,2.4vh)] @[44rem]:flex-row @[44rem]:items-start {GAP}"
	>
		<!-- The lead: how hard, and how long or how fast. -->
		<div
			class="flex min-w-0 items-baseline justify-between md:justify-start {GAP}"
		>
			{#if hold}
				<div class="{CELL} shrink-0" data-cell="Heart">
					<span
						data-testid="rail-heart"
						class="{NUM} {hero} min-w-[2.6ch] tracking-[-0.03em] {hr > 0
							? 'text-watt glow-text'
							: 'text-muted'}"
					>
						{hr > 0 ? hr : '—'}
					</span>
					<span data-testid="rail-heart-target" class={SUB}>
						<span class="sr-only">Heart rate, </span>Target {hold.text}
						{#if heartOff.side}<span class="text-warn">
								{heartOff.side < 0 ? '↑' : '↓'}
							</span>{/if}
					</span>
					<BandTrack band={hold} value={hr} class="{BAR} min-w-[8rem]" />
				</div>
			{:else}
				<div class="{CELL} shrink-0" data-cell="Watts">
					<span
						data-testid="rail-watts"
						class="{NUM} {hero} min-w-[2.6ch] tracking-[-0.03em] {stale
							? 'text-muted'
							: 'text-watt glow-text'}"
					>
						{dash(`${Math.round(watts)}`)}
					</span>
					<!-- What the block asks is said once, under what you give. -->
					<span data-testid="rail-target" class={SUB}>
						{#if target > 0}<span class="sr-only">Watts, </span>Target {target} W
						{:else if zone}<span class="sr-only">Watts, </span>Z{zone}
							{ZONE_NAMES[zone]}
						{:else}Watts{/if}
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
							aria-label={zone
								? `zone ${zone}, ${ZONE_NAMES[zone]}`
								: 'no zone'}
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
			{/if}
			{#if block}
				<div class="{CELL} min-w-[9.5rem] max-md:min-w-0" data-cell="Time left">
					<span
						bind:this={leftNode}
						data-testid="rail-left"
						class="{NUM} {TWO} min-w-[4.4ch] origin-left {counting
							? 'text-neon'
							: 'text-ink'}"
					>
						{formatClock(block.secondsLeft)}
					</span>
					<span class={SUB}>
						{block.place ?? (block.label || 'Block')}
						<span class="sr-only">left</span>
					</span>
					{#if block.next}
						<span data-testid="rail-next" class={NEXT}>
							<!-- How long first: a narrow rail cuts the name, never that. -->
							Next:
							<span class="text-ink font-bold">
								{nextFor(block.next.seconds)}
							</span>{#if block.next.watts > 0}&nbsp;· {block.next.watts} W{/if}
							· {block.next.label}
						</span>
					{/if}
				</div>
			{:else if kph !== undefined}
				<div class="{CELL} shrink-0" data-cell="Speed">
					<span class="{NUM} {TWO} text-ink min-w-[3.4ch]">
						{dash(kph.toFixed(1))}
					</span>
					<span class={SUB}>km/h</span>
				</div>
			{/if}
		</div>
		<!-- The rest, two rows of one size, each number always in its place:
		     how the ride goes over how you do. A phone has them three to a row. -->
		<div
			class="@[44rem]:border-ink/15 max-@[44rem]:-mr-(--rail-edge,0px) grid grid-cols-[repeat(3,auto)] items-baseline gap-x-3 gap-y-[max(14px,2.4vh)] md:grid-cols-[repeat(3,max-content)] md:gap-x-10 @[44rem]:auto-cols-max @[44rem]:grid-flow-col-dense @[44rem]:grid-cols-none @[44rem]:grid-rows-2 @[44rem]:gap-x-[max(1.25rem,2.2cqw)] @[44rem]:border-l @[44rem]:pl-[max(1.25rem,2.2cqw)]"
		>
			{#if block && kph !== undefined}
				{@render cell('Speed', dash(kph.toFixed(1)), 'km/h', 1)}
			{/if}
			{#if road && stats}
				{@render cell('Distance', stats.km.toFixed(1), 'km', 1)}
			{/if}
			{@render cell(
				'Ride time',
				elapsed >= 3600 ? formatClockLong(elapsed) : formatClock(elapsed),
				'',
				1,
				'ride-clock',
			)}
			{#if left && !block}
				{@const d = km(left.m)}
				{@render cell(left.label, d.value, d.unit, 1)}
			{/if}
			{#if legs}
				{@render aimed(
					'Cadence',
					dash(`${cadence}`),
					legs,
					legsOff.side,
					'pedal faster',
					'pedal slower',
				)}
			{:else}{@render cell('Cadence', dash(`${cadence}`), 'rpm', 2)}{/if}
			{#if hold}
				{@render cell('Power', dash(`${Math.round(watts)}`), 'W', 2)}
			{:else if heart}
				{@render aimed(
					'Heart',
					hr > 0 ? `${hr}` : '—',
					heart,
					heartOff.side,
					'raise your heart rate',
					'lower your heart rate',
				)}
			{:else if hr > 0}{@render cell('Heart', dash(`${hr}`), 'bpm', 2)}{/if}
			{#if hasGrade}
				{@const slope = road?.grade ?? grade ?? 0}
				<div class="{CELL} @[44rem]:row-start-2" data-cell="Grade">
					<span
						data-testid="rail-grade"
						class="{NUM} {SEC} text-ink min-w-[2.6ch]"
					>
						<GradeWedge
							grade={slope}
							class="mr-[0.15em] h-[0.72em]"
						/>{slope.toFixed(1)}<span class={UNIT}>%</span>
					</span>
					<span class={LABEL}>Grade</span>
				</div>
			{/if}
			{#if gear}
				<div class="{CELL} @[44rem]:row-start-2" data-cell="Gear">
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
				{#if stats.onCadence !== null}
					{@render cell(
						'Cadence on target',
						`${Math.round(stats.onCadence * 100)}`,
						'%',
					)}
				{/if}
				{#if stats.onHeart !== null}
					{@render cell(
						'Heart on target',
						`${Math.round(stats.onHeart * 100)}`,
						'%',
					)}
				{/if}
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
