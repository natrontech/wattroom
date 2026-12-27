// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// An error toast plays the fault cue, and the cues are an AudioContext this
// environment does not have.
vi.mock('#lib/sound/cues.ts', () => ({
	play: () => {},
	playCountdownTick: () => {},
}));

// This environment has no localStorage of its own; the stub is what the
// module's stored choice lands in.
const storage = new Map<string, string>();
vi.stubGlobal('localStorage', {
	getItem: (k: string) => storage.get(k) ?? null,
	setItem: (k: string, v: string) => void storage.set(k, v),
	removeItem: (k: string) => void storage.delete(k),
	clear: () => storage.clear(),
});

// Module state (the enabled flag, the reply registry) is per import, so each
// case gets a fresh module against the window it set up.
async function fresh() {
	vi.resetModules();
	return await import('./notify.svelte');
}
type W = typeof globalThis & { wattroom?: unknown; Notification?: unknown };

beforeEach(() => {
	localStorage.clear();
	Object.defineProperty(document, 'hidden', {
		value: false,
		configurable: true,
	});
	document.hasFocus = () => false; // the rider is elsewhere unless a test says so
});
afterEach(() => {
	delete (globalThis as W).wattroom;
});

describe('in the desktop shell', () => {
	it('is on by default, off only when switched off, and hands the shell the reply field', async () => {
		const sent: unknown[] = [];
		(globalThis as W).wattroom = {
			notify: (n: unknown) => sent.push(n),
			onNotification: () => {},
		};
		let { notify } = await fresh();
		expect(notify.enabled).toBe(true);

		notify.push('Ruben · Velvet Hammer', 'on my way', 'chat-velvet', {
			href: '/r/velvet/chat',
			reply: { placeholder: 'Reply in Velvet Hammer', send: () => {} },
		});
		expect(sent).toEqual([
			{
				title: 'Ruben · Velvet Hammer',
				body: 'on my way',
				tag: 'chat-velvet',
				href: '/r/velvet/chat',
				replyPlaceholder: 'Reply in Velvet Hammer',
			},
		]);

		notify.disable();
		({ notify } = await fresh());
		expect(notify.enabled).toBe(false);
	});

	it('routes a reply to whoever pushed the notification, and a click to its href', async () => {
		let deliver: (p: {
			tag: string;
			href?: string;
			reply?: string;
		}) => void = () => {};
		(globalThis as W).wattroom = {
			notify: () => {},
			onNotification: (cb: typeof deliver) => (deliver = cb),
		};
		const { notify } = await fresh();
		const went: string[] = [];
		const replied: string[] = [];
		notify.listen((href) => went.push(href));
		notify.push('Mara', 'hi', 'dm-mara', {
			href: '/messages/dm/mara',
			reply: { placeholder: 'Reply to Mara', send: (t) => replied.push(t) },
		});

		deliver({ tag: 'dm-mara', href: '/messages/dm/mara', reply: 'coming' });
		expect(replied).toEqual(['coming']);
		expect(went).toEqual([]);
		deliver({ tag: 'dm-mara', href: '/messages/dm/mara' });
		expect(went).toEqual(['/messages/dm/mara']);
	});

	// A refused reply is said (#1815): it used to vanish with nothing shown.
	it('says when a reply from the field was refused, and keeps the words', async () => {
		let deliver: (p: {
			tag: string;
			href?: string;
			reply?: string;
		}) => void = () => {};
		(globalThis as W).wattroom = {
			notify: () => {},
			onNotification: (cb: typeof deliver) => (deliver = cb),
		};
		const { notify } = await fresh();
		const { toasts } = await import('#lib/toast.svelte.ts');
		notify.listen(() => {});
		notify.push('Mara', 'hi', 'dm-mara', {
			href: '/messages/dm/mara',
			reply: {
				placeholder: 'Reply to Mara',
				send: async () => 'You can only message accepted friends.',
			},
		});
		deliver({
			tag: 'dm-mara',
			href: '/messages/dm/mara',
			reply: 'see you at 7',
		});
		await vi.waitFor(() => expect(toasts.items.length).toBeGreaterThan(0));
		const toast = toasts.items.at(-1)!;
		expect(toast.tone).toBe('error');
		expect(toast.text).toContain('You can only message accepted friends.');
		expect(toast.text).toContain('see you at 7');
		expect(toast.href).toBe('/messages/dm/mara');
	});

	// The refusal reaches the rider, not the window they are not looking at
	// (#2157): this path only runs while they are away, by construction.
	it('sends the refusal back out as a notification, and waits with it', async () => {
		vi.useFakeTimers();
		const sent: { tag?: string; body?: string; replyPlaceholder?: string }[] =
			[];
		let deliver: (p: {
			tag: string;
			href?: string;
			reply?: string;
		}) => void = () => {};
		(globalThis as W).wattroom = {
			notify: (n: (typeof sent)[number]) => sent.push(n),
			onNotification: (cb: typeof deliver) => (deliver = cb),
		};
		const { notify } = await fresh();
		const { toasts } = await import('#lib/toast.svelte.ts');
		notify.listen(() => {});
		notify.push('Mara', 'hi', 'dm-mara', {
			href: '/messages/dm/mara',
			reply: {
				placeholder: 'Reply to Mara',
				send: async () => 'You can only message accepted friends.',
			},
		});
		deliver({
			tag: 'dm-mara',
			href: '/messages/dm/mara',
			reply: 'see you at 7',
		});
		await vi.advanceTimersByTimeAsync(0);

		const refusal = sent.at(-1)!;
		expect(refusal.body).toContain('see you at 7');
		expect(refusal.tag, 'a tag of its own, or it replaces the message').toBe(
			'dm-mara:refused',
		);
		// No reply field: the one that just failed would send the same text at
		// the same closed door.
		expect(refusal.replyPlaceholder).toBeUndefined();

		// And the toast is still there when the rider comes back — four
		// seconds into a hidden window is the silence this is about.
		await vi.advanceTimersByTimeAsync(30_000);
		expect(toasts.items.at(-1)?.text).toContain('see you at 7');
		toasts.dismiss(toasts.items.at(-1)!.id);
		vi.useRealTimers();
	});

	it('stays quiet while the window is the front one', async () => {
		const sent: unknown[] = [];
		(globalThis as W).wattroom = {
			notify: (n: unknown) => sent.push(n),
			onNotification: () => {},
		};
		document.hasFocus = () => true;
		const { notify } = await fresh();
		notify.push('Mara', 'hi', 'dm-mara');
		expect(sent).toEqual([]);
	});

	it('sends a test notification in front of the rider, and none once switched off (#1440)', async () => {
		const sent: { tag: string }[] = [];
		(globalThis as W).wattroom = {
			notify: (n: { tag: string }) => sent.push(n),
			onNotification: () => {},
		};
		document.hasFocus = () => true;
		const { notify } = await fresh();
		notify.push('Mara', 'hi', 'dm-mara');
		notify.test();
		expect(sent.map((n) => n.tag)).toEqual(['test']);
		notify.disable();
		notify.test();
		expect(sent).toHaveLength(1);
	});
});

