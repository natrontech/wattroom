<script lang="ts">
	// Every sound the app makes, by what makes it, and where voices come out
	// (#179). The Sound panel and /settings/equipment both draw this. One
	// rider's volume is in their own menu (person-menu.ts), not a list here.
	import Select from '#lib/components/Select.svelte';
	import { account } from '#lib/account.svelte.ts';
	import FaderRow from '#lib/channel/FaderRow.svelte';
	import { deviceChoices } from '#lib/channel/av-devices.svelte.ts';
	import { canPickOutput } from '#lib/channel/av-output.ts';
	import { deviceOptions } from '#lib/channel/device-options.ts';
	import type { SoundControls } from '#lib/channel/mic-check.ts';
	import { device } from '#lib/device.svelte.ts';
	import { mixer } from '#lib/sound/mixer.svelte.ts';
	import { ambience } from '#lib/sound/ambience.ts';
	import { play } from '#lib/sound/cues.ts';
	import { applyLevels } from '#lib/sound/board.svelte.ts';
	import {
		MUSIC_FADER,
		UNIT_FADER,
		lowered,
		percent,
	} from '#lib/sound/fader.ts';

	let { av }: { av: SoundControls } = $props();

	const choices = deviceChoices();
	// No LiveKit, no voices: what only tunes a voice is not drawn (ux.md).
	const voices = $derived(!!account.me?.avEnabled);
</script>

{#if voices && canPickOutput}
	<p class="text-sm">Speakers for voices</p>
	<div class="mt-1">
		<Select
			label="Speakers for voices"
			value={choices.outId}
			options={deviceOptions(choices.outs, 'Speakers')}
			onchange={(id) => av.setOut(id)}
		/>
	</div>
	<p class="text-muted mt-1 mb-4 text-[13px]">
		Everything else plays on your system's speakers.
	</p>
{/if}
{#if mixer.muted}
	<!-- The faders keep their values while away (#875), so say why nothing is
	     coming out rather than showing every slider dragged to zero. -->
	<p class="text-muted mb-1 text-[13px]">Muted while you are away.</p>
{/if}
<div class="flex flex-col gap-1">
	<FaderRow
		name="Music"
		hint="Jukebox and radio"
		shown={percent(mixer.music / 100)}
		travel={MUSIC_FADER}
		value={mixer.music}
		onvalue={mixer.setMusic}
	/>
	<!-- A sound on release, so the rider hears the level they left. -->
	<FaderRow
		name="App sounds"
		hint="Countdowns, chat"
		shown={percent(mixer.cues)}
		travel={UNIT_FADER}
		value={mixer.cues}
		onvalue={mixer.setCues}
		onrelease={() => play('chat', { say: 'App sounds, this loud' })}
	/>
	<!-- What a 3D ride sounds like, under the app sounds it plays among (#3186). -->
	<FaderRow
		name="3D world"
		hint="Birds, water, bells"
		shown={percent(mixer.world)}
		travel={UNIT_FADER}
		value={mixer.world}
		onvalue={mixer.setWorld}
		onrelease={ambience.sample}
	/>
	<!-- Its own channel, never the app sounds' fader (#877, ADR-0033): a quiet
	     ride must not silence the board, and turning the board down must not
	     cost the rider their countdown. -->
	<FaderRow
		name="Soundboard"
		hint="Clips the crew plays"
		shown={percent(mixer.board)}
		travel={UNIT_FADER}
		value={mixer.board}
		onvalue={(v) => {
			mixer.setBoard(v);
			applyLevels();
		}}
	/>
	{#if voices}
		<!-- Somebody else's computer, coming through the call (#1124, #1699). -->
		<FaderRow
			name="Shared screens"
			hint="A screen's own sound"
			shown={percent(mixer.share)}
			travel={UNIT_FADER}
			value={mixer.share}
			onvalue={av.setShareGain}
		/>
	{/if}
</div>

{#if voices}
	<div class="border-frame mt-3 border-t pt-3">
		<!-- Right is more: how much goes, not what is left of it. -->
		<FaderRow
			name="When someone talks"
			hint="Music gets quieter"
			shown={lowered(mixer.duck)}
			travel={UNIT_FADER}
			value={1 - mixer.duck}
			onvalue={(v) => mixer.setDuck(1 - v)}
			onrelease={() => play('chat', { say: 'App sounds, this loud' })}
			aria="When someone talks, music gets quieter by"
		/>
		<label
			class="mt-1 flex min-h-6 items-center gap-2.5 text-sm pointer-coarse:min-h-11"
		>
			<input
				type="checkbox"
				checked={mixer.duckSelf}
				onchange={(e) => mixer.setDuckSelf(e.currentTarget.checked)}
			/>
			Also when I talk
		</label>
	</div>
	<p class="text-muted mt-3 text-[13px]">
		{device.coarse ? 'Hold' : 'Right-click'} a rider to set how loud you hear them.
	</p>
{/if}
