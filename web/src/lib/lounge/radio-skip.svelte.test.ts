// @vitest-environment happy-dom
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listening } from '#lib/channel/listening.svelte.ts';
import { endSkipWithRecord } from '#lib/lounge/radio-skip.svelte.ts';
import { recordAt } from '#lib/lounge/records.ts';
import { skipShift, type RadioPick } from '#lib/lounge/state.ts';
import { SLOT_SEC } from '#lib/lounge/station.ts';

// The generated mix: a tune every SLOT_SEC on the clock.
let shiftMs = $state(0);
let radioOn = $state(true);
let pick = $state<RadioPick>('mix');
let stop = () => {};

describe('skipping house radio for yourself (#4736)', () => {
	beforeEach(async () => {
		vi.useFakeTimers({ now: SLOT_SEC * 1000 * 100 + 5_000 });
		shiftMs = 0;
		radioOn = true;
		pick = 'mix';
		stop = $effect.root(() =>
			endSkipWithRecord(() =>
				radioOn ? { station: 'crew', pick, shiftMs } : null,
			),
		);
		await tick();
	});
	afterEach(() => {
		stop();
		listening.rejoin();
		vi.useRealTimers();
	});

	it('lets the rider back in when the next one starts', async () => {
		listening.stepOut('skip', '1#0#');
		await tick();
		vi.advanceTimersByTime((SLOT_SEC - 10) * 1000);
		expect(listening.out).toBe(true);
		vi.advanceTimersByTime(10_000);
		expect(listening.out).toBe(false);
	});

	it('lets the rider back in when a record ends', async () => {
		pick = '';
		listening.stepOut('skip', '1#0#');
		await tick();
		const { record, at } = recordAt('crew', Date.now() / 1000);
		const left = record.ms - at * 1000;
		vi.advanceTimersByTime(left - 2_000);
		expect(listening.out).toBe(true);
		vi.advanceTimersByTime(4_000);
		expect(listening.out).toBe(false);
	});

	it('lets the rider back in when somebody presses Next', async () => {
		listening.stepOut('skip', '1#0#');
		await tick();
		shiftMs = skipShift('crew', 'mix', 0, Date.now());
		await tick();
		vi.advanceTimersByTime(3_000);
		expect(listening.out).toBe(false);
	});

	it('keeps a stop, and a skip of anything but the radio', async () => {
		listening.stepOut('stop', '1#0#');
		await tick();
		vi.advanceTimersByTime(SLOT_SEC * 2000);
		expect(listening.out).toBe(true);
		radioOn = false;
		listening.stepOut('skip', '2#0#t');
		await tick();
		vi.advanceTimersByTime(SLOT_SEC * 2000);
		expect(listening.out).toBe(true);
	});
});
