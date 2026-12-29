/**
 * Web Push on this device (server/internal/push): notifications while
 * WattRoom is closed, one opt-in switch per kind in Settings. The first
 * switch turned on registers the service worker (static/sw.js); turning the
 * last one off unregisters it, unless in-app notifications are on: on a phone
 * they are shown through the same worker (notify.svelte.ts).
 *
 * The server holds the subscription and the kinds; this device remembers
 * which kinds it asked for, so a subscription the server dropped (its push
 * service said 410) or a key the server rotated is renewed at the next start
 * without asking the rider again.
 */
import { api } from '#lib/api.ts';
import { shellVersion } from '#lib/desktop.ts';
import { notify } from '#lib/notify.svelte.ts';

export type PushKind = 'dm' | 'session' | 'call';

const KEY = 'wattroom.push.v1';

/** The kinds after one switch moved, in a stable order. */
export function toggled(
	kinds: PushKind[],
	kind: PushKind,
	on: boolean,
): PushKind[] {
	const all: PushKind[] = ['dm', 'session', 'call'];
	return all.filter((k) => (k === kind ? on : kinds.includes(k)));
}

/** A base64url VAPID key as the bytes PushManager takes. */
export function keyBytes(key: string): Uint8Array<ArrayBuffer> {
	const b64 = key.replace(/-/g, '+').replace(/_/g, '/');
	const raw = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
	return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
	if (!a || a.byteLength !== b.length) return false;
	const bytes = new Uint8Array(a);
	return bytes.every((v, i) => v === b[i]);
}

function stored(): PushKind[] {
	try {
		const kinds = JSON.parse(localStorage.getItem(KEY) ?? '[]');
		return Array.isArray(kinds) ? kinds : [];
	} catch {
		return [];
	}
}

function store(kinds: PushKind[]) {
	try {
		if (kinds.length) localStorage.setItem(KEY, JSON.stringify(kinds));
		else localStorage.removeItem(KEY);
	} catch {
		// Private mode: the switches hold for this visit only.
	}
}

let kinds = $state<PushKind[]>(typeof window === 'undefined' ? [] : stored());
let error = $state<string | null>(null);
let busy = $state(false);

/** This browser can take a push: a worker, a push manager, and no shell. */
function supported(): boolean {
	return (
		typeof navigator !== 'undefined' &&
		'serviceWorker' in navigator &&
		typeof window !== 'undefined' &&
		'PushManager' in window &&
		'Notification' in window &&
		// Electron has no push service behind PushManager: the desktop app
		// notifies while it runs (notify.svelte.ts), and that is all it can.
		!shellVersion()
	);
}

/** The subscription for key, made or renewed; the permission is asked first. */
async function subscription(key: string): Promise<PushSubscription> {
	const registration = await navigator.serviceWorker.register('/sw.js');
	const ready = await navigator.serviceWorker.ready;
	const bytes = keyBytes(key);
	let sub = await ready.pushManager.getSubscription();
	if (sub && !sameKey(sub.options.applicationServerKey, bytes)) {
		await sub.unsubscribe();
		sub = null;
	}
	return (
		sub ??
		(await (registration.active ? registration : ready).pushManager.subscribe({
			userVisibleOnly: true,
			applicationServerKey: bytes,
		}))
	);
}

async function save(sub: PushSubscription, next: PushKind[]) {
	const json = sub.toJSON();
	return api('/api/push/subscription', {
		method: 'PUT',
		json: { endpoint: json.endpoint, keys: json.keys, kinds: next },
	});
}

async function off() {
	const registration = await navigator.serviceWorker.getRegistration('/');
	const sub = await registration?.pushManager.getSubscription();
	if (sub) {
		await api('/api/push/subscription', {
			method: 'DELETE',
			json: { endpoint: sub.endpoint },
		});
		await sub.unsubscribe();
	}
	if (!notify.enabled) await registration?.unregister();
}

export const push = {
	get supported() {
		return supported();
	},
	get kinds() {
		return kinds;
	},
	get error() {
		return error;
	},
	get busy() {
		return busy;
	},
	get blocked() {
		return supported() && Notification.permission === 'denied';
	},
	/** One switch, from a click: the permission prompt needs the gesture. */
	async set(key: string, kind: PushKind, on: boolean): Promise<void> {
		const next = toggled(kinds, kind, on);
		error = null;
		busy = true;
		try {
			if (!next.length) {
				await off();
			} else {
				if ((await Notification.requestPermission()) !== 'granted') {
					error =
						'This browser blocks notifications from WattRoom. Allow them in its site settings, then try again.';
					return;
				}
				const res = await save(await subscription(key), next);
				if (!res.ok) {
					error = res.error.message;
					return;
				}
			}
			kinds = next;
			store(next);
		} catch {
			// Chrome's and Firefox's private windows have no push service, and
			// Chrome deliberately hides that until subscribe fails.
			error =
				'This browser could not set up notifications. A private window never can; in a normal one, try again.';
		} finally {
			busy = false;
		}
	},
	/**
	 * At start: what this device asked for, told to the server again. Quiet
	 * on any failure, and never a prompt: without the permission it does
	 * nothing.
	 */
	async sync(key: string): Promise<void> {
		if (!kinds.length || !supported() || Notification.permission !== 'granted')
			return;
		try {
			await save(await subscription(key), kinds);
		} catch {
			// The switches in Settings say what is on; a retry is the next start.
		}
	},
};
