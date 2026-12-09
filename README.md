# Drops

Field notes app for Frontier LARP: participant app, crew admin panel and a status dashboard, backed by a Google Apps Script web app and a Google Sheet.

| Page | File | Audience |
|---|---|---|
| Participant app | `drops.html` (`index.html` redirects to it) | Players |
| Admin panel | `drops-admin.html` | Crew, needs the admin key |
| Status dashboard | `drops-status.html` | TV / touch table |
| Backend | `Code.gs` | Paste into the Apps Script editor, see the header comment |

## Hosting on GitHub Pages

Settings > Pages > Deploy from a branch > `main` / `/ (root)`. The app is then served at `https://fjallderall.github.io/drops/`. Share that link with participants; on a phone they can use "Add to Home Screen".

After the first visit the participant app also opens offline (`sw.js`). It checks the network first, so an updated version is picked up as soon as the phone has signal. When you add files to the offline set, raise `CACHE` in `sw.js`.

## Still works as a single file

`drops.html` has its settings inline (`APPS_SCRIPT_URL`, `SHARED_PASSWORD`, `EVENT_NAME` under "OPERATOR CONFIGURATION") and does not need the other files, so it can still be handed out as a standalone file. `config.js` is not loaded by any page.

## Notes

- Drops stored on a phone belong to the address the app was opened from. A copy opened as a file and the hosted version do not share their local drops.
- The shared password is only friction: it is visible in the page source. The admin key is checked server-side against a hash.
- All pages carry `noindex`, so search engines should skip them, but anyone with the link can open them.
