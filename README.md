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
| `radios.js` | The list of radio models (commands, serial speeds, modes, setup notes). Add a radio by copying an entry. |
| `tx.js` | Radio tab: VFO and waterfall, CAT control, and Morse sending as an audio tone plus CAT push-to-talk (desktop Chrome/Edge only). |
| `modem.js` | Data-mode modem engine: PSK31/63/125 (BPSK and QPSK) and RTTY, matching FLDIGI's on-air formats. No screen code. |
| `data.js` | Data tab: waterfall, click-to-tune, receive text, macros and sending (uses the radio connection from `tx.js`). |
| `mesh.js` | Mesh tab: Meshtastic and MeshCore radios over USB or Bluetooth (chat, stations map with Simple/Street/Satellite layers and wheel or pinch zoom, station list, spot yourself, log mesh contacts). Chrome/Edge on a computer, or Chrome on Android. |
| `nav.js` | Grouped tab bar, first-run feature chooser, Features card and text size. |
| `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` | Install-to-home-screen files. Rarely change. |
| `fieldtext/` | Msgs tab (text messaging over radio audio): `index.html`, `app.js`, `styles.css`. |
| `README.md` | This file. |

## Sync across devices
Log tab > Sync across devices keeps your logbook and POTA activations the same on every phone and computer you turn it on for. It needs your own free sync server: `sync-worker.js` on Cloudflare with a D1 database (steps are at the top of that file). Your callsign is the account and you choose a sync passphrase. Changes made offline are kept and sent when you are back online. Settings such as your location stay separate on each device.

## Tabs
Shown as groups: Home, Spots, Log (Logbook, Activate, Parks), Sky (Satellites, Planes), Code (Decoder, Practice, Radio, Data), Messages (Mesh), More. New users choose Simple or Everything on first sign-in; this can be changed in More > Features. Each screen has a short help note (first visit) and a ? Help button. Messages is greyed out until it is ready (developer preview: add `?msgs=on` to the web address).

## Updating
1. Each release lists which files changed. Upload only those, replacing the old ones.
2. Upload `index.html` last.
3. Open the app. A banner appears when a new version is ready. Tap **Update now**.

## Not in the repo
`aircraft-relay.js` is the Cloudflare Worker code behind the Planes tab. It lives in your Cloudflare account, so keep a copy somewhere safe but do not upload it to GitHub Pages.

`sync-worker.js` is the Cloudflare Worker for Sync across devices. It also lives in your Cloudflare account, not in the repo.
