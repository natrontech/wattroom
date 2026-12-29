/**
 * Page Up, Page Down, Home and End for the shell's page column. The browser
 * sends them to whatever has the focus, and after a navigation that is the
 * body, which never scrolls: they did nothing until the rider clicked into the
 * page. Not Space or the arrows: rides, talk and the lounge's games use those.
 */

/** The share of the page one press turns, as browsers do: the rest overlaps. */
const PAGE = 0.875;

/** Where a key scrolls `body` to, or null when it is not one of the four. */
export function scrollFor(
	key: string,
	body: Pick<HTMLElement, 'scrollTop' | 'clientHeight' | 'scrollHeight'>,
): number | null {
	switch (key) {
		case 'PageUp':
			return Math.max(0, body.scrollTop - body.clientHeight * PAGE);
		case 'PageDown':
			return body.scrollTop + body.clientHeight * PAGE;
		case 'Home':
			return 0;
		case 'End':
			return body.scrollHeight;
	}
	return null;
}

/**
 * Attached to the element that scrolls. `busy` is a ride under way, which
 * shifts on Page Up and Page Down (ride/keys.ts), or a dialog over the page.
 */
export function pageKeys(
	busy: () => boolean,
): (body: HTMLElement) => () => void {
	return (body) => {
		const down = (event: KeyboardEvent) => {
			if (event.defaultPrevented || busy()) return;
			if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
				return;
			if (document.activeElement !== document.body) return;
			// A page with its own scroller, a thread or the lounge, has none here.
			if (body.scrollHeight <= body.clientHeight) return;
			const to = scrollFor(event.key, body);
			if (to === null) return;
			event.preventDefault();
			body.scrollTop = to;
		};
		// Put last at every press: the shell listens before any page does, and
		// a page that takes the key says so with preventDefault.
		const last = () => {
			window.removeEventListener('keydown', down);
			window.addEventListener('keydown', down);
		};
		window.addEventListener('keydown', last, { capture: true });
		return () => {
			window.removeEventListener('keydown', last, { capture: true });
			window.removeEventListener('keydown', down);
		};
	};
}
