<script lang="ts">
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Copy from '@lucide/svelte/icons/copy';
	import Redo2 from '@lucide/svelte/icons/redo-2';
	import Repeat from '@lucide/svelte/icons/repeat';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import { goto } from '$app/navigation';
	import { account } from '#lib/account.svelte.ts';
	import { page } from '$app/state';
	import { tick, untrack, type Snippet } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import Banner from '#lib/components/Banner.svelte';
	import CadenceLane from '#lib/components/CadenceLane.svelte';
	import EffortMark from '#lib/components/EffortMark.svelte';
	import IntervalGraph from '#lib/components/IntervalGraph.svelte';
	import { applyEdit, type GraphEdit } from '#lib/components/graph-edit.ts';
	import StartFrom from './StartFrom.svelte';
	import StepList from './StepList.svelte';
	import {
		plannedZoneSeconds,
		ZONE_BG,
		ZONE_NAMES,
		zoneOfStep,
	} from '#lib/components/zones.ts';
	import ZoneBar from '#lib/components/ZoneBar.svelte';
	import { formatClock } from '#lib/format.ts';
	import { plannedLoad } from '#lib/workout/effort.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { customWorkouts } from '#lib/workout/custom.svelte.ts';
	import { durationSeconds, flatten } from '#lib/workout/engine.ts';
	import { createHistory, type Snapshot } from '#lib/workout/history.svelte.ts';
	import { guardLeaving } from '#lib/workout/leave-guard.svelte.ts';
	import { LIMITS } from '#lib/workout/validate.ts';
	import { isTyping } from '#lib/keys.ts';
	import {
		duplicate,
		move,
		removeAndSelect,
		stepAt,
		wrapInRepeat,
	} from '#lib/workout/tree.ts';
	import { byId } from '#lib/workout/library.ts';
	import { backFrom, withPick } from '#lib/session/doors.ts';
	import type {
		RampStep,
		RepeatStep,
		SteadyStep,
		Workout,
	} from '#lib/workout/types.ts';
	import { validateWorkout } from '#lib/workout/validate.ts';

	// The rider steers by this preview — it is the workout they are about to
	// ride — so it scales to their own FTP; 265 only covers the flicker
	// before `me` lands (#1003).
	const FTP = $derived(account.me?.ftpWatts || 265);
	const custom = customWorkouts();

	// ?from= copies a library workout as a starting point; ?w= edits a saved
	// one — the shelf lives on the account now, so ?w= hydrates when it lands.
	// State, not a constant: it is the PUT target, and it has to be cleared the
	// moment the sheet stops being that workout — a hydration miss or a loaded
	// copy used to keep it, so Save overwrote the saved workout with a fresh
	// sheet (audit 2026-09-09).
	const requestedId = page.url.searchParams.get('w');
	let editingId = $state(requestedId);
	const fromId = page.url.searchParams.get('from') ?? '';
	const source = requestedId
		? undefined
		: byId(fromId, account.me?.lthr)?.workout;
	// Opened from a session picker (#4082): Save and Discard go back to it.
	const back = backFrom(page.url);

	let workout = $state<Workout>(
		source
			? { ...structuredClone(source), name: `${source.name} (copy)` }
			: {
					name: 'New workout',
					author: 'you',
					steps: [{ type: 'steady', seconds: 600, target: 0.75 }],
				},
	);
	let hydrated = $state(!requestedId);
	// Twenty minutes of shaping used to leave without a word (#1711): Discard
	// is a link and the sidebar is one tap away. The guard /ride and /ramp
	// share; a save stands it down before the navigation it triggers.
	let saved = $state(false);
	guardLeaving(() => history.canUndo && !saved, {
		title: 'Leave without saving?',
		body: 'The changes to this workout are not saved. Leave, and they are gone.',
		action: 'Leave',
	});
	$effect(() => {
		if (hydrated || !custom.loaded) return;
		// A shelf that could not be read is said below with a Retry, and Save
		// stays off: a sheet the shelf could not read must not be saved over
		// it. Not folded into `status`, which had no Retry (audit 2026-09-09).
		if (custom.error) return;
		const saved = editingId ? custom.byId(editingId)?.workout : undefined;
		if (saved) {
			workout = $state.snapshot(saved) as Workout;
		} else {
			status = 'That saved workout was not found — this starts fresh.';
			editingId = null;
		}
		history.reset({
			workout: $state.snapshot(workout) as Workout,
			selected,
			editingId,
		});
		hydrated = true;
	});
	// Selection is a path into the step tree: [i] top-level, [i, j] inside a
	// repeat — that's what makes repeat children editable in the same inspector.
	let selected = $state<number[] | null>([0]);
	// Beside the list there is room for the step's fields. Below `lg` they open
	// under its row: under the whole list, a tapped step changed nothing in view.
	const desk = new MediaQuery('min-width: 64rem');

	/**
	 * iOS keeps the focus in a field when a button is tapped, and the tap may move
	 * the selection off the step: leaving the field first commits what was typed.
	 */
	function commitField(event?: MouseEvent) {
		const field = document.activeElement;
		if (field instanceof HTMLInputElement && field !== event?.target)
			field.blur();
	}

	/** Selects a step, and below `lg` brings its fields into view. */
	async function pick(path: number[] | null) {
		selected = path;
		if (desk.current) return;
		await tick();
		document.getElementById('step')?.scrollIntoView({ block: 'nearest' });
	}

	/** A verb of the open step, which below `lg` stays under the finger while its step moves. */
	async function act(button: HTMLElement, verb: () => number[] | null) {
		const { top } = button.getBoundingClientRect();
		selected = verb();
		if (desk.current) return;
		await tick();
		const again = document.querySelector<HTMLElement>(
			`#step [aria-label="${button.ariaLabel}"]`,
		);
		if (!again) {
			// The last step went, and its fields with it.
			document
				.querySelector<HTMLElement>('[aria-label="add a step"] button')
				?.focus();
			return;
		}
		again.focus({ preventScroll: true });
		document.getElementById('page-body')!.scrollTop +=
			again.getBoundingClientRect().top - top;
	}

	function removeStep(path: number[]): number[] | null {
		const next = removeAndSelect(workout, path);
		void offerUndo('Step deleted.');
		return next;
	}
	let status = $state<string | null>(
		!requestedId && fromId && !source
			? 'That workout link didn’t match anything — this starts fresh.'
			: null,
	);

	// Undo/redo (#1005). One effect over the whole sheet, so every surface that
	// mutates it — the list, the inspector, a drag, #1006's graph — is covered
	// without any of them knowing history exists. $state.snapshot reads every
	// property, which is exactly the subscription this needs.
	// untracked: the seed is deliberately the sheet as it is right now — the
	// starting point undo walks back to, not a value that follows edits.
	const history = untrack(() =>
		createHistory({
			workout: $state.snapshot(workout) as Workout,
			selected,
			editingId,
		}),
	);
	$effect(() => {
		const sheet = $state.snapshot(workout) as Workout;
		// untracked: moving the selection is not an edit, and record() writes
		// state this effect must not then re-read.
		untrack(() => {
			history.record({ workout: sheet, selected, editingId });
			withdrawUndo();
		});
	});

	// The toast undoes the newest entry, so it goes with the next edit: left
	// standing, it would take back that one instead.
	let undoToast: number | null = null;
	function withdrawUndo() {
		if (undoToast !== null) toasts.dismiss(undoToast);
		undoToast = null;
	}
	async function offerUndo(text: string) {
		// The edit it is about is recorded first.
		await tick();
		undoToast = toasts.push(text, { undo: () => apply(history.undo()) });
	}
	$effect(() => withdrawUndo);

	function apply(entry: Snapshot | null) {
		if (!entry) return;
		workout = entry.workout;
		selected = entry.selected;
		editingId = entry.editingId ?? null;
	}

	function keys(event: KeyboardEvent) {
		if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z')
			return;
		// In a field the browser's own undo is the one the rider means.
		if (isTyping(event)) return;
		event.preventDefault();
		apply(event.shiftKey ? history.redo() : history.undo());
	}

	// The preview runs the real engine, so it cannot flatter the JSON.
	const segments = $derived(flatten(workout));
	const total = $derived(durationSeconds(workout));
	const check = $derived(validateWorkout(workout));
	const current = $derived(
		selected === null ? null : stepAt(workout, selected),
	);
	const zones = $derived(plannedZoneSeconds(segments, FTP));
	// A road sets the watts, so there is no Load to name.
	const cost = $derived(
		segments.some((seg) => seg.kind === 'road') ? 0 : plannedLoad(workout, FTP),
	);

	// The library's own bands (docs/spec/workouts.md), one tap each.
	const CADENCES = [
		{ word: 'Big gear', low: 55, high: 65 },
		{ word: 'Climbing', low: 70, high: 80 },
		{ word: 'Steady', low: 85, high: 95 },
		{ word: 'Quick', low: 95, high: 110 },
		{ word: 'Spinning', low: 100, high: 120 },
	];

	// Riders think in minutes (#126): "8:30" or a bare "10" (minutes) — raw
	// seconds were a dev unit that leaked into the UI.
	// Watts and % FTP are one field with two units (#1712): the engine reads
	// watts when set, so switching clears the other, and the number carries
	// over at the rider's current FTP.
	function useWatts(step: SteadyStep) {
		step.watts = Math.max(1, Math.round((step.target ?? 0) * FTP));
		delete step.target;
	}
	function useFraction(step: SteadyStep) {
		step.target = Math.max(
			0.2,
			Math.round(((step.watts ?? 0) / FTP) * 100) / 100,
		);
		delete step.watts;
	}

	function parseDuration(raw: string): number | null {
		const text = raw.trim();
		const clock = /^(\d+):([0-5]\d)$/.exec(text);
		const seconds = clock
			? Number(clock[1]) * 60 + Number(clock[2])
			: /^\d+$/.test(text)
				? Number(text) * 60
				: null;
		return seconds !== null &&
			seconds >= LIMITS.minSeconds &&
			seconds <= LIMITS.maxSeconds
			? seconds
			: null;
	}

	// Loading replaces the sheet with a copy — the library stays pristine and a
	// saved custom never edits in place from here (that is ?w=). Undo over
	// confirm (errors.md): the click runs, the toast is the way back.
	function load(next: Workout, asCopy: boolean) {
		workout = structuredClone($state.snapshot(next) as Workout);
		if (asCopy) {
			workout.name = `${next.name} (copy)`;
			// A copy is a new workout: it saves beside the one you opened, never
			// over it. Reloading the one you opened keeps editing it.
			editingId = null;
		}
		selected = null;
		// It undoes through the same stack ⌘Z does, so the two can never
		// disagree about what "back" means.
		void offerUndo(`Loaded “${next.name}” in place of your steps.`);
	}

	// A refused save is its own slot with its own tone: it shared `status`
	// with two unrelated notices and read as a warning (#1392).
	let saveError = $state<string | null>(null);
	// A new workout on a full shelf is a 429 waiting to happen (#1414), and
	// errors.md says not to render the button that will fail. Editing one
	// that is already saved is never refused, so only a new one is gated.
	const shelfFull = $derived(!editingId && custom.full);
	// One save at a time: a second tap on a slow connection saved it twice.
	let saving = $state(false);
	async function save() {
		if (saving) return;
		saving = true;
		const result = await custom.save(
			$state.snapshot(workout) as Workout,
			editingId ?? undefined,
		);
		if (result.error) {
			saveError = result.error;
			saving = false;
			return;
		}
		saveError = null;
		saved = true;
		// The picker opening on it is the confirmation, one tap from Start.
		if (back) {
			void goto(withPick(back, result.id));
			return;
		}
		// The toast is the confirmation and the way to ride it; nothing read
		// the ?saved= the page used to carry.
		toasts.push(`Saved “${workout.name}” — ride it.`, {
			href: `/ride?w=${result.id}`,
		});
		void goto('/workouts');
	}

	// The library, folded behind one button: the steps are the page.
	let starting = $state(false);

	const samePath = (a: number[] | null, b: number[] | undefined) =>
		!!a && !!b && a.length === b.length && a.every((n, i) => n === b[i]);
