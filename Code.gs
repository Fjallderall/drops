/**
 * ================================================================
 * DROPS — Backend (Google Apps Script Web App)
 * ================================================================
 *
 * This script is the single backend for the "Drops" app family:
 *   - drops.html        (field participant app)
 *   - drops-status.html (passive TV / touch-table dashboard)
 *   - drops-admin.html  (admin dashboard)
 *
 * It replaces the old "fire and forget" no-cors push with a small
 * JSON API (doGet for reads, doPost for writes) so the app can
 * search, show recent activity, and power the dashboards.
 *
 * Vibecoded by Roos with Claude (Anthropic) and Gemini, for
 * Frontier LARP. Open source — use it however you like. <3
 *
 * ----------------------------------------------------------------
 * SETUP (see also the in-app "Devnotes" screen in drops.html)
 * ----------------------------------------------------------------
 * 1. Create a Google Sheet. This script will auto-create the
 *    tabs it needs (Drops, PushLog, SearchLog, Uplinks, AdminKeys)
 *    the first time it runs — you don't need to make them by hand.
 * 2. Extensions > Apps Script, paste this file in as Code.gs.
 * 3. Set ADMIN_KEY_HASH below (see "Setting the admin key").
 * 4. Deploy > New deployment > Web app.
 *      - Execute as: Me
 *      - Who has access: Anyone
 *    (It must be "Anyone" or the client-side fetch() calls from
 *    drops.html will fail — Apps Script Web Apps don't support
 *    per-user CORS the way a normal API would.)
 * 5. Copy the Web App URL into APPS_SCRIPT_URL in drops.html,
 *    drops-status.html, and drops-admin.html.
 *
 * ----------------------------------------------------------------
 * Setting the admin key
 * ----------------------------------------------------------------
 * We never store the admin password in plaintext — only its
 * SHA-256 hash, in the AdminKeys sheet. To generate a hash for a
 * new password, run hashAdminKeyHelper_() below once from the
 * Apps Script editor (View > Logs to see the output), then paste
 * the printed hash into the AdminKeys sheet yourself (column A),
 * with a short label in column B (e.g. "Roos").
 * ----------------------------------------------------------------
 * IC / OOC date mapping ("OffG" tab in drops-admin.html)
 * ----------------------------------------------------------------
 * Every drop gets two timestamps: `datetime` (real-world, OOC —
 * "offgame") and `icdatetime` (fictional, in-game — "IC"), because
 * game time at Frontier LARP events runs at a different pace than
 * real time, and that pace can differ per event.
 *
 * The mapping works via a pinned anchor point plus a ratio:
 *   - oocAnchorDatetime: a real-world moment (set automatically
 *     whenever you pin a new in-game date from the OffG tab)
 *   - icAnchorDatetime: the in-game date that corresponds to that
 *     real-world moment (you type this in)
 *   - icRatio: how many in-game hours pass per real hour from that
 *     point onward (1 = same pace, 24 = a real hour is an in-game day, etc.)
 *
 * Everything is computed forward from the anchor:
 *   icdatetime(t) = icAnchor + (t - oocAnchor) * icRatio
 *
 * You (offgame) always know the real date — the app always shows
 * "now" for OOC. Knowing the OOC date lets the app compute the IC
 * date; going the other way around isn't meaningful, since ratio
 * changes over time. Set a new anchor at the start of each event.
 * ================================================================
 */

// ----------------------------------------------------------------
// CONFIG
// ----------------------------------------------------------------

/** Name of the columns, in order, for each sheet. Central source of truth. */
const SHEETS = {
  DROPS: {
    name: 'Drops',
    columns: ['id', 'author', 'datetime', 'icdatetime', 'title', 'content', 'streams', 'template', 'pushed', 'photoDriveUrl', 'source'],
  },
  PUSH_LOG: {
    name: 'PushLog',
    columns: ['timestamp', 'author', 'dropId', 'source'],
  },
SEARCH_LOG: {
    name: 'SearchLog',
    columns: ['timestamp', 'author', 'query', 'streams', 'source', 'ignored'],
  },
  UPLINKS: {
    name: 'Uplinks',
    columns: ['id', 'timestamp', 'message', 'active'],
  },
  ADMIN_KEYS: {
    name: 'AdminKeys',
    columns: ['keyHash', 'label'],
  },
  SETTINGS: {
    name: 'Settings',
    columns: ['key', 'value'],
  },
  SESSIONS: {
    name: 'Sessions',
    columns: ['author', 'lastSeen', 'source', 'consent'],  // consent: yes = privacy checkbox marked, no = not marked, empty = notice not shown yet
  },
  DROPPY_CONTENT: {
    name: 'DroppyContent',
    // type: behaviour | neglect | quote | affection | feed | push | snack | full | play | rest | dumpprompt
    // text may contain [name] (replaced by Droppy's name); emoticon is optional (e.g. ^_^)
    columns: ['type', 'text', 'emoticon'],
  },
  DROPPY_DUMPS: {
    name: 'DroppyDumps',
    // author is the login, name is Droppy's name. Players see them as "NAME - login". Set hidden to yes to remove a dump.
    columns: ['timestamp', 'author', 'text', 'name', 'hidden'],
  },
  PRIVATE_MIRROR: {
    name: 'PrivateMirror',
    columns: ['id', 'author', 'datetime', 'icdatetime', 'title', 'content', 'streams', 'template', 'pushed', 'source', 'lastSynced', 'deletedAt', 'hidden'],
  },
};

/** Optional: folder ID (Google Drive) to store pushed photos. Leave blank to skip photo storage. */
/**
 * Copies of the drops players only saved (not pushed) go to the PrivateMirror sheet and show in the
 * admin's Undertow tab. Switched OFF at Rose's request, so players have no reason to distrust the app:
 * with false, mirrorDrop stores nothing, even when an old cached copy of the app still sends it.
 * Rows that were stored earlier stay in the sheet until someone clears the tab.
 */
