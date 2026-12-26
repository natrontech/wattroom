// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/device.svelte.ts', () => ({ device: { coarse: false } }));
vi.mock('#lib/sound/cue-graph.ts', () => ({ makeCeiling: () => ({}) }));

const node = () => ({ gain: { value: 1 }, connect() {}, disconnect() {} });
let ctx: FakeContext;

class FakeContext {
	state = 'running';
	resume = vi.fn(async () => {});
	destination = {};
	sinks: string[] = [];
	constructor() {
		ctx = this;
	}
	async setSinkId(id: string) {
		this.sinks.push(id);
	}
	createGain = node;
	createMediaStreamSource = node;
}

// Whether speakers can be picked is read off the prototype as the module loads.
vi.stubGlobal('AudioContext', FakeContext);
const { createRiderOutput } = await import('./av-output');

function voice() {
	const sinks: string[] = [];
	const el = {
		srcObject: {},
		volume: 1,
		muted: false,
		setSinkId: async (id: string) => void sinks.push(id),
	};
	return { el: el as unknown as HTMLAudioElement, sinks };
}

describe('the call’s speakers', () => {
	let picked = '';
	beforeEach(() => {
		picked = '';
	});

	it('goes back to the system’s speakers when the rider picks them', () => {
		const output = createRiderOutput(() => picked);
		const ana = voice();
		output.route('ana', ana.el);
		expect(ana.sinks).toEqual([]);

		picked = 'headset';
		output.applySink();
		picked = '';
		output.applySink();
		expect(ana.sinks).toEqual(['headset', '']);
		expect(ctx.sinks).toEqual(['headset', '']);
	});

	it('asks a graph the phone interrupted to run again', () => {
		const output = createRiderOutput(() => picked);
		output.route('ana', voice().el);
		ctx.state = 'interrupted';
		expect(output.resume()).toBe(false);
		expect(ctx.resume).toHaveBeenCalledOnce();
	});
});
