// @vitest-environment happy-dom
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import type { RideState } from '#lib/workout/ride-state.ts';

const heard = vi.hoisted(() => ({ cues: [] as string[] }));
vi.mock('#lib/sound/cues.ts', () => ({
	play: (id: string) => void heard.cues.push(id),
	playCountdownTick: (n: number) => void heard.cues.push(`tick:${n}`),
	playLeadInTick: (n: number) => void heard.cues.push(`lead:${n}`),
}));
vi.mock('#lib/server-clock.ts', () => ({ serverNow: () => 0 }));

import {
	soloRideSounds,
	type SoloSession,
	createRideSounds,
	guardOfRide,
	type RideSoundDeps,
} from './ride-sounds.svelte';

function quiet(over: Partial<RideSoundDeps> = {}): RideSoundDeps {
	return {
		fault: () => null,
		sprint: () => null,
		guard: () => 'running',
		spiral: () => false,
		block: () => undefined,
		watts: () => 200,
		...over,
	};
}

// The session's cues, heard by a rider alone (#1792): the shared effects are
// covered through createSessionSounds; this is the solo composition's own —
// the end, and the guard as the session's state names it.
describe('createRideSounds', () => {
	it('calls a cadence off its band after ten seconds, at most once a minute, and its return', async () => {
		vi.useFakeTimers();
		heard.cues.length = 0;
		let side = $state<-1 | 0 | 1>(0);
		const stop = $effect.root(() => {
			createRideSounds(quiet({ cadenceSide: () => side }));
		});
		const now = async (next: -1 | 0 | 1, ms: number) => {
			side = next;
			await tick();
			vi.advanceTimersByTime(ms);
			await tick();
		};
		await now(-1, 9000);
		expect(heard.cues).toEqual([]);
		await now(-1, 1000);
		expect(heard.cues).toEqual(['cadence-faster']);
		await now(0, 1000);
		expect(heard.cues).toEqual(['cadence-faster', 'cadence-good']);
		// Off again inside the minute: neither the call nor its answer.
		await now(1, 11_000);
		await now(0, 60_000);
		expect(heard.cues).toHaveLength(2);
		await now(1, 10_000);
		expect(heard.cues.slice(2)).toEqual(['cadence-slower']);
		stop();
		vi.useRealTimers();
	});

	it('says the end of a ride once', async () => {
		heard.cues.length = 0;
		let over = $state(false);
		const stop = $effect.root(() => {
			createRideSounds(quiet({ ended: () => over }));
		});
		await tick();
		expect(heard.cues).toEqual([]);
		over = true;
		await tick();
		over = true;
		await tick();
		expect(heard.cues).toEqual(['finish']);
		stop();
	});

	// The count-in, shared by a session's ten seconds and a solo ride's three
	// (#1800): one 3-2-1 for the surface, and the `go` only when it actually
	// handed over to a running clock.
	it('counts the start in and says go once, at the handover', async () => {
		heard.cues.length = 0;
		let left = $state<number | undefined>(undefined);
		const stop = $effect.root(() => {
			createRideSounds(quiet({ countdown: () => left }));
		});
		await tick();
		expect(heard.cues).toEqual([]);
		for (const second of [3, 3, 2, 1, 0, 0]) {
			left = second;
			await tick();
		}
		// A re-render inside a second is silent, and `go` is said once.
		expect(heard.cues).toEqual(['tick:3', 'tick:2', 'tick:1', 'go']);
		stop();
	});

	it('stays silent when a count-in is cancelled instead of handed over', async () => {
		heard.cues.length = 0;
		let left = $state<number | undefined>(undefined);
		const stop = $effect.root(() => {
			createRideSounds(quiet({ countdown: () => left }));
		});
		await tick();
		left = 3;
		await tick();
		left = 2;
		await tick();
		// Back to nothing counting in — the coach cancelled, or the rider hit
		// Cancel. A `go` here would announce a ride that is not starting.
		left = undefined;
		await tick();
		expect(heard.cues).toEqual(['tick:3', 'tick:2']);
		stop();
	});

	it('says nothing for a ride that was already running when the screen opened', async () => {
		heard.cues.length = 0;
		const stop = $effect.root(() => {
			createRideSounds(quiet({ countdown: () => 0 }));
		});
		await tick();
		expect(heard.cues).toEqual([]);
		stop();
	});

	// The 3-2-1 before a harder block: one tick a second, `harder` its
	// landing, whatever the clock does in between.
	async function leadIns(
		seen: (number | undefined)[],
		over: Partial<RideSoundDeps> = {},
	) {
		heard.cues.length = 0;
		let left = $state<number | undefined>(undefined);
		const stop = $effect.root(() => {
			createRideSounds(quiet({ ...over, leadIn: () => left }));
		});
		await tick();
		for (const second of seen) {
			left = second;
			await tick();
		}
		stop();
		return [...heard.cues];
	}

	it('ticks once a second before a harder block, and never twice over a pause', async () => {
		expect(await leadIns([0, 3, 3, 2, 1, 0])).toEqual([
			'lead:3',
			'lead:2',
			'lead:1',
		]);
		expect(await leadIns([3, 2, undefined, 2, 1, 0])).toEqual([
			'lead:3',
			'lead:2',
			'lead:1',
		]);
	});

	it('says only the second a late clock lands on, and counts again after +1 min', async () => {
		expect(await leadIns([0, 1, 0])).toEqual(['lead:1']);
		expect(await leadIns([3, 2, 0, 3, 2, 1, 0])).toEqual([
			'lead:3',
			'lead:2',
			'lead:3',
			'lead:2',
			'lead:1',
		]);
	});

	// serverNow is 0 here: one sprint is on, the other only shows its podium.
	it('leaves the count to a sprint armed over it, until that sprint ends', async () => {
		const armed = { startsAtMs: -1000, endsAtMs: 14_000 };
		expect(await leadIns([3, 2, 1, 0], { sprint: () => armed })).toEqual([
			'sprint',
			'go',
		]);
		const over = { startsAtMs: -16_000, endsAtMs: -1000 };
		expect(await leadIns([3, 2, 1, 0], { sprint: () => over })).toEqual([
			'sprint',
			'lead:3',
			'lead:2',
			'lead:1',
		]);
	});

	// Up and down are two sounds, and neither is claimed where a block asks
	// no watts (a road) or the same ones.
	async function blocks(asks: number[], sprint?: RideSoundDeps['sprint']) {
		heard.cues.length = 0;
		let index = $state(0);
		const stop = $effect.root(() => {
			createRideSounds(
				quiet({
					block: () => index,
					watts: () => asks[index],
					sprint: () => (index === 1 && sprint?.()) || null,
				}),
			);
		});
		await tick();
		for (index = 1; index < asks.length; index++) await tick();
		stop();
		return [...heard.cues];
	}

	it('says which way a new block went', async () => {
		expect(await blocks([120, 250, 110, 110, 0, 200])).toEqual([
			'harder',
			'easier',
			'split',
			'split',
			'split',
		]);
	});

	it('leaves a sprint block to its gun, and calls what follows easier', async () => {
		const on = { startsAtMs: 0, endsAtMs: 15_000 };
		expect(await blocks([200, 0, 150, 200], () => on)).toEqual([
			'sprint',
			'go',
			'easier',
			'harder',
		]);
	});

	it('counts a resume all the way in, and stops when the rider does', async () => {
		vi.useFakeTimers();
		heard.cues.length = 0;
		let guard = $state<'autopaused' | 'resuming'>('autopaused');
		const stop = $effect.root(() => {
			createRideSounds(quiet({ guard: () => guard }));
		});
		await tick();
		guard = 'resuming';
		await tick();
		vi.advanceTimersByTime(1000);
		guard = 'autopaused';
		await tick();
		vi.advanceTimersByTime(5000);
		expect(heard.cues).toEqual(['tick:3', 'tick:2', 'pause']);
		guard = 'resuming';
		await tick();
		vi.advanceTimersByTime(5000);
		expect(heard.cues.slice(3)).toEqual(['tick:3', 'tick:2', 'tick:1']);
		stop();
		vi.useRealTimers();
	});

	it('hears auto-pause and the resume count from the session state', async () => {
		heard.cues.length = 0;
		let state = $state<'running' | 'autopaused' | 'resuming' | 'done'>(
			'running',
		);
		const stop = $effect.root(() => {
			createRideSounds(quiet({ guard: () => guardOfRide(state) }));
		});
		await tick();
		state = 'autopaused';
		await tick();
		state = 'resuming';
		await tick();
		state = 'running';
		await tick();
		expect(heard.cues).toEqual(['pause', 'tick:3', 'go']);
		// The end is not a guard phase: nothing is said for it here.
		state = 'done';
		await tick();
		expect(heard.cues).toEqual(['pause', 'tick:3', 'go']);
		stop();
	});
});

