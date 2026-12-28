<script lang="ts">
	import { isTyping } from '#lib/keys.ts';
	import { shiftsGears } from '#lib/ride/keys.ts';
	/**
	 * The floating soundboard (#877), dragged where the rider wants it — the
	 * same `dragPane` the popped-out stage uses, so a board and a stage behave
	 * identically once they are loose.
	 *
	 * ONE surface with three faces (#981): the pads, your clips, and the trim
	 * editor. They used to be a floating panel with a modal on it and a second
	 * modal on that — three deep, and because the board counts modals to know
	 * when to get out of the way, opening the library dimmed the board it was
	 * opened from. Faces of one panel cannot do that to themselves.
	 *
	 * This file is the shell: the frame, the header, the keyboard, the fader
	 * and the strip. Each face draws itself.
	 */
	import {
		ArrowLeft,
		GripHorizontal,
		Library,
		Volume2,
		X,
	} from '@lucide/svelte';
	import { dragPane, keepSize } from '#lib/pane.ts';
	import { edgeDivider } from '#lib/divider.ts';
	import { account } from '#lib/account.svelte.ts';
	import { board, keptMillis, type Clip } from '#lib/board/clips.svelte.ts';
	import { isToggle } from '#lib/board/toggle-key.svelte.ts';
	import { boardPanel } from '#lib/board/panel.svelte.ts';
	import { modals } from '#lib/modals.svelte.ts';
	import { mixer } from '#lib/sound/mixer.svelte.ts';
	import {
		applyLevels,
		catchUp,
		fire as playClip,
		keepOnly,
		nameOf,
		preview,
		stop,
		stopAll,
	} from '#lib/sound/board.svelte.ts';
	import { UNIT_FADER } from '#lib/sound/fader.ts';
	import BoardFace from '#lib/board/BoardFace.svelte';
	import ClipsFace from '#lib/board/ClipsFace.svelte';
	import TrimFace from '#lib/board/TrimFace.svelte';
	import type { Board, Rider } from '#lib/protocol.ts';

	let {
		fires,
		roster,
		shifting = false,
		onFire,
		onStop,
	}: {
		/** This tick's fires, so the strip can say who pressed what. */
		fires: Board[] | undefined;
		/**
		 * Who is in the voice channel, carrying what each of them still has
		 * sounding (#1681) — a fire is one tick, the clip it started is not.
		 */
		roster: Rider[] | undefined;
		/** A ride here shifts on its keys, which win over a pad's (#3329). */
		shifting?: boolean;
		onFire: (clipId: string) => void;
		/** End your own clip for the whole voice channel (#1321). */
		onStop: () => void;
	} = $props();

	const PANE = 'soundboard';

	let seenTick: Board[] | undefined;

	// This tick's fires and then the voice channel's standing state, in one
	// effect so the order is the file's rather than Svelte's: a fire and the
	// roster entry it just created arrive together, and the catch-up below must
	// see the fire's claim already staked or it restarts the clip a beat in.
	$effect(() => {
		const batch = fires;
		const present = roster ?? [];
		// Playing is not the panel's job to be open for: a rider who hid the board
		// still hears the voice channel — this component stays mounted and renders
		// nothing while it is closed.
		if (batch && batch.length > 0 && batch !== seenTick) {
			seenTick = batch;
			let newest: Board | undefined;
			for (const shot of batch) {
				const from = shot.fromId ?? '';
				// A fire with no clip is that rider stopping their own voice (#1321).
				if (!shot.clipId) {
					stop(from);
					continue;
				}
				// No edit passed: the clip's trim, gain and fades come from the
				// server with its audio, so the channel hears what its owner cut
				// rather than the whole uploaded minute.
				void playClip(shot.clipId, from);
				newest = shot;
			}
			if (newest) {
				boardPanel.fired(
					newest.from ?? 'someone',
					newest.fromId ?? '',
					newest.clipId,
				);
			}
		}
		// A rider whose clip is still going when you walk in (#1681), and a
		// rider whose clip must stop because they walked out.
		keepOnly(present.map((rider) => rider.id));
		for (const rider of present) {
			if (rider.sounding) {
				void catchUp(rider.sounding, rider.id, rider.soundingMs ?? 0);
			}
		}
	});

	// Playing is per rider, not per pad: what YOUR pad shows is your own fire.
	let mine = $state<{ clipId: string; pad?: number } | undefined>();

	const me = $derived(account.me?.id ?? '');
	const last = $derived(boardPanel.lastFire);
	const face = $derived(boardPanel.face);
	const trimmed = $derived(
		boardPanel.trimming
			? board.clips.find((c) => c.id === boardPanel.trimming)
			: undefined,
	);

	// Floating chrome yields to a surface the rider opened, the way the
	// jukebox dock does (modals.svelte). The board's own faces are not modals
	// any more, so this counts only what somebody else put on top.
	const covered = $derived(modals.open > 0);

	function press(pad: number, alt: boolean) {
		const clip = board.onPad(pad);
		if (!clip) {
			// The empty pad IS the affordance: it is where a rider looking for
			// somewhere to put a sound is already looking.
			boardPanel.go('clips');
			return;
		}
		// Alt is the audition (#981): only you hear it, and nothing reaches
		// the hub. The pad does not glow, because nothing live happened in
		// the voice channel.
		if (alt) void preview(clip.id, me, clip);
		else fireClip(clip);
	}

	/**
	 * Fire by key or by tap — both land here, so both light the pad. The same
	 * press while it still sounds is the stop (#1321): the voice channel hears
	 * it end.
	 */
	let glow: ReturnType<typeof setTimeout> | undefined;
	// The server drops a second fire inside a second (docs/SPEC.md) and says
	// nothing; the pad used to light for it anyway and the next tap sent a
	// stop for a clip that never sounded (#1895). Mirror the ceiling: a fire
	// that would be dropped is not sent, and the pads dim until it may go.
	let lastFireAt = 0;
	let cooling = $state(false);
	let cooldown: ReturnType<typeof setTimeout> | undefined;
	function fireClip(clip: Clip) {
		clearTimeout(glow);
		if (mine?.clipId === clip.id) {
			onStop();
			mine = undefined;
			return;
		}
		const wait = 1000 - (Date.now() - lastFireAt);
		if (wait > 0) {
			cooling = true;
			clearTimeout(cooldown);
			cooldown = setTimeout(() => (cooling = false), wait);
			return;
		}
		lastFireAt = Date.now();
		onFire(clip.id);
		mine = { clipId: clip.id, pad: clip.pad };
		glow = setTimeout(() => (mine = undefined), keptMillis(clip));
	}

	function keys(event: KeyboardEvent) {
		if (isTyping(event)) return;
		// The toggle carries a modifier now, so it survives focus sitting on a
		// button or the page itself — which is exactly where a bare `b` used to
		// fire the board at riders who were not asking for it.
		if (isToggle(event)) {
			event.preventDefault();
			boardPanel.toggle();
			return;
		}
		// A pad fires whether the panel is showing or not (#982). Hitting it
		// without looking is the whole pitch, and a rider hides the board
		// precisely once they have learnt the keys and want the screen back
		// for the ride. What must still stop a pad is a surface the rider
		// opened over it, and a face that is not the pads: the clips and trim
		// faces are where a digit means a pad number, not a sound.
		if (covered) return;
		if (event.key === 'Escape') {
			if (boardPanel.open) boardPanel.hide();
			return;
		}
		if (boardPanel.open && face !== 'board') return;
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		if (shifting && shiftsGears(event.key)) return;
		const clip = board.onKey(event.key);
		if (clip) {
			event.preventDefault();
			fireClip(clip);
		}
	}

	$effect(() => {
		void board.load();
		// Leaving the voice channel stops what it was playing: a 60 s clip must
		// not follow the rider out of the channel that fired it.
		return () => {
			stopAll();
			boardPanel.forgetFire();
		};
	});

	const megabytes = (bytes: number) => `${(bytes / (1 << 20)).toFixed(1)} MB`;
	const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
