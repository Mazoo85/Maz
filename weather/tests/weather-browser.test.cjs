// Weather Week in a real browser, as a phone, with the weather services
// answered from recorded data so the run is the same every time.
//   node weather/tests/weather-browser.test.cjs            (Chromium as a phone)
//   ENGINE=webkit node weather/tests/weather-browser.test.cjs   (iPhone, where WebKit is installed)
//   SHOTS=/some/dir to keep screenshots.
'use strict';
const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
let pw = null;
// Same Playwright the repo's other browser suites use (music/tests).
for (const spec of ['playwright', path.join(__dirname, '..', '..', 'music', 'tests', 'node_modules', 'playwright')]) {
  try { pw = require(spec); break; } catch (e) { /* next */ }
}
if (!pw) { console.error('Playwright is not installed. Run: npm --prefix music/tests install'); process.exit(2); }
const { make, WEEK } = require('./fixture.js');

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

function serve() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const f = path.join(ROOT, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

const clone = o => JSON.parse(JSON.stringify(o));

(async () => {
  const srv = await serve();
  const base = 'http://127.0.0.1:' + srv.address().port + '/';
  const engine = process.env.ENGINE === 'webkit' ? pw.webkit : pw.chromium;
  const browser = await engine.launch();
  const device = process.env.ENGINE === 'webkit' ? pw.devices['iPhone 13'] : pw.devices['Pixel 7'];
  const shots = process.env.SHOTS;
  let passed = 0;
  const step = async (name, fn) => { await fn(); passed++; console.log('  ok  ' + name); };

  // What the fake weather service is answering right now.
  let forecast = make();
  let alerts = { features: [] };
  let offline = false;
  let forecastCalls = 0;

  async function newPhone(opts) {
    const ctx = await browser.newContext(Object.assign({}, device, {
      locale: 'en-US', geolocation: { latitude: 40.7128, longitude: -74.006 },
      permissions: opts && opts.noLocation ? [] : ['geolocation'],
      serviceWorkers: 'block',
    }));
    await ctx.route('https://api.open-meteo.com/**', r => {
      forecastCalls++;
      return offline ? r.abort() : r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(forecast) });
    });
    await ctx.route('https://api.weather.gov/**', r => offline ? r.abort() :
      r.fulfill({ status: 200, contentType: 'application/geo+json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(alerts) }));
    await ctx.route('https://api.bigdatacloud.net/**', r => offline ? r.abort() :
      r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ city: 'New York', locality: 'Manhattan', principalSubdivision: 'New York', principalSubdivisionCode: 'US-NY', countryName: 'United States' }) }));
    await ctx.route('https://fonts.googleapis.com/**', r => r.abort());
    await ctx.route('https://fonts.gstatic.com/**', r => r.abort());
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(m.text()); });
    return { ctx, page, errors };
  }

  try {
    // ---------------------------------------------------------------------
    const { ctx, page, errors } = await newPhone();
    await page.goto(base);

    await step('first report appears with your place, now, 25 hours and 8 days', async () => {
      await page.waitForSelector('#report:not([hidden])', { timeout: 15000 });
      assert.strictEqual(await page.textContent('#place'), 'New York, NY');
      assert.strictEqual(await page.textContent('#nowTemp'), '45°');          // 7.3 °C
      assert.strictEqual(await page.textContent('#nowLabel'), 'Partly cloudy');
      assert.strictEqual(await page.locator('#hours .hour').count(), 25);
      assert.strictEqual(await page.locator('#days .day').count(), 8);
      assert.strictEqual(await page.textContent('#days .day:first-child .dName'), 'TodayDec 19');
      assert.strictEqual(await page.textContent('#soon'), 'Rain likely around 8 PM');
      assert.ok((await page.textContent('#changes')).includes('No changes yet'));
      assert.ok((await page.textContent('#status')).startsWith('Live'));
      assert.ok(await page.evaluate(() => document.body.className === 'sky-partly-day'));
      assert.strictEqual(await page.locator('#details .tile').count(), 8);
    });

    await step('every picture on the page loads', async () => {
      const broken = await page.evaluate(() => [...document.images].filter(i => i.complete && i.naturalWidth === 0 && !i.loading.includes('lazy')).map(i => i.src));
      assert.deepStrictEqual(broken, []);
    });

    await step('nothing is wider than the phone', async () => {
      const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      assert.ok(w[0] <= w[1], 'page is ' + w[0] + 'px on a ' + w[1] + 'px screen');
    });
    if (shots) await page.screenshot({ path: path.join(shots, '1-first.png'), fullPage: true });

    await step('a new report that moves the week shows up under Forecast changes', async () => {
      const days = clone(WEEK);
      days[1] = { code: 65, hi: 8.1, lo: 2.5, pop: 90, rain: 20, snow: 0 };
      days[4].hi = 8.0;
      forecast = make({ days });
      alerts = { features: [{ properties: { id: 'urn:a1', event: 'Wind Advisory', headline: 'Wind Advisory until 6 PM Sunday',
        severity: 'Moderate', ends: '2026-12-20T18:00:00-05:00', description: 'West winds 25 to 35 mph with gusts up to 55 mph.',
        instruction: 'Secure outdoor objects.' } }] };
      await page.click('#refresh');
      await page.waitForFunction(() => document.querySelectorAll('#changes li').length === 4, null, { timeout: 10000 });
      const items = await page.locator('#changes li').allTextContents();
      assert.deepStrictEqual(items, ['New alert: Wind Advisory', 'Tomorrow now looks rainy (was cloudy)',
        'Chance of rain tomorrow up to 90% (was 20%)', 'Wednesday\u2019s high up 5° to 46°']);
      assert.ok(await page.isVisible('.toast'));
      assert.ok(await page.isVisible('#alerts .alert'));
      assert.ok((await page.textContent('#alerts')).includes('Wind Advisory'));
    });

    await step('the alert opens to read', async () => {
      await page.click('#alerts summary');
      assert.ok(await page.isVisible('text=Secure outdoor objects.'));
    });
    if (shots) await page.screenshot({ path: path.join(shots, '2-changes.png'), fullPage: true });

    await step('an unchanged report adds nothing, and earlier changes are kept', async () => {
      await page.click('#refresh');
      await page.waitForFunction(() => /No changes/.test((document.querySelector('.toast') || {}).textContent || ''), null, { timeout: 10000 });
      assert.strictEqual(await page.locator('#changes li').count(), 4);
    });

    await step('a day opens to show its details', async () => {
      await page.click('#days .day:nth-child(2) > button');
      assert.ok(await page.isVisible('#days .day:nth-child(2) .dMore'));
      const t = await page.textContent('#days .day:nth-child(2) .dMore');
      assert.ok(t.includes('Heavy rain') && t.includes('90%') && t.includes('0.79 in') && t.includes('7:16 AM'), t);
    });

    await step('switching to °C redraws everything, changes included', async () => {
      await page.click('#openSettings');
      await page.click('label[for=uC]');
      await page.click('.sheet .primary');
      assert.strictEqual(await page.textContent('#nowTemp'), '7°');
      assert.ok((await page.textContent('#changes')).includes('Wednesday\u2019s high up 3° to 8°'));
      assert.ok((await page.textContent('#details')).includes('km/h'));
    });

    await step('settings are kept on the phone', async () => {
      await page.reload();
      await page.waitForSelector('#report:not([hidden])');
      assert.strictEqual(await page.textContent('#nowTemp'), '7°');
      assert.strictEqual(await page.locator('#changes li').count(), 4);
    });

    await step('losing the connection keeps the last report on screen', async () => {
      offline = true;
      await page.click('#refresh');
      await page.waitForFunction(() => /Offline/.test(document.getElementById('status').textContent), null, { timeout: 10000 });
      assert.ok(await page.isVisible('#report'));
      offline = false;
    });

    await step('coming back to the app checks again', async () => {
      const before = forecastCalls;
      await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('weatherweek.v1'));
        s.snapshot.fetchedAt -= 10 * 60 * 1000;          // pretend the report is 10 minutes old
        localStorage.setItem('weatherweek.v1', JSON.stringify(s));
      });
      await page.reload();
      await page.waitForFunction(() => /Live/.test(document.getElementById('status').textContent), null, { timeout: 10000 });
      assert.ok(forecastCalls > before);
    });

    await step('no script errors', async () => { assert.deepStrictEqual(errors, []); });
    await ctx.close();

    // ---------------------------------------------------------------------
    const night = await newPhone();
    forecast = make({ current: { is_day: 0, weather_code: 0 } });
    await night.page.goto(base);
    await step('night sky at night', async () => {
      await night.page.waitForSelector('#report:not([hidden])');
      assert.strictEqual(await night.page.evaluate(() => document.body.className), 'sky-clear-night');
      assert.ok((await night.page.getAttribute('#nowIcon', 'src')).endsWith('clear-night.svg'));
    });
    if (shots) await night.page.screenshot({ path: path.join(shots, '3-night.png') });
    await night.ctx.close();

    // ---------------------------------------------------------------------
    const denied = await newPhone({ noLocation: true });
    await denied.page.goto(base);
    await step('with location off, it explains how to turn it on', async () => {
      await denied.page.waitForFunction(() => /Location is turned off|Can’t find you/.test(document.getElementById('gateTitle').textContent), null, { timeout: 25000 });
      assert.ok(await denied.page.isVisible('#gateBtn'));
      assert.ok(await denied.page.isHidden('#report'));
      assert.deepStrictEqual(denied.errors, []);
    });
    if (shots) await denied.page.screenshot({ path: path.join(shots, '4-denied.png') });
    await denied.ctx.close();

    // ---------------------------------------------------------------------
    const narrow = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true,
      locale: 'en-US', geolocation: { latitude: 40.7128, longitude: -74.006 }, permissions: ['geolocation'], serviceWorkers: 'block' });
    for (const host of ['https://api.open-meteo.com/**', 'https://api.weather.gov/**', 'https://api.bigdatacloud.net/**'])
      await narrow.route(host, r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify(host.includes('meteo') ? forecast : host.includes('weather.gov') ? { features: [] } : { city: 'Springfield', principalSubdivisionCode: 'US-IL' }) }));
    await narrow.route('https://fonts.**', r => r.abort());
    const np = await narrow.newPage();
    await np.goto(base);
    await step('fits a small 360px phone', async () => {
      await np.waitForSelector('#report:not([hidden])');
      const w = await np.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      assert.ok(w[0] <= w[1], 'page is ' + w[0] + 'px on a ' + w[1] + 'px screen');
    });
    await narrow.close();
  } finally {
    await browser.close();
    srv.close();
  }
  console.log('Weather Week in the browser: all ' + passed + ' checks passed');
})().catch(e => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
