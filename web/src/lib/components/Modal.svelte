<script lang="ts">
	import { untrack } from 'svelte';
	import { countModal, modals, stackedZ } from '#lib/modals.svelte.ts';
	import { focusTrap } from './focus-trap';
	import { enter } from '#lib/motion/transitions.ts';
	import type { Snippet } from 'svelte';

	// The one modal (#230). Call sites keep their {#if} — mounting IS opening.
	// Backdrop click and Escape both close; focus is trapped and restored.
	//
	// It moves to <body> on mount: `fixed` is relative to the nearest
	// transformed ancestor, and the sidebar wrapper animates its drawer with a
	// translate, so a modal opened from inside it was clipped to 240 px.
	// A modal opened on a ride stays on it, and one opened inside the cave
	// (TV mode) stays dark (#3788): body is outside both.
	function portal(node: HTMLElement) {
		if (node.closest('[data-ride]')) node.dataset.ride = '';
		if (node.closest('.cave')) node.classList.add('cave');
		document.body.appendChild(node);
		// Svelte removes the node from where it THOUGHT it was, so a portalled
		// one has to take itself down.
		return () => node.remove();
	}
	let {
		label,
		onclose,
		class: cls = 'max-w-md',
		placement = 'center',
		children,
	}: {
		/** aria-label for the dialog. */
		label: string;
		onclose: () => void;
		/** Width/extra classes for the dialog box. */
		class?: string;
		/** `right`: a full-height sheet from the right edge (#2588). `corner`: a
		 * sheet rising from the bottom-left, where the sidebar's you-panel opens
		 * it, with the ride beside it left undimmed; a bottom sheet on a phone
		 * (#4170). */
		placement?: 'center' | 'right' | 'corner';
		children: Snippet;
	} = $props();

	/** This modal's place in the stack: Escape is its while it is the top. */
	let depth = $state(0);
</script>

<!-- Escape closes the topmost layer only (#1969): every mounted Modal used
     to answer it, so a dialog over a sheet took both down at once. -->
<svelte:window
	onkeydown={(event) =>
		event.key === 'Escape' && depth === modals.open && onclose()}
/>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
	{@attach () => {
		const off = countModal();
		// untrack: this attachment just bumped the count it would otherwise
		// depend on, and re-ran itself forever (effect_update_depth_exceeded)
		// — after which Svelte abandons the flush and every binding on the
		// page goes dead. The depth is a fact of the mount, not a dependency.
		depth = untrack(() => modals.open);
		return off;
	}}
	{@attach portal}
	class="fixed inset-0 z-40 flex {placement === 'right'
		? 'justify-end bg-black/60'
		: placement === 'corner'
			? 'items-end sm:p-3'
			: 'safe-p-4 items-center justify-center bg-black/60'}"
	style:z-index={stackedZ(depth)}
	onclick={(event) => event.target === event.currentTarget && onclose()}
>
	<!-- The dialog never grows past the window (#2178): two call sites spelled
	     their own cap and the rest had none, so a sheet taller than a landscape
	     phone was clipped at both ends with no way to scroll it. -->
	<div
		class={placement === 'right'
			? `bg-surface border-ink/10 h-dvh w-full overflow-y-auto border-l pt-(--safe-top) pr-(--safe-right) pb-(--safe-bottom) ${cls}`
			: placement === 'corner'
				? `panel panel-lg max-h-[calc(100dvh-1.5rem-var(--safe-top))] w-full overflow-y-auto max-sm:rounded-b-none max-sm:pb-[calc(1.25rem+var(--safe-bottom))] ${cls}`
				: `panel panel-lg max-h-[calc(100dvh-2rem-var(--safe-top)-var(--safe-bottom))] w-full overflow-y-auto rounded-xl shadow-2xl shadow-black/40 sm:p-6 ${cls}`}
		in:enter={placement === 'right'
			? { x: 48 }
			: placement === 'corner' && { y: 24 }}
		role="dialog"
		aria-modal="true"
		aria-label={label}
		tabindex="-1"
		use:focusTrap
	>
		{@render children()}
	</div>
</div>
