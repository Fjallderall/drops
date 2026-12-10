# Drops: handover (10-12-2026)

## State
- Live as a website via GitHub Pages (`main` / root). Entry: `index.html` redirects to `drops.html`.
- `drops.html` is still a standalone file (settings inline, no dependency on other files). Pages-only extras: `manifest.webmanifest`, icons, `sw.js` (offline shell, network-first).
- Only `drops.html`, the Pages files and `README.md` were changed in this round. `drops-admin.html`, `drops-status.html` and `Code.gs` only got `noindex` / are untouched.

## Participant app: what changed
- **Draft**: the New Drop form is stored per login on every edit (`drops_draft_v1_<login>`) and restored on login; dot on the New tab while an unsent draft exists. Clear asks for confirmation when the form has content.
- **Stay logged in**: a reload keeps the session unless `SHARED_PASSWORD` changes. Log out is on Home, under DISPLAY.
- **Push queue**: "Save & push" / "Push" that fails without signal sets `note.pushPending`; retried on `online`, on returning to the app and every 45 s. Server-side errors (`data.error`) are not retried. Badge on the Lakes tab, QUEUED badge on cards.
- **Offline reads**: uplinks, ripple feed, IC mapping (date keeps ticking from the cached anchor and ratio), stream list and the full Dive list are cached in `localStorage` (`drops_cache_v1_*`) and shown with a "saved copy" note.
- **Templates removed**: replaced by a one-line hint of what to send. `note.template` is still written as an empty string to keep the sheet column.
- **Streams**: chip input with suggestions (datalake streams cached, plus local ones); the hidden `#field-streams` / `#detail-streams` inputs still hold the comma-separated string.
- **Dive**: opens on the whole datalake, newest first, 25 at a time with auto-load on scroll. Searching still goes to the backend (and is logged for the admin); a blank dive is not logged. Without signal, search filters the saved copy.
- **Restore my pushed drops** (Lakes): pulls drops by the current login from the datalake into the local Pushed list. Photos and never-pushed drops cannot be restored this way.
- **Fresh storage guard**: `reconcileDeleted` is skipped on a device that never stored a drop, so a new phone, browser or address no longer marks the login's mirrored drops as deleted.
- **Colour themes**: blue, green, orange, magenta, red, purple, each with a full dark and light palette (`ACCENTS` in the script: accent plus page, surface, border and text tints, all at least 4.5:1). Chosen from the display menu (half-circle button, top right, next to refresh), which also holds the light/dark switch. A red accent turns the delete button into an outlined one so it does not look like the primary button.
- **Header/a11y**: refresh is an icon on Home and Dive only; theme toggle moved to Home; pinch zoom allowed; muted text colour darkened for contrast; drop cards respond to Enter/Space; "release" wording is now "push".

## Open items
1. Mirror rows that were already wrongly marked deleted (before the fresh-storage guard) have `deletedAt` set in the PrivateMirror sheet; clearing that cell restores them in the admin view. Manual, Rose.
2. Apps Script URL and the shared password are readable in the public page source (known, accepted).
3. Done (see "Done in the third round"): colour themes in `drops-admin.html` and `drops-status.html`; offline line on the status dashboard. Admin has no offline handling on purpose.
4. Clasp / GitHub Action to deploy `Code.gs` (see Latest changes); not decided.
5. Rose still has to redeploy `Code.gs` (see below) and wipe the old `PrivateMirror` tab by hand.

## Final check before release (10-12-2026)
Method: static checks (syntax of all scripts, ids and inline handlers against the markup, every API call against the `Code.gs` actions), contrast of all 12 themes, a scripted click-through of all three pages in headless Chromium at 360, 390, 768 and 1280-1920 px against an in-memory mock of the API (login, wrong passcode, privacy modal, tutorial, new drop with push, dive, lakes, DR-0-PPY actions, dump, rename, admin login and all tabs, theme switching), and a check of `droppy-content.tsv` against the app's pools.

