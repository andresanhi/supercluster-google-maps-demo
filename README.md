# Supercluster + Google Maps (Angular demo)

![](public/supercluster_demo.gif)

Minimal Angular demo showing how to render **100k+ markers** in Google Maps using:

- `supercluster` (via `supercluster-googlemaps-adapter`)
- An **anonymous** client-generated dataset (simulates an API)

Upstream repos:

- https://github.com/mapbox/supercluster
- https://github.com/andreyh13/supercluster-googlemaps-adapter

## What this demo does

1. Generates **N random points** (id, name, description, lat/lng).
2. Converts them to a **GeoJSON FeatureCollection**.
3. Loads Google Maps JS API dynamically (script injection).
4. Loads the adapter **lazily** (dynamic `import()`) once `google.maps` exists.
5. Renders clusters and opens an InfoWindow when clicking a point marker.

## Requirements

- Node.js + npm
- A Google Maps JavaScript API key (optional)

This repo does **not** ship an API key and does not store it.

Depending on your Google Maps project settings, the map may:

- render with a “For development purposes only” watermark (common in dev), or
- fail with errors such as `MissingKeyMapError`

## Run

```bash
npm install
npm start
```

Open: `http://localhost:4200`

## Providing the API key (without committing it)

Options:

- Paste it in the UI input “Google Maps API key” (not persisted).
- Provide it via URL: `http://localhost:4200/?key=YOUR_KEY`

## Fake API (100k+ points)

The service [src/app/services/fake-markers-api.service.ts](src/app/services/fake-markers-api.service.ts) simulates an API and returns an array of `count` items.

- Fields: `id`, `name`, `description`, `lat`, `lng`.
- Distribution: 80% Colombia (mostly around Medellín + other major cities), 10% USA, 10% Mexico.
- Chunked generation: yields every 10k items to reduce main thread freezing for large counts.

## Google Maps loading (why this approach)

Google Maps JS API is a third-party **script**. This demo injects it via:

- [src/app/services/google-maps-loader.service.ts](src/app/services/google-maps-loader.service.ts)

This avoids:

- Hardcoding API keys in the repo.
- Relying on a fixed `<script>` tag in `index.html`.
- Accidental double loads (the loader is “load once”).

## Why the adapter is loaded with a dynamic `import()`

`supercluster-googlemaps-adapter` assumes the Google Maps JS API is already present.

If you import it at the top-level, for example:

```ts
import { SuperClusterAdapterLoader } from 'supercluster-googlemaps-adapter';
```

…you will often see errors like:

- `ReferenceError: google is not defined`
- `TypeError: Cannot read properties of undefined (reading 'maps')`

Because the module gets evaluated before the external Google Maps script is loaded.

This demo fixes it by:

1) Loading Google Maps first (`await mapsLoader.load(...)`)
2) Only then doing:

```ts
const adapterModule = await import('supercluster-googlemaps-adapter');
```

Implementation: [src/app/app.ts](src/app/app.ts)

### CommonJS / UMD export note

The adapter is shipped as a UMD bundle. Depending on the bundler, the module may export the loader class either:

- as a named export (`SuperClusterAdapterLoader`), or
- as the default export (the loader class itself)

The demo code handles both.

## Cluster configuration

The adapter exposes a `Builder` to configure clustering. This demo uses:

- `withRadius(radiusPx)`: cluster radius in pixels.
- `withMinZoom(minZoom)`: minimum zoom where clusters are generated.
- `withMaxZoom(maxZoom)`: maximum zoom where clusters are generated.

And a couple of hooks:

- `withUpdateMarkerOptions(...)`: attach metadata to markers and optionally update marker options.
- `withMarkerClick(...)`: open an InfoWindow for point markers.

## Notes

- The UI and dataset are intentionally minimal to keep the example easy to read.
- The API key is your responsibility and should never be committed.
