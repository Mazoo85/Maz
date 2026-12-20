// Asks the real forecast service for a real place and reads the answer with
// the app's own logic, to catch any change in the service's answer.
//   node weather/tests/weather-live.test.js
'use strict';
const assert = require('assert');
const L = require('../js/logic.js');

(async () => {
  const res = await fetch(L.forecastUrl(40.7128, -74.006));
  assert.ok(res.ok, 'Open-Meteo answered ' + res.status);
  const snap = L.parse(await res.json(), Date.now());
  assert.strictEqual(snap.daily.length, L.DAYS, 'days');
  assert.strictEqual(snap.hourly.length, L.DAYS * 24, 'hours');
  assert.strictEqual(typeof snap.current.temp, 'number', 'current temperature');
  for (const d of snap.daily) {
    assert.ok(/^\d{4}-\d\d-\d\d$/.test(d.date), 'date ' + d.date);
    assert.ok(typeof d.hi === 'number' && typeof d.lo === 'number' && d.hi >= d.lo, 'high/low on ' + d.date);
    assert.notStrictEqual(L.describe(d.code).label, 'Unknown', 'code ' + d.code);
  }
  assert.ok(snap.hourly[L.nowIndex(snap)].time.slice(0, 13) === snap.current.time.slice(0, 13), 'current hour found');
  const h = L.headline(snap, 'F');
  assert.ok(h.soon && h.week);
  assert.deepStrictEqual(L.diff(snap, snap), []);
  console.log('Live forecast read fine: ' + L.temp(snap.current.temp, 'F') + ', ' + L.describe(snap.current.code).label + ' · ' + h.soon + ' · ' + h.week);
})().catch(e => { console.error('FAILED: ' + e.message); process.exit(1); });
