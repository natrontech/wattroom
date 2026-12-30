import { beforeEach, describe, expect, it, vi } from 'vitest';

const ride = vi.hoisted(() => ({
	alone: false,
	road: null as unknown,
	session: null as unknown,
	channel: null as unknown,
}));
const slot = vi.hoisted(() => ({ trainer: null as unknown }));
vi.mock('#lib/ride/the-ride.svelte.ts', () => ({ theRide: ride }));
vi.mock('#lib/ride/solo-trainer.svelte.ts', () => ({
	soloTrainer: () => slot,
}));
vi.mock('#lib/channel/connection.svelte.ts', () => ({
	channelConnection: { current: null },
}));

import { myDevices } from './my-devices.svelte.ts';

// Start takes the trainer out of its slot, so mid-ride the sidebar's chip and
// Home said "not paired" beside the ride's own live watts.
describe('the trainer this screen holds', () => {
	beforeEach(() => {
		Object.assign(ride, {
			alone: false,
			road: null,
			session: null,
			channel: null,
		});
		slot.trainer = null;
	});

	it('is the slot’s while nothing rides', () => {
		expect(myDevices.trainer).toBe('idle');
		slot.trainer = { name: 'KICKR' };
		expect(myDevices.trainer).toBe('connected');
	});

	it.each([
		['connected', 'connected'],
		['connecting', 'reconnecting'],
		['disconnected', 'failed'],
	])('is the ride’s while one runs alone: %s', (trainerStatus, state) => {
		ride.alone = true;
		ride.session = { trainerStatus };
		expect(myDevices.trainer, 'a workout').toBe(state);
		ride.session = null;
		ride.road = { solo: { trainerStatus } };
		expect(myDevices.trainer, 'a free ride on a road').toBe(state);
	});

	it('is your own workout’s in a voice channel, then the slot’s again', () => {
		const session = { trainerStatus: 'connected' };
		ride.channel = { ownRide: { riding: true, session } };
		expect(myDevices.trainer).toBe('connected');
		// Its summary keeps the session; the trainer went back.
		ride.channel = { ownRide: { riding: false, session } };
		expect(myDevices.trainer).toBe('idle');
	});
});