it('says a trainer that went as its fault, not as a rider who stopped', async () => {
	heard.cues.length = 0;
	const running = { state: 'running' as RideState, trainerGone: false };
	let ride = $state.raw(running);
	let lost = $state(false);
	const stop = $effect.root(() => {
		createRideSounds(
			soloRideSounds(
				() => ({ ...ride, info: { segmentIndex: 0 }, countdownRemaining: 0 }),
				() => lost,
			),
		);
	});
	await tick();
	lost = true;
	ride = { state: 'autopaused', trainerGone: true };
	await tick();
	expect(heard.cues).toEqual(['fault']);
	lost = false;
	ride = { state: 'resuming', trainerGone: false };
	await tick();
	ride = running;
	await tick();
	expect(heard.cues).toEqual(['fault', 'recover', 'go']);
	stop();
});

it('does not say the targets are back when a pause ends the release', async () => {
	heard.cues.length = 0;
	let spiral = $state(true);
	let guard = $state<'running' | 'autopaused'>('running');
	const stop = $effect.root(() => {
		createRideSounds(quiet({ spiral: () => spiral, guard: () => guard }));
	});
	await tick();
	spiral = false;
	guard = 'autopaused';
	await tick();
	expect(heard.cues).toEqual(['pause']);
	stop();
});

