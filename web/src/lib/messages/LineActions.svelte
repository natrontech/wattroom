<script lang="ts">
	// A line's actions on its own row (#2642), in a column of their own so they
	// never lie on the words or push them. The right-click menu is the
	// shortcut, never the only way (ux.md): "…" opens the same one, and is
	// there on every line — a keyboard reaches it, and touch, which has no
	// hover, sees it. A mouse over the line gets the two common ones beside it.
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Pencil from '@lucide/svelte/icons/pencil';
	import SmilePlus from '@lucide/svelte/icons/smile-plus';
	import {
		menuEdge,
		openMenu,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';

	let {
		near,
		onEdit,
		onReact,
		menu,
	}: {
		/** The mouse or the focus is on the line. */
		near: boolean;
		/** Each is offered only when the thread allows it for this line. */
		onEdit?: () => void;
		/** Opens the picker beside the button that asked. */
		onReact?: (at: HTMLElement) => void;
		menu: () => MenuEntry[];
	} = $props();

	const button =
		'-my-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted hover:text-ink hover:bg-ink/8';
</script>

{#if near && onReact}
	<button
		onclick={(e) => onReact(e.currentTarget)}
		class="{button} hidden @lg:grid pointer-coarse:hidden"
		aria-label="react"
		title="React"
	>
		<SmilePlus size={16} />
	</button>
{/if}
{#if near && onEdit}
	<button
		onclick={onEdit}
		class="{button} hidden @lg:grid pointer-coarse:hidden"
		aria-label="edit message"
		title="Edit"
	>
		<Pencil size={15} />
	</button>
{/if}
<button
	onclick={(e) => {
		const at = e.currentTarget.getBoundingClientRect();
		openMenu(menu(), at.left, menuEdge(at), e.currentTarget);
	}}
	class="{button} pointer-coarse:text-muted/75 pointer-coarse:-my-2.5 pointer-coarse:-mr-2 pointer-coarse:h-11 pointer-coarse:w-11 {near
		? ''
		: 'pointer-fine:opacity-0 pointer-fine:focus-visible:opacity-100'}"
	aria-label="more actions"
	aria-haspopup="menu"
>
	<Ellipsis size={16} />
</button>