Result: no console or page errors, no horizontal overflow, no unknown API actions, no missing ids or handlers; all text/background pairs of the 12 themes pass 4.5:1 (`--accent-dim` is only used as a fill). `droppy-content.tsv`: 121 rows, every type has a pool, none over 144 characters.

Fixed in this round:
- Toast and tutorial card sat on top of the navigation (they ignored the "drops" footer line under it). New `--footer-height`; both now clear nav + footer.
- Toast action and close button were 14 and 21 px high; now 44 px.
- The privacy modal had no dialog semantics (`role="dialog"`, `aria-modal`, described by its message).
- Admin login did not submit on Enter (the participant app does).
- Dates and times followed the device language ("12/10, 10:00 AM" on a US phone is ambiguous). All three pages now show dd-mm-yyyy and 24-hour HH:MM.

Known and left as it is (decide before or after release):
1. Fixed in the fourth round: the admin reads are POST now (see "Done in the fourth round").
2. The write calls `pushDrop`, `mirrorDrop`, `heartbeat`, `markDropDeleted`, `reconcileDeleted` and `droppyDump` need no key. Anyone with the web-app URL can write, and `reconcileDeleted` can mark another author's mirror rows as deleted. The URL and the shared passcode (`Bastion`) are in a public repo and in the hosted page source, so this is friction, not protection. Fine for an audience Rose knows; not for a public event.
3. Fixed in the fourth round: `handlePushDrop_` holds a script lock.
4. Fixed in the fourth round: the toast pauses while hovered or focused.
5. Fixed in the fourth round: stream chips are 44 px high.
6. DR-0-PPY sleeps from 20:00 to 11:00 local time (nothing decays); this is existing behaviour, check it fits the event hours.

Not tested: real phones (iOS Safari, Firefox for Android), the live backend, photo upload to Drive (also check `PHOTO_FOLDER_ID` is a full folder id), the service worker offline and PWA install, the TV or touch table, and `Code.gs` handlers (only the front end was run, against a mock).

## Done in the fourth round (10-12-2026)
- `Code.gs`: `adminOverview`, `privateMirror` and `onlineUsers` are handled in `doPost` (key in the body). In `doGet` those three actions only answer an error ("moved to POST"), so the key can no longer be sent in a URL. `drops-admin.html`: new helper `apiReadAdmin(action, key)` replaces the four GET fetches and `apiGetAdmin`. **Needs a redeploy of `Code.gs`, and the admin page and `Code.gs` must go live together** (an old admin page against the new script, or the reverse, shows an error). Keys already in old Apps Script logs and browser histories stay there.
- `Code.gs`: `handlePushDrop_` takes `LockService.getScriptLock()` (waits up to 15 s) around `writePushedDrop_` (the old body), so the duplicate check and the row write are one step. If the lock is not obtained it answers `{ error: 'Server busy, try again in a moment.' }`; the app does not retry server-side errors, so the player pushes again by hand. **Needs a redeploy.** Not testable outside Apps Script; syntax checked only.
- `drops.html`: toast countdown pauses while the pointer is over the toast or focus is inside it and restarts at the full 8 s afterwards (`startToastTimer`, `setUpToastPause`, `TOAST_VISIBLE_MS`). On touch it pauses only while a finger is down or a button has focus.
- `drops.html`: removable stream chips and suggestion chips are 44 px high.
- `sw.js` cache bumped to `drops-shell-v14`.
- Tested in headless Chromium: toast pause and resume (fake clock), admin login and all admin reads by POST against a mock (no key in any URL, no errors), chip heights. Not tested: real backend, phones.