describe('in a browser', () => {
	it('is off until switched on, and needs the permission', async () => {
		const { notify } = await fresh();
		expect(notify.enabled).toBe(false);
		localStorage.setItem('wattroom.notify.v1', '1');
		// Switched on before, but this browser never granted it: still off.
		const again = await fresh();
		expect(again.notify.enabled).toBe(false);
	});
});

// The in-context offer (#1485): shown where a session is planned in one of
// the rider's crews, and only where pressing it could do anything.
describe('the offer to turn them on', () => {
	// lib.dom types Notification as always present; these cases are about the
	// browsers where it is not, so the global goes through a loose record.
	const g = globalThis as unknown as Record<string, unknown>;
	let asked = 0;
	function browser(permission: 'default' | 'granted' | 'denied') {
		asked = 0;
		g.Notification = Object.assign(
			function () {
				/* a constructed notification is not what these cases are about */
			},
			{
				permission,
				requestPermission: async () => {
					asked++;
					return permission === 'default' ? 'granted' : permission;
				},
			},
		);
	}
	afterEach(() => {
		delete g.Notification;
	});

	it('is offered to a browser that has never been asked, and asks nothing until the click', async () => {
		browser('default');
		const { notify } = await fresh();
		expect(notify.offered).toBe(true);
		// Reading the gate is not asking: no dialog without a deliberate press.
		expect(asked).toBe(0);
		await notify.enable();
		expect(asked).toBe(1);
	});

	it('is not offered once notifications are on', async () => {
		browser('granted');
		localStorage.setItem('wattroom.notify.v1', '1');
		const { notify } = await fresh();
		expect(notify.enabled).toBe(true);
		expect(notify.offered).toBe(false);
	});

	it('is not offered where the button could not succeed', async () => {
		// Blocked: this browser will never show the prompt again.
		browser('denied');
		expect((await fresh()).notify.offered).toBe(false);

		// Switched off deliberately — in the shell, where the default is on.
		delete g.Notification;
		(globalThis as W).wattroom = { notify: () => {}, onNotification: () => {} };
		const shell = await fresh();
		shell.notify.disable();
		expect(shell.notify.offered).toBe(false);
		expect((await fresh()).notify.offered).toBe(false);

		// No notifications here at all (iOS Safari in a tab).
		delete (globalThis as W).wattroom;
		expect((await fresh()).notify.offered).toBe(false);
	});

	it('is offered once and, waved away, never again on this device', async () => {
		browser('default');
		const first = await fresh();
		expect(first.notify.offered).toBe(true);
		first.notify.waveOffer();
		expect(first.notify.offered).toBe(false);
		expect((await fresh()).notify.offered).toBe(false);
	});
});

