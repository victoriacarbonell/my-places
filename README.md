# Mis sitios

<a href="LICENSE"><img src="https://img.shields.io/badge/license-PolyForm%20Strict-F472B6" alt="License: PolyForm Strict 1.0.0"></a>

A lightweight personal app to save recommended places (vintage shops, restaurants, bars, cafés, workshops…) in lists and explore them on a map or as a list.

I built it because I loved the original simplicity of list-based place apps like Hypelist and wanted a focused version for my own use: save a place in seconds, see what I have nearby, and jump to Google Maps when I want to go.

> The interface is available in Spanish and English.

## Features

- **Paste a Google Maps link and the rest fills itself.** The app reads the name and coordinates from the link (or finds the place by name when it is a short share link), then looks it up in OpenStreetMap to complete the address, city, region, country, website and category.
- **Save from Instagram, TikTok or Google Maps**: on Android the installed app appears in the share sheet; on iPhone, copy the link and tap “Pegar” in the form. Video links go to “where you found it”, map links fill in the place.
- **Pending places nearby**: one tap lists what you still want to visit within 2 km (open ones first), with a “surprise me” button.
- **Who recommended it**: save the person, see all their recommendations from a place card, and group the list by person.
- **Visit diary and photo album**: date of the visit and “would you go back?”, up to 20 photos per place (swipe through them on the place card, pick the cover), and an album view with all your photos grouped by month.
- **Plans**: group places for a day or a trip, reorder them or sort them by distance, see them numbered and joined on the map, open the route in Google Maps and share the plan by link.
- **Import your Google Maps lists** from a Google Takeout export (.zip, .csv or .json). Takeout lists carry no coordinates, so each place is looked up by name near you and only placed when the name matches.
- **Your stats**: places visited, visits per month, favourite types, top cities and who recommends best (by the places you would go back to).
- **Works offline**: a service worker keeps the app, its libraries and the map areas you have seen, so it opens without a connection.
- **Asks for location like a phone app**: explains why before the system prompt and, if location is blocked, shows the steps to unblock it on iPhone or Android.
- **Open now**: opening hours from OpenStreetMap, shown as open or closed on cards and place details.
- **Share a selection by link**: the places you are viewing travel compressed inside the link itself (no server, no photos); whoever opens it can add them to their own app, credited to you.
- **Map, list and album views** with colour-coded pins per category; visited places are marked differently.
- **Opens where you are**: the map centres on your current location on launch.
- **Categories as lists**: a short starting set (restaurants, cafés, bars, shops, culture, outdoors, stays) plus any you add; filter by several at once.
- **Filter or group by place**: filter by city, region or country, and group the list by city or by category.
- **Photos**: resized on the device and stored in IndexedDB; places without one show an illustration built from their category's emoji and colour.
- **Where you found it**: save the reel or TikTok that recommended the place and open it from its card.
- **Emoji categories**: each category has its own emoji and colour on pins and cards, editable from the settings. Categories are picked from a foldable sidebar on tablets and desktop, or a menu on phones.
- **Spanish and English**: follows the device language, or choose it in the settings. Your own data (types, notes) is never translated.
- **Light, dark or automatic theme**, and three map styles: soft colour (default), grey and full colour.
- **Place card** with 1–5 star rating, "want to go / been there" status, notes, and links to the website, the Google Maps listing and directions.
- **Cloud sync with Google sign-in** (optional): places, categories, plans and photos are saved to Supabase and synced across devices; each user only sees their own data. Without an account the app works fully offline on the device.
- **JSON backup**: export and import, as an extra safety copy.
- **Installable** on iOS/Android home screens as a web app.

## Tech stack

- Vanilla JavaScript (ES2020), HTML and CSS: no framework and no build step.
- [Leaflet](https://leafletjs.com/) with a [MapLibre GL](https://maplibre.org/) vector basemap: [OpenFreeMap](https://openfreemap.org/) styles (Positron recoloured at runtime, or Liberty), with OpenStreetMap raster tiles as a fallback.
- Geodata from OpenStreetMap: [Photon](https://photon.komoot.io/) for place search and [Nominatim](https://nominatim.org/) for addresses, websites and categories.
- [Supabase](https://supabase.com/) for sign-in (Google), Postgres and file storage, with Row Level Security.
- `localStorage` for data and IndexedDB for photos (local-first cache); Geolocation API for "nearby".
- Mobile-first layout with safe-area support for iPhone, and a web app manifest.

## Design decisions

- **Local-first with optional cloud sync.** The app reads and writes local data and syncs in the background, so it is fast and works offline. Sync pulls everything, merges by an `updated` timestamp (last write wins) and pushes only what changed, with deletions sent as tombstones. Photos are versioned and stored in a private bucket.
- **Security in the database, not the client.** The Supabase publishable key ships with the app by design; every table and the photos bucket are locked down with Row Level Security so each user can only reach their own rows and files ([`supabase/schema.sql`](supabase/schema.sql)).
- **Static hosting.** No server code: the app is served by GitHub Pages and talks to Supabase directly.
- **OpenStreetMap instead of the Google Maps APIs.** It avoids API keys and billing for a personal tool, while every place still links to Google Maps for reviews, opening hours and directions.
- **Autofill from a Google Maps link.** Full links carry coordinates (`!3d…!4d…`, `@lat,lng`); share-sheet short links do not, so the app uses the place name that comes with them and searches near you. OSM tags (`amenity=cafe`, `shop=second_hand`, `tourism=viewpoint`…) are mapped to categories, and only empty fields are filled.
- **Polite use of free services.** Nominatim requests are kept to one per second, as its usage policy asks.
- **Safe rendering.** All user-entered and fetched text is escaped before being inserted into the DOM.

## Project structure

```
index.html            App shell
css/styles.css        Styles (light and dark themes)
js/app.js             App logic: data model, map, views, forms, search, sync, backup
js/config.js          Supabase project URL and publishable key (empty = local-only)
supabase/schema.sql   Tables, Row Level Security policies and photo storage
sw.js                 Service worker (offline use)
manifest.webmanifest  Web app manifest (with share target)
assets/               App icons
```

## Running it

Open `index.html` in a browser, or serve the folder with any static server:

```bash
python3 -m http.server 8000
```

Geolocation requires HTTPS or `localhost`. The live version is hosted on GitHub Pages.

## Cloud setup

1. Create a Supabase project and run [`supabase/schema.sql`](supabase/schema.sql) in its SQL editor.
2. Enable the Google provider in Authentication, with an OAuth client from Google Cloud whose redirect URI is `https://<project>.supabase.co/auth/v1/callback`.
3. Add the app's URL to Authentication → URL Configuration (Site URL and Redirect URLs).
4. Put the project URL and publishable key in [`js/config.js`](js/config.js).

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
© OpenStreetMap contributors; basemap by OpenFreeMap and OpenMapTiles. Leaflet,
MapLibre GL, Photon and Nominatim are subject to their own licenses and terms of use.
