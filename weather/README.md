# Weather Week

**The weather where you are, the next seven days, and what changed.** Weather Week reads your phone's
location, shows the weather now, the next 24 hours and today plus the next seven days, and keeps
checking. Every time a new report comes in it is compared with the last one, and anything that moved
— rain arriving or clearing, highs and lows shifting 3° or more, snow totals, new weather alerts — is
listed under **Forecast changes**, with a notification if you turn them on.

**Open it:** `https://mazoo85.github.io/Maz/weather/`

A standalone app: it is not part of MAZ ARCADE.

## Put it on your phone's home screen

**iPhone** — open the address above in **Safari**, tap **Share** (the square with the arrow), then
**Add to Home Screen** → **Add**. Open **Weather** from its new icon and allow location.

**Android** — open it in **Chrome**, tap **⋮** → **Add to Home screen** (or **Install app**).

## How "continuously" works

| When | What happens |
|---|---|
| You open the app, or switch back to it | Checks for a new report straight away |
| While it is open | Checks every 10, 15, 30 or 60 minutes (Settings; 15 by default) |
| The connection comes back | Checks again |
| Android, app installed, notifications on | Also checks about once an hour in the background, and notifies you of changes |
| iPhone, app closed | iPhone does not let web apps run in the background, so it catches up the moment you open it |

The forecast models behind it publish new runs roughly every hour, so checking more often than every
10 minutes would not find anything new.

## What it shows

- Now: temperature, conditions, today's high and low, feels-like, and a sky that changes colour with
  the weather and time of day.
- One line on the next 12 hours ("Rain likely around 8 PM") and when the next wet day is.
- Severe weather alerts (US, from the National Weather Service) — tap to read them in full.
- Forecast changes, newest first, with earlier changes kept below.
- Next 24 hours, hour by hour, with the chance of rain.
- Today and the next 7 days, each with its range bar; tap a day for rain and snow amounts, wind,
  gusts, UV, sunrise and sunset.
- Feels like, wind, humidity, UV, rain today, pressure, sunrise and sunset.

Settings: °F or °C, how often to check, notifications, and clearing the change history.

## Privacy

Your location is read from your phone each time the app checks and sent only to the services below,
to get your forecast. Settings, the last report and the change history are kept on your phone only.

## Where the data comes from

- Forecast: [Open-Meteo](https://open-meteo.com/) (free, no key).
- Alerts: [National Weather Service](https://www.weather.gov/) (US only; elsewhere the section stays hidden).
- Place name: [BigDataCloud](https://www.bigdatacloud.com/)'s free reverse-geocoding for apps.
- Icons: [Meteocons](https://github.com/basmilius/weather-icons) by Bas Milius, MIT licence (`icons/LICENSE`).

## Files

| | |
|---|---|
| `index.html`, `css/app.css` | The page |
| `js/logic.js` | Pure logic: the request, reading the answer, the change list, wording, units. Runs in the page, the service worker and Node |
| `js/app.js` | Location, checking on a timer, drawing, settings, notifications |
| `sw.js` | Offline copy of the app and the Android background check |
| `tests/` | `weather-logic.test.js` (plain Node), `weather-live.test.js` (reads a real forecast), `weather-browser.test.cjs` (Playwright as a phone, with recorded weather) |

```sh
node weather/tests/weather-logic.test.js
node weather/tests/weather-browser.test.cjs                 # Chromium as a Pixel 7
ENGINE=webkit node weather/tests/weather-browser.test.cjs   # WebKit as an iPhone 13
```
