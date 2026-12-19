// Weather Week logic tests. Plain Node: node weather/tests/weather-logic.test.js
'use strict';
const assert = require('assert');
const L = require('../js/logic.js');
const { make, WEEK } = require('./fixture.js');

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; } catch (e) { failures.push(name + '\n    ' + e.message); }
}
const clone = o => JSON.parse(JSON.stringify(o));
const snapOf = (opts, at) => L.parse(make(opts), at || 1000);

test('forecast URL asks for today plus seven days, in the place\'s own time zone', () => {
  const u = L.forecastUrl(40.712776, -74.005974);
  assert.ok(u.startsWith('https://api.open-meteo.com/v1/forecast?'));
  assert.ok(u.includes('latitude=40.7128') && u.includes('longitude=-74.0060'));
  assert.ok(u.includes('forecast_days=8'));
  assert.ok(u.includes('timezone=auto'));
  assert.ok(/daily=[^&]*snowfall_sum/.test(u));
  assert.ok(!u.includes('temperature_unit'), 'kept in metric');
});

test('parse reads current, 192 hours and 8 days', () => {
  const s = snapOf();
  assert.strictEqual(s.daily.length, 8);
  assert.strictEqual(s.hourly.length, 192);
  assert.strictEqual(s.current.temp, 7.3);
  assert.strictEqual(s.current.isDay, true);
  assert.strictEqual(s.daily[2].code, 63);
  assert.strictEqual(s.daily[6].snow, 6.3);
  assert.strictEqual(s.fetchedAt, 1000);
});

test('parse refuses an incomplete answer', () => {
  assert.throws(() => L.parse({ current: {} }, 1));
  assert.throws(() => L.parse(null, 1));
});

test('parse turns missing numbers into null, not NaN', () => {
  const j = make(); j.daily.temperature_2m_max[3] = null; j.current.apparent_temperature = undefined;
  const s = L.parse(j, 1);
  assert.strictEqual(s.daily[3].hi, null);
  assert.strictEqual(s.current.feels, null);
  assert.strictEqual(L.temp(null, 'F'), '–');
});

test('every WMO code has a label and an icon file', () => {
  const fs = require('fs'), path = require('path');
  for (const code of [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99]) {
    assert.notStrictEqual(L.describe(code).label, 'Unknown', 'code ' + code);
    for (const day of [true, false]) {
      const f = path.join(__dirname, '..', 'icons', L.icon(code, day) + '.svg');
      assert.ok(fs.existsSync(f), 'missing ' + f);
    }
  }
  assert.strictEqual(L.icon(1234, true), 'not-available');
  assert.strictEqual(L.icon(0, false), 'clear-night');
  assert.strictEqual(L.icon(0, 0), 'clear-night');
});

test('units: °F and °C, mph and km/h, inches and mm', () => {
  assert.strictEqual(L.temp(0, 'F'), '32°');
  assert.strictEqual(L.temp(-40, 'F'), '-40°');
  assert.strictEqual(L.temp(21.6, 'C'), '22°');
  assert.strictEqual(L.speed(100, 'F'), '62 mph');
  assert.strictEqual(L.speed(14.2, 'C'), '14 km/h');
  assert.strictEqual(L.amount(25.4, 'F'), '1.00 in');
  assert.strictEqual(L.amount(0.05, 'C'), '<0.1 mm');
  assert.strictEqual(L.amount(0, 'F'), '0.00 in');
  assert.strictEqual(L.snowAmount(2.54, 'F'), '1.0 in');
  assert.strictEqual(L.compass(250), 'W');
  assert.strictEqual(L.compass(359), 'N');
  assert.strictEqual(L.compass(-45), 'NW');
});

test('default units follow the phone\'s region', () => {
  assert.strictEqual(L.defaultUnits('en-US'), 'F');
  assert.strictEqual(L.defaultUnits('en-GB'), 'C');
  assert.strictEqual(L.defaultUnits('fr'), 'C');
  assert.strictEqual(L.defaultUnits(undefined), 'C');
});

