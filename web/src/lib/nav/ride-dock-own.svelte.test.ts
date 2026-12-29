import { beforeEach, describe, expect, it, vi } from 'vitest';

const own = vi.hoisted(() => ({
	riding: true,
	session: {
		state: 'autopaused',
		trainerStatus: 'disconnected',
		repair: vi.fn(),
	},
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/state', () => ({ page: { url: new URL('http://x/') } }));
vi.mock('#lib/channel/connection.svelte.ts', () => ({ channelConnection: {} }));
vi.mock('#lib/ride/the-ride.svelte.ts', () => ({
	theRide: {
		alone: false,
		channel: { riding: true, stale: true, ownRide: own },
	},
}));
import { rideDock } from './ride-dock.svelte';

// It took the channel's trainer, so the channel's own status has none to miss.
describe('your own workout in a voice channel, from another page', () => {
	beforeEach(() => void (own.riding = true));

	it('says it waits for the trainer, and pairs into that ride', () => {
		expect(rideDock.status).toMatchObject({
			text: 'Paused, trainer lost',
			action: 'Pair again',
			alert: true,
		});
		const next = {} as never;
		rideDock.repair(next);
		expect(own.session.repair).toHaveBeenCalledWith(next);
	});

	it("leaves the channel's ride to the channel's own status", () => {
		own.riding = false;
		expect(rideDock.status).toBeNull();
	});
});
