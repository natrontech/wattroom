import { afterEach, describe, expect, it, vi } from 'vitest';

/** An element as an iPhone has it: `volume` reads 1 whatever is written. */
function deafElement() {
	const el = {
		muted: false,
		pause: vi.fn(),
		load: vi.fn(),
		removeAttribute: vi.fn(),
	};
	Object.defineProperty(el, 'volume', { get: () => 1, set: () => {} });
	return el as unknown as HTMLMediaElement;
}

function stubAudio(state: 'running' | 'suspended') {
	const gain = {
		gain: { value: 1, setTargetAtTime: vi.fn() },
		connect: vi.fn(),
		disconnect: vi.fn(),
		context: { currentTime: 0 },
	};
	const source = { connect: vi.fn(() => gain), disconnect: vi.fn() };
	const ctx = {
		state,
		currentTime: 0,
		destination: {},
		heard: undefined as (() => void) | undefined,
		addEventListener: (_: string, fn: () => void) => (ctx.heard = fn),
		resume: vi.fn(() => Promise.resolve()),
		createMediaElementSource: vi.fn(() => source),
		createGain: vi.fn(() => gain),
	};
	vi.stubGlobal(
		'AudioContext',
		vi.fn(function () {
			return ctx;
		}),
	);
	vi.stubGlobal('window', { addEventListener: vi.fn() });
	return { ctx, gain, source };
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetModules();
});

describe('setLevel', () => {
	it('writes volume where the browser takes it, and builds no graph', async () => {
		const { ctx } = stubAudio('running');
		const { setLevel } = await import('#lib/sound/media-level.ts');
		const el = { volume: 1, muted: false } as HTMLMediaElement;
		setLevel(el, 0.3);
		expect(el.volume).toBe(0.3);
		expect(ctx.createMediaElementSource).not.toHaveBeenCalled();
	});

	it('plays through a gain where volume is ignored', async () => {
		const { gain, ctx } = stubAudio('running');
		const { setLevel } = await import('#lib/sound/media-level.ts');
		const el = deafElement();
		setLevel(el, 0.3);
		expect(gain.gain.value).toBe(0.3);
		setLevel(el, 0.6);
		expect(ctx.createMediaElementSource).toHaveBeenCalledTimes(1);
		expect(gain.gain.setTargetAtTime).toHaveBeenCalledWith(0.6, 0, 0.02);
	});

	it('leaves the element playing until the context runs, then takes it over', async () => {
		const { ctx, gain } = stubAudio('suspended');
		const { setLevel } = await import('#lib/sound/media-level.ts');
		const el = deafElement();
		setLevel(el, 0.4);
		expect(ctx.createMediaElementSource).not.toHaveBeenCalled();
		expect(ctx.resume).toHaveBeenCalled();
		ctx.state = 'running';
		ctx.heard?.();
		expect(gain.gain.value).toBe(0.4);
	});

	it('mutes at zero, and stops an element that leaves', async () => {
		stubAudio('running');
		const { setLevel, release } = await import('#lib/sound/media-level.ts');
		const el = deafElement();
		setLevel(el, 0);
		expect(el.muted).toBe(true);
		setLevel(el, 0.5);
		expect(el.muted).toBe(false);
		release(el);
		expect(el.pause).toHaveBeenCalled();
	});
});