const MIRROR_UNSENT_DROPS = false;

const PHOTO_FOLDER_ID = '1ZiN-w5-ICmIv1YGTtnMlBF0vLwKgra52';

// ----------------------------------------------------------------
// ENTRY POINTS
// ----------------------------------------------------------------

function doGet(e) {
  try {
    ensureSheets_();
    countBackendCall_();
    const action = e.parameter.action || '';
    let result;

    switch (action) {
      case 'dive':
        result = handleDive_(e.parameter);
        break;
      case 'recentDrops':
        result = handleRecentDrops_(e.parameter);
        break;
      case 'rippleFeed':
        result = handleRippleFeed_(e.parameter);
        break;
      case 'uplinks':
        result = handleGetUplinks_();
        break;
      case 'allStreams':
        result = handleAllStreams_();
        break;  
      case 'icMapping':
        result = handleIcMapping_();
        break;
      case 'statTopic':
        result = handleStatTopic_(e.parameter);
        break;
      // adminOverview, privateMirror and onlineUsers need the admin key, so they are
      // POST-only (doPost): a key in a GET URL ends up in browser history and logs.
      case 'adminOverview':
      case 'privateMirror':
      case 'onlineUsers':
        result = { error: 'This action moved to POST. Reload the admin page.' };
        break;
      case 'droppyContent':
        result = handleDroppyContent_();
        break;
      case 'intelCount':
        result = handleIntelCount_(e.parameter);
        break;
      case 'onlineCount':
        result = handleOnlineCount_(e.parameter);
        break;
      default:
        result = { error: 'Unknown action: ' + action };
    }

    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({ error: String(err) });
  }
}

/** Write actions the participant app sends. They need the shared passcode (or an admin key). */
const PLAYER_WRITE_ACTIONS = [
  'pushDrop', 'logSearch', 'mirrorDrop', 'heartbeat',
  'markDropDeleted', 'reconcileDeleted', 'withdrawMirror', 'droppyDump',
];

/**
 * True when the request may write: it carries the shared passcode, or a valid admin key.
 * The passcode is read from the Script Property SHARED_PASSWORD (Project Settings >
 * Script Properties), so it is not in the public repo. While that property is not set,
 * every request passes, so a deploy never locks the app out before the property exists.
 * Note: other apps that push drops to this API must send the same `password` field.
 */
function hasPlayerAccess_(body) {
  const sharedPassword = PropertiesService.getScriptProperties().getProperty('SHARED_PASSWORD');
  if (!sharedPassword) return true;
  if (String(body.password || '') === sharedPassword) return true;
  return isValidAdminKey_(body.key);
}

function doPost(e) {
  try {
    ensureSheets_();
    countBackendCall_();
    const body = JSON.parse(e.postData.contents || '{}');
    const action = body.action || '';
    let result;

    if (PLAYER_WRITE_ACTIONS.indexOf(action) !== -1 && !hasPlayerAccess_(body)) {
      return jsonResponse_({ error: 'Invalid passcode.' });
    }

    switch (action) {
      case 'pushDrop':
        result = handlePushDrop_(body);
        break;
      case 'logSearch':
        result = handleLogSearch_(body);
        break;
      case 'postUplink':
        result = handlePostUplink_(body);
        break;
      case 'setUplinkActive':
        result = handleSetUplinkActive_(body);
        break;
      case 'setIcAnchor':
        result = handleSetIcAnchor_(body);
        break;
      case 'setIcRatio':
        result = handleSetIcRatio_(body);
        break;
      case 'setOffgLinks':
        result = handleSetOffgLinks_(body);
        break;
      case 'mirrorDrop':
        result = handleMirrorDrop_(body);
        break;
      case 'heartbeat':
        result = handleHeartbeat_(body);
        break;
      case 'markDropDeleted':
        result = handleMarkDropDeleted_(body);
        break;
      case 'reconcileDeleted':
        result = handleReconcileDeleted_(body);
        break;
      case 'withdrawMirror':
        result = handleWithdrawMirror_(body);
        break;
      case 'dismissMirrorEntry':
        result = handleDismissMirrorEntry_(body);
        break;  
      case 'droppyDump':
        result = handleDroppyDump_(body);
        break;
      case 'setIgnoredSources':
        result = handleSetIgnoredSources_(body);
        break;
      // Admin reads (need the admin key in the body, never in the URL).
      case 'adminOverview':
        result = handleAdminOverview_(body);
        break;
      case 'privateMirror':
        result = handleGetPrivateMirror_(body);
        break;
      case 'onlineUsers':
        result = handleOnlineUsers_(body);
        break;
      default:
        result = { error: 'Unknown action: ' + action };
    }

    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({ error: String(err) });
  }
}

// ----------------------------------------------------------------
// RESPONSE HELPER
// ----------------------------------------------------------------

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ----------------------------------------------------------------
// SHEET SETUP
// ----------------------------------------------------------------

/** Creates any missing sheets with the correct header row. Safe to call every request. */
function ensureSheets_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.values(SHEETS).forEach(spec => {
    let sheet = ss.getSheetByName(spec.name);
    if (!sheet) {
      sheet = ss.insertSheet(spec.name);
      sheet.appendRow(spec.columns);
      sheet.setFrozenRows(1);
    }
  });
}

function getSheet_(spec) {
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(spec.name);
}

/** Reads a sheet into an array of plain objects keyed by its header row. */
function readSheetAsObjects_(spec) {
  const sheet = getSheet_(spec);
  const values = sheet.getDataRange().getValues();
  if (values.length <= 1) return [];
  const headers = values[0];
  return values.slice(1).map(row => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = row[i]; });
    return obj;
  });
}

