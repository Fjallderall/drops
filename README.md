# Drops

Field notes app for Frontier LARP: participant app, admin panel and a status dashboard, backed by a Google Apps Script web app and a Google Sheet.

| Page | File | Audience |
|---|---|---|
| Participant app | `drops.html` (`index.html` redirects to it) | Players |
| Admin panel | `drops-admin.html` | Admin, needs the admin key |
| Status dashboard | `drops-status.html` | TV / touch table |
| Backend | `Code.gs` | Paste into the Apps Script editor, see the header comment |

## Hosting on GitHub Pages

Settings > Pages > Deploy from a branch > `main` / `/ (root)`. The app is then served at `https://fjallderall.github.io/drops/`. Share that link with participants; on a phone they can use "Add to Home Screen".

After the first visit the participant app also opens offline (`sw.js`). It checks the network first, so an updated version is picked up as soon as the phone has signal. When you add files to the offline set, raise `CACHE` in `sw.js`.

## Still works as a single file

`drops.html` has its settings inline (`APPS_SCRIPT_URL`, `SHARED_PASSWORD`, `EVENT_NAME` under "OPERATOR CONFIGURATION") and does not need the other files, so it can still be handed out as a standalone file.

## Deploying Code.gs

`.github/workflows/deploy-apps-script.yml` pushes `Code.gs` and `appsscript.json` to Apps Script with clasp on every push to `main` that changes them, and updates the existing web-app deployment (same URL). It does nothing until the secret `CLASPRC_JSON` exists. One-off setup:

1. Apps Script: enable the Apps Script API at https://script.google.com/home/usersettings.
2. On a computer with Node: `npm install -g @google/clasp`, then `clasp login`; this writes `~/.clasprc.json`.
3. GitHub > Settings > Secrets and variables > Actions, three secrets: `CLASPRC_JSON` (whole content of `~/.clasprc.json`), `SCRIPT_ID` (Apps Script > Project Settings), `DEPLOYMENT_ID` (Deploy > Manage deployments).
4. Script Properties (Project Settings): add `SHARED_PASSWORD`, the same value as in `drops.html`. Writes and reads of player data (drops, streams, drips, counts) are refused without it; while it is unset nothing is checked. The status dashboard asks for it once per device and keeps it in `localStorage`.

Compare `appsscript.json` with the one in Project Settings ("Show appsscript.json") first: a push replaces it.

## Notes

- Drops stored on a phone belong to the address the app was opened from. A copy opened as a file and the hosted version do not share their local drops.
- The shared password is only friction: it is visible in the page source. The server also checks it on every write and every read of player data (Script Property `SHARED_PASSWORD`); those calls are POSTs, so it never sits in a URL. Other apps using the same API must send it as `password`. Only `uplinks` (broadcasts) and `icMapping` (in-game date) are open GETs. The admin key is checked server-side against a hash.
- All pages carry `noindex`, so search engines should skip them, but anyone with the link can open them.

## Licence

MIT, see `LICENSE`.
