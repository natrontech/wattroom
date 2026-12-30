// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tick } from 'svelte';
import { MinRideSamples } from '#lib/protocol.ts';
import type { LiveRider } from '#lib/channel/types.ts';

const served = vi.hoisted(() => ({
	rides: [] as {
		id: string;
		startedAt: string;
		inSession?: boolean;
		channel?: { id: string };
		xp?: number;
	}[],
	medals: {} as Record<string, { kind: string }[]>,
	samples: {} as Record<string, { watts: number }[]>,
	/** The rides read refuses, as a server having a moment does. */
	refuse: false,
}));
vi.mock('#lib/api.ts', () => ({
	api: async (path: string) =>
		path === '/api/rides' && served.refuse
			? { ok: false, error: { error: 'internal_error', message: 'Not now.' } }
			: path === '/api/rides'
				? { ok: true, data: { rides: served.rides } }
				: {
						ok: true,
						data: {
							medals: served.medals[path.replace('/api/rides/', '')] ?? [],
							samples: served.samples[path.replace('/api/rides/', '')] ?? [],
						},
					},
}));

// The account re-read a found ride sets off (#2626), recorded, not run.
const account = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('#lib/account.svelte.ts', () => ({ account }));

const { createSummary } = await import('./summary.svelte');
const { createRecording } = await import('./recording.svelte');

/** A summary wired to a phase the test moves by hand. Effects flush on tick(). */
async function setup(
	startedAt: () => number | undefined,
	// Its own close unless a test shares one: dismissals outlive a mount.
	sessionId: string = crypto.randomUUID(),
) {
	let phase = $state<string | undefined>('idle');
	let workout = $state('Openers');
	let riders = $state<LiveRider[]>([]);
	const recording = createRecording({ ftp: () => 200, kg: () => 75 });
	let summary!: ReturnType<typeof createSummary>;
	const off = $effect.root(() => {
		summary = createSummary({
			recording,
			phase: () => phase,
			startedAt,
			myName: () => 'Jan',
			myId: () => 'u1',
			myExecution: () => 0.9,
			sessionId: () => sessionId,
			workoutName: () => workout,
			kind: () => 'Workout',
			riders: () => riders,
			ftp: () => 250,
		});
	});
	await tick();
	return {
		async roster(next: LiveRider[]) {
			riders = next;
			await tick();
		},
		recording,
		summary,
		async go(next: string) {
			phase = next;
			await tick();
		},
		async pick(name: string) {
			workout = name;
			phase = 'idle';
			await tick();
		},
		off,
	};
}

function ride(recording: ReturnType<typeof createRecording>, seconds: number) {
	for (let s = 0; s < seconds; s++) recording.record(s, 200);
}

// The recording lives on the connection and outlives every page; the summary
// is mounted by the channel's shell, once per visit. Coming back to the ride
// mid-session used to read as the edge into a session and wiped the graph's
// power line and the summary's samples with it (#2654).
it('a summary mounted mid-ride leaves the recording alone', async () => {
	const recording = createRecording({ ftp: () => 200, kg: () => 75 });
	const workout = 'Openers';
	recording.follow('running');
	ride(recording, 90);
	const off = $effect.root(() => {
		createSummary({
			recording,
			phase: () => 'running',
			startedAt: () => undefined,
			myName: () => 'Jan',
			myId: () => 'u1',
			myExecution: () => 0.9,
			sessionId: () => 's1',
			workoutName: () => workout,
			kind: () => 'Workout',
			riders: () => [],
			ftp: () => 250,
		});
	});
	await tick();
	expect(recording.trace).toHaveLength(90);
	expect(recording.samples).toHaveLength(90);
	off();
});

describe('the late joiner finds their ride (#1537)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		served.rides = [];
	});

	it('matches the ride by the timeline start the tick implies, not by the local clock', async () => {
		const timelineStart = 1_000_000;
		// Joined ten minutes in: the local clock is far past the start.
		vi.setSystemTime(timelineStart + 600_000);
		served.rides = [
			{
				id: 'r1',
				startedAt: new Date(timelineStart).toISOString(),
				inSession: true,
				xp: 42,
			},
		];
		const t = await setup(() => timelineStart);
		await t.go('running');
		ride(t.recording, MinRideSamples);
		await t.go('done');
		await vi.advanceTimersByTimeAsync(3_000);
		expect(t.summary.rideId).toBe('r1');
		// What the ride suggests — an FTP, an LTHR — rides on /api/me (#2626).
		expect(account.load).toHaveBeenCalled();
		t.off();
		vi.useRealTimers();
	});
});

// A voice channel's session saves a crew ride — `inSession` unset, the channel
// named (#2443) — and its medal hangs off that ride (#2522): the summary used
// to look for a room ride and a room's medals, and found neither.
describe('the summary finds a crew ride and its medal (#2522)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		served.rides = [];
		served.medals = {};
	});

	it('links the ride and shows the medal the session awarded on it', async () => {
		const timelineStart = 2_000_000;
		vi.setSystemTime(timelineStart + 60_000);
		served.rides = [
			{
				id: 'r2',
				startedAt: new Date(timelineStart).toISOString(),
				channel: { id: 'lounge' },
				xp: 55,
			},
		];
		served.medals = { r2: [{ kind: 'metronome' }] };
		const t = await setup(() => timelineStart);
		await t.go('running');
		ride(t.recording, MinRideSamples);
		await t.go('done');
		await vi.advanceTimersByTimeAsync(3_000);
		expect(t.summary.rideId).toBe('r2');
		expect(t.summary.medal).toMatchObject({ value: '90', unit: '%', xp: 55 });
		t.off();
		vi.useRealTimers();
	});

	it('shows no medal for a ride that won none', async () => {
		const timelineStart = 3_000_000;
		vi.setSystemTime(timelineStart + 60_000);
		served.rides = [
			{
				id: 'r3',
				startedAt: new Date(timelineStart).toISOString(),
				channel: { id: 'lounge' },
			},
		];
		const t = await setup(() => timelineStart);
		await t.go('running');
		ride(t.recording, MinRideSamples);
		await t.go('done');
		await vi.advanceTimersByTimeAsync(3_000);
		expect(t.summary.rideId).toBe('r3');
		expect(t.summary.medal).toBeUndefined();
		t.off();
		vi.useRealTimers();
	});
});

