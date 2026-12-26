import { afterNavigate, snapshot, type AfterNavigate } from '$app/navigation';
import { page } from '$app/state';

/**
 * Where a page stands when it opens. The shell scrolls its page column
 * (`#page-body`), not the window, and Kit resets and restores the window
 * alone: a page opened wherever the last one had been left, and Back lost the
 * rider's place.
 */

/** How long Back waits for a page still drawing to be tall enough. */
const SETTLE_MS = 2000;

/** The rider moving the page themselves: what ends the wait for good. */
const RIDER_MOVES = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * Whether a finished navigation shows a new page, which opens at its top. Not
 * a change of the query or the state on the same page, nor one whose hash
 * found its element: Kit has scrolled to that already.
 */
export function opensAtTop(
	nav: Pick<AfterNavigate, 'type' | 'shallow' | 'from' | 'to'>,
	hashFound: boolean,
): boolean {
	if (nav.type === 'enter' || nav.type === 'popstate' || nav.shallow)
		return false;
	return !hashFound && nav.from?.url.pathname !== nav.to?.url.pathname;
}

/**
 * Scrolls `body` to `top`, and again as its content grows while it is too
 * short to get there. `done` is called once: on arrival, at the rider's first
 * own move, or after SETTLE_MS. Returns the way to give up early.
 */
export function holdPlace(
	body: HTMLElement,
	top: number,
	done: () => void,
): () => void {
	const arrived = () => {
		body.scrollTop = top;
		// A pixel's grace: the browser rounds to the screen's own pixels.
		return body.scrollTop >= top - 1;
	};
	if (arrived()) {
		done();
		return () => {};
	}
	const grow = new ResizeObserver(() => arrived() && end());
	// A page that swaps its loading state for its content swaps the elements.
	const swap = new MutationObserver(() => watch());
	const watch = () => {
		grow.disconnect();
		for (const content of body.children) grow.observe(content);
	};
	const timer = setTimeout(end, SETTLE_MS);
	function end() {
		clearTimeout(timer);
		grow.disconnect();
		swap.disconnect();
		for (const move of RIDER_MOVES)
			window.removeEventListener(move, end, { capture: true });
		done();
	}
	for (const move of RIDER_MOVES)
		window.addEventListener(move, end, { capture: true, passive: true });
	swap.observe(body, { childList: true });
	watch();
	return end;
}

/**
 * A new page opens at its top; Back, Forward and a reload return to where the
 * rider was on it. Called once, during the shell's init, and attached to the
 * element that scrolls.
 */
export function pageScroll(): (node: HTMLElement) => () => void {
	let body: HTMLElement | null = null;
	// The place asked for and not reached yet. A reload asks before the shell
	// has drawn its column, and a second Back must not store the short page's
	// place over it.
	let wanted: number | null = null;
	let giveUp = () => {};

	const forget = () => {
		giveUp();
		wanted = null;
	};
	const restore = (top: number) => {
		forget();
		wanted = top;
		if (body) giveUp = holdPlace(body, top, () => (wanted = null));
	};

	snapshot({
		id: 'page-scroll',
		// With the page it was measured on: at a second quick Back that is
		// still the page before, and its place is not the skipped entry's.
		capture: () => ({
			path: page.url.pathname,
			top: wanted ?? body?.scrollTop ?? 0,
		}),
		restore: ({ path, top }) => restore(path === page.url.pathname ? top : 0),
	});
	afterNavigate((nav) => {
		const hash = nav.to?.url.hash.slice(1);
		if (!opensAtTop(nav, !!hash && !!document.getElementById(hash))) return;
		forget();
		if (body) body.scrollTop = 0;
	});

	return (node) => {
		body = node;
		if (wanted !== null) restore(wanted);
		return () => {
			forget();
			body = null;
		};
	};
}
