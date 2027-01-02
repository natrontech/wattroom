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

const kmh = (v: number) => v / 3.6;

/** An open road by day, and nothing beside it. */
const open = {
	roof: null as Roof,
	rain: false,
	birds: true,
	brook: 0,
	crowdM: Infinity,
};

describe('the beds (#3186)', () => {
	it('hears birds on an open road by day, and nothing at all by night', () => {
		expect(bedLevels(open)).toEqual({
			birds: fullOf('birds'),
			stream: 0,
			rain: 0,
			crowd: 0,
		});
		const night = bedLevels({ ...open, birds: false });
		expect(Object.values(night).every((v) => v === 0)).toBe(true);
	});

	it('shuts all but a crowd out in a tunnel, and lets half into a gallery', () => {
		const wet = { ...open, rain: true, brook: 1, crowdM: 0 };
		const tunnel = bedLevels({ ...wet, roof: 'tunnel' });
		expect(tunnel).toMatchObject({ birds: 0, stream: 0, rain: 0 });
		expect(tunnel.crowd).toBeCloseTo(fullOf('crowd'));
		const gallery = bedLevels({ ...wet, roof: 'gallery' });
		expect(gallery.stream).toBeCloseTo(fullOf('stream') / 2);
		expect(gallery.rain).toBeCloseTo(fullOf('rain') / 2);
	});

	it('hears rain or birds, never both', () => {
		const wet = bedLevels({ ...open, rain: true });
		expect(wet.birds).toBe(0);
		expect(wet.rain).toBeCloseTo(fullOf('rain'));
	});

	it('hears a crowd grow towards its line, and nothing of one far off', () => {
		const at = (crowdM: number) => bedLevels({ ...open, crowdM }).crowd;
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

/** Enough of an AudioContext to see where the ambience is wired and what its gains are told. */
type Node = {
	to: Node[];
	gain: { value: number; targets: number[] };
	[k: string]: unknown;
};
const gains: Node[] = [];
/** What was started that does not loop, the bells, and what does. */
const struck: Node[] = [];
const looping: Node[] = [];
/** The files asked for, by name. */
const fetched: string[] = [];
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
			start: () => void (source.loop ? looping : struck).push(source),
		};
		return source;
	};
	decodeAudioData = async () => ({});
	resume = async () => {};
}

/** Lets what was asked for arrive. */
const arrive = () => vi.advanceTimersByTimeAsync(0);

const moving: Heard = {
	counting: false,
	mps: kmh(30),
	beside: [Biome.Forest, Biome.Meadow],
	birds: true,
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
		vi.stubGlobal('OfflineAudioContext', FakeAudioContext);
		vi.stubGlobal('fetch', async (url: string) => {
			// The cues' own pack comes with the bus, whatever the road.
			if (url.includes('/recorded/'))
				fetched.push(url.split('/').pop()!.split('.')[0]);
			return { arrayBuffer: async () => new ArrayBuffer(8) };
		});
		vi.useFakeTimers();
		for (const list of [gains, struck, looping, fetched]) list.length = 0;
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

	it('fetches only what the road comes to, and loops it inside its file', async () => {
		const { ambience } = await fresh();
		ambience.hear(moving);
		await arrive();
		expect(fetched.sort()).toEqual(['birds']);
		ambience.hear({ ...moving, brook: 1 });
		ambience.hear({ ...moving, brook: 1 });
		await arrive();
		expect(fetched.sort()).toEqual(['birds', 'stream']);
		expect(looping).toHaveLength(2);
		for (const { loopStart, loopEnd } of looping) {
			expect(loopStart).toBeGreaterThan(0);
			expect(loopEnd).toBeGreaterThan((loopStart as number) + 10);
		}
	});

	it('rides on in silence when a recording does not load, and asks once', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		let asked = 0;
		vi.stubGlobal('fetch', async (url: string) => {
			if (url.includes('birds')) asked++;
			throw new Error('offline');
		});
		const { ambience } = await fresh();
		for (let i = 0; i < 5; i++) {
			ambience.hear(moving);
			await arrive();
		}
		expect(asked).toBe(1);
		expect(looping).toHaveLength(0);
	});

	it('starts nothing that arrives after the ride has ended', async () => {
		const { ambience } = await fresh();
		ambience.hear({ ...moving, village: 0 });
		ambience.hear({ ...moving, village: 900 });
		ambience.stop();
		await arrive();
		expect([...looping, ...struck]).toEqual([]);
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
		await arrive();
		expect(struck).toHaveLength(0);
		ambience.hear({ ...moving, village: 900 });
		ambience.hear({ ...moving, village: 900 });
		await arrive();
		expect(struck).toHaveLength(1);
		now += 60;
		ambience.hear({ ...moving, village: 900 });
		ambience.hear({ ...moving, village: 2400, roof: 'tunnel' });
		await arrive();
		expect(struck).toHaveLength(1);
	});

	it('hushes the last bell as the fader asks for another', async () => {
		const { ambience } = await fresh();
		ambience.sample();
		await arrive();
		const first = gains.at(-1)!;
		ambience.sample();
		await arrive();
		expect(struck).toHaveLength(2);
		expect(first.gain.targets.at(-1)).toBe(0);
	});

	it('hears cows on high pasture only, minutes of them and never two bells at once', async () => {
		const { ambience } = await fresh();
		const ride = async (h: Heard, s: number) => {
			for (let t = 0; t < s; t += 0.5, now += 0.5) {
				ambience.hear(h);
				await arrive();
			}
		};
		await ride(moving, 300);
		expect(struck).toHaveLength(0);
		await ride({ ...moving, beside: [Biome.Alpine, Biome.Rock] }, 600);
		const [lo, hi] = AMBIENCE.cowbellS;
		expect(struck.length).toBeGreaterThanOrEqual(Math.floor(600 / hi) - 1);
		expect(struck.length).toBeLessThanOrEqual(Math.ceil(600 / lo));
	});
});