</script>

<svelte:window onkeydown={keys} />

{#if boardPanel.open}
	<!-- 364 px by default and wider from its right edge (#4094), the pads
	     filling the width; keepSize remembers it per device. The trim face
	     needs space for a waveform with two handles in it, so it raises the
	     floor rather than the width, and has no edge: a drag there would save
	     its floor as the pads' width. 720 px keeps the edge on screen from
	     the default spot on a 1024 px desk. `motion-reduce` takes it without the
	     slide, and only the floor slides: a drag must not trail the pointer.
	     Above the seated player, below the drawers (#2379): the board is a
	     surface the rider pulled open, which the stacking rule (#483,
	     stacking.test.ts) puts over the player — never our chrome, which stays
	     under it. Its default spot is the top-left of the column the lounge
	     seats the video in, and at the popped-out stage's layer it opened
	     under the player with no grip left to reach. -->
	<div
		data-pane={PANE}
		{@attach (node) => keepSize(node, PANE)}
		class="bg-surface ring-ink/15 fixed top-32 left-4 w-[364px] max-w-[min(720px,calc(100vw-2rem))] rounded-lg p-1.5 ring-1 transition-[min-width] duration-(--dur-base) motion-reduce:transition-none md:left-72 {face ===
		'trim'
			? 'min-w-[min(600px,calc(100vw-2rem))]'
			: 'min-w-[min(364px,calc(100vw-2rem))]'} {covered ? 'z-30' : 'z-[57]'}"
	>
		{#if face !== 'trim'}
			<div
				{@attach edgeDivider}
				class="hover:bg-ink/20 active:bg-ink/30 absolute inset-y-0 right-0 z-10 w-1.5 cursor-col-resize touch-none rounded-r-lg transition-colors"
				role="separator"
				aria-orientation="vertical"
				aria-label="resize the soundboard"
			></div>
		{/if}
		<div
			{@attach dragPane}
			class="text-muted flex cursor-grab touch-none items-center gap-2 px-1 pb-1.5 text-[13px] active:cursor-grabbing"
		>
			{#if face === 'board'}
				<GripHorizontal size={14} class="shrink-0 opacity-60" />
				<span class="text-ink truncate font-semibold">Soundboard</span>
				<button
					onclick={() => boardPanel.go('clips')}
					class="icon-btn hover:text-ink hover:bg-ink/5 ml-auto"
					aria-label="your clips"
				>
					<Library size={16} />
				</button>
				<button
					onclick={() => boardPanel.hide()}
					class="icon-btn hover:text-ink hover:bg-ink/5"
					aria-label="close the soundboard"
				>
					<X size={16} />
				</button>
			{:else}
				<button
					onclick={() => boardPanel.back()}
					class="icon-btn hover:text-ink hover:bg-ink/5"
					aria-label="back to the pads"
				>
					<ArrowLeft size={16} />
				</button>
				<span class="text-ink truncate font-semibold">
					{face === 'clips' ? 'Your clips' : `Trim ${trimmed?.name ?? ''}`}
				</span>
				<span class="num ml-auto shrink-0 text-xs">
					{#if face === 'clips'}
						{megabytes(board.used)} of {megabytes(board.limit)}
					{:else if trimmed}
						{seconds(trimmed.millis)} long
					{/if}
				</span>
			{/if}
		</div>

		{#if face === 'board'}
			<BoardFace
				mine={mine?.pad}
				{cooling}
				onPress={press}
				onAudition={(clip) => void preview(clip.id, me, clip)}
			/>

			<!-- The board's own fader (ADR-0033): pulling the cues down for a quiet
			     ride never silences it, and this never costs you the countdown. -->
			<label class="flex items-center gap-2 px-1.5 pt-3 pb-1.5">
				<Volume2 size={14} class="text-muted shrink-0" />
				<span class="sr-only">soundboard volume, yours only</span>
				<input
					type="range"
					{...UNIT_FADER}
					value={mixer.board}
					oninput={(e) => {
						mixer.setBoard(Number(e.currentTarget.value));
						applyLevels();
					}}
					class="min-w-0 flex-1"
					aria-label="soundboard volume, yours only"
				/>
				<span class="num w-10 shrink-0 text-right text-xs">
					{Math.round(mixer.board * 100)}%
				</span>
			</label>

			{#if last}
				<p
					class="border-frame text-muted flex items-center gap-1.5 border-t px-1.5 py-2 text-xs"
				>
					<span class="text-ink/85 truncate">{last.from}</span>
					<span class="shrink-0">played</span>
					<span class="text-ink/85 min-w-0 flex-1 truncate">
						{nameOf(last.clipId) ?? 'a sound'}
					</span>
				</p>
			{/if}
		{:else if face === 'clips'}
			<div class="px-1.5 pb-1"><ClipsFace {me} /></div>
		{:else if trimmed}
			<TrimFace clip={trimmed} {me} />
		{/if}
	</div>
{/if}
