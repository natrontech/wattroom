<script module lang="ts">
	import type { PairState } from '#lib/session/sensor-status.ts';

	/**
	 * The trainer card's view-model, injected by whoever owns the trainer.
	 *
	 * Two owners, and they are not alike (#611): a voice channel holds its
	 * connection for as long as you stand in it (`TrainerOverview`), while
	 * the solo one holds a trainer paired but not yet ridden
	 * (`lib/ride/solo-trainer.svelte.ts`). Both live above the router, and so
	 * do the three read-only sensors below the trainer — those are the same
	 * singleton on every screen, so they stay wired inside this component.
	 */
	export interface TrainerSlot {
		state: PairState;
		device?: string;
		/** Live watts and cadence — the honest confirmation, not just a name. */
		reading?: string;
		/** One line under the reading when it is paired but not well (#520). */
		hint?: string;
		/** Why the last pair attempt failed; shown under the grid. */
		error?: string | null;
		onPair: () => void;
		onForget: () => void;
		/** A simulated trainer, when the caller is allowed to offer one (#123). */
		onSimulate?: () => void;
		/** The device's ride alone holds the trainer (ADR-0093): nothing to pair. */
		onRide?: boolean;
	}
</script>

<script lang="ts">
	// The one sensor card, everywhere a rider asks "is my trainer connected?"
	// (#1000). It used to be three components — this grid, `TrainerButton`'s
	// bare buttons in a running session, and `DeviceSlot`'s rows on /settings/equipment, the
	// last of which could not pair a trainer at all. Same state machine
	// underneath all three (`sensor-status.ts`); only the drawing had forked,
	// so only the drawing was merged.
	//
	// Two layouts, one card: the full grid a rider gets set up in (#606's
	// "Paired Devices" shape), and `compact` — the trainer alone, thumb-sized,
	// for a running session's header where the grid does not fit.
	import { device } from '#lib/device.svelte.ts';
	import type { SensorKind } from '#lib/ble/sensor.ts';
	import { cardView, restsAsChip } from '#lib/session/sensor-card.ts';
	import { sensorReading, sensorState } from '#lib/session/sensor-status.ts';
	import { sensors } from '#lib/sensors.svelte.ts';
	import {
		shifterSlot,
		type ShifterInput,
	} from '#lib/ble/controller-slot.svelte.ts';
	import { createObcNetController, obcNet } from '#lib/ble/obc-net.svelte.ts';
	import { gearsEnabled } from '#lib/ride/gears-enabled.ts';
	import Gamepad2 from '@lucide/svelte/icons/gamepad-2';
	import Wifi from '@lucide/svelte/icons/wifi';
	import Bike from '@lucide/svelte/icons/bike';
	import HeartPulse from '@lucide/svelte/icons/heart-pulse';
	import RotateCw from '@lucide/svelte/icons/rotate-cw';
	import Zap from '@lucide/svelte/icons/zap';

	let {
		trainer,
		elsewhere = {},
		targetsNote,
		compact = false,
		large = false,
	}: {
		trainer: TrainerSlot;
		/**
		 * Kinds one of the rider's OTHER screens holds, as the phrase naming
		 * it — "on your phone" (#610). A card with one shows that instead of
		 * a pair button: the hub grants one screen per sensor and would
		 * refuse a second. Empty on the solo pre-ride screens: a voice channel
		 * this tab stands in may hold the trainer (#521), and those screens
		 * show it as theirs to ride (#2635), not as another screen's.
		 */
		elsewhere?: Record<string, string>;
		/**
		 * The line a trainer card shows while another of the rider's screens
		 * writes its control point (#2075) — `trainerTargetsNote`. The same
		 * claim `elsewhere.trainer` reports, said as the sentence a rider
		 * reads, because "paired there" and "driven from there" are different
		 * things to be told. Only a voice channel knows it.
		 */
		targetsNote?: string;
		/** The trainer alone, as one row — a running session's header (#412). */
		compact?: boolean;
		/**
		 * Every control at 44 px, two cards a row at xl: /ride's pre-ride
		 * holds its buttons to that floor and sits the grid beside its card
		 * (TARGETS ride-preride 7, #3671).
		 */
		large?: boolean;
	} = $props();

	const supported = device.bluetooth;

	const SENSORS: { kind: SensorKind; label: string; icon: typeof Zap }[] = [
		{ kind: 'heart-rate', label: 'Heart rate', icon: HeartPulse },
		{ kind: 'power-meter', label: 'Power meter', icon: Zap },
		{ kind: 'cadence', label: 'Cadence', icon: RotateCw },
	];

	const BUTTON: Record<string, string> = $derived({
		primary: `btn btn-primary ${large ? 'btn-lg' : 'btn-xs'}`,
		secondary: `btn btn-secondary ${large ? 'btn-lg' : 'btn-xs'}`,
		forget: `border-muted/25 hover:border-muted/60 rounded border px-3 text-xs ${large ? 'min-h-11' : 'py-1.5'}`,
	});

	// An OpenBikeControl controller (#3335), behind its own gears switch
	// (ADR-0084 "Inputs"). The same states a sensor's card shows.
	const shifterState = $derived<PairState>(
		shifterSlot.pairing
			? 'connecting'
			: shifterSlot.status === 'connected'
				? 'connected'
				: shifterSlot.status === 'connecting'
					? 'reconnecting'
					: shifterSlot.error
						? 'failed'
						: 'idle',
	);
	/** One slot, two cards: the card of the input it holds shows its state. */
	const shifterOn = (via: ShifterInput): PairState =>
		shifterSlot.input === via ? shifterState : 'idle';

	// The desktop shell's network shifter (#3336), behind its own switch: the
	// shell browses for BikeControl while a page shows this grid.
	const netShifter = $derived(gearsEnabled('obc-net') && obcNet.available);
	$effect(() => {
		if (netShifter) obcNet.start();
	});

	/**
	 * The optional sensors, each as its card's arguments. On /ride's setup
	 * (`large`) one that only waits to be paired is a chip in one row under
	 * the trainer (#4568), so Start stays on the first screen; anything with
	 * a line to read keeps its card.
	 */
	const optional = $derived.by(() => {
		const list: {
			key: string;
			label: string;
			icon: typeof Zap;
			state: PairState;
			device?: string;
			reading?: string;
			elsewhere?: string;
			supported?: boolean;
			unavailable?: string;
			onPair: () => void;
			onForget: () => void;
		}[] = SENSORS.map((sensor) => ({
			key: sensor.kind,
			label: sensor.label,
			icon: sensor.icon,
			state: sensorState(sensor.kind),
			device: sensors.slot(sensor.kind).name,
			reading: sensorReading(sensor.kind),
			elsewhere: elsewhere[sensor.kind],
			onPair: () => void sensors.pair(sensor.kind),
			onForget: () => void sensors.forget(sensor.kind),
		}));
		if (gearsEnabled('obc'))
			list.push({
				key: 'obc',
				label: 'Shifter',
				icon: Gamepad2,
				state: shifterOn('obc'),
				device: shifterSlot.name,
				onPair: () => void shifterSlot.pair(),
				onForget: () => void shifterSlot.forget(),
			});
		if (netShifter)
			// shortcut: pairs the first controller found; a picker when a
			// rider reports two on one network.
			list.push({
				key: 'obc-net',
				label: 'Network shifter',
				icon: Wifi,
				state: shifterOn('obc-net'),
				device: shifterSlot.name,
				supported: true,
				unavailable: obcNet.denied
					? 'Allow Local Network for WattRoom in System Settings'
					: obcNet.found.length
						? undefined
						: 'Open BikeControl and turn on its network mode',
				onPair: () => {
					const [found] = obcNet.found;
					if (found)
						void shifterSlot.pair(
							() => createObcNetController(found),
							'obc-net',
						);
				},
				onForget: () => void shifterSlot.forget(),
			});
		return list.map((item) => ({
			...item,
			chip:
				large &&
				restsAsChip(
					cardView({
						state: item.state,
						supported: item.supported ?? supported,
						unavailable: item.unavailable,
						elsewhere: item.elsewhere,
					}),
				),
		}));
	});
	const chips = $derived(optional.filter((item) => item.chip));
	const simulates = $derived(
		!!trainer.onSimulate && !elsewhere.trainer && !trainer.onRide,
	);

	const trainerView = $derived(
		cardView({
			state: trainer.state,
			supported,
			elsewhere: elsewhere.trainer,
			onRide: trainer.onRide,
			hint: trainer.hint,
			targetsNote,
		}),
	);
