const cachePrefix = 'legend-in-the-mist-';
const cacheName = cachePrefix + '__BUILD_VERSION__';
const url = (path) => new URL(path, self.registration.scope).href;
const entry = url('index.html');
const editorEntries = [self.registration.scope, entry];
const assets = [entry, url('manifest.webmanifest'), url('favicon.ico'), url('register.js'),
  url('campaigns.css'), url('campaigns.js'), url('campaign-store.js'), url('mist-session-store.js'),
  url('mist-sessions-ui.js'), url('sheet-drafts.js'), url('sheet-diff.js'),
  url('icons/icon-192.png'), url('icons/icon-512.png'),
  url('mist-rules.js'), url('mist-controls.js'), url('mist-growth.js'), url('mist-growth-ui.js'),
  url('mist-hero-card.js'), url('mist-hero-card.css'),
  url('mist-play.js'), url('mist-play-ui.js'), url('mist-review.js'),
  url('mist-expedition.js'), url('mist-preparation.js'), url('mist-campaign-tools.js'),
  url('mist-assets.js'), url('mist-assets-ui.js'),
  url('mist-table.css'), url('mist-table.js')];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) =>
    cache.addAll(assets.map((asset) => new Request(asset, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data !== 'apply-editor-update' || !event.ports[0]) return;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const anotherEditor = tabs.some(tab => tab.id !== event.source?.id && tab.frameType !== 'nested' &&
      editorEntries.includes(tab.url.split(/[?#]/, 1)[0]));
    if (anotherEditor) {
      event.ports[0].postMessage('Feche as outras janelas ou abas do editor e tente novamente.');
      return;
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const appUrl = new URL(request.url);
  appUrl.search = '';
  const appNavigation = request.mode === 'navigate' &&
    editorEntries.includes(appUrl.href);

  if (appNavigation || assets.includes(request.url)) {
    const cacheKey = appNavigation ? entry : request.url;
    event.respondWith(caches.open(cacheName).then(async (cache) =>
      (await cache.match(cacheKey)) ?? fetch(request)));
  }
});
