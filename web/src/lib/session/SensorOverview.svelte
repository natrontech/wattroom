<script module lang="ts">
	import type { Snippet } from 'svelte';
	import type { PairState } from '#lib/session/sensor-status.ts';

	/**
	 * The trainer row's view-model, injected by whoever owns the trainer.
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
		/** Why the last pair attempt failed; shown on its row. */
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
	// The one list of sensors, everywhere a rider asks "is my trainer
	// connected?" (#1000), over one state machine (`sensor-status.ts`).
	//
	// Two layouts: the list a rider gets set up in, the trainer first, and
	// `compact` — the trainer alone, thumb-sized, for a running session's
	// header where the list does not fit.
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
		 * it — "on your phone" (#610). A row with one shows that instead of
		 * a pair button: the hub grants one screen per sensor and would
		 * refuse a second. Empty on the solo pre-ride screens: a voice channel
		 * this tab stands in may hold the trainer (#521), and those screens
		 * show it as theirs to ride (#2635), not as another screen's.
		 */
		elsewhere?: Record<string, string>;
		/**
		 * The line a trainer's row shows while another of the rider's screens
		 * writes its control point (#2075) — `trainerTargetsNote`. The same
		 * claim `elsewhere.trainer` reports, said as the sentence a rider
		 * reads, because "paired there" and "driven from there" are different
		 * things to be told. Only a voice channel knows it.
		 */
		targetsNote?: string;
		/** The trainer alone, as one row — a running session's header (#412). */
		compact?: boolean;
		/**
		 * Every control at 44 px: /ride's pre-ride holds its buttons to that
		 * floor (TARGETS ride-preride 7, #3671).
		 */
		large?: boolean;
	} = $props();

	const supported = device.bluetooth;

	// `about` is what an unpaired one is worth pairing for, in place of "Not
	// connected": its Pair button says that already.
	const SENSORS: {
		kind: SensorKind;
		label: string;
		icon: typeof Zap;
		about: string;
	}[] = [
		{
			kind: 'heart-rate',
			label: 'Heart rate',
			icon: HeartPulse,
			about: 'In a session your crew sees it, until you stop sharing',
		},
		{
			kind: 'power-meter',
			label: 'Power meter',
			icon: Zap,
			about: "Your ride is scored on it instead of the trainer's watts",
		},
		{
			kind: 'cadence',
			label: 'Cadence',
			icon: RotateCw,
			about: 'Most trainers already send it',
		},
	];

	const BUTTON: Record<string, string> = $derived({
		primary: `btn btn-primary ${large ? 'btn-lg' : 'btn-xs'}`,
		secondary: `btn btn-secondary ${large ? 'btn-lg' : 'btn-xs'}`,
		forget: `btn btn-ghost ${large ? 'btn-lg' : 'btn-xs'}`,
	});

	// An OpenBikeControl controller (#3335), behind its own gears switch
	// (ADR-0084 "Inputs"). The same states a sensor's row shows.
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
	/** One slot, two rows: the row of the input it holds shows its state. */
	const shifterOn = (via: ShifterInput): PairState =>
		shifterSlot.input === via ? shifterState : 'idle';

	// The desktop shell's network shifter (#3336), behind its own switch: the
	// shell browses for BikeControl while a page shows this list.
	const netShifter = $derived(gearsEnabled('obc-net') && obcNet.available);
	$effect(() => {
		if (netShifter) obcNet.start();
	});

	/**
	 * The optional sensors, each as its row's arguments. On /ride's setup
	 * (`large`) one that only waits to be paired is a chip under the list
	 * (#4568), so Start stays on the first screen; anything with a line to
	 * read keeps its row.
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
			about?: string | Snippet;
			error?: string;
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
			about: sensor.about,
			error: sensors.slot(sensor.kind).error ?? undefined,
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
				about: zwiftLine,
				error: shifterSlot.error ?? undefined,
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
				error: shifterSlot.error ?? undefined,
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

<!-- The chooser lists OpenBikeControl only (#4236): a Zwift controller never
     shows there, and this says where it goes. -->
{#snippet zwiftLine()}
	Zwift Click, Play or Ride: see
	<a href="/settings/equipment#controllers" class="btn-link">Controllers</a>
{/snippet}

{#snippet row(args: {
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
	/** What it is worth pairing for, while it only waits to be paired. */
	about?: string | Snippet;
	/** Why the last attempt failed, and what to do about it (#2650). */
	error?: string;
	onPair: () => void;
	onForget: () => void;
})}
	{@const reachable = args.supported ?? supported}
	{@const view = cardView({
		state: args.state,
		supported: reachable,
		unavailable: args.unavailable,
		elsewhere: args.elsewhere,
		onRide: args.onRide,
		hint: args.hint,
		targetsNote: args.targetsNote,
	})}
	<li class="flex items-center gap-3 px-4 py-3 sm:gap-4">
		<args.icon
			size={20}
			class="shrink-0 {view.shape === 'live' ? 'text-ok' : 'text-muted'}"
			opacity={view.instead ? 0.5 : 1}
			aria-hidden="true"
		/>
		<!-- The device and its reading are siblings under the name: the e2e finds
		     the watts beside the trainer's name. -->
		<div
			class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 text-[13px]"
		>
			<p class="w-full text-sm font-medium">{args.label}</p>
			{#if view.shape === 'live'}
				<p class="text-muted min-w-0 truncate" title={args.device}>
					{args.device}
				</p>
				{#if args.reading}
					<p class="num font-bold whitespace-nowrap">{args.reading}</p>
				{/if}
			{/if}
			{#if view.note}
				<!-- The tone is the view's, not this branch's (#2075, errors.md): a
				     silent trainer is a fault, another screen driving is not. -->
				<p
					class="w-full {view.tone === 'danger' ? 'text-danger' : 'text-muted'}"
				>
					{#if args.about && view.button?.variant === 'primary'}
						{#if typeof args.about === 'string'}{args.about}{:else}{@render args.about()}{/if}
					{:else}
						{view.note}
					{/if}
				</p>
			{/if}
			{#if args.error}
				<p class="text-danger w-full" role="alert">{args.error}</p>
			{/if}
			{#if view.instead && reachable}
				<!-- Nothing to press, and the reason why (ux.md: never a button that
				     will fail). A browser that reaches none of them says so once,
				     under the list. -->
				<p class="text-muted w-full">{view.instead}</p>
			{/if}
		</div>
		{#if view.button}
			<!-- The trainer's Pair is the one filled button: an optional
			     sensor's is secondary, as its chip on /ride's setup is. -->
			<button
				onclick={view.button.variant === 'forget' ? args.onForget : args.onPair}
				class="shrink-0 {BUTTON[
					view.button.variant === 'primary' && !args.required
						? 'secondary'
						: view.button.variant
				]}"
				aria-label="{view.button.label} {args.label.toLowerCase()}"
			>
				{view.button.label}
			</button>
		{/if}
	</li>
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
				<!-- "Pair trainer", not "Pair": the strip has no row around it to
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
				<!-- Outside the pair button's branch, as the full list has it: a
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
		<ul class="panel panel-flush divide-frame divide-y">
			{@render row({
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
				error:
					trainer.state !== 'connecting'
						? (trainer.error ?? undefined)
						: undefined,
				onPair: trainer.onPair,
				onForget: trainer.onForget,
			})}
			{#each optional as item (item.key)}
				{#if !item.chip}
					{@render row({
						...item,
						required: false,
						error: item.state === 'failed' ? item.error : undefined,
					})}
				{/if}
			{/each}
		</ul>
		{#if !supported}
			<!-- The part a rider cannot guess: waiting for Safari is not a plan. -->
			<p class="text-muted mt-2 text-[13px]">
				Pairing needs Chrome or Edge, on a computer or on Android. Safari has no
				Web Bluetooth.
			</p>
		{/if}
		{#if chips.length}
			<!-- Under the list (#4568): what a rider may pair, never what a rider
			     has to read. -->
			<div class="mt-3 flex flex-wrap gap-2">
				{#each chips as item (item.key)}
					<button onclick={item.onPair} class="btn btn-secondary btn-lg">
						<item.icon size={16} class="text-muted" />
						{item.label} · Pair
					</button>
				{/each}
				{#if simulates}
					<!-- In the row rather than under it: a line less between the
					     trainer and Start. -->
					<button onclick={trainer.onSimulate} class="btn btn-secondary btn-lg">
						Ride simulated
					</button>
				{/if}
			</div>
			{#if chips.some((item) => item.key === 'obc')}
				<p class="text-muted mt-2 text-[13px]">{@render zwiftLine()}</p>
			{/if}
		{:else if simulates}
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
