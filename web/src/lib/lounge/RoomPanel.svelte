<script lang="ts">
	// The room's panel: a mood in one tap, or the weather, the lamp and the
	// stove one at a time, for everyone in the channel. It never touches what
	// plays.
	import CloudRain from '@lucide/svelte/icons/cloud-rain';
	import Flame from '@lucide/svelte/icons/flame';
	import Lamp from '@lucide/svelte/icons/lamp';
	import Snowflake from '@lucide/svelte/icons/snowflake';
	import Sun from '@lucide/svelte/icons/sun';
	import type { LoungeOp } from '#lib/protocol.ts';
	import { BASE_SKIES } from '#lib/lounge/palette.ts';
	import {
		MOODS,
		PLAIN,
		WEATHERS,
		type Mood,
		type Weather,
	} from '#lib/lounge/state.ts';

	let {
		mood,
		weather,
		lampOn,
		fire,
		set,
	}: {
		mood: Mood | '';
		weather: Weather;
		lampOn: boolean;
		fire: boolean;
		set: (op: LoungeOp) => void;
	} = $props();

	const WEATHER_NAMES = {
		rain: { name: 'Rain', icon: CloudRain },
		clear: { name: 'Clear', icon: Sun },
		snow: { name: 'Snow', icon: Snowflake },
	};

	/** A mood's card: its sky, over what lights the room under it. */
	const SWATCHES: Record<Mood, string> = {
		rainy: swatch(BASE_SKIES.night, '#c27a2c'),
		snow: swatch(['#96a1b8', '#c9cfdb', '#ffffff'], '#e8c49a'),
		sunny: swatch(BASE_SKIES.day, '#c9a67e'),
		arcade: swatch(['#170838', '#8b6cff', '#3de0d0'], '#4a1380'),
	};
	function swatch(sky: readonly string[], floor: string) {
		return `linear-gradient(to bottom, ${sky.join(', ')} 70%, ${floor} 70%)`;
	}
</script>

<!-- Under a picture on the wall the dock lays its panel out wide (`group-data-wide`). -->
<div class="group-data-wide:hidden">
	<h2 class="font-display font-bold">The room</h2>
	<p class="text-muted text-xs">
		Changes for everyone in the channel. The music plays on.
	</p>
</div>

<div class="mt-3 group-data-wide:mt-0 group-data-wide:flex-1">
	<h3 class="eyebrow mb-1.5">Mood</h3>
	<div class="grid grid-cols-2 gap-1.5 group-data-wide:grid-cols-3">
		{#each Object.keys(MOODS) as Mood[] as m (m)}
			<button
				type="button"
				onclick={() => {
					const { weather, lampOff, fire } = MOODS[m];
					set({ weather, lampOff, fire, mood: m });
				}}
				aria-pressed={m === mood}
				class="overflow-hidden rounded-lg border text-left transition-colors duration-(--dur-quick) {m ===
				mood
					? 'border-neon bg-neon/10'
					: 'border-muted/20 hover:border-muted/50'}"
			>
				<span
					class="block h-9 group-data-wide:h-6"
					style:background={SWATCHES[m]}
				></span>
				<span class="block px-2.5 py-1.5 text-sm font-medium">
					{MOODS[m].name}
				</span>
			</button>
		{/each}
		<button
			type="button"
			onclick={() => set(PLAIN)}
			aria-pressed={!mood}
			class="col-span-2 rounded-lg border px-2.5 py-2 text-left text-sm font-medium transition-colors duration-(--dur-quick) group-data-wide:col-span-1 {mood
				? 'border-muted/20 hover:border-muted/50'
				: 'border-neon bg-neon/10'}"
		>
			No mood
			<span class="text-muted block text-xs font-normal">
				The sky follows the time of day
			</span>
		</button>
	</div>
</div>

<div class="mt-4 group-data-wide:mt-0 group-data-wide:w-36">
	<h3 class="eyebrow mb-1.5">Weather</h3>
	<div class="grid grid-cols-3 gap-1.5 group-data-wide:grid-cols-1">
		{#each WEATHERS as w (w)}
			{@const Icon = WEATHER_NAMES[w].icon}
			<button
				type="button"
				onclick={() => set({ weather: w })}
				aria-pressed={w === weather}
				class="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border text-sm {w ===
				weather
					? 'border-neon bg-neon/10'
					: 'border-muted/20 hover:border-muted/50'}"
			>
				<Icon size={15} />
				{WEATHER_NAMES[w].name}
			</button>
		{/each}
	</div>
</div>

<div class="mt-4 group-data-wide:mt-0 group-data-wide:w-40">
	<h3 class="eyebrow mb-1.5">Lights</h3>
	<div class="grid grid-cols-2 gap-1.5 group-data-wide:grid-cols-1">
		{#each [{ name: 'Lamp', icon: Lamp, on: lampOn, op: { lampOff: lampOn } }, { name: 'Stove', icon: Flame, on: fire, op: { fire: !fire } }] as light (light.name)}
			<button
				type="button"
				role="switch"
				aria-checked={light.on}
				onclick={() => set(light.op)}
				class="flex min-h-10 items-center gap-2 rounded-lg border px-2.5 text-sm {light.on
					? 'border-neon bg-neon/10'
					: 'border-muted/20 hover:border-muted/50'}"
			>
				<light.icon size={15} />
				{light.name}
				<span class="text-muted ml-auto text-xs">
					{light.on ? 'On' : 'Off'}
				</span>
			</button>
		{/each}
	</div>
</div>
