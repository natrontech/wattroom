// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTalkMeter } from '#lib/channel/mic-level.ts';
import { envelope, GATE_SHUT, gateStep } from '#lib/channel/gate.ts';
import { SPEAKING_AT, SPEAKING_HOLD_MS } from '#lib/channel/speaking.ts';

const RATE = 48_000;
const QUANTUM = 128;
const QUANTUM_MS = (QUANTUM / RATE) * 1000;

interface Processor {
	port: { postMessage(data: unknown): void };
	process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}

/**
 * The worklet module run the way a browser runs it: its source evaluated in a
 * scope with `AudioWorkletProcessor`, `registerProcessor` and `sampleRate`,
 * and each node built from the processor it names, with the options it was
 * given. What crosses the port is what the main thread would receive.
 */
function audioThread() {
	const registered = new Map<
		string,
		new (options?: { processorOptions?: unknown }) => Processor
	>();
	let module: Blob | undefined;
	vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
		module = blob as Blob;
		return 'blob:mic-level';
	});
	vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

	class AudioWorkletProcessor {
		port = { postMessage(_: unknown) {}, onmessage: null };
	}
	const posted: unknown[] = [];
	class Node {
		port = {
			onmessage: null as null | ((event: { data: unknown }) => void),
			postMessage() {},
		};
		processor: Processor;
		constructor(
			_ctx: unknown,
			name: string,
			options?: { processorOptions?: unknown },
		) {
			const Made = registered.get(name);
			if (!Made) throw new Error(`no processor ${name}`);
			this.processor = new Made(options);
			this.processor.port.postMessage = (data) => {
				posted.push(data);
				this.port.onmessage?.({ data });
			};
		}
		connect() {}
		disconnect() {}
	}
	vi.stubGlobal('AudioWorkletNode', Node);

	const ctx = {
		sampleRate: RATE,
		audioWorklet: {
			async addModule() {
				const source = await module!.text();
				new Function(
					'AudioWorkletProcessor',
					'registerProcessor',
					'sampleRate',
					source,
				)(
					AudioWorkletProcessor,
					(name: string, made: never) => registered.set(name, made),
					RATE,
				);
			},
		},
	} as unknown as AudioContext;
	return { ctx, posted };
}

/** `ms` of a voice at `level` RMS, one render quantum at a time. */
function feed(node: Processor, level: number, ms: number) {
	const input = new Float32Array(QUANTUM).fill(level);
	for (let t = 0; t < ms; t += QUANTUM_MS)
		node.process([[input]], [[new Float32Array(QUANTUM)]]);
}

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('a remote voice’s meter (PERF-08)', () => {
	it('tells the main thread when the voice starts and stops, and nothing else', async () => {
		const { ctx, posted } = audioThread();
		const heard: boolean[] = [];
		const meter = await createTalkMeter(
			ctx,
			{ connect() {} } as unknown as AudioNode,
			(open) => heard.push(open),
		);
		expect(meter.kind).toBe('worklet');
		const node = (meter.out as unknown as { processor: Processor }).processor;

		feed(node, SPEAKING_AT / 10, 500);
		feed(node, SPEAKING_AT * 4, 2000);
		feed(node, 0, 1000);
		// Three and a half seconds used to be 175 levels.
		expect(posted).toEqual([true, false]);
		expect(heard).toEqual([true, false]);
	});

	// The ring has to light no later than it did when the main thread judged a
	// level posted every 20 ms: here, on the very quantum the envelope crosses.
	it('lights on the quantum the voice crosses the mark, and goes out a hold after it falls', async () => {
		const { ctx } = audioThread();
		const flips: { open: boolean; at: number }[] = [];
		let at = 0;
		const meter = await createTalkMeter(
			ctx,
			{ connect() {} } as unknown as AudioNode,
			(open) => flips.push({ open, at }),
		);
		const node = (meter.out as unknown as { processor: Processor }).processor;

		// The same voice through the main thread's rule, every quantum.
		let env = 0;
		let gate = GATE_SHUT;
		const expected: { open: boolean; at: number }[] = [];
		const quantum = (level: number) => {
			at += QUANTUM_MS;
			env = envelope(env, level, QUANTUM_MS);
			const next = gateStep(gate, env, SPEAKING_AT, at, SPEAKING_HOLD_MS);
			if (next.open !== gate.open) expected.push({ open: next.open, at });
			gate = next;
			node.process(
				[[new Float32Array(QUANTUM).fill(level)]],
				[[new Float32Array(QUANTUM)]],
			);
		};
		for (let t = 0; t < 300; t += QUANTUM_MS) quantum(SPEAKING_AT / 10);
		for (let t = 0; t < 600; t += QUANTUM_MS) quantum(SPEAKING_AT * 2);
		for (let t = 0; t < 800; t += QUANTUM_MS) quantum(0);

		expect(expected.map((f) => f.open)).toEqual([true, false]);
		expect(flips).toHaveLength(2);
		flips.forEach((flip, i) => {
			expect(flip.open).toBe(expected[i].open);
			expect(flip.at).toBeCloseTo(expected[i].at, 6);
		});
	});
});
