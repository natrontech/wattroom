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
	<h2 class="font-display font-bold">House radio</h2>
	<p class="text-muted text-xs">
		Everyone in the channel hears the same. A queued song takes over when the
		record ends.
	</p>

	{#if onAir}
		<div class="bg-ink/5 mt-3 flex items-center gap-3 rounded-lg p-2.5">
			<Disc3 size={28} class="text-neon shrink-0" />
			<div class="min-w-0 flex-1">
				<p class="truncate text-sm font-medium" {title}>{title}</p>
				<p class="text-muted truncate text-xs tabular-nums">{by}</p>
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
		<div class="bg-ink/5 mt-3 flex items-center gap-3 rounded-lg p-2.5 text-sm">
			<Disc3 size={28} class="text-muted shrink-0" />
			<p class="min-w-0 flex-1">
				<span class="block font-medium">House radio is waiting</span>
				<span class="text-muted block text-xs">
					It plays again when the queued songs are through.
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
	<h3 class="eyebrow mb-1.5">Style</h3>
	<div class="grid grid-cols-2 gap-1.5 group-data-wide:grid-cols-3">
		{#each RADIO_PICKS as p (p)}
			<button
				type="button"
				onclick={() => tune(p)}
				aria-pressed={p === pick}
				class="rounded-lg border px-3 py-2 text-left transition-colors duration-(--dur-quick) {p ===
				pick
					? 'border-neon bg-neon/10'
					: 'border-muted/20 hover:border-muted/50'}"
			>
				<span class="block text-sm font-medium">{STYLES[p].name}</span>
				<span class="text-muted block text-xs">{STYLES[p].note}</span>
			</button>
		{/each}
	</div>

	<label class="mt-2 flex min-h-10 cursor-pointer items-center gap-2.5 text-sm">
		<input
			type="checkbox"
			class="accent-neon size-4"
			checked={radioHeard.current}
			onchange={(e) => radioHeard.set(e.currentTarget.checked)}
		/>
		Hear it on this device
	</label>
	{#if onAir && radioHeard.current && mixer.music === 0}
		<p class="text-muted text-xs">
			Music is at 0 in your mix, so it is silent.
		</p>
	{/if}
</div>
