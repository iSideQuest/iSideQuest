// SideKick Service Worker

// âš ï¸ Bump this on every release so the new version takes effect for all users.
const CACHE_NAME = 'sidekick-v645';

// Files to cache on install â€” the core app shell (relative paths)
const PRECACHE = [
  './',
  './index.html',
  './css/styles.css?v=375',
  './css/fonts.css',
  './fonts/caveat-latin-wght-normal.woff2',
  './fonts/cinzel-latin-wght-normal.woff2',
  './fonts/cormorant-garamond-latin-600-italic.woff2',
  './fonts/cousine-latin-400-normal.woff2',
  './fonts/cousine-latin-700-normal.woff2',
  './fonts/fraunces-latin-opsz-normal.woff2',
  './fonts/gelasio-latin-400-normal.woff2',
  './fonts/gelasio-latin-700-normal.woff2',
  './fonts/inter-latin-ext-wght-normal.woff2',
  './fonts/inter-latin-wght-normal.woff2',
  './fonts/nunito-latin-wght-normal.woff2',
  './fonts/press-start-2p-latin-400-normal.woff2',
  './fonts/sk-emoji-v1.woff2',
  './fonts/sk-symbols-v1.woff2',
  './fonts/vt323-latin-400-normal.woff2',
  './js/sound.js?v=346',
  './js/i18n-data.js?v=349',
  './js/feature-data.js?v=352',
  './js/theme.js?v=359',
  './js/tours.js?v=383',
  './js/collection-store.js?v=353',
  './js/photo-cache.js',
  './js/collection-list.js?v=352',
  './js/collection-editor.js?v=352',
  './js/collection-discovery.js?v=353',
  './js/collection-photo.js?v=354',
  './js/collection-shelf.js?v=16',
  './js/loot-shelf.js?v=5',
  './js/library.js',
  './js/play-log.js',
  './js/game-pick.js',
  './js/lobby-v2.js',
  './js/friends-screen.js',
  './js/lists-store.js',
  './js/special-lists.js',
  './js/group-tiers.js',
  './js/list-picture.js',
  './js/barcode-trust.js',
  './js/review.js',
  './js/demo-tour.js',
  './js/quick-game.js',
  './js/setup-v2.js',
  './js/feature-help.js',
  './js/account-compare.js',
  './js/themes-plus.js',
  './js/theme-preview.js',
  './js/turn-dial.js',
  './js/square-table.js',
  './js/host-handoff.js',
  './js/dice-throw.js',
  './js/keyboard-space.js',
  './js/display-case.js',
  './js/rivalries.js',
  './js/rpg.js',
  './js/rpg-data.js',
  './js/log-game.js',
  './js/my-stats.js',
  './js/tier.js',
  './js/game-tags.js',
  './js/account-levels.js',
  './js/host-presets.js',
  './js/cover-flight.js',
  './js/start-game.js',
  './js/pages.js',
  './js/presets.js',
  './js/fit-screen.js',
  './js/people.js',
  './js/game-over.js',
  './js/guest-keep.js',
  './js/add-home.js',
  './js/turn-tracker.js',
  './js/turn-table.js',
  './js/lobby-tables.js',
  './js/step-move.js',
  './js/counters.js',
  './js/dice.js',
  './js/dice-roll.js',
  './js/free-table.js',
  './css/library.css',
  './css/counters.css',
  './css/dice.css',
  './css/free-table.css',
  './css/presets.css',
  './css/fit-screen.css',
  './css/play-log.css',
  './css/game-pick.css',
  './css/lobby-v2.css',
  './css/friends.css',
  './css/duel.css',
  './css/nav.css',
  './css/review.css',
  './css/demo-tour.css',
  './css/quick-game.css',
  './css/home.css',
  './css/sheets.css',
  './css/light-mode.css',
  './css/setup-v2.css',
  './css/feature-help.css',
  './css/account-compare.css',
  './css/color-themes.css',
  './css/themes-plus.css',
  './css/turn-dial.css',
  './css/square-table.css',
  './css/host-handoff.css',
  './css/dice-throw.css',
  './css/keyboard-space.css',
  './css/display-case.css',
  './css/rivalries.css',
  './css/rpg.css',
  './css/log-game.css',
  './css/my-stats.css',
  './css/host-menus.css',
  './css/tier.css',
  './css/game-over.css',
  './css/add-home.css',
  './css/turn-tracker.css',
  './css/turn-table.css',
  './css/lobby-tables.css',
  './data/games.json',
  // App core + feature modules (split out of index.html; no ?v= needed, the worker revalidates them)
  './js/main.js',
  './js/creators.js',
  './js/account.js',
  './js/avatars-profile.js',
  './js/colors-settings.js',
  './js/dialog.js',
  './js/drag-reorder.js',
  './js/duel.js',
  './js/back-nav.js',
  './js/touch-guard.js',
  './js/effects.js',
  './js/friends.js',
  './js/game-notes.js',
  './js/haptics.js',
  './js/info-overlays.js',
  './js/keyboard.js',
  './js/lobby-render.js',
  './js/lobby-table.js',
  './js/manage-players.js',
  './js/nudge.js',
  './js/profile-sync.js',
  './js/qr.js',
  './js/room-settings.js',
  './js/scrollbars.js',
  './js/speed-round.js',
  './js/timers-ceremony.js',
  './js/tools.js',
  './js/ui-mode.js',
  './js/victory-points.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './img/Dante2.png',
  './Voice/DanteTourIntro.wav',
  './Voice/HostPresetRoom.wav',
  './Voice/JoinRoom1.wav',
  './Voice/JoinRoom2.wav',
  './Voice/JoinRoom3.wav',
  './Voice/JoinRoom4.wav',
  './Voice/JoinRoom5.wav',
  './Voice/JoinRoom6.wav',
  './Voice/JoinRoom7.wav',
  './Voice/JoinRoom8.wav',
  './Voice/JoinRoom9.wav',
  './Voice/JoinRoom10.wav',
  './Voice/JoinRoom11.wav',
  './Voice/JoinRoom12.wav',
  './Voice/InDepthTour1.wav',
  './Voice/InDepthTour2.wav',
  './Voice/InDepthTour3.wav',
  './Voice/InDepthTour4.wav',
  './Voice/InDepthTour5.wav',
  './Voice/InDepthTour6.wav',
  './Voice/InDepthTour7.wav',
  './Voice/InDepthTour8.wav',
  './Voice/InDepthTour9.wav',
];

