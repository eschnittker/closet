# The Daily Edit

A digital closet that lays out what to wear each day as a flat lay, chosen for the weather, your calendar and (optionally) your cycle. Runs as an installable web app on iPhone and iPad. Everything is stored on the device; there is no account and no server database.

## What it does

- **Today** — one outfit, laid out flat. Tap a piece to swap just that piece, or Shuffle for a new look. "Wear this" logs it so pieces rotate. After 7pm it plans tomorrow. ☾ is bedside mode (dark, screen stays awake).
- **Closet** — add many photos at once; each is cut out from its background on the device. Type is one tap. Open a piece to see what it pairs with.
- **Gaps** — which wardrobe staples are missing, ranked by how many pieces you own that each would pair with, plus what is gathering dust.
- **Details** — location (weather via Open-Meteo, no key), private calendar link, cycle dates, backup export/import.

## Run it

```
npm install
npm run dev      # local
npm test         # styling-logic tests
npm run build    # production build in dist/
```

Deploys as a static site. The calendar feature needs the one serverless function in `api/calendar.js` (works as-is on Vercel).

## How the stylist decides

`src/engine.js` scores each piece for the day (warmth vs "feels like" temperature, dressiness vs the kind of day, rain, recent wears, cycle phase) and scores colour pairings (`src/color.js`: neutrals anchor, one statement colour at a time). It is rules, not AI, so it works offline and costs nothing to run.

## Known limits

- iOS home-screen **widgets** need a native app; a web app cannot provide one. Add to Home Screen gives an app icon instead.
- Data lives per device. Use Export/Import backup in Details to move it between iPhone and iPad.
- The cycle phase is an estimate from dates, not medical tracking.
- Background removal uses `@imgly/background-removal` (AGPL), which downloads its model from `staticimgly.com` on first use. If that fails, the original photo is kept.
