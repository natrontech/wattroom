/**
 * Noise cancellation: DeepFilterNet3 on the rider's own machine, in front of
 * the gate (docs/RESEARCH.md §22).
 *
 * A gate only chooses between the room and silence, and it reads a level: a
 * fan, a drivetrain and heavy breathing all sit in the voice's band, close to
 * the mic, so on a noisy bike the gate stayed open and the call heard all of
 * it. This takes them out from under the voice as well, and the gate then
 * reads a signal with nothing left in it but the rider.
 *
 * Its Wasm and model are 23 MB (12 MB on the wire, once, cached for good), so
 * they load on the first open mic and never with the page. Its own pause gate
 * stays off: `voice-dsp.ts` is the gate.
 *
 * It runs without a limit of its own, and `voice-dsp.ts` puts the rider's
 * share of the mic back (`NOISE_DB`): the package takes its limit only when it
 * is made, and making another holds the audio for a quarter of a second. The
 * sum is the same one, as long as both arrive together (`DENOISE_DELAY`).
 */

export interface Denoiser {
	node: AudioNode;
	dispose(): void;
}

export async function createDenoiser(
	ctx: AudioContext,
	/** It stopped by itself: the audio thread could not keep up (70 % of real
	 *  time, for 4 s), or the model failed and passes the mic through as it is. */
	stopped: (why: 'slow' | 'load') => void,
): Promise<Denoiser> {
	const { createDeepFilterNetAudioWorklet } =
		await import('@workadventure/noise-suppression/deepfilternet');
	const worklet = await createDeepFilterNetAudioWorklet(ctx, {
		speechAttenuationDb: 100,
		pauseAttenuationDb: 0,
		onOverload: () => stopped('slow'),
	});
	await worklet.ready;
	worklet.node.port.addEventListener('message', (event) => {
		if (event.data.type === 'error') stopped('load');
	});
	return worklet;
}