## Decisions and fifth round (10-12-2026)
- Decided: the shared passcode goes with every write (known item 2). `apiPost` in `drops.html` sends `password`; `doPost` in `Code.gs` refuses `PLAYER_WRITE_ACTIONS` (pushDrop, logSearch, mirrorDrop, heartbeat, markDropDeleted, reconcileDeleted, withdrawMirror, droppyDump) unless `password` matches the Script Property `SHARED_PASSWORD` or a valid admin key is sent (`hasPlayerAccess_`). The value is not in the repo; while the property is unset nothing is checked. Other apps that push to this API (larp-chronicle etc.) must now send `password` too. It stays friction, since the passcode is in the page source.
- Decided: DR-0-PPY sleep hours stay 20:00-11:00; PrivateMirror stays in the admin.
- Decided: clasp deploy. Built: `.github/workflows/deploy-apps-script.yml`, `appsscript.json` (copy of the live manifest: V8, Europe/Brussels, web app as owner, anonymous access), `.claspignore` (only `Code.gs` and the manifest are uploaded). The workflow skips quietly until `CLASPRC_JSON` exists. Setup steps are in README "Deploying Code.gs". Untested: needs Rose's credentials. Compare `appsscript.json` with the manifest in the live project before the first push.

## Still open for Rose (10-12-2026)
- Done (10-12-2026, Rose): clasp deploy is set up and the first deploy ran green (GitHub secrets `CLASPRC_JSON`, `SCRIPT_ID`, `DEPLOYMENT_ID`); admin and a test drop were checked by hand; Script Property `SHARED_PASSWORD` set (Rose reported "done", push afterwards not verified by Claude). From now on a push to `main` that changes `Code.gs` deploys it; no manual paste. Node on Rose's Windows machine was updated for clasp.
- Done (Rose, 10-12-2026): old `PrivateMirror` tab wiped.
- Done (Rose gave the real folder URL, 10-12-2026): `PHOTO_FOLDER_ID` was missing its first 8 characters; fixed, deployed by the Action. Photo upload tested by Rose: works.
- Done (Rose, 10-12-2026): `deletedAt` cells cleared.
- No other apps push to this API yet (Rose, 10-12-2026). Any app added later must send `password` (see "Decisions and fifth round").
- Tested by Rose on a real phone (10-12-2026): Add to Home Screen, opening offline, push queue after signal returns: works. Phone model and browser not recorded.
- Not yet tested: the other phone platform (iOS Safari vs Firefox for Android), the TV or touch table, admin on a narrow phone.
- Nothing else open.

## Reaction frame above the drop (10-12-2026)
Like the emoticon frame of the Cyberrat in `Fjallderall/gewoven-notities`, but the drop keeps its face. The face inside the drop shows the mood emoticon (and blinks) as before. A bordered frame above the drop (`#droppy-emote`, `.droppy-emote-frame`) shows the emoticon that comes with a line from the Sheet (any length; it wraps). It is invisible while empty and keeps its space, so nothing jumps. It disappears after `DROPPY_EMOTE_SHOW_MS` (10 s) or when a line without emoticon comes; the Cyberrat keeps its emoticon until the next one, this is deliberately different because the mood face already stays on screen. Urgent tier colours the frame with the danger colour. The old line under the face (`.droppy-reaction`) is gone. A first version without a face in the drop (Cyberrat style, mood in the frame) was built and reverted the same day.

