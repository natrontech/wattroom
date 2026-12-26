import { MaxCadence, MaxHeartRate, MaxWatts } from '#lib/protocol.ts';

interface Numbers {
	watts?: number;
	cadence?: number;
	heartRate?: number;
}

/**
 * A reading no rider can produce is a bad packet, not a number. The server
 * takes a ride's seconds within these bounds and refuses the whole ride over
 * one outside them, so one such packet cost every second of it.
 *
 * Power and cadence hold the reading before, for the one packet. A power meter
 * may report a few negative watts on the reverse stroke: that is 0. A heart
 * rate out of bounds is no reading, which lets another source speak.
 */
export function createPlausible() {
	let watts = 0;
	let cadence = 0;

	return function plausible<T extends Numbers>(reading: T): T {
		const out = { ...reading };
		if (out.watts !== undefined)
			out.watts = watts = out.watts > MaxWatts ? watts : Math.max(0, out.watts);
		if (out.cadence !== undefined)
			out.cadence = cadence =
				out.cadence > MaxCadence ? cadence : Math.max(0, out.cadence);
		if (
			out.heartRate !== undefined &&
			(out.heartRate < 0 || out.heartRate > MaxHeartRate)
		)
			out.heartRate = undefined;
		return out;
	};
}