test('day names are calendar days, whatever the phone\'s time zone', () => {
  assert.strictEqual(L.weekday('2026-12-19'), 'Saturday');
  assert.strictEqual(L.dayName('2026-12-19', '2026-12-19'), 'Today');
  assert.strictEqual(L.dayName('2026-12-20', '2026-12-19'), 'Tomorrow');
  assert.strictEqual(L.dayName('2026-12-22', '2026-12-19'), 'Tuesday');
  assert.strictEqual(L.dayName('2026-12-26', '2026-12-19'), 'Next Saturday');
  assert.strictEqual(L.dayName('2027-01-01', '2026-12-31'), 'Tomorrow');
  assert.strictEqual(L.dayWords('2026-12-22', '2026-12-19'), 'on Tuesday');
  assert.strictEqual(L.shortDate('2026-12-05'), 'Dec 5');
  assert.strictEqual(L.daysBetween('2026-12-31', '2027-01-07'), 7);
});

test('hour and clock labels', () => {
  assert.strictEqual(L.hourLabel('2026-12-19T00:00'), '12 AM');
  assert.strictEqual(L.hourLabel('2026-12-19T12:00'), '12 PM');
  assert.strictEqual(L.hourLabel('2026-12-19T15:00'), '3 PM');
  assert.strictEqual(L.clock('2026-12-19T07:16'), '7:16 AM');
  assert.strictEqual(L.clock('2026-12-19T16:33'), '4:33 PM');
  assert.strictEqual(L.clock('2026-12-19T00:05'), '12:05 AM');
  assert.strictEqual(L.clock(null), '–');
});

test('first report: nothing to compare, no changes', () => {
  assert.deepStrictEqual(L.diff(null, snapOf()), []);
});

test('the same report twice: no changes', () => {
  assert.deepStrictEqual(L.diff(snapOf(), snapOf()), []);
});

test('small wiggles are not news', () => {
  const days = clone(WEEK);
  days[1].hi += 1.0; days[1].lo -= 1.5; days[2].pop -= 15; days[0].code = 1; // partly → mostly clear
  assert.deepStrictEqual(L.diff(snapOf(), snapOf({ days })), []);
});

test('rain arriving, rain leaving, highs and lows moving', () => {
  const days = clone(WEEK);
  days[1] = { code: 65, hi: 8.1, lo: 2.5, pop: 90, rain: 20, snow: 0 };   // tomorrow turns wet
  days[3] = { code: 3, hi: 6.2, lo: 1.0, pop: 15, rain: 0, snow: 0 };      // Tuesday dries out
  days[4].hi = 8.0;                                                         // Wednesday warmer by 3.2 °C
  days[5].lo = -1.0;                                                        // Thursday night milder
  const ch = L.diff(snapOf(), snapOf({ days }));
  const kinds = ch.map(c => c.kind + ':' + c.date);
  assert.deepStrictEqual(kinds, ['sky:2026-12-20', 'sky:2026-12-22', 'pop:2026-12-20', 'pop:2026-12-22', 'hi:2026-12-23', 'lo:2026-12-24']);
  const today = '2026-12-19';
  const text = ch.map(c => L.changeText(c, today, 'F'));
  assert.strictEqual(text[0], 'Tomorrow now looks rainy (was cloudy)');
  assert.strictEqual(text[1], 'Tuesday now looks cloudy (was light rain)');
  assert.strictEqual(text[2], 'Chance of rain tomorrow up to 90% (was 20%)');
  assert.strictEqual(text[3], 'Chance of rain on Tuesday down to 15% (was 55%)');
  assert.strictEqual(text[4], 'Wednesday\u2019s high up 5° to 46°');
  assert.strictEqual(text[5], 'Thursday\u2019s low up 5° to 30°');
  assert.strictEqual(L.changeText(ch[4], today, 'C'), 'Wednesday\u2019s high up 3° to 8°');
});