## Rename: Droppy is now DR0PPy (10-12-2026; was DR-0-PPY earlier the same day)
Second rename the same evening: Rose chose "DR0PPy" (zero, as on the event poster). The pet's name now keeps the case as typed (no forced upper case any more: `droppySetName`, the CSS of `.droppy-name-input` and `.droppy-home-top`), default `DROPPY_DEFAULT_NAME` = "DR0PPy". Stored names "DROPPY", "DR-0-PPY" and "DR0PPY" are migrated on load (`DROPPY_OLD_DEFAULT_NAMES`); names a player chose and saved earlier stay upper case. `Code.gs` fallback signature is "DR0PPy". Old dumps keep their old signature. Everything below that says DR-0-PPY refers to the earlier name.
- Face: the ASCII drop in the DR0PPy tab is now the SVG drop from the event poster (`droppyFaceSvg`): the body takes the accent colour (danger colour when urgent), the mood tier sets eyes, mouth and sweat drop, blink closes the eyes (`droppyDrawFace(emote, eyesClosed)`). The small face on the Home card and the face on `drops-status.html` are still text. Poster: Claude artifact "Drops poster" (A3, plus a black-and-white copy), made on 10-12-2026; the QR codes point to `https://fjallderall.github.io/drops/` and `.../drops-status.html`.
- Clipping fix: the inline SVG hid everything outside its 140 x 160 box, so jumps and puffs cut off the top of the drop. `.droppy-face svg` now has `overflow: visible` and the face has 34 px headroom (`padding-top`); the hop is a little lower (26 px).
- Back arrow: the DR0PPy screen and the New drop screen (reached via DR0PPy's "Feed data") each have a "← Back" button top left (`.back-btn`, `goBack(screen)`). It returns to the screen it was opened from (`returnScreens`, remembered in `navigateTo`; default home). Going back resets the destination's own return to home, so two screens never bounce between each other. The earlier reading of "a back arrow on the DR0PPy screen" was wrong in scope; Rose confirmed by asking for the same on the New screen.
- Accessories: each reaction in `DROPPY_REACTIONS` has a `prop` (`DROPPY_WORN_PROPS` inside the body group, `DROPPY_SCENE_PROPS` beside it). rest=nightcap, push=snorkel mask with bubbles, play=ball, snack=cookie, feed=note, quote=glasses, neglect=umbrella with rain, dumpprompt=magnifier; affection, behaviour and full have none. `face.dataset.prop` is set and cleared with the reaction. The ball is drawn with curved seams on purpose: a cross shape looked like the removed "+" sign. Checked in headless Chromium only (all 8 props render, clear after the timer); not on a real phone.
- Dump → drip (visible text only) and "Fetch drip": players now see "drip" everywhere (DR0PPy tab, About, tutorial, status dashboard, server messages). Identifiers stay: `droppyDump`, `DroppyDumps`, `droppyDumps`, `dumpprompt`. New drips are stored as drops with title "Drip" and stream `drip` (`handleDroppyDump_`); old ones keep title "Dump" and stream `dump`, so Dive shows two streams until Rose runs Find & Replace in the Drops sheet (streams column `dump` → `drip`, title `Dump` → `Drip`). The Sheet line "dump it. The water will carry it" (type dumpprompt) is "drip it. ..." in `droppy-content.tsv`; the live tab needs the same edit. "Fetch drip" (`droppyFetchDrip`, button in the DR0PPy actions) reloads `droppyContent`, drops the ones signed with this login (`droppyDripsFromOthers`: signature ends with " - login"), picks one at random (never the same twice in a row), shows it in a card with its signature, logs it, and plays the magnifier reaction. It does not feed DR0PPy. Offline it uses the saved copy; with nothing left it says the lake is quiet. `droppyContent` now returns the latest 100 drips (was 40) so the player's own do not crowd out others; needs the `Code.gs` deploy, which the GitHub Action does on push. The idle line that repeats a drip now also skips the player's own. Tested in headless Chromium against stubbed data (empty, own only, mixed, no repeat, HTML escaped, persisted); not against the live Sheet or on a phone.
- In-game banner (Home and New): the "In-game date:" label is gone; it shows just date and time, e.g. `10-12-240 14:32` (`formatIcDateAndTime`), plus " · offline estimate" when the mapping is stale. It re-renders every 15 seconds so the time moves.
- Settings: the pet name field is labelled "Pet name" and no longer forces upper case (`.settings-name-input` had `text-transform: uppercase`), so mixed case such as "DR0PPy" can be typed and is shown as typed.
- Animation: the type of the Sheet line decides how DR0PPy moves and looks (`DROPPY_REACTIONS`, `droppyReact`, `droppyPick` now returns `kind`): affection leans with a heart, behaviour ripples, neglect droops, quote glances aside, feed and snack chew, push dips into the lake with rings, full puffs up, play hops with a floating sparkle symbol, rest sleeps with "z z z", dumpprompt looks down. A heart, note or sparkle in the emoticon column of the line becomes the floating symbol. Always on: a slow breathing movement. All motion is CSS and only runs without the device setting "reduce motion"; the expression still changes then. Blink is skipped while a reaction plays. Hooks: `droppySay` and `droppyFeed`. Tested in headless Chromium (every kind sets the right animation, reset after the timer, reduced motion = no animation); not seen moving on a real phone. Not covered: dumps from other players, the Home card face and the status dashboard.
- Visible text only: UI labels, aria-labels, tutorial/About, nav button, status dashboard panel and the `[name]` fallback there, and the default pet name in `Code.gs` (`droppyDumpSignature_`). Identifiers stay as they are on purpose (`droppy*` functions and variables, `DROPPY_*` constants, storage key `drops_droppy_v1_`, Sheet tabs `DroppyContent` / `DroppyDumps`, actions `droppyContent` / `droppyDump`, `source: 'droppy'`): renaming them would orphan stored data and existing dump rows. Code comments still say "Droppy".
- New constants `DROPPY_DEFAULT_NAME` / `DROPPY_OLD_DEFAULT_NAME` in `drops.html`: on load, a stored pet name that is exactly "DROPPY" becomes "DR-0-PPY". A player who deliberately kept "DROPPY" is moved too; nothing tells those two apart.
- Old dumps keep the signature they were stored with ("DROPPY - login").
- Rose's deployed Apps Script was still the very old version, so the whole `Code.gs` has to be replaced (not one line): copy the file over the old one, check `PHOTO_FOLDER_ID`, deploy a new version of the same deployment. Rose reported "done" on 10-12-2026; not verified against the live backend.
- Nav label "DR-0-PPY" fits at 360 px width (checked, no overflow).

## Done in the third round (10-12-2026)
- `drops-status.html` and `drops-admin.html` have the same six colour themes as the participant app, each with dark and light. A swatch row sits next to the light/dark button (admin: in the top bar, next to Refresh; admin now also has a light/dark button, it had none). Code: section "THEME" in each file; `ACCENTS` is a copy of the table in `drops.html` section 13, so a palette change must be made in all three files.
- Colour and mode are stored per page, like the existing mode keys: `drops_status_accent_v1` / `drops_status_theme` and `drops_admin_accent_v1` / `drops_admin_theme`. They are deliberately not shared with `drops_accent_v1` (participant app), so a crew member's choice in the admin does not change the player app on the same device.
- The variables are set on `<html>` and `<body>`: the page background is painted by `<html>`, and the stylesheet's `[data-theme="light"]` rule targets `<body>`.
- Admin `.btn-primary` text uses `--on-accent` (dark on a dark theme, white on light), as in the participant app.
- Status dashboard: a failed refresh keeps the data on screen and says "No connection - showing data from HH:MM" (or "Update failed - ...", when the device is online); it refreshes at once on the `online` event. Times on that line are now 24-hour.
- Admin: no offline handling. Every action needs the Apps Script and already shows an error in its status bar; a cached copy of admin data would look current when it is not. A decision to reverse if wanted.
- Tested in headless Chromium (1280 x 720, mocked backend): swatches, light/dark, reload persistence, no console errors, offline message and recovery. Not tested on the TV, on a phone, or on the real backend. Not checked: admin on a narrow phone (the top bar wraps).
- `sw.js` unchanged: status and admin are still network-only.

## Done in the follow-up round (10-12-2026)
- `Code.gs` `handlePushDrop_` is idempotent: if the `id` is already in the Drops sheet it answers `ok` with `duplicate: true` and the stored IC datetime and photo url, and writes nothing (helper `findDropById_`). A retried push no longer creates a second row. **Needs a redeploy.**
- `Code.gs` `doPost` routes `markDropDeleted` to `handleMarkDropDeleted_`. **Needs a redeploy.**
- Notes are stored per login: `drops_notes_v2_<login lower case>` (`notesStorageKey`). On login `migrateLegacyNotes` moves that login's notes out of the old shared `drops_notes_v1` list (matched on author, case-insensitive); other logins' notes stay in the old list until they log in; it is removed when empty. `freshStorage` is now per login. One edge: a legacy list that was an empty `[]` counts as fresh, so the first reconcile for that login is skipped; `markDropDeleted` now covers deletions anyway.
- Settings menu: the Reset note no longer mentions the Sheet (only "the datalake"); same in the reset confirmation. New "About" button next to "Show tutorial" opens the same About screen as the footer (`openAboutFromSettings`).
- Privacy switch removed. The IC notice (shown once per login at first login) now has a checkbox "I have read this and agree"; "Understood" works marked or not. The same checkbox plus the notice text sits in Settings > Privacy. Copying of private drops to `PrivateMirror` starts once the notice was seen, whatever the checkbox says. State per login: `drops_share_private_v1_` (notice seen; key kept from the old switch) and `drops_privacy_agreed_v1_` (agreed; missing = old value, where '1' counted as agreed). Code: `hasSeenPrivacyNotice`, `hasAgreedToPrivacyNotice`, `setPrivacyAgreement`, `privacyAgreementForServer`. `showConfirm` got an optional checkbox (`checkboxLabel`, state passed to the callback). The withdraw logic in the app is gone; `handleWithdrawMirror_` stays in `Code.gs` for manual use.
- Backend marker: `heartbeat` and `mirrorDrop` carry `agreed` ('yes' / 'no' / ''). `Sessions` has a new `consent` column (added automatically to the existing sheet). When it changes, that author's `PrivateMirror` rows are struck through ('no') or restored ('yes'); new mirror rows are styled on write. Unknown ('' = notice not shown yet) changes nothing. **Needs a redeploy of `Code.gs`.** Not covered: pushed rows in `Drops` (public by the player's own action) and the admin page does not show the marker.
- Players who had switched sharing off under the old switch are now mirrored again from their next save or edit (struck through); drops already on their device are not uploaded retroactively.
- Wording: "callsign" is now "login" everywhere (UI texts, comments, code in `drops.html` and `Code.gs`); on the login screen "Access code" is now "Passcode". Storage keys and Sheet columns are unchanged.
- About > Privacy is now the short text Rose wrote: IC app, not private; the checkbox only records reading and agreeing, and unmarked does not mean the data is private; off game questions and removal requests go to Roos.
- Licence changed from "public domain" to MIT: `LICENSE` added (holder: Fjallderall, the public name), About text and README updated. Not the same thing: MIT requires keeping the copyright notice and licence text; public domain (CC0/Unlicense) would not.
- Settings menu has a "Droppy" name field next to the existing rename on the Droppy tab; both use `droppySetName` (upper case, max 16, empty = unchanged). The menu also scrolls when it is taller than the screen.
- About screen rewritten to match the current app (tutorial incl. Lakes/Restore/Droppy, On this device, Privacy, Developer notes).
- Service worker cache bumped to `drops-shell-v13`.

