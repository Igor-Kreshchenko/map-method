# Territory Map Tracker

A static app built with HTML, CSS, and JavaScript ES modules. No build step or backend is required; maps are stored in the browser's `localStorage`.

## Install as an app

The app is a Progressive Web App (PWA). After deploying it to GitHub Pages, open its HTTPS URL:

- **Chrome or Edge on desktop/Android:** choose **Install app** in the app header when it appears, or use the browser's install icon/menu.
- **iPhone or iPad:** open the page in Safari, tap **Share**, then **Add to Home Screen**.

The app shell is cached after the first visit and can then open offline. Map data remains local to the browser and is not synced between devices.

## Run locally

Start a simple HTTP server from the project directory:

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000`. Do not open `index.html` directly with `file://`; browsers may block ES module loading.

## Use a map

New maps are connected hexagonal islands. Click a cell to mark or unmark it. Drag empty space to pan and use the mouse wheel to zoom. To remove a map, return to **Your maps** and use its trash icon; deletion requires confirmation.

## Deploy with GitHub Pages

1. Push the project files to the root of a GitHub repository, keeping `manifest.webmanifest`, `service-worker.js`, and `icons/` in place.
2. Open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, select the `main` branch and `/(root)` folder, then click **Save**.
4. Once published, open the URL shown in the Pages settings.

Data in `localStorage` is specific to each browser and domain. Use the JSON export and import controls at the bottom of the app to move or back up your maps.

When changing the cached app files in a later release, increment `CACHE_NAME` in `service-worker.js` so installed copies replace their offline cache.