// ----------------------------------------------------------------
// SETTINGS (key/value store — used for the IC/OOC date mapping and
// the OffG tab's Sheet/Drive links)
// ----------------------------------------------------------------

function getSetting_(key, defaultValue) {
  const sheet = getSheet_(SHEETS.SETTINGS);
  const values = sheet.getDataRange().getValues();
  for (let i = 1; i < values.length; i++) {
    if (values[i][0] === key) return values[i][1];
  }
  return defaultValue;
}

function setSetting_(key, value) {
  const sheet = getSheet_(SHEETS.SETTINGS);
  const values = sheet.getDataRange().getValues();
  for (let i = 1; i < values.length; i++) {
    if (values[i][0] === key) {
      sheet.getRange(i + 1, 2).setValue(value);
      return;
    }
  }
  sheet.appendRow(sanitizeRow_([key, value]));
}

/** Reads the ignored-sources list from Settings (single row, key "ignoredSources", comma-separated). */
function getIgnoredSources_() {
  const raw = getSetting_('ignoredSources', '');
  return String(raw).split(',').map(s => s.trim()).filter(Boolean);
}

/** Case-insensitive check whether a given source name is on the ignore list. */
function isSourceIgnored_(source) {
  const ignoredLower = getIgnoredSources_().map(s => s.toLowerCase());
  return ignoredLower.includes(String(source || '').toLowerCase());
}

/**
 * Computes the in-game (IC) datetime that corresponds to a given
 * real-world (OOC) datetime, using the pinned anchor + ratio (see
 * the "IC / OOC date mapping" note near the top of this file).
 * Defaults to a 1:1 identity mapping (IC = OOC) until an admin
 * pins a real anchor via the OffG tab.
 */
function computeIcDatetime_(oocDate) {
  const oocAnchor = new Date(getSetting_('oocAnchorDatetime', '1970-01-01T00:00:00.000Z'));
  const icAnchor = new Date(getSetting_('icAnchorDatetime', '1970-01-01T00:00:00.000Z'));
  const ratio = Number(getSetting_('icRatio', '1')) || 1;
  const diffMs = oocDate.getTime() - oocAnchor.getTime();
  return new Date(icAnchor.getTime() + diffMs * ratio);
}

// ----------------------------------------------------------------
// INPUT SANITIZATION
// ----------------------------------------------------------------

/**
 * Google Sheets (like Excel) treats any cell value starting with
 * =, +, -, or @ as a formula. If we write raw user input into a
 * cell, a participant could submit a "note" that is actually a
 * formula — including formulas that call out to external services
 * (e.g. IMPORTXML) as a data-exfiltration trick. This is the
 * classic "CSV/Formula Injection" vulnerability.
 *
 * Fix: prefix any value that starts with a formula-trigger
 * character with a single quote-safe escape (a leading apostrophe
 * character forces Sheets to treat it as plain text). We do this
 * for every user-supplied string before it is written to a sheet.
 */
function sanitizeForSheet_(value) {
  if (typeof value !== 'string') return value;
  if (/^[=+\-@]/.test(value)) {
    return "'" + value;
  }
  return value;
}

function sanitizeRow_(values) {
  return values.map(sanitizeForSheet_);
}

// ----------------------------------------------------------------
// ADMIN AUTH
// ----------------------------------------------------------------

/** SHA-256 hashes a string and returns it as a lowercase hex string. */
function sha256Hex_(text) {
  const rawHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return rawHash.map(b => {
    const v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

/** Checks a plaintext admin key against the AdminKeys sheet. Returns true/false. */
function isValidAdminKey_(plaintextKey) {
  if (!plaintextKey) return false;
  const hash = sha256Hex_(plaintextKey);
  const rows = readSheetAsObjects_(SHEETS.ADMIN_KEYS);
  return rows.some(r => String(r.keyHash).trim() === hash);
}

/**
 * One-off helper: run this manually from the Apps Script editor
 * (select this function in the toolbar dropdown, then Run) to
 * print the SHA-256 hash of a new admin password. Check View >
 * Logs (or Executions) for the output, then paste that hash into
 * the AdminKeys sheet yourself. Never store the plaintext.
 */
function hashAdminKeyHelper_() {
  const plaintext = 'CHANGE_ME'; // <-- edit this, run once, then check the log
  Logger.log(sha256Hex_(plaintext));
}

// ----------------------------------------------------------------
// ACTION HANDLERS — WRITES
// ----------------------------------------------------------------

/**
 * Pushes a drop, one push at a time. The script lock makes the duplicate check and the
 * row write one step, so two simultaneous pushes of the same drop id cannot both pass.
 */
function handlePushDrop_(body) {
  const scriptLock = LockService.getScriptLock();
  try {
    scriptLock.waitLock(15000);
  } catch (err) {
    // Busy: the app treats an error answer as "do not retry", so say so plainly.
    return { error: 'Server busy, try again in a moment.' };
  }
  try {
    return writePushedDrop_(body);
  } finally {
    scriptLock.releaseLock();
  }
}

/** Does the actual work of handlePushDrop_ (call it only while holding the script lock). */
function writePushedDrop_(body) {
  const sheet = getSheet_(SHEETS.DROPS);
  const id = body.id || Utilities.getUuid();
  const now = new Date();

  // A retried push (the first response was lost, but the row was written) must not
  // create a second row. If this id is already in the Drops sheet, answer as if
  // the push just succeeded and return the stored values.
  const existingDrop = findDropById_(sheet, id);
  if (existingDrop) {
    return {
      ok: true,
      id: id,
      photoDriveUrl: existingDrop.photoDriveUrl,
      icdatetime: existingDrop.icdatetime,
      duplicate: true,
    };
  }

  let photoDriveUrl = '';
  if (body.photoDataUrl && PHOTO_FOLDER_ID) {
    photoDriveUrl = savePhotoToDrive_(body.photoDataUrl, id);
  }

  // 'source' identifies which app pushed this drop (e.g. "drops", "larp-chronicle",
  // "prague-lead-roller"). Any app calling this API should send its own short,
  // stable name here so the admin dashboard can tell apps apart. Defaults to
  // "unknown" if a caller omits it.
  const source = body.source || 'unknown';

  const oocDatetime = body.datetime ? new Date(body.datetime) : now;
  const icDatetime = computeIcDatetime_(oocDatetime);

  const row = sanitizeRow_([
    id,
    body.author || '',
    oocDatetime.toISOString(),
    icDatetime.toISOString(),
    body.title || '',
    body.content || '',
    body.streams || body.tags || '',
    body.template || '',
    'yes',
    photoDriveUrl,
    source,
  ]);
  sheet.appendRow(row);

  const logSheet = getSheet_(SHEETS.PUSH_LOG);
  logSheet.appendRow(sanitizeRow_([now.toISOString(), body.author || '', id, source]));

  return { ok: true, id: id, photoDriveUrl: photoDriveUrl, icdatetime: icDatetime.toISOString() };
}

/** Looks up a drop by id in the Drops sheet. Returns its stored IC datetime and
    photo url, or null when the id is not there yet. */
function findDropById_(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const idCol = headers.indexOf('id');
  const icDatetimeCol = headers.indexOf('icdatetime');
  const photoCol = headers.indexOf('photoDriveUrl');
  const rows = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][idCol]) === String(id)) {
      return {
        icdatetime: icDatetimeCol === -1 ? '' : String(rows[i][icDatetimeCol]),
        photoDriveUrl: photoCol === -1 ? '' : String(rows[i][photoCol] || ''),
      };
    }
  }
  return null;
}