## Latest changes (10-12-2026)
- Settings menu has "Reset app on this device": clears all `drops_*` localStorage, caches and the service worker, then reloads; nothing is sent to or removed from the Sheet.
- Tutorial: 6-step card (Home, New, Dive, Lakes, Droppy, More info: points to the About screen) after the IC warning at the first login per login; restart with "Show tutorial" in Settings; Skip/Esc end it (`TUTORIAL_STEPS`, `drops_tutorial_seen_v1_<login>`).
- Footer "⌁ drops" (bottom of every screen) opens the About screen (`openAbout`/`closeAbout`, same screen as the old hidden devnotes, still reachable by tapping the login mark five times). Its heading is now "OFFGAME - ABOUT THIS APP".
- In-game banner shows the date only (dd-mm-yyyy). Explanatory UI text was trimmed; Restore only reads the public Drops sheet (pushed drops), never PrivateMirror.
- Whispers are renamed to dumps everywhere (Sheet tab `DroppyDumps`, action `droppyDump`, type `dumpprompt`, stream `dump`).
- Wish: Claude should be able to edit the Google Apps Script itself (idea: a GitHub Action with clasp that deploys `Code.gs` on every push; needs Rose to enable the Apps Script API, run `clasp login` once and add the credentials as a GitHub secret). Not decided or built.
- Test scripts used so far live in /tmp and are lost with the session; `t5` was outdated after the dump rename.
- Redeploy of `Code.gs` is needed for: withdrawMirror, droppyDump, droppyContent with dumps and timestamps, idempotent pushDrop, markDropDeleted routing.

