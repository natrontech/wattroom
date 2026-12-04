import { sameOriginPath } from './same-origin';

/**
 * An installed WattRoom launched again while it is open (a shortcut, a
 * link the OS hands it): the manifest's `launch_handler` is
 * `focus-existing`, so Chrome focuses the window that is already up and
 * passes the address here instead of loading it over the page. Loading it
 * would drop the call and put the ride behind "Leave site?"; a client
 * navigation keeps both.
 */

/** The in-app path a launch asked for, or null when there is nothing to do. */
export function launchPath(
	target: string | undefined,
	here: { origin: string; path: string },
): string | null {
	if (!target) return null;
	let url: URL;
	try {
		url = new URL(target);
	} catch {
		return null;
	}
	if (url.origin !== here.origin) return null;
	const path = url.pathname + url.search + url.hash;
	// The cold launch queues its own address too: the page already there.
	if (path === here.path || !sameOriginPath(path, here.origin)) return null;
	return path;
}

type LaunchQueue = {
	setConsumer(consume: (params: { targetURL?: string }) => void): void;
};

/** Once, from the app's layout. A no-op without a launch queue or a worker. */
export function listenForLaunches(go: (path: string) => void): void {
	const queue = (globalThis as { launchQueue?: LaunchQueue }).launchQueue;
	queue?.setConsumer(({ targetURL }) => {
		const path = launchPath(targetURL, {
			origin: location.origin,
			path: location.pathname + location.search + location.hash,
		});
		if (path) go(path);
	});
	// A tapped Web Push hands an open window its address (static/sw.js).
	navigator.serviceWorker?.addEventListener('message', (event) => {
		const to = (event.data as { wattroomGo?: unknown } | null)?.wattroomGo;
		if (typeof to !== 'string') return;
		const path = launchPath(new URL(to, location.origin).href, {
			origin: location.origin,
			path: location.pathname + location.search + location.hash,
		});
		if (path) go(path);
	});
}
