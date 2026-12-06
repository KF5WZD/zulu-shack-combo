# Zulu Shack + Field Text (combined prototype)

Zulu Shack (clock, propagation, spots, satellites, log) with Field Text (acoustic 2-FSK text messaging) added as the **Msgs** tab.

## Layout
- `index.html`, `sw.js`, `manifest.webmanifest`, icons: Zulu Shack (the parent app)
- `fieldtext/`: Field Text v0.8. Also runs on its own at `/fieldtext/`

## How they connect
- One callsign: Field Text reads it from Zulu Shack (change it under More > Settings).
- Incoming Field Text message while you're on another tab: a toast offers View / Log QSO.
- In any conversation, **Log QSO in Zulu Shack** opens the log form pre-filled (call, mode DIGI, comment). Enter the frequency and save.
- Field Text keeps receiving in the background while you use other tabs.

## Deploy for testing (GitHub Pages)
1. New repo, upload these files at the repo root.
2. Settings > Pages > Deploy from branch > `main` / root.
3. Open the https URL (microphone needs https).
4. Phone: Share > Add to Home Screen (iOS) or Install app (Android/Chrome).

## Test checklist
- [ ] Sign in, open Msgs: callsign shows, no second login
- [ ] Change callsign in Settings, reopen Msgs: updates
- [ ] Radio tab: test tones, transmit test packet (dummy load / low level)
- [ ] Two devices: send a message, decode on the other, ACK comes back
- [ ] RX toast appears while on Main tab; Log QSO pre-fills
- [ ] Airplane mode: both halves still load (reload once online first)
- [ ] iPhone/iPad Safari: mic permission, audio output, installed-PWA behavior

## Known limits (prototype)
- Field Text still uses ScriptProcessor for RX (deprecated; AudioWorklet is a later task).
- Field Text demo conversations are still seeded.
- Red night mode doesn't reach the Msgs tab yet.
- No encryption; manual PTT only. Check your privileges before transmitting.
