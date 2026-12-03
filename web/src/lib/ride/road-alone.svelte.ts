import type { Trainer } from '#lib/ble/trainer.ts';
import { countClimbed } from '#lib/ride/climbed-count.svelte.ts';
import { createProfileStore } from '#lib/profile.svelte.ts';
import type { createRideFlags } from '#lib/ride/flags.svelte.ts';
import { createFreeRide, freeRideLabel } from '#lib/ride/free-ride.svelte.ts';
import { outbox } from '#lib/ride/outbox.svelte.ts';
import { createGhostSplit } from '#lib/ride/ghost-split.svelte.ts';
import { createPacer } from '#lib/ride/pacer.svelte.ts';
import { rememberRoad } from '#lib/ride/last-ride.ts';
import type { RideableRoute } from '#lib/ride/roads.ts';
import { createSoloRoadRide } from '#lib/ride/solo-road.svelte.ts';
import { createEndWindow } from '#lib/ride/end-ride.ts';
import { sensors } from '#lib/sensors.svelte.ts';
import { SIGNAL_LOST_MS } from '#lib/workout/ride-state.ts';

/**
 * A free ride alone on a road (#3027), held as the device's one ride
 * (ADR-0093): its effects live in a root of their own, so it rides on while
 * the rider reads the crew, and only End ride ends it. `dispose` lets it go
 * once its closing card is done with.
 */
export function holdRoadAlone(deps: {
	route: RideableRoute;
	from: number;
	trainer: Trainer;
	flags: ReturnType<typeof createRideFlags>;
}) {
	const { route, flags } = deps;
	const profile = createProfileStore();
	let free!: ReturnType<typeof createFreeRide>;
	let solo!: ReturnType<typeof createSoloRoadRide>;
	let ghost!: ReturnType<typeof createGhostSplit>;
	let pacer!: ReturnType<typeof createPacer>;
	let climbed!: ReturnType<typeof countClimbed>;
	let watts = $state(0);
	// The instrument says when its numbers are not live (#2851): a trainer
	// silent past the rides' one number, SIGNAL_LOST_MS.
	let lastAt = $state(0);
	let now = $state(Date.now());
	let ended = $state(false);

	const disposeRoot = $effect.root(() => {
		free = createFreeRide({
			ftp: () => profile.current.ftp,
			singleSpeed: () => profile.current.singleSpeed,
			kg: () => profile.current.kg,
		});
		solo = createSoloRoadRide({
			free,
			route,
			from: deps.from,
			readings: () => sensors.readings,
		});
		ghost = createGhostSplit(() => free);
		// The pacer rides a solo route ride only (#3281), never a channel's free ride.
		pacer = createPacer(() => free);
		// Counted here, not on the screen, so a screen opened again carries on.
		climbed = countClimbed(free);
		// Saved later by the outbox (#4600): the closing card says so.
		$effect(() => outbox.claim(free.claim));
		$effect(() => {
			const trainer = solo.trainer;
			if (!trainer) return;
			lastAt = Date.now();
			const tick = setInterval(() => (now = Date.now()), 1000);
			const off = trainer.onSample((s) => {
				watts = s.watts;
				lastAt = Date.now();
				flags.recorder.tick({
					watts: s.watts,
					cadence: s.cadence,
					target: free.targetWatts,
					state: free.recording ? 'riding' : 'armed',
				});
			});
			return () => {
				clearInterval(tick);
				off();
			};
		});
	});

	solo.start(deps.trainer, deps.from);
	flags.riding(deps.trainer.name, freeRideLabel(route));
	// The card's “your last road” (#3671); a crew's road is not yours.
	if (!route.borrowed) rememberRoad(route.id);

	// End ride runs at once and Undo takes it back (UX-07): the ride stops
	// counting with its trainer held, and saves when the window closes.
	let closing = $state(false);
	const ending = createEndWindow({
		stop() {
			ended = true;
			closing = true;
			free.disarm();
		},
		resume() {
			ended = false;
			closing = false;
			free.arm();
		},
		settle() {
			closing = false;
			void solo.end();
		},
	});

	return {
		route,
		free,
		solo,
		ghost,
		pacer,
		get watts() {
			return watts;
		},
		/** Metres climbed this ride (TARGETS ride-free-road 3). */
		get climbed() {
			return climbed.m;
		},
		get stale() {
			return !!solo.trainer && now - lastAt > SIGNAL_LOST_MS;
		},
		/** End ride was pressed: the closing card, or the line under a minute. */
		get ended() {
			return ended;
		},
		/** Ended, and Undo can still take it back: nothing is saved yet. */
		get closing() {
			return closing;
		},
		/** End ride: at once, with its undo toast; the save follows the window. */
		end() {
			ending.end();
		},
		/** Let go once the closing card is done with; an End still open saves first. */
		dispose() {
			ending.settle();
			disposeRoot();
		},
	};
}

export type RoadAlone = ReturnType<typeof holdRoadAlone>;