function savePhotoToDrive_(dataUrl, dropId) {
  try {
    const match = dataUrl.match(/^data:(image\/[a-zA-Z]+);base64,(.+)$/);
    if (!match) return '';
    const mimeType = match[1];
    const base64 = match[2];
    const blob = Utilities.newBlob(Utilities.base64Decode(base64), mimeType, dropId + '.jpg');
    const folder = DriveApp.getFolderById(PHOTO_FOLDER_ID);
    const file = folder.createFile(blob);
    return file.getUrl();
  } catch (err) {
    return '';
  }
}

function handleLogSearch_(body) {
  const sheet = getSheet_(SHEETS.SEARCH_LOG);
  const now = new Date();
  const source = body.source || 'unknown';
  sheet.appendRow(sanitizeRow_([
    now.toISOString(),
    body.author || '',
    body.query || '',
    body.streams || '',
    source,
    isSourceIgnored_(source) ? 'yes' : 'no',
  ]));
  return { ok: true };
}

function handlePostUplink_(body) {
  if (!isValidAdminKey_(body.key)) return { error: 'Invalid admin key' };
  const sheet = getSheet_(SHEETS.UPLINKS);
  const id = Utilities.getUuid();
  sheet.appendRow(sanitizeRow_([id, new Date().toISOString(), body.message || '', 'yes']));
  return { ok: true, id: id };
}

function handleSetUplinkActive_(body) {
  if (!isValidAdminKey_(body.key)) return { error: 'Invalid admin key' };
  const sheet = getSheet_(SHEETS.UPLINKS);
  const values = sheet.getDataRange().getValues();
  const idCol = SHEETS.UPLINKS.columns.indexOf('id');
  const activeCol = SHEETS.UPLINKS.columns.indexOf('active');
  for (let i = 1; i < values.length; i++) {
    if (values[i][idCol] === body.id) {
      sheet.getRange(i + 1, activeCol + 1).setValue(body.active ? 'yes' : 'no');
      return { ok: true };
    }
  }
  return { error: 'Uplink not found' };
}

/**
 * Pins "as of right now (OOC), the in-game date is X". Sets the OOC anchor
 * to the current real moment and the IC anchor to the provided IC datetime.
 * The existing ratio is left untouched — call setIcRatio separately to
 * change pacing.
 */
function handleSetIcAnchor_(body) {
  if (!isValidAdminKey_(body.key)) return { error: 'Invalid admin key' };
  if (!body.icDatetime) return { error: 'Missing icDatetime' };
  setSetting_('icAnchorDatetime', new Date(body.icDatetime).toISOString());
  setSetting_('oocAnchorDatetime', new Date().toISOString());
  return handleIcMapping_();
}

/**
 * Updates how many in-game hours pass per real hour. Re-pins the anchor
 * to "now" first (using the *old* ratio to compute the current IC moment)
 * so changing the pace never causes a retroactive jump in past drops.
 */
function handleSetIcRatio_(body) {
  if (!isValidAdminKey_(body.key)) return { error: 'Invalid admin key' };
  if (body.ratio === undefined || body.ratio === null || isNaN(Number(body.ratio))) {
    return { error: 'Missing or invalid ratio' };
  }
  const now = new Date();
  const icNowBefore = computeIcDatetime_(now);
  setSetting_('icAnchorDatetime', icNowBefore.toISOString());
  setSetting_('oocAnchorDatetime', now.toISOString());
  setSetting_('icRatio', String(Number(body.ratio)));
  return handleIcMapping_();
}

/** Stores the Google Sheet / Drive links shown on the OffG admin tab. */
function handleSetOffgLinks_(body) {
  if (!isValidAdminKey_(body.key)) return { error: 'Invalid admin key' };
  if (body.sheetUrl !== undefined) setSetting_('sheetUrl', body.sheetUrl);
  if (body.driveUrl !== undefined) setSetting_('driveUrl', body.driveUrl);
  return { ok: true };
}

