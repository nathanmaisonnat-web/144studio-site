/* Service worker de l'appli 144 Devis : affiche les notifications */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || '144 Devis', {
    body: d.body || '',
    icon: '/admin/icons/icon-192.png',
    badge: '/admin/icons/badge-72.png',
    tag: 'devis-' + Date.now(),
    data: { url: d.url || '/admin/' },
    vibrate: [120, 60, 120]
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/admin/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(fenetres => {
    for (const f of fenetres) {
      if (f.url.includes('/admin/')) return f.navigate(url).then(c => (c || f).focus()).catch(() => f.focus());
    }
    return self.clients.openWindow(url);
  }));
});

// Requis par certains navigateurs pour proposer l'installation ; on laisse passer le réseau
self.addEventListener('fetch', () => { });
