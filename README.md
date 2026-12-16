# Mis sitios

A lightweight personal app to save recommended places (vintage shops, restaurants, bars, cafés, workshops…) in lists and explore them on a map or as a list.

I built it because I loved the original simplicity of list-based place apps like Hypelist and wanted a focused version for my own use: save a place in seconds, see what I have nearby, and jump to Google Maps when I want to go.

> The interface is in Spanish, since this is the app I use day to day.

## Features

- **Map and list views** with colour-coded pins per category; visited places are marked differently.
- **Nearby**: centres the map on your location and sorts places by distance.
- **Filters** by category, by list (e.g. "Murcia", "Brussels trip") and free-text search.
- **Quick capture**: search by name or address, paste a Google Maps link (coordinates are parsed from the URL), drop a pin on the map, or use your current location.
- **Place card** with 1–5 star rating, "want to go / been there" status, notes, and links to the website, the Google Maps listing and directions.
- **Customisable** lists and categories (name and colour).
- **JSON backup**: export and import, so data can move between devices.
- **Installable** on iOS/Android home screens as a web app.

## Tech stack

- Vanilla JavaScript (ES2020), HTML and CSS: no framework and no build step.
- [Leaflet](https://leafletjs.com/) for the map, with OpenStreetMap data and CARTO basemap tiles (light and dark themes).
- Place search via [Photon](https://photon.komoot.io/) (OpenStreetMap), with Nominatim as a fallback.
- `localStorage` for persistence; Geolocation API for "nearby".
- Mobile-first layout with safe-area support for iPhone, and a web app manifest.

## Design decisions

- **No backend, no accounts.** Data stays on the device, which keeps the app fast, private and free to host. Export/import covers backups.
- **OpenStreetMap instead of the Google Maps JavaScript API.** It avoids API keys and billing for a personal tool, while every place still links to Google Maps for reviews, opening hours and directions.
- **Google Maps link parsing.** Pasting a full link extracts the place's coordinates (`!3d…!4d…`, `@lat,lng` or `q=lat,lng`) and its name, so saving a place found in Google Maps takes one paste.
- **Safe rendering.** All user-entered text is escaped before being inserted into the DOM.

## Project structure

```
index.html            App shell
css/styles.css        Styles (light and dark themes)
js/app.js             App logic: data model, map, views, forms, search, backup
manifest.webmanifest  Web app manifest
assets/               App icons
```

## Running it

Open `index.html` in a browser, or serve the folder with any static server:

```bash
python3 -m http.server 8000
```

Geolocation requires HTTPS or `localhost`. The live version is hosted on GitHub Pages.

## Roadmap

- Optional sync between devices
- Import of saved places from Google Maps
- Photos per place

## License

Copyright © 2026 Victoria Carbonell Sánchez. All rights reserved. This code is published for viewing purposes only; see [LICENSE](LICENSE).
