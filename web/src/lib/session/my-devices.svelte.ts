/**
 * What this screen has paired, read once for the shell: the chip on your row
 * at the sidebar's foot, the Pair line under Home's Ride and the first-run
 * step. One read, so the three never disagree with the Devices page, which
 * reads the same slots.
 */
import { canSimulate } from '#lib/ble/can-simulate.ts';
import { channelConnection } from '#lib/channel/connection.svelte.ts';
import { device } from '#lib/device.svelte.ts';
import { soloTrainer } from '#lib/ride/solo-trainer.svelte.ts';
import {
	heldTrainer,
	type PairState,
	sensorState,
} from '#lib/session/sensor-status.ts';

export const myDevices = {
	/** No Web Bluetooth (an iPhone, Firefox): nothing here can pair, so
	 *  nothing offers to. */
	get canPair(): boolean {
		return device.bluetooth || canSimulate();
	},
	get trainer(): PairState {
		return heldTrainer(soloTrainer(), channelConnection.current?.ride).state;
	},
	get heart(): PairState {
		return sensorState('heart-rate');
	},
};
