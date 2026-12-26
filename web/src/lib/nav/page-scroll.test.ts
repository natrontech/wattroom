// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/navigation', () => ({
	afterNavigate: vi.fn(),
	snapshot: vi.fn(),
}));
vi.mock('$app/state', () => ({ page: {} }));

import { holdPlace, opensAtTop } from './page-scroll.ts';

type Nav = Parameters<typeof opensAtTop>[0];
const nav = (from: string, to: string, over: Partial<Nav> = {}) =>
	({
		type: 'link',
		shallow: false,
		from: { url: new URL(from, 'http://x') },
		to: { url: new URL(to, 'http://x') },
		...over,
	}) as Nav;

describe('opensAtTop', () => {
	it('is a page at another path, by a link or by the app', () => {
		expect(opensAtTop(nav('/history', '/workouts'), false)).toBe(true);
		expect(opensAtTop(nav('/crew/a', '/crew/b'), false)).toBe(true);
		expect(
			opensAtTop(nav('/history', '/workouts', { type: 'goto' }), false),
		).toBe(true);
	});
	it('is not another query or another state of the same page', () => {
		expect(opensAtTop(nav('/history', '/history?view=year'), false)).toBe(
			false,
		);
		expect(
			opensAtTop(nav('/ride', '/ride/setup', { shallow: true }), false),
		).toBe(false);
	});
	it('leaves Back, Forward and the first load to the place that was kept', () => {
		expect(opensAtTop(nav('/a', '/b', { type: 'popstate' }), false)).toBe(
			false,
		);
		expect(
			opensAtTop(nav('/a', '/b', { type: 'enter', from: null }), false),
		).toBe(false);
	});
	it('leaves a hash that found its element, and only that one', () => {
		expect(opensAtTop(nav('/history', '/home#sessions'), true)).toBe(false);
		expect(opensAtTop(nav('/history', '/home#crews'), false)).toBe(true);
	});
});

// happy-dom lays nothing out, so the scroll box is modelled by hand, as in
// chat/stick-to-bottom.test.ts.
describe('holdPlace', () => {
	let resize = () => {};
	const BOX = 100;
	let content = 0;
	let body: HTMLElement;

	beforeEach(() => {
		vi.useFakeTimers();
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(private cb: () => void) {
					resize = cb;
				}
				observe() {
					resize = this.cb;
				}
				disconnect() {
					resize = () => {};
				}
			},
		);
		body = document.createElement('div');
		body.append(document.createElement('main'));
		let top = 0;
		Object.defineProperty(body, 'scrollTop', {
			get: () => top,
			set: (to: number) =>
				(top = Math.max(0, Math.min(to, Math.max(0, content - BOX)))),
		});
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});
	const grow = (to: number) => {
		content = to;
		resize();
	};

	it('is there at once on a page tall enough', () => {
		content = 1000;
		const done = vi.fn();
		holdPlace(body, 600, done);
		expect(body.scrollTop).toBe(600);
		expect(done).toHaveBeenCalledOnce();
	});
	it('follows a page still drawing, then lets go', () => {
		content = 150;
		const done = vi.fn();
		holdPlace(body, 600, done);
		grow(400);
		expect(body.scrollTop).toBe(300);
		expect(done).not.toHaveBeenCalled();
		grow(1000);
		expect(body.scrollTop).toBe(600);
		expect(done).toHaveBeenCalledOnce();
		body.scrollTop = 20;
		grow(2000);
		expect(body.scrollTop).toBe(20);
	});
	it.each(['wheel', 'touchstart', 'pointerdown', 'keydown'])(
		'never moves the page again once the rider did (%s)',
		(move) => {
			content = 150;
			const done = vi.fn();
			holdPlace(body, 600, done);
			window.dispatchEvent(new Event(move));
			body.scrollTop = 10;
			grow(1000);
			expect(body.scrollTop).toBe(10);
			expect(done).toHaveBeenCalledOnce();
		},
	);
	it('gives up on a page that stays short', () => {
		content = 150;
		const done = vi.fn();
		holdPlace(body, 600, done);
		vi.advanceTimersByTime(2000);
		expect(done).toHaveBeenCalledOnce();
		grow(1000);
		expect(body.scrollTop).toBe(50);
	});
});
