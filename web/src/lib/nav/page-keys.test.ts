// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pageKeys } from './page-keys.ts';

describe('pageKeys', () => {
	let body: HTMLElement;
	let busy = false;
	let off = () => {};
	const size = (content: number) =>
		Object.defineProperty(body, 'scrollHeight', {
			value: content,
			configurable: true,
		});
	const press = (key: string, over: KeyboardEventInit = {}) => {
		const event = new KeyboardEvent('keydown', {
			key,
			bubbles: true,
			cancelable: true,
			...over,
		});
		(document.activeElement ?? document.body).dispatchEvent(event);
		return event.defaultPrevented;
	};

	beforeEach(() => {
		busy = false;
		document.body.innerHTML = '<div></div><button></button>';
		body = document.body.firstElementChild as HTMLElement;
		Object.defineProperty(body, 'clientHeight', { value: 800 });
		size(5000);
		body.scrollTop = 1000;
		off = pageKeys(() => busy)(body);
	});
	afterEach(() => off());

	it('turns a page up or down, and goes to either end', () => {
		press('PageDown');
		expect(body.scrollTop).toBe(1700);
		press('PageUp');
		press('PageUp');
		expect(body.scrollTop).toBe(300);
		press('End');
		expect(body.scrollTop).toBeGreaterThanOrEqual(4200);
		press('Home');
		expect(body.scrollTop).toBe(0);
	});
	it('leaves every other key, and any with a modifier', () => {
		for (const key of [' ', 'ArrowDown', 'ArrowUp', 'j'])
			expect(press(key)).toBe(false);
		expect(press('Home', { altKey: true })).toBe(false);
		expect(press('End', { shiftKey: true })).toBe(false);
		expect(body.scrollTop).toBe(1000);
	});
	it('stays out of a ride and of a dialog', () => {
		busy = true;
		expect(press('PageDown')).toBe(false);
		expect(body.scrollTop).toBe(1000);
	});
	it('leaves a key to the control that has the focus', () => {
		document.querySelector('button')!.focus();
		expect(press('End')).toBe(false);
		expect(body.scrollTop).toBe(1000);
	});
	it('yields to a page that took the key, though it listens later', () => {
		const take = (event: Event) => event.preventDefault();
		window.addEventListener('keydown', take);
		press('PageDown');
		window.removeEventListener('keydown', take);
		expect(body.scrollTop).toBe(1000);
	});
	it('does nothing on a page with nothing to scroll', () => {
		size(800);
		expect(press('PageDown')).toBe(false);
	});
});
