import { describe, expect, it } from 'vitest';
import { noiseSays } from '#lib/channel/noise-says.ts';

const running = {
	noise: 'standard',
	noiseFault: '',
	noiseLoading: false,
	noiseRunning: true,
	removed: 24,
} as const;

describe('what noise cancellation says it is doing', () => {
	it('says how much quieter the room is, the way an ear hears it', () => {
		expect(noiseSays(running, true).text).toContain('5 times quieter');
		expect(noiseSays({ ...running, removed: 0 }, true).text).toContain('quiet');
	});

	it('never says it works when it does not', () => {
		for (const state of [
			{ ...running, noiseRunning: false, noiseFault: 'slow' },
			{ ...running, noiseRunning: false, noiseFault: 'load' },
			{ ...running, noiseRunning: false, noiseLoading: true },
			{ ...running, noise: 'off' },
			{ ...running, noiseRunning: false },
		] as const)
			expect(noiseSays(state, true).text).not.toContain('Working');
		expect(noiseSays(running, false).text).not.toContain('Working');
	});
});
