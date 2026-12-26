# Already Yours

Fewer clothes, more outfits. A closet app that treats what you own like a boutique where everything is already paid for. Installable web app for iPhone and iPad; all data stays on the device.

## What works

- **Tomorrow / Today** — pick the plan and a comfort need ("Easy on my waist", "Soft layers", "Room to move"), get up to three looks from pieces you own, switch one piece while the rest stays put, **Add to tomorrow**, and get a $0.00 receipt. In the morning, "I am wearing this" logs the wear.
- **Closet** — add photos (cut out on the device), a review tray for pieces found in order emails, a page per piece (brand, fabric, price, wears, cost per wear when known), and a laundry hamper.
- **Looks** — one underworn piece, up to three ways to wear it.
- **Journal** — "Did it stay on?" one-tap verdict after a real wear, what is in rotation this month, and what has not been worn.

Planning and wearing are separate events. Only a confirmed wear counts, and verdicts feed back into what gets suggested.

## Not built yet

Care-label scanning, the 90% fiber review queue, mirror selfies, inspiration matching, the pre-purchase check, hourly weather, and sync between devices. Several of these need a paid AI vision service and would send photos off the device.

## Run it

```
npm install
npm run dev      # local
npm test         # styling-logic tests
npm run build    # production build in dist/
```

Deploys as a static site (GitHub Pages workflow included). The optional calendar link needs the serverless function in `api/calendar.js`, which runs on Vercel but not on GitHub Pages.

## How the stylist decides

`src/engine.js` scores each piece for the day: warmth against the "feels like" temperature, dressiness against the plan, the comfort need you chose, rain, recent wears, and your own verdicts. `src/color.js` scores colour pairings. It is rules, not AI, so it works offline and costs nothing. It cannot see prints, lengths or proportions, so its styling notes stick to colour, weather and plan.

## Privacy

Closet, photos, comfort notes and cycle dates are stored only on the device. What leaves it: town coordinates to Open-Meteo for weather, the calendar link through the proxy if you add one, fonts from Google Fonts, and a one-time download of the cut-out model from `staticimgly.com` (`@imgly/background-removal`, AGPL).

Visual direction: the "Already Yours" mobile design guide (buttercream, oxblood, olive; Fraunces, Manrope, DM Sans, DM Mono; upright flat lay on a 354 × 338 canvas).
