<script lang="ts">
	// One fader for each rider in the call, so turning one down is found here
	// and not only in their right-click menu (#874, ux.md). Below them, the
	// riders you moved who are not here now: the one place to undo that.
	import { people } from '#lib/people.svelte.ts';
	import { account } from '#lib/account.svelte.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	import FaderRow from '#lib/channel/FaderRow.svelte';
	import type { SoundControls } from '#lib/channel/mic-check.ts';
	import { mixer } from '#lib/sound/mixer.svelte.ts';
	import { RIDER_FADER, percent } from '#lib/sound/fader.ts';
	import { inVoice } from '#lib/channel/rider-volumes.ts';

	let { av }: { av: SoundControls } = $props();

	// Taken once, on purpose: unity forgets a rider (mixer.svelte.ts), so a
	// live list would delete the row under the thumb the moment a drag passed
	// 100 %. The levels below still read live.
	const moved = mixer.mixedRiders;
	const call = $derived(channelConnection.call);
	const listed = $derived(
		inVoice(
			call?.live.tick?.roster ?? [],
			call?.av.voice ?? {},
			moved,
			account.me?.id,
		),
	);
	const FIRST = 4;
	let everyone = $state(false);
	const shown = $derived(everyone ? listed : listed.slice(0, FIRST));
	const changed = $derived(listed.filter((r) => mixer.riderGain(r.id) !== 1));
</script>

{#if listed.length > 0}
	<ul class="flex flex-col gap-1">
		{#each shown as rider (rider.id)}
			{@const gain = mixer.riderGain(rider.id)}
			<li>
				<FaderRow
					name={rider.name}
					shown={percent(gain)}
					travel={RIDER_FADER}
					value={Math.round(gain * 100)}
					onvalue={(v) => av.setRiderGain(rider.id, v / 100, rider.name)}
					aria="{rider.name}'s volume"
				>
					{#snippet mark()}
						<StatusMark line={people.face(rider.id)?.statusLine} size={11} />
					{/snippet}
				</FaderRow>
			</li>
		{/each}
	</ul>
	<div class="-ml-3 flex flex-wrap">
		{#if listed.length > FIRST}
			<button
				onclick={() => (everyone = !everyone)}
				aria-expanded={everyone}
				class="btn btn-ghost btn-xs pointer-coarse:min-h-11"
			>
				{everyone ? 'Fewer' : `${listed.length - FIRST} more`}
			</button>
		{/if}
		{#if changed.length > 0}
			<button
				onclick={() => changed.forEach((r) => av.setRiderGain(r.id, 1))}
				class="btn btn-ghost btn-xs pointer-coarse:min-h-11"
			>
				Everyone back to 100%
			</button>
		{/if}
	</div>
{:else}
	<p class="text-muted text-[13px]">
		Nobody else is in the call. Riders show up here when they join voice.
	</p>
{/if}
