/*
 * Weather Week — the page. Finds you, fetches the forecast, compares it with
 * the last one, draws it, and does it all again on a timer, whenever the app
 * comes back to the screen, and when the connection returns.
 */
{
  const L = window.WxLogic;
  const $ = id => document.getElementById(id);
  const KEY = 'weatherweek.v1';
  const MAX_HISTORY = 40;

  // ---- saved state (this phone only) -------------------------------------
  const blank = () => ({ units: L.defaultUnits(navigator.language), every: 15, notify: false,
    snapshot: null, place: null, history: [], lastPos: null });
  let state = blank();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && typeof saved === 'object') state = Object.assign(blank(), saved);
  } catch (e) { /* private mode or broken data: start fresh */ }
  if (!Array.isArray(state.history)) state.history = [];

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage full or off */ }
    shareWithWorker();
  }

  // The service worker reads this to check in the background where the
  // phone allows it (Android's periodic sync).
  function shareWithWorker() {
    if (!('caches' in window) || !state.lastPos) return;
    const body = JSON.stringify({ lat: state.lastPos.lat, lon: state.lastPos.lon, units: state.units,
      notify: state.notify, snapshot: state.snapshot, bg: [] });
    caches.open('weatherweek-state').then(c => c.put('state.json', new Response(body, { headers: { 'Content-Type': 'application/json' } }))).catch(() => {});
  }

  // Changes the worker found while the app was closed.
  async function takeWorkerFindings() {
    if (!('caches' in window)) return;
    try {
      const c = await caches.open('weatherweek-state');
      const res = await c.match('state.json');
      if (!res) return;
      const w = await res.json();
      let changed = false;
      if (w.snapshot && (!state.snapshot || w.snapshot.fetchedAt > state.snapshot.fetchedAt)) { state.snapshot = w.snapshot; changed = true; }
      if (Array.isArray(w.bg) && w.bg.length) {
        state.history = w.bg.concat(state.history).sort((a, b) => b.at - a.at).slice(0, MAX_HISTORY);
        changed = true;
      }
      if (changed) save();
    } catch (e) { /* nothing kept */ }
  }

  // ---- small helpers -----------------------------------------------------
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const iconSrc = name => 'icons/' + name + '.svg';

  let toastTimer = 0;
  function toast(msg) {
    let t = document.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), 3500);
  }

  async function getJSON(url, ms) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms || 15000);
    try {
      const res = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json, application/geo+json' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally { clearTimeout(timer); }
  }

  function locate() {
    return new Promise((resolve, reject) => {
      if (!('geolocation' in navigator)) { reject({ code: 2, message: 'This browser cannot tell where you are.' }); return; }
      navigator.geolocation.getCurrentPosition(
        p => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
        err => reject(err),
        { enableHighAccuracy: false, timeout: 20000, maximumAge: 5 * 60 * 1000 });
    });
  }

  // ---- the check ---------------------------------------------------------
  let busy = false, timer = 0, lastError = '';

  async function check(why) {
    if (busy) return;
    busy = true;
    $('refresh').classList.add('spin');
    setStatus('Checking for a new report…', 'busy');
    try {
      let pos;
      try {
        pos = await locate();
      } catch (err) {
        if (state.lastPos && err && err.code !== 1) pos = state.lastPos;   // GPS slow: use where you were
        else throw Object.assign(new Error(err && err.code === 1 ? 'denied' : 'nolocation'), { geo: err });
      }
      const moved = !state.lastPos || L.distanceKm(state.lastPos, pos) > 1;
      state.lastPos = pos;

      const [json, alerts] = await Promise.all([
        getJSON(L.forecastUrl(pos.lat, pos.lon)),
        getJSON(L.alertsUrl(pos.lat, pos.lon), 10000).then(L.parseAlerts).catch(() => null),
      ]);
      const snap = L.parse(json, Date.now());
      snap.lat = pos.lat; snap.lon = pos.lon;
      // If the alert service didn't answer this time, keep the last answer
      // rather than reporting every alert as ended.
      snap.alerts = alerts || (state.snapshot && L.distanceKm(state.snapshot, snap) < 10 ? state.snapshot.alerts : null);

      const changes = L.diff(state.snapshot, snap);
      if (changes.length) {
        state.history.unshift({ at: Date.now(), today: snap.current.time.slice(0, 10), items: changes });
        state.history = state.history.slice(0, MAX_HISTORY);
        notify(changes, snap.current.time.slice(0, 10));
      }
      if (moved || !state.place) {
        const name = await getJSON(L.placeUrl(pos.lat, pos.lon), 8000).then(placeName).catch(() => null);
        if (name) state.place = name;
        else if (!state.place) state.place = pos.lat.toFixed(2) + ', ' + pos.lon.toFixed(2);
      }
      state.snapshot = snap;
      lastError = '';
      save();
      render();
      if (why === 'button') toast(changes.length ? changes.length + (changes.length === 1 ? ' change' : ' changes') + ' in the forecast' : 'Up to date. No changes.');
    } catch (err) {
      lastError = err && err.message === 'denied' ? 'denied' : err && err.message === 'nolocation' ? 'nolocation' : 'offline';
      if (!state.snapshot) showGate(lastError);
      else { render(); if (why === 'button') toast(lastError === 'offline' ? 'Can’t reach the weather service. Showing the last report.' : 'Can’t get your location right now.'); }
    } finally {
      busy = false;
      $('refresh').classList.remove('spin');
      schedule();
      updateStatus();
    }
  }

  function placeName(j) {
    if (!j) return null;
    const town = j.city || j.locality || '';
    const region = j.principalSubdivisionCode ? String(j.principalSubdivisionCode).split('-').pop() : j.principalSubdivision || '';
    const name = [town, region].filter(Boolean).join(', ');
    return name || j.countryName || null;
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => { if (document.visibilityState === 'visible') check('timer'); else schedule(); }, state.every * 60 * 1000);
  }

  async function notify(changes, today) {
    if (!state.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
    const lines = changes.slice(0, 4).map(c => L.changeText(c, today, state.units));
    const body = lines.join('\n') + (changes.length > 4 ? '\n+' + (changes.length - 4) + ' more' : '');
    const title = changes.some(c => c.kind === 'alert-new') ? 'Weather alert' : 'The forecast changed';
    const opts = { body, icon: 'icon-192.png', badge: 'icon-192.png', tag: 'weatherweek-change', renotify: true };
    try {
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg) await reg.showNotification(title, opts); else new Notification(title, opts);
    } catch (e) { /* the phone said no */ }
  }

  // ---- status line -------------------------------------------------------
  function setStatus(text, kind) {
    const s = $('status');
    s.textContent = text;
    s.className = 'status' + (kind ? ' ' + kind : '');
  }
  function updateStatus() {
    if (busy) return;
    const snap = state.snapshot;
    if (!snap) return;
    const ago = L.timeAgo(snap.fetchedAt, Date.now());
    if (lastError === 'offline') setStatus('Offline · report from ' + ago, 'off');
    else if (lastError) setStatus('Location off · report from ' + ago, 'off');
    else setStatus('Live · updated ' + ago, '');
    const next = new Date(snap.fetchedAt + state.every * 60 * 1000);
    $('footStatus').textContent = 'Checks for a new report every ' + (state.every === 60 ? 'hour' : state.every + ' minutes') +
      ' while open' + (lastError ? '' : ' · next about ' + next.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
  }
  setInterval(updateStatus, 30 * 1000);

  // ---- drawing -----------------------------------------------------------
  function showGate(kind) {
    $('report').hidden = true;
    $('gate').hidden = false;
    const btn = $('gateBtn');
    if (kind === 'denied') {
      $('gateTitle').textContent = 'Location is turned off';
      $('gateText').textContent = 'Weather Week only shows the weather where you are, so it needs your location. On iPhone: Settings → Privacy & Security → Location Services → Safari Websites → While Using. On Android: tap the lock by the address, then Location → Allow. Then tap below.';
      btn.textContent = 'Try again'; btn.hidden = false;
      setStatus('Location is off', 'off');
    } else if (kind === 'nolocation') {
      $('gateTitle').textContent = 'Can’t find you yet';
      $('gateText').textContent = 'Your phone didn’t give a location in time. Check that Location Services are on, then try again.';
      btn.textContent = 'Try again'; btn.hidden = false;
      setStatus('No location yet', 'off');
    } else if (kind === 'offline') {
      $('gateTitle').textContent = 'No connection';
      $('gateText').textContent = 'Weather Week needs the internet to get your first forecast. It will try again as soon as you’re back online.';
      btn.textContent = 'Try again'; btn.hidden = false;
      setStatus('Offline', 'off');
    } else {
      btn.hidden = true;
    }
  }

  // Temperature → bar colour (cold blue through to hot orange), in °C.
  function heat(c) {
    const stops = [[-15, [124, 156, 255]], [0, [124, 199, 255]], [12, [140, 230, 190]], [20, [255, 213, 107]], [30, [255, 154, 77]], [40, [255, 92, 72]]];
    if (c <= stops[0][0]) return 'rgb(' + stops[0][1] + ')';
    for (let i = 1; i < stops.length; i++) {
      if (c <= stops[i][0]) {
        const [a, ca] = stops[i - 1], [b, cb] = stops[i], t = (c - a) / (b - a);
        return 'rgb(' + ca.map((v, k) => Math.round(v + (cb[k] - v) * t)).join(',') + ')';
      }
    }
    return 'rgb(' + stops[stops.length - 1][1] + ')';
  }

  function render() {
    const snap = state.snapshot;
    if (!snap) return;
    const u = state.units, cur = snap.current, today = cur.time.slice(0, 10);
    const d0 = snap.daily.find(d => d.date === today) || snap.daily[0];
    $('gate').hidden = true;
    $('report').hidden = false;

    const skyClass = 'sky-' + L.sky(cur.code, cur.isDay);
    document.body.className = skyClass;
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = getComputedStyle(document.body).getPropertyValue('--top').trim() || '#2a6fc4';

    $('place').textContent = state.place || 'Your location';
    const desc = L.describe(cur.code);
    $('nowIcon').src = iconSrc(L.icon(cur.code, cur.isDay));
    $('nowIcon').alt = desc.label;
    $('nowTemp').textContent = L.temp(cur.temp, u);
    $('nowLabel').textContent = desc.label;
    $('nowRange').textContent = 'H ' + L.temp(d0.hi, u) + '  ·  L ' + L.temp(d0.lo, u) + '  ·  Feels ' + L.temp(cur.feels, u);
    const lines = L.headline(snap, u);
    $('soon').textContent = lines.soon;
    $('week').textContent = lines.week;

    renderAlerts(snap.alerts);
    renderChanges();
    renderHours(snap);
    renderDays(snap, today);
    renderDetails(snap, d0);
    updateStatus();
  }

  function renderAlerts(alerts) {
    const box = $('alerts');
    if (!Array.isArray(alerts) || !alerts.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = alerts.map(a => {
      const until = a.ends ? new Date(a.ends) : null;
      const when = until && !isNaN(until) ? 'Until ' + until.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
      return '<details class="alert"><summary>' + esc(a.event) + '<small>' + esc(when || a.headline) + ' · tap to read</small></summary>' +
        (a.headline ? '<p>' + esc(a.headline) + '</p>' : '') + '<p>' + esc(a.description) + '</p>' +
        (a.instruction ? '<p><b>What to do:</b> ' + esc(a.instruction) + '</p>' : '') + '</details>';
    }).join('');
  }

  function renderChanges() {
    const u = state.units, list = $('changes'), h = state.history;
    if (!h.length) {
      $('changesWhen').textContent = '';
      list.innerHTML = '<li class="calm"><span class="empty">' + (state.snapshot && state.snapshot.fetchedAt ?
        'No changes yet. Each new report is compared with the last one, and anything that moves shows up here.' : '') + '</span></li>';
      $('olderWrap').hidden = true;
      return;
    }
    const latest = h[0];
    $('changesWhen').textContent = L.timeAgo(latest.at, Date.now());
    list.innerHTML = latest.items.map(c => '<li class="' + (c.kind.startsWith('alert') ? 'alertItem' : '') + '"><span>' +
      esc(L.changeText(c, latest.today, u)) + '</span></li>').join('');
    const older = h.slice(1, 15);
    $('olderWrap').hidden = !older.length;
    $('older').innerHTML = older.map(e => '<div class="older"><h3>' + esc(new Date(e.at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })) +
      '</h3><ul>' + e.items.map(c => '<li>' + esc(L.changeText(c, e.today, u)) + '</li>').join('') + '</ul></div>').join('');
  }

  function renderHours(snap) {
    const u = state.units, i0 = L.nowIndex(snap);
    const rows = snap.hourly.slice(i0, i0 + 25);
    $('hours').innerHTML = rows.map((h, k) => '<div class="hour' + (k === 0 ? ' nowHr' : '') + '">' +
      '<b>' + (k === 0 ? 'Now' : esc(L.hourLabel(h.time))) + '</b>' +
      '<img src="' + iconSrc(L.icon(h.code, h.isDay)) + '" alt="' + esc(L.describe(h.code).label) + '" width="46" height="46" loading="lazy">' +
      '<span class="pop">' + (h.pop != null && h.pop >= 20 ? Math.round(h.pop) + '%' : '') + '</span>' +
      '<span class="t">' + (k === 0 ? L.temp(snap.current.temp, u) : L.temp(h.temp, u)) + '</span></div>').join('');
  }

  const open = new Set();
  function renderDays(snap, today) {
    const u = state.units;
    const days = snap.daily.filter(d => d.date >= today);
    const lo = Math.min(...days.map(d => d.lo)), hi = Math.max(...days.map(d => d.hi));
    const span = Math.max(1, hi - lo);
    $('days').innerHTML = days.map(d => {
      const left = (d.lo - lo) / span * 100, width = Math.max(4, (d.hi - d.lo) / span * 100);
      const desc = L.describe(d.code);
      const wet = d.pop != null && d.pop >= 20;
      return '<li class="day' + (open.has(d.date) ? ' open' : '') + '" data-date="' + esc(d.date) + '">' +
        '<button type="button" aria-expanded="' + open.has(d.date) + '">' +
        '<span class="dName">' + esc(L.dayName(d.date, today).replace(/(Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*day/, '$1')) + '<small>' + esc(L.shortDate(d.date)) + '</small></span>' +
        '<img src="' + iconSrc(L.icon(d.code, true)) + '" alt="' + esc(desc.label) + '" width="40" height="40">' +
        '<span class="dPop">' + (wet ? Math.round(d.pop) + '%' : '') + '</span>' +
        '<span class="dLo">' + L.temp(d.lo, u) + '</span>' +
        '<span class="bar"><i style="left:' + left.toFixed(1) + '%;width:' + Math.min(100 - left, width).toFixed(1) + '%;background:linear-gradient(90deg,' + heat(d.lo) + ',' + heat(d.hi) + ')"></i></span>' +
        '<span class="dHi">' + L.temp(d.hi, u) + '</span></button>' +
        '<div class="dMore">' +
        '<p><b>' + esc(desc.label) + '</b></p>' +
        '<p>Chance of ' + (desc.family === 'snow' ? 'snow' : 'rain') + ' <b>' + (d.pop == null ? '–' : Math.round(d.pop) + '%') + '</b></p>' +
        '<p>Rain <b>' + L.amount(d.rain, u) + '</b></p>' +
        (d.snow ? '<p>Snow <b>' + L.snowAmount(d.snow, u) + '</b></p>' : '') +
        '<p>Wind up to <b>' + L.speed(d.wind, u) + '</b></p>' +
        '<p>Gusts <b>' + L.speed(d.gust, u) + '</b></p>' +
        '<p>UV index <b>' + (d.uv == null ? '–' : Math.round(d.uv)) + '</b></p>' +
        '<p>Sunrise <b>' + L.clock(d.sunrise) + '</b></p>' +
        '<p>Sunset <b>' + L.clock(d.sunset) + '</b></p>' +
        '</div></li>';
    }).join('');
  }

  function uvWord(uv) {
    if (uv == null) return '';
    return uv < 3 ? 'Low' : uv < 6 ? 'Moderate' : uv < 8 ? 'High' : uv < 11 ? 'Very high' : 'Extreme';
  }

  function renderDetails(snap, d0) {
    const u = state.units, c = snap.current;
    const pressure = c.pressure == null ? '–' : u === 'F' ? (c.pressure * 0.02953).toFixed(2) + ' inHg' : Math.round(c.pressure) + ' hPa';
    const tiles = [
      ['Feels like', 'thermometer', L.temp(c.feels, u), Math.abs((c.feels || 0) - (c.temp || 0)) < 1.5 ? 'Same as the air' : c.feels < c.temp ? 'Wind makes it feel colder' : 'Humidity makes it feel warmer'],
      ['Wind', 'wind', L.speed(c.wind, u), (L.compass(c.windDir) ? 'From the ' + L.compass(c.windDir) + ' · ' : '') + 'gusts ' + L.speed(c.gust, u)],
      ['Humidity', 'humidity', c.humidity == null ? '–' : Math.round(c.humidity) + '%', c.cloud == null ? '' : Math.round(c.cloud) + '% cloud cover'],
      ['UV index', 'uv-index', d0.uv == null ? '–' : String(Math.round(d0.uv)), uvWord(d0.uv) + ' today'],
      ['Rain today', 'raindrops', L.amount(d0.rain, u), d0.pop == null ? '' : Math.round(d0.pop) + '% chance'],
      ['Pressure', 'barometer', pressure, ''],
      ['Sunrise', 'sunrise', L.clock(d0.sunrise), ''],
      ['Sunset', 'sunset', L.clock(d0.sunset), ''],
    ];
    $('details').innerHTML = tiles.map(t => '<div class="tile"><h3>' + t[0] + '</h3><img src="' + iconSrc(t[1]) + '" alt="" width="36" height="36">' +
      '<div class="v">' + esc(t[2]) + '</div><div class="s">' + esc(t[3]) + '</div></div>').join('');
  }

  // ---- events ------------------------------------------------------------
  $('refresh').addEventListener('click', () => check('button'));
  $('gateBtn').addEventListener('click', () => { $('gateTitle').textContent = 'Getting your forecast'; check('button'); });
  $('days').addEventListener('click', e => {
    const b = e.target.closest('.day > button');
    if (!b) return;
    const li = b.parentElement, date = li.dataset.date;
    if (open.has(date)) open.delete(date); else open.add(date);
    li.classList.toggle('open');
    b.setAttribute('aria-expanded', String(open.has(date)));
  });
  const hours = $('hours');
  $('hPrev').addEventListener('click', () => hours.scrollBy({ left: -hours.clientWidth * 0.8, behavior: 'smooth' }));
  $('hNext').addEventListener('click', () => hours.scrollBy({ left: hours.clientWidth * 0.8, behavior: 'smooth' }));
  hours.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { hours.scrollBy({ left: 200, behavior: 'smooth' }); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { hours.scrollBy({ left: -200, behavior: 'smooth' }); e.preventDefault(); }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    takeWorkerFindings().then(render);
    // Coming back to the app: check if the last report is more than a couple of minutes old.
    if (!state.snapshot || Date.now() - state.snapshot.fetchedAt > 2 * 60 * 1000) check('resume');
  });
  window.addEventListener('online', () => check('online'));

  // Settings
  const dlg = $('settings');
  function fillSettings() {
    $(state.units === 'F' ? 'uF' : 'uC').checked = true;
    const e = $('e' + state.every); if (e) e.checked = true;
    $('notify').checked = !!state.notify && 'Notification' in window && Notification.permission === 'granted';
    notifyHint();
  }
  function notifyHint() {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    let t;
    if (!('Notification' in window)) t = /iPhone|iPad/.test(navigator.userAgent) && !standalone ?
      'On iPhone, add Weather Week to your home screen first (Share → Add to Home Screen), then open it from there to turn this on.' :
      'This browser can’t show notifications.';
    else if (Notification.permission === 'denied') t = 'Notifications are blocked for this app in your phone’s settings.';
    else t = 'You’ll get a notification when a new report changes the week: rain or snow coming or going, highs and lows moving 3° or more, new weather alerts.' +
      ('periodicSync' in (window.ServiceWorkerRegistration ? ServiceWorkerRegistration.prototype : {}) ?
        ' On this phone it can also check in the background about once an hour.' : ' It checks while the app is open or in the background on your screen.');
    $('notifyHint').textContent = t;
  }
  $('openSettings').addEventListener('click', () => { fillSettings(); dlg.showModal(); });
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  $('settingsForm').addEventListener('change', async e => {
    const t = e.target;
    if (t.name === 'units') { state.units = t.value; save(); render(); }
    if (t.name === 'every') { state.every = +t.value; save(); schedule(); updateStatus(); }
    if (t.id === 'notify') {
      if (t.checked) {
        let p = 'Notification' in window ? Notification.permission : 'denied';
        if (p === 'default') { try { p = await Notification.requestPermission(); } catch (err) { p = 'denied'; } }
        state.notify = p === 'granted';
        t.checked = state.notify;
        if (state.notify) registerBackground();
      } else {
        state.notify = false;
        unregisterBackground();
      }
      save(); notifyHint();
    }
  });
  $('clearHistory').addEventListener('click', () => { state.history = []; save(); renderChanges(); toast('Change history cleared'); });

  // ---- service worker ----------------------------------------------------
  async function registerBackground() {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg.periodicSync) await reg.periodicSync.register('weatherweek-check', { minInterval: 60 * 60 * 1000 });
    } catch (e) { /* not offered on this phone */ }
  }
  async function unregisterBackground() {
    try { const reg = await navigator.serviceWorker.ready; if (reg.periodicSync) await reg.periodicSync.unregister('weatherweek-check'); } catch (e) { /* fine */ }
  }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').then(() => { if (state.notify) registerBackground(); }).catch(() => {});
  }

  // ---- start -------------------------------------------------------------
  takeWorkerFindings().then(() => {
    if (state.snapshot) render(); else showGate('loading');
    check('start');
  });
}
