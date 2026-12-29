// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { stickToBottom } from '#lib/chat/stick-to-bottom.ts';

// happy-dom lays nothing out, so the scroll box is modelled by hand: the test
// says how tall the content is, and scrollTop clamps and fires `scroll` the way
// a real element does.

/** Stand-in for the browser's observer, so a resize can be driven. */
let resize: () => void = () => {};
let watched: Element[] = [];
class FakeResizeObserver {
	constructor(private cb: () => void) {
		watched = [];
		resize = () => this.cb();
	}
	observe(target: Element) {
		watched.push(target);
	}
	disconnect() {
		resize = () => {};
	}
}
vi.stubGlobal('ResizeObserver', FakeResizeObserver);

const BOX = 100;

function log(content: number) {
	const node = document.createElement('div');
	let top = 0;
	const box = { content };
	Object.defineProperty(node, 'clientHeight', { get: () => BOX });
	Object.defineProperty(node, 'scrollHeight', { get: () => box.content });
	Object.defineProperty(node, 'scrollTop', {
		get: () => top,
		set: (value: number) => {
			top = Math.max(0, Math.min(value, Math.max(0, box.content - BOX)));
			node.dispatchEvent(new Event('scroll'));
		},
	});
	return { node, box };
}

/** One more line arrives: the content grows, and its observer hears it. */
function say(node: HTMLElement, box: { content: number }, px = 20) {
	box.content += px;
	node.appendChild(document.createElement('p'));
	resize();
}

/** What the log tells the thread about following, in order. */
function heard(node: HTMLElement): boolean[] {
	const told: boolean[] = [];
	node.addEventListener('wattroom-follow', (event) =>
		told.push((event as CustomEvent<{ pinned: boolean }>).detail.pinned),
	);
	return told;
}

