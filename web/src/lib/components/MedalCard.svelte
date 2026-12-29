<script module lang="ts">
	export interface Medal {
		/** Names and criteria are fixed in docs/SPEC.md — never invent new ones here. */
		name: string;
		criterion: string;
		rider: string;
		/** The medal's own metric, when the client knows it (#1412). */
		value?: string;
		unit?: string;
		kj: number;
		/** The ride's XP, once the ride is saved — absent until then (#1411). */
		xp?: number;
	}
</script>

<script lang="ts">
	import Award from '@lucide/svelte/icons/award';
	import Logo from '#lib/brand/Logo.svelte';

	let { medal, placeName = 'WattRoom' }: { medal: Medal; placeName?: string } =
		$props();
</script>

<!--
	Screenshot-first: 4:5, the shape that survives a group chat without being cropped.
	Neon, not watt (#3686): a medal is a record, not live data.
-->
<figure
	class="bg-surface border-frame relative flex aspect-[4/5] w-full max-w-[400px] flex-col overflow-hidden rounded-xl border p-7"
>
	<div class="bg-dusk absolute inset-x-0 top-0 h-3/5" aria-hidden="true"></div>

	<div class="relative flex items-center gap-2">
		<Logo size={22} />
		<span class="text-sm font-semibold">WattRoom</span>
	</div>

	<div class="relative mt-8">
		<span
			class="bg-neon text-on-neon grid h-16 w-16 place-items-center rounded-full"
		>
			<Award size={30} />
		</span>
		<h2 class="mt-5 text-4xl leading-none font-semibold tracking-tight">
			{medal.name}
		</h2>
		<p class="text-muted mt-2 text-sm first-letter:uppercase">
			{medal.criterion}
		</p>
	</div>

	{#if medal.value}
		<p class="relative mt-6 flex items-baseline gap-2">
			<span class="num text-6xl leading-none font-bold">{medal.value}</span>
			<span class="text-muted text-lg">{medal.unit}</span>
		</p>
	{/if}

	<div class="relative mt-auto">
		<p class="line-clamp-2 text-xl font-semibold break-words">{medal.rider}</p>
		<p class="text-muted mt-1 line-clamp-2 text-sm break-words">{placeName}</p>
		<p class="text-muted mt-1 text-sm tabular-nums">
			{medal.kj} kJ{medal.xp === undefined ? '' : ` · ${medal.xp} XP`}
		</p>
	</div>
</figure>
