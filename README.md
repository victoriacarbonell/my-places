<h1 align="center">
  <img src="docs/assets/banner.svg" alt="My Places: save the places people recommend to you and find them on a map" width="100%">
</h1>

<p align="center">
  <a href="https://my-places.vercel.app"><img src="https://img.shields.io/badge/live%20demo-Vercel-000000" alt="Live demo on Vercel"></a>
  <img src="https://img.shields.io/badge/PWA-offline-E84C88" alt="Installable PWA that works offline">
  <img src="https://img.shields.io/badge/vanilla%20JS-no%20framework-F7DF1E" alt="Vanilla JavaScript, no framework">
  <img src="https://img.shields.io/badge/Supabase-RLS-3ECF8E" alt="Supabase with Row Level Security">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-PolyForm%20Strict-F472B6" alt="License: PolyForm Strict 1.0.0"></a>
</p>

A mobile-first web app to save the places people recommend to me (restaurants, vintage shops, bars, cafés, exhibitions…) and find them again on a map when I am out.

Recommendations come from everywhere: a friend's message, a reel, a Google Maps link, a market that is only on this month. I wanted one place to drop them in seconds and, later, answer "what was that café Lucía told me about?" or "what do I have near here?". I loved the original simplicity of list apps like Hypelist, so this is my own focused version, with the things I missed: who recommended each place, what to order, a random "where shall we go today?", shared lists with friends and a map of everywhere I have been.

