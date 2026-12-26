/**
 * Turning a ride the browser buffered but never finished into something the
 * server will take (#1057).
 *
 * Two endpoints, two shapes, and the difference between them is exactly the
 * kind of field rename that breaks silently: the .fit export wants a `second`
 * per sample and spells the strap `heartRate`, while the ride upload wants
 * neither the index nor that spelling. Both were inline in the ride screen with
 * nothing checking them.
 */
import { createPlausible } from '#lib/ble/plausible.ts';
import { confirm } from '#lib/confirm.svelte.ts';
import { toLocalInput } from '#lib/components/when.ts';
import { MaxRoadStepM, MaxRouteMeters } from '#lib/protocol.ts';
import type { BufferedSample, RideMeta } from './buffer';

export type RecoveredRide = RideMeta & { samples: BufferedSample[] };

/** One second of a ride, as a .fit row is made of it. */
export interface FitSecond {
	/** The wall second; absent, the row's index is. */
	second?: number;
	watts: number;
	cadence: number;
	heartRate: number;
	/** On a road: metres along it, and the height there. */
	m?: number;
	alt?: number;
}

/**
 * POST /api/rides/export's rows: an explicit second each, and on a road the
 * distance ridden and the height, so a .fit kept by hand has the km and the
 * climbing a saved ride has. The encoder takes `m` as distance from the
 * first row and only forward, so it gets the metres ridden, never the place
 * on the road: a lap ridden back counts down there, and a new lap starts
 * again from its start. A step further than one sample goes is that new
 * lap, as the ride's recap reads it (road-recap.ts), and adds nothing.
 */
export function fitRows(samples: readonly FitSecond[]) {
	const plausible = createPlausible();
	const road = samples.some((s) => (s.m ?? 0) > 0);
	let ridden = 0;
	let alt = samples.find((s) => s.alt !== undefined)?.alt ?? 0;
	return samples.map((sample, index) => {
		if (road && index > 0) {
			const step = Math.abs((sample.m ?? 0) - (samples[index - 1].m ?? 0));
			if (step <= MaxRoadStepM) ridden += step;
		}
		alt = sample.alt ?? alt;
		// The encoder refuses the whole ride over one bad packet, too.
		const { watts, cadence, heartRate } = plausible({
			watts: sample.watts,
			cadence: sample.cadence,
			heartRate: sample.heartRate as number | undefined,
		});
		return {
			second: sample.second ?? index,
			watts,
			cadence,
			heartRate: heartRate ?? 0,
			...(road && { m: Math.min(ridden, MaxRouteMeters), alt }),
		};
	});
}

/** POST /api/rides/export — the .fit encoder wants an explicit second per row. */
export function exportPayload(ride: RecoveredRide) {
	return {
		startedAt: new Date(ride.startedAt).toISOString(),
		samples: fitRows(ride.samples),
	};
}

/**
 * Whether the card may offer "Save to your account". A ride buffered before
 * #794 has no workout to save, and an offer you cannot act on is not an offer.
 * A ride buffered before #2805 names no rider, and filing it would put whoever
 * rode it — their heart rate included — into whoever is signed in now: it can
 * still be downloaded, never saved. Nor is a ride the server refused for good
 * (#4600): Save would only be refused again.
 */
export function canSave(
	ride: RecoveredRide,
): ride is RecoveredRide & { workoutJson: string; ownerId: string } {
	return !!ride.workoutJson && !!ride.ownerId && !ride.refused;
}

/** The ride upload, for a ride the card may save. */
export function uploadPayload(ride: RecoveredRide) {
	if (!canSave(ride)) return null;
	return {
		workoutName: ride.workoutName,
		workoutJson: ride.workoutJson,
		startedAt: new Date(ride.startedAt).toISOString(),
		samples: ride.samples.map((sample) => ({
			watts: sample.watts,
			cadence: sample.cadence,
			hr: sample.heartRate,
			bias: sample.bias,
			clock: sample.clock,
			released: sample.released,
			...(sample.m !== undefined && { m: sample.m, alt: sample.alt }),
			...(sample.lap && { lap: sample.lap }),
			...(sample.reverse && { reverse: true }),
		})),
		// A free ride on a road saves against its route (#3027). How the
		// trainer was driven is known only to a ride that reached End ride
		// (#4600); a crash's went with the page, so its time is not claimed.
		...(ride.routeId && { routeId: ride.routeId }),
		...(ride.routeId && ride.drive && { drive: ride.drive }),
	};
}

/**
 * Where a recovered ride on a road stopped, to carry on from (#3027): the
 * route and the last metre it recorded. Null for any other ride.
 */
export function resumeAt(
	ride: RecoveredRide,
): { routeId: string; m: number } | null {
	const last = ride.samples.at(-1);
	// ponytail: a ride past its first lap reached the road's end; there is
	// nowhere up the road to carry on to, and a resume rides forward only.
	if (!ride.routeId || last?.m === undefined || last.lap) return null;
	return { routeId: ride.routeId, m: last.m };
}

/** The filename a rider gets: the day the ride happened, not the day they saved it. */
export function exportFilename(ride: RecoveredRide): string {
	const day = toLocalInput(new Date(ride.startedAt)).slice(0, 10);
	return `wattroom-recovered-${day}.fit`;
}

/** Minutes recorded, as the card says it. */
export function recordedMinutes(ride: RecoveredRide): number {
	return Math.round(ride.samples.length / 60);
}

/**
 * What discarding takes, and the ways to keep it instead — only the ways the
 * card is actually offering: `canSave` decides whether "Save to your account"
 * renders at all. Naming a button that is not there is the same fault as
 * rendering one that will fail (errors.md).
 */
export function discardBody(ride: RecoveredRide): string {
	const keep = canSave(ride)
		? 'Save it to your account or download the .fit first'
		: 'Download the .fit first';
	return `“${ride.workoutName}”, ${recordedMinutes(ride)} min recorded — these samples are on this device and nowhere else, so discarding deletes the only copy. ${keep} if you want to keep it.`;
}

/**
 * The ask before a discard (errors.md, #1493). This is the file's original
 * confirm case rather than its third one — the samples are destroyed — and
 * /history's "Clear device rides" already asks the same question about the
 * same data; one card offering it in one click was the inconsistency.
 */
export function confirmDiscard(ride: RecoveredRide): Promise<boolean> {
	return confirm({
		title: 'Discard the recovered ride?',
		body: discardBody(ride),
		action: 'Discard it',
	});
}
