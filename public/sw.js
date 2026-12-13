/* MeinTag service worker: works offline (app files cached) and shows push notifications. */
const VERSION = 'meintag-v1';
const SHELL = ['./', 'index.html', 'app.css', 'config.js', 'manifest.webmanifest',
  'js/main.js', 'js/util.js', 'js/db.js', 'js/store.js', 'js/content.js', 'js/tiles.js', 'js/editor.js', 'js/media.js', 'js/page.js', 'js/social.js', 'js/calendar.js', 'js/summary.js', 'js/settings.js', 'js/cloud.js',
  'vendor/html2canvas.min.js', 'vendor/jspdf.umd.min.js', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const own = u.origin === location.origin, fonts = /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (!own && !fonts) return; // Firebase and media go straight to the network
  // App files: network first (fresh after an update), cache as fallback when offline.
  e.respondWith(fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') { const cp = r.clone(); caches.open(VERSION).then(c => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request, {ignoreSearch: true}).then(r => r || caches.match('index.html'))));
});

/* Push notifications (Firebase Cloud Messaging). */
importScripts('config.js');
if (self.APP_CONFIG && self.APP_CONFIG.firebase) {
  importScripts('vendor/firebase-sw.js');
  const app = self.fbsw.initializeApp(self.APP_CONFIG.firebase);
  self.fbsw.getMessaging(app); // notifications with a "notification" block are shown automatically
}
self.addEventListener('notificationclick', e => {
  const link = (e.notification.data && (e.notification.data.FCM_MSG?.fcmOptions?.link || e.notification.data.link)) || './#familie';
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(cs => { const c = cs.find(x => 'focus' in x); if (c) { c.navigate(link).catch(() => {}); return c.focus(); } return self.clients.openWindow(link); }));
});
