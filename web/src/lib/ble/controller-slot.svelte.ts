import { createObcController, type Controller } from './controller';
import type { ObcAction, ObcEdge, ObcFeel } from './obc';
import { pairError } from './pair-error';
import type { SensorStatus } from './sensor';
import type { GearInput } from '#lib/ride/gears-enabled.ts';

/** How the paired shifter reached WattRoom: Web Bluetooth, or the shell's network socket (#3336). */
export type ShifterInput = Extract<GearInput, 'obc' | 'obc-net'>;

/**
 * The paired shifter, shared across the app like the sensors (#3335): a
 * rider pairs it before the ride and it presses whichever ride shifts. One
 * slot; nothing persists, since a Web Bluetooth grant does not survive a
 * reload.
 */
let status = $state<SensorStatus>('disconnected');
let name = $state<string>();
let error = $state<string>();
let pairing = $state(false);
let input = $state<ShifterInput>('obc');
let held: { controller: Controller; release: () => void } | undefined;
const actionCbs = new Set<(action: ObcAction, edge: ObcEdge) => void>();

/** Hang up first, so its held buttons let go through the subscriptions. */
async function release(): Promise<void> {
	const was = held;
	held = undefined;
	if (!was) return;
	await was.controller.disconnect();
	was.release();
}

export const shifterSlot = {
	get status() {
		return status;
	},
	get name() {
		return name;
	},
	get error() {
		return error;
	},
	get pairing() {
		return pairing;
	},
	/** Which input the shifter is, for its gears switch; kept until the next pair, so a drop goes out under it. */
	get input() {
		return input;
	},

	async pair(
		make: () => Controller = createObcController,
		via: ShifterInput = 'obc',
	): Promise<void> {
		if (pairing) return;
		await release();
		input = via;
		error = undefined;
		name = undefined;
		pairing = true;
		const controller = make();
		const offs = [
			controller.onStatus((next) => {
				status = next;
				// Unasked: a release lets go of it first.
				if (next === 'disconnected' && !pairing && held)
					error = 'Your shifter is gone. Pair it again.';
			}),
			controller.onAction((action, edge) => {
				for (const cb of actionCbs) cb(action, edge);
			}),
		];
		held = { controller, release: () => offs.forEach((off) => off()) };
		try {
			await controller.connect();
			name = controller.name;
		} catch (cause) {
			await release();
			status = 'disconnected';
			error = pairError(cause);
		} finally {
			pairing = false;
		}
	},

	async forget(): Promise<void> {
		await release();
		status = 'disconnected';
		name = undefined;
		error = undefined;
	},

	/** Every press from whichever controller is paired now or later. Returns unsubscribe. */
	onAction(cb: (action: ObcAction, edge: ObcEdge) => void): () => void {
		actionCbs.add(cb);
		return () => actionCbs.delete(cb);
	},

	/**
	 * A key that runs a controller's navigation (#4563): D, B and N press
	 * Select, Back and Menu through the same listeners, so a Click V2 in
	 * keystroke mode does what it does over network mode.
	 */
	run(action: ObcAction): void {
		for (const cb of actionCbs) cb(action, 'down');
		for (const cb of actionCbs) cb(action, 'up');
	},

	/** A gear moved or met an end: the controller's own vibration. */
	feel(feel: ObcFeel): void {
		held?.controller.feel(feel);
	},
};
