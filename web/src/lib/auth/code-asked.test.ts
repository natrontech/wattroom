import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { codeAsked, forgetCodeAsked, rememberCodeAsked } from './code-asked.ts';

const data = new Map<string, string>();

beforeEach(() => {
	data.clear();
	vi.useFakeTimers();
	vi.stubGlobal('sessionStorage', {
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => void data.set(k, v),
		removeItem: (k: string) => void data.delete(k),
	});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('the address a code was asked for', () => {
	it('is kept as long as the code lives, and no longer', () => {
		expect(codeAsked()).toBeNull();
		rememberCodeAsked('rider@example.test');
		vi.advanceTimersByTime(30 * 60_000 - 1);
		expect(codeAsked()).toBe('rider@example.test');
		vi.advanceTimersByTime(1);
		expect(codeAsked()).toBeNull();
	});

	it('is gone once forgotten', () => {
		rememberCodeAsked('rider@example.test');
		forgetCodeAsked();
		expect(codeAsked()).toBeNull();
	});

	it('is nothing when the entry is not ours or storage refuses', () => {
		for (const junk of [
			'{',
			'"x"',
			'{"address":7,"at":0}',
			'{"address":"a"}',
		]) {
			data.set('wattroom.signin.asked', junk);
			expect(codeAsked()).toBeNull();
		}
		vi.stubGlobal('sessionStorage', undefined);
		expect(() => rememberCodeAsked('rider@example.test')).not.toThrow();
		expect(() => forgetCodeAsked()).not.toThrow();
		expect(codeAsked()).toBeNull();
	});
});