## Private drops: IC notice and agreement (current state)
Private (unpushed) drops are copied to the admin-only `PrivateMirror` sheet once the player has seen the one-time in-character notice at the first login per login ("Entries in this app are IC and treated as such. (This app is not private.) OC questions or concerns? Ask Roos."), button "Understood", optional checkbox "I have read this and agree". Nothing is copied before the notice was seen (closing the dialog another way asks again next login). There is no switch any more: the checkbox only records agreement (see "Done in the follow-up round" for the Sheet marker and strike-through). Stored per login per device: `drops_share_private_v1_<login>` (notice seen) and `drops_privacy_agreed_v1_<login>`. Copies made by the old silent version are NOT removed automatically: Rose wipes the `PrivateMirror` tab by hand. The About screen says other people can read the copies and points questions and removal requests to Roos. Open question: does the admin page still need `PrivateMirror`?

## Code conventions (asked for by Rose)
The code must stay readable for people, not only for Claude: full descriptive names (no abbreviations like `dr`), a short comment above each section and each non-obvious function saying what it is for, and the same name for the same thing in the HTML, CSS and JS. Keep new code in the existing numbered sections.

## Droppy (digital pet) - built
Renamed: whispers are now called dumps (text dumped into the lake). The backend uses a new Sheet tab `DroppyDumps`; if a `DroppyWhispers` tab already has rows, rename the tab. Old `whisperprompt` rows are still understood by the app.
Also on Home (a card that opens the tab, `droppyRenderHome`) and on `drops-status.html` (the lake's Droppy: mood follows drops plus dumps in the last hour, speaks the latest dumps; whisper-drops are not counted twice).
Own tab (fifth nav button), ASCII drop face, modelled on the Cyberrat in `Fjallderall/gewoven-notities` (`GewovenNotities-source.txt`, from `// ---------- cyberrat`).
- Per login in localStorage (`drops_droppy_v1_<login>`): stats food/energy/mood decay over real time (4 / 3 / 3.5 per hour), mood tier from the lowest stat, urgent tier turns the panel to the danger colour.
- Feeding: each real drop feeds once on save (+18 food, +4 mood) and once more on a successful push (+14 food, +6 mood), tracked in `fedIds`. Snack button (easy food: +8 food, no mood, refused above 95 food), "Feed data" button opens New, Play and Rest buttons; tapping the face gives an affection line; Feed button opens New.
- Text pools are built in (`DR_POOLS_DEFAULT`) and can be replaced from the Sheet tab `DroppyContent` (columns type, text, emoticon; types behaviour, neglect, quote, affection, feed, push, snack, full, play, rest, dumpprompt; `[name]` is replaced by Droppy's name). Last answer is cached for offline. `droppy-content.tsv` in the repo is a ready set (121 lines, no header row) to paste under the header of the `DroppyContent` tab. A Sheet emoticon shows in the frame above the drop (the face inside the drop always shows the mood).
- Dumps (formerly dumps): players send up to 144 characters (`droppyDump`, 30 s limit per author) to Sheet tab `DroppyDumps` (timestamp, author, text, name, hidden). Each whisper is also dropped into the datalake as a drop (stream `dump`, title `Dump`, source `droppy`), signed `[pet name] - [login]`; the signature is public (Droppy screen, Dive, status dashboard) and the app says so. Set `hidden` to `yes` to hide it from Droppy and the dashboard (the drop in the Drops sheet stays until removed there). `droppyContent` returns the latest 40 visible dumps.
- Sleep: nothing decays between 20:00 and 11:00 local time (`DROPPY_AWAKE_FROM_HOUR/UNTIL_HOUR`), and the status dashboard Droppy does not show starving then.
- **Needs a redeploy of Code.gs** (new sheets are created automatically on first request). Until then the app falls back to the built-in lines and dumps show an error.
- Service worker cache bumped to `drops-shell-v2`.

## Test notes
Checked in headless Chromium at 390 x 844 with a mocked backend: login and reload, draft restore, offline save and push, auto-flush on `online`, cached Home, Dive paging, offline search, restore, accent persistence. Not tested on a real phone or against the real Apps Script.
