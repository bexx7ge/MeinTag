/* MeinTag service worker: works offline (app files cached) and shows push notifications. */
const VERSION = 'meintag-v57';
const SHELL = ['./', 'index.html', 'app.css', 'manifest.webmanifest',
  'js/main.js', 'js/util.js', 'js/db.js', 'js/store.js', 'js/content.js', 'js/tiles.js', 'js/editor.js', 'js/media.js', 'js/page.js', 'js/social.js', 'js/calendar.js', 'js/summary.js', 'js/settings.js', 'js/cloud.js', 'js/auth.js', 'js/friends.js','js/meme.js','js/music.js','js/bgm.js','js/history.js','js/avatar.js','js/chat.js','js/checkin.js','js/sheet.js', 'js/shapes.js', 'js/muster.js', 'js/fill.js', 'js/outlines.js',
  'vendor/html2canvas.min.js', 'js/sheet.js', 'vendor/jspdf.umd.min.js', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.startsWith('/api/')) return; // the server is never cached
  const own = u.origin === location.origin, fonts = /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (!own && !fonts) return; // Server and media go straight to the network
  // App files: network first (fresh after an update), cache as fallback when offline.
  e.respondWith(fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') { const cp = r.clone(); caches.open(VERSION).then(c => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request, {ignoreSearch: true}).then(r => r || caches.match('index.html'))));
});

/* Push notifications (standard Web Push, sent by the server (worker/src/push.ts)). */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (err) { d = {body: e.data && e.data.text()}; }
  e.waitUntil(self.registration.showNotification(d.title || 'MeinTag', {body: d.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
    tag: d.tag || 'meintag', renotify: true, data: {link: './' + (d.link || '#familie')}}));
});
self.addEventListener('notificationclick', e => {
  const link = new URL((e.notification.data && e.notification.data.link) || './#familie', self.registration.scope).href;
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(cs => { const c = cs.find(x => 'focus' in x); if (c) { c.navigate(link).catch(() => {}); return c.focus(); } return self.clients.openWindow(link); }));
});
