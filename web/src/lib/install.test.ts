import { describe, expect, it } from 'vitest';
import { installWay } from './install.svelte';

describe('installWay', () => {
	it('offers nothing to the installed app itself', () => {
		expect(installWay({ standalone: true, prompt: true, ios: true })).toBe(
			null,
		);
	});

	it("takes the browser's prompt where there is one", () => {
		expect(installWay({ standalone: false, prompt: true, ios: false })).toBe(
			'prompt',
		);
	});

	it("names Safari's Share sheet on an iPhone, which has no prompt", () => {
		expect(installWay({ standalone: false, prompt: false, ios: true })).toBe(
			'ios',
		);
	});

	it('offers nothing where the browser cannot install', () => {
		expect(installWay({ standalone: false, prompt: false, ios: false })).toBe(
			null,
		);
	});
});
