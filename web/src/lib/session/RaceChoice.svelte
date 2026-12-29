<script lang="ts">
	import {
		LastLightDefaultMinutes,
		WheelraceDefaultMinutes,
		WheelraceMaxMinutes,
		WheelraceMinMinutes,
	} from '#lib/protocol.ts';
	import {
		LAST_LIGHT_MINUTES,
		RACES,
		raceStart,
		type GameStart,
	} from './modes';

	/**
	 * Race it (#3777, ADR-0067): which race the picked road runs, and its
	 * minutes. `race` is the control's fields but the road; null while a
	 * Wheelrace's par is out of bounds, so nothing starts that the hub refuses.
	 */
	let { race = $bindable() }: { race: Omit<GameStart, 'route'> | null } =
		$props();

	let mode = $state(RACES[0].id);
	let clock = $state(LastLightDefaultMinutes);
	let par = $state<number | null>(WheelraceDefaultMinutes);
	$effect(() => {
		race = raceStart(mode, clock, par);
	});
	const parOk = $derived(raceStart('wheelrace', clock, par) !== null);
</script>

<div
	role="group"
	aria-label="which race"
	class="mt-3 grid gap-1 lg:grid-cols-3"
>
	{#each RACES as r (r.id)}
		<button
			onclick={() => (mode = r.id)}
			aria-pressed={mode === r.id}
			class="rounded-lg px-3 py-2.5 text-left {mode === r.id
				? 'bg-ink/10'
				: 'hover:bg-ink/5'}"
		>
			<span class="block text-sm font-semibold">{r.label}</span>
			<span class="text-muted mt-0.5 block text-[13px] leading-snug">
				{r.blurb}
			</span>
		</button>
	{/each}
</div>

{#if mode === 'last-light'}
	<div class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
		<p class="eyebrow">How long</p>
		<div class="flex gap-1">
			{#each LAST_LIGHT_MINUTES as m (m)}
				<button
					onclick={() => (clock = m)}
					aria-pressed={clock === m}
					class="btn num {clock === m ? 'btn-secondary' : 'btn-ghost'}"
				>
					{m} min
				</button>
			{/each}
		</div>
	</div>
{:else if mode === 'wheelrace'}
	<label class="text-muted mt-4 flex items-center gap-2 text-[13px]">
		Par
		<input
			type="number"
			min={WheelraceMinMinutes}
			max={WheelraceMaxMinutes}
			step="1"
			bind:value={par}
			aria-invalid={!parOk}
			class="input num w-24"
		/>
		min
	</label>
	{#if !parOk}
		<p class="text-danger mt-1 text-[13px]" role="alert">
			A Wheelrace's par is {WheelraceMinMinutes} to {WheelraceMaxMinutes} minutes.
		</p>
	{/if}
{/if}
