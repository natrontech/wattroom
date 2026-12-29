/**
 * Notifications (#202, ADR-0042): a crew's events reach a rider who is not
 * looking — chat, arrivals, a session starting, a poke.
 *
 * "Not looking" is the tab being hidden OR the window not being the front
 * one: Discord's rule, and the right one for a desktop app whose window sits
 * open behind a film. A focused, visible app speaks for itself.
 *
 * In a browser this is off until the rider flips the switch — browsers demand
 * the gesture for the permission anyway. In the desktop shell it is on unless
 * switched off: whoever installed an app expects it to tap them on the
 * shoulder, and the shell grants the permission itself. There, a click on
 * the notification lands in the conversation and, on macOS, the notification
 * carries a reply field; in a browser a click does the same and there is no
 * reply.
 *
 * On a phone only the service worker (static/sw.js) shows one, with the same
 * tag and the same click: Chrome on Android throws on `new Notification`, and
 * an iPhone's or iPad's home-screen app takes it without a word.
 */
import { detectOS } from '#lib/desktop.ts';
import { toasts } from '#lib/toast.svelte.ts';
const KEY = 'wattroom.notify.v1'; // '1' on, '0' off; the shell's default is on
const OFFER_KEY = 'wattroom.notify-offer.v1'; // 'no' once waved away

interface ShellNotification {
	title: string;
	body: string;
	tag: string;
	href?: string;
	replyPlaceholder?: string;
	/** A picture the shell bundles (desktop/icons/<name>.png); only it names one. */
	icon?: NotificationIcon;
}
/** The one picture a notification may carry: the bubble of a written line (#2696). */
export type NotificationIcon = 'chat';
interface Bridge {
	notify?: (n: ShellNotification) => void;
	onNotification?: (
		cb: (payload: { tag: string; href?: string; reply?: string }) => void,
	) => void;
}
const bridge = () => (globalThis as { wattroom?: Bridge }).wattroom;
const inShell = () => typeof bridge()?.notify === 'function';

function read(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}
function write(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	} catch {
		/* no storage: the choice lasts this page load */
	}
}
const stored = () => read(KEY);
const store = (value: string) => write(KEY, value);
const granted = () =>
	typeof Notification !== 'undefined' && Notification.permission === 'granted';

let enabled = $state(
	inShell() ? stored() !== '0' : stored() === '1' && granted(),
);

// The last attempt to set up or show a notification came to nothing: what
// keeps Settings from saying "On" over a switch that reaches nobody.
let failed = $state(false);

// The in-context offer (#1485), remembered where the switch it flips is
// remembered: per device. A notification permission belongs to one browser,
// so a rider who said no here and rides from a second machine is a rider who
// has not been asked on that one — an account column would call that asked
// and never offer again.
let offerWaved = $state(read(OFFER_KEY) === 'no');

/** How a notification answers back: the placeholder, and where the text goes. */
export interface ReplyTo {
	placeholder: string;
	/**
	 * Sends the text. A STRING result is the refusal and is said out loud
	 * (#1815); anything else — null, a boolean, whatever the caller's own
	 * send returns — is success.
	 */
	send: (text: string) => Promise<unknown> | unknown;
}
const replies = new Map<string, ReplyTo['send']>();
let navigate: (href: string) => void = () => {};

/** Nobody is looking at this window: hidden, or not the front one. */
export function away(): boolean {
	return document.hidden || !document.hasFocus();
}

// A reply from the notification field, and its refusal (#1815): the promise
// used to be voided, so a reply refused — unfriended, too long, offline —
// vanished with nothing said. This is the one path a message could disappear
// on without a trace; now it is a toast that keeps the words and leads to
// the thread.
async function answer(tag: string, href: string | undefined, text: string) {
	const refusal = await replies.get(tag)?.(text);
	if (typeof refusal !== 'string') return;
	const said = `${refusal} Your reply: “${text}”`;
	// The rider is away — that is the only time this path runs at all
	// (ADR-0042) — so the refusal goes back out the way the message came in
	// (#2157). A toast inside a window nobody is looking at was the silence
	// #1815 set out to fix, one layer down: the words existed, four seconds
	// into a hidden tab.
	//
	// No reply field on this one: the field that just failed would send the
	// same text at the same closed door. The href is the thread, where the
	// reply can be typed again.
	void send('Not sent', said, `${tag}:refused`, { href });
	// And for when they come back: this one waits rather than expiring.
	toasts.push(`Not sent — ${said}`, { tone: 'error', href, seconds: 0 });
}

/** A phone or tablet; an iPad says "Macintosh", and no Mac has a touch screen. */
function workerOnly(): boolean {
	const os = detectOS(navigator.userAgent);
	return os === 'phone' || (os === 'mac' && navigator.maxTouchPoints > 1);
}

/** The service worker, registered if nothing has yet, or null where it cannot be. */
async function worker(): Promise<ServiceWorkerRegistration | null> {
	try {
		const { serviceWorker } = navigator;
		if (!(await serviceWorker.getRegistration('/')))
			await serviceWorker.register('/sw.js');
		// Only an active worker shows anything.
		return await serviceWorker.ready;
	} catch {
		return null;
	}
}

