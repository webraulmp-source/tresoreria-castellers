/* Service worker: notificacions push + memòria cau bàsica per a funcionar sense connexió */
const CACHE = 'colla-v3';

self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Quan la pàgina es torna a mostrar, el navegador comprova si hi ha un service worker nou (sw.js no es guarda a la memòria cau)
self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (url.pathname.startsWith('/assets/')) {
    // Recursos amb hash: primer memòria cau
    // Només es desen fitxers de codi de debò: si el fitxer ja no existeix, el servidor torna la pàgina HTML i no s'ha de desar
    e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { const ct = r.headers.get('content-type') || ''; if (r.ok && !ct.includes('text/html')) c.put(e.request, r.clone()); return r; })));
    return;
  }
  // Navegació: primer xarxa, si falla, la còpia desada
  e.respondWith(fetch(e.request, { cache: 'no-store' }).then((r) => { if (e.request.mode === 'navigate' && r.ok) caches.open(CACHE).then((c) => c.put('/', r.clone())); return r; })
    .catch(() => caches.match(e.request.mode === 'navigate' ? '/' : e.request)));
});

self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { title: 'La colla', body: e.data ? e.data.text() : '' }; }
  const title = data.title || 'La colla';
  e.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    tag: data.tag || undefined,
    data: { url: data.url || '/' },
    vibrate: [100, 50, 100],
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
