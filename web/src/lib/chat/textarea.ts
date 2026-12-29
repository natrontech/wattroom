import { tick } from 'svelte';

/**
 * The chat's writing boxes — the composer and a line being edited (#2642).
 * Both were `<input>`s, which cannot hold a line break and hide the start of
 * a long line off their left edge. A textarea fixes both, given two things
 * the input did for free: it grows with its text, and Enter sends.
 */

/**
 * Grows the box to its text, up to its own CSS max-height, where the browser
 * has no `field-sizing` to do it (the boxes carry the class). Measuring means
 * folding the box first, and a log above it that is not quite at its end is
 * moved by that on every key. `value` is read so a draft cleared or restored
 * by code — a completed mention, a sent line — refits too; no `input` event
 * fires for those.
 */
export const fitsText =
	(value: () => string) =>
	(node: HTMLTextAreaElement): void => {
		if (CSS.supports('field-sizing', 'content')) return;
		value();
		node.style.height = 'auto';
		node.style.height = `${node.scrollHeight + node.offsetHeight - node.clientHeight}px`;
	};

/** A finger, not a mouse: no Shift+Enter, and a keyboard that covers half the screen. */
export const onTouch = () => matchMedia('(pointer: coarse)').matches;

/**
 * On a picker that opens with a search field and focusTrap: under a finger the
 * picker takes the focus, not the field, or the keyboard comes up over the
 * very things there are to pick. A press on the field still raises it.
 */
export function keyboardDown(node: HTMLElement): void {
	if (onTouch()) void tick().then(() => node.focus({ preventScroll: true }));
}

/**
 * Whether this keydown sends. Shift+Enter is a new line, and so is an Enter
 * that ends an IME composition. A touch keyboard has no Shift+Enter, so there
 * its Enter is the new line and the Send button sends.
 */
export function sendsOnEnter(
	e: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'isComposing'>,
	touch = onTouch(),
): boolean {
	return e.key === 'Enter' && !e.shiftKey && !e.isComposing && !touch;
}