// The coach dismissing theirs and picking the next workout turned the phase
// back to idle within a second, and every other rider's summary went with it
// (#2603). The card is the close's, and stays until its rider is done.
describe('the summary card outlives the next pick (#2603)', () => {
	it('keeps the close through a pick, and lets go when the next one runs', async () => {
		const t = await setup(() => undefined);
		await t.go('running');
		ride(t.recording, MinRideSamples);
		await t.go('done');
		expect(t.summary.card?.workoutName).toBe('Openers');
		expect(t.summary.card?.samples).toHaveLength(MinRideSamples);

		await t.pick('Threshold');
		expect(t.summary.card?.workoutName, 'the next pick closed it').toBe(
			'Openers',
		);
		// The recording clears itself on the edge into the next session.
		t.recording.follow('countdown');
		await t.go('countdown');
		expect(t.summary.card?.samples, 'the countdown emptied it').toHaveLength(
			MinRideSamples,
		);

		await t.go('running');
		expect(t.summary.card).toBeNull();
		t.off();
	});

	it('is gone once dismissed, and never shown for under a minute', async () => {
		const t = await setup(() => undefined);
		await t.go('running');
		ride(t.recording, MinRideSamples - 1);
		await t.go('done');
		expect(t.summary.card).toBeNull();

		await t.go('running');
		ride(t.recording, MinRideSamples);
		await t.go('done');
		expect(t.summary.card).not.toBeNull();
		t.summary.dismiss();
		expect(t.summary.card).toBeNull();
		t.off();
	});
});

// A reload mid-session starts this page's recording again. The card drew only
// the part after it, and nothing at all when that was under a minute.
describe('a page reloaded mid-session closes on the whole ride', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		served.medals = {};
	});

	it.each([
		['with over a minute ridden since', MinRideSamples + 5, 600],
		['with under a minute ridden since', 20, 600],
		['but never on less than this page saw', 90, 80],
	])('%s', async (_, here, saved) => {
		const start = 4_000_000;
		vi.setSystemTime(start + 600_000);
		served.rides = [
			{ id: 'r4', startedAt: new Date(start).toISOString(), inSession: true },
		];
		served.samples = { r4: Array(saved).fill({ watts: 180 }) };
		const t = await setup(() => start);
		await t.go('running');
		ride(t.recording, here);
		await t.go('done');
		await vi.advanceTimersByTimeAsync(3_000);
		expect(t.summary.card?.samples).toHaveLength(Math.max(here, saved));
		t.off();
		vi.useRealTimers();
	});
});

// The session's page hands off to its channel's at the close (#2600), and the
// summary mounts again there. A rider who had already closed theirs saw it
// come back (#2603).
it('a dismissed close stays dismissed on the next mount', async () => {
	const first = await setup(() => undefined, 'shared-close');
	await first.go('running');
	ride(first.recording, MinRideSamples);
	await first.go('done');
	first.summary.dismiss();
	first.off();

	const again = await setup(() => undefined, 'shared-close');
	await again.go('running');
	ride(again.recording, MinRideSamples);
	await again.go('done');
	expect(again.summary.card, 'the dismissed summary came back').toBeNull();
	again.off();
});

// A save slower than the three looks, or a look that fails, left the summary
// with no way forward and no word about it (#2631). It now says where the
// ride lands instead.
describe('a ride the summary cannot find yet', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		served.rides = [];
		served.refuse = false;
	});

	it('points to Rides once the last look finds nothing', async () => {
		const t = await setup(() => Date.now());
		await t.go('running');
		ride(t.recording, MinRideSamples);
		await t.go('done');
		await vi.advanceTimersByTimeAsync(3_000);
		expect(t.summary.rideLate).toBe(false);
		await vi.advanceTimersByTimeAsync(7_000);
		expect(t.summary.rideId).toBeNull();
		expect(t.summary.rideLate).toBe(true);
		t.off();
		vi.useRealTimers();
	});

	it('points to Rides when a look is refused', async () => {
		served.refuse = true;
		const t = await setup(() => Date.now());
		await t.go('running');
		ride(t.recording, MinRideSamples);
		await t.go('done');
		await vi.advanceTimersByTimeAsync(3_000);
		expect(t.summary.rideLate).toBe(true);
		t.off();
		vi.useRealTimers();
	});
});

// The hub's tick at the close says nobody rides — no session is open — so the
// roster read then was empty and the card never drew who rode (#3686). The
// close lands on another mount: the session's page hands off to the channel's.
it('keeps who rode from the running timeline when the close says nobody', async () => {
	const id = crypto.randomUUID();
	const riding = await setup(() => undefined, id);
	await riding.go('running');
	await riding.roster([
		{ id: 'u1', name: 'Jan', inSession: true },
		{ id: 'u2', name: 'Mia', inSession: true },
	] as LiveRider[]);
	riding.off();
	const closing = await setup(() => undefined, id);
	ride(closing.recording, MinRideSamples);
	await closing.go('done');
	expect(closing.summary.card?.riders.map((r) => r.id)).toEqual(['u1', 'u2']);
	closing.off();
});
