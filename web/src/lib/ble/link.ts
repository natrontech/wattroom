/**
 * Whose a device's link is. A page has one BluetoothDevice and one GATT link
 * per unit, however many drivers hold it: a trainer paired again mid-ride, or
 * one power meter picked for watts and for cadence. gatt.disconnect() hangs
 * up on all of them, so a driver goes through here.
 */
interface Driver {
	readonly status: 'disconnected' | 'connecting' | 'connected';
}

/** Per device, the driver each service was last paired through. */
const holders = new WeakMap<BluetoothDevice, Map<number, Driver>>();

/** The driver holding this service of the device, if any. */
export const linkHolder = (
	device: BluetoothDevice,
	service: number,
): Driver | undefined => holders.get(device)?.get(service);

/** `driver` holds it from here on. */
export function takeLink(
	device: BluetoothDevice,
	service: number,
	driver: Driver,
): void {
	const held = holders.get(device) ?? new Map<number, Driver>();
	holders.set(device, held.set(service, driver));
}

/** Hang up, unless another driver took it over or is live on it. */
export function hangUp(
	device: BluetoothDevice | undefined,
	service: number,
	driver: Driver,
): void {
	// Given up with the page's Bluetooth (bluetooth.ts): nothing is left to hang up.
	if (!device) return;
	for (const [held, other] of holders.get(device) ?? []) {
		if (other === driver) continue;
		if (held === service || other.status === 'connected') return;
	}
	device.gatt?.disconnect();
}

/** `driver` is done with it: let go, and hang up if nobody else is on it. */
export function leaveLink(
	device: BluetoothDevice,
	service: number,
	driver: Driver,
): void {
	if (linkHolder(device, service) === driver)
		holders.get(device)!.delete(service);
	hangUp(device, service, driver);
}

/**
 * How long one attach may wait for the link, and again for what follows it. A
 * GATT connect waits for ever for a trainer that does not answer, and a loop
 * waiting on it never tried again: past this the attempt is given up and the
 * next wait begins.
 */
export const ATTEMPT_MS = 20_000;

/**
 * One attach, given up after ATTEMPT_MS without the link, or ATTEMPT_MS after
 * it said `linked`: a trainer that comes back late in the wait gets its whole
 * time to set up, and is not hung up on. Given up, `mine` is aborted, `drop`
 * lets go of the link, and it fails. The attempt itself may still finish
 * later, and must find out from its signal that it is no longer wanted. One
 * overtaken by a newer attach ends quietly instead: the link, and how it went,
 * are that one's.
 */
export function capped(
	attempt: (linked: () => void) => Promise<void>,
	mine: AbortController,
	drop: () => void,
): Promise<void> {
	return new Promise((resolve, reject) => {
		const giveUp = () => {
			if (mine.signal.aborted) return resolve();
			reject(
				new Error('No answer over Bluetooth. Check it is on, then try again.'),
			);
			mine.abort();
			drop();
		};
		let cap = setTimeout(giveUp, ATTEMPT_MS);
		const linked = () => {
			if (mine.signal.aborted) return;
			clearTimeout(cap);
			cap = setTimeout(giveUp, ATTEMPT_MS);
		};
		attempt(linked)
			.then(resolve, reject)
			.finally(() => clearTimeout(cap));
	});
}
