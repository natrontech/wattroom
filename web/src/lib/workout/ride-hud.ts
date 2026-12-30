import type { TrainerSample } from '#lib/ble/trainer.ts';
import { publishHud, type HudSnapshot } from '#lib/hud/feed.ts';
import type { RoadReadout } from '#lib/road/readout.ts';
import { signalLost, type RideState } from './ride-state';

/**
 * A solo ride's HUD feed (ADR-0041, #1665): the session publishes, not the
 * screen, so the floating window follows the ride off /ride — and carries
 * the fault the screen would be shouting about.
 */
export function createRideHud(ride: {
	label: string;
	state: () => RideState;
	sample: () => TrainerSample | null;
	target: () => number;
	remaining: () => number;
	/** Seconds ridden, for a ride with no end to count down to (#4277). */
	elapsed?: () => number | undefined;
	/** The block they are in, for a ride on a workout. */
	block?: () => HudSnapshot['block'];
	ridingSince: () => number | undefined;
	now: () => number;
	/** Where on its road, for a ride on one (#3639). */
	road?: () => RoadReadout | undefined;
	speedKph?: () => number;
	map?: () => HudSnapshot['map'] | null;
}) {
	return function publish() {
		const state = ride.state();
		if (state === 'idle' || state === 'countdown' || state === 'done') return;
		const sample = ride.sample();
		publishHud({
			watts: sample?.watts ?? 0,
			cadence: sample?.cadence,
			heartRate: sample?.heartRate,
			target: ride.target(),
			remaining: Math.max(0, ride.remaining()),
			elapsed: ride.elapsed?.(),
			label: ride.label,
			block: ride.block?.(),
			road: ride.road?.(),
			speedKph: state === 'autopaused' ? 0 : ride.speedKph?.(),
			map: ride.map?.() ?? undefined,
			// The rule both riding pages draw their banner from (#2158) — the
			// HUD used to need a first sample, so the rider who alt-tabbed
			// away from a trainer that never sends watts had the one surface
			// they were looking at saying nothing at all (#2200).
			fault: signalLost({ state, sample }, ride.ridingSince(), ride.now())
				? 'trainer'
				: undefined,
		});
	};
}
