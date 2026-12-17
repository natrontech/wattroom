<script lang="ts">
	// The lounge's dock: the one place its controls live. Down the room's left
	// edge where the wall has the width to spare, along the bottom otherwise.
	// Music and the room's light are two panels, and neither touches the other.
	import type { Component, Snippet } from 'svelte';
	import Armchair from '@lucide/svelte/icons/armchair';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import Disc3 from '@lucide/svelte/icons/disc-3';
	import Gamepad2 from '@lucide/svelte/icons/gamepad-2';
	import Goal from '@lucide/svelte/icons/goal';
	import Lamp from '@lucide/svelte/icons/lamp';

	export type Panel = '' | 'radio' | 'room';

	let {
		side,
		panel = $bindable(),
		playing,
		match,
		seen,
		furnish,
		album,
		arcade,
		toeggeli,
		radio,
		room,
		most,
		height = $bindable(0),
	}: {
		/** Down the left edge rather than along the bottom. */
		side: boolean;
		panel: Panel;
		/** House radio is on the deck. */
		playing: boolean;
		/** The score at the Töggeli table while a match is on, else ''. */
		match: string;
		/** How many of the album's visitors the crew has seen. */
		seen: string;
		furnish: () => void;
		album: () => void;
		arcade: () => void;
		toeggeli: () => void;
		radio: Snippet;
		room: Snippet;
		/** The tallest a panel may be, in page pixels; absent is as tall as fits. */
		most?: number;
		/** The bar's height along the bottom, measured. */
		height?: number;
	} = $props();

	let root = $state<HTMLElement | null>(null);

	const tools = $derived<
		{
			label: string;
			icon: Component<{ size?: number | string; class?: string }>;
			title: string;
			opens?: Panel;
			run: () => void;
		}[]
	>([
		{
			label: 'Radio',
			icon: Disc3,
			title: 'House radio: what plays, for everyone here',
			opens: 'radio',
			run: () => toggle('radio'),
		},
		{
			label: 'Room',
			icon: Lamp,
			title: 'The mood, the weather and the lights, for everyone here',
			opens: 'room',
			run: () => toggle('room'),
		},
		{
			label: 'Furnish',
			icon: Armchair,
			title: 'Furnish the lounge with your Batzen',
			run: furnish,
		},
		{
			label: 'Album',
			icon: BookOpen,
			title: `Who has come by: ${seen} seen`,
			run: album,
		},
		{
			label: 'Arcade',
			icon: Gamepad2,
			title: 'Three games, Töggeli and your crew’s high scores',
			run: arcade,
		},
		...(match
			? [
					{
						label: match,
						icon: Goal,
						title: 'Watch the Töggeli match',
						run: toeggeli,
					},
				]
			: []),
	]);

	function toggle(which: Panel) {
		panel = panel === which ? '' : which;
	}
</script>

<!-- A press outside the dock closes its panel; the press still does what it
     was for. The room's own click decides for itself (LoungeScene). -->
<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && panel) panel = '';
	}}
	onpointerdown={(e) => {
		if (panel && !root?.contains(e.target as Node)) panel = '';
	}}
/>

<div
	bind:this={root}
	class="pointer-events-none absolute z-20 flex gap-2 {side
		? 'inset-y-2 left-2 flex-row items-center'
		: 'inset-x-1 top-1 bottom-1 flex-col-reverse items-center'}"
>
	<div
		bind:clientHeight={height}
		role="toolbar"
		aria-label="the lounge's controls"
		class="bg-surface/95 border-muted/20 pointer-events-auto flex shrink-0 gap-0.5 rounded-xl border p-1 shadow-lg {side
			? 'flex-col'
			: 'max-w-full'}"
	>
		{#each tools as tool (tool.title)}
			{@const open = !!tool.opens && panel === tool.opens}
			<button
				type="button"
				onclick={tool.run}
				title={tool.title}
				aria-expanded={tool.opens ? open : undefined}
				class="flex min-w-14 flex-col items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] leading-none font-medium whitespace-nowrap tabular-nums transition-colors duration-(--dur-quick) {side
					? 'h-13'
					: 'h-12 sm:min-w-16'} {open
					? 'bg-ink/10 text-ink'
					: 'text-muted hover:bg-ink/5 hover:text-ink'}"
			>
				<tool.icon
					size={18}
					class={tool.opens === 'radio' && playing ? 'text-neon' : ''}
				/>
				{tool.label}
			</button>
		{/each}
	</div>
	{#if panel}
		<div
			role="dialog"
			data-wide={most ? '' : undefined}
			style:max-height={most ? `${Math.floor(most)}px` : undefined}
			aria-label={panel === 'radio' ? 'House radio' : 'The room'}
			class="group border-frame bg-surface-raised pointer-events-auto min-h-0 max-w-full overflow-y-auto rounded-xl border p-4 shadow-xl {side
				? 'max-h-full w-80'
				: most
					? 'flex w-216 gap-5 py-3'
					: 'w-80'}"
		>
			{@render (panel === 'radio' ? radio : room)()}
		</div>
	{/if}
</div>
