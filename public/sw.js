// Showdown Crew – Service Worker: Push und Offline-Modus (zuletzt geladene Daten, Ablauf-/Slotpläne, Wiki, Fotos)
const C = 'crew-offline-2';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k != C) await caches.delete(k); await self.clients.claim(); })()));
const statisch = p => p == '/' || /\.(js|css|png|jpg|svg|woff2|webmanifest)$/.test(p) || p.startsWith('/fonts/');
async function netzZuerst(req, key) {
  const c = await caches.open(C);
  try { const r = await fetch(req); if (r.ok) { const k = r.clone(); const h = new Headers(k.headers); h.set('x-stand', String(Date.now())); c.put(key || req, new Response(await k.blob(), { status: 200, headers: h })); } return r; }
  catch (err) { const m = await c.match(key || req, { ignoreSearch: !key && statisch(new URL(req.url).pathname) }); if (m) { const h = new Headers(m.headers); h.set('x-offline', '1'); return new Response(await m.blob(), { status: 200, headers: h }); } throw err; }
}
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method != 'GET') return; const u = new URL(req.url); if (u.origin != location.origin) return;
  if (u.pathname.startsWith('/tools/')) return e.respondWith(netzZuerst(req).catch(() => new Response('Keine Internetverbindung.', { status: 504, headers: { 'content-type': 'text/plain; charset=utf-8' } })));   // Tools (iframe): eigene Datei, nie als App-Startseite ablegen; offline aus dem Speicher
  if (req.mode === 'navigate' && req.destination !== 'iframe') return e.respondWith(netzZuerst(req, '/').catch(() => new Response('<meta name=viewport content="width=device-width"><body style="font-family:sans-serif;background:#000;color:#fff;padding:40px">Keine Internetverbindung. Bitte später erneut öffnen.', { headers: { 'content-type': 'text/html; charset=utf-8' } })));
  if (u.pathname == '/api/state') return e.respondWith(netzZuerst(req, '/api/state' + u.search).catch(() => new Response('{"err":"offline"}', { status: 503, headers: { 'content-type': 'application/json' } })));
  if (u.pathname.startsWith('/plan/') || u.pathname.startsWith('/api/foto/') || statisch(u.pathname)) e.respondWith(netzZuerst(req).catch(() => new Response('', { status: 504 })));
});
self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.typ == 'vorladen') e.waitUntil((async () => { const c = await caches.open(C); for (const url of (d.urls || []).slice(0, 40)) { if (await c.match(url)) continue; try { const r = await fetch(url, { credentials: 'same-origin' }); if (r.ok) await c.put(url, r); } catch {} } })());
  if (d.typ == 'leeren') e.waitUntil(caches.delete(C));
});
self.addEventListener('push', e => { let d = {}; try { d = e.data.json(); } catch {} e.waitUntil(self.registration.showNotification(d.title || 'Showdown Crew', { body: d.body || '', icon: '/icon-192.png', badge: '/icon-192.png', data: { url: d.url || '/' } })); });
self.addEventListener('notificationclick', e => { e.notification.close(); const url = e.notification.data?.url || '/'; e.waitUntil(clients.matchAll({ type: 'window' }).then(l => { for (const c of l) { c.navigate(url); return c.focus(); } return clients.openWindow(url); })); });
