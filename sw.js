// Service worker: makes the app work offline.
// Strategy: try the network first (so you always get updates), fall back to the cache when offline.
const CACHE = 'freelance-tracker-v39';
// When you change files: raise this number AND the ?v= numbers in index.html (they make browsers load fresh files).
// Other sites whose files may be cached for offline use: the Supabase library and the Cute style fonts.
const CDNS = ['https://cdn.jsdelivr.net', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'];
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './config.js',
  './i18n.js',
  './importer.js',
  './pictures.js',
  './board.js',
  './app.js',
  './shares.js',
  './sync.js',
  './manifest.json',
  './icons/favicon-64.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  // ready-made card covers: 13 topics, 3 pictures each (about 300 KB in all)
  ...['architecture', 'brand', 'code', 'general', 'illustration', 'interior', 'photo',
      'presentation', 'print', 'social', 'text', 'video', 'web']
    .flatMap(name => ['', '-2', '-3'].map(n => `./covers/${name}${n}.webp`)),
];

self.addEventListener('install', event => {
  // cache: 'reload' = download fresh files, never old copies from the browser cache.
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const origin = new URL(req.url).origin;
  // Only cache the app's own files and the library. Never cache database calls.
  if (req.method !== 'GET' || (origin !== location.origin && !CDNS.includes(origin))) return;
  event.respondWith(
    // "no-cache" = ask the server if the file changed, so updates arrive at once.
    fetch(req, { cache: 'no-cache' })
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(cache => cache.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows =>
      windows.length ? windows[0].focus() : self.clients.openWindow('./')
    )
  );
});
