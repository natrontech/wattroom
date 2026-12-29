<script lang="ts">
	// The visible way into an object's right-click menu: nothing lives only in
	// a menu a phone cannot open (docs/spec/ux.md).
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import {
		menuEdge,
		openMenu,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';

	let {
		label,
		items,
		disabled = false,
		class: cls = '',
	}: {
		/** What it opens, for a screen reader: "More for Mara". */
		label: string;
		items: () => MenuEntry[];
		disabled?: boolean;
		class?: string;
	} = $props();
</script>

<button
	type="button"
	onclick={(event) => {
		const at = event.currentTarget.getBoundingClientRect();
		openMenu(items(), at.right, menuEdge(at), event.currentTarget);
	}}
	{disabled}
	class="icon-btn text-muted hover:text-ink shrink-0 {cls}"
	aria-label={label}
	aria-haspopup="menu"
	title="More"
>
	<Ellipsis size={16} />
</button>