/** Whether it was handed over to be shown. */
async function send(
	title: string,
	body: string,
	tag: string,
	opts: { href?: string; reply?: ReplyTo; icon?: NotificationIcon },
): Promise<boolean> {
	if (opts.reply) replies.set(tag, opts.reply.send);
	else replies.delete(tag);
	const shell = bridge();
	if (shell?.notify) {
		shell.notify({
			title,
			body,
			tag,
			href: opts.href,
			replyPlaceholder: opts.reply?.placeholder,
			icon: opts.icon,
		});
		return true;
	}
	// Taken back in the site settings since this page loaded.
	if (!granted()) {
		enabled = false;
		return false;
	}
	const icon = opts.icon && `/notify/${opts.icon}.png`;
	let shown = false;
	try {
		if (workerOnly()) throw new TypeError('only a worker shows one here');
		// tag dedupes a burst into one notification per stream.
		const n = new Notification(title, {
			body,
			tag,
			icon,
		});
		n.onclick = () => {
			window.focus();
			if (opts.href) navigate(opts.href);
			n.close();
		};
		shown = true;
	} catch {
		try {
			const registration = await worker();
			// Dressed as sw.js dresses a push, and its click handler opens `url`.
			await registration?.showNotification(title, {
				body,
				tag,
				icon: icon ?? '/favicon.png',
				badge: '/icons/monochrome-192.png',
				data: { url: opts.href },
			});
			shown = !!registration;
		} catch {
			/* not shown, which is the answer */
		}
	}
	failed = !shown;
	return shown;
}

export const notify = {
	get enabled() {
		return enabled;
	},
	get supported() {
		return inShell() || typeof Notification !== 'undefined';
	},
	/**
	 * In a browser, call from a click — the permission prompt needs the
	 * gesture. Answers with the browser's verdict, so a switch can say
	 * "blocked" instead of offering the same click again (#1330's audit).
	 * 'unavailable' is a phone that allowed them but has no worker to show one.
	 */
	async enable(): Promise<
		'granted' | 'denied' | 'default' | 'shell' | 'unavailable'
	> {
		if (inShell()) {
			enabled = true;
			store('1');
			return 'shell';
		}
		if (typeof Notification === 'undefined') return 'denied';
		const verdict = await Notification.requestPermission();
		// A phone needs the worker to show anything, so it is made ready before
		// the switch says "on".
		failed = verdict === 'granted' && workerOnly() && !(await worker());
		if (failed) return 'unavailable';
		enabled = verdict === 'granted';
		if (enabled) store('1');
		return verdict;
	},
	/** The browser's standing answer, without asking: 'denied' once blocked. */
	get permission(): 'granted' | 'denied' | 'default' | 'unsupported' {
		if (inShell()) return 'granted';
		return typeof Notification === 'undefined'
			? 'unsupported'
			: Notification.permission;
	},
	/** The last attempt to set up or show one failed; a success clears it. */
	get failed() {
		return failed;
	},
	disable() {
		enabled = false;
		failed = false;
		store('0');
	},
	/**
	 * Whether to offer notifications in context (#1485) — where a rider first
	 * sees a session planned in one of their crews, the moment being told
	 * would matter. Only where the button can succeed: possible here, not
	 * already on, not blocked by this browser (it will never ask again), and
	 * not something the rider has switched off or waved away before. The
	 * shell's default of on is covered by `enabled`; a shell rider who
	 * switched it off stored '0' and is not asked again.
	 */
	get offered(): boolean {
		return (
			!offerWaved &&
			notify.supported &&
			!enabled &&
			notify.permission !== 'denied' &&
			stored() !== '0'
		);
	},
	/** Waved away, for good, on this device. */
	waveOffer() {
		offerWaved = true;
		write(OFFER_KEY, 'no');
	},
	/**
	 * Fires only when enabled AND nobody is looking — never over the open
	 * app. `href` is where a click lands; `reply` gives the shell's
	 * notification its answer field.
	 */
	push(
		title: string,
		body: string,
		tag: string,
		opts: { href?: string; reply?: ReplyTo; icon?: NotificationIcon } = {},
	) {
		if (!enabled || typeof document === 'undefined' || !away()) return;
		void send(title, body, tag, opts);
	},
	/**
	 * One notification while the rider IS looking (#1440): the only way to
	 * see what one looks like without asking a friend to message you — and,
	 * in the shell, what puts the OS permission prompt in front of them now
	 * rather than the first time a message lands while they are elsewhere.
	 * Answers whether it was shown.
	 */
	async test(): Promise<boolean> {
		if (!enabled) return false;
		return send(
			'WattRoom',
			'Notifications work. A message, an arrival, a session starting or a poke reaches you like this while the app is behind another window.',
			'test',
			{ href: '/settings/data' },
		);
	},
	/**
	 * Once, from the layout: how to navigate, and the shell's clicks and
	 * replies coming back. A reply goes to whoever pushed the notification;
	 * a click goes to its href.
	 */
	listen(go: (href: string) => void) {
		navigate = go;
		bridge()?.onNotification?.(({ tag, href, reply }) => {
			if (reply) void answer(tag, href, reply);
			else if (href) navigate(href);
		});
	},
};
