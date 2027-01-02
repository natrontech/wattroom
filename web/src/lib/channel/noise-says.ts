import type { NoiseStrength } from '#lib/channel/gate.ts';

/** The strengths as the sound settings offer them (SPEC). */
export const NOISE_CHOICES: readonly { value: NoiseStrength; label: string }[] =
	[
		{ value: 'off', label: 'Off' },
		{ value: 'light', label: 'Light' },
		{ value: 'standard', label: 'Standard' },
		{ value: 'strong', label: 'Strong' },
	];

const DOES: Record<NoiseStrength, string> = {
	off: 'The crew hears your room as it is.',
	light: 'Keeps the most of your voice, and some of your fan.',
	standard:
		'Takes out your fan, drivetrain and breathing, and keeps your voice.',
	strong:
		'Takes out nearly everything. A quiet or distant voice can lose words.',
};

const FAULTS = {
	load: 'It did not load, so the crew hears your room. Check your connection, then pick it again.',
	slow: 'This computer is too busy for it, so the crew hears your room. Close other tabs, then pick it again.',
	browser: 'This browser cannot run it, so the crew hears your room.',
};

/**
 * What noise cancellation is doing right now, in a sentence: a filter that
 * says nothing reads the same whether it works, failed or never loaded. The
 * number is how loud the room sounds to an ear, which halves every 10 dB.
 */
export function noiseSays(
	chain: {
		readonly noise: NoiseStrength;
		readonly noiseFault: '' | keyof typeof FAULTS;
		readonly noiseLoading: boolean;
		readonly noiseRunning: boolean;
		readonly removed: number | null;
	},
	metering: boolean,
): { text: string; fault: boolean } {
	const say = (text: string, fault = false) => ({ text, fault });
	if (chain.noise === 'off') return say(DOES.off);
	if (chain.noiseFault) return say(FAULTS[chain.noiseFault], true);
	if (chain.noiseLoading)
		return say('Loading. Your mic works without it until then.');
	if (!metering || !chain.noiseRunning) return say(DOES[chain.noise]);
	if (chain.removed === null) return say('Working. Listening to your room.');
	const times = Math.round(2 ** (chain.removed / 10));
	return times < 2
		? say('Working. Your room is quiet, so there is little to take out.')
		: say(`Working. Your room sounds ${times} times quieter to the crew.`);
}
