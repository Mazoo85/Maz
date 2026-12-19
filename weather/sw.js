// Weather Week service worker.
// - Keeps the app's own files so it opens instantly and without signal.
// - Where the phone offers periodic background sync (Chrome on Android, with
//   the app installed), checks the forecast about once an hour while the app
//   is closed and sends a notification when the week changes.
// Forecast data is never cached here; the page keeps its own last report.
importScripts('js/logic.js');

const VERSION = 'weatherweek-1.0.0';
const SHELL = VERSION + '-shell';
const ICONS = ['clear-day', 'clear-night', 'partly-cloudy-day', 'partly-cloudy-night', 'overcast-day', 'overcast-night',
  'fog-day', 'fog-night', 'drizzle', 'sleet', 'rain', 'snow', 'partly-cloudy-day-rain', 'partly-cloudy-night-rain',
  'partly-cloudy-day-snow', 'partly-cloudy-night-snow', 'thunderstorms-day', 'thunderstorms-night', 'thunderstorms-day-rain',
  'thunderstorms-night-rain', 'not-available', 'sunrise', 'sunset', 'raindrops', 'humidity', 'wind', 'uv-index',
  'thermometer', 'barometer'].map(n => 'icons/' + n + '.svg');
const CORE = ['./', 'index.html', 'css/app.css', 'js/logic.js', 'js/app.js', 'manifest.webmanifest', 'icon-192.png',
  'apple-touch-icon.png'].concat(ICONS);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(k => k.endsWith('-shell') && k.startsWith('weatherweek-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// The app's own files: the network's copy if it answers within 3 seconds, else the kept one.
async function networkFirst(req) {
  const c = await caches.open(SHELL);
  const net = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()).catch(() => {}); return res; });
  const kept = c.match(req, { ignoreSearch: true });
  try {
    const first = await Promise.race([net, new Promise(r => setTimeout(r, 3000)).then(() => kept)]);
    if (first) return first;
    return await net;
  } catch (err) {
    const hit = await kept;
    if (hit) return hit;
    throw err;
  }
}
// Fonts: kept copy first.
async function cacheFirst(req) {
  const c = await caches.open('weatherweek-fonts');
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') c.put(req, res.clone()).catch(() => {});
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === location.origin) {
    if (!u.pathname.startsWith(new URL('./', location.href).pathname)) return;
    e.respondWith(networkFirst(req));
  } else if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
    e.respondWith(cacheFirst(req));
  }
});

// ---- background check ------------------------------------------------------
async function readState() {
  const c = await caches.open('weatherweek-state');
  const res = await c.match('state.json');
  return res ? res.json() : null;
}
async function writeState(s) {
  const c = await caches.open('weatherweek-state');
  await c.put('state.json', new Response(JSON.stringify(s), { headers: { 'Content-Type': 'application/json' } }));
}
async function getJSON(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json, application/geo+json' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function backgroundCheck() {
  const L = self.WxLogic;
  const s = await readState();
  if (!s || typeof s.lat !== 'number') return;
  // If the app is open on screen, it does its own checking.
  const open = await self.clients.matchAll({ type: 'window' });
  if (open.some(c => c.visibilityState === 'visible')) return;
  const json = await getJSON(L.forecastUrl(s.lat, s.lon));
  const alerts = await getJSON(L.alertsUrl(s.lat, s.lon)).then(L.parseAlerts).catch(() => null);
  const snap = L.parse(json, Date.now());
  snap.lat = s.lat; snap.lon = s.lon;
  snap.alerts = alerts || (s.snapshot ? s.snapshot.alerts : null);
  const changes = L.diff(s.snapshot, snap);
  const today = snap.current.time.slice(0, 10);
  if (changes.length) {
    s.bg = (Array.isArray(s.bg) ? s.bg : []).concat([{ at: Date.now(), today, items: changes }]);
    if (s.notify && self.Notification && Notification.permission === 'granted') {
      const lines = changes.slice(0, 4).map(c => L.changeText(c, today, s.units));
      await self.registration.showNotification(changes.some(c => c.kind === 'alert-new') ? 'Weather alert' : 'The forecast changed', {
        body: lines.join('\n') + (changes.length > 4 ? '\n+' + (changes.length - 4) + ' more' : ''),
        icon: 'icon-192.png', badge: 'icon-192.png', tag: 'weatherweek-change', renotify: true,
      });
    }
  }
  s.snapshot = snap;
  await writeState(s);
}

self.addEventListener('periodicsync', e => {
  if (e.tag === 'weatherweek-check') e.waitUntil(backgroundCheck().catch(() => {}));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const mine = list.find(c => new URL(c.url).pathname.startsWith(new URL('./', location.href).pathname));
    return mine ? mine.focus() : self.clients.openWindow('./');
  }));
});
