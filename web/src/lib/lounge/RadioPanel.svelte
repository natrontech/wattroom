<script lang="ts">
	// House radio's panel: what plays, the next track and the style, for
	// everyone in the channel, and whether this device hears it. It sets
	// nothing else in the room.
	import Disc3 from '@lucide/svelte/icons/disc-3';
	import Play from '@lucide/svelte/icons/play';
	import SkipForward from '@lucide/svelte/icons/skip-forward';
	import Square from '@lucide/svelte/icons/square';
	import { radioHeard } from '#lib/lounge/radio-heard.svelte.ts';
	import { mixer } from '#lib/sound/mixer.svelte.ts';
	import { RADIO_PICKS, type RadioPick } from '#lib/lounge/state.ts';

	let {
		onAir,
		queued = false,
		pick,
		title,
		by,
		play,
		stop,
		next,
		tune,
	}: {
		onAir: boolean;
		/** House radio waits in the jukebox's queue, behind what plays. */
		queued?: boolean;
		pick: RadioPick;
		/** The record or tune playing, and who made it or its key and tempo. */
		title: string;
		by: string;
		play: () => void;
		/** Off the deck and out of the queue, for everyone. */
		stop: () => void;
		next: () => void;
		tune: (pick: RadioPick) => void;
	} = $props();

	const STYLES: Record<RadioPick, { name: string; note: string }> = {
		'': { name: 'Records', note: 'Lofi hip hop' },
		chip: { name: '8-bit', note: 'Chiptunes' },
		ambient: { name: 'Ambient', note: 'Slow and wide' },
		synthwave: { name: 'Synthwave', note: 'Neon and drums' },
		acoustic: { name: 'Acoustic', note: 'Guitar and piano' },
		mix: { name: 'Synth', note: 'Made for your crew' },
	};
</script>

<!-- Under a picture on the wall the dock lays its panel out wide (`group-data-wide`). -->
<div class="group-data-wide:w-64 group-data-wide:shrink-0">
	<h2 class="section-title">House radio</h2>
	<p class="text-muted mt-0.5 text-[13px]">
		Everyone here hears it. A queued song goes first.
	</p>

	{#if onAir}
		<div class="mt-3 flex items-center gap-3">
			<Disc3 size={24} class="text-muted shrink-0" />
			<div class="min-w-0 flex-1">
				<p class="truncate text-sm font-medium" {title}>{title}</p>
				<p class="text-muted truncate text-[13px] tabular-nums">{by}</p>
			</div>
			<button
				type="button"
				onclick={next}
				title="Next track, for everyone"
				class="btn btn-secondary btn-xs min-h-10 shrink-0"
			>
				<SkipForward size={14} /> Next
			</button>
			<button
				type="button"
				onclick={stop}
				title="Stop house radio, for everyone"
				class="btn btn-secondary btn-xs min-h-10 shrink-0"
			>
				<Square size={13} /> Stop
			</button>
		</div>
	{:else if queued}
		<div class="mt-3 flex items-center gap-3 text-sm">
			<Disc3 size={24} class="text-muted shrink-0" />
			<p class="min-w-0 flex-1">
				<span class="block font-medium">Waiting</span>
				<span class="text-muted block text-[13px]">
					Plays again after the queue.
				</span>
			</p>
			<button
				type="button"
				onclick={stop}
				title="Take house radio out of the queue, for everyone"
				class="btn btn-secondary btn-xs min-h-10 shrink-0"
			>
				<Square size={13} /> Stop
			</button>
		</div>
	{:else}
		<button type="button" onclick={play} class="btn btn-primary mt-3 w-full">
			<Play size={15} /> Play house radio
		</button>
	{/if}
</div>

<div class="mt-4 group-data-wide:mt-0 group-data-wide:flex-1">
	<h3 class="mb-2 text-sm font-semibold">Style</h3>
	<div class="grid grid-cols-2 gap-1.5 group-data-wide:grid-cols-3">
		{#each RADIO_PICKS as p (p)}
			<button
				type="button"
				onclick={() => tune(p)}
				aria-pressed={p === pick}
				class="rounded-lg px-3 py-2 text-left transition-colors duration-(--dur-quick) {p ===
				pick
					? 'bg-ink/15'
					: 'bg-ink/5 hover:bg-ink/10'}"
			>
				<span class="block text-sm font-medium">{STYLES[p].name}</span>
				<span class="text-muted block text-xs">{STYLES[p].note}</span>
			</button>
		{/each}
	</div>

	<label
		class="mt-3 flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm"
	>
		Hear it on this device
		<input
			type="checkbox"
			class="switch"
			checked={radioHeard.current}
			onchange={(e) => radioHeard.set(e.currentTarget.checked)}
		/>
	</label>
	{#if onAir && radioHeard.current && mixer.music === 0}
		<p class="text-muted text-[13px]">
			Music is at 0 in your mix, so it is silent.
		</p>
	{/if}
</div>
