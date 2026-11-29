// Offline cache: the app works without internet against bots.
const V = 'banana-v43';
const FILES = ['./', 'index.html', 'styles.css?v=43', 'manifest.json', 'src/app.js?v=43', 'src/engine.js?v=43', 'src/bot.js?v=43', 'src/host.js?v=43', 'src/cards.js?v=43', 'src/net.js?v=43', 'icons/icon-192.png', 'icons/icon-512.png', 'src/store.js?v=43', 'src/config.js?v=43', 'src/fx.js?v=43', 'src/learn.js?v=43', 'src/avatars.js?v=43', ...[1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15].map((i) => `avatars/p${i}.webp`), ...['arrow', 'board', 'cheese', 'cheeseoval', 'gem-blue', 'gem-buzz', 'gem-choose', 'gem-clear', 'gem-copy', 'gem-curse', 'gem-cyan', 'gem-extra', 'gem-freeze', 'gem-golden', 'gem-green', 'gem-guard', 'gem-orange', 'gem-pink', 'gem-plus', 'gem-purple', 'gem-red', 'gem-swap', 'gem-tornado', 'gem-yellow', 'hex', 'home-bg', 'ice', 'logo', 'monkey', 'parrot', 'plank', 'pstone', 'plate', 'plate-buzz', 'plate-choose', 'plate-clear', 'plate-copy', 'plate-curse', 'plate-extra', 'plate-freeze', 'plate-gold', 'plate-golden', 'plate-guard', 'plate-plus', 'plate-swap', 'plate-tornado', 'set-bg', 'sign', 'stone', 'stone-y', 'stonego', 'stoneleaf', 'stonesq', 'woodoval', 'woodsq', 'wordmark', 'wpurple', 'wy2', 'wychip', 'wyellow'].map((n) => `cards/ui/${n}.webp`), 'sounds/monkey.mp3', 'sounds/monkey-tap.mp3', 'sounds/parrot-tap.mp3', 'src/secret.js?v=43', ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((n) => [`gifts/frame${n}.webp`, `gifts/fmask${n}.png`]), ...[1, 2, 3, 4, 5, 6].map((n) => `gifts/table${n}.webp`), ...[1, 2, 3, 4, 5].map((n) => `gifts/av${n}.webp`), 'cards/banana-throw.webp', 'cards/slot.webp', 'src/sfx.js?v=43', ...['default', 'sky', 'sand', 'sea', 'night', 'pink', 'palestine'].map((t) => `cards/tables/${t}.webp`), ...['n0','n1','n2','n3','n4','n5','n6','n7','n8','n9','n10','n15','n20','n25','minus','choose','buzz','clear','copy','extra','freeze','golden','guard','plus','tornado','back','curse','swap'].map((n) => `cards/${n}.webp`)];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) {
    // network first so updates arrive; cache as fallback
    e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then((r) => { const cp = r.clone(); caches.open(V).then((c) => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
  } else if (u.host.includes('fonts.g')) {
    e.respondWith(caches.match(e.request).then((m) => m || fetch(e.request).then((r) => { const cp = r.clone(); caches.open(V).then((c) => c.put(e.request, cp)); return r; })));
  }
});