test('snow amounts that move an inch are reported', () => {
  const days = clone(WEEK); days[6].snow = 15.2;
  const ch = L.diff(snapOf(), snapOf({ days }));
  assert.deepStrictEqual(ch.map(c => c.kind), ['snow']);
  assert.strictEqual(L.changeText(ch[0], '2026-12-19', 'F'), 'Snow on Friday now 6.0 in (was 2.5 in)');
});

test('a new day rolling into the forecast is listed once, and past days are ignored', () => {
  const prev = snapOf();
  const nextDays = WEEK.slice(1).concat([{ code: 71, hi: 1, lo: -6, pop: 40, rain: 0, snow: 1 }]);
  const next = snapOf({ start: '2026-12-20', now: '2026-12-20T07:00', days: nextDays });
  const ch = L.diff(prev, next);
  assert.deepStrictEqual(ch.map(c => c.kind + ':' + c.date), ['added:2026-12-27']);
  assert.strictEqual(L.changeText(ch[0], '2026-12-20', 'F'), 'Next Sunday is now in the forecast: light snow, 34° / 21°');
});

test('a different place is not compared', () => {
  const days = clone(WEEK); days[1].code = 95;
  assert.deepStrictEqual(L.diff(snapOf(), snapOf({ days, lat: 41.9 })), []);
  assert.ok(L.diff(snapOf(), snapOf({ days, lat: 40.75 })).length > 0, 'a few km away still compares');
});

test('distance', () => {
  const d = L.distanceKm({ lat: 40.7128, lon: -74.006 }, { lat: 34.0522, lon: -118.2437 });
  assert.ok(Math.abs(d - 3936) < 10, String(d));
  assert.strictEqual(L.distanceKm({ lat: 1, lon: 1 }, { lat: 1, lon: 1 }), 0);
});

test('weather alerts: new and ended, and a reissued alert is not news', () => {
  const a = snapOf(), b = snapOf();
  a.alerts = [{ id: 'x1', event: 'Wind Advisory', headline: '' }];
  b.alerts = [{ id: 'x2', event: 'Wind Advisory', headline: '' }, { id: 'y1', event: 'Winter Storm Watch', headline: 'Heavy snow possible' }];
  let ch = L.diff(a, b);
  assert.deepStrictEqual(ch.map(c => c.kind + ':' + c.event), ['alert-new:Winter Storm Watch']);
  assert.strictEqual(L.changeText(ch[0], '2026-12-19', 'F'), 'New alert: Winter Storm Watch');
  ch = L.diff(b, Object.assign(snapOf(), { alerts: [] }));
  assert.deepStrictEqual(ch.map(c => c.kind), ['alert-ended', 'alert-ended']);
  // Alert service down this time (null): say nothing about alerts.
  assert.deepStrictEqual(L.diff(b, snapOf()), []);
});

test('NWS alert answer is read, and odd answers become null', () => {
  const r = L.parseAlerts({ features: [{ properties: { id: 'urn:1', event: 'Flood Watch', headline: 'Flood Watch until Sunday',
    severity: 'Moderate', ends: '2026-12-21T06:00:00-05:00', description: 'Heavy rain.', instruction: null } }, { properties: {} }] });
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].event, 'Flood Watch');
  assert.strictEqual(r[0].instruction, '');
  assert.strictEqual(L.parseAlerts({ type: 'error' }), null);
  assert.deepStrictEqual(L.parseAlerts({ features: [] }), []);
});

test('headline: dry now, rain coming tonight, next wet day', () => {
  const h = L.headline(snapOf(), 'F');
  assert.strictEqual(h.soon, 'Rain likely around 8 PM');
  assert.strictEqual(h.week, 'Next rain: Monday (80%)');
});

