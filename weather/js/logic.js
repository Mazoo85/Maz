/*
 * Weather Week — the pure logic: the forecast request, reading the answer,
 * describing weather codes, and working out what changed between two reports.
 *
 * No DOM here, so the same file runs in the page, in the service worker
 * (importScripts) and in plain Node for the tests.
 *
 * Everything is kept in metric (°C, km/h, mm, cm) and converted only for
 * display, so switching °F/°C never makes the change list compare apples
 * with oranges.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WxLogic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const API = 'https://api.open-meteo.com/v1/forecast';
  const CURRENT = ['temperature_2m', 'apparent_temperature', 'relative_humidity_2m', 'is_day', 'weather_code',
    'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'precipitation', 'pressure_msl', 'cloud_cover'];
  const HOURLY = ['temperature_2m', 'precipitation_probability', 'weather_code', 'is_day'];
  const DAILY = ['weather_code', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_probability_max',
    'precipitation_sum', 'snowfall_sum', 'sunrise', 'sunset', 'uv_index_max', 'wind_speed_10m_max', 'wind_gusts_10m_max'];

  // Today plus the seven days after it.
  const DAYS = 8;

  function forecastUrl(lat, lon) {
    const q = [
      'latitude=' + lat.toFixed(4), 'longitude=' + lon.toFixed(4),
      'current=' + CURRENT.join(','), 'hourly=' + HOURLY.join(','), 'daily=' + DAILY.join(','),
      'timezone=auto', 'forecast_days=' + DAYS,
    ];
    return API + '?' + q.join('&');
  }

  function alertsUrl(lat, lon) {
    return 'https://api.weather.gov/alerts/active?point=' + lat.toFixed(4) + ',' + lon.toFixed(4);
  }

  function placeUrl(lat, lon) {
    return 'https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + lat.toFixed(4) +
      '&longitude=' + lon.toFixed(4) + '&localityLanguage=en';
  }

  // WMO weather codes, as Open-Meteo reports them: [label, group].
  const CODES = {
    0: ['Clear', 'clear'], 1: ['Mostly clear', 'partly'], 2: ['Partly cloudy', 'partly'], 3: ['Cloudy', 'cloudy'],
    45: ['Fog', 'fog'], 48: ['Freezing fog', 'fog'],
    51: ['Light drizzle', 'drizzle'], 53: ['Drizzle', 'drizzle'], 55: ['Heavy drizzle', 'drizzle'],
    56: ['Freezing drizzle', 'freezing'], 57: ['Freezing drizzle', 'freezing'],
    61: ['Light rain', 'rain'], 63: ['Rain', 'rain'], 65: ['Heavy rain', 'rain'],
    66: ['Freezing rain', 'freezing'], 67: ['Heavy freezing rain', 'freezing'],
    71: ['Light snow', 'snow'], 73: ['Snow', 'snow'], 75: ['Heavy snow', 'snow'], 77: ['Snow grains', 'snow'],
    80: ['Showers', 'showers'], 81: ['Showers', 'showers'], 82: ['Heavy showers', 'showers'],
    85: ['Snow showers', 'snow'], 86: ['Heavy snow showers', 'snow'],
    95: ['Thunderstorms', 'storm'], 96: ['Storms with hail', 'storm'], 99: ['Storms with hail', 'storm'],
  };
  // Families decide what counts as "the sky changed": clear → partly cloudy is
  // noise, dry → rain is news.
  const FAMILY = { clear: 'fair', partly: 'fair', cloudy: 'grey', fog: 'grey', drizzle: 'rain', rain: 'rain',
    showers: 'rain', freezing: 'ice', snow: 'snow', storm: 'storm' };
  const WET = { rain: 1, ice: 1, snow: 1, storm: 1 };

  function describe(code) {
    const c = CODES[code];
    const group = c ? c[1] : 'cloudy';
    return { label: c ? c[0] : 'Unknown', group, family: FAMILY[group] };
  }
  const isWet = code => !!WET[describe(code).family];

  function icon(code, isDay) {
    const d = isDay === false || isDay === 0 ? 'night' : 'day';
    switch (code) {
      case 0: return 'clear-' + d;
      case 1: case 2: return 'partly-cloudy-' + d;
      case 3: return 'overcast-' + d;
      case 45: case 48: return 'fog-' + d;
      case 51: case 53: case 55: return 'drizzle';
      case 56: case 57: case 66: case 67: return 'sleet';
      case 61: case 63: case 65: return 'rain';
      case 71: case 73: case 75: case 77: return 'snow';
      case 80: case 81: case 82: return 'partly-cloudy-' + d + '-rain';
      case 85: case 86: return 'partly-cloudy-' + d + '-snow';
      case 95: return 'thunderstorms-' + d;
      case 96: case 99: return 'thunderstorms-' + d + '-rain';
      default: return 'not-available';
    }
  }

  const num = v => (typeof v === 'number' && isFinite(v) ? v : null);

  // Open-Meteo's answer → one snapshot of everything the app shows.
  function parse(json, fetchedAt) {
    if (!json || !json.current || !json.hourly || !json.daily) throw new Error('The forecast came back incomplete.');
    const c = json.current, h = json.hourly, d = json.daily;
    const hourly = (h.time || []).map((t, i) => ({
      time: t, temp: num(h.temperature_2m[i]), pop: num(h.precipitation_probability[i]),
      code: h.weather_code[i], isDay: h.is_day[i] === 1,
    }));
    const daily = (d.time || []).map((t, i) => ({
      date: t, code: d.weather_code[i], hi: num(d.temperature_2m_max[i]), lo: num(d.temperature_2m_min[i]),
      pop: num(d.precipitation_probability_max[i]), rain: num(d.precipitation_sum[i]),
      snow: num(d.snowfall_sum ? d.snowfall_sum[i] : null), sunrise: d.sunrise[i], sunset: d.sunset[i],
      uv: num(d.uv_index_max[i]), wind: num(d.wind_speed_10m_max[i]), gust: num(d.wind_gusts_10m_max[i]),
    }));
    return {
      fetchedAt: fetchedAt, lat: json.latitude, lon: json.longitude, tz: json.timezone || '',
      current: {
        time: c.time, temp: num(c.temperature_2m), feels: num(c.apparent_temperature),
        humidity: num(c.relative_humidity_2m), isDay: c.is_day === 1, code: c.weather_code,
        wind: num(c.wind_speed_10m), windDir: num(c.wind_direction_10m), gust: num(c.wind_gusts_10m),
        precip: num(c.precipitation), pressure: num(c.pressure_msl), cloud: num(c.cloud_cover),
      },
      hourly, daily, alerts: null,
    };
  }

  // National Weather Service alerts (US only). Anything else → [] or null.
  function parseAlerts(json) {
    if (!json || !Array.isArray(json.features)) return null;
    return json.features.map(f => f.properties || {}).filter(p => p.event).map(p => ({
      id: String(p.id || p.event + p.onset), event: String(p.event), headline: String(p.headline || ''),
      severity: String(p.severity || ''), ends: p.ends || p.expires || null,
      description: String(p.description || ''), instruction: String(p.instruction || ''),
    }));
  }

  function distanceKm(a, b) {
    const R = 6371, rad = x => x * Math.PI / 180;
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  // How much something must move before it is worth telling you.
  const LIMITS = { temp: 1.7 /* °C, about 3 °F */, pop: 20 /* points */, snow: 2.5 /* cm, about 1 in */ };
  const ORDER = { 'alert-new': 0, 'alert-ended': 1, sky: 2, pop: 3, snow: 4, hi: 5, lo: 6, added: 7 };

  /*
   * What changed between the last report and this one. Only compares reports
   * for the same place (within 10 km), and only days from today on.
   */
  function diff(prev, next) {
    if (!prev || !next || !prev.daily || !next.daily) return [];
    if (prev.lat != null && next.lat != null && distanceKm(prev, next) > 10) return [];
    const today = next.current.time.slice(0, 10);
    const lastPrev = prev.daily.length ? prev.daily[prev.daily.length - 1].date : '';
    const out = [];
    for (const nd of next.daily) {
      if (nd.date < today) continue;
      const pd = prev.daily.find(x => x.date === nd.date);
      if (!pd) {
        if (nd.date > lastPrev) out.push({ kind: 'added', date: nd.date, to: { code: nd.code, hi: nd.hi, lo: nd.lo, pop: nd.pop } });
        continue;
      }
      if (describe(pd.code).family !== describe(nd.code).family) out.push({ kind: 'sky', date: nd.date, from: pd.code, to: nd.code });
      if (pd.pop != null && nd.pop != null && Math.abs(nd.pop - pd.pop) >= LIMITS.pop)
        out.push({ kind: 'pop', date: nd.date, from: pd.pop, to: nd.pop, snowy: describe(nd.code).family === 'snow' });
      if (pd.snow != null && nd.snow != null && Math.abs(nd.snow - pd.snow) >= LIMITS.snow)
        out.push({ kind: 'snow', date: nd.date, from: pd.snow, to: nd.snow });
      if (pd.hi != null && nd.hi != null && Math.abs(nd.hi - pd.hi) >= LIMITS.temp) out.push({ kind: 'hi', date: nd.date, from: pd.hi, to: nd.hi });
      if (pd.lo != null && nd.lo != null && Math.abs(nd.lo - pd.lo) >= LIMITS.temp) out.push({ kind: 'lo', date: nd.date, from: pd.lo, to: nd.lo });
    }
    if (Array.isArray(prev.alerts) && Array.isArray(next.alerts)) {
      const had = new Set(prev.alerts.map(a => a.id)), has = new Set(next.alerts.map(a => a.id));
      const hadEvents = new Set(prev.alerts.map(a => a.event)), hasEvents = new Set(next.alerts.map(a => a.event));
      for (const a of next.alerts) if (!had.has(a.id) && !hadEvents.has(a.event)) out.push({ kind: 'alert-new', event: a.event, headline: a.headline });
      for (const a of prev.alerts) if (!has.has(a.id) && !hasEvents.has(a.event)) out.push({ kind: 'alert-ended', event: a.event });
    }
    return out.sort((a, b) => (ORDER[a.kind] - ORDER[b.kind]) || String(a.date || '').localeCompare(String(b.date || '')));
  }

  // ---- display ----------------------------------------------------------

  const toF = c => c * 9 / 5 + 32;
  function temp(c, units) {
    if (c == null) return '–';
    return Math.round(units === 'F' ? toF(c) : c) + '°';
  }
  function tempDelta(a, b, units) {
    // From the rounded numbers on screen, so "up 5° to 30°" always matches "was 25°".
    const r = c => Math.round(units === 'F' ? toF(c) : c);
    return Math.abs(r(b) - r(a));
  }
  function speed(kmh, units) {
    if (kmh == null) return '–';
    return units === 'F' ? Math.round(kmh * 0.621371) + ' mph' : Math.round(kmh) + ' km/h';
  }
  function amount(mm, units) {
    if (mm == null) return '–';
    if (units === 'F') { const i = mm / 25.4; return (i > 0 && i < 0.01 ? '<0.01' : i.toFixed(2)) + ' in'; }
    return (mm > 0 && mm < 0.1 ? '<0.1' : mm.toFixed(1)) + ' mm';
  }
  function snowAmount(cm, units) {
    if (cm == null) return '–';
    if (units === 'F') { const i = cm / 2.54; return (i < 0.1 && i > 0 ? '<0.1' : i.toFixed(1)) + ' in'; }
    return cm.toFixed(1) + ' cm';
  }
  function compass(deg) {
    if (deg == null) return '';
    return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((deg % 360) + 360) % 360 / 45) % 8];
  }

  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Dates are the place's own calendar dates ("2026-12-19"), read as plain
  // calendar days so the phone's time zone never shifts them.
  const dayNum = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
  function daysBetween(today, date) { return Math.round(dayNum(date) - dayNum(today)); }
  function weekday(date) { return WEEKDAYS[new Date(dayNum(date) * 864e5).getUTCDay()]; }
  function shortDate(date) { return MONTHS[+date.slice(5, 7) - 1] + ' ' + (+date.slice(8, 10)); }

  // "Today", "Tomorrow", "Tuesday", "Next Saturday"
  function dayName(date, today) {
    const n = daysBetween(today, date);
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    if (n === -1) return 'Yesterday';
    return (n >= 7 ? 'Next ' : '') + weekday(date);
  }
  // The same, inside a sentence: "today", "tomorrow", "on Tuesday", "next Saturday"
  function dayWords(date, today) {
    const n = daysBetween(today, date);
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    if (n === -1) return 'yesterday';
    return n >= 7 ? 'next ' + weekday(date) : 'on ' + weekday(date);
  }
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const possessive = (date, today) => {
    const d = dayName(date, today);
    return d + '\u2019s';
  };

  function hourLabel(time) {
    const h = +time.slice(11, 13);
    if (h === 0) return '12 AM';
    if (h === 12) return '12 PM';
    return (h % 12) + (h < 12 ? ' AM' : ' PM');
  }
  function clock(time) {
    if (!time) return '–';
    const h = +time.slice(11, 13), m = time.slice(14, 16);
    return ((h % 12) || 12) + ':' + m + (h < 12 ? ' AM' : ' PM');
  }

  function changeText(ch, today, units) {
    const lower = c => describe(c).label.toLowerCase();
    switch (ch.kind) {
      case 'sky': return cap(dayWords(ch.date, today).replace(/^on /, '')) + ' now looks ' + skyWord(ch.to) + ' (was ' + lower(ch.from) + ')';
      case 'pop': return 'Chance of ' + (ch.snowy ? 'snow' : 'rain') + ' ' + dayWords(ch.date, today) + ' ' +
        (ch.to > ch.from ? 'up' : 'down') + ' to ' + Math.round(ch.to) + '% (was ' + Math.round(ch.from) + '%)';
      case 'snow': return 'Snow ' + dayWords(ch.date, today) + ' now ' + snowAmount(ch.to, units) + ' (was ' + snowAmount(ch.from, units) + ')';
      case 'hi': case 'lo': return possessive(ch.date, today) + ' ' + (ch.kind === 'hi' ? 'high' : 'low') + ' ' +
        (ch.to > ch.from ? 'up' : 'down') + ' ' + tempDelta(ch.from, ch.to, units) + '° to ' + temp(ch.to, units);
      case 'added': return dayName(ch.date, today) + ' is now in the forecast: ' + lower(ch.to.code) + ', ' +
        temp(ch.to.hi, units) + ' / ' + temp(ch.to.lo, units);
      case 'alert-new': return 'New alert: ' + ch.event;
      case 'alert-ended': return ch.event + ' has ended';
      default: return '';
    }
  }
  function skyWord(code) {
    const g = describe(code).group;
    return ({ clear: 'clear', partly: 'partly cloudy', cloudy: 'cloudy', fog: 'foggy', drizzle: 'drizzly', rain: 'rainy',
      showers: 'showery', freezing: 'icy', snow: 'snowy', storm: 'stormy' })[g] || describe(code).label.toLowerCase();
  }

  // Index of the hour the current reading falls in.
  function nowIndex(snap) {
    const key = snap.current.time.slice(0, 13);
    const i = snap.hourly.findIndex(h => h.time.slice(0, 13) === key);
    return i < 0 ? 0 : i;
  }

  // One line for the next 12 hours, one for the week.
  function headline(snap, units) {
    const i0 = nowIndex(snap), next = snap.hourly.slice(i0, i0 + 13);
    const word = code => describe(code).family === 'snow' ? 'Snow' : describe(code).family === 'ice' ? 'Freezing rain' :
      describe(code).family === 'storm' ? 'Storms' : 'Rain';
    let soon;
    if (isWet(snap.current.code) || (snap.current.precip || 0) > 0.1) {
      const stop = next.findIndex((h, k) => k > 0 && !isWet(h.code) && (h.pop == null || h.pop < 30));
      soon = stop > 0 ? word(snap.current.code) + ' easing around ' + hourLabel(next[stop].time) :
        word(snap.current.code) + ' continuing for the next 12 hours';
    } else {
      const start = next.findIndex((h, k) => k > 0 && h.pop != null && h.pop >= 50 && isWet(h.code));
      soon = start > 0 ? word(next[start].code) + ' likely around ' + hourLabel(next[start].time) : 'Dry for the next 12 hours';
    }
    const today = snap.current.time.slice(0, 10);
    const wetDay = snap.daily.find(d => d.date > today && d.pop != null && d.pop >= 50 && isWet(d.code));
    let week;
    if (wetDay) week = 'Next ' + word(wetDay.code).toLowerCase() + ': ' + dayName(wetDay.date, today) + ' (' + Math.round(wetDay.pop) + '%)';
    else week = 'A dry week ahead';
    return { soon, week };
  }

  // The sky colour family for the background.
  function sky(code, isDay) {
    const fam = describe(code).family;
    const s = fam === 'fair' ? (describe(code).group === 'clear' ? 'clear' : 'partly') : fam;
    return s + '-' + (isDay ? 'day' : 'night');
  }

  function defaultUnits(lang) {
    const region = String(lang || '').split('-')[1] || '';
    return /^(US|LR|MM)$/i.test(region) ? 'F' : 'C';
  }

  function timeAgo(ms, now) {
    const s = Math.max(0, Math.round((now - ms) / 1000));
    if (s < 60) return 'just now';
    const m = Math.round(s / 60);
    if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60);
    if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
    const d = Math.round(h / 24);
    return d + (d === 1 ? ' day ago' : ' days ago');
  }

  return {
    DAYS, LIMITS, forecastUrl, alertsUrl, placeUrl, describe, isWet, icon, parse, parseAlerts, distanceKm, diff,
    temp, tempDelta, speed, amount, snowAmount, compass, dayName, dayWords, weekday, shortDate, daysBetween,
    hourLabel, clock, changeText, nowIndex, headline, sky, defaultUnits, timeAgo,
  };
});
