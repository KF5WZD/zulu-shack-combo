# Zulu Shack Combo

One offline-first web app for ham radio, hosted on GitHub Pages.

Live site: https://kf5wzd.github.io/zulu-shack-combo/

## Everything that belongs in the repo (all at the repo root)

| File or folder | What it is |
|---|---|
| `index.html` | The main app. Changes with almost every release. |
| `sw.js` | Offline support. Upload it whenever a release says so. |
| `cw.js` | CW tab: Morse decoder. |
| `train.js` | Train tab: Morse copy and sending practice. |
| `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` | Install-to-home-screen files. Rarely change. |
| `fieldtext/` | Msgs tab (text messaging over radio audio): `index.html`, `app.js`, `styles.css`. |
| `README.md` | This file. |

## Tabs
Main, Spots, Sat, Log, Activate, Parks, Msgs, CW, Train, Planes, More.

## Updating
1. Each release lists which files changed. Upload only those, replacing the old ones.
2. Upload `index.html` last.
3. Open the app. A banner appears when a new version is ready. Tap **Update now**.

## Not in the repo
`aircraft-relay.js` is the Cloudflare Worker code behind the Planes tab. It lives in your Cloudflare account, so keep a copy somewhere safe but do not upload it to GitHub Pages.