test('headline: raining now, easing later', () => {
  const s = snapOf({ current: { weather_code: 63, precipitation: 1.2 }, hourly: (i, t) => {
    const hr = +t.slice(11, 13);
    return hr < 17 ? { code: 63, pop: 90, temp: 5 } : { code: 3, pop: 10, temp: 4 };
  } });
  assert.strictEqual(L.headline(s, 'F').soon, 'Rain easing around 5 PM');
});

test('headline: dry all round', () => {
  const days = WEEK.map(d => Object.assign({}, d, { code: 1, pop: 0 }));
  const s = snapOf({ days, hourly: () => ({ code: 0, pop: 0, temp: 10 }) });
  assert.deepStrictEqual(L.headline(s, 'F'), { soon: 'Dry for the next 12 hours', week: 'A dry week ahead' });
});

test('headline: snow coming is called snow', () => {
  const days = WEEK.map(d => Object.assign({}, d, { code: 1, pop: 0 }));
  days[3] = { code: 75, hi: -1, lo: -8, pop: 85, rain: 0, snow: 20 };
  const s = snapOf({ days, hourly: (i, t) => +t.slice(11, 13) === 18 ? { code: 71, pop: 60, temp: -1 } : { code: 3, pop: 5, temp: 0 } });
  const h = L.headline(s, 'F');
  assert.strictEqual(h.soon, 'Snow likely around 6 PM');
  assert.strictEqual(h.week, 'Next snow: Tuesday (85%)');
});

test('nowIndex finds the current hour', () => {
  const s = snapOf();
  assert.strictEqual(s.hourly[L.nowIndex(s)].time, '2026-12-19T14:00');
});

test('sky colour families', () => {
  assert.strictEqual(L.sky(0, true), 'clear-day');
  assert.strictEqual(L.sky(2, false), 'partly-night');
  assert.strictEqual(L.sky(63, true), 'rain-day');
  assert.strictEqual(L.sky(81, true), 'rain-day');
  assert.strictEqual(L.sky(45, false), 'grey-night');
  assert.strictEqual(L.sky(95, true), 'storm-day');
  assert.strictEqual(L.sky(66, true), 'ice-day');
  assert.strictEqual(L.sky(75, false), 'snow-night');
});

test('time ago', () => {
  assert.strictEqual(L.timeAgo(0, 30e3), 'just now');
  assert.strictEqual(L.timeAgo(0, 5 * 60e3), '5 min ago');
  assert.strictEqual(L.timeAgo(0, 60 * 60e3), '1 hour ago');
  assert.strictEqual(L.timeAgo(0, 50 * 60 * 60e3), '2 days ago');
});

test('every CSS sky class the logic can produce exists', () => {
  const css = require('fs').readFileSync(require('path').join(__dirname, '..', 'css', 'app.css'), 'utf8');
  for (const f of ['clear', 'partly', 'grey', 'rain', 'ice', 'snow', 'storm']) for (const t of ['day', 'night'])
    assert.ok(css.includes('.sky-' + f + '-' + t + ' '), 'missing .sky-' + f + '-' + t);
});

test('the service worker caches every icon the app can ask for', () => {
  const sw = require('fs').readFileSync(require('path').join(__dirname, '..', 'sw.js'), 'utf8');
  const names = new Set();
  for (const code of [0, 1, 2, 3, 45, 48, 51, 56, 61, 66, 71, 80, 85, 95, 96]) for (const d of [true, false]) names.add(L.icon(code, d));
  ['not-available', 'sunrise', 'sunset', 'raindrops', 'humidity', 'wind', 'uv-index', 'thermometer', 'barometer'].forEach(n => names.add(n));
  for (const n of names) assert.ok(sw.includes("'" + n + "'"), 'sw.js does not keep ' + n);
});

if (failures.length) {
  console.error(failures.length + ' failed, ' + passed + ' passed\n  ' + failures.join('\n  '));
  process.exit(1);
}
console.log('Weather Week logic: all ' + passed + ' tests passed');
