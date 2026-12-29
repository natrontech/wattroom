/**
 * The page's Web Bluetooth, and a fresh one when the browser stopped
 * answering on it.
 *
 * Chrome on a Mac forgets a device it has not heard advertise for three
 * minutes, checked twice a second from the moment the link drops. A connect()
 * waiting right then is dropped unanswered, which ends the document's whole
 * Bluetooth connection: every later call on it, requestDevice() included,
 * waits for ever, and every other device paired on the page goes silent
 * without an event. Only another document gets a new one, so an empty frame
 * is made and the next pairing goes through its navigator.
 */
let fresh: { bluetooth: Bluetooth; frame: HTMLIFrameElement } | undefined;

/** What Bluetooth calls go through from here on. */
const current = (): Bluetooth | undefined =>
	fresh?.bluetooth ?? navigator.bluetooth;

/** Everyone holding a device on the current one: told once, when it is lost. */
let holders = new Set<() => void>();

/**
 * `lost` runs if the browser stops answering: the device is out of reach for
 * good, and has to be picked again. Returns the way to stop listening.
 */
export function onBluetoothLost(lost: () => void): () => void {
	used = true;
	const mine = holders;
	mine.add(lost);
	return () => mine.delete(lost);
}

/** Two of these without an answer, so one long stall of the page is not one. */
const ANSWER_MS = 1_500;

/** How often a dropout, or a pairing under way, asks. */
export const CHECK_MS = 2_000;

const wait = (ms: number) =>
	new Promise<false>((resolve) => setTimeout(() => resolve(false), ms));

let checking: Promise<void> | undefined;

/** Ask the browser something it always answers, and start afresh if it does not. */
export function checkBluetooth(): Promise<void> {
	return (checking ??= check().finally(() => (checking = undefined)));
}

async function check(): Promise<void> {
	const answer = current()
		?.getAvailability?.()
		.then(
			() => true,
			() => true,
		);
	if (!answer) return;
	for (let i = 0; i < 2; i++)
		if (await Promise.race([answer, wait(ANSWER_MS)])) return;
	console.error('[ble] the browser stopped answering — starting afresh');
	// Made now and not at the next press: a frame younger than the press does
	// not count as pressed, and the browser refuses it the chooser.
	const frame = document.createElement('iframe');
	frame.hidden = true;
	frame.title = 'Bluetooth';
	document.body.append(frame);
	const bluetooth = frame.contentWindow?.navigator.bluetooth;
	if (!bluetooth) return frame.remove();
	const old = fresh?.frame;
	fresh = { bluetooth, frame };
	const told = holders;
	holders = new Set();
	for (const lost of told) lost();
	old?.remove();
}

/**
 * Hang up on a device that was given up: it may still be linked, where the
 * browser was only slow. On a Bluetooth that is gone this may throw.
 */
export function letGo(device: BluetoothDevice | undefined): void {
	try {
		device?.gatt?.disconnect();
	} catch {
		/* nothing left to hang up on */
	}
}

/** A device was held on this page, so its Bluetooth may have been lost since. */
let used = false;

/**
 * `work` on a device, or a failure once the browser stopped answering: it
 * never settles then. Asked every CHECK_MS while the work waits, except for a
 * page's first pairing: a browser still starting its Bluetooth may answer
 * late, and nothing has been able to break it yet.
 */
export async function untilLost<T>(work: Promise<T>): Promise<T> {
	let stop = () => {};
	let waiting = true;
	const lost = new Promise<never>((_, reject) => {
		const fail = () =>
			reject(new Error('Bluetooth had stopped on this page. Try again now.'));
		const mine = holders;
		mine.add(fail);
		stop = () => mine.delete(fail);
	});
	const ask = async () => {
		while (waiting && used) {
			await checkBluetooth();
			await wait(CHECK_MS);
		}
	};
	void ask();
	try {
		return await Promise.race([work, lost]);
	} finally {
		waiting = false;
		stop();
	}
}

/** The browser's chooser, on whichever Bluetooth still answers. */
export const requestDevice = (
	options: RequestDeviceOptions,
): Promise<BluetoothDevice> => untilLost(current()!.requestDevice(options));