**Live demo: [my-places.vercel.app](https://my-places.vercel.app)** (open it on your phone and add it to the home screen). It works without an account; signing in syncs your places across devices.

> The interface is in Spanish and English (it follows the device language). The code, comments and docs are in English.

| Your places | Place card | “Where shall we go today?” | Chosen for you | Filters |
|---|---|---|---|---|
| ![List of places with price, distance, tags and whether they are open](docs/screenshots/list.png) | ![Place card with rating, visit diary, who recommended it and what to order](docs/screenshots/place.png) | ![Random picker options: places to visit or favourites, type, distance, price and tags](docs/screenshots/picker.png) | ![The place the picker chose, with directions](docs/screenshots/picker-result.png) | ![Filters by type, tags, price and rating](docs/screenshots/filters.png) |

| Travel map | Stats | Plans and shared lists | New place | Dark theme | Sign-in |
|---|---|---|---|---|---|
| ![World map of the countries and cities visited](docs/screenshots/travel-map.png) | ![Stats: places, visits per month and favourite types](docs/screenshots/stats.png) | ![Plans, with the shared lists tab](docs/screenshots/plans.png) | ![New place form that fills itself from a pasted link](docs/screenshots/new-place.png) | ![List of places in the dark theme](docs/screenshots/list-dark.png) | ![Sign-in with Google or a username and password](docs/screenshots/sign-in-dark.png) |

<sub>Screenshots use made-up sample places and people.</sub>

## Highlights

- **Local-first with cloud sync**: the app reads and writes on the device, works offline and syncs in the background with Supabase (last write wins, deletions as tombstones, versioned photos in a private bucket).
- **Security in the database**: Row Level Security on every table and on the photos, including shared lists where members read each other's places but can only remove their own. The policies were tested against a real Postgres with users trying to read, join and edit what they should not.
- **Hardened front end**: a strict Content Security Policy, no code from CDNs (libraries are vendored with pinned SHA-512 hashes), everything escaped before it reaches the DOM, and a CAPTCHA on username sign-up.
- **No framework, no backend of my own**: vanilla JavaScript, HTML and CSS served as static files, with a service worker for offline use, Spanish and English, and light and dark themes.
- **Done in the browser**: parsing Google Takeout exports (.zip included, with `DecompressionStream`), compressing a whole selection into a share link, creating calendar files with alarms, and working out the country of each place from map outlines.

## Features

### Saving a place in seconds

- **Paste a Google Maps link and the rest fills itself.** The app reads the name and coordinates from the link (or finds the place by name when it is a short share link), then looks it up in OpenStreetMap to complete the address, city, region, country, website and category.
- **Save from Instagram, TikTok or Google Maps**: on Android the installed app appears in the share sheet; on iPhone, copy the link and tap “Pegar” in the form. Video links go to “where you found it”, map links fill in the place.
- **Import your Google Maps lists** from a Google Takeout export (.zip, .csv or .json). Takeout lists carry no coordinates, so each place is looked up by name near you and only placed when the name matches.
- **Tags, price and what to order**: free tags such as “terrace” or “dog friendly”, a € to €€€€ price and the dishes to try. Filter by tags (places with all of them), by price and by your minimum rating.
- **Who recommended it**: save the person, see all their recommendations from a place card, and group the list by person.
- **Where you found it**: save the reel or TikTok that recommended the place and open it from its card.
- **Photos**: resized on the device and stored in IndexedDB; places without one show an illustration built from their category's emoji and colour.
- **Places with dates**: markets, exhibitions or pop-ups that are only on for a while. The app flags the ones that end within a week, and adds them to your calendar with a real reminder two days before they end (plans with a date get one the evening before).

### Deciding where to go

- **“Where shall we go today?”**: tell the app what you fancy (places to visit or favourites, type, distance, maximum price, tags, open now) and it picks one at random, without repeating until all have come up.
- **Pending places nearby**: one tap lists what you still want to visit within 2 km (open ones first), with a “surprise me” button.
- **Open now**: opening hours from OpenStreetMap, shown as open or closed on cards and place details.
- **Map, list and album views** with colour-coded pins per category; visited places are marked differently.
- **Opens where you are**: the map centres on your current location on launch.
- **Categories as lists**: a short starting set (restaurants, cafés, bars, shops, culture, outdoors, stays) plus any you add; filter by several at once.
- **Filter or group by place**: filter by city, region or country, and group the list by city or by category.
- **Emoji categories**: each category has its own emoji and colour on pins and cards, editable from the settings. Categories are picked from a foldable sidebar on tablets and desktop, or a menu on phones.

### Plans and friends

- **Plans**: group places for a day or a trip, reorder them or sort them by distance, see them numbered and joined on the map, open the route in Google Maps and share the plan by link.
- **Shared lists with friends** (needs cloud sync): you and your friends add places to the same list and see them on the map. People join with an invite link the owner can replace at any time; each person can only remove what they added, and personal notes and photos are never shared unless you choose to include your notes.
- **Share a selection by link**: the places you are viewing travel compressed inside the link itself (no server, no photos); whoever opens it can add them to their own app, credited to you.

### Remembering where you have been

- **Place card** with 1–5 star rating (also a filter and a “favourites” option when picking a place), "want to go / been there" status, notes, and links to the website, the Google Maps listing and directions.
- **Visit diary and photo album**: date of the visit and “would you go back?”, up to 20 photos per place (swipe through them on the place card, pick the cover), and an album view with all your photos grouped by month.
- **Your travel map**: the countries and cities you have been to, coloured on a world map, plus the countries where you still have places to visit.
- **Your stats**: places visited, visits per month, favourite types, top cities and who recommends best (by the places you would go back to).

### An app on your phone

- **Installable** on iOS/Android home screens as a web app.
- **Works offline**: a service worker keeps the app, its libraries and the map areas you have seen, so it opens without a connection.
- **Home-screen shortcuts** (Android): press and hold the icon to add a place, ask “where shall we go today?” or see what is nearby.
- **Asks for location like a phone app**: explains why before the system prompt and, if location is blocked, shows the steps to unblock it on iPhone or Android.
- **Cloud sync with Google, or a username and password** (optional): places, categories, plans and photos are saved to Supabase and synced across devices; each user only sees their own data. Without an account the app works fully offline on the device.
- **JSON backup**: export and import, as an extra safety copy.
- **Spanish and English**: follows the device language, or choose it in the settings. Your own data (types, notes) is never translated.
- **Light, dark or automatic theme**, and three map styles: soft colour (default), grey and full colour.

## Tech stack

- Vanilla JavaScript (ES2020), HTML and CSS: no framework, and no build step needed (Vercel uses a small one only to write the configuration).
- [Leaflet](https://leafletjs.com/) with a [MapLibre GL](https://maplibre.org/) vector basemap: [OpenFreeMap](https://openfreemap.org/) styles (Positron recoloured at runtime, or Liberty), with OpenStreetMap raster tiles as a fallback.
- Geodata from OpenStreetMap: [Photon](https://photon.komoot.io/) for place search and [Nominatim](https://nominatim.org/) for addresses, websites and categories.
- [Supabase](https://supabase.com/) for sign-in (Google, or a username and password), Postgres and file storage, with Row Level Security.
- [emoji-picker-element](https://github.com/nolanlawson/emoji-picker-element) for choosing emojis; [Inter](https://rsms.me/inter/) and [Outfit](https://github.com/Outfitio/Outfit-Fonts) fonts, via [Fontsource](https://fontsource.org/).
- All libraries and fonts are served from the app itself (`vendor/`), not from CDNs.
- Country outlines from [Natural Earth](https://www.naturalearthdata.com/) (1:110m, public domain), via [world-atlas](https://github.com/topojson/world-atlas); country names from the browser (`Intl.DisplayNames`).
- Calendar files in iCalendar format (`.ics`), generated on the device.
- `localStorage` for data and IndexedDB for photos (local-first cache); Geolocation API for "nearby".
- Mobile-first layout with safe-area support for iPhone, and a web app manifest.

## Design decisions

- **Local-first with optional cloud sync.** The app reads and writes local data and syncs in the background, so it is fast and works offline. Sync pulls everything, merges by an `updated` timestamp (last write wins) and pushes only what changed, with deletions sent as tombstones. Photos are versioned and stored in a private bucket.
- **Security in the database, not the client.** The Supabase publishable key ships with the app by design; every table and the photos bucket are locked down with Row Level Security so each user can only reach their own rows and files ([`supabase/schema.sql`](supabase/schema.sql)).
- **Static hosting.** No server code: the app is plain static files hosted on Vercel and talks to Supabase directly. The only build step, for Vercel, copies the files and writes the Supabase URL and public key from environment variables; it refuses to run with a secret key.
- **Shared lists live in the cloud, personal places do not have to.** Your own places stay local-first and private. Shared lists are cloud data that every member reads: only members can see a list, joining needs the invite code, and the database (not the app) signs each shared place with its author and decides who may remove it. The policies were tested against Postgres with several users trying to read, join, edit and remove what they should not.
- **Reminders through the calendar.** A web app cannot notify you when it is closed (not on iPhone at all), so dated places and plans become calendar events with an alarm, which the phone does show.
- **OpenStreetMap instead of the Google Maps APIs.** It avoids API keys and billing for a personal tool, while every place still links to Google Maps for reviews, opening hours and directions.
- **Autofill from a Google Maps link.** Full links carry coordinates (`!3d…!4d…`, `@lat,lng`); share-sheet short links do not, so the app uses the place name that comes with them and searches near you. OSM tags (`amenity=cafe`, `shop=second_hand`, `tourism=viewpoint`…) are mapped to categories, and only empty fields are filled.
- **Polite use of free services.** Nominatim requests are kept to one per second, as its usage policy asks.
- **Safe rendering.** All user-entered and fetched text is escaped before being inserted into the DOM, links only open `http(s)` addresses, and colours from outside (imported copies, shared links and lists) must be hex colours.
- **No code from other servers.** Leaflet, MapLibre, supabase-js, the emoji picker and the fonts are copied into `vendor/` by [`scripts/vendor.mjs`](scripts/vendor.mjs), which checks each npm package against a pinned SHA-512 hash. A compromised CDN cannot run code in the app, and the fonts no longer go through Google.
- **Content Security Policy.** [`vercel.json`](vercel.json) only lets the browser run scripts from the app itself (no inline scripts) and, for the CAPTCHA, Cloudflare Turnstile; and talk to Supabase, the map tiles, Photon and Nominatim. If someone manages to slip HTML into the page, the browser still refuses to run it or send data elsewhere. It also forbids showing the app inside another site (against clickjacking) and forces HTTPS.

## Project structure

```
index.html            App shell
css/styles.css        Styles (light and dark themes)
js/app.js             App logic: data model, map, views, forms, search, sync, backup
js/theme.js           Applies the saved theme before the page is drawn
js/config.js          Supabase settings: empty in the repository (local-only); written by the build on Vercel
supabase/schema.sql   Tables, Row Level Security policies, shared lists and photo storage
sw.js                 Service worker (offline use)
manifest.webmanifest  Web app manifest (share target and home-screen shortcuts)
assets/               App icons and world.json (country outlines for the travel map)
vendor/               Third-party libraries and fonts, each with its licence (written by scripts/vendor.mjs)
scripts/build.mjs     Build for Vercel: copies the app to dist/ and writes js/config.js from the environment
scripts/vendor.mjs    Copies the libraries into vendor/ from npm, checking pinned hashes
vercel.json           Vercel settings: build command, output folder and security headers
```

## Running it

Open `index.html` in a browser, or serve the folder with any static server:

```bash
python3 -m http.server 8000
```

Geolocation requires HTTPS or `localhost`.

## Deploying on Vercel with Supabase

**1. Supabase (database and sign-in)**

1. Create a project at [supabase.com](https://supabase.com/).
2. In **SQL Editor**, paste and run [`supabase/schema.sql`](supabase/schema.sql). Run it again after updating the app: it only adds what is missing and never deletes data.
3. In **Authentication → Sign In / Providers**, enable **Google** with an OAuth client from [Google Cloud](https://console.cloud.google.com/apis/credentials) (type “Web application”) whose authorised redirect URI is exactly `https://<project>.supabase.co/auth/v1/callback` (otherwise Google answers `redirect_uri_mismatch`). While the Google app is in “Testing”, only the accounts added under **Audience → Test users** can sign in; the sign-in screen says so. Once the Google app is published, set `GOOGLE_TESTING` to `false` in `js/app.js` to hide that notice.
4. For sign-in with a username and password: in **Authentication → Sign In / Providers → Email**, keep **Email** on and turn **Confirm email** off. There is no email: the username becomes an address on a reserved domain (`usuarios.mis-sitios.example`) that never receives mail, so no email is sent and a forgotten password cannot be reset. A username account and a Google account are separate accounts.
5. In **Project Settings → API Keys**, copy the project URL and the **publishable** (or legacy **anon**) key. Never use the secret or `service_role` key in the app.

**2. Vercel (hosting)**

1. In [Vercel](https://vercel.com/new), import this GitHub repository. [`vercel.json`](vercel.json) already sets the build command and the output folder: leave “Framework Preset” as **Other**.
2. In **Settings → Environment Variables**, add `SUPABASE_URL` and `SUPABASE_ANON_KEY` with the values above (Vercel's Supabase integration names, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, also work).
3. Deploy. Without the variables the app still deploys, in local-only mode.

**3. Connect them**

In Supabase, **Authentication → URL Configuration**: set **Site URL** to your Vercel address (e.g. `https://mis-sitios.vercel.app`) and add it to **Redirect URLs** as `https://mis-sitios.vercel.app/**`. To sign in on preview deployments too, also add `https://*-<your-vercel-team>.vercel.app/**`.

**4. CAPTCHA against bots (optional)**

Supabase can require a [Cloudflare Turnstile](https://www.cloudflare.com/application-services/products/turnstile/) check for username sign-up and sign-in (Google sign-in does not use it). Do it in this order, or nobody can sign in with a username in between:

1. In Cloudflare, **Turnstile → Add widget**: add your Vercel domain (and `localhost` to test), mode **Managed**. Copy the **site key** and the **secret key**.
2. In Vercel, add the environment variable `TURNSTILE_SITE_KEY` with the site key (it is public) and redeploy.
3. Only then, in Supabase, **Authentication → Attack Protection**: turn on **CAPTCHA protection**, provider **Turnstile**, and paste the **secret key**.

To check the build locally: `SUPABASE_URL=… SUPABASE_ANON_KEY=… node scripts/build.mjs` and serve the `dist/` folder.

## License and disclaimer

Copyright © 2026 Victoria Carbonell Sánchez.

This project is **source-available** under the
[PolyForm Strict License 1.0.0](LICENSE). In short (the [license text](LICENSE) is what
counts):

- **You may** read the code and run it, unmodified, for a noncommercial purpose.
- **You may not** sell it or use it commercially, share or distribute copies of it, or
  modify it or publish works based on it.

GitHub's terms let anyone view this public repository and fork it on GitHub; the
license grants nothing beyond that. It is not an open-source license. To ask for any
other use, [open an issue](https://github.com/victoriacarbonell/my-places/issues).

Not affiliated with, endorsed by or sponsored by Google or Hypelist. "Google Maps" is a
trademark of Google LLC, used here only to describe what the app links to. Map data
© OpenStreetMap contributors; basemap by OpenFreeMap and OpenMapTiles. Country outlines
from Natural Earth (public domain), prepared by world-atlas (© Mike Bostock, ISC licence). The
libraries and fonts in `vendor/` keep their own licences, included next to each one: Leaflet
(BSD-2-Clause), MapLibre GL (BSD-3-Clause), maplibre-gl-leaflet (ISC), supabase-js (MIT),
emoji-picker-element and its data (Apache-2.0), Inter and Outfit (SIL Open Font License 1.1). The
PolyForm licence above covers only this project's own code. Photon and Nominatim are subject to
their own terms of use.
