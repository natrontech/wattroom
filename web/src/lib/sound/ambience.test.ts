// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Biome } from '#lib/world/biome.ts';
import { DUCK_DEFAULT } from '#lib/sound/ducking.ts';
import {
	AMBIENCE,
	bedLevels,
	brookAt,
	busLevel,
	fromDb,
	fullOf,
	type Heard,
	type Roof,
} from '#lib/sound/ambience.ts';
import { bellOf, bufferOf, makerOf } from '#lib/sound/ambience-graph.ts';
import { prng } from '#lib/world/rand.ts';

const kmh = (v: number) => v / 3.6;

describe('the beds (#3186)', () => {
	it('keeps the wind silent standing and full from 50 km/h', () => {
		const top = fullOf('wind');
		expect(bedLevels(0).wind).toBe(0);
		expect(bedLevels(kmh(25)).wind).toBeCloseTo(top / 4);
		expect(bedLevels(kmh(50)).wind).toBeCloseTo(top);
		expect(bedLevels(kmh(80)).wind).toBeCloseTo(top);
	});

	it('hears nothing but the wind on an open road', () => {
		const { wind, ...rest } = bedLevels(kmh(30));
		expect(wind).toBeGreaterThan(0);
		expect(Object.values(rest).every((v) => v === 0)).toBe(true);
	});

	it('shuts the water and the rain out in a tunnel, and lets half the rain into a gallery', () => {
		const under = (roof: Roof) => bedLevels(0, { roof, rain: true, brook: 1 });
		const tunnel = under('tunnel');
		expect([tunnel.stream, tunnel.rain]).toEqual([0, 0]);
		expect(tunnel.tunnel).toBeCloseTo(fullOf('tunnel'));
		const gallery = under('gallery');
		expect(gallery.stream).toBeCloseTo(fullOf('stream'));
		expect(gallery.rain).toBeCloseTo(under(null).rain / 2);
		expect(gallery.rain).toBeGreaterThan(0);
		expect(gallery.tunnel).toBeLessThan(tunnel.tunnel);
		expect(under(null).tunnel).toBe(0);
	});

	it('hears a crowd grow towards its line, and nothing of one far off', () => {
		const at = (crowdM: number) => bedLevels(0, { crowdM }).crowd;
		expect(at(AMBIENCE.crowdM)).toBe(0);
		expect(at(Infinity)).toBe(0);
		expect(at(30)).toBeGreaterThan(at(60));
		expect(at(0)).toBeCloseTo(fullOf('crowd'));
	});

	it('hears running water by how near it is and how it falls, and a lake not at all', () => {
		// Two cross-sections of a brook along z = 0: level water, then a fall at x = 100.
		const outline: [number, number][] = [
			[0, 0],
			[100, 0],
			[100, 1],
			[0, 1],
		];
		const run = { levels: [9, 8], foam: [0, 1], roofed: [false, false] };
		const brook = [{ level: 9, outline, run }];
		expect(brookAt(brook, 100, 0)).toBe(1);
		expect(brookAt(brook, 100, 17)).toBeCloseTo(0.5);
		expect(brookAt(brook, 0, 0)).toBeCloseTo(0.35);
		expect(brookAt(brook, 0, 40)).toBe(0);
		// The middle of a bridge over an 80 m river is no quieter than its bank.
		const river = outline.map(([x, z]): [number, number] => [x, z * 80]);
		expect(brookAt([{ level: 9, outline: river, run }], 100, 40)).toBe(1);
		expect(brookAt([{ level: 9, outline }], 0, 0)).toBe(0);
	});

	it('sits under its fader, and 12 dB lower under music', () => {
		expect(busLevel(false, 0.5)).toBe(0.5);
		expect(busLevel(true, 0)).toBe(0);
		expect(20 * Math.log10(busLevel(true, 1))).toBeCloseTo(-12);
	});
});

describe('what the sounds are made of', () => {
	/** A buffer's two ears, without a browser. */
	const context = {
		createBuffer: (_: number, length: number) => {
			const ears = [new Float32Array(length), new Float32Array(length)];
			return { getChannelData: (i: number) => ears[i], length };
		},
	} as unknown as BaseAudioContext;
	const rms = (x: Float32Array) =>
		Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length);

	it.each(['wind', 'stream', 'crowd'] as const)(
		'loops %s without a click, as loud as any other',
		(bed) => {
			const made = bufferOf(context, makerOf(bed), prng(7));
			const ears = [made.getChannelData(0), made.getChannelData(1)];
			expect((rms(ears[0]) + rms(ears[1])) / 2).toBeCloseTo(1, 1);
			for (const ear of ears) {
				expect(ear.every(Number.isFinite)).toBe(true);
				// Where it comes round it steps no farther than it does anywhere.
				let step = 0;
				for (let i = 1; i < ear.length; i++)
					step = Math.max(step, Math.abs(ear[i] - ear[i - 1]));
				expect(Math.abs(ear[0] - ear[ear.length - 1])).toBeLessThan(step);
			}
		},
		20_000,
	);

	it.each(['church', 'cowbell'] as const)(
		'strikes the %s from silence and lets it die away to silence',
		(bell) => {
			const ear = bellOf(context, bell, prng(7)).getChannelData(0);
			const peak = ear.reduce((top, v) => Math.max(top, Math.abs(v)), 0);
			expect(peak).toBeGreaterThan(0.5);
			expect(peak).toBeLessThanOrEqual(1);
			expect(Math.abs(ear[0])).toBe(0);
			expect(Math.abs(ear[ear.length - 1])).toBe(0);
		},
		20_000,
	);
});