// /ride and /ramp built these deps twice (#3359); one mapping now, the one
// both pages had — held here so the two cannot drift apart again.
describe('soloRideSounds', () => {
	const at = (
		state: RideState,
		extra: Partial<SoloSession> = {},
	): SoloSession => ({
		state,
		info: { segmentIndex: 2 },
		countdownRemaining: 3,
		...extra,
	});

	it('counts in, hands the clock the go, and says the block while it runs', () => {
		const counting = soloRideSounds(
			() => at('countdown'),
			() => false,
		);
		expect([counting.countdown?.(), counting.block()]).toEqual([3, undefined]);
		const running = soloRideSounds(
			() => at('running'),
			() => false,
		);
		expect([running.countdown?.(), running.block()]).toEqual([0, 2]);
		const done = soloRideSounds(
			() => at('done'),
			() => false,
		);
		expect([done.countdown?.(), done.block(), done.ended?.()]).toEqual([
			undefined,
			undefined,
			true,
		]);
	});

	it('says a quiet trainer as the fault, and no sprint where there is none', () => {
		const quietTrainer = soloRideSounds(
			() => at('running'),
			() => true,
		);
		expect(quietTrainer.fault()).toBe('trainer');
		expect(quietTrainer.sprint()).toBeNull();
		expect(
			soloRideSounds(
				() => null,
				() => false,
			).block(),
		).toBeUndefined();
	});
});
