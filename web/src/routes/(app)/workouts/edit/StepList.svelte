<script lang="ts">
	import Copy from '@lucide/svelte/icons/copy';
	import GripVertical from '@lucide/svelte/icons/grip-vertical';
	import Plus from '@lucide/svelte/icons/plus';
	import Repeat from '@lucide/svelte/icons/repeat';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import type { Snippet } from 'svelte';
	import {
		contextMenu,
		MENU_HINT,
		openMenu,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';
	import { bandText } from '#lib/workout/block.ts';
	import { ZONE_BG, zoneOfStep } from '#lib/components/zones.ts';
	import { formatClock } from '#lib/format.ts';
	import {
		addInto,
		append,
		duplicate,
		move,
		reorder,
		sameParent,
		STEP_TYPES,
		wrapInRepeat,
	} from '#lib/workout/tree.ts';
	import type { Workout, WorkoutStep } from '#lib/workout/types.ts';

	let {
		workout,
		selected,
		ftp,
		onpick,
		onremove,
		detail,
	}: {
		workout: Workout;
		selected: number[] | null;
		ftp: number;
		onpick: (path: number[] | null) => void;
		/** Takes the step out and answers what is selected next. */
		onremove: (path: number[]) => number[] | null;
		/** The selected step's fields, where they open under its row. */
		detail?: Snippet;
	} = $props();

	const isSelected = (path: number[]) => selected?.join('.') === path.join('.');

	function stepSeconds(step: WorkoutStep): number {
		if (step.type === 'repeat') {
			return (
				step.times *
				step.steps.reduce((sum, inner) => sum + stepSeconds(inner), 0)
			);
		}
		return step.seconds;
	}

	function describe(step: WorkoutStep): string {
		if (step.type === 'repeat') return `${step.times} ×`;
		if (step.type === 'sprint') return 'all out';
		if (step.type === 'road') return 'SIM';
		if (step.type === 'steady') {
			return [
				step.watts !== undefined
					? `${step.watts} W`
					: `${Math.round((step.target ?? 0) * 100)}% FTP`,
				bandText(step.cadenceLow, step.cadenceHigh, 'rpm', 0)?.text,
				bandText(step.hrLow, step.hrHigh, 'bpm', 0)?.text,
			]
				.filter(Boolean)
				.join(' · ');
		}
		return `${Math.round(step.from * 100)} → ${Math.round(step.to * 100)}% FTP`;
	}

	// Drag to reorder (#170's intuitiveness bar): native HTML5 drag, no
	// dependency. The arrow buttons stay — drag is mouse-only and the keyboard
	// path is part of the editor, not a fallback. A drop is only offered
	// between siblings; tree.reorder's comment says why.
	let dragPath = $state<number[] | null>(null);
	let dropPath = $state<number[] | null>(null);
	let dropAfter = $state(false);

	const dropIndex = $derived(
		dropPath === null
			? null
			: dropPath[dropPath.length - 1] + (dropAfter ? 1 : 0),
	);

	function drop() {
		if (dragPath && dropPath && dropIndex !== null) {
			onpick(reorder(workout, dragPath, dropIndex) ?? selected);
		}
		dragPath = dropPath = null;
	}

	function stepMenu(path: number[], step: WorkoutStep): MenuEntry[] {
		return [
			{
				label: 'Duplicate',
				icon: Copy,
				onSelect: () => onpick(duplicate(workout, path) ?? selected),
			},
			{
				label: 'Move up',
				icon: ChevronUp,
				onSelect: () => onpick(move(workout, path, -1) ?? selected),
			},
			{
				label: 'Move down',
				icon: ChevronDown,
				onSelect: () => onpick(move(workout, path, 1) ?? selected),
			},
			'separator',
			{
				label: 'Wrap in a repeat',
				icon: Repeat,
				// A repeat wrapping a repeat is legal but reads as an accident.
				disabled: step.type === 'repeat',
				onSelect: () => onpick(wrapInRepeat(workout, path) ?? selected),
			},
			'separator',
			{
				label: 'Delete',
				icon: Trash2,
				danger: true,
				onSelect: () => onpick(onremove(path)),
			},
		];
	}
</script>

<h2 class="section-title">Steps</h2>
<ul class="mt-2 space-y-0.5">
	{#snippet stepRow(step: WorkoutStep, path: number[])}
		{@const dragging = dragPath?.join('.') === path.join('.')}
		{@const lineAbove = dropPath?.join('.') === path.join('.') && !dropAfter}
		{@const lineBelow = dropPath?.join('.') === path.join('.') && dropAfter}
		<li
			draggable="true"
			ondragstart={(e) => {
				dragPath = path;
				e.dataTransfer?.setData('text/plain', path.join('.'));
				if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
				e.stopPropagation();
			}}
			ondragover={(e) => {
				if (!dragPath || !sameParent(dragPath, path)) return;
				e.preventDefault();
				e.stopPropagation();
				// An open step's fields are no part of the row it is dropped by.
				const row = detail ? e.currentTarget.children[0] : e.currentTarget;
				const rect = row.getBoundingClientRect();
				dropPath = path;
				dropAfter = e.clientY > rect.top + rect.height / 2;
			}}
			ondrop={(e) => {
				e.preventDefault();
				e.stopPropagation();
				drop();
			}}
			ondragend={() => (dragPath = dropPath = null)}
			class="{dragging ? 'opacity-40' : ''} {lineAbove
				? 'border-t-neon/70 border-t-2'
				: lineBelow
					? 'border-b-neon/70 border-b-2'
					: ''} cursor-grab rounded-lg active:cursor-grabbing"
		>
			<!-- The menu is the row's: over the open fields a long press is theirs. -->
			<button
				{@attach contextMenu(() => stepMenu(path, step))}
				onclick={() => onpick(detail && isSelected(path) ? null : path)}
				title={MENU_HINT}
				aria-expanded={detail && isSelected(path)}
				aria-current={isSelected(path) ? 'step' : undefined}
				class="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors {isSelected(
					path,
				)
					? 'bg-ink/10'
					: 'hover:bg-ink/5'}"
			>
				<GripVertical
					size={14}
					class="text-muted-dim -mx-1 shrink-0 pointer-coarse:hidden"
				/>
				<span
					class="h-8 w-1.5 shrink-0 rounded-full {step.type === 'sprint'
						? 'bg-z7'
						: step.type === 'repeat' || step.type === 'road'
							? 'bg-muted/40'
							: ZONE_BG[zoneOfStep(step, ftp)]}"
				></span>
				<span class="min-w-0 flex-1">
					<span class="block text-[15px] font-medium capitalize">
						{step.type}
					</span>
					<span class="text-muted num block text-[13px]">{describe(step)}</span>
				</span>
				<span class="num shrink-0 text-sm">
					{formatClock(stepSeconds(step))}
				</span>
				{#if detail}
					<ChevronDown
						size={16}
						class="text-muted -mr-1 shrink-0 {isSelected(path)
							? 'rotate-180'
							: ''}"
					/>
				{/if}
			</button>
			{#if detail && isSelected(path)}
				<!-- Dragging in a field selects its text, not the step. The scroll
				     margin keeps the step's own row in view above its fields. -->
				<div
					id="step"
					role="group"
					aria-label="step"
					class="mt-1 mb-2 cursor-auto scroll-mt-20 scroll-mb-4"
					draggable="true"
					ondragstart={(e) => {
						e.preventDefault();
						e.stopPropagation();
					}}
				>
					{@render detail()}
				</div>
			{/if}
			{#if step.type === 'repeat'}
				<!-- The repeat's own steps, indented and just as editable (#255) —
				     and since #1004, addable and draggable in the same ways. -->
				<ul class="border-frame mb-2 ml-5 space-y-0.5 border-l pl-3">
					{#each step.steps as inner, j (j)}
						{@render stepRow(inner, [...path, j])}
					{/each}
					<li>
						<button
							onclick={(event) => {
								const at = event.currentTarget.getBoundingClientRect();
								openMenu(
									STEP_TYPES.map((type) => ({
										label: type[0].toUpperCase() + type.slice(1),
										onSelect: () =>
											onpick(addInto(workout, path, type) ?? selected),
									})),
									at.left,
									at.bottom + 4,
									event.currentTarget,
								);
							}}
							class="btn btn-ghost btn-xs"
							aria-haspopup="menu"
						>
							<Plus size={14} /> Add to this repeat
						</button>
					</li>
				</ul>
			{/if}
		</li>
	{/snippet}
	{#each workout.steps as step, i (i)}
		{@render stepRow(step, [i])}
	{/each}
</ul>

<div class="mt-3 flex flex-wrap gap-2" role="group" aria-label="add a step">
	{#each STEP_TYPES as type (type)}
		<button
			onclick={() => onpick(append(workout, type))}
			class="btn btn-secondary btn-xs capitalize"
		>
			<Plus size={14} />
			{type}
		</button>
	{/each}
</div>