/** Enough of an AudioContext to see where the ambience is wired and what its gains are told. */
type Node = {
	to: Node[];
	gain: { value: number; targets: number[] };
	[k: string]: unknown;
};
const gains: Node[] = [];
/** What was started that does not loop: the bells. */
const struck: Node[] = [];
let now = 0;

function param() {
	const p = {
		value: 0,
		targets: [] as number[],
		setValueAtTime: (v: number) => void p.targets.push(v),
		setTargetAtTime: (v: number) => void p.targets.push(v),
		linearRampToValueAtTime: () => {},
		exponentialRampToValueAtTime: () => {},
	};
	return p;
}

function node(): Node {
	const n: Node = {
		to: [],
		connect: (other: Node) => void n.to.push(other),
		disconnect: () => {},
		start: () => {},
		stop: () => {},
		gain: param(),
		frequency: param(),
		detune: param(),
		Q: param(),
		threshold: param(),
		knee: param(),
		ratio: param(),
		attack: param(),
		release: param(),
		pan: param(),
	};
	return n;
}

class FakeAudioContext {
	state = 'running';
	destination = node();
	get currentTime() {
		return now;
	}
	createGain = () => {
		const g = node();
		gains.push(g);
		return g;
	};
	createDynamicsCompressor = node;
	createOscillator = node;
	createBiquadFilter = node;
	createStereoPanner = node;
	createBufferSource = () => {
		const source: Node = {
			...node(),
			start: () => void (source.loop || struck.push(source)),
		};
		return source;
	};
	createBuffer = (_: number, length: number) => ({
		getChannelData: () => new Float32Array(length),
	});
	resume = async () => {};
}

const moving: Heard = {
	counting: false,
	mps: kmh(30),
	beside: [Biome.Forest, Biome.Meadow],
	brook: 0,
	ele: 600,
	village: null,
	roof: null,
	rain: false,
	crowdM: Infinity,
};

async function fresh() {
	vi.resetModules();
	const ambience = await import('./ambience');
	const duck = await import('./duck');
	return { ...ambience, setDucking: duck.setDucking };
}

describe('the ambience on the cues bus (#3186)', () => {
	beforeEach(() => {
		vi.stubGlobal('AudioContext', FakeAudioContext);
		vi.useFakeTimers();
		gains.length = 0;
		struck.length = 0;
		now = 5;
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('makes no sound before the ride has started', async () => {
		const { ambience } = await fresh();
		ambience.hear({ ...moving, counting: true });
		ambience.hear({ ...moving, mps: 0 });
		expect(gains).toEqual([]);
	});

	it('plays into the cue master, so it ducks under a voice with the cues', async () => {
		const { ambience, setDucking } = await fresh();
		ambience.hear(moving);
		// The cue master is the first gain the cue bus makes.
		const master = gains[0];
		const bus = gains.find((g) => g.to.includes(master));
		expect(bus).toBeDefined();
		master.gain.targets.length = 0;
		setDucking(true);
		expect(master.gain.targets.at(-1)).toBeCloseTo(0.7 * DUCK_DEFAULT);
	});

	it('steps 12 dB down while music plays, and back', async () => {
		const { ambience, setMusic } = await fresh();
		ambience.hear(moving);
		const bus = gains.find((g) => g.to.includes(gains[0]))!;
		setMusic(true);
		expect(bus.gain.targets.at(-1)).toBeCloseTo(0.5 * fromDb(-12));
		setMusic(false);
		expect(bus.gain.targets.at(-1)).toBe(0.5);
	});

	it('follows its fader while it plays, and builds nothing at zero', async () => {
		const { ambience, setWorld } = await fresh();
		setWorld(0);
		ambience.prepare();
		ambience.hear(moving);
		expect(gains).toEqual([]);
		setWorld(0.8);
		ambience.hear(moving);
		const bus = gains.find((g) => g.to.includes(gains[0]))!;
		expect(bus.gain.value).toBeCloseTo(0.8);
		setWorld(0);
		expect(bus.gain.targets.at(-1)).toBe(0);
	});

	it('rings a village once as you pass it, and not where you set off or in a tunnel', async () => {
		const { ambience } = await fresh();
		ambience.hear({ ...moving, village: 0 });
		ambience.hear(moving);
		expect(struck).toHaveLength(0);
		ambience.hear({ ...moving, village: 900 });
		ambience.hear({ ...moving, village: 900 });
		expect(struck).toHaveLength(1);
		now += 60;
		ambience.hear({ ...moving, village: 900 });
		ambience.hear({ ...moving, village: 2400, roof: 'tunnel' });
		expect(struck).toHaveLength(1);
	});

	it('hushes the last bell as the fader asks for another', async () => {
		const { ambience } = await fresh();
		ambience.sample();
		const first = gains.at(-1)!;
		ambience.sample();
		expect(struck).toHaveLength(2);
		expect(first.gain.targets.at(-1)).toBe(0);
	});

	it('hears cows on high pasture only, minutes of them and never two bells at once', async () => {
		const { ambience } = await fresh();
		const ride = (h: Heard, s: number) => {
			for (let t = 0; t < s; t += 0.5, now += 0.5) ambience.hear(h);
		};
		ride(moving, 300);
		expect(struck).toHaveLength(0);
		ride({ ...moving, beside: [Biome.Alpine, Biome.Rock] }, 600);
		const [lo, hi] = AMBIENCE.cowbellS;
		expect(struck.length).toBeGreaterThanOrEqual(Math.floor(600 / hi) - 1);
		expect(struck.length).toBeLessThanOrEqual(Math.ceil(600 / lo));
	});
});
