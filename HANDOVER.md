# Drops: handover (10-12-2026)

## State
- Live as a website via GitHub Pages (`main` / root). Entry: `index.html` redirects to `drops.html`.
- `drops.html` is still a standalone file (settings inline, no dependency on other files). Pages-only extras: `manifest.webmanifest`, icons, `sw.js` (offline shell, network-first).
- Only `drops.html`, the Pages files and `README.md` were changed in this round. `drops-admin.html`, `drops-status.html` and `Code.gs` only got `noindex` / are untouched.

## Participant app: what changed
- **Draft**: the New Drop form is stored per callsign on every edit (`drops_draft_v1_<callsign>`) and restored on login; dot on the New tab while an unsent draft exists. Clear asks for confirmation when the form has content.
- **Stay logged in**: a reload keeps the session unless `SHARED_PASSWORD` changes. Log out is on Home, under DISPLAY.
- **Push queue**: "Save & push" / "Push" that fails without signal sets `note.pushPending`; retried on `online`, on returning to the app and every 45 s. Server-side errors (`data.error`) are not retried. Badge on the Lakes tab, QUEUED badge on cards.
- **Offline reads**: uplinks, ripple feed, IC mapping (date keeps ticking from the cached anchor and ratio), stream list and the full Dive list are cached in `localStorage` (`drops_cache_v1_*`) and shown with a "saved copy" note.
- **Templates removed**: replaced by a one-line hint of what to send. `note.template` is still written as an empty string to keep the sheet column.
- **Streams**: chip input with suggestions (datalake streams cached, plus local ones); the hidden `#field-streams` / `#detail-streams` inputs still hold the comma-separated string.
- **Dive**: opens on the whole datalake, newest first, 25 at a time with auto-load on scroll. Searching still goes to the backend (and is logged for the admin); a blank dive is not logged. Without signal, search filters the saved copy.
- **Restore my pushed drops** (Lakes): pulls drops by the current callsign from the datalake into the local Pushed list. Photos and never-pushed drops cannot be restored this way.
- **Fresh storage guard**: `reconcileDeleted` is skipped on a device that never stored a drop, so a new phone, browser or address no longer marks the callsign's mirrored drops as deleted.
- **Colour themes**: blue, green, orange, magenta, red, purple, each with a full dark and light palette (`ACCENTS` in the script: accent plus page, surface, border and text tints, all at least 4.5:1). Chosen from the display menu (half-circle button, top right, next to refresh), which also holds the light/dark switch. A red accent turns the delete button into an outlined one so it does not look like the primary button.
- **Header/a11y**: refresh is an icon on Home and Dive only; theme toggle moved to Home; pinch zoom allowed; muted text colour darkened for contrast; drop cards respond to Enter/Space; "release" wording is now "push".

## Open items (decide next)
1. `Code.gs`: `pushDrop` appends without checking `id`, so a retried push whose first response was lost creates a duplicate row. A check on the id column would fix it (needs a redeploy).
2. `Code.gs`: `markDropDeleted` is called by the app but not routed in `doPost`, so it always answers "Unknown action". `reconcileDeleted` covers it.
3. Mirror rows that were already wrongly marked deleted (before the fresh-storage guard) have `deletedAt` set in the PrivateMirror sheet; clearing that cell restores them in the admin view.
4. Notes are stored per browser and not per callsign (`drops_notes_v1`); two callsigns on one device share them.
5. Apps Script URL and the shared password are readable in the public page source (known, accepted).
6. Not touched yet: `drops-admin.html` and `drops-status.html` have no colour themes and no offline handling.

## Next: Droppy (digital pet)
Modelled on the Cyberrat in the repo `Fjallderall/gewoven-notities`, file `GewovenNotities-source.txt`: CSS around line 914 (`.rat-terminal`), logic from line 5516 (`// ---------- cyberrat`). How the rat works:
- Stats (hunger, energy, happy; 0-100) decay over real elapsed time (`RAT_DECAY_PER_HOUR`), also while the app is closed (`checkRatDecay` compares `Date.now()` with the last-seen time).
- Mood tier from the lowest stat (thriving / ok / struggling / urgent) drives glyph opacity, an emoticon in a frame, an ASCII stat bar (`[||||....]`) and the alarm colour.
- Actions feed / play / rest change stats and print a flavour line to a log; tapping the face gives an affection line; asking for a quote costs a little and is refused when urgent.
- Idle ticks every 20 s add behaviour, quote or whisper lines to the log. Text pools are local fallbacks that a Sheet can replace (`applyRatSheetContent`); whispers are player-submitted through the backend.
Open design questions are listed in the chat that produced this file; decisions made there are recorded below once taken.

## Test notes
Checked in headless Chromium at 390 x 844 with a mocked backend: login and reload, draft restore, offline save and push, auto-flush on `online`, cached Home, Dive paging, offline search, restore, accent persistence. Not tested on a real phone or against the real Apps Script.
