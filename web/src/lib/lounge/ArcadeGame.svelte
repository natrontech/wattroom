<script lang="ts">
	// The room's arcade cabinet (docs/spec/lounge.md): six games on one
	// button, today's course the same for every crew, Töggeli against someone
	// in the voice channel, and the crew's boards.
	import Crown from '@lucide/svelte/icons/crown';
	import Gauge from '@lucide/svelte/icons/gauge';
	import Goal from '@lucide/svelte/icons/goal';
	import Metronome from '@lucide/svelte/icons/metronome';
	import Mountain from '@lucide/svelte/icons/mountain';
	import Rabbit from '@lucide/svelte/icons/rabbit';
	import ShoppingBag from '@lucide/svelte/icons/shopping-bag';
	import Target from '@lucide/svelte/icons/target';
	import Trophy from '@lucide/svelte/icons/trophy';
	import { untrack } from 'svelte';
	import Banner from '#lib/components/Banner.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import { play } from '#lib/sound/cues.ts';
	import type { CueId } from '#lib/sound/cue-catalogue.ts';
	import { GAMES, gameOf } from '#lib/lounge/games/index.ts';
	import {
		SCREEN_H as H,
		SCREEN_W as W,
		type GameId,
		type Sound,
	} from '#lib/lounge/games/game.ts';
	import {
		POP_SEC,
		SHAKE_SEC,
		drawOver,
		drawPops,
		drawReady,
		shakeAt,
		wholeScale,
		type Rising,
	} from '#lib/lounge/games/cabinet.ts';
	import { createArcadeScores } from '#lib/lounge/arcade-scores.svelte.ts';
	import type { ArcadeEntry } from '#lib/lounge/memory.ts';
	import { loadPref, savePref, type Tab } from '#lib/lounge/arcade-pick.ts';
	import ToeggeliTable from '#lib/lounge/ToeggeliTable.svelte';
	import type {
		ToeggeliCommand,
		ToeggeliInvite,
		ToeggeliState,
	} from '#lib/protocol.ts';

	let {
		crew,
		onclose,
		onscore,
		you,
		open,
		table = null,
		invites = [],
		riders = [],
		onToeggeli,
	}: {
		crew: string;
		onclose: () => void;
		onscore: () => void;
		/** Your rider id: your rows stand out. */
		you?: string;
		/** The tab to open on, else the one this device last picked. */
		open?: Tab;
		/** Töggeli: the match, the challenges, and who else is here to play. */
		table?: ToeggeliState | null;
		invites?: ToeggeliInvite[];
		riders?: { id: string; name: string }[];
		onToeggeli?: (cmd: ToeggeliCommand) => void;
	} = $props();

	const ICONS: Record<Tab, typeof Goal> = {
		bergpreis: Mountain,
		feedzone: ShoppingBag,
		darts: Target,
		bunnyhop: Rabbit,
		pump: Gauge,
		cadence: Metronome,
		toeggeli: Goal,
	};
	const TABS: { id: Tab; name: string }[] = [
		...GAMES.map((g) => ({ id: g.id, name: g.name })),
		{ id: 'toeggeli', name: 'Töggeli' },
	];
	/** What each of a game's sounds plays on the cue bus. */
	const CUE: Record<Sound, CueId> = {
		grab: 'handup',
		miss: 'shutter',
		throw: 'whoosh',
		hit: 'equip',
		bull: 'cowbell',
		hop: 'whoosh',
		pump: 'shift-up',
		burst: 'elimination',
		attack: 'climb',
	};
	/** After a run ends, a press waits this long before it starts the next: a tap at the whistle is not a restart. */
	const REST_MS = 900;

	// svelte-ignore state_referenced_locally
	const scores = createArcadeScores(crew);
	void scores.load();
	const view = $derived(scores.view);
	const failed = $derived(scores.failed);
	// svelte-ignore state_referenced_locally
	let picked = $state<Tab>(open ?? loadPref());
	const solo = $derived(picked !== 'toeggeli');
	const game = $derived(gameOf(picked as GameId));
	// The run on screen, from the tab it opened on; pick() starts each new one.
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let run = $state.raw<any>(untrack(() => gameOf(picked as GameId).start(0)));
	let phase = $state<'ready' | 'playing' | 'done'>('ready');
	/** The best you had before this run, if the boards said, and whether the run beat it. */
	let bestBefore: number | undefined;
	let beat = $state(false);
	let held = false;
	let endedAt = 0;
	/** The call-outs rising over the screen, and what is left of a jolt. */
	let pops: Rising[] = [];
	let shake = 0;
	let board = $state<'today' | 'top' | 'cup'>('today');

	const seed = $derived(view?.seed ?? 0);
	const mine = $derived(view?.games[picked]);
	const best = $derived(scores.best(picked));
	const unsaved = $derived(scores.unsaved(picked));
	const courseDay = $derived(
		view
			? new Date(`${view.day}T12:00:00Z`).toLocaleDateString('en-GB', {
					weekday: 'short',
					day: 'numeric',
					month: 'short',
				})
			: '',
	);

	function pick(id: Tab) {
		if (phase === 'playing') return;
		picked = id;
		savePref(id);
		run = gameOf(id as GameId).start(seed);
		phase = 'ready';
		beat = false;
	}

	function canvasLoop(canvas: HTMLCanvasElement) {
		const g = canvas.getContext('2d')!;
		let last = performance.now();
		let t = 0;
		let frame = requestAnimationFrame(function tick(now) {
			const dt = Math.min(0.1, (now - last) / 1000);
			last = now;
			t += dt;
			const playing = gameOf(picked as GameId);
			if (phase === 'playing') {
				const before = run;
				run = playing.step(run, dt, held);
				const sound = playing.sound(before, run);
				if (sound) play(CUE[sound]);
				if (sound === 'miss' || sound === 'burst') shake = SHAKE_SEC;
				const pop = playing.pop?.(before, run);
				// A new call-out takes the place of one still rising where it rises.
				if (pop)
					pops = [
						...pops.filter(
							(q) => Math.abs(q.x - pop.x) > 24 || Math.abs(q.y - pop.y) > 8,
						),
						{ ...pop, age: 0 },
					];
				if (playing.over(run)) void finish();
			}
			for (const p of pops) p.age += dt;
			pops = pops.filter((p) => p.age < POP_SEC);
			shake = Math.max(0, shake - dt);
			const [dx, dy] = shakeAt(shake);
			if (dx || dy) {
				g.fillStyle = '#000';
				g.fillRect(0, 0, W, H);
			}
			g.setTransform(1, 0, 0, 1, dx, dy);
			playing.draw(g, run);
			g.setTransform(1, 0, 0, 1, 0, 0);
			drawPops(g, pops);
			if (phase === 'ready') drawReady(g, t);
			else if (phase === 'done')
				drawOver(g, playing.done, playing.score(run), beat, t);
			frame = requestAnimationFrame(tick);
		});
		return () => cancelAnimationFrame(frame);
	}

	async function finish() {
		phase = 'done';
		held = false;
		endedAt = performance.now();
		const score = game.score(run);
		beat = bestBefore !== undefined && score > bestBefore;
		play(beat ? 'fanfare' : 'summit');
		await save(score);
	}

	async function save(score: number) {
		if (await scores.save(picked, score)) onscore();
	}

	function begin() {
		if (performance.now() - endedAt < REST_MS) return;
		pops = [];
		shake = 0;
		bestBefore = best;
		beat = false;
		run = game.start(seed);
		phase = 'playing';
		play('go');
	}

	function key(e: KeyboardEvent, down: boolean) {
		if (e.code !== 'Space' || !solo) return;
		e.preventDefault();
		if (phase === 'playing') held = down;
		else if (down && !e.repeat && (view || failed)) begin();
	}

	const rows = $derived<
		{ id: string; name: string; value: number; crown?: boolean }[]
	>(
		board === 'cup'
			? (view?.cup ?? [])
					.slice(0, 5)
					.map((e) => ({ id: e.id, name: e.name, value: e.wins }))
			: (mine?.[board] ?? []).map((e: ArcadeEntry, i: number) => ({
					id: e.id,
					name: e.name,
					value: e.score,
					crown: board === 'top' && i === 0,
				})),
	);
	const EMPTY = $derived({
		today: solo
			? 'Nobody has played today’s course yet.'
			: 'Nobody has won a match today.',
		top: solo
			? 'Nobody yet. The record is yours to set.'
			: 'No matches won yet.',
		cup: 'Nobody has won a day this week yet. The cup starts again on Monday.',
	});
