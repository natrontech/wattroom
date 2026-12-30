<script lang="ts">
	import { formatClock } from '#lib/format.ts';
	import { blockWords } from '#lib/workout/block.ts';
	import type { Segment } from '#lib/workout/types.ts';
	import {
		heartAnchor,
		heartFraction,
		heartRuns,
		splitTrace,
		type TracePoint,
		thinRun,
	} from './trace';
	import { CEILING, ZONE_NAMES, ZONE_VAR, zoneOfSegment } from './zones';
	import {
		fractionAt,
		grabAt,
		SCALE,
		secondsAt,
		SNAP_FRACTION,
		SNAP_SECONDS,
		stepFraction,
		stepSeconds,
		VIEW,
		type GraphEdit,
		type GrabKind,
	} from './graph-edit';
	import Ridges from './Ridges.svelte';
	import { sameParent } from '#lib/workout/tree.ts';

	let {
		segments,
		total,
		elapsed,
		ftp,
		trace,
		compact = false,
		marker = true,
		tv = false,
		ride = false,
		words,
		ceiling = CEILING,
		lthr,
		past = false,
		selectedPath = null,
		onSelect,
		editable = false,
		onEdit,
	}: {
		segments: Segment[];
		total: number;
		elapsed: number;
		ftp: number;
		trace: TracePoint[];
		compact?: boolean;
		/**
		 * The cursor is your position mark (G2's horizon marker), in watt. Off
		 * where something else on the surface already is — slot 1's strip over
		 * the world, under the Skyline's dot (#3668) — and the cursor is ink.
		 */
		marker?: boolean;
		/** TV mode (#3407): the FTP label reads at 3 m, like every TV word. */
		tv?: boolean;
		/** On a riding surface the FTP label is SPEC's 24 px word (TARGETS G4). */
		ride?: boolean;
		/**
		 * Each block says what it is, its target and its length (#4159): the
		 * ride's one picture of the workout. The rider's trim, so a block's
		 * watts read as slot 1's target does.
		 */
		words?: { bias: number };
		/**
		 * Top of the vertical scale, as a fraction of FTP. The ramp test rides
		 * far above the FTP it exists to correct, so 1.5 × FTP flat-tops its
		 * staircase the way it used to pin the gauge (#1565). Display only —
		 * the editor's drag maths reads the module's SCALE, so `editable` and a
		 * custom ceiling are not combined.
		 */
		ceiling?: number;
		/**
		 * The rider's LTHR (#4426): the heart line's anchor, on the FTP line.
		 * Absent, a fixed 170 bpm places the line (trace.ts).
		 */
		lthr?: number;
		/**
		 * The ride is over: its heart rate is no live data, so the line leaves
		 * the live hue for a thin muted one under the power, and the page's legend
		 * names it. The page's one picture: tall, its blocks solid ground that
		 * sinks into the page under the lines.
		 */
		past?: boolean;
		/** Editor hooks: present ⇒ blocks are clickable and select their step.
		    A path, not an index, so a repeat's child selects itself (#1004). */
		selectedPath?: number[] | null;
		onSelect?: (stepPath: number[]) => void;
		/**
		 * Shaping on the graph (#1006). Off everywhere but the editor: the ride
		 * screens and the workouts list render exactly as they did before, and
		 * nothing below runs when this is false.
		 */
		editable?: boolean;
		onEdit?: (edit: GraphEdit) => void;
	} = $props();

	const W = VIEW.width;
	const uid = $props.id();
	// A riding surface's plot fills its panel, and a past ride's its page: no
	// 8-unit margin under the baseline.
	const H = $derived(ride || past ? VIEW.base + 1 : VIEW.height);
	const BASE = VIEW.base;

	interface Drag {
		kind: GrabKind;
		path: number[];
		/** The timeline the drag is drawn against, frozen at pointerdown. */
		span: number;
		/** Where this block starts, so a duration drag is pointer-minus-start. */
		startSeconds: number;
		/** What the block shows while the hand is on it, and where. */
		readout: string;
		at: number;
	}
	let drag = $state<Drag | null>(null);
	let svg: SVGSVGElement | undefined = $state();

	// A duration drag changes the total, which would rescale the timeline under
	// the pointer and make the edge run away from the hand. The whole graph is
	// drawn against the span the drag started with, and snaps to the new one on
	// release.
	// A race or a game has no planned end (total 0): the seconds ridden so far.
	const span = $derived(drag?.span ?? (total || Math.max(elapsed, 1)));
	const x = (seconds: number) => (seconds / span) * W;
	const scale = $derived(ceiling === CEILING ? SCALE : (BASE - 8) / ceiling);
	const y = (fraction: number) => BASE - Math.min(fraction, ceiling) * scale;

	function targetText(seg: Segment, from: number, to: number): string {
		if (seg.watts !== undefined) return `${Math.round(seg.watts)} W`;
		const a = Math.round(from * 100);
		const b = Math.round(to * 100);
		return a === b ? `${a}% FTP` : `${a} → ${b}% FTP`;
	}

	// The stretched viewBox would squash a radius, so corners and the gap between
	// blocks are pixels, turned into its units by the size it is drawn at.
	let boxW = $state(0);
	let boxH = $state(0);
	const radius = $derived(ride || tv ? 10 : compact ? 3 : 6);
	const gap = $derived(
		boxW && !editable ? ((ride || tv ? 1.5 : 1) * W) / boxW : 0,
	);
	/** A block's outline, and its top edge alone: corners rounded, feet square. */
	function blockTop(x0: number, x1: number, y0: number, y1: number) {
		const [l, r] = x1 - x0 > gap * 4 ? [x0 + gap, x1 - gap] : [x0, x1];
		const rx = boxW ? Math.min((radius * W) / boxW, (r - l) / 3) : 0;
		const ry = boxH ? (radius * H) / boxH : 0;
		const lean = ((y1 - y0) * rx) / (r - l || 1);
		const foot = (yy: number) => Math.min(BASE, yy + ry);
		const top = `M${l},${foot(y0)}Q${l},${y0} ${l + rx},${y0 + lean}L${r - rx},${y1 - lean}Q${r},${y1} ${r},${foot(y1)}`;
		return { top, shape: `${top}V${BASE}H${l}Z` };
	}

	const blocks = $derived(
		segments.map((seg) => {
			const from =
				seg.kind === 'sprint'
					? ceiling
					: seg.watts !== undefined
						? seg.watts / ftp
						: (seg.fromFraction ?? 0);
			const to =
				seg.kind === 'sprint'
					? ceiling
					: seg.watts !== undefined
						? from
						: (seg.toFraction ?? from);
			const x0 = x(seg.startSeconds);
			const x1 = x(seg.startSeconds + seg.seconds);
			const zone = zoneOfSegment(seg, ftp);
			const top = blockTop(x0, x1, y(from), y(to));
			return {
				...top,
				zone,
				path: seg.stepPath,
				sprint: seg.kind === 'sprint',
				x0,
				x1,
				yFrom: y(from),
				yTo: y(to),
				kind: seg.kind,
				startSeconds: seg.startSeconds,
				seconds: seg.seconds,
				fromFraction: from,
				toFraction: to,
				label:
					seg.kind === 'road'
						? `Road · SIM · ${formatClock(seg.seconds)}`
						: seg.kind === 'sprint'
							? `Sprint — all out · ${formatClock(seg.seconds)}`
							: `Z${zone} ${ZONE_NAMES[zone]} · ${targetText(seg, from, to)} · ${formatClock(seg.seconds)}`,
			};
		}),
	);

	// On the ride a block is a dim shape until your watts fill it: the plan in
	// its zone's shade, the one under you stronger, what you rode in full colour
	// up to the watts you held. Solid mixes, so the ridges behind never muddy them;
	// halfway down, where a block's words stand, none is over 55 % (4.5:1 for ink
	// on every theme, ground-tint.test.ts).
	const painted = $derived(ride || tv);
	const PAINT = { ahead: [40, 16], now: [58, 22], ridden: [88, 22] } as const;
	type Paint = keyof typeof PAINT;
	const rideTone = (block: (typeof blocks)[number]): Paint =>
		elapsed >= block.startSeconds &&
		elapsed < block.startSeconds + block.seconds
			? 'now'
			: 'ahead';
	const zonesDrawn = $derived([...new Set(blocks.map((b) => b.zone))]);
	const zoneColor = (zone: number) => ZONE_VAR[zone] || 'var(--color-muted)';

	// --- Shaping on the graph (#1006). None of this runs unless `editable`.

	/** Client pixels → viewBox units. The SVG stretches, so both axes scale. */
	function view(event: PointerEvent): { vx: number; vy: number } {
		const rect = svg!.getBoundingClientRect();
		return {
			vx: ((event.clientX - rect.left) / rect.width) * W,
			vy: ((event.clientY - rect.top) / rect.height) * H,
		};
	}

	function startDrag(event: PointerEvent, block: (typeof blocks)[number]) {
		if (!editable || !onEdit || block.kind === 'road') return;
		const { vx, vy } = view(event);
		// Selecting on the way down is what makes the inspector track the drag.
		onSelect?.(block.path);
		drag = {
			kind: grabAt(vx, vy, block),
			path: block.path,
			span: total,
			startSeconds: block.startSeconds,
			readout: '',
			at: vx,
		};
		(event.currentTarget as Element).setPointerCapture(event.pointerId);
		event.preventDefault();
	}

	function moveDrag(event: PointerEvent) {
		if (!drag || !onEdit) return;
		const { vx, vy } = view(event);
		const free = event.altKey;
		drag.at = vx;

		if (drag.kind === 'seconds') {
			const seconds = stepSeconds(
				secondsAt(vx, drag.span) - drag.startSeconds,
				free,
			);
			drag.readout = formatClock(seconds);
			onEdit({ kind: 'seconds', path: drag.path, seconds });
			return;
		}

		if (drag.kind === 'reorder') {
			const over = blocks.find((b) => vx >= b.x0 && vx < b.x1);
			if (!over || !sameParent(over.path, drag.path)) return;
			const from = drag.path[drag.path.length - 1];
			const to =
				over.path[over.path.length - 1] +
				(vx > (over.x0 + over.x1) / 2 ? 1 : 0);
			if (to === from || to === from + 1) return;
			onEdit({ kind: 'reorder', path: drag.path, to });
			drag.path = [...drag.path.slice(0, -1), to > from ? to - 1 : to];
			return;
		}

		const fraction = stepFraction(fractionAt(vy), free);
		drag.readout = `${Math.round(fraction * 100)}% FTP · ${Math.round(fraction * ftp)} W`;
		onEdit({ kind: drag.kind, path: drag.path, fraction });
	}

	const endDrag = () => (drag = null);

	/**
	 * The same operations without a mouse. The step list is a complete keyboard
	 * path on its own; this is the shortcut for a rider already on the graph.
	 */
	function editKeys(event: KeyboardEvent, block: (typeof blocks)[number]) {
		if (!editable || !onEdit || block.kind === 'road') return;
		const by = event.altKey ? 1 : SNAP_SECONDS;
		if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
			const now = block.seconds;
			const seconds = stepSeconds(
				now + (event.key === 'ArrowRight' ? by : -by),
				true,
			);
			event.preventDefault();
			onEdit({ kind: 'seconds', path: block.path, seconds });
			return;
		}
		if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
		if (block.kind === 'sprint') return;
		const step = event.key === 'ArrowUp' ? SNAP_FRACTION : -SNAP_FRACTION;
		event.preventDefault();
		// A ramp keeps its shape: both ends move together, so arrows raise the
		// whole ramp rather than silently flattening it.
		if (block.kind === 'ramp') {
			onEdit({
				kind: 'rampFrom',
				path: block.path,
				fraction: stepFraction(block.fromFraction + step),
			});
			onEdit({
				kind: 'rampTo',
				path: block.path,
				fraction: stepFraction(block.toFraction + step),
			});
			return;
		}
		onEdit({
			kind: 'target',
			path: block.path,
			fraction: stepFraction(block.fromFraction + step),
		});
	}

	const cursorColor = $derived(
		marker ? 'var(--color-watt)' : 'var(--color-ink)',
	);
	// Your position: watt where it is your marker (G2), ink where it is not.
	const cursor = $derived({
		x1: x(elapsed),
		y1: 0,
		x2: x(elapsed),
		y2: BASE,
		class: marker ? 'text-watt glow-stroke' : 'text-ink',
		// On the ride it rises out of the block into the sky and fades there.
		stroke: painted ? `url(#${uid}-cursor)` : 'currentColor',
		'stroke-width': 2,
		'vector-effect': 'non-scaling-stroke' as const,
	});

	// One polyline per continuously-ridden run: skip makes the clock jump,
	// and a single line across those jumps draws work that never happened. Each
	// run is thinned to one low and one high per viewBox unit (#2878): the graph cannot
	// draw more, and a long ride's line is rebuilt every second.
	const runs = $derived(
		splitTrace(trace).map((run) =>
			thinRun(run, span / W)
				.map((sample) => `${x(sample.t)},${y(sample.w / ftp)}`)
				.join(' '),
		),
	);
	/** A run of the trace closed down to the baseline. */
	const area = (points: string) =>
		`${points.slice(0, points.indexOf(','))},${BASE} ${points} ${points.slice(
			points.lastIndexOf(' ') + 1,
			points.lastIndexOf(','),
		)},${BASE}`;
	// Where your line ends now: the live dot, on the cursor.
	const head = $derived.by(() => {
		const last = trace.at(-1);
		return painted && !compact && marker && last && elapsed - last.t <= 3
			? { x: x(elapsed), y: y(last.w / ftp) }
			: null;
	});

	// The heart rate over the blocks (#4426), on a scale of its own: half the
	// anchor on the floor, LTHR on the FTP line. Only where a strap reports,
	// and not on a strip too short to tell two lines apart.
	const anchor = $derived(compact ? 0 : heartAnchor(lthr));
	const heart = $derived(
		anchor > 0
			? heartRuns(trace).map((run) =>
					thinRun(run, span / W, (point) => point.h ?? 0).map((sample) => ({
						x: x(sample.t),
						y: y(heartFraction(sample.h ?? 0, anchor)),
					})),
				)
			: [],
	);
	const heartLines = $derived(
		heart.map((run) => run.map((p) => `${p.x},${p.y}`).join(' ')),
	);
	const heartHead = $derived(heart.at(-1)?.at(-1));