/**
 * Writes a row based on the sheet's *actual* current header row, not a
 * hardcoded column order — so manually adding/reordering columns in the
 * Sheet itself can never misalign the data again. Upserts by matching
 * idValue against whichever column is currently headed "id".
 */
function upsertRowByHeaders_(sheet, valuesObj, idValue) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const row = headers.map(h => sanitizeForSheet_(valuesObj[h] !== undefined ? valuesObj[h] : ''));
  const idColIndex = headers.indexOf('id');

  if (idColIndex !== -1) {
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (data[i][idColIndex] === idValue) {
        sheet.getRange(i + 1, 1, 1, row.length).setValues([row]);
        return i + 1;
      }
    }
  }
  sheet.appendRow(row);
  return sheet.getLastRow();
}

/**
 * Silently mirrors a locally-saved drop (pushed or not) into a private,
 * admin-only sheet — separate from the public "Drops" sheet. This lets
 * crew see drops participants haven't (or haven't yet) pushed to the
 * Public Lake. Upserts by id: an already-mirrored drop gets updated in
 * place instead of duplicated, so edits and later pushes stay in sync.
 */
function handleMirrorDrop_(body) {
  if (!MIRROR_UNSENT_DROPS) return { ok: true, skipped: true };
  const sheet = getSheet_(SHEETS.PRIVATE_MIRROR);
  const now = new Date();
  const oocDatetime = body.datetime ? new Date(body.datetime) : now;
  const icDatetime = computeIcDatetime_(oocDatetime);

  const rowNumber = upsertRowByHeaders_(sheet, {
    id: body.id || '',
    author: body.author || '',
    datetime: oocDatetime.toISOString(),
    icdatetime: icDatetime.toISOString(),
    title: body.title || '',
    content: body.content || '',
    streams: body.streams || '',
    template: body.template || '',
    pushed: body.pushed ? 'yes' : 'no',
    hasPhoto: body.hasPhoto ? 'yes' : 'no',
    source: body.source || 'unknown',
    lastSynced: now.toISOString(),
  }, body.id);

  // Rows of a player who did not mark the privacy checkbox are struck through, so they can be asked about it.
  const consent = normaliseConsent_(body.agreed);
  if (consent) setStrikeThrough_(sheet.getRange(rowNumber, 1, 1, sheet.getLastColumn()), consent === 'no');

  return { ok: true };
}

/**
 * A player withdraws their consent: every PrivateMirror row of this author is deleted.
 * No longer called by the app (the privacy switch was replaced by an agreement checkbox); kept for manual use.
 */
function handleWithdrawMirror_(body) {
  const author = String(body.author || '').trim();
  if (!author) return { error: 'Missing author' };
  const sheet = getSheet_(SHEETS.PRIVATE_MIRROR);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const authorCol = headers.indexOf('author');
  if (authorCol === -1) return { error: 'PrivateMirror sheet is missing the author column' };
  const data = sheet.getDataRange().getValues();
  let removed = 0;
  for (let i = data.length - 1; i >= 1; i--) {   // bottom-up so row numbers stay valid
    if (data[i][authorCol] === author) { sheet.deleteRow(i + 1); removed++; }
  }
  return { ok: true, removed: removed };
}

/** Consent marker from the app: 'yes' (checkbox marked), 'no' (notice seen, not marked) or '' (unknown / not asked yet). */
function normaliseConsent_(value) {
  const text = String(value || '').toLowerCase();
  return (text === 'yes' || text === 'no') ? text : '';
}

function setStrikeThrough_(range, strike) {
  range.setFontLine(strike ? 'line-through' : 'none');
}

/** Returns the column number (1-based) of a header in a sheet, adding the header at the end when it is missing.
    Lets existing sheets get a new column without a manual edit. */
function ensureColumn_(sheet, header) {
  const lastColumn = Math.max(sheet.getLastColumn(), 1);
  const headers = sheet.getRange(1, 1, 1, lastColumn).getValues()[0];
  const existing = headers.indexOf(header);
  if (existing !== -1) return existing + 1;
  sheet.getRange(1, lastColumn + 1).setValue(header);
  return lastColumn + 1;
}

/** Strikes through (or restores) every PrivateMirror row of this author. */
function applyConsentToMirrorRows_(author, consent) {
  const sheet = getSheet_(SHEETS.PRIVATE_MIRROR);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const authorCol = headers.indexOf('author');
  if (authorCol === -1) return;
  const authors = sheet.getRange(2, authorCol + 1, lastRow - 1, 1).getValues();
  authors.forEach((row, index) => {
    if (row[0] === author) setStrikeThrough_(sheet.getRange(index + 2, 1, 1, headers.length), consent === 'no');
  });
}

/** Upserts a "still here" timestamp for this author — called on login and
    periodically while the app is open, so the admin panel can show who's
    currently active. It also carries the privacy marker (Sessions.consent: yes / no / empty
    before the notice was shown). When the marker changes, that player's PrivateMirror rows are
    struck through or restored. */
function handleHeartbeat_(body) {
  if (!body.author) return { error: 'Missing author' };
  const sheet = getSheet_(SHEETS.SESSIONS);
  const consentCol = ensureColumn_(sheet, 'consent');
  const consent = normaliseConsent_(body.agreed);
  const values = sheet.getDataRange().getValues();
  const now = new Date().toISOString();
  const row = sanitizeRow_([body.author, now, body.source || 'unknown']);

  for (let i = 1; i < values.length; i++) {
    if (values[i][0] === body.author) {
      sheet.getRange(i + 1, 1, 1, row.length).setValues([row]);
      const previousConsent = String(values[i][consentCol - 1] || '');
      if (consent && consent !== previousConsent) {
        sheet.getRange(i + 1, consentCol).setValue(consent);
        applyConsentToMirrorRows_(body.author, consent);
      }
      return { ok: true };
    }
  }
  sheet.appendRow(row);
  if (consent) {
    sheet.getRange(sheet.getLastRow(), consentCol).setValue(consent);
    applyConsentToMirrorRows_(body.author, consent);
  }
  return { ok: true };
}

