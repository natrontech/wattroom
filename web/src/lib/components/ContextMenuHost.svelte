<script lang="ts">
	// The one menu (#465). Fixed, above dialogs and the dock; keyboard walks
	// it; Escape, a click anywhere else, a scroll or a resize close it.
	// Mid-ride it keeps the desk's sizes (ADR-0087) and a place clear of the
	// corridor and of its object.
	import { tick } from 'svelte';
	import {
		closeMenu,
		menu,
		MENU_WALK,
		opensMenu,
		placeMenu,
		placeRidingMenu,
		scrollClosesMenu,
		type Rect,
	} from '#lib/context-menu.svelte.ts';
	import { navDrawer } from '#lib/nav/drawer.svelte.ts';
	import { CORRIDOR } from '#lib/session/docks.ts';

	let { riding = false }: { riding?: boolean } = $props();

	let box = $state<HTMLDivElement | null>(null);
	// Where a fader has been dragged since the menu opened: `menu.items` is
	// built once at open, so the entry's own value is a snapshot and only this
	// follows the thumb.
	let dragged = $state<Record<number, number>>({});
	let pos = $state({ left: 0, top: 0 });
	// Mid-ride the menu's width stops at the corridor's right edge, so it can
	// stand in the right column instead of over the road or the numbers.
	let maxW = $state<number | null>(null);
	const open = $derived(menu.items.length > 0);

	$effect(() => {
		if (!open || !box) return;
		const node = box;
		const { x, y } = menu;
		dragged = {};
		const lane = corridor();
		const edge = tile()?.getBoundingClientRect().right ?? innerWidth - 16;
		const room = lane ? edge - lane.right - 12 : 0;
		maxW = riding && room >= 240 ? room : null;
		void tick().then(() => place(node, x, y, lane));
		node.querySelector<HTMLElement>(MENU_WALK)?.focus();
		// The press that opened the menu is still travelling: on some inputs
		// the pointerdown lands after the contextmenu event, and listening for
		// it right away closed the menu in the same gesture that opened it. A
		// scroll is delivered on the next frame, so one that started before the
		// right-click (a wheel step in flight, a scroll into view) lands after the menu
		// opened and closed it too (#3976): scroll listens from the frame after.
		let armed = false;
		let scrollArmed = false;
		const arm = setTimeout(() => (armed = true), 0);
		const armScroll = requestAnimationFrame(() => (scrollArmed = true));
		const away = (event: Event) => {
			const target = event.target as Node;
			if (!armed || node.contains(target)) return;
			// Its own button closes it on the click that follows (openMenu).
			if (opensMenu(menu.anchor) && menu.anchor?.contains(target)) return;
			closeMenu();
		};
		const scrolled = (event: Event) => {
			if (scrollArmed && scrollClosesMenu(event.target, menu.anchor))
				closeMenu();
		};
		const dismiss = () => closeMenu();
		document.addEventListener('pointerdown', away, true);
		window.addEventListener('scroll', scrolled, true);
		window.addEventListener('resize', dismiss);
		return () => {
			clearTimeout(arm);
			cancelAnimationFrame(armScroll);
			document.removeEventListener('pointerdown', away, true);
			window.removeEventListener('scroll', scrolled, true);
			window.removeEventListener('resize', dismiss);
		};
	});

	function place(node: HTMLElement, x: number, y: number, lane: Rect | null) {
		pos = riding
			? placeRidingMenu(
					x,
					y,
					node.offsetWidth,
					node.offsetHeight,
					innerWidth,
					innerHeight,
					lane,
					tile()?.getBoundingClientRect() ?? null,
				)
			: placeMenu(
					x,
					y,
					node.offsetWidth,
					node.offsetHeight,
					innerWidth,
					innerHeight,
				);
	}

	// The panel the menu's tile sits in: the menu keeps clear of the whole
	// panel, so it shares the column's edge and gap.
	const tile = () => menu.anchor?.closest('.ride-panel') ?? menu.anchor ?? null;

	// The corridor is kept clear only where a world is drawn (G3).
	function corridor(): Rect | null {
		const r = document
			.querySelector('[data-surface=docked]')
			?.getBoundingClientRect();
		if (!r) return null;
		return {
			left: r.left + CORRIDOR.x0 * r.width,
			top: r.top + CORRIDOR.y0 * r.height,
			right: r.left + CORRIDOR.x1 * r.width,
			bottom: r.top + CORRIDOR.y1 * r.height,
		};
	}

	function onKey(event: KeyboardEvent) {
		if (!box) return;
		const items = [...box.querySelectorAll<HTMLElement>(MENU_WALK)];
		const at = items.indexOf(document.activeElement as HTMLElement);
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			closeMenu();
		} else if (event.key === 'ArrowDown') {
			event.preventDefault();
			items[(at + 1) % items.length]?.focus();
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			items[(at - 1 + items.length) % items.length]?.focus();
		} else if (event.key === 'Tab') {
			closeMenu();
		}
	}