// Chrome on Android throws on `new Notification`, an iPhone's or iPad's
// home-screen app takes it and shows nothing: only the service worker can.
describe('where only the service worker can show one', () => {
	const g = globalThis as unknown as Record<string, unknown>;
	const agent = navigator.userAgent;
	const touchPoints = navigator.maxTouchPoints;
	let shown: { title: string; options: NotificationOptions }[];
	let registered: string[];
	let registration: unknown;
	const Phone = Object.assign(
		function () {
			throw new TypeError('Illegal constructor.');
		},
		{ permission: 'granted', requestPermission: async () => 'granted' },
	);
	function set(
		key: 'userAgent' | 'serviceWorker' | 'maxTouchPoints',
		value: unknown,
	) {
		Object.defineProperty(navigator, key, { value, configurable: true });
	}
	/** A phone; `works` is whether sw.js can be registered on it. */
	function phone(works = true) {
		const ready = {
			showNotification: async (title: string, options: NotificationOptions) =>
				void shown.push({ title, options }),
		};
		set('userAgent', 'Mozilla/5.0 (Linux; Android 15; K) Chrome/143 Mobile');
		set('serviceWorker', {
			ready: Promise.resolve(ready),
			getRegistration: async () => registration,
			register: async (url: string) => {
				if (!works) throw new TypeError('Failed to register');
				registered.push(url);
				registration = ready;
			},
		});
	}
	beforeEach(() => {
		shown = [];
		registered = [];
		registration = undefined;
		Phone.permission = 'granted';
		g.Notification = Phone;
	});
	afterEach(() => {
		delete g.Notification;
		set('userAgent', agent);
		set('maxTouchPoints', touchPoints);
		set('serviceWorker', undefined);
	});

	it('shows it through the worker, registered once, with the tap going to its page', async () => {
		phone();
		localStorage.setItem('wattroom.notify.v1', '1');
		const { notify } = await fresh();
		notify.push('Mara', 'hi', 'dm-mara', {
			href: '/messages/dm/mara',
			icon: 'chat',
		});
		await vi.waitFor(() => expect(shown).toHaveLength(1));
		expect(shown[0].title).toBe('Mara');
		expect(shown[0].options).toMatchObject({
			body: 'hi',
			tag: 'dm-mara',
			icon: '/notify/chat.png',
			data: { url: '/messages/dm/mara' },
		});
		expect(await notify.test()).toBe(true);
		expect(registered).toEqual(['/sw.js']);
	});

	it.each([
		['an iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)', 5],
		['an iPad', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5],
	])(
		'goes through the worker on %s, where the constructor is silent',
		async (_, userAgent, touch) => {
			phone();
			set('userAgent', userAgent);
			set('maxTouchPoints', touch);
			g.Notification = Object.assign(function () {}, {
				permission: 'granted',
				requestPermission: async () => 'granted',
			});
			const { notify } = await fresh();
			expect(await notify.enable()).toBe('granted');
			expect(await notify.test()).toBe(true);
			expect(shown).toHaveLength(1);
		},
	);

	it('falls back to the worker in any other browser whose constructor throws', async () => {
		phone();
		set('userAgent', 'Mozilla/5.0 (X11; Linux x86_64)');
		localStorage.setItem('wattroom.notify.v1', '1');
		const { notify } = await fresh();
		expect(await notify.test()).toBe(true);
		expect(shown).toHaveLength(1);
	});

	it('is not on, and says why, when the worker cannot be made', async () => {
		phone(false);
		const { notify } = await fresh();
		expect(await notify.enable()).toBe('unavailable');
		expect(notify.enabled).toBe(false);
		expect(notify.failed).toBe(true);
		expect((await fresh()).notify.enabled).toBe(false);

		phone();
		expect(await notify.enable()).toBe('granted');
		expect(notify.enabled).toBe(true);
		expect(notify.failed).toBe(false);
	});

	it('answers the test with whether anything was shown', async () => {
		phone(false);
		localStorage.setItem('wattroom.notify.v1', '1');
		const { notify } = await fresh();
		expect(await notify.test()).toBe(false);
		expect(notify.failed).toBe(true);

		phone();
		expect(await notify.test()).toBe(true);
		expect(notify.failed).toBe(false);

		// The permission taken back in the site settings, with the page open.
		Phone.permission = 'denied';
		expect(await notify.test()).toBe(false);
		expect(notify.enabled).toBe(false);
	});

	it('keeps the worker when the last push switch goes off, while in-app ones are on', async () => {
		phone();
		const unregister = vi.fn(async () => true);
		registration = {
			unregister,
			pushManager: { getSubscription: async () => null },
		};
		localStorage.setItem('wattroom.notify.v1', '1');
		localStorage.setItem('wattroom.push.v1', '["dm"]');
		const { notify } = await fresh();
		const { push } = await import('./push.svelte.ts');
		await push.set('key', 'dm', false);
		expect(push.kinds).toEqual([]);
		expect(unregister).not.toHaveBeenCalled();

		notify.disable();
		await push.set('key', 'dm', false);
		expect(unregister).toHaveBeenCalledOnce();
	});
});
