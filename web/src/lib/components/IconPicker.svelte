<script lang="ts">
	// The curated icon set as a radiogroup (#447): a crew's mark (#1209), drawn
	// by one control so it cannot drift from the set. Chrome, not data — neon is
	// the structural accent.
	import { MARK_ICONS } from '#lib/icons.ts';

	let {
		value,
		onpick,
		labelledby,
	}: {
		/** The chosen key; '' is none. */
		value: string;
		onpick: (key: string) => void;
		/** id of the visible label, when there is one. */
		labelledby?: string;
	} = $props();

	const tint = (on: boolean) =>
		on ? 'bg-neon/25 text-ink' : 'text-muted hover:text-ink hover:bg-ink/8';

	/** Whether the current value names an icon in the set, else "None" is the stop. */
	const hasValue = $derived(value !== '' && value in MARK_ICONS);
	/** Arrow keys walk the radios; Home and End jump; the walked-to one is picked. */
	function walk(event: KeyboardEvent) {
		const group = event.currentTarget as HTMLElement | null;
		if (!group) return;
		const radios = [
			...group.querySelectorAll<HTMLButtonElement>('[role=radio]'),
		];
		const at = radios.indexOf(document.activeElement as HTMLButtonElement);
		if (at < 0) return;
		const step: Record<string, number> = {
			ArrowRight: 1,
			ArrowDown: 1,
			ArrowLeft: -1,
			ArrowUp: -1,
		};
		let next = at;
		if (event.key in step)
			next = (at + step[event.key] + radios.length) % radios.length;
		else if (event.key === 'Home') next = 0;
		else if (event.key === 'End') next = radios.length - 1;
		else return;
		event.preventDefault();
		radios[next].focus();
		radios[next].click();
	}
</script>

<!-- A radiogroup walks by arrow keys and has one tab stop (#1971): the
     checked radio, or the first. -->
<div
	class="flex flex-wrap items-center gap-0.5"
	role="radiogroup"
	tabindex="-1"
	aria-labelledby={labelledby}
	aria-label={labelledby ? undefined : 'icon'}
	onkeydown={walk}
>
	<button
		type="button"
		role="radio"
		aria-checked={value === ''}
		tabindex={value === '' || !hasValue ? 0 : -1}
		onclick={() => onpick('')}
		class="h-10 rounded-full px-3 text-[13px] font-medium pointer-coarse:h-11 {tint(
			value === '',
		)}"
	>
		None
	</button>
	{#each Object.entries(MARK_ICONS) as [key, Icon] (key)}
		<button
			type="button"
			role="radio"
			aria-checked={value === key}
			tabindex={value === key ? 0 : -1}
			aria-label={key}
			title={key}
			onclick={() => onpick(key)}
			class="icon-btn pointer-coarse:h-11 pointer-coarse:w-11 {tint(
				value === key,
			)}"
		>
			<Icon size={18} />
		</button>
	{/each}
</div>