</script>

<svelte:window onkeydown={(e) => key(e, true)} onkeyup={(e) => key(e, false)} />

<Modal label="The arcade" {onclose} class="max-w-xl">
	<div class="grid grid-cols-4 gap-1" role="tablist" aria-label="Games">
		{#each TABS as tab (tab.id)}
			{@const Icon = ICONS[tab.id]}
			<button
				type="button"
				role="tab"
				aria-selected={picked === tab.id}
				disabled={phase === 'playing'}
				onclick={() => pick(tab.id)}
				class="btn btn-xs flex-col gap-1 px-1 {picked === tab.id
					? 'btn-primary'
					: 'btn-ghost'}"
			>
				<Icon size={18} />
				{tab.name}
			</button>
		{/each}
	</div>
	{#if !solo}
		<ToeggeliTable
			{table}
			{invites}
			{riders}
			{you}
			send={(cmd) => onToeggeli?.(cmd)}
		/>
	{:else}
		<p class="eyebrow mt-3">
			{courseDay ? `Today’s course · ${courseDay}` : 'Today’s course'}
		</p>
		<p class="text-muted mt-1 text-sm">{game.how}</p>
		<button
			type="button"
			aria-label={game.button}
			class="-mx-5 mt-3 flex w-[calc(100%+2.5rem)] touch-none justify-center select-none sm:mx-0 sm:w-full"
			onpointerdown={() =>
				phase === 'playing' ? (held = true) : (view || failed) && begin()}
			onpointerup={() => (held = false)}
			onpointerleave={() => (held = false)}
			onpointercancel={() => (held = false)}
		>
			<canvas
				width={W}
				height={H}
				{@attach canvasLoop}
				{@attach wholeScale}
				class="rounded [image-rendering:pixelated]"
			></canvas>
		</button>
		<div class="mt-3 flex min-h-9 flex-wrap items-center gap-3">
			{#if phase !== 'playing'}
				<button
					type="button"
					onclick={begin}
					disabled={!view && !failed}
					class="btn btn-primary"
				>
					{phase === 'done' ? 'Play again' : 'Start'}
				</button>
			{/if}
			{#if phase === 'done'}
				<p class="font-display text-lg font-bold tabular-nums">
					{game.score(run)} points
				</p>
				{#if beat}<p
						class="font-display bg-neon/20 text-ink rounded px-2 py-0.5 text-sm font-bold"
						role="status"
					>
						<Trophy size={14} class="inline" /> New best
					</p>{/if}
			{:else if phase === 'ready' && best}
				<p class="text-muted text-sm">
					Your best: <span class="font-display tabular-nums">{best}</span>
				</p>
			{/if}
		</div>
		{#if unsaved && phase !== 'playing'}
			<div class="mt-3">
				<Banner tone="error">
					Your {unsaved.score} points are not saved. {unsaved.message}
					{#snippet action()}
						<button
							type="button"
							onclick={() => save(unsaved.score)}
							disabled={scores.saving}
							class="btn btn-secondary btn-xs"
						>
							Save again
						</button>
					{/snippet}
				</Banner>
			</div>
		{/if}
	{/if}
	<div class="mt-4 flex gap-1" role="tablist" aria-label="Boards">
		{#each [['today', 'Today'], ['top', 'All time'], ['cup', 'This week’s cup']] as const as [id, label] (id)}
			<button
				type="button"
				role="tab"
				aria-selected={board === id}
				onclick={() => (board = id)}
				class="btn btn-xs {board === id ? 'btn-secondary' : 'btn-ghost'}"
			>
				{label}
			</button>
		{/each}
	</div>
	{#if failed && !view}
		<p class="text-muted mt-2 text-sm">
			The boards could not be loaded. Close the arcade and open it again.
		</p>
	{:else if rows.length}
		<ol class="mt-2 grid gap-1 text-sm">
			{#each rows as entry, i (entry.id)}
				<li
					class="flex items-center justify-between gap-3 rounded px-1 {entry.id ===
					you
						? 'bg-neon/10'
						: ''}"
				>
					<span class="flex min-w-0 items-center gap-1.5 truncate">
						{i + 1}. {entry.name}{#if entry.crown}<Crown
								size={14}
								class="text-warn shrink-0"
								aria-label="record holder"
							/>{/if}
					</span>
					<span class="font-display tabular-nums">
						{entry.value}{board === 'cup' || !solo
							? entry.value === 1
								? ' win'
								: ' wins'
							: ''}
					</span>
				</li>
			{/each}
		</ol>
	{:else}
		<p class="text-muted mt-2 text-sm">{EMPTY[board]}</p>
	{/if}
</Modal>
