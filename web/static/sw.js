// WattRoom's service worker (WATTROOM.md "Notifications"): it shows a Web
// Push and opens WattRoom when a notification is tapped, and does nothing
// else. No fetch handler and no cache, so every page and asset comes from the
// network as if it were not here, and the deploy guard keeps owning reloads.
// It is registered only once a rider turns a push switch on
// (lib/push.svelte.ts), or in-app notifications on a phone, where only a
// worker can show one (lib/notify.svelte.ts).

// A new copy takes over push at once. With no fetch handler, nothing a page
// loads changes hands, and no page reloads for it.
self.addEventListener('install', () => self.skipWaiting());

// Every push is shown: a browser revokes a subscription that receives pushes
// it does not show. The server sends nothing while a screen is in view.
self.addEventListener('push', (event) => {
	let msg = {};
	try {
		msg = event.data?.json() ?? {};
	} catch {
		// Not ours to read: still a notification, so the subscription stands.
	}
	event.waitUntil(
		self.registration.showNotification(msg.title || 'WattRoom', {
			body: msg.body || '',
			// The in-app notification's own tag: one notification, not two.
			tag: msg.tag || undefined,
			data: { url: typeof msg.url === 'string' ? msg.url : '/' },
			icon: '/favicon.png',
			badge: '/icons/monochrome-192.png',
		}),
	);
});

// A tap opens where the notification points. An open window goes there itself,
// client-side, so its call and its ride keep going; with none, a new one.
self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const url = new URL(
		event.notification.data?.url || '/',
		self.location.origin,
	);
	if (url.origin !== self.location.origin) return;
	event.waitUntil(
		(async () => {
			const windows = await self.clients.matchAll({
				type: 'window',
				includeUncontrolled: true,
			});
			const open = windows.find((w) => w.focused) ?? windows[0];
			if (!open) return self.clients.openWindow(url.href);
			open.postMessage({ wattroomGo: url.pathname + url.search });
			return open.focus();
		})(),
	);
});