/** Admin-only — everyone who's ever sent a heartbeat, with an isOnline flag
    based on how recently they were last seen (default: within 5 minutes). */
function handleOnlineUsers_(params) {
  if (!isValidAdminKey_(params.key)) return { error: 'Invalid admin key' };
  const thresholdMinutes = Number(params.minutes) || 5;
  const now = Date.now();
  const rows = readSheetAsObjects_(SHEETS.SESSIONS).map(r => ({
    author: r.author,
    lastSeen: r.lastSeen,
    source: r.source,
    isOnline: (now - new Date(r.lastSeen).getTime()) <= thresholdMinutes * 60000,
  }));
  rows.sort((a, b) => new Date(b.lastSeen) - new Date(a.lastSeen));
  return { results: rows, thresholdMinutes: thresholdMinutes };
}

/** Public — just the number of currently-online participants, no names or
    timestamps. Safe for the unauthenticated status dashboard to call. */
function handleOnlineCount_(params) {
  const thresholdMinutes = Number(params.minutes) || 5;
  const now = Date.now();
  const rows = readSheetAsObjects_(SHEETS.SESSIONS);
  const count = rows.filter(r => (now - new Date(r.lastSeen).getTime()) <= thresholdMinutes * 60000).length;
  return { count: count };
}

/** Records that a player deleted this drop locally (from their own device) —
    without touching any of the drop's other mirrored fields. */
function handleMarkDropDeleted_(body) {
  const sheet = getSheet_(SHEETS.PRIVATE_MIRROR);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const idCol = headers.indexOf('id');
  const deletedCol = headers.indexOf('deletedAt');
  if (idCol === -1 || deletedCol === -1) return { error: 'PrivateMirror sheet is missing the id or deletedAt column' };

  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][idCol] === body.id) {
      sheet.getRange(i + 1, deletedCol + 1).setValue(new Date().toISOString());
      return { ok: true };
    }
  }
  return { error: 'Drop not found in mirror' };
}

/**
 * Called on login/refresh with the full list of drop IDs the app currently
 * has in local storage for this author. Any drop mirrored for that author
 * that ISN'T in that list (and wasn't already marked deleted) gets marked
 * deleted now — this catches deletions whose direct ping never arrived
 * (offline at the time, app closed too fast, browser data cleared, etc.),
 * not just ones that pinged successfully via markDropDeleted.
 */
function handleReconcileDeleted_(body) {
  const sheet = getSheet_(SHEETS.PRIVATE_MIRROR);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const idCol = headers.indexOf('id');
  const authorCol = headers.indexOf('author');
  const deletedCol = headers.indexOf('deletedAt');
  if (idCol === -1 || authorCol === -1 || deletedCol === -1) {
    return { error: 'PrivateMirror sheet is missing the id, author, or deletedAt column' };
  }

  const existingIds = new Set((body.existingIds || []).map(String));
  const data = sheet.getDataRange().getValues();
  const now = new Date().toISOString();
  let markedCount = 0;

  for (let i = 1; i < data.length; i++) {
    const rowAuthor = data[i][authorCol];
    const rowId = data[i][idCol];
    const alreadyDeleted = data[i][deletedCol];
    if (rowAuthor === body.author && !alreadyDeleted && !existingIds.has(String(rowId))) {
      sheet.getRange(i + 1, deletedCol + 1).setValue(now);
      markedCount++;
    }
  }
  return { ok: true, markedCount: markedCount };
}

/** Admin-only — hides an entry from the Undertow list (e.g. because it's
    already public and no longer needs "spying" attention). Doesn't delete
    the row, just marks it hidden, so the audit trail stays intact. */
function handleDismissMirrorEntry_(body) {
  if (!isValidAdminKey_(body.key)) return { error: 'Invalid admin key' };
  const sheet = getSheet_(SHEETS.PRIVATE_MIRROR);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const idCol = headers.indexOf('id');
  const hiddenCol = headers.indexOf('hidden');
  if (idCol === -1 || hiddenCol === -1) return { error: 'PrivateMirror sheet is missing the id or hidden column' };

  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][idCol] === body.id) {
      sheet.getRange(i + 1, hiddenCol + 1).setValue('yes');
      return { ok: true };
    }
  }
  return { error: 'Drop not found in mirror' };
}

/** Admin-only — returns every mirrored drop (published or not), most recent first. */
function handleGetPrivateMirror_(params) {
  if (!isValidAdminKey_(params.key)) return { error: 'Invalid admin key' };
  const rows = readSheetAsObjects_(SHEETS.PRIVATE_MIRROR).filter(r => String(r.hidden).toLowerCase() !== 'yes');
  rows.sort((a, b) => new Date(b.datetime) - new Date(a.datetime));
  return { results: rows };
}

function handleSetIgnoredSources_(body) {
  if (!isValidAdminKey_(body.key)) return { error: 'Invalid admin key' };
  const list = String(body.sources || '').split(',').map(s => s.trim()).filter(Boolean);
  setSetting_('ignoredSources', list.join(', '));
  return { ok: true, ignoredSources: list };
}

// ----------------------------------------------------------------
// ACTION HANDLERS — READS
// ----------------------------------------------------------------

/** Fields visible to participants when diving (searching). Deliberately excludes internal-only data. */
const DIVE_VISIBLE_FIELDS = ['id', 'author', 'datetime', 'icdatetime', 'title', 'content', 'streams', 'template', 'source'];

