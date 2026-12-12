self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => new Response('<meta name=viewport content="width=device-width"><body style="font-family:sans-serif;background:#17353d;color:#fff;padding:40px">Keine Internetverbindung. Bitte später erneut öffnen.', { headers: { 'content-type': 'text/html; charset=utf-8' } })));
});
self.addEventListener('push', e => { let d = {}; try { d = e.data.json(); } catch {} e.waitUntil(self.registration.showNotification(d.title || 'Showdown Crew', { body: d.body || '', icon: '/icon-192.png', badge: '/icon-192.png', data: { url: d.url || '/' } })); });
self.addEventListener('notificationclick', e => { e.notification.close(); const url = e.notification.data?.url || '/'; e.waitUntil(clients.matchAll({ type: 'window' }).then(l => { for (const c of l) { c.navigate(url); return c.focus(); } return clients.openWindow(url); })); });