</script>

{#snippet card(args: {
	label: string;
	icon: typeof Zap;
	required: boolean;
	state: PairState;
	device?: string;
	reading?: string;
	hint?: string;
	/** Held by another of the rider's screens: the phrase naming it (#610). */
	elsewhere?: string;
	/** Trainer only: the line naming where its targets come from (#2075). */
	targetsNote?: string;
	/** Trainer only: the ride alone holds it (ADR-0093). */
	onRide?: boolean;
	/** Not over Web Bluetooth: the network shifter (#3336). */
	supported?: boolean;
	/** Why it cannot pair here, said instead of a button. */
	unavailable?: string;
	onPair: () => void;
	onForget: () => void;
	/** The trainer on /ride's setup: the full width of the grid (#4568). */
	wide?: boolean;
})}
	{@const view = cardView({
		state: args.state,
		supported: args.supported ?? supported,
		unavailable: args.unavailable,
		elsewhere: args.elsewhere,
		onRide: args.onRide,
		hint: args.hint,
		targetsNote: args.targetsNote,
	})}
	<div
		class="panel panel-lg flex min-w-0 flex-col items-center gap-2 text-center {args.wide
			? 'col-span-full'
			: ''}"
	>
		<args.icon
			size={28}
			class={view.shape === 'live' ? 'text-ok' : 'text-muted'}
			opacity={view.instead ? 0.5 : 1}
		/>
		<div class="min-w-0">
			<p class="font-display text-sm font-bold">{args.label}</p>
			<!-- The tag's one place: its own line under the name. Beside it, it
			     wrapped under "Heart rate" and stayed beside "Shifter". The
			     trainer keeps the line blank, so a row's states line up. -->
			{#if !args.required}
				<p class="eyebrow">optional</p>
			{:else if !args.wide}
				<p class="eyebrow invisible" aria-hidden="true">optional</p>
			{/if}
			{#if view.shape === 'live'}
				<p class="mt-0.5 truncate text-xs">{args.device}</p>
				{#if args.reading}
					<p class="font-display text-ink text-sm font-bold tabular-nums">
						{args.reading}
					</p>
				{/if}
				{#if view.note}
					<!-- The tone is the view's, not this branch's (#2075,
					     errors.md): a silent trainer is a fault, another screen
					     driving is not, and the live shape used to paint both red. -->
					<p
						class="mt-0.5 text-[11px] {view.tone === 'danger'
							? 'text-danger'
							: 'text-muted'}"
					>
						{view.note}
					</p>
				{/if}
			{:else}
				<p
					class="mt-0.5 text-xs {view.tone === 'danger'
						? 'text-danger'
						: 'text-muted'}"
				>
					{view.note}
				</p>
			{/if}
		</div>
		{#if view.button}
			<!-- The trainer's Pair is the one filled button: an optional
			     sensor's is secondary, as its chip on /ride's setup is. -->
			<button
				onclick={view.button.variant === 'forget' ? args.onForget : args.onPair}
				class={BUTTON[
					view.button.variant === 'primary' && !args.required
						? 'secondary'
						: view.button.variant
				]}
			>
				{view.button.label}
			</button>
		{:else if view.instead}
			<!-- Nothing to press, and the reason why (ux.md: never a button that
			     will fail). -->
			<p class="text-muted text-[11px]">{view.instead}</p>
		{/if}
	</div>
{/snippet}

<!-- Phones are spectators (WATTROOM.md, locked) — there is no trainer to
     pair and no reason to draw the question (#412). Gated HERE rather than at
     each call site, so every surface inherits it. -->
{#if !device.spectator}
	{#if compact}
		<!-- A running session's header: the trainer alone, on one line. The
		     failure travels with the control rather than toasting past a rider
		     three metres away (errors.md). -->
		<div class="flex flex-wrap items-center gap-2">
			{#if trainerView.shape === 'live'}
				{#if trainerView.note}
					<!-- Paired but silent (#520), or driven from another of the
					     rider's screens (#2075). This is the surface a rider is on
					     while the session runs, so it is the one that most needs to
					     say a connected trainer is not doing what it looks like it
					     is doing — in the view's own tone, since only one of those
					     two is a fault. -->
					<p
						class="ride-stage:ride-word text-xs {trainerView.tone === 'danger'
							? 'text-danger'
							: 'text-muted'}"
					>
						{trainerView.note}
					</p>
				{/if}
				<!-- Riding size, quiet (#2886): at 28 px beside the coach's
				     controls it was small to hit on purpose and easy to hit by
				     mistake, and a slip unpairs the trainer mid-session. -->
				<button
					onclick={trainer.onForget}
					class="btn btn-ghost btn-lg ride-stage:ride-word ride-stage:py-2"
				>
					Unpair trainer
				</button>
			{:else if trainerView.button}
				<!-- "Pair trainer", not "Pair": the strip has no card around it to
				     say what is being paired. -->
				<!-- Riding size (ux.md): this is the strip a rider sees mid-session,
				     and re-pairing a dropped trainer is the one big button
				     errors.md asks for (#1412). The variant decides which button
				     this is — a reconnecting trainer offers the way out, and
				     wiring that to onPair opened the chooser instead (#1716). -->
				{#if trainerView.button.variant === 'forget'}
					<p
						class="ride-stage:ride-word text-xs {trainerView.tone === 'danger'
							? 'text-danger'
							: 'text-muted'}"
					>
						{trainerView.note}
					</p>
					<button
						onclick={trainer.onForget}
						class="btn btn-ghost btn-xs ride-stage:min-h-11 ride-stage:ride-word"
					>
						{trainerView.button.label} trainer
					</button>
				{:else}
					<button
						onclick={trainer.onPair}
						class="btn btn-secondary btn-lg ride-stage:ride-word ride-stage:py-2"
					>
						{trainerView.button.variant === 'primary'
							? 'Pair trainer'
							: trainerView.button.label}
					</button>
				{/if}
			{:else}
				<p class="text-muted ride-stage:ride-word text-xs">
					Trainer {trainerView.note.toLowerCase()}{trainerView.instead
						? ` — ${trainerView.instead.toLowerCase()}`
						: ''}
				</p>
			{/if}
			{#if trainer.onSimulate && trainerView.shape !== 'live' && !elsewhere.trainer && !trainer.onRide}
				<!-- Outside the pair button's branch, as the full grid has it: a
				     browser with no Web Bluetooth still simulates (#2594). -->
				<button
					onclick={trainer.onSimulate}
					class="btn btn-ghost btn-xs ride-stage:min-h-11 ride-stage:ride-word"
				>
					Ride simulated
				</button>
			{/if}
			{#if trainer.error && trainer.state !== 'connecting'}
				<p class="text-danger ride-stage:ride-word text-xs">{trainer.error}</p>
			{/if}
		</div>
	{:else}
		<div
			class="grid grid-cols-2 gap-2 {large
				? 'sm:grid-cols-4 xl:grid-cols-2'
				: optional.length === 4
					? 'sm:grid-cols-3 xl:grid-cols-5'
					: 'sm:grid-cols-4'}"
		>
			{@render card({
				label: 'Trainer',
				icon: Bike,
				required: true,
				state: trainer.state,
				device: trainer.device,
				reading: trainer.state === 'connected' ? trainer.reading : undefined,
				hint: trainer.hint,
				elsewhere: elsewhere.trainer,
				targetsNote,
				onRide: trainer.onRide,
				onPair: trainer.onPair,
				onForget: trainer.onForget,
				wide: large,
			})}
			{#if chips.length}
				<!-- One row, under the trainer and across the grid (#4568): what a
				     rider may pair, never what a rider has to read. -->
				<div class="col-span-full flex flex-wrap gap-2">
					{#each chips as item (item.key)}
						<button onclick={item.onPair} class="btn btn-secondary btn-lg">
							<item.icon size={16} class="text-muted" />
							{item.label} · Pair
						</button>
					{/each}
					{#if simulates}
						<!-- In the row rather than under the grid: a line less
						     between the trainer and Start. -->
						<button
							onclick={trainer.onSimulate}
							class="btn btn-secondary btn-lg"
						>
							Ride simulated
						</button>
					{/if}
				</div>
			{/if}
			{#each optional as item (item.key)}
				{#if !item.chip}
					{@render card({ ...item, required: false })}
				{/if}
			{/each}
		</div>
		{#if !supported}
			<!-- Each card already says "needs Chrome or Edge"; this is the part a
			     rider cannot guess — that waiting for Safari is not a plan. -->
			<p class="text-muted mt-2 text-xs">
				Web Bluetooth is Chrome or Edge, on desktop or Android. Safari has said
				it never will.
			</p>
		{/if}
		{#if trainer.error && trainer.state !== 'connecting'}
			<p class="text-danger mt-2 text-xs">{trainer.error}</p>
		{/if}
		<!-- The card only says "Couldn't connect"; the why and what-to-do go
		     here, as the trainer's do (#2650). -->
		{#each SENSORS as sensor (sensor.kind)}
			{#if sensorState(sensor.kind) === 'failed'}
				<p class="text-danger mt-2 text-xs">
					{sensor.label}: {sensors.slot(sensor.kind).error}
				</p>
			{/if}
		{/each}
		{#if shifterState === 'failed'}
			<p class="text-danger mt-2 text-xs">
				{shifterSlot.input === 'obc-net' ? 'Network shifter' : 'Shifter'}: {shifterSlot.error}
			</p>
		{/if}
		{#if gearsEnabled('obc') && shifterState !== 'connected'}
			<!-- The chooser lists OpenBikeControl only (#4236): a Zwift
			     controller never shows there, and this says where it goes. -->
			<p class="text-muted mt-2 text-xs">
				A Zwift Click, Play or Ride pairs through BikeControl: <a
					href="/settings/equipment#controllers"
					class="underline"
				>
					Controllers
				</a>.
			</p>
		{/if}
		{#if simulates && !chips.length}
			<!-- Dev-only (#123): simulated watts in a live session would count for
			     medals, XP and streaks — the fairness layer takes no fakes. Gone
			     while another screen holds the trainer: the hub would take no
			     samples from this one anyway (#610). -->
			<button
				onclick={trainer.onSimulate}
				class="btn mt-2 {large ? 'btn-secondary btn-lg' : 'btn-ghost btn-xs'}"
			>
				Ride simulated
			</button>
		{/if}
	{/if}
{/if}
