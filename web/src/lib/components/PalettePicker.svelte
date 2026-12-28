<!--
	Full theme picker (#331). Presets apply on click — no save step, the way
	the scheme toggle already behaves — and "Reset to Outrun" is the undo, per
	errors.md. Each swatch paints itself in the theme it offers, so the choice
	is made by looking rather than by reading colour names.
-->
<script lang="ts">
	import { tokenDeclarations } from '#lib/palette.ts';
	import { DEFAULT_CHOICE, DEFAULT_IDENTITY, themesFor } from '#lib/themes.ts';
	import { palette } from '#lib/palette.svelte.ts';

	const choice = $derived(palette.choice);
	const selectedId = $derived(choice.identity);
	const presets = $derived(themesFor(palette.family));
</script>

{#snippet chip()}
	<span
		class="border-ink/10 bg-surface relative block h-14 overflow-hidden rounded-md border"
	>
		<span class="bg-surface-raised absolute inset-x-2 top-2 h-6 rounded"></span>
		<span class="bg-neon absolute top-3 left-3 h-1 w-1/2 rounded-full"></span>
		<!-- The data bar in watt, unlit: a desk page glows nothing (TARGETS G2). -->
		<span class="bg-watt absolute inset-x-3 bottom-2.5 h-1.5 rounded-full"
		></span>
	</span>
{/snippet}

<div class="py-4">
	<div class="flex min-h-6 items-center justify-between gap-4">
		<p class="text-sm font-medium" id="theme-label">Theme</p>
		{#if selectedId !== DEFAULT_IDENTITY}
			<button
				type="button"
				class="btn btn-ghost btn-xs -my-1.5 -mr-3"
				onclick={() => palette.select(DEFAULT_CHOICE)}
			>
				Reset to Outrun
			</button>
		{/if}
	</div>
	<div
		class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
		role="group"
		aria-labelledby="theme-label"
	>
		{#each presets as preset (preset.id)}
			{@const on = selectedId === preset.identity}
			<button
				type="button"
				class="group rounded-md text-left"
				title={preset.note}
				aria-pressed={on}
				onclick={() =>
					palette.select({ kind: 'preset', identity: preset.identity })}
			>
				<span
					class="block rounded-lg p-0.5 ring-2 {on
						? 'ring-ink'
						: 'group-hover:ring-muted/40 ring-transparent'}"
					style={tokenDeclarations(preset)}
				>
					{@render chip()}
				</span>
				<span
					class="mt-1.5 block text-[13px] {on
						? 'font-semibold'
						: 'text-muted group-hover:text-ink'}"
				>
					{preset.name}
				</span>
			</button>
		{/each}
	</div>
</div>