describe('stickToBottom (#291)', () => {
	it('opens on the newest line', () => {
		const { node } = log(400);
		stickToBottom(node);
		expect(node.scrollTop).toBe(300);
	});

	it('follows a new line for a reader at the bottom', () => {
		const { node, box } = log(400);
		stickToBottom(node);
		say(node, box);
		expect(node.scrollTop).toBe(320);
	});

	it('leaves a reader who scrolled back where they are', () => {
		const { node, box } = log(400);
		stickToBottom(node);
		node.scrollTop = 0;
		say(node, box);
		expect(node.scrollTop).toBe(0);
	});

	it('counts a few pixels off the bottom as the bottom', () => {
		const { node, box } = log(400);
		stickToBottom(node);
		node.scrollTop = 290;
		say(node, box);
		expect(node.scrollTop).toBe(320);
	});

	it('re-arms once the reader scrolls back down', () => {
		const { node, box } = log(400);
		stickToBottom(node);
		node.scrollTop = 0;
		say(node, box);
		node.scrollTop = box.content;
		say(node, box);
		expect(node.scrollTop).toBe(340);
	});

	it('watches the content, which grows after its line lands (#2686)', () => {
		// A picture decoding or a link's card arriving resizes the content, not
		// the box — only an observer on the content hears it before the frame
		// is painted.
		const { node, box } = log(400);
		const content = node.appendChild(document.createElement('div'));
		stickToBottom(node);
		expect(watched).toContain(content);
		box.content = 500;
		resize();
		expect(node.scrollTop).toBe(400);
	});

	it('keeps the newest line in view when the panel is resized', () => {
		const { node, box } = log(400);
		stickToBottom(node);
		box.content = 600;
		resize();
		expect(node.scrollTop).toBe(500);
	});

	it('tells the thread when the reader leaves the bottom and comes back', () => {
		// Only that: how many lines they missed is counted from the lines
		// (#2703), never from the DOM changing behind them.
		const { node, box } = log(400);
		stickToBottom(node);
		const told = heard(node);
		node.scrollTop = 0;
		say(node, box);
		node.scrollTop = box.content;
		expect(told).toEqual([false, true]);
	});

	it('re-arms a reader whose log stopped overflowing, and says so', () => {
		// Switching DM peers empties the thread without remounting it: the
		// thread must hear that its reader is following again, or it keeps
		// offering the old peer's "new messages".
		const { node, box } = log(400);
		stickToBottom(node);
		node.scrollTop = 0;
		const told = heard(node);
		box.content = 50;
		resize();
		expect(told).toEqual([true]);
		say(node, box, 400);
		expect(node.scrollTop).toBe(350);
	});

	it('stops following once detached', () => {
		const { node, box } = log(400);
		stickToBottom(node)();
		node.scrollTop = 0;
		say(node, box);
		expect(node.scrollTop).toBe(0);
	});

	it('keeps following when its own scroll event comes in late', () => {
		// The browser tells of a scroll a frame later. A picture that landed in
		// between left the log short of its new end, and that read as "the
		// reader scrolled back": it stopped following for good.
		const { node, box } = log(400);
		stickToBottom(node);
		box.content = 600;
		node.dispatchEvent(new Event('scroll'));
		resize();
		expect(node.scrollTop).toBe(500);
	});

	describe('for a reader in the middle', () => {
		/** Ten lines of `heights`, laid out in the modelled box. */
		function lines() {
			const { node, box } = log(0);
			const heights = new Map<Element, number>();
			const total = () => [...heights.values()].reduce((a, b) => a + b, 0);
			const topOf = (line: Element) => {
				let y = 0;
				for (const other of node.children) {
					if (other === line) return y;
					y += heights.get(other) ?? 0;
				}
				return y;
			};
			const add = (height: number, first = false) => {
				const line = document.createElement('p');
				line.dataset.line = '';
				line.getBoundingClientRect = () => {
					const top = topOf(line) - node.scrollTop;
					return { top, bottom: top + (heights.get(line) ?? 0) } as DOMRect;
				};
				heights.set(line, height);
				if (first) node.prepend(line);
				else node.append(line);
				box.content = total();
				return line;
			};
			const set = (line: Element, height: number) => {
				heights.set(line, height);
				box.content = total();
			};
			const drop = (line: Element) => {
				heights.delete(line);
				line.remove();
				box.content = total();
			};
			node.getBoundingClientRect = () => ({ top: 0, bottom: BOX }) as DOMRect;
			document.body.replaceChildren(node);
			const all = Array.from({ length: 10 }, () => add(50));
			stickToBottom(node);
			node.scrollTop = 210; // ten pixels into the fifth line
			const placeOf = (line: Element) => line.getBoundingClientRect().top;
			return { node, all, add, set, drop, placeOf };
		}

		it('holds the line being read when one above it grows', () => {
			const { all, set, placeOf } = lines();
			const was = placeOf(all[4]);
			set(all[1], 180);
			resize();
			expect(placeOf(all[4])).toBe(was);
		});

		it('holds it while the earlier lines come in, at the very top too', () => {
			const { node, all, add, placeOf } = lines();
			node.scrollTop = 0;
			for (let i = 0; i < 5; i++) add(40, true);
			resize();
			expect(placeOf(all[0])).toBe(0);
		});

		it('holds the next line when the one being read is taken away', () => {
			const { all, drop, placeOf } = lines();
			const was = placeOf(all[5]);
			drop(all[4]);
			resize();
			expect(placeOf(all[5])).toBe(was);
		});

		it('holds it when a line goes above and one as tall comes in below', async () => {
			// The size of the content is the same: only the lines say it moved.
			const { all, add, drop, placeOf } = lines();
			const was = placeOf(all[4]);
			drop(all[0]);
			add(50);
			await new Promise((r) => setTimeout(r, 0));
			expect(placeOf(all[4])).toBe(was);
		});

		it('leaves a scroll alone that nobody has told it of yet', async () => {
			const { node, all, set } = lines();
			node.addEventListener('scroll', (e) => e.stopImmediatePropagation(), {
				capture: true,
			});
			node.scrollTop = 120;
			all[8].append(document.createElement('b')); // a card fills in
			set(all[8], 50);
			await new Promise((r) => setTimeout(r, 0));
			expect(node.scrollTop).toBe(120);
		});

		it('does not move for a line that comes in below', () => {
			const { node, add } = lines();
			add(50);
			resize();
			expect(node.scrollTop).toBe(210);
		});
	});
});
