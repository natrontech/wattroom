/**
 * What this screen has paired, read once for the shell: the chip on your row
 * at the sidebar's foot, the Pair line under Home's Ride and the first-run
 * step. One read, so the three never disagree. A ride under way comes first;
 * the Devices page says "On your ride" for its trainer then.
 */
import { canSimulate } from '#lib/ble/can-simulate.ts';
import { channelConnection } from '#lib/channel/connection.svelte.ts';
import { device } from '#lib/device.svelte.ts';
import { soloTrainer } from '#lib/ride/solo-trainer.svelte.ts';
import { theRide } from '#lib/ride/the-ride.svelte.ts';
import {
	heldTrainer,
	type PairState,
	sensorState,
} from '#lib/session/sensor-status.ts';

/**
 * The trainer a workout or a road ride under way holds itself (ADR-0093):
 * Start took it out of the slots, which read as nothing paired. Undefined
 * when no such ride runs.
 */
function riddenTrainer(): PairState | undefined {
	const own = theRide.channel?.ownRide;
	const ride = theRide.alone
		? (theRide.road?.solo ?? theRide.session)
		: own?.riding
			? own.session
			: null;
	if (!ride) return undefined;
	if (ride.trainerStatus === 'connected') return 'connected';
	return ride.trainerStatus === 'connecting' ? 'reconnecting' : 'failed';
}

export const myDevices = {
	/** No Web Bluetooth (an iPhone, Firefox): nothing here can pair, so
	 *  nothing offers to. */
	get canPair(): boolean {
		return device.bluetooth || canSimulate();
	},
	get trainer(): PairState {
		return (
			riddenTrainer() ??
			heldTrainer(soloTrainer(), channelConnection.current?.ride).state
		);
	},
	get heart(): PairState {
		return sensorState('heart-rate');
	},
};