// External Firebase/CDN URLs we do NOT cache â€” they must always be live
const NEVER_CACHE = [
  'firebaseio.com',
  'googleapis.com',
  'gstatic.com',
  'firebaseapp.com',
];

// â”€â”€ INSTALL â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// No skipWaiting here â€” the new worker waits so the page can
// confirm with the user before the update takes over.
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      // cache: 'reload' skips the browser HTTP cache so a fresh install never stores stale files
      return cache.addAll(PRECACHE.map(url => new Request(url, { cache: 'reload' })));
    })
  );
});

// â”€â”€ ACTIVATE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => {
      return Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// â”€â”€ MESSAGE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Page confirms the update â†’ activate the new worker so the reload picks it up.
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// â”€â”€ FETCH â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
self.addEventListener('fetch', event => {
  const url = event.request.url;

  // Always go to network for Firebase and external APIs
  const isLiveOnly = NEVER_CACHE.some(domain => url.includes(domain));
  if (isLiveOnly) {
    event.respondWith(fetch(event.request));
    return;
  }

  // Only handle GET requests
  if (event.request.method !== 'GET') return;

  // SideKick's own fonts and emoji: saved copy first, so icons show at once and offline.
  // (A changed font gets a new file name.)
  if (url.startsWith(new URL('./fonts/', self.location).href)) {
    event.respondWith(
      caches.match(event.request).then(cached => cached || fetch(event.request).then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
        }
        return res;
      }))
    );
    return;
  }

  // For page navigations, bypass the HTTP cache (GitHub Pages sends
  // Cache-Control: max-age=600) so we always get the latest HTML.
  // Same-origin files are revalidated too (cheap 304s), so the page and its
  // JS modules always come from the same release. Mixing old and new module
  // files would break the named imports between them.
  const sameOrigin = new URL(url).origin === self.location.origin;
  const fetchOpts = (event.request.mode === 'navigate' || sameOrigin) ? { cache: 'no-cache' } : {};

  // Network-first: try network, fall back to cache if offline
  event.respondWith(
    fetch(event.request, fetchOpts)
      .then(networkResponse => {
        if (networkResponse && networkResponse.status === 200) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put(event.request, clone);
          });
        }
        return networkResponse;
      })
      .catch(() => {
        return caches.match(event.request).then(cached => {
          if (cached) return cached;
          if (event.request.destination === 'document') {
            return caches.match('./index.html');
          }
        });
      })
  );
});