</script>

<svelte:head>
	<title>{workout.name || 'New workout'} · Workouts · WattRoom</title>
</svelte:head>

<svelte:window onkeydown={keys} onclickcapture={commitField} />

<main class="page">
	<header class="flex flex-wrap items-center gap-x-3 gap-y-3">
		<!-- A visible field: an input that looks like a title never gets renamed. -->
		<input
			bind:value={workout.name}
			aria-label="Workout name"
			class="input min-w-0 flex-1 basis-64 text-xl font-semibold sm:max-w-xl"
		/>
		<div class="ml-auto flex items-center gap-2">
			<a href={back ?? '/workouts'} class="btn btn-ghost">Discard</a>
			<button
				onclick={save}
				disabled={!check.ok || !hydrated || shelfFull || saving}
				class="btn btn-primary"
			>
				Save
			</button>
		</div>
	</header>

	<!-- Validation is inline and constant: a rider should never press Save to find out. -->
	{#if saveError}
		<div class="mt-3">
			<Banner tone="error">
				{saveError}
				{#snippet action()}
					<button onclick={save} class="btn-link text-xs">Retry</button>
				{/snippet}
			</Banner>
		</div>
	{:else if !check.ok}
		<div class="mt-3">
			<Banner tone="error">
				{check.error}
				{#snippet action()}
					{#if check.path && !samePath(selected, check.path)}
						<!-- The field can be three blocks below on a phone: one tap
						     selects the step, and the inspector says it again there. -->
						<button
							onclick={() => pick(check.ok ? null : (check.path ?? null))}
							class="btn-link text-xs"
						>
							Show the step
						</button>
					{/if}
				{/snippet}
			</Banner>
		</div>
	{:else if shelfFull}
		<div class="mt-3">
			<Banner tone="warn">
				Your shelf is full at {custom.max} workouts. Delete one to save this.
				{#snippet action()}
					<a href="/workouts" class="btn-link text-xs">Open the shelf</a>
				{/snippet}
			</Banner>
		</div>
	{:else if !hydrated && custom.error}
		<div class="mt-3">
			<Banner tone="error">
				{custom.error} Saving waits until it loads.
				{#snippet action()}
					<button onclick={() => custom.retry()} class="btn-link text-xs">
						Retry
					</button>
				{/snippet}
			</Banner>
		</div>
	{:else if status}
		<div class="mt-3">
			<Banner tone="warn">{status}</Banner>
		</div>
	{/if}

	<div class="panel panel-flush mt-4 overflow-hidden">
		<div class="flex items-center gap-1 py-1.5 pr-2 pl-4">
			<!-- What it comes to, moving with every change: how long, how hard and
			     what it costs. -->
			<p
				class="num text-muted mr-auto flex flex-wrap items-center gap-x-3 text-sm whitespace-nowrap"
			>
				<span class="text-ink font-semibold">{formatClock(total)}</span>
				<EffortMark {workout} ftp={FTP} />
				{#if cost > 0}<span class="max-sm:hidden">Load {cost}</span>{/if}
			</p>
			<!-- ⌘Z has a face (#1392): the two verbs the whole sheet answers to. -->
			<button
				onclick={() => apply(history.undo())}
				disabled={!history.canUndo}
				class="icon-btn text-muted hover:text-ink hover:bg-ink/5 pointer-coarse:icon-btn-lg"
				aria-label="Undo"
				title="Undo (⌘Z)"
			>
				<Undo2 size={17} />
			</button>
			<button
				onclick={() => apply(history.redo())}
				disabled={!history.canRedo}
				class="icon-btn text-muted hover:text-ink hover:bg-ink/5 pointer-coarse:icon-btn-lg"
				aria-label="Redo"
				title="Redo (⇧⌘Z)"
			>
				<Redo2 size={17} />
			</button>
			<button
				onclick={() => (starting = true)}
				class="btn btn-secondary shrink-0 whitespace-nowrap"
			>
				Start from…
			</button>
		</div>
		<IntervalGraph
			{segments}
			{total}
			elapsed={0}
			ftp={FTP}
			trace={[]}
			selectedPath={selected}
			onSelect={(path) => {
				// A pointer going down, so before the click that would commit it.
				commitField();
				selected = path;
			}}
			editable
			onEdit={(edit: GraphEdit) => applyEdit(workout, edit, FTP)}
		/>
		<CadenceLane {segments} textClass="px-4 pt-2" />
		<div class="px-4 pt-3 pb-4">
			<ZoneBar seconds={zones} legend />
		</div>
	</div>

	<div class="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
		<section class="min-w-0">
			<StepList
				{workout}
				{selected}
				ftp={FTP}
				onpick={pick}
				onremove={removeStep}
				detail={desk.current ? undefined : inspector}
			/>
		</section>
		{#if desk.current}
			<aside class="sticky top-6 min-w-0 self-start" aria-label="step">
				{@render inspector()}
			</aside>
		{/if}
	</div>
</main>

{#if starting}
	<StartFrom
		own={custom.all}
		ftp={FTP}
		onpick={(next, id) => load(next, id !== editingId)}
		onclose={() => (starting = false)}
	/>
{/if}

<!-- One setting: its name and at most a short line, its control at the right. -->
{#snippet field(label: string, line: string, control: Snippet)}
	<div class="setting-row">
		<div class="min-w-0">
			<p class="text-sm font-medium">{label}</p>
			{#if line}<p class="text-muted num text-[13px]">{line}</p>{/if}
		</div>
		<div class="flex shrink-0 items-center gap-2">{@render control()}</div>
	</div>
{/snippet}

<!-- A from–to pair; empty is no bound on that side. -->
{#snippet band(
	unit: 'rpm' | 'bpm',
	low: 'cadenceLow' | 'hrLow',
	high: 'cadenceHigh' | 'hrHigh',
	least: number,
	most: number,
)}
	{#each [low, high] as key (key)}
		{#if key === high}<span class="text-muted">–</span>{/if}
		<input
			type="number"
			aria-label="{unit} {key === low ? 'from' : 'to'}"
			min={least}
			max={most}
			placeholder="–"
			value={(current as SteadyStep)[key] ?? ''}
			oninput={(event) =>
				((current as SteadyStep)[key] =
					event.currentTarget.value === ''
						? undefined
						: Number(event.currentTarget.value))}
			class="input num w-18 text-right"
		/>
	{/each}
{/snippet}

{#snippet inspector()}
	{#if current}
		<div class="panel py-1">
			<!-- Every verb the step's right-click menu holds, visible: a menu is a
			     shortcut, never the only way (ux.md). Delete stands last (G8). -->
			<div class="flex items-center py-2">
				<span
					class="mr-2.5 h-5 w-1.5 shrink-0 rounded-full {current.type ===
					'sprint'
						? 'bg-z7'
						: current.type === 'repeat' || current.type === 'road'
							? 'bg-muted/40'
							: ZONE_BG[zoneOfStep(current, FTP)]}"
				></span>
				<h2 class="section-title mr-auto capitalize">{current.type}</h2>
				{#each [{ label: 'Move up', icon: ChevronUp, run: () => move(workout, selected!, -1) ?? selected }, { label: 'Move down', icon: ChevronDown, run: () => move(workout, selected!, 1) ?? selected }, { label: 'Duplicate', icon: Copy, run: () => duplicate(workout, selected!) ?? selected }, { label: 'Delete', icon: Trash2, run: () => removeStep(selected!) }] as verb (verb.label)}
					<button
						onclick={(event) => act(event.currentTarget, verb.run)}
						class="icon-btn text-muted hover:bg-ink/5 pointer-coarse:icon-btn-lg {verb.label ===
						'Delete'
							? 'hover:text-danger -mr-2'
							: 'hover:text-ink'}"
						aria-label={verb.label}
						title={verb.label}
					>
						<verb.icon size={17} />
					</button>
				{/each}
			</div>

			<div class="divide-frame border-frame divide-y border-t">
				{#if current.type !== 'repeat'}
					{#snippet duration()}
						<input
							aria-label="Duration"
							value={formatClock((current as SteadyStep).seconds)}
							onchange={(event) => {
								const step = current as SteadyStep;
								const parsed = parseDuration(event.currentTarget.value);
								if (parsed !== null) step.seconds = parsed;
								event.currentTarget.value = formatClock(step.seconds);
							}}
							class="input num w-24 text-right"
						/>
					{/snippet}
					{@render field('Duration', 'm:ss, or minutes', duration)}
				{/if}

				{#if current.type === 'steady'}
					<!-- A step written in watts (#1712): the inspector used to show it
					     as 0 % and write a target the engine ignores, while the graph
					     drew the true height. -->
					{@const inWatts = current.watts !== undefined}
					{#snippet target()}
						{@const step = current as SteadyStep}
						{#if inWatts}
							<input
								type="number"
								aria-label="Target (watts)"
								min="1"
								max={LIMITS.maxWatts}
								value={step.watts}
								oninput={(event) =>
									(step.watts = Number(event.currentTarget.value))}
								class="input num w-20 text-right"
							/>
						{:else}
							<input
								type="number"
								aria-label="Target (% FTP)"
								min="20"
								max={LIMITS.maxFraction * 100}
								value={Math.round((step.target ?? 0) * 100)}
								oninput={(event) =>
									(step.target = Number(event.currentTarget.value) / 100)}
								class="input num w-20 text-right"
							/>
						{/if}
						<div class="bg-ink/5 flex rounded" role="group" aria-label="unit">
							{#each [{ word: '%', name: 'use % FTP', on: !inWatts, use: useFraction }, { word: 'W', name: 'use watts', on: inWatts, use: useWatts }] as unit (unit.word)}
								<button
									type="button"
									onclick={() => !unit.on && unit.use(step)}
									aria-pressed={unit.on}
									aria-label={unit.name}
									class="min-w-9 rounded px-2 py-2 text-sm font-medium pointer-coarse:min-h-11 pointer-coarse:min-w-11 {unit.on
										? 'bg-ink/10 text-ink'
										: 'text-muted hover:text-ink'}"
								>
									{unit.word}
								</button>
							{/each}
						</div>
					{/snippet}
					{@render field(
						'Target',
						`${
							inWatts
								? `${Math.round(((current.watts ?? 0) / FTP) * 100)}% FTP`
								: `${Math.round((current.target ?? 0) * FTP)} W`
						} · ${ZONE_NAMES[zoneOfStep(current, FTP)]}`,
						target,
					)}

					<!-- Cadence and HR bands (#66, #67): display-only and optional, so
					     folded unless the step carries one (#1392). -->
					<details
						class="py-3.5"
						open={current.cadenceLow !== undefined ||
							current.cadenceHigh !== undefined ||
							current.hrLow !== undefined ||
							current.hrHigh !== undefined}
					>
						<!-- A 24 px target (G5, #3906) whose padding sits in the gaps
						     around it, so the panel keeps its rhythm. -->
						<summary
							class="-my-2 cursor-pointer py-2 text-sm font-medium pointer-coarse:-my-3 pointer-coarse:py-3"
						>
							Cadence and heart rate
						</summary>
						<p class="text-muted mt-1 text-[13px]">
							Shown while riding, never scored. Cadence from 51 rpm.
						</p>
						{#snippet rpm()}
							{@render band('rpm', 'cadenceLow', 'cadenceHigh', 51, 150)}
						{/snippet}
						{#snippet bpm()}
							{@render band('bpm', 'hrLow', 'hrHigh', 60, 220)}
						{/snippet}
						<div class="-mb-3.5">
							{@render field('Cadence', 'rpm', rpm)}
							<div
								class="mb-3.5 flex flex-wrap gap-1"
								role="group"
								aria-label="cadence"
							>
								{#each CADENCES as { word, low, high } (word)}
									{@const step = current as SteadyStep}
									{@const on =
										step.cadenceLow === low && step.cadenceHigh === high}
									<button
										type="button"
										aria-pressed={on}
										title="{low}–{high} rpm"
										onclick={() => {
											step.cadenceLow = on ? undefined : low;
											step.cadenceHigh = on ? undefined : high;
										}}
										class="rounded-full px-3 py-1 text-[13px] font-medium pointer-coarse:min-h-11 {on
											? 'bg-ink text-paper'
											: 'bg-ink/6 text-muted hover:bg-ink/12 hover:text-ink'}"
									>
										{word}
									</button>
								{/each}
							</div>
							<div class="-mt-3.5">
								{@render field('Heart rate', 'bpm', bpm)}
							</div>
						</div>
						<!-- HR hold (#67): only once there is a band to hold, and shown
						     while it is set, so a band cleared under a hold leaves the
						     rider a way to take the hold off. -->
						{#if current.hrLow !== undefined || current.hrHigh !== undefined || current.hrHold}
							<label class="mt-3.5 flex items-start justify-between gap-4">
								<span class="min-w-0">
									<span class="block text-sm font-medium">
										Hold my heart rate in this band
									</span>
									<span class="text-muted block text-[13px]">
										Moves your watts by at most 10 % of FTP; with only an upper
										limit, only down. Rides alone, never scored.
									</span>
								</span>
								<input
									type="checkbox"
									checked={current.hrHold ?? false}
									onchange={(event) =>
										((current as SteadyStep).hrHold =
											event.currentTarget.checked || undefined)}
									class="switch mt-0.5 shrink-0"
								/>
							</label>
						{/if}
					</details>
				{:else if current.type === 'repeat'}
					{#snippet times()}
						<input
							type="number"
							aria-label="Repeats"
							min="1"
							max="50"
							bind:value={(current as RepeatStep).times}
							class="input num w-20 text-right"
						/>
					{/snippet}
					{@render field('Repeats', '', times)}
				{:else if current.type === 'road'}
					<p class="text-muted py-3.5 text-[13px]">
						Ride the road in SIM at its felt grade.
					</p>
				{:else if current.type === 'sprint'}
					<p class="text-muted py-3.5 text-[13px]">
						No target: the trainer switches to slope and the watts are yours.
					</p>
				{:else}
					{#each ['from', 'to'] as const as end (end)}
						{#snippet share()}
							<input
								type="number"
								aria-label="{end} (%)"
								min="20"
								max="200"
								value={Math.round((current as RampStep)[end] * 100)}
								oninput={(event) =>
									((current as RampStep)[end] =
										Number(event.currentTarget.value) / 100)}
								class="input num w-20 text-right"
							/>
							<span class="text-muted text-sm">%</span>
						{/snippet}
						{@render field(
							end === 'from' ? 'From' : 'To',
							`${Math.round((current as RampStep)[end] * FTP)} W`,
							share,
						)}
					{/each}
				{/if}

				{#if !check.ok && samePath(selected, check.path)}
					<p class="text-danger py-3 text-[13px]">{check.error}</p>
				{/if}

				{#if current.type !== 'repeat'}
					<div class="py-1.5">
						<button
							onclick={() => pick(wrapInRepeat(workout, selected!) ?? selected)}
							class="btn btn-ghost -ml-4"
						>
							<Repeat size={15} /> Wrap in a repeat
						</button>
					</div>
				{/if}
			</div>
		</div>
	{:else}
		<p class="text-muted text-sm">
			Pick a step, here or in the graph, to change it.
		</p>
	{/if}
{/snippet}
