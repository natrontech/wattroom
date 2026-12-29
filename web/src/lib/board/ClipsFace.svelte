<script lang="ts">
	/**
	 * Your clips — face 2 of the board panel (#877, re-housed in #981).
	 *
	 * A board is one rider's, so this is only ever your own library: nobody can
	 * add to it and nobody else can see it. It used to be a `<Modal>` opened
	 * from the board, which made the board dim itself out of the way of its own
	 * child; it is a face of the same panel now, and `modals.open` never counts
	 * it.
	 */
	import { Pause, Play, Trash2, Upload } from '@lucide/svelte';
	import { contextMenu } from '#lib/context-menu.svelte.ts';
	import {
		assign,
		board,
		movePad,
		keptMillis,
		MIN_PADS,
		remove,
		upload,
		type Clip,
	} from '#lib/board/clips.svelte.ts';
	import { boardPanel } from '#lib/board/panel.svelte.ts';
	import { fileDrop } from '#lib/file-drop.svelte.ts';
	import KeyBinder from '#lib/board/KeyBinder.svelte';
	import ToggleBinder from '#lib/board/ToggleBinder.svelte';
	import { learn, shapeOf } from '#lib/board/shapes.svelte.ts';
	import { preview, previewing, stopPreview } from '#lib/sound/board.svelte.ts';

	let { me }: { me: string } = $props();

	let busy = $state(false);
	let refusal = $state<string | undefined>();
	let input: HTMLInputElement | undefined = $state();
	const drop = fileDrop((files) => void take(files));

	async function take(files: FileList | null | undefined) {
		if (!files || files.length === 0) return;
		busy = true;
		refusal = undefined;
		for (const file of files) {
			const failed = await upload(file);
			if (failed) {
				refusal = failed.message;
				break;
			}
		}
		busy = false;
	}

	/** Hear it yourself. Nothing leaves the machine — see `preview`. */
	function audition(clip: Clip) {
		if (previewing() === clip.id) stopPreview();
		else void preview(clip.id, me, clip);
	}

	function rowShape(clipId: string) {
		learn(clipId, 20);
		return shapeOf(clipId, 20);
	}

	const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

	function padOptions(clip: Clip) {
		// Every pad in use, plus a spare — the same shape the board draws.
		const slots = Math.max(MIN_PADS, board.padCount);
		return Array.from({ length: slots }, (_, i) => i + 1).map((pad) => ({
			pad,
			taken: board.onPad(pad),
			mine: clip.pad === pad,
		}));
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	{...drop.on}
	class="flex flex-wrap items-center justify-between gap-3 rounded-lg px-3 py-3 {drop.over
		? 'bg-ink/15'
		: 'bg-ink/5'}"
>
	<div class="min-w-0">
		<p class="text-sm font-medium">Drop an MP3 here</p>
		<p class="text-muted text-[13px]">Up to 60 seconds</p>
	</div>
	<button
		onclick={() => input?.click()}
		disabled={busy}
		class="btn btn-secondary"
	>
		<Upload size={13} />
		{busy ? 'Adding…' : 'Choose a file'}
	</button>
	<input
		bind:this={input}
		type="file"
		accept="audio/mpeg,.mp3"
		multiple
		onchange={(e) => {
			void take(e.currentTarget.files);
			e.currentTarget.value = '';
		}}
		class="hidden"
	/>
</div>

{#if refusal}
	<!-- The server owns the rules, so it owns the wording (errors.md). -->
	<p class="text-danger mt-3 text-[13px]" role="alert">
		{refusal}
	</p>
{/if}

{#if board.clips.length > 0}
	<ul
		class="divide-frame mt-3 max-h-[min(45vh,24rem)] divide-y overflow-y-auto"
	>
		{#each board.clips as clip (clip.id)}
			{@const sounding = previewing() === clip.id}
			<li
				class="flex min-h-12 flex-wrap items-center gap-x-2 gap-y-0 py-1"
				{@attach contextMenu(() => [
					{
						label: sounding ? 'Stop the preview' : 'Preview',
						hint: 'only you',
						onSelect: () => audition(clip),
					},
					{ label: 'Trim clip', onSelect: () => boardPanel.trim(clip.id) },
					...(clip.pad
						? [
								{
									label: 'Take off the board',
									onSelect: () => void assign(clip.id, null),
								},
							]
						: []),
					'separator',
					{
						label: 'Delete clip',
						danger: true,
						onSelect: () => void remove(clip.id),
					},
				])}
			>
				<!-- The primary action on a clip is shaping it, so it stays on the
				     row and never only in the menu (ux.md). -->
				<button
					onclick={() => boardPanel.trim(clip.id)}
					title="Trim {clip.name}"
					class="flex min-w-0 flex-1 items-center gap-2 text-left"
				>
					<svg
						viewBox="0 0 104 34"
						width="52"
						height="20"
						preserveAspectRatio="none"
						class="text-muted/70 shrink-0"
						aria-hidden="true"
					>
						{#each rowShape(clip.id) as bar, i (i)}
							<rect
								x={bar.x}
								y={bar.y}
								width="3"
								height={bar.h}
								rx="1.5"
								fill="currentColor"
							/>
						{/each}
					</svg>
					<span class="min-w-0 flex-1 truncate text-[13px]">
						{clip.name}
					</span>
				</button>
				<span class="text-muted num shrink-0 text-xs">
					{seconds(keptMillis(clip))}
				</span>
				<!-- Hearing a clip used to mean firing it at the room (#981). The
				     one control that glows here is the one that is making a
				     sound right now — it is live data (ADR-0005). -->
				<button
					onclick={() => audition(clip)}
					title={sounding ? 'Stop, only you hear this' : 'Preview, only you'}
					aria-label={sounding
						? `stop previewing ${clip.name}`
						: `preview ${clip.name}, only you`}
					class="grid h-8 w-7 shrink-0 place-items-center rounded {sounding
						? 'text-watt glow-stroke'
						: 'text-muted hover:text-ink'}"
				>
					{#if sounding}<Pause size={13} />{:else}<Play size={13} />{/if}
				</button>
				<KeyBinder {clip} />
				<label class="shrink-0">
					<span class="sr-only">pad for {clip.name}</span>
					<select
						value={clip.pad ?? ''}
						onchange={(e) =>
							void movePad(
								clip.id,
								e.currentTarget.value ? Number(e.currentTarget.value) : null,
							)}
						class="input input-xs"
					>
						<option value="">No pad</option>
						{#each padOptions(clip) as option (option.pad)}
							<option value={option.pad}>
								{option.pad}{option.taken && !option.mine
									? ` · swaps with ${option.taken.name}`
									: ''}
							</option>
						{/each}
					</select>
				</label>
				<button
					onclick={() => void remove(clip.id)}
					class="icon-btn text-muted hover:text-danger shrink-0"
					aria-label="delete {clip.name}"
				>
					<Trash2 size={13} />
				</button>
			</li>
		{/each}
	</ul>
{:else if board.loaded}
	<p class="text-muted mt-3 text-[13px]">
		No clips yet. The first one lands on pad 1.
	</p>
{/if}

<p class="text-muted border-frame mt-3 border-t pt-3 text-[13px]">
	A pad's key plays it even with the board hidden. Click a key to change it,
	then Escape to clear it.
</p>

<!-- The chord was named here and nowhere changeable (#982). -->
<ToggleBinder />
