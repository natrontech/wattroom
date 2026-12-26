// @vitest-environment happy-dom
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/hud/feed.ts', () => ({ publishHud: () => {} }));
vi.mock('#lib/sound/cues.ts', () => ({ play: () => {} }));

import { SimulatedTrainer } from '#lib/ble/simulated.ts';
import { toasts } from '#lib/toast.svelte.ts';
import { COUNTDOWN_SECONDS } from '#lib/workout/ride-state.ts';
import { createRideSession } from '#lib/workout/session.svelte.ts';
import type { Workout } from '#lib/workout/types.ts';
import { SKIP_UNDO_SECONDS, skipBlock } from './skip-block.svelte';

const workout: Workout = {
	name: 'Three blocks',
	steps: [
		{ type: 'warmup', seconds: 60, from: 0.4, to: 0.6 },
		{ type: 'steady', seconds: 60, target: 0.8 },
		{ type: 'steady', seconds: 60, target: 1 },
	],
};

describe('Skip block and its Undo', () => {
	let session: ReturnType<typeof createRideSession>;
	const said = () => toasts.items.map((t) => t.text);

	beforeEach(async () => {
		vi.useFakeTimers();
		session = createRideSession({
			trainer: new SimulatedTrainer({ replay: [] }),
			workout,
			ftp: 200,
		});
		await session.start();
		session.tick(COUNTDOWN_SECONDS);
		session.tick(10);
	});
	afterEach(async () => {
		session.stop();
		await tick();
		vi.useRealTimers();
	});

	it('names the block it left, and Undo goes back into it', async () => {
		skipBlock(session);
		await tick();
		expect(said()).toEqual(['Skipped Warm-up']);
		expect(session.info.segmentIndex).toBe(1);
		toasts.items[0].undo!();
		await tick();
		expect(session.elapsed).toBe(10);
		expect(said()).toEqual([]);
	});

	it('goes by itself after its seconds', async () => {
		skipBlock(session);
		await tick();
		vi.advanceTimersByTime(SKIP_UNDO_SECONDS * 1000 - 100);
		expect(said()).toHaveLength(1);
		vi.advanceTimersByTime(200);
		expect(said()).toEqual([]);
		expect(session.info.segmentIndex).toBe(1);
	});

	it('offers the last Skip only, for its own seconds', async () => {
		skipBlock(session);
		await tick();
		vi.advanceTimersByTime(5000);
		skipBlock(session);
		await tick();
		expect(said()).toEqual(['Skipped Tempo']);
		vi.advanceTimersByTime(5000);
		expect(said()).toEqual(['Skipped Tempo']);
	});

	it('says nothing on the last block, which has none to skip to', async () => {
		skipBlock(session);
		skipBlock(session);
		toasts.dismiss(toasts.items[0].id);
		skipBlock(session);
		expect(said()).toEqual([]);
	});

	it('goes with the ride', async () => {
		skipBlock(session);
		await tick();
		session.stop();
		await tick();
		expect(said()).toEqual([]);
	});

	it('goes with the workout', async () => {
		skipBlock(session);
		await tick();
		session.changeWorkout({ ...workout, name: 'Another' });
		await tick();
		expect(said()).toEqual([]);
		session.undoSkip();
		expect(session.elapsed).toBe(0);
	});
});
