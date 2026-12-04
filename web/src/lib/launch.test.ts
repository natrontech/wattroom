import { describe, expect, it } from 'vitest';
import { launchPath } from './launch';

const here = { origin: 'https://wattroom.ch', path: '/crew/a' };

describe('launchPath', () => {
	it('takes a shortcut into the open window as an in-app path', () => {
		expect(launchPath('https://wattroom.ch/messages', here)).toBe('/messages');
		expect(launchPath('https://wattroom.ch/ride?alone', here)).toBe(
			'/ride?alone',
		);
	});

	it('leaves the page alone when the launch is the page already open', () => {
		// The cold launch queues its own address: navigating to it again
		// would only re-run the page's loads.
		expect(launchPath('https://wattroom.ch/crew/a', here)).toBeNull();
	});

	it('never follows a launch off the origin', () => {
		expect(launchPath('https://evil.example/messages', here)).toBeNull();
		expect(launchPath('not a url', here)).toBeNull();
		expect(launchPath(undefined, here)).toBeNull();
	});
});
