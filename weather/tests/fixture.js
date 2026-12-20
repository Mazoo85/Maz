// A forecast in exactly the shape Open-Meteo answers with, for the tests.
// make({ start, now, days: [{code, hi, lo, pop, rain, snow}], hourly: fn(i, time) → {code, pop, temp} })
'use strict';

function pad(n) { return String(n).padStart(2, '0'); }
function addDays(date, n) {
  const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) + n * 864e5);
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
}

const WEEK = [
  { code: 2, hi: 9.4, lo: 1.2, pop: 10, rain: 0, snow: 0 },
  { code: 3, hi: 8.1, lo: 2.5, pop: 20, rain: 0.2, snow: 0 },
  { code: 63, hi: 7.0, lo: 3.9, pop: 80, rain: 12.4, snow: 0 },
  { code: 61, hi: 6.2, lo: 1.0, pop: 55, rain: 3.1, snow: 0 },
  { code: 1, hi: 4.8, lo: -2.4, pop: 5, rain: 0, snow: 0 },
  { code: 0, hi: 3.9, lo: -4.1, pop: 0, rain: 0, snow: 0 },
  { code: 73, hi: 0.6, lo: -5.0, pop: 70, rain: 0, snow: 6.3 },
  { code: 3, hi: 2.2, lo: -3.3, pop: 25, rain: 0, snow: 0.4 },
];

function make(opts) {
  opts = opts || {};
  const start = opts.start || '2026-12-19';
  const now = opts.now || start + 'T14:15';
  const days = opts.days || WEEK;
  const hourlyFn = opts.hourly || ((i, t) => {
    const h = +t.slice(11, 13);
    return { code: h >= 20 || h < 3 ? 61 : 2, pop: h >= 20 || h < 3 ? 65 : 10, temp: 4 + 5 * Math.sin((h - 9) / 24 * Math.PI * 2) };
  });
  const H = { time: [], temperature_2m: [], precipitation_probability: [], weather_code: [], is_day: [] };
  for (let i = 0; i < days.length * 24; i++) {
    const t = addDays(start, Math.floor(i / 24)) + 'T' + pad(i % 24) + ':00';
    const v = hourlyFn(i, t);
    H.time.push(t); H.temperature_2m.push(+v.temp.toFixed(1)); H.precipitation_probability.push(v.pop);
    H.weather_code.push(v.code); H.is_day.push(i % 24 >= 7 && i % 24 < 17 ? 1 : 0);
  }
  const D = { time: [], weather_code: [], temperature_2m_max: [], temperature_2m_min: [], precipitation_probability_max: [],
    precipitation_sum: [], snowfall_sum: [], sunrise: [], sunset: [], uv_index_max: [], wind_speed_10m_max: [], wind_gusts_10m_max: [] };
  days.forEach((d, i) => {
    const date = addDays(start, i);
    D.time.push(date); D.weather_code.push(d.code); D.temperature_2m_max.push(d.hi); D.temperature_2m_min.push(d.lo);
    D.precipitation_probability_max.push(d.pop); D.precipitation_sum.push(d.rain); D.snowfall_sum.push(d.snow);
    D.sunrise.push(date + 'T07:16'); D.sunset.push(date + 'T16:33'); D.uv_index_max.push(1.4);
    D.wind_speed_10m_max.push(18.7); D.wind_gusts_10m_max.push(41.4);
  });
  const cur = opts.current || {};
  return {
    latitude: opts.lat != null ? opts.lat : 40.71, longitude: opts.lon != null ? opts.lon : -74.0,
    generationtime_ms: 0.4, utc_offset_seconds: -18000, timezone: 'America/New_York', timezone_abbreviation: 'GMT-5', elevation: 12,
    current_units: {}, hourly_units: {}, daily_units: {},
    current: Object.assign({ time: now, interval: 900, temperature_2m: 7.3, apparent_temperature: 4.1, relative_humidity_2m: 61,
      is_day: 1, weather_code: 2, wind_speed_10m: 14.2, wind_direction_10m: 250, wind_gusts_10m: 33.1, precipitation: 0,
      pressure_msl: 1016.4, cloud_cover: 48 }, cur),
    hourly: H, daily: D,
  };
}

module.exports = { make, WEEK, addDays };
