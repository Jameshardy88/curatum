// Runs in the background on the phone. All it does is show notifications.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
	let m = {};
	try {
		m = e.data.json();
	} catch {
		// Browsers insist on something being shown, so fall back to a plain message.
	}
	e.waitUntil(
		self.registration.showNotification(m.title || 'Curatum has some news', {
			body: m.body || '',
			tag: m.tag || 'news',
			icon: '/app-192.png',
			badge: '/badge.png',
			data: { url: m.url || '/' }
		})
	);
});

self.addEventListener('notificationclick', (e) => {
	e.notification.close();
	const url = new URL(e.notification.data.url, self.location.origin).href;
	e.waitUntil(
		(async () => {
			const [open] = await self.clients.matchAll({ type: 'window' });
			if (open) {
				try {
					await open.focus();
					await open.navigate(url);
					return;
				} catch {
					// Couldn't reuse that window, so open a new one.
				}
			}
			await self.clients.openWindow(url);
		})()
	);
});
