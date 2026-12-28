// Offline support: the whole app is stored on install and served from there.
// Bump VERSION on every deploy so phones pick up the new files. Files are never refreshed one by one,
// because modules from two versions must not run together.
const VERSION = 'physique-v7';
const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/anatomy.js',
  'js/app.js',
  'js/body.js',
  'js/charts.js',
  'js/ctx.js',
  'js/data.js',
  'js/engine.js',
  'js/library.js',
  'js/planner.js',
  'js/recovery.js',
  'js/science.js',
  'js/store.js',
  'js/sync-config.js',
  'js/sync.js',
  'js/views/library.js',
  'js/views/muscles.js',
  'js/views/onboarding.js',
  'js/views/plan.js',
  'js/views/progress.js',
  'js/views/science.js',
  'js/views/settings.js',
  'js/views/split.js',
  'js/views/today.js',
  'js/views/workout.js',
  'js/exercises/arms.js',
  'js/exercises/back.js',
  'js/exercises/chest.js',
  'js/exercises/core.js',
  'js/exercises/legs_back.js',
  'js/exercises/legs_front.js',
  'js/exercises/shoulders.js',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The app's “Update now” button: switch to the new version right away instead of on the next start.
self.addEventListener('message', event => { if (event.data === 'use-now') self.skipWaiting(); });

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  event.respondWith(
    caches.open(VERSION)
      .then(cache => cache.match(req, { ignoreSearch: true }))
      .then(cached => cached || fetch(req)),
  );
});