</script>

{#if open}
	<div
		bind:this={box}
		role="menu"
		tabindex="-1"
		onkeydown={onKey}
		class="panel fixed z-[70] max-h-[70vh] w-max max-w-[min(20rem,calc(100vw-1rem))] min-w-48 overflow-y-auto p-1.5 shadow-xl shadow-black/25"
		style="left: {pos.left}px; top: {pos.top}px{maxW
			? `; max-width: ${maxW}px`
			: ''}"
	>
		{#each menu.items as item, i (i)}
			{#if item === 'separator'}
				<div class="border-frame mx-3 my-1.5 border-t" role="separator"></div>
			{:else if item.kind === 'slider'}
				{@const value = dragged[i] ?? item.value}
				<!-- A fader wide enough to be dragged from a bike; the arrows step
				     it while the menu's own up/down keep walking the entries. -->
				<!-- role=group (#1964): a bare label and a slider are not menu
				     children, and were pruned or mis-announced under role=menu. -->
				<div
					role="group"
					aria-label={item.label}
					class="block rounded px-3 py-2 text-sm pointer-coarse:text-base"
				>
					<span class="flex items-center gap-2.5">
						{#if item.icon}<item.icon
								size={16}
								class="text-muted shrink-0"
							/>{/if}
						<span class="min-w-0 flex-1 truncate">{item.label}</span>
						<span class="text-muted num shrink-0 text-xs">
							{item.format(value)}
						</span>
					</span>
					<input
						type="range"
						min={item.min}
						max={item.max}
						step={item.step}
						{value}
						oninput={(e) => {
							const next = Number(e.currentTarget.value);
							dragged[i] = next;
							item.onInput(next);
						}}
						onchange={(e) => item.onChange?.(Number(e.currentTarget.value))}
						aria-label={item.label}
						class="mt-1.5 w-full"
					/>
				</div>
			{:else}
				<!-- Under a finger, a row is 44 px of 16 px words (ux.md): the ride
				     bar's More is a phone's way to half the ride's controls. -->
				<button
					role="menuitem"
					disabled={item.disabled}
					onclick={() => {
						const run = item.onSelect;
						closeMenu();
						// The drawer is the only thing a menu can be raised from that
						// then covers what the action raises (#2153): a dialog portals
						// to z-40, under the drawer's z-50, and the drawer does not
						// move on its own. It steps aside for the action it was asked
						// for, the way it does on navigation.
						navDrawer.open = false;
						run();
					}}
					class="flex w-full items-center gap-2.5 rounded px-3 py-2 text-left text-sm pointer-coarse:min-h-11 pointer-coarse:text-base {item.danger
						? 'text-danger enabled:hover:bg-danger/10'
						: 'enabled:hover:bg-ink/6'}"
				>
					{#if item.icon}<item.icon
							size={16}
							class="shrink-0 {item.danger ? '' : 'text-muted'} {item.disabled
								? 'opacity-40'
								: ''}"
						/>{/if}
					<!-- Why a row waits is a sentence: whole, under its label, and not
					     faded with it. -->
					<span class="min-w-0 flex-1 wrap-anywhere">
						<span class="line-clamp-2 {item.disabled ? 'opacity-40' : ''}">
							{item.label}
						</span>
						{#if item.disabled && item.hint}<span
								class="text-muted block text-xs pointer-coarse:text-sm"
							>
								{item.hint}
							</span>{/if}
					</span>
					{#if item.hint && !item.disabled}<span
							class="text-muted max-w-24 shrink-0 truncate text-xs"
						>
							{item.hint}
						</span>{/if}
				</button>
			{/if}
		{/each}
	</div>
{/if}