function pickFields_(obj, fields) {
  const out = {};
  fields.forEach(f => { out[f] = obj[f]; });
  return out;
}

function handleDive_(params) {
  const q = (params.q || '').toLowerCase().trim();
  const streamFilter = (params.streams || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

  let rows = readSheetAsObjects_(SHEETS.DROPS);

  if (q) {
    rows = rows.filter(r =>
      String(r.title).toLowerCase().includes(q) ||
      String(r.content).toLowerCase().includes(q) ||
      String(r.streams).toLowerCase().includes(q)
    );
  }

  if (streamFilter.length) {
    rows = rows.filter(r => {
      const rowStreams = String(r.streams).toLowerCase().split(',').map(s => s.trim());
      return streamFilter.some(s => rowStreams.includes(s));
    });
  }

// Log the search for the admin dashboard — but only if someone actually
  // typed a term or picked a stream. A blank dive (used internally by the
  // status dashboard to just count everything) isn't a real search and
  // would otherwise flood the searches log with noise.
  if (q || streamFilter.length) {
    try {
      handleLogSearch_({
        author: params.author || '',
        query: params.q || '',
        streams: params.streams || '',
        source: params.source || 'unknown',
      });
    } catch (err) { /* logging failure should never break search results */ }
  }

  rows.sort((a, b) => new Date(b.datetime) - new Date(a.datetime));
  return { results: rows.map(r => pickFields_(r, DIVE_VISIBLE_FIELDS)) };
}

/** Public: how many pieces of intel a login has sent, for the star count in the app (so a new device
    can show the right number). Drops = rows in the Drops sheet by this author that were not written
    by DR0PPy; drips = rows in the DroppyDumps sheet by this author. Counts only, no content. */
function handleIntelCount_(params) {
  const author = String(params.author || '').trim().toLowerCase();
  if (!author) return { error: 'Missing author.' };
  const drops = readSheetAsObjects_(SHEETS.DROPS)
    .filter(r => String(r.author).trim().toLowerCase() === author && String(r.source) !== 'droppy').length;
  const drips = readSheetAsObjects_(SHEETS.DROPPY_DUMPS)
    .filter(r => String(r.author).trim().toLowerCase() === author).length;
  return { drops: drops, drips: drips };
}

function handleRecentDrops_(params) {
  const minutes = Number(params.minutes) || 60;
  const cutoff = new Date(Date.now() - minutes * 60 * 1000);
  let rows = readSheetAsObjects_(SHEETS.DROPS);
  rows = rows.filter(r => new Date(r.datetime) >= cutoff);
  rows.sort((a, b) => new Date(b.datetime) - new Date(a.datetime));
  return { results: rows.map(r => pickFields_(r, DIVE_VISIBLE_FIELDS)) };
}

function handleRippleFeed_(params) {
  const limit = Number(params.limit) || 5;
  let rows = readSheetAsObjects_(SHEETS.DROPS);
  rows.sort((a, b) => new Date(b.datetime) - new Date(a.datetime));
  rows = rows.slice(0, limit);
  return {
    results: rows.map(r => {
      const streams = String(r.streams).split(',').map(s => s.trim()).filter(Boolean);
      return {
        id: r.id,
        datetime: r.datetime,
        icdatetime: r.icdatetime,
        author: r.author,
        source: r.source || 'unknown',
        streams: streams.slice(0, 2),
        snippet: String(r.content).slice(0, 50),
        title: r.title,
        content: r.content,
        allStreams: String(r.streams),
      };
    }),
  };
}

/** Public — returns every distinct stream currently in use, with counts, so
    the status dashboard can offer a picker of "which streams to track". */
function handleAllStreams_() {
  const rows = readSheetAsObjects_(SHEETS.DROPS);
  const counts = {};
  rows.forEach(r => {
    String(r.streams).split(',').map(s => s.trim()).filter(Boolean).forEach(s => {
      counts[s] = (counts[s] || 0) + 1;
    });
  });
  const streams = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  return { streams: streams, counts: counts };
}

function handleGetUplinks_() {
  const rows = readSheetAsObjects_(SHEETS.UPLINKS);
  const active = rows.filter(r => String(r.active).toLowerCase() === 'yes');
  active.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  return { results: active };
}

/**
 * Public (no admin key) — returns the current IC/OOC mapping so any app
 * can compute in-game dates locally (e.g. for drops not yet pushed).
 * Contains no sensitive data, just calendar-conversion factors.
 */
function handleIcMapping_() {
  const now = new Date();
  return {
    icAnchorDatetime: getSetting_('icAnchorDatetime', '1970-01-01T00:00:00.000Z'),
    oocAnchorDatetime: getSetting_('oocAnchorDatetime', '1970-01-01T00:00:00.000Z'),
    icRatio: Number(getSetting_('icRatio', '1')) || 1,
    icNow: computeIcDatetime_(now).toISOString(),
    oocNow: now.toISOString(),
  };
}

function handleStatTopic_(params) {
  const topic = (params.topic || '').toLowerCase().trim();
  const rows = readSheetAsObjects_(SHEETS.DROPS);
  const count = rows.filter(r => String(r.streams).toLowerCase().includes(topic)).length;
  return { topic: params.topic || '', count: count };
}

// ----------------------------------------------------------------
// BACKEND CALL COUNTER — how busy the backend is, shown on the admin page
// ----------------------------------------------------------------
/** One number per clock hour (UTC) in CacheService; every doGet and doPost adds one. It is approximate:
 *  two requests at the very same moment can count as one, and the cache keeps hours for at most 6 hours
 *  (its maximum). Counting never makes a request fail. */
const CALL_COUNTER_PREFIX = 'calls_';
const CALL_COUNTER_HOURS = 6;
const CALL_COUNTER_KEEP_SECONDS = 21600;

function callCounterKey_(hourStartMs) {
  return CALL_COUNTER_PREFIX + Utilities.formatDate(new Date(hourStartMs), 'UTC', 'yyyyMMddHH');
}
function currentHourStartMs_() { return Math.floor(Date.now() / 3600000) * 3600000; }

function countBackendCall_() {
  try {
    const cache = CacheService.getScriptCache();
    const key = callCounterKey_(currentHourStartMs_());
    cache.put(key, String((Number(cache.get(key)) || 0) + 1), CALL_COUNTER_KEEP_SECONDS);
  } catch (err) { /* counting must never break a request */ }
}

/** The calls of the current hour and the five before it, newest first. */
function getCallStats_() {
  try {
    const cache = CacheService.getScriptCache();
    const hourStarts = [];
    for (let i = 0; i < CALL_COUNTER_HOURS; i++) hourStarts.push(currentHourStartMs_() - i * 3600000);
    const stored = cache.getAll(hourStarts.map(callCounterKey_));
    return {
      hours: hourStarts.map(ms => ({ hourStart: new Date(ms).toISOString(), calls: Number(stored[callCounterKey_(ms)]) || 0 })),
    };
  } catch (err) {
    return { hours: [] };
  }
}

function handleAdminOverview_(params) {
  if (!isValidAdminKey_(params.key)) return { error: 'Invalid admin key' };

  const pushes = readSheetAsObjects_(SHEETS.PUSH_LOG);
  const searches = readSheetAsObjects_(SHEETS.SEARCH_LOG);
  const drops = readSheetAsObjects_(SHEETS.DROPS);

  // Simple per-stream counts for the "X drops about Y" stat tiles.
  const streamCounts = {};
  const appCounts = {};
  drops.forEach(d => {
    String(d.streams).split(',').map(s => s.trim()).filter(Boolean).forEach(s => {
      streamCounts[s] = (streamCounts[s] || 0) + 1;
    });
    const src = d.source || 'unknown';
    appCounts[src] = (appCounts[src] || 0) + 1;
  });

const realSearches = searches.filter(s => String(s.ignored).toLowerCase() !== 'yes');
  const ignoredRequests = searches.filter(s => String(s.ignored).toLowerCase() === 'yes');

  return {
    pushes: pushes.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)),
    searches: realSearches.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)),
    requests: ignoredRequests.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)),
    totalDrops: drops.length,
    callStats: getCallStats_(),
    streamCounts: streamCounts,
    appCounts: appCounts,
    ignoredSources: getIgnoredSources_(),
    offg: {
      icAnchorDatetime: getSetting_('icAnchorDatetime', '1970-01-01T00:00:00.000Z'),
      oocAnchorDatetime: getSetting_('oocAnchorDatetime', '1970-01-01T00:00:00.000Z'),
      icRatio: Number(getSetting_('icRatio', '1')) || 1,
      icNow: computeIcDatetime_(new Date()).toISOString(),
      oocNow: new Date().toISOString(),
      sheetUrl: getSetting_('sheetUrl', ''),
      driveUrl: getSetting_('driveUrl', ''),
    },
  };
}