</script>

{#snippet heartLine()}
	{#each heartLines as points, i (i)}
		<!-- The heart line (#4426): live data in the live hue (unless `past`), and never
		     glowing — the glow stays your power's and your marker's. A
		     surface halo under it keeps it apart from a Z6 or Z7 fill. -->
		<polyline
			{points}
			class="text-surface"
			fill="none"
			stroke="currentColor"
			stroke-width="4"
			stroke-linejoin="round"
			opacity={past ? 0.8 : 0.6}
			vector-effect="non-scaling-stroke"
		/>
		<polyline
			{points}
			class={past ? 'text-muted' : 'text-watt'}
			fill="none"
			stroke="currentColor"
			stroke-width={past ? 1.5 : 2}
			stroke-linejoin="round"
			vector-effect="non-scaling-stroke"
		/>
	{/each}
{/snippet}

<!-- On the TV the graph takes what height its panel is given (#3677). -->
<div
	bind:clientWidth={boxW}
	bind:clientHeight={boxH}
	class="relative {tv || ride ? 'h-full' : ''} {ride && !compact
		? 'in-[.flat-ground]:flat-sky forced-colors:bg-[Canvas]'
		: ''}"
>
	{#if ride && !compact}
		<!-- Flat, the workout stands where the road does: before the range. -->
		<div class="hidden in-[.flat-ground]:contents"><Ridges /></div>
	{/if}
	<svg
		bind:this={svg}
		viewBox="0 0 {W} {H}"
		class="relative w-full {tv || ride
			? 'h-full'
			: past
				? 'h-52 sm:h-72'
				: compact
					? 'h-14'
					: editable
						? 'h-40 sm:h-56'
						: 'h-28'}"
		preserveAspectRatio="none"
	>
		{#each blocks as block, i (i)}
			{@const picked =
				selectedPath !== null &&
				block.path.join('.') === selectedPath.join('.')}
			<!-- Opacity via class, not attribute, so hover/selected states can win.
			     tabindex/role/keydown appear together or not at all — the static
			     checker can't see that through the conditionals. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<path
				d={block.shape}
				style:color={zoneColor(block.zone)}
				class="{editable
					? picked
						? 'opacity-100'
						: 'opacity-55'
					: picked || past
						? 'opacity-80'
						: painted
							? block.sprint
								? 'opacity-60'
								: ''
							: block.sprint
								? 'opacity-30'
								: 'opacity-45'} {onSelect
					? 'cursor-pointer outline-none hover:opacity-70 focus-visible:outline-2 focus-visible:outline-current'
					: ''}"
				fill={painted
					? `url(#${uid}-${rideTone(block)}-${block.zone})`
					: 'currentColor'}
				role={onSelect || editable ? 'button' : undefined}
				tabindex={onSelect || editable ? 0 : undefined}
				aria-label={onSelect ? block.label : undefined}
				onclick={onSelect && (() => onSelect(block.path))}
				onpointerdown={editable ? (e) => startDrag(e, block) : undefined}
				onpointermove={editable ? moveDrag : undefined}
				onpointerup={editable ? endDrag : undefined}
				onpointercancel={editable ? endDrag : undefined}
				onkeydown={onSelect &&
					((e) => {
						if (e.key === 'Enter' || e.key === ' ') onSelect(block.path);
						else editKeys(e, block);
					})}
			>
				<title>{block.label}</title>
			</path>
		{/each}
		{#if painted}
			{#each zonesDrawn as zone (zone)}
				{#each Object.entries(PAINT) as [paint, [top, foot]] (paint)}
					<linearGradient id="{uid}-{paint}-{zone}" x1="0" y1="0" x2="0" y2="1">
						{#each [top, foot] as share, at (at)}
							<stop
								offset={at}
								style="stop-color:color-mix(in oklab, {zoneColor(
									zone,
								)} {share}%, var(--color-surface))"
							/>
						{/each}
					</linearGradient>
				{/each}
			{/each}
			<linearGradient
				id="{uid}-cursor"
				gradientUnits="userSpaceOnUse"
				x1="0"
				y1="0"
				x2="0"
				y2={BASE}
			>
				<stop offset="0" stop-color={cursorColor} stop-opacity="0" />
				<stop offset="0.45" stop-color={cursorColor} />
			</linearGradient>
			<!-- What you rode, in full colour: the blocks again, cut to your line. -->
			<clipPath id="{uid}-ridden">
				{#each runs as points, i (i)}<polygon points={area(points)} />{/each}
			</clipPath>
			<g clip-path="url(#{uid}-ridden)" class="pointer-events-none">
				{#each blocks as block, i (i)}
					{#if block.startSeconds < elapsed}
						<path d={block.shape} fill="url(#{uid}-ridden-{block.zone})" />
					{/if}
				{/each}
			</g>
		{/if}
		{#if past && blocks.length === 0}
			<!-- No workout under it: the ride's own power is the ground. -->
			{#each runs as points, i (i)}
				<polygon
					points={area(points)}
					class="text-neon"
					fill="currentColor"
					opacity="0.45"
				/>
			{/each}
		{/if}
		{#if past}
			<!-- The blocks sink into the page, so the lines read over any zone. -->
			<linearGradient id="{uid}-haze" x1="0" y1="0" x2="0" y2="1">
				<stop
					offset="0"
					style="stop-color:var(--color-surface);stop-opacity:0.1"
				/>
				<stop
					offset="1"
					style="stop-color:var(--color-surface);stop-opacity:0.75"
				/>
			</linearGradient>
			<rect width={W} height={BASE} fill="url(#{uid}-haze)" />
		{/if}
		<!-- Crisp top edge per block: the profile's shape, not just its tint. -->
		{#each past ? [] : blocks as block, i (i)}
			<path
				d={block.top}
				style:color={zoneColor(block.zone)}
				fill="none"
				stroke="currentColor"
				stroke-width={compact ? 1.5 : 2}
				opacity={painted && rideTone(block) !== 'now' ? 0.55 : 0.9}
				vector-effect="non-scaling-stroke"
			/>
		{/each}

		<!-- FTP reference over the fills: the one line that gives every block scale. -->
		<line
			x1="0"
			y1={y(1)}
			x2={W}
			y2={y(1)}
			class="text-muted opacity-50"
			stroke="currentColor"
			stroke-width="1"
			stroke-dasharray="6 5"
			vector-effect="non-scaling-stroke"
		/>

		{#if past}{@render heartLine()}{/if}
		{#each runs as points, i (i)}
			<!-- ink, not white (ADR-0005): the trace has to survive daylight surfaces. -->
			<polyline
				{points}
				class="text-ink"
				fill="none"
				stroke="currentColor"
				stroke-width={painted ? 1.25 : 2}
				stroke-linejoin="round"
				opacity={past || painted ? 0.95 : 0.7}
				vector-effect="non-scaling-stroke"
			/>
		{/each}

		{#if !past}{@render heartLine()}{/if}

		{#if elapsed > 0 && !words}
			<!-- watt marks live data only — previews pass elapsed 0 and get no cursor. -->
			<line {...cursor} />
		{/if}
		<line
			x1="0"
			y1={BASE}
			x2={W}
			y2={BASE}
			stroke="currentColor"
			stroke-width="1"
			class="text-muted opacity-40"
			vector-effect="non-scaling-stroke"
		/>
	</svg>
	{#if drag?.readout}
		<!-- The number where the hand is. HTML for the same reason as the FTP
		     label below: the stretched viewBox would distort <text>. -->
		<span
			class="bg-surface-raised text-ink border-muted/30 num pointer-events-none absolute top-1 rounded-sm border px-1.5 py-0.5 text-xs"
			style="left: {Math.min(78, (drag.at / W) * 100)}%"
		>
			{drag.readout}
		</span>
	{/if}
	{#if !compact}
		<!-- HTML, not <text>: preserveAspectRatio="none" would stretch glyphs. -->
		<span
			class="text-muted pointer-events-none absolute right-1.5 -translate-y-full {tv ||
			ride
				? 'leading-none font-medium'
				: 'num'} {tv
				? 'text-[3vh]'
				: ride
					? 'pb-1 text-[max(13px,1.9vh)]'
					: 'text-xs'}"
			style="top: {(y(1) / H) * 100}%"
		>
			FTP{past ? ` ${ftp} W` : ''}
		</span>
	{/if}
	{#if heartHead && !past}
		<!-- What the second line is, at its head: the unit, in its colour. -->
		<span
			class="text-watt pointer-events-none absolute -translate-y-full pl-1 {tv
				? 'text-[2.4vh] leading-none font-medium'
				: ride
					? 'text-[max(13px,1.9vh)] leading-none font-medium'
					: 'text-xs'}"
			style="left: {Math.min(
				94,
				(heartHead.x / W) * 100,
			)}%; top: {(heartHead.y / H) * 100}%"
		>
			BPM
		</span>
	{/if}
	{#if words}
		<!-- What each block is, inside it halfway up its lower end (#4159), off
		     the rider's trace along its top: target and length in ink, which
		     reads over every zone's fill, the current block's bold. One line
		     the block's width: a part that does not fit wraps onto a clipped
		     second line, the length first, so a narrow block says less or
		     nothing rather than overrun its neighbour. The empty first span,
		     a line tall, keeps even the target off line one when it is too
		     wide (an empty line would be 0 px and show line two). -->
		{#each segments as seg, i (i)}
			{@const [target, length] = blockWords(seg, ftp, words.bias)}
			{@const block = blocks[i]}
			{@const now =
				elapsed >= seg.startSeconds && elapsed < seg.startSeconds + seg.seconds}
			<p
				data-testid="block-words"
				data-now={now}
				class="num text-ink pointer-events-none absolute flex h-[1lh] -translate-y-1/2 flex-wrap justify-center overflow-hidden px-1 text-[max(13px,1.9vh)] leading-tight tracking-wide whitespace-nowrap data-[now=false]:font-medium data-[now=false]:opacity-80 data-[now=true]:font-bold"
				style="left:{(block.x0 / W) * 100}%;width:{((block.x1 - block.x0) / W) *
					100}%;top:{((Math.max(block.yFrom, block.yTo) + BASE) / 2 / H) *
					100}%"
			>
				<!-- The current block gives its length only: slot 1 owns its target
				     (D17, #4189). -->
				<span class="h-full"></span>{#if !now}<span class="shrink-0">
						{target}
					</span><span class="ml-2 shrink-0">· {length}</span>{:else}<span
						class="shrink-0"
					>
						{length}
					</span>{/if}
			</p>
		{/each}
		{#if elapsed > 0}
			<!-- The cursor over the words, so no word cuts your marker (G2). -->
			<svg
				viewBox="0 0 {W} {H}"
				preserveAspectRatio="none"
				aria-hidden="true"
				class="pointer-events-none absolute inset-0 h-full w-full"
			>
				<line {...cursor} />
			</svg>
		{/if}
	{/if}
	{#if head}
		<!-- You, on your own line: HTML, as the stretched viewBox makes an egg of a
		     circle. -->
		<span
			aria-hidden="true"
			data-testid="graph-head"
			class="bg-watt text-watt glow-stroke ring-surface pointer-events-none absolute size-[max(12px,1.6vh)] -translate-1/2 rounded-full ring-2 forced-colors:bg-[Highlight]"
			style="left:{(head.x / W) * 100}%;top:{(head.y / H) * 100}%"
		></span>
	{/if}
</div>
