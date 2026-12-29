/**
 * A chat log that stays readable while it grows (#291).
 *
 * The panel used to bottom-pin with `justify-end`, which is not a scroll
 * behaviour at all: it parks the content against the bottom edge and lets the
 * overflow spill past the *start* edge, where no browser will scroll. The
 * layout fix is `mt-auto` on the list inside a `min-h-0` scroll box; this
 * attachment supplies the rest. A reader at the bottom follows the newest
 * line. A reader anywhere else stays on the line they are at, whatever grows,
 * goes or is loaded above it: nobody mid-ride is moved because someone typed.
 */

/** A few pixels off the bottom still counts as being at the bottom. */
const AT_BOTTOM_PX = 32;

/** Lines whose place is remembered: the first may be the one that goes. */
const HELD = 4;

/** Attach to the scroll container; the messages carry `data-line`. */
export function stickToBottom(node: HTMLElement): () => void {
	let pinned = true;
	let top = 0;
	let held: { line: Element; at: number }[] = [];

	const atBottom = () =>
		node.scrollHeight - node.scrollTop - node.clientHeight <= AT_BOTTOM_PX;
	const toBottom = () => {
		node.scrollTop = node.scrollHeight;
		top = node.scrollTop;
	};
	/** Where a line stands in the box, as the reader sees it. */
	const placeOf = (line: Element) =>
		line.getBoundingClientRect().top - node.getBoundingClientRect().top;

	function hold() {
		const lines = node.querySelectorAll('[data-line]');
		const edge = node.getBoundingClientRect().top;
		// The first line that reaches into view, by halves: 500 of them stand
		// here, and this runs on every scroll.
		let from = 0;
		let to = lines.length;
		while (from < to) {
			const mid = (from + to) >> 1;
			if (lines[mid].getBoundingClientRect().bottom > edge) to = mid;
			else from = mid + 1;
		}
		held = [];
		for (const end = from + HELD; from < end && lines[from]; from++)
			held.push({ line: lines[from], at: placeOf(lines[from]) });
	}

	// Whether the reader is following, for the thread's "new messages" way
	// down. Only that: how many lines they missed is the thread's to count,
	// from its lines (#2703) — the DOM changing is not a message arriving.
	const tell = () =>
		node.dispatchEvent(
			new CustomEvent('wattroom-follow', { detail: { pinned } }),
		);

	// A log that no longer overflows has no reading position to protect.
	const keep = () => {
		if (!pinned && node.scrollHeight <= node.clientHeight) {
			pinned = true;
			tell();
		}
		if (pinned) return toBottom();
		// The same in every browser, so `overflow-anchor` is off: Safari holds
		// nothing itself, and Chrome lets go at the very top, which is where
		// earlier lines come in.
		const was = held.find(({ line }) => line.isConnected);
		const moved = was ? placeOf(was.line) - was.at : 0;
		if (Math.abs(moved) >= 1) node.scrollTop += moved;
		top = node.scrollTop;
		hold();
	};

	// The way down (#1765): the thread's "new messages" button.
	const onPin = () => {
		pinned = true;
		toBottom();
		tell();
	};
	const onScroll = () => {
		const was = pinned;
		// Only a scroll up lets go. This event comes a frame after the scroll,
		// and lines that landed in between leave a following log short of its
		// new end: read as "scrolled back", it stopped following for good.
		if (atBottom()) pinned = true;
		else if (node.scrollTop < top) pinned = false;
		top = node.scrollTop;
		if (!pinned) hold();
		if (was !== pinned) tell();
	};

	node.style.setProperty('overflow-anchor', 'none');
	toBottom();
	node.addEventListener('scroll', onScroll, { passive: true });
	node.addEventListener('wattroom-pin', onPin);

	// The content, not only the box: a new line, a reaction or an edit all
	// change it (#2686). A resize is reported after layout and before paint,
	// so the log is back in place in the same frame.
	const box = new ResizeObserver(keep);
	box.observe(node);
	for (const content of node.children) box.observe(content);
	// A full log takes a line off the top for each that comes in below. When
	// the two are as tall as each other no size changes, and every line between
	// them moves. Heard between frames, so a scroll whose event is still to
	// come is the reader's own and stands.
	const lines = new MutationObserver(() => {
		if (node.scrollTop === top) keep();
	});
	lines.observe(node, { childList: true, subtree: true });

	return () => {
		node.removeEventListener('scroll', onScroll);
		node.removeEventListener('wattroom-pin', onPin);
		box.disconnect();
		lines.disconnect();
	};
}