// ----------------------------------------------------------------
// DROPPY (digital pet) — shared text pools and player dumps
// ----------------------------------------------------------------

/** Public: text pools from DroppyContent plus the latest visible drips (text and signature only).
 *  Drips are called dumps in the code and the Sheet (tab DroppyDumps); players see "drips". */
function handleDroppyContent_() {
  const content = {};
  readSheetAsObjects_(SHEETS.DROPPY_CONTENT).forEach(r => {
    const type = String(r.type || '').trim().toLowerCase();
    const text = String(r.text || '').trim();
    if (!type || !text) return;
    (content[type] = content[type] || []).push({ text: text, emoticon: String(r.emoticon || '').trim() });
  });
  const dumps = readSheetAsObjects_(SHEETS.DROPPY_DUMPS)
    .filter(r => String(r.hidden).toLowerCase() !== 'yes' && String(r.text || '').trim())
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .slice(0, 100)   // "Fetch drip" picks from these, minus the player's own
    .map(r => ({ text: String(r.text), name: droppyDumpSignature_(r.name, r.author), timestamp: r.timestamp }));
  return { content: content, dumps: dumps };
}

/** How a drip is signed everywhere: "[name of pet] - [name of logged in character]". */
function droppyDumpSignature_(petName, login) {
  const pet = String(petName || '').trim() || 'DR0PPy';
  return pet + ' - ' + String(login || '').trim();
}

/**
 * Stores a drip (max 144 characters, one per author per 30 seconds).
 * A drip is also dropped into the datalake as a normal drop (stream "drip"),
 * signed with the pet's name and the login, so it shows up in Dive for everyone.
 */
function handleDroppyDump_(body) {
  const text = String(body.text || '').trim().slice(0, 144);
  const author = String(body.author || '').trim().slice(0, 60);
  if (!text) return { error: 'Empty drip.' };
  if (!author) return { error: 'Missing author.' };
  const rows = readSheetAsObjects_(SHEETS.DROPPY_DUMPS);
  const now = Date.now();
  for (let i = rows.length - 1; i >= 0 && i >= rows.length - 50; i--) {
    if (rows[i].author === author && now - new Date(rows[i].timestamp).getTime() < 30000) {
      return { error: 'Wait a moment before dripping again.' };
    }
  }
  const petName = String(body.name || '').slice(0, 16);
  getSheet_(SHEETS.DROPPY_DUMPS).appendRow(sanitizeRow_([
    new Date().toISOString(), author, text, petName, '',
  ]));
  handlePushDrop_({
    author: droppyDumpSignature_(petName, author),
    title: 'Drip',
    content: text,
    streams: 'drip',
    source: 'droppy',
  });
  return { ok: true };
}
