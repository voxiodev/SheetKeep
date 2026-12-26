/**
 * ============================================================================
 * SheetKeep — Enterprise Multi-User Notes Backend (Google Apps Script)
 * ============================================================================
 * Web App Deployment Checklist (Required for GitHub Pages & All Devices):
 *   1. Click Deploy -> Manage deployments -> Edit (pencil icon) -> Version: New version
 *   2. Execute as: Me (your Google account)
 *   3. Who has access: Anyone  <-- MUST be "Anyone" (NOT "Anyone with Google account")
 *   4. Click Deploy and copy the /exec Web App URL into js/script.js (SCRIPT_URL).
 *
 * Architecture & Safety Guarantees:
 * 1. ZERO JSON in Cells: Every field resides in its own row and column.
 * 2. Auto-Healing Schema: ensureSchema() recreates deleted tabs/headers without
 *    losing valid rows, and backfills "N/A" when new columns (such as Theme)
 *    are added later.
 * 3. Dynamic Header Mapping: Columns are ALWAYS resolved by header name.
 * 4. Security: SHA-256 hex hashing for Passwords & 4-digit PINs, UUID Session
 *    Tokens validated with User_ID on every request, strict row ownership.
 * 5. Concurrency Safety: LockService.getScriptLock().waitLock(15000) in
 *    try...finally on every write/update/delete operation.
 * 6. Strict IST (Asia/Kolkata): All timestamps formatted dd-MM-yyyy hh:mm:ss a.
 * 7. 30-Day Recycle Bin Auto-Cleanup on every login and fetch.
 * 8. Cloud Theme Sync: Dark/Light theme preference saved per user in Users_Data.
 * 9. CORS-Safe Payload Parsing: Accepts JSON sent as text/plain;charset=utf-8
 *    (avoids CORS OPTIONS preflight) as well as form/query e.parameter values.
 * ============================================================================
 */

var SCHEMA_CONFIG = {
  DEFAULT_VALUE: "N/A",
  TIMEZONE: "Asia/Kolkata",
  DATE_FORMAT: "dd-MM-yyyy hh:mm:ss a",
  TRASH_RETENTION_DAYS: 30,
  LOCK_TIMEOUT_MS: 15000,
  MAX_COLLABORATORS: 25,
  IMAGE_UPLOAD_FOLDER_ID: "1xcUgdz01v8DIcY06N9hNgMhEEb4jte_H",
  MAX_IMAGE_UPLOAD_BYTES: 4 * 1024 * 1024,
  MAX_MEDIA_UPLOAD_BYTES: 10 * 1024 * 1024,
  ALLOWED_COLORS: ["white", "yellow", "mint", "sky", "lavender", "peach"],
  ALLOWED_THEMES: ["dark", "light"],
  SHEETS: {
    Users_Data: [
      "User_ID",
      "Full_Name",
      "Email",
      "Username",
      "Password_Hash",
      "PIN_Hash",
      "Session_Token",
      "Created_At",
      "Theme",
      "Avatar_URL"
    ],
    Notes_Data: [
      "Note_ID",
      "User_ID",
      "Date_Time",
      "Updated_At",
      "Title",
      "Category",
      "Content",
      "Color",
      "Status",
      "Trashed_At",
      "Sort_Order",
      "Pinned",
      "Reminder_At",
      "Subscription_ID",
      "Reminder_Sent",
      "Reminder_Error",
      "Attachments"
    ],
    User_Sessions: [
      "Token",
      "User_ID",
      "Created_At"
    ],
    Shared_Notes: [
      "Share_ID",
      "Note_ID",
      "Owner_ID",
      "Owner_Name",
      "Owner_Email",
      "Public_Enabled",
      "Public_Permission",
      "Public_Token",
      "Note_Title",
      "Note_Category",
      "Note_Content",
      "Note_Color",
      "Note_Updated_At",
      "Version",
      "Last_Edited_By",
      "Updated_At"
    ],
    Note_Collaborators: [
      "Collab_ID",
      "Note_ID",
      "Owner_ID",
      "Collaborator_Email",
      "Permission",
      "Added_At"
    ]
  }
};

/* ============================================================================
 * 1. HTTP ENTRY POINTS (CORS-Safe doGet & doPost with text/plain JSON support)
 * ========================================================================== */

/**
 * Parses request parameters from both URL query/form params (e.parameter) and
 * raw POST bodies (e.postData.contents). Supports JSON sent with
 * Content-Type: text/plain;charset=utf-8 (CORS simple request, no preflight)
 * as well as application/x-www-form-urlencoded strings.
 */
function parseRequestParams_(e) {
  var params = {};

  if (e && e.parameter) {
    var paramKeys = Object.keys(e.parameter);
    for (var i = 0; i < paramKeys.length; i++) {
      var key = paramKeys[i];
      params[key] = e.parameter[key];
    }
  }

  if (e && e.postData && typeof e.postData.contents === "string") {
    var raw = e.postData.contents.trim();
    if (raw) {
      if (raw.charAt(0) === "{") {
        try {
          var parsedJson = JSON.parse(raw);
          if (parsedJson && typeof parsedJson === "object" && !Array.isArray(parsedJson)) {
            var jsonKeys = Object.keys(parsedJson);
            for (var j = 0; j < jsonKeys.length; j++) {
              var jk = jsonKeys[j];
              if (parsedJson[jk] !== undefined && parsedJson[jk] !== null) {
                params[jk] = parsedJson[jk];
              }
            }
          }
        } catch (jsonErr) {
          // Fall through to any e.parameter values
        }
      } else if (raw.indexOf("=") !== -1) {
        var pairs = raw.split("&");
        for (var p = 0; p < pairs.length; p++) {
          var segment = pairs[p];
          if (!segment) continue;
          var eqIdx = segment.indexOf("=");
          if (eqIdx === -1) continue;
          try {
            var formKey = decodeURIComponent(segment.slice(0, eqIdx).replace(/\+/g, " "));
            var formVal = decodeURIComponent(segment.slice(eqIdx + 1).replace(/\+/g, " "));
            if (formKey) params[formKey] = formVal;
          } catch (decodeErr) {
            // Ignore malformed pair
          }
        }
      }
    }
  }

  return params;
}

function doGet(e) {
  try {
    var params = parseRequestParams_(e);
    var action = String(params.action || "health").trim().toLowerCase();

    if (action === "health") {
      ensureSchema_();
      return jsonResponse_({
        success: true,
        message: "SheetKeep API is online.",
        serverTimeIST: getISTNow_()
      });
    }

    if (action === "fetch") {
      return handleFetchNotes_(params);
    }

    if (action === "check_session") {
      return handleCheckSession_(params);
    }

    if (action === "get_public_share") {
      return handleGetPublicShare_(params);
    }

    if (action === "get_note_share") {
      return handleGetNoteShare_(params);
    }

    if (action === "list_shares") {
      return handleListShares_(params);
    }

    return jsonResponse_({
      success: false,
      code: "UNSUPPORTED_ACTION",
      message: "This action is temporarily unavailable."
    });
  } catch (err) {
    Logger.log("doGet error: " + (err && err.message ? err.message : String(err)));
    return jsonResponse_({
      success: false,
      message: "Something went wrong. Please try again."
    });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;

  try {
    lock.waitLock(SCHEMA_CONFIG.LOCK_TIMEOUT_MS);
    lockAcquired = true;

    var params = parseRequestParams_(e);
    var action = String(params.action || "").trim().toLowerCase();

    ensureSchema_();

    switch (action) {
      case "health":
        return jsonResponse_({
          success: true,
          message: "SheetKeep API is online.",
          serverTimeIST: getISTNow_()
        });
      case "fetch":
        return handleFetchNotes_(params);
      case "check_session":
        return handleCheckSession_(params);
      case "get_public_share":
        return handleGetPublicShare_(params);
      case "get_note_share":
        return handleGetNoteShare_(params);
      case "list_shares":
        return handleListShares_(params);
      case "signup":
        return handleSignup_(params);
      case "login":
        return handleLogin_(params);
      case "reset_password":
        return handleResetPassword_(params);
      case "logout":
        return handleLogout_(params);
      case "delete_account":
        return handleDeleteAccount_(params);
      case "set_theme":
        return handleSetTheme_(params);
      case "update_profile":
        return handleUpdateProfile_(params);
      case "update_pin":
        return handleUpdatePin_(params);
      case "update_password":
        return handleUpdatePassword_(params);
      case "upload_image":
      case "upload_media":
        return handleUploadImage_(params);
      case "delete_media":
        return handleDeleteMedia_(params);
      case "remove_avatar":
        return handleRemoveAvatar_(params);
      case "add":
        return handleAddNote_(params);
      case "edit":
        return handleEditNote_(params);
      case "trash":
        return handleTrashNote_(params);
      case "archive":
        return handleArchiveNote_(params);
      case "restore":
        return handleRestoreNote_(params);
      case "delete":
        return handleDeleteNoteForever_(params);
      case "reorder":
        return handleReorderNotes_(params);
      case "pin":
        return handlePinNote_(params);
      case "reminder":
        return handleReminderNote_(params);
      case "sync_subscription":
        return handleSyncSubscription_(params);
      case "update_share":
        return handleUpdateShare_(params);
      case "add_collaborator":
        return handleAddCollaborator_(params);
      case "remove_collaborator":
        return handleRemoveCollaborator_(params);
      case "edit_public_share":
        return handleEditPublicShare_(params);
      case "edit_collaborator_note":
        return handleEditCollaboratorNote_(params);
      case "delete_share":
        return handleDeleteShare_(params);
      default:
        return jsonResponse_({
          success: false,
          code: "UNSUPPORTED_ACTION",
          message: "This action is temporarily unavailable."
        });
    }
  } catch (err) {
    Logger.log("doPost error: " + (err && err.message ? err.message : String(err)));
    return jsonResponse_({
      success: false,
      message: "Something went wrong. Please try again."
    });
  } finally {
    if (lockAcquired) {
      try {
        lock.releaseLock();
      } catch (releaseErr) {
        // Ignore lock release failure
      }
    }
  }
}

/* ============================================================================
 * 2. AUTO-HEALING SCHEMA ENGINE & DYNAMIC HEADER MAPPER
 * ========================================================================== */

function ensureSchema_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetNames = Object.keys(SCHEMA_CONFIG.SHEETS);

  for (var s = 0; s < sheetNames.length; s++) {
    var sheetName = sheetNames[s];
    var requiredHeaders = SCHEMA_CONFIG.SHEETS[sheetName];
    var sheet = ss.getSheetByName(sheetName);

    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
    }

    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();

    if (lastRow === 0 || lastCol === 0) {
      sheet.getRange(1, 1, 1, requiredHeaders.length)
        .setValues([requiredHeaders])
        .setFontWeight("bold");
      sheet.setFrozenRows(1);
      continue;
    }

    var existingRow1 = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var trimmedRow1 = existingRow1.map(function (cell) {
      return String(cell || "").trim();
    });

    var hasRecognizedHeader = trimmedRow1.some(function (h) {
      return requiredHeaders.indexOf(h) !== -1;
    });

    if (!hasRecognizedHeader) {
      sheet.insertRowBefore(1);
      sheet.getRange(1, 1, 1, requiredHeaders.length)
        .setValues([requiredHeaders])
        .setFontWeight("bold");
      sheet.setFrozenRows(1);
      lastRow = sheet.getLastRow();
      lastCol = sheet.getLastColumn();
      trimmedRow1 = requiredHeaders.slice();
    }

    var newlyAddedColIndices = [];
    for (var i = 0; i < requiredHeaders.length; i++) {
      var colName = requiredHeaders[i];
      if (trimmedRow1.indexOf(colName) === -1) {
        var newColIndex = trimmedRow1.length + 1;
        sheet.getRange(1, newColIndex).setValue(colName).setFontWeight("bold");
        trimmedRow1.push(colName);
        newlyAddedColIndices.push(newColIndex);
      }
    }

    if (newlyAddedColIndices.length > 0 && lastRow > 1) {
      var dataRowCount = lastRow - 1;
      for (var n = 0; n < newlyAddedColIndices.length; n++) {
        var colIdx = newlyAddedColIndices[n];
        var colRange = sheet.getRange(2, colIdx, dataRowCount, 1);
        var values = colRange.getValues();
        var updated = false;
        for (var r = 0; r < values.length; r++) {
          if (values[r][0] === "" || values[r][0] === null || values[r][0] === undefined) {
            values[r][0] = SCHEMA_CONFIG.DEFAULT_VALUE;
            updated = true;
          }
        }
        if (updated) {
          colRange.setNumberFormat("@");
          colRange.setValues(values);
        }
      }
    }
  }
  return ss;
}

function getHeaderMap_(sheet) {
  var lastCol = sheet.getLastColumn();
  if (lastCol === 0) return {};
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var map = {};
  for (var i = 0; i < headers.length; i++) {
    var key = String(headers[i] || "").trim();
    if (key) {
      map[key] = i;
    }
  }
  return map;
}

function buildRowFromObject_(headerMap, obj) {
  var totalCols = Object.keys(headerMap).length;
  var row = [];
  for (var i = 0; i < totalCols; i++) {
    row.push(SCHEMA_CONFIG.DEFAULT_VALUE);
  }
  var keys = Object.keys(obj);
  for (var k = 0; k < keys.length; k++) {
    var name = keys[k];
    if (headerMap[name] !== undefined) {
      var val = obj[name];
      row[headerMap[name]] = (val === undefined || val === null || val === "")
        ? SCHEMA_CONFIG.DEFAULT_VALUE
        : String(val);
    }
  }
  return row;
}

/* ============================================================================
 * 3. CRYPTOGRAPHY, SESSION SECURITY & STRICT IST TIME UTILITIES
 * ========================================================================== */

function sha256Hex_(value) {
  var rawBytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(value),
    Utilities.Charset.UTF_8
  );
  var hex = [];
  for (var i = 0; i < rawBytes.length; i++) {
    var b = rawBytes[i];
    if (b < 0) b += 256;
    var s = b.toString(16);
    hex.push(s.length === 1 ? "0" + s : s);
  }
  return hex.join("");
}

var AUTH_HASH_ITERATIONS = 250;
var AUTH_RATE_LIMIT_MAX_ATTEMPTS = 5;
var AUTH_RATE_LIMIT_WINDOW_SEC = 900; // 15 minutes

function getAuthPepper_() {
  try {
    if (typeof PropertiesService !== "undefined" && PropertiesService.getScriptProperties) {
      var props = PropertiesService.getScriptProperties();
      var pepper = props.getProperty("SHEETKEEP_AUTH_PEPPER");
      if (!pepper) {
        pepper = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "");
        props.setProperty("SHEETKEEP_AUTH_PEPPER", pepper);
      }
      return pepper;
    }
  } catch (e) {}
  return "";
}

function hashSecretV2_(value, saltHex, iterations) {
  var salt = saltHex ? String(saltHex) : Utilities.getUuid().replace(/-/g, "").substring(0, 16);
  var rounds = parseInt(iterations, 10);
  if (isNaN(rounds) || rounds < 1) rounds = AUTH_HASH_ITERATIONS;
  var pepper = getAuthPepper_();
  var digest = sha256Hex_(pepper + ":" + salt + ":" + String(value));
  for (var i = 1; i < rounds; i++) {
    digest = sha256Hex_(digest + ":" + salt);
  }
  return "v2$" + rounds + "$" + salt + "$" + digest;
}

function verifySecret_(storedHash, plaintext) {
  var stored = String(storedHash || "").trim();
  if (!stored) return { ok: false, needsUpgrade: false };
  if (stored.indexOf("v2$") === 0) {
    var parts = stored.split("$");
    if (parts.length !== 4) return { ok: false, needsUpgrade: false };
    var rounds = parseInt(parts[1], 10);
    var salt = parts[2];
    if (isNaN(rounds) || rounds < 1 || !salt) return { ok: false, needsUpgrade: false };
    var candidate = hashSecretV2_(plaintext, salt, rounds);
    return {
      ok: timingSafeEquals_(stored, candidate),
      needsUpgrade: false
    };
  }
  var legacyMatch = timingSafeEquals_(stored, sha256Hex_(plaintext));
  return {
    ok: legacyMatch,
    needsUpgrade: legacyMatch
  };
}

function getRateLimitCacheKey_(scope, identifier) {
  return "rl_" + scope + "_" + sha256Hex_(String(identifier || "").trim().toLowerCase()).substring(0, 24);
}

function checkAuthRateLimit_(scope, identifier) {
  try {
    if (typeof CacheService === "undefined" || !CacheService.getScriptCache) {
      return { blocked: false, remaining: AUTH_RATE_LIMIT_MAX_ATTEMPTS };
    }
    var cache = CacheService.getScriptCache();
    var raw = cache.get(getRateLimitCacheKey_(scope, identifier));
    var count = parseInt(raw, 10) || 0;
    if (count >= AUTH_RATE_LIMIT_MAX_ATTEMPTS) {
      return { blocked: true, remaining: 0 };
    }
    return { blocked: false, remaining: Math.max(0, AUTH_RATE_LIMIT_MAX_ATTEMPTS - count) };
  } catch (e) {
    return { blocked: false, remaining: AUTH_RATE_LIMIT_MAX_ATTEMPTS };
  }
}

function recordAuthFailure_(scope, identifier) {
  try {
    if (typeof CacheService === "undefined" || !CacheService.getScriptCache) return;
    var cache = CacheService.getScriptCache();
    var key = getRateLimitCacheKey_(scope, identifier);
    var count = (parseInt(cache.get(key), 10) || 0) + 1;
    cache.put(key, String(count), AUTH_RATE_LIMIT_WINDOW_SEC);
  } catch (e) {}
}

function clearAuthFailures_(scope, identifier) {
  try {
    if (typeof CacheService === "undefined" || !CacheService.getScriptCache) return;
    CacheService.getScriptCache().remove(getRateLimitCacheKey_(scope, identifier));
  } catch (e) {}
}

function timingSafeEquals_(a, b) {
  var strA = String(a || "");
  var strB = String(b || "");
  if (strA.length !== strB.length) return false;
  var diff = 0;
  for (var i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

function getISTNow_() {
  return Utilities.formatDate(
    new Date(),
    SCHEMA_CONFIG.TIMEZONE,
    SCHEMA_CONFIG.DATE_FORMAT
  );
}

function parseISTToMillis_(istString) {
  var str = String(istString || "").trim();
  if (!str || str === SCHEMA_CONFIG.DEFAULT_VALUE) return null;
  var m = /^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2}):(\d{2})\s+(AM|PM)$/i.exec(str);
  if (!m) return null;

  var day = parseInt(m[1], 10);
  var month = parseInt(m[2], 10);
  var year = parseInt(m[3], 10);
  var hours = parseInt(m[4], 10);
  var minutes = parseInt(m[5], 10);
  var seconds = parseInt(m[6], 10);
  var period = m[7].toUpperCase();

  if (period === "PM" && hours !== 12) hours += 12;
  if (period === "AM" && hours === 12) hours = 0;

  var istOffsetMs = 5.5 * 60 * 60 * 1000;
  return Date.UTC(year, month - 1, day, hours, minutes, seconds) - istOffsetMs;
}

function formatISTFromMillis_(ms) {
  if (typeof ms !== "number" || isNaN(ms)) return "";
  return Utilities.formatDate(
    new Date(ms),
    SCHEMA_CONFIG.TIMEZONE,
    SCHEMA_CONFIG.DATE_FORMAT
  );
}

function cleanSheetString_(value) {
  if (value === null || value === undefined) return "";
  var s = String(value).trim();
  if (!s || s.toUpperCase() === SCHEMA_CONFIG.DEFAULT_VALUE) return "";
  return s;
}

function parseReminderToISTMillis_(value) {
  if (value === null || value === undefined) return null;
  if (Object.prototype.toString.call(value) === "[object Date]") {
    var dateMs = value.getTime();
    return isNaN(dateMs) ? null : dateMs;
  }
  var s = String(value).trim();
  if (!s || s.toUpperCase() === SCHEMA_CONFIG.DEFAULT_VALUE) return null;

  var istFormattedMs = parseISTToMillis_(s);
  if (istFormattedMs !== null) return istFormattedMs;

  // Treat naive date-time strings (YYYY-MM-DDTHH:mm or YYYY-MM-DD HH:mm[:ss]) as IST (Asia/Kolkata, UTC+05:30)
  var naiveMatch = /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(s);
  if (naiveMatch) {
    var year = parseInt(naiveMatch[1], 10);
    var month = parseInt(naiveMatch[2], 10);
    var day = parseInt(naiveMatch[3], 10);
    var hours = parseInt(naiveMatch[4], 10);
    var minutes = parseInt(naiveMatch[5], 10);
    var seconds = naiveMatch[6] ? parseInt(naiveMatch[6], 10) : 0;
    var millis = naiveMatch[7] ? parseInt((naiveMatch[7] + "000").slice(0, 3), 10) : 0;
    var istOffsetMs = 5.5 * 60 * 60 * 1000;
    return Date.UTC(year, month - 1, day, hours, minutes, seconds, millis) - istOffsetMs;
  }

  var parsed = new Date(s);
  return isNaN(parsed.getTime()) ? null : parsed.getTime();
}

function normalizeTheme_(theme) {
  var t = String(theme || "").trim().toLowerCase();
  return SCHEMA_CONFIG.ALLOWED_THEMES.indexOf(t) !== -1 ? t : "dark";
}

function registerDeviceSession_(ss, userId, sessionToken) {
  var sessSheet = ss.getSheetByName("User_Sessions");
  if (!sessSheet) return;
  var sh = getHeaderMap_(sessSheet);
  var data = sessSheet.getDataRange().getValues();
  var userRows = [];
  for (var r = 1; r < data.length; r++) {
    if (String(data[r][sh.User_ID] || "").trim() === userId) {
      userRows.push(r + 1);
    }
  }
  while (userRows.length >= 10) {
    var oldestRow = userRows.shift();
    sessSheet.deleteRow(oldestRow);
    for (var j = 0; j < userRows.length; j++) userRows[j]--;
  }
  var row = buildRowFromObject_(sh, {
    Token: sessionToken,
    User_ID: userId,
    Created_At: getISTNow_()
  });
  appendPlainTextRow_(sessSheet, row);
}

function revokeDeviceSession_(ss, userId, sessionToken, revokeAll) {
  var sessSheet = ss.getSheetByName("User_Sessions");
  if (!sessSheet) return;
  var sh = getHeaderMap_(sessSheet);
  var data = sessSheet.getDataRange().getValues();
  for (var r = data.length - 1; r >= 1; r--) {
    var rowUid = String(data[r][sh.User_ID] || "").trim();
    var rowTok = String(data[r][sh.Token] || "").trim();
    if (rowUid === userId && (revokeAll || timingSafeEquals_(rowTok, sessionToken))) {
      sessSheet.deleteRow(r + 1);
    }
  }
}

function hasValidDeviceSession_(ss, userId, cleanToken) {
  var sessSheet = ss.getSheetByName("User_Sessions");
  if (!sessSheet) return false;
  var sh = getHeaderMap_(sessSheet);
  var data = sessSheet.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (String(data[r][sh.User_ID] || "").trim() === userId) {
      var stored = String(data[r][sh.Token] || "").trim();
      if (stored !== SCHEMA_CONFIG.DEFAULT_VALUE && timingSafeEquals_(stored, cleanToken)) {
        return true;
      }
    }
  }
  return false;
}

function getUserRowAndValidate_(ss, userId, sessionToken) {
  var cleanUserId = String(userId || "").trim();
  var cleanToken = String(sessionToken || "").trim();
  if (!cleanUserId || !cleanToken || cleanToken === SCHEMA_CONFIG.DEFAULT_VALUE) {
    return null;
  }

  var usersSheet = ss.getSheetByName("Users_Data");
  if (!usersSheet) return null;
  var h = getHeaderMap_(usersSheet);
  var data = usersSheet.getDataRange().getValues();

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][h.User_ID]).trim() === cleanUserId) {
      var storedToken = String(data[r][h.Session_Token] || "").trim();
      // Single-device enforcement: only the latest active primary session token is accepted.
      var matchesPrimary = storedToken !== SCHEMA_CONFIG.DEFAULT_VALUE && timingSafeEquals_(storedToken, cleanToken);
      if (matchesPrimary) {
        return {
          sheet: usersSheet,
          headerMap: h,
          rowIndex: r + 1,
          rowData: data[r]
        };
      }
      return null;
    }
  }
  return null;
}

function validateSession_(ss, userId, sessionToken) {
  return getUserRowAndValidate_(ss, userId, sessionToken) !== null;
}

function normalizeColor_(color) {
  var c = String(color || "white").trim().toLowerCase();
  return SCHEMA_CONFIG.ALLOWED_COLORS.indexOf(c) !== -1 ? c : "white";
}

function normalizePinned_(value) {
  if (value === true || value === 1) return true;
  var s = String(value || "").trim().toLowerCase();
  return s === "true" || s === "1" || s === "yes";
}

function normalizeReminderAt_(value) {
  var ms = parseReminderToISTMillis_(value);
  if (ms === null) return "";
  return new Date(ms).toISOString();
}

function appendPlainTextRow_(sheet, rowArray) {
  var targetRow = sheet.getLastRow() + 1;
  var range = sheet.getRange(targetRow, 1, 1, rowArray.length);
  range.setNumberFormat("@");
  range.setValues([rowArray]);
}

/* ============================================================================
 * 4. AUTOMATIC 30-DAY RECYCLE BIN CLEANUP
 * ========================================================================== */

function purgeExpiredTrash_(ss, userId) {
  var notesSheet = ss.getSheetByName("Notes_Data");
  var h = getHeaderMap_(notesSheet);
  var data = notesSheet.getDataRange().getValues();
  var nowMillis = new Date().getTime();
  var retentionMs = SCHEMA_CONFIG.TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  var purged = 0;

  for (var r = data.length - 1; r >= 1; r--) {
    if (
      String(data[r][h.User_ID]).trim() === userId &&
      String(data[r][h.Status]).trim() === "Trashed"
    ) {
      var trashedMillis = parseISTToMillis_(data[r][h.Trashed_At]);
      if (trashedMillis !== null && (nowMillis - trashedMillis) >= retentionMs) {
        var expiredNoteId = String(data[r][h.Note_ID] || "").trim();
        var expiredAttachments = h.Attachments !== undefined ? data[r][h.Attachments] : "";
        cleanupNoteMediaFiles_(expiredAttachments);
        notesSheet.deleteRow(r + 1);
        if (expiredNoteId) {
          cleanupSharesForNote_(ss, expiredNoteId, userId);
        }
        purged++;
      }
    }
  }
  return purged;
}

/* ============================================================================
 * 5. AUTHENTICATION & USER PREFERENCES HANDLERS
 * ========================================================================== */

function normalizeUsername_(raw) {
  return String(raw || "").trim().replace(/^@+/, "").toLowerCase();
}

function isValidUsername_(username) {
  return /^[a-z0-9._-]{3,30}$/.test(String(username || ""));
}

function matchesUserIdentifier_(row, h, identifier) {
  var clean = String(identifier || "").trim().toLowerCase();
  if (!clean) return false;
  var cleanHandle = normalizeUsername_(clean);
  var rowEmail = String(row[h.Email] || "").trim().toLowerCase();
  var rowUsername = h.Username !== undefined ? cleanSheetString_(row[h.Username]).toLowerCase() : "";
  if (rowEmail && rowEmail === clean) return true;
  if (rowUsername && (rowUsername === clean || rowUsername === cleanHandle)) return true;
  return false;
}

function handleSignup_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var fullName = String(params.fullName || "").trim();
  var email = String(params.email || "").trim().toLowerCase();
  var username = normalizeUsername_(params.username);
  var password = String(params.password || "");
  var pin = String(params.pin || "").trim();
  var theme = normalizeTheme_(params.theme);

  if (fullName.length < 2) {
    return jsonResponse_({ success: false, message: "Full name must be at least 2 characters." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonResponse_({ success: false, message: "Please enter a valid email address." });
  }
  if (!username) {
    return jsonResponse_({ success: false, message: "Username is required." });
  }
  if (!isValidUsername_(username)) {
    return jsonResponse_({
      success: false,
      message: "Username must be 3-30 characters and contain only letters, numbers, dots, underscores, or hyphens."
    });
  }
  if (password.length < 6) {
    return jsonResponse_({ success: false, message: "Password must be at least 6 characters." });
  }
  if (!/^\d{4}$/.test(pin)) {
    return jsonResponse_({ success: false, message: "Security PIN must be exactly 4 digits." });
  }

  var usersSheet = ss.getSheetByName("Users_Data");
  var h = getHeaderMap_(usersSheet);
  var data = usersSheet.getDataRange().getValues();

  for (var r = 1; r < data.length; r++) {
    var existingEmail = String(data[r][h.Email] || "").trim().toLowerCase();
    var existingUsername = h.Username !== undefined ? cleanSheetString_(data[r][h.Username]).toLowerCase() : "";
    if (existingEmail === email || existingUsername === email) {
      return jsonResponse_({ success: false, message: "An account with this email already exists." });
    }
    if (existingUsername === username || existingEmail === username) {
      return jsonResponse_({ success: false, message: "This username is already taken. Please choose another." });
    }
  }

  var userId = "USR_" + Utilities.getUuid().replace(/-/g, "").substring(0, 12);
  var sessionToken = Utilities.getUuid();
  var createdAt = getISTNow_();

  var newRow = buildRowFromObject_(h, {
    User_ID: userId,
    Full_Name: fullName,
    Email: email,
    Username: username,
    Password_Hash: hashSecretV2_(password),
    PIN_Hash: hashSecretV2_(pin),
    Session_Token: sessionToken,
    Created_At: createdAt,
    Theme: theme,
    Avatar_URL: ""
  });

  appendPlainTextRow_(usersSheet, newRow);
  registerDeviceSession_(ss, userId, sessionToken);

  return jsonResponse_({
    success: true,
    message: "Account created successfully.",
    data: {
      userId: userId,
      fullName: fullName,
      email: email,
      username: username,
      sessionToken: sessionToken,
      theme: theme,
      avatarUrl: ""
    }
  });
}

function handleLogin_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var email = String(params.email || "").trim().toLowerCase();
  var password = String(params.password || "");

  if (!email || !password) {
    return jsonResponse_({ success: false, message: "Email/Username and Password are required." });
  }

  var rl = checkAuthRateLimit_("login", email);
  if (rl.blocked) {
    return jsonResponse_({
      success: false,
      code: "RATE_LIMITED",
      message: "Too many failed attempts. Please wait 15 minutes and try again."
    });
  }

  var usersSheet = ss.getSheetByName("Users_Data");
  var h = getHeaderMap_(usersSheet);
  var data = usersSheet.getDataRange().getValues();

  for (var r = 1; r < data.length; r++) {
    if (matchesUserIdentifier_(data[r], h, email)) {
      var storedHash = String(data[r][h.Password_Hash] || "").trim();
      var pwCheck = verifySecret_(storedHash, password);
      if (!pwCheck.ok) {
        recordAuthFailure_("login", email);
        return jsonResponse_({ success: false, message: "Invalid email/username or password." });
      }

      clearAuthFailures_("login", email);
      if (pwCheck.needsUpgrade) {
        usersSheet.getRange(r + 1, h.Password_Hash + 1).setNumberFormat("@").setValue(hashSecretV2_(password));
      }

      var userId = String(data[r][h.User_ID]).trim();
      var fullName = String(data[r][h.Full_Name]).trim();
      var accountEmail = String(data[r][h.Email] || "").trim().toLowerCase();
      var accountUsername = h.Username !== undefined ? cleanSheetString_(data[r][h.Username]).toLowerCase() : "";
      var theme = h.Theme !== undefined ? normalizeTheme_(data[r][h.Theme]) : "dark";
      var avatarUrl = h.Avatar_URL !== undefined ? getSafeAvatarUrl_(data[r][h.Avatar_URL]) : "";
      var sessionToken = Utilities.getUuid();

      usersSheet.getRange(r + 1, h.Session_Token + 1).setNumberFormat("@").setValue(sessionToken);
      revokeDeviceSession_(ss, userId, "", true);
      registerDeviceSession_(ss, userId, sessionToken);

      var purgedCount = purgeExpiredTrash_(ss, userId);

      return jsonResponse_({
        success: true,
        message: "Signed in successfully.",
        purgedCount: purgedCount,
        data: {
          userId: userId,
          fullName: fullName,
          email: accountEmail,
          username: accountUsername,
          sessionToken: sessionToken,
          theme: theme,
          avatarUrl: avatarUrl
        }
      });
    }
  }

  recordAuthFailure_("login", email);
  return jsonResponse_({ success: false, message: "Invalid email/username or password." });
}

function handleSetTheme_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var theme = normalizeTheme_(params.theme);

  var auth = getUserRowAndValidate_(ss, userId, sessionToken);
  if (!auth) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }

  if (auth.headerMap.Theme === undefined) {
    return jsonResponse_({ success: false, message: "Theme column missing." });
  }

  auth.sheet
    .getRange(auth.rowIndex, auth.headerMap.Theme + 1)
    .setNumberFormat("@")
    .setValue(theme);

  return jsonResponse_({
    success: true,
    message: "Theme preference saved.",
    data: { theme: theme }
  });
}

function handleUpdateProfile_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var fullName = String(params.fullName || "").trim();
  var email = String(params.email || "").trim().toLowerCase();

  var auth = getUserRowAndValidate_(ss, userId, sessionToken);
  if (!auth) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }
  if (fullName.length < 2) {
    return jsonResponse_({ success: false, message: "Full name must be at least 2 characters." });
  }
  if (email.length < 3) {
    return jsonResponse_({ success: false, message: "Please enter a valid email or username." });
  }

  var usersSheet = auth.sheet;
  var h = auth.headerMap;
  var oldEmail = String(auth.rowData[h.Email] || "").trim().toLowerCase();
  var currentUsername = h.Username !== undefined ? cleanSheetString_(auth.rowData[h.Username]).toLowerCase() : "";
  var nextUsername = params.username !== undefined ? normalizeUsername_(params.username) : currentUsername;
  if (params.username !== undefined && (!nextUsername || !isValidUsername_(nextUsername))) {
    return jsonResponse_({
      success: false,
      message: "Username must be 3-30 characters and contain only letters, numbers, dots, underscores, or hyphens."
    });
  }
  var data = usersSheet.getDataRange().getValues();

  for (var r = 1; r < data.length; r++) {
    if (r + 1 === auth.rowIndex) continue;
    var rowEmail = String(data[r][h.Email] || "").trim().toLowerCase();
    var rowUsername = h.Username !== undefined ? cleanSheetString_(data[r][h.Username]).toLowerCase() : "";
    if (rowEmail === email || rowUsername === email) {
      return jsonResponse_({ success: false, message: "An account with this email already exists." });
    }
    if (nextUsername && (rowUsername === nextUsername || rowEmail === nextUsername)) {
      return jsonResponse_({ success: false, message: "This username is already taken. Please choose another." });
    }
  }

  usersSheet.getRange(auth.rowIndex, h.Full_Name + 1).setNumberFormat("@").setValue(fullName);
  usersSheet.getRange(auth.rowIndex, h.Email + 1).setNumberFormat("@").setValue(email);
  if (params.username !== undefined && h.Username !== undefined) {
    usersSheet.getRange(auth.rowIndex, h.Username + 1).setNumberFormat("@").setValue(nextUsername);
  }

  // Keep share ownership metadata synced when display name or email/username changes
  var sharesSheet = ss.getSheetByName("Shared_Notes");
  if (sharesSheet && sharesSheet.getLastRow() > 1) {
    var sh = getHeaderMap_(sharesSheet);
    var shareRows = sharesSheet.getDataRange().getValues();
    for (var s = 1; s < shareRows.length; s++) {
      if (String(shareRows[s][sh.Owner_ID] || "").trim() === userId) {
        if (sh.Owner_Name !== undefined) {
          sharesSheet.getRange(s + 1, sh.Owner_Name + 1).setNumberFormat("@").setValue(fullName);
        }
        if (sh.Owner_Email !== undefined) {
          sharesSheet.getRange(s + 1, sh.Owner_Email + 1).setNumberFormat("@").setValue(email);
        }
      }
    }
  }

  // Update collaborator records referencing the old email/username
  if (oldEmail && oldEmail !== email) {
    var collabSheet = ss.getSheetByName("Note_Collaborators");
    if (collabSheet && collabSheet.getLastRow() > 1) {
      var ch = getHeaderMap_(collabSheet);
      var collabRows = collabSheet.getDataRange().getValues();
      for (var c = 1; c < collabRows.length; c++) {
        if (String(collabRows[c][ch.Collaborator_Email] || "").trim().toLowerCase() === oldEmail) {
          collabSheet.getRange(c + 1, ch.Collaborator_Email + 1).setNumberFormat("@").setValue(email);
        }
      }
    }
  }

  return jsonResponse_({
    success: true,
    message: "Profile updated successfully.",
    data: {
      userId: userId,
      fullName: fullName,
      email: email,
      username: nextUsername
    }
  });
}

function handleUpdatePin_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var currentPassword = String(params.currentPassword || "");
  var newPin = String(params.newPin || "").trim();

  var auth = getUserRowAndValidate_(ss, userId, sessionToken);
  if (!auth) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }
  if (!currentPassword) {
    return jsonResponse_({ success: false, message: "Current password is required." });
  }
  if (!/^\d{4}$/.test(newPin)) {
    return jsonResponse_({ success: false, message: "New recovery PIN must be exactly 4 digits." });
  }

  var rlPin = checkAuthRateLimit_("update_pin", userId);
  if (rlPin.blocked) {
    return jsonResponse_({
      success: false,
      code: "RATE_LIMITED",
      message: "Too many failed attempts. Please wait 15 minutes and try again."
    });
  }

  var h = auth.headerMap;
  var storedPassHash = String(auth.rowData[h.Password_Hash] || "").trim();
  var pwCheck = verifySecret_(storedPassHash, currentPassword);
  if (!pwCheck.ok) {
    recordAuthFailure_("update_pin", userId);
    return jsonResponse_({ success: false, message: "Current password is incorrect." });
  }

  clearAuthFailures_("update_pin", userId);
  if (pwCheck.needsUpgrade) {
    auth.sheet
      .getRange(auth.rowIndex, h.Password_Hash + 1)
      .setNumberFormat("@")
      .setValue(hashSecretV2_(currentPassword));
  }

  auth.sheet
    .getRange(auth.rowIndex, h.PIN_Hash + 1)
    .setNumberFormat("@")
    .setValue(hashSecretV2_(newPin));

  return jsonResponse_({
    success: true,
    message: "Recovery PIN updated successfully."
  });
}

function handleUpdatePassword_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var newPassword = String(params.newPassword || "");

  var auth = getUserRowAndValidate_(ss, userId, sessionToken);
  if (!auth) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }
  if (newPassword.length < 6) {
    return jsonResponse_({ success: false, message: "New password must be at least 6 characters." });
  }

  var h = auth.headerMap;
  auth.sheet
    .getRange(auth.rowIndex, h.Password_Hash + 1)
    .setNumberFormat("@")
    .setValue(hashSecretV2_(newPassword));
  auth.sheet
    .getRange(auth.rowIndex, h.Session_Token + 1)
    .setNumberFormat("@")
    .setValue(SCHEMA_CONFIG.DEFAULT_VALUE);
  revokeDeviceSession_(ss, userId, "", true);
  var userEmail = h.Email !== undefined ? String(auth.rowData[h.Email] || "").trim().toLowerCase() : "";
  if (userEmail) {
    clearAuthFailures_("login", userEmail);
  }
  if (typeof SpreadsheetApp.flush === "function") {
    SpreadsheetApp.flush();
  }

  return jsonResponse_({
    success: true,
    message: "Password updated successfully. Please sign in with your new password."
  });
}

function handleResetPassword_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var email = String(params.email || "").trim().toLowerCase();
  var pin = String(params.pin || "").trim();
  var newPassword = String(params.newPassword || "");

  if (!email) {
    return jsonResponse_({ success: false, message: "Email or username is required." });
  }
  if (!/^\d{4}$/.test(pin)) {
    return jsonResponse_({ success: false, message: "Enter your 4-digit Security PIN." });
  }
  if (newPassword.length < 6) {
    return jsonResponse_({ success: false, message: "New password must be at least 6 characters." });
  }

  var rlReset = checkAuthRateLimit_("reset_password", email);
  if (rlReset.blocked) {
    return jsonResponse_({
      success: false,
      code: "RATE_LIMITED",
      message: "Too many failed attempts. Please wait 15 minutes and try again."
    });
  }

  var usersSheet = ss.getSheetByName("Users_Data");
  var h = getHeaderMap_(usersSheet);
  var data = usersSheet.getDataRange().getValues();

  for (var r = 1; r < data.length; r++) {
    if (matchesUserIdentifier_(data[r], h, email)) {
      var storedPinHash = String(data[r][h.PIN_Hash] || "").trim();
      var pinCheck = verifySecret_(storedPinHash, pin);
      if (!pinCheck.ok) {
        recordAuthFailure_("reset_password", email);
        return jsonResponse_({ success: false, message: "Email/username or Security PIN does not match." });
      }

      clearAuthFailures_("reset_password", email);
      var resetUid = String(data[r][h.User_ID]).trim();
      usersSheet.getRange(r + 1, h.Password_Hash + 1).setNumberFormat("@").setValue(hashSecretV2_(newPassword));
      if (pinCheck.needsUpgrade) {
        usersSheet.getRange(r + 1, h.PIN_Hash + 1).setNumberFormat("@").setValue(hashSecretV2_(pin));
      }
      usersSheet.getRange(r + 1, h.Session_Token + 1).setNumberFormat("@").setValue(SCHEMA_CONFIG.DEFAULT_VALUE);
      revokeDeviceSession_(ss, resetUid, "", true);

      return jsonResponse_({
        success: true,
        message: "Password updated successfully. Please sign in with your new password."
      });
    }
  }

  recordAuthFailure_("reset_password", email);
  return jsonResponse_({ success: false, message: "Email/username or Security PIN does not match." });
}

function handleCheckSession_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();

  var auth = getUserRowAndValidate_(ss, userId, sessionToken);
  if (!auth) {
    return jsonResponse_({
      success: false,
      code: "SESSION_REPLACED",
      message: "Unauthorized: Your account was signed in on another device."
    });
  }

  var h = auth.headerMap;
  return jsonResponse_({
    success: true,
    data: {
      valid: true,
      userId: String(auth.rowData[h.User_ID] || "").trim(),
      fullName: String(auth.rowData[h.Full_Name] || "").trim(),
      email: String(auth.rowData[h.Email] || "").trim().toLowerCase(),
      username: h.Username !== undefined ? cleanSheetString_(auth.rowData[h.Username]).toLowerCase() : "",
      theme: h.Theme !== undefined ? normalizeTheme_(auth.rowData[h.Theme]) : "dark",
      avatarUrl: h.Avatar_URL !== undefined ? getSafeAvatarUrl_(auth.rowData[h.Avatar_URL]) : ""
    }
  });
}

function getSafeAvatarUrl_(raw) {
  var s = cleanSheetString_(raw);
  if (!s || s.toUpperCase() === SCHEMA_CONFIG.DEFAULT_VALUE) return "";
  if (/^https:\/\/[^\s]+$/i.test(s) && s.length <= 512) return s;
  return "";
}

function normalizeMediaKind_(rawKind, mimeType) {
  var k = String(rawKind || "").trim().toLowerCase();
  var m = String(mimeType || "").trim().toLowerCase();
  if (k === "avatar") return "avatar";
  if (k === "audio" || m.indexOf("audio/") === 0) return "audio";
  if (k === "drawing") return "drawing";
  return "image";
}

function buildPermanentDriveUrl_(fileId, kind) {
  var cleanId = String(fileId || "").trim();
  if (!cleanId) return "";
  if (String(kind || "").toLowerCase() === "audio") {
    return "https://drive.google.com/uc?export=download&id=" + encodeURIComponent(cleanId);
  }
  return "https://lh3.googleusercontent.com/d/" + encodeURIComponent(cleanId);
}

function sanitizeMediaDisplayName_(rawName, kind) {
  var fallback = kind === "audio" ? "voice-note.webm" : kind === "drawing" ? "drawing.jpg" : "photo.jpg";
  var cleaned = String(rawName || "")
    .replace(/\|\|/g, " ")
    .replace(/::/g, " ")
    .replace(/[\r\n\t\x00-\x1f<>:"/\\|?*]+/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

function getAllowedAudioMimeExtension_(mime) {
  var map = {
    "audio/webm": ".webm",
    "audio/mp4": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/m4a": ".m4a",
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
    "audio/ogg": ".ogg",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/aac": ".aac"
  };
  return map[mime] || "";
}

function getAllowedImageMimeExtension_(mime) {
  if (mime === "image/png") return ".png";
  if (mime === "image/webp") return ".webp";
  if (mime === "image/gif") return ".gif";
  if (mime === "image/jpeg" || mime === "image/jpg") return ".jpg";
  return "";
}

function sanitizeImageUploadName_(name, kind, extOverride) {
  var prefix = kind === "avatar" ? "avatar" : kind === "audio" ? "voice" : kind === "drawing" ? "drawing" : "photo";
  var ext = extOverride || (kind === "audio" ? ".webm" : ".jpg");
  var raw = String(name || "").trim();
  raw = raw.replace(/[\r\n\t\\/:*?"<>|]+/g, "_").replace(/\s+/g, "_");
  raw = raw.replace(/\.[A-Za-z0-9]{1,8}$/, "");
  raw = raw.replace(/[^A-Za-z0-9._-]+/g, "").slice(0, 60);
  var stamp = new Date().getTime().toString(36);
  var rand = Utilities.getUuid().replace(/-/g, "").substring(0, 6);
  return (raw || prefix) + "_" + stamp + "_" + rand + ext;
}

function extractDriveFileIdFromAny_(raw) {
  var s = String(raw || "").trim();
  if (!s) return "";
  if (/^[A-Za-z0-9_-]{5,128}$/.test(s)) return s;
  return extractDriveFileIdFromUrl_(s);
}

function parseNoteAttachments_(raw) {
  if (Array.isArray(raw)) {
    var seenArr = {};
    var outArr = [];
    for (var i = 0; i < raw.length; i++) {
      var item = raw[i];
      if (!item || typeof item !== "object") continue;
      var idFromObj = extractDriveFileIdFromAny_(item.fileId || item.driveFileId || item.url || item.webViewLink || "");
      if (!idFromObj || seenArr[idFromObj]) continue;
      seenArr[idFromObj] = true;
      var objMime = String(item.mimeType || "").trim().toLowerCase();
      var objKind = normalizeMediaKind_(item.kind || "", objMime);
      if (objKind === "avatar") objKind = "image";
      var objUrl = buildPermanentDriveUrl_(idFromObj, objKind);
      outArr.push({
        id: (objKind === "audio" ? "aud_" : "att_") + idFromObj,
        fileId: idFromObj,
        driveFileId: idFromObj,
        kind: objKind,
        name: sanitizeMediaDisplayName_(item.name, objKind),
        mimeType: objMime || (objKind === "audio" ? "audio/webm" : "image/jpeg"),
        url: objUrl,
        webViewLink: objUrl
      });
    }
    return outArr;
  }

  var str = cleanSheetString_(raw);
  if (!str || str.toUpperCase() === SCHEMA_CONFIG.DEFAULT_VALUE) return [];
  var parts = str.split("||");
  var seen = {};
  var out = [];
  for (var p = 0; p < parts.length; p++) {
    var token = String(parts[p] || "").trim();
    if (!token) continue;
    if (token.indexOf("::") !== -1) {
      var fields = token.split("::");
      var kind = normalizeMediaKind_(fields[0], fields[2]);
      if (kind === "avatar") kind = "image";
      var fileId = extractDriveFileIdFromAny_(fields[1]);
      if (!fileId || seen[fileId]) continue;
      seen[fileId] = true;
      var mimeType = String(fields[2] || "").trim().toLowerCase() || (kind === "audio" ? "audio/webm" : "image/jpeg");
      var safeName = sanitizeMediaDisplayName_(fields.slice(3).join(" "), kind);
      var url = buildPermanentDriveUrl_(fileId, kind);
      out.push({
        id: (kind === "audio" ? "aud_" : "att_") + fileId,
        fileId: fileId,
        driveFileId: fileId,
        kind: kind,
        name: safeName,
        mimeType: mimeType,
        url: url,
        webViewLink: url
      });
    } else {
      var legacyId = extractDriveFileIdFromAny_(token);
      if (!legacyId || seen[legacyId]) continue;
      seen[legacyId] = true;
      var legacyKind = /export=download/i.test(token) ? "audio" : "image";
      var legacyUrl = buildPermanentDriveUrl_(legacyId, legacyKind);
      out.push({
        id: (legacyKind === "audio" ? "aud_" : "att_") + legacyId,
        fileId: legacyId,
        driveFileId: legacyId,
        kind: legacyKind,
        name: sanitizeMediaDisplayName_("", legacyKind),
        mimeType: legacyKind === "audio" ? "audio/webm" : "image/jpeg",
        url: legacyUrl,
        webViewLink: legacyUrl
      });
    }
  }
  return out;
}

function serializeNoteAttachments_(input) {
  var list = [];
  if (Array.isArray(input)) {
    list = parseNoteAttachments_(input);
  } else if (typeof input === "string") {
    var trimmed = input.trim();
    if (!trimmed || trimmed.toUpperCase() === SCHEMA_CONFIG.DEFAULT_VALUE) {
      return "";
    }
    if (trimmed.charAt(0) === "[") {
      try {
        var parsedJson = JSON.parse(trimmed);
        list = parseNoteAttachments_(parsedJson);
      } catch (_err) {
        list = [];
      }
    } else {
      list = parseNoteAttachments_(trimmed);
    }
  }
  if (!list.length) return "";
  var records = [];
  for (var i = 0; i < list.length; i++) {
    var att = list[i];
    if (!att || !att.fileId) continue;
    var safeMime = String(att.mimeType || "").replace(/\|\||::|[\r\n\t]/g, "").trim() || (att.kind === "audio" ? "audio/webm" : "image/jpeg");
    records.push([att.kind, att.fileId, safeMime, sanitizeMediaDisplayName_(att.name, att.kind)].join("::"));
  }
  return records.join("||");
}

function cleanupNoteMediaFiles_(rawAttachments) {
  var items = parseNoteAttachments_(rawAttachments);
  var deletedCount = 0;
  for (var i = 0; i < items.length; i++) {
    if (items[i] && items[i].fileId) {
      var res = deleteDriveFilePermanently_(items[i].fileId);
      if (res && res.deleted) deletedCount++;
    }
  }
  return deletedCount;
}

function handleUploadImage_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();

  var auth = getUserRowAndValidate_(ss, userId, sessionToken);
  if (!auth) {
    return jsonResponse_({
      success: false,
      code: "UNAUTHORIZED",
      message: "Please sign in again to continue."
    });
  }

  var rawInput = String(params.mediaData || params.imageData || params.audioData || "").trim();
  var requestedKind = String(params.kind || "note").trim().toLowerCase();
  if (!rawInput) {
    return jsonResponse_({
      success: false,
      message: requestedKind === "audio" ? "Please record or select a valid audio file." : "Please select a valid image file."
    });
  }

  var base64Payload = rawInput;
  var detectedMime = "";
  var dataUriMatch = rawInput.match(/^data:([^;,]+)(?:;[^;,=]+=[^;,]+)*;base64,([\s\S]+)$/i);
  if (dataUriMatch) {
    detectedMime = String(dataUriMatch[1] || "").trim().toLowerCase();
    base64Payload = dataUriMatch[2];
  } else if (/^data:/i.test(rawInput)) {
    return jsonResponse_({
      success: false,
      message: requestedKind === "audio" ? "Please record or select a valid audio file." : "Please select a valid image file."
    });
  }

  var kind = normalizeMediaKind_(requestedKind, detectedMime || params.mimeType || "");
  var targetMime = "";
  var targetExt = "";
  var maxBytes = SCHEMA_CONFIG.MAX_IMAGE_UPLOAD_BYTES;

  if (kind === "audio") {
    var audioMime = detectedMime || String(params.mimeType || "audio/webm").trim().toLowerCase();
    // Strip codec parameters like "audio/webm;codecs=opus"
    audioMime = audioMime.split(";")[0].trim();
    targetExt = getAllowedAudioMimeExtension_(audioMime);
    if (!targetExt) {
      return jsonResponse_({
        success: false,
        message: "Please record or select a valid audio file."
      });
    }
    targetMime = audioMime;
    maxBytes = SCHEMA_CONFIG.MAX_MEDIA_UPLOAD_BYTES;
  } else {
    if (detectedMime && !getAllowedImageMimeExtension_(detectedMime)) {
      return jsonResponse_({
        success: false,
        message: "Please select a valid image file."
      });
    }
    // Preserve PNG for drawings; normalize uploaded photos/avatars to JPEG for compact storage
    if (kind === "drawing" && detectedMime === "image/png") {
      targetMime = "image/png";
      targetExt = ".png";
    } else {
      targetMime = "image/jpeg";
      targetExt = ".jpg";
    }
  }

  base64Payload = base64Payload.replace(/\s+/g, "");
  if (!base64Payload || !/^[A-Za-z0-9+/=]+$/.test(base64Payload)) {
    return jsonResponse_({
      success: false,
      message: kind === "audio" ? "Please record or select a valid audio file." : "Please select a valid image file."
    });
  }

  var estimatedBytes = Math.floor((base64Payload.length * 3) / 4);
  if (estimatedBytes <= 0 || estimatedBytes > maxBytes) {
    return jsonResponse_({
      success: false,
      message: kind === "audio"
        ? "Recording is too large. Please record a shorter clip."
        : "Image is too large. Please choose a smaller photo."
    });
  }

  var safeName = sanitizeImageUploadName_(params.fileName, kind, targetExt);

  try {
    var bytes = Utilities.base64Decode(base64Payload);
    if (!bytes || bytes.length === 0 || bytes.length > maxBytes) {
      return jsonResponse_({
        success: false,
        message: kind === "audio"
          ? "Recording is too large. Please record a shorter clip."
          : "Image is too large. Please choose a smaller photo."
      });
    }

    var blob = Utilities.newBlob(bytes, targetMime, safeName);
    var folder = DriveApp.getFolderById(SCHEMA_CONFIG.IMAGE_UPLOAD_FOLDER_ID);
    var file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    try {
      if (typeof file.setDescription === "function") {
        file.setDescription("sheetkeep_owner:" + userId);
      }
    } catch (_descErr) {
      // Optional ownership tag for unsaved TEMP_ uploads
    }

    var fileId = String(file.getId() || "").trim();
    if (!fileId) {
      throw new Error("Missing uploaded file ID");
    }

    var directUrl = buildPermanentDriveUrl_(fileId, kind);

    if (kind === "avatar" && auth.headerMap.Avatar_URL !== undefined) {
      auth.sheet
        .getRange(auth.rowIndex, auth.headerMap.Avatar_URL + 1)
        .setNumberFormat("@")
        .setValue(directUrl);
    }

    var updatedNoteAttachments;
    var noteId = String(params.noteId || "").trim();
    if (kind !== "avatar" && noteId && noteId.indexOf("TEMP_") !== 0) {
      var notesSheet = ss.getSheetByName("Notes_Data");
      if (notesSheet) {
        var nh = getHeaderMap_(notesSheet);
        if (nh.Note_ID !== undefined && nh.User_ID !== undefined && nh.Attachments !== undefined) {
          var nData = notesSheet.getDataRange().getValues();
          for (var r = 1; r < nData.length; r++) {
            if (String(nData[r][nh.Note_ID]).trim() === noteId) {
              if (String(nData[r][nh.User_ID]).trim() === userId) {
                var existingAtts = parseNoteAttachments_(nData[r][nh.Attachments]);
                existingAtts.push({
                  id: (kind === "audio" ? "aud_" : "att_") + fileId,
                  fileId: fileId,
                  driveFileId: fileId,
                  kind: kind,
                  name: sanitizeMediaDisplayName_(safeName, kind),
                  mimeType: targetMime,
                  url: directUrl,
                  webViewLink: directUrl
                });
                var serialized = serializeNoteAttachments_(existingAtts);
                notesSheet.getRange(r + 1, nh.Attachments + 1).setNumberFormat("@").setValue(serialized || SCHEMA_CONFIG.DEFAULT_VALUE);
                if (nh.Updated_At !== undefined) {
                  notesSheet.getRange(r + 1, nh.Updated_At + 1).setNumberFormat("@").setValue(getISTNow_());
                }
                if (typeof SpreadsheetApp.flush === "function") {
                  SpreadsheetApp.flush();
                }
                updatedNoteAttachments = parseNoteAttachments_(serialized);
              }
              break;
            }
          }
        }
      }
    }

    return jsonResponse_({
      success: true,
      message: "Saved successfully!",
      data: {
        fileId: fileId,
        driveFileId: fileId,
        kind: kind,
        url: directUrl,
        viewUrl: directUrl,
        name: safeName,
        mimeType: targetMime,
        sizeBytes: bytes.length,
        avatarUrl: kind === "avatar" ? directUrl : undefined,
        attachments: updatedNoteAttachments
      }
    });
  } catch (err) {
    Logger.log("handleUploadImage_ error: " + (err && err.message ? err.message : String(err)));
    return jsonResponse_({
      success: false,
      message: "Something went wrong. Please try again."
    });
  }
}

function handleDeleteMedia_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var noteId = String(params.noteId || "").trim();
  var fileId = extractDriveFileIdFromAny_(params.fileId || params.driveFileId || params.fileUrl || "");

  if (!validateSession_(ss, userId, sessionToken)) {
    return jsonResponse_({
      success: false,
      code: "UNAUTHORIZED",
      message: "Please sign in again to continue."
    });
  }

  if (!fileId) {
    return jsonResponse_({
      success: false,
      message: "Invalid attachment reference."
    });
  }

  if (noteId && noteId.indexOf("TEMP_") !== 0) {
    var notesSheet = ss.getSheetByName("Notes_Data");
    var nh = getHeaderMap_(notesSheet);
    var nData = notesSheet.getDataRange().getValues();

    for (var r = 1; r < nData.length; r++) {
      if (String(nData[r][nh.Note_ID]).trim() === noteId) {
        if (String(nData[r][nh.User_ID]).trim() !== userId) {
          return jsonResponse_({
            success: false,
            code: "FORBIDDEN",
            message: "Forbidden: Access denied."
          });
        }

        var existingAtts = nh.Attachments !== undefined ? parseNoteAttachments_(nData[r][nh.Attachments]) : [];
        var ownsFile = false;
        var remainingAtts = [];
        for (var i = 0; i < existingAtts.length; i++) {
          if (existingAtts[i].fileId === fileId) {
            ownsFile = true;
          } else {
            remainingAtts.push(existingAtts[i]);
          }
        }

        if (!ownsFile) {
          return jsonResponse_({
            success: false,
            code: "FORBIDDEN",
            message: "Attachment not found on this note."
          });
        }

        var delRes = deleteDriveFilePermanently_(fileId);
        var serialized = serializeNoteAttachments_(remainingAtts);
        if (nh.Attachments !== undefined) {
          notesSheet
            .getRange(r + 1, nh.Attachments + 1)
            .setNumberFormat("@")
            .setValue(serialized || SCHEMA_CONFIG.DEFAULT_VALUE);
        }
        if (nh.Updated_At !== undefined) {
          notesSheet.getRange(r + 1, nh.Updated_At + 1).setNumberFormat("@").setValue(getISTNow_());
        }
        if (typeof SpreadsheetApp.flush === "function") {
          SpreadsheetApp.flush();
        }

        return jsonResponse_({
          success: true,
          message: "Attachment deleted permanently.",
          data: {
            fileId: fileId,
            fileDeleted: Boolean(delRes && delRes.deleted),
            deleteMethod: delRes && delRes.method ? delRes.method : "none",
            Attachments: remainingAtts,
            attachments: remainingAtts
          }
        });
      }
    }

    return jsonResponse_({
      success: false,
      message: "Note not found."
    });
  }

  // Unsaved TEMP_ note attachment: verify Drive ownership tag before deleting
  var ownerMatched = false;
  try {
    if (typeof DriveApp !== "undefined" && typeof DriveApp.getFileById === "function") {
      var tempFile = DriveApp.getFileById(fileId);
      if (tempFile && typeof tempFile.getDescription === "function") {
        ownerMatched = String(tempFile.getDescription() || "").trim() === "sheetkeep_owner:" + userId;
      }
    }
  } catch (_tempErr) {
    ownerMatched = false;
  }

  if (!ownerMatched) {
    return jsonResponse_({
      success: false,
      code: "FORBIDDEN",
      message: "Forbidden: Access denied."
    });
  }

  var tempDel = deleteDriveFilePermanently_(fileId);
  return jsonResponse_({
    success: true,
    message: "Attachment deleted permanently.",
    data: {
      fileId: fileId,
      fileDeleted: Boolean(tempDel && tempDel.deleted),
      deleteMethod: tempDel && tempDel.method ? tempDel.method : "none",
      Attachments: [],
      attachments: []
    }
  });
}

function extractDriveFileIdFromUrl_(rawUrl) {
  var str = String(rawUrl || "").trim();
  if (!str) return "";
  // Only extract IDs from known Google Drive / Googleusercontent hosts
  if (!/^https:\/\/(drive\.google\.com|docs\.google\.com|lh3\.googleusercontent\.com)\//i.test(str)) {
    return "";
  }
  var id = "";
  var queryMatch = str.match(/[?&]id=([A-Za-z0-9_-]{5,})/);
  if (queryMatch && queryMatch[1]) {
    id = queryMatch[1];
  } else {
    var pathMatch = str.match(/\/(?:file\/)?d\/([A-Za-z0-9_-]{5,})/);
    if (pathMatch && pathMatch[1]) {
      id = pathMatch[1];
    }
  }
  return id;
}

function deleteDriveFilePermanently_(fileId) {
  var cleanId = String(fileId || "").trim();
  if (!cleanId) return { deleted: false, method: "none" };

  // 1. Prefer permanent deletion via Advanced Drive Service (bypasses Drive Trash)
  try {
    if (typeof Drive !== "undefined" && Drive && Drive.Files && typeof Drive.Files.remove === "function") {
      Drive.Files.remove(cleanId);
      return { deleted: true, method: "permanent_service" };
    }
  } catch (err) {
    Logger.log("deleteDriveFilePermanently_ Drive.Files.remove error: " + (err && err.message ? err.message : String(err)));
  }

  // 2. Fallback: Drive REST v3 permanent delete using ScriptApp OAuth token
  try {
    if (typeof ScriptApp !== "undefined" && typeof ScriptApp.getOAuthToken === "function" && typeof UrlFetchApp !== "undefined") {
      var token = ScriptApp.getOAuthToken();
      if (token) {
        var delResp = UrlFetchApp.fetch(
          "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(cleanId) + "?supportsAllDrives=true",
          {
            method: "delete",
            headers: { Authorization: "Bearer " + token },
            muteHttpExceptions: true
          }
        );
        var code = delResp && typeof delResp.getResponseCode === "function" ? delResp.getResponseCode() : 0;
        if (code === 200 || code === 204 || code === 404) {
          return { deleted: true, method: "permanent_rest" };
        }
      }
    }
  } catch (err) {
    Logger.log("deleteDriveFilePermanently_ REST delete error: " + (err && err.message ? err.message : String(err)));
  }

  // 3. Final fallback: standard DriveApp move-to-trash (works without enabling Advanced Drive API)
  try {
    if (typeof DriveApp !== "undefined" && typeof DriveApp.getFileById === "function") {
      var file = DriveApp.getFileById(cleanId);
      if (file && typeof file.setTrashed === "function") {
        file.setTrashed(true);
        return { deleted: true, method: "trashed" };
      }
    }
  } catch (err) {
    Logger.log("deleteDriveFilePermanently_ setTrashed error: " + (err && err.message ? err.message : String(err)));
  }

  return { deleted: false, method: "failed" };
}

function handleRemoveAvatar_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();

  var auth = getUserRowAndValidate_(ss, userId, sessionToken);
  if (!auth) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }

  var fileDeleted = false;
  if (auth.headerMap.Avatar_URL !== undefined) {
    var avatarRange = auth.sheet.getRange(auth.rowIndex, auth.headerMap.Avatar_URL + 1);
    var currentAvatarUrl = String(avatarRange.getValue() || "").trim();
    var fileId = extractDriveFileIdFromUrl_(currentAvatarUrl);
    if (fileId) {
      var delResult = deleteDriveFilePermanently_(fileId);
      fileDeleted = Boolean(delResult && delResult.deleted);
    }
    avatarRange.setNumberFormat("@").setValue("");
  }

  return jsonResponse_({
    success: true,
    message: "Profile photo removed.",
    data: {
      avatarUrl: "",
      fileDeleted: fileDeleted
    }
  });
}

function handleLogout_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();

  var auth = getUserRowAndValidate_(ss, userId, sessionToken);
  if (!auth) {
    return jsonResponse_({ success: true });
  }

  revokeDeviceSession_(ss, userId, "", true);
  auth.sheet
    .getRange(auth.rowIndex, auth.headerMap.Session_Token + 1)
    .setValue(SCHEMA_CONFIG.DEFAULT_VALUE);

  return jsonResponse_({ success: true });
}

function deleteRowsByPredicate_(sheet, predicate) {
  if (!sheet || sheet.getLastRow() < 2) return 0;
  var data = sheet.getDataRange().getValues();
  var deleted = 0;
  for (var r = data.length - 1; r >= 1; r--) {
    if (predicate(data[r])) {
      sheet.deleteRow(r + 1);
      deleted++;
    }
  }
  return deleted;
}

function handleDeleteAccount_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var email = String(params.email || "").trim().toLowerCase();
  var password = String(params.password || "");
  var pin = String(params.pin || "").trim();

  var auth = getUserRowAndValidate_(ss, userId, sessionToken);
  if (!auth) {
    return jsonResponse_({
      success: false,
      code: "UNAUTHORIZED",
      message: "Unauthorized: Invalid session."
    });
  }

  if (!email) {
    return jsonResponse_({
      success: false,
      code: "INVALID_CREDENTIALS",
      message: "Email or username is required."
    });
  }
  if (!password) {
    return jsonResponse_({
      success: false,
      code: "INVALID_CREDENTIALS",
      message: "Password is required."
    });
  }
  if (!/^\d{4}$/.test(pin)) {
    return jsonResponse_({
      success: false,
      code: "INVALID_CREDENTIALS",
      message: "Enter your 4-digit Security PIN."
    });
  }

  var rlDel = checkAuthRateLimit_("delete_account", userId);
  if (rlDel.blocked) {
    return jsonResponse_({
      success: false,
      code: "RATE_LIMITED",
      message: "Too many failed attempts. Please wait 15 minutes and try again."
    });
  }

  var h = auth.headerMap;
  var storedEmail = String(auth.rowData[h.Email] || "").trim().toLowerCase();
  var storedUsername = h.Username !== undefined ? cleanSheetString_(auth.rowData[h.Username]).toLowerCase() : "";
  var storedPassHash = String(auth.rowData[h.Password_Hash] || "").trim();
  var storedPinHash = String(auth.rowData[h.PIN_Hash] || "").trim();

  if (!matchesUserIdentifier_(auth.rowData, h, email)) {
    recordAuthFailure_("delete_account", userId);
    return jsonResponse_({
      success: false,
      code: "INVALID_CREDENTIALS",
      message: "Email or username does not match this account."
    });
  }
  if (!verifySecret_(storedPassHash, password).ok) {
    recordAuthFailure_("delete_account", userId);
    return jsonResponse_({
      success: false,
      code: "INVALID_CREDENTIALS",
      message: "Password is incorrect."
    });
  }
  if (!verifySecret_(storedPinHash, pin).ok) {
    recordAuthFailure_("delete_account", userId);
    return jsonResponse_({
      success: false,
      code: "INVALID_CREDENTIALS",
      message: "Security PIN is incorrect."
    });
  }
  clearAuthFailures_("delete_account", userId);

  var notesSheet = ss.getSheetByName("Notes_Data");
  if (notesSheet) {
    var nh = getHeaderMap_(notesSheet);
    deleteRowsByPredicate_(notesSheet, function (row) {
      return String(row[nh.User_ID] || "").trim() === userId;
    });
  }

  var sharedSheet = ss.getSheetByName("Shared_Notes");
  if (sharedSheet) {
    var sh = getHeaderMap_(sharedSheet);
    deleteRowsByPredicate_(sharedSheet, function (row) {
      return String(row[sh.Owner_ID] || "").trim() === userId;
    });
  }

  var collabSheet = ss.getSheetByName("Note_Collaborators");
  if (collabSheet) {
    var ch = getHeaderMap_(collabSheet);
    deleteRowsByPredicate_(collabSheet, function (row) {
      var ownerMatch = String(row[ch.Owner_ID] || "").trim() === userId;
      var collabVal = String(row[ch.Collaborator_Email] || "").trim().toLowerCase();
      var collabEmailMatch = Boolean(storedEmail && collabVal === storedEmail) || Boolean(storedUsername && collabVal === storedUsername);
      return ownerMatch || collabEmailMatch;
    });
  }

  var sessionsSheet = ss.getSheetByName("User_Sessions");
  if (sessionsSheet) {
    var ush = getHeaderMap_(sessionsSheet);
    deleteRowsByPredicate_(sessionsSheet, function (row) {
      return String(row[ush.User_ID] || "").trim() === userId;
    });
  }

  auth.sheet.deleteRow(auth.rowIndex);

  return jsonResponse_({
    success: true,
    message: "Your account and all saved data have been permanently deleted."
  });
}

/* ============================================================================
 * 6. NOTES CRUD, REORDER & RECYCLE BIN HANDLERS
 * ========================================================================== */

function handleFetchNotes_(params) {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;

  try {
    lock.waitLock(SCHEMA_CONFIG.LOCK_TIMEOUT_MS);
    lockAcquired = true;

    var ss = ensureSchema_();
    var userId = String(params.userId || "").trim();
    var sessionToken = String(params.sessionToken || "").trim();

    var auth = getUserRowAndValidate_(ss, userId, sessionToken);
    if (!auth) {
      return jsonResponse_({
        success: false,
        code: "SESSION_REPLACED",
        message: "Unauthorized: Your account was signed in on another device."
      });
    }

    var userTheme = auth.headerMap.Theme !== undefined
      ? normalizeTheme_(auth.rowData[auth.headerMap.Theme])
      : "dark";

    var purgedCount = purgeExpiredTrash_(ss, userId);

    var notesSheet = ss.getSheetByName("Notes_Data");
    var h = getHeaderMap_(notesSheet);
    var data = notesSheet.getDataRange().getValues();
    var notes = [];

    for (var r = 1; r < data.length; r++) {
      if (String(data[r][h.User_ID]).trim() !== userId) continue;

      var sortNum = parseInt(data[r][h.Sort_Order], 10);
      var isPinned = h.Pinned !== undefined ? normalizePinned_(data[r][h.Pinned]) : false;
      notes.push({
        Note_ID: String(data[r][h.Note_ID] || ""),
        User_ID: userId,
        Date_Time: String(data[r][h.Date_Time] || SCHEMA_CONFIG.DEFAULT_VALUE),
        Updated_At: String(data[r][h.Updated_At] || SCHEMA_CONFIG.DEFAULT_VALUE),
        Title: data[r][h.Title] === SCHEMA_CONFIG.DEFAULT_VALUE ? "" : String(data[r][h.Title] || ""),
        Category: data[r][h.Category] === SCHEMA_CONFIG.DEFAULT_VALUE ? "General" : String(data[r][h.Category] || "General"),
        Content: data[r][h.Content] === SCHEMA_CONFIG.DEFAULT_VALUE ? "" : String(data[r][h.Content] || ""),
        Color: normalizeColor_(data[r][h.Color]),
        Status: (function (s) { return s === "Trashed" ? "Trashed" : (s === "Archived" ? "Archived" : "Active"); })(String(data[r][h.Status] || "Active").trim()),
        Trashed_At: String(data[r][h.Trashed_At] || SCHEMA_CONFIG.DEFAULT_VALUE),
        Sort_Order: isNaN(sortNum) ? r : sortNum,
        Pinned: isPinned,
        Reminder_At: h.Reminder_At !== undefined ? normalizeReminderAt_(data[r][h.Reminder_At]) : "",
        Subscription_ID: h.Subscription_ID !== undefined ? cleanSheetString_(data[r][h.Subscription_ID]) : "",
        Reminder_Sent: h.Reminder_Sent !== undefined ? cleanSheetString_(data[r][h.Reminder_Sent]) : "",
        Reminder_Error: h.Reminder_Error !== undefined ? cleanSheetString_(data[r][h.Reminder_Error]) : "",
        Attachments: h.Attachments !== undefined ? parseNoteAttachments_(data[r][h.Attachments]) : []
      });
    }

    notes.sort(function (a, b) {
      if (a.Pinned !== b.Pinned) return a.Pinned ? -1 : 1;
      return a.Sort_Order - b.Sort_Order;
    });

    return jsonResponse_({
      success: true,
      purgedCount: purgedCount,
      theme: userTheme,
      data: notes
    });
  } finally {
    if (lockAcquired) {
      try { lock.releaseLock(); } catch (e) {}
    }
  }
}

function handleAddNote_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();

  if (!validateSession_(ss, userId, sessionToken)) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }

  var title = String(params.title || "").trim();
  var content = String(params.content || "").trim();
  var category = String(params.category || "").trim() || "General";
  var color = normalizeColor_(params.color);
  var pinned = normalizePinned_(params.pinned);
  var reminderAt = normalizeReminderAt_(params.reminderAt);

  var serializedAttachments = serializeNoteAttachments_(params.attachments);
  var parsedAttachments = parseNoteAttachments_(serializedAttachments);

  if (!title && !content && parsedAttachments.length === 0) {
    return jsonResponse_({ success: false, message: "Title or content is required." });
  }

  var notesSheet = ss.getSheetByName("Notes_Data");
  var h = getHeaderMap_(notesSheet);
  var data = notesSheet.getDataRange().getValues();

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][h.User_ID]).trim() === userId && String(data[r][h.Status]).trim() === "Active") {
      var cur = parseInt(data[r][h.Sort_Order], 10);
      var nextVal = isNaN(cur) ? r : cur + 1;
      notesSheet.getRange(r + 1, h.Sort_Order + 1).setValue(String(nextVal));
    }
  }

  var noteId = "NOTE_" + Utilities.getUuid().replace(/-/g, "").substring(0, 12);
  var istNow = getISTNow_();
  var finalTitle = title || "Untitled Note";
  var cleanSubId = String(params.subscriptionId || "").trim();

  var newRow = buildRowFromObject_(h, {
    Note_ID: noteId,
    User_ID: userId,
    Date_Time: istNow,
    Updated_At: istNow,
    Title: finalTitle,
    Category: category,
    Content: content || SCHEMA_CONFIG.DEFAULT_VALUE,
    Color: color,
    Status: "Active",
    Trashed_At: SCHEMA_CONFIG.DEFAULT_VALUE,
    Sort_Order: "0",
    Pinned: pinned ? "true" : "false",
    Reminder_At: reminderAt || SCHEMA_CONFIG.DEFAULT_VALUE,
    Subscription_ID: cleanSubId || SCHEMA_CONFIG.DEFAULT_VALUE,
    Reminder_Sent: "No",
    Reminder_Error: SCHEMA_CONFIG.DEFAULT_VALUE,
    Attachments: serializedAttachments || SCHEMA_CONFIG.DEFAULT_VALUE
  });

  appendPlainTextRow_(notesSheet, newRow);

  return jsonResponse_({
    success: true,
    data: {
      Note_ID: noteId,
      User_ID: userId,
      Date_Time: istNow,
      Updated_At: istNow,
      Title: finalTitle,
      Category: category,
      Content: content,
      Color: color,
      Status: "Active",
      Trashed_At: SCHEMA_CONFIG.DEFAULT_VALUE,
      Sort_Order: 0,
      Pinned: pinned,
      Reminder_At: reminderAt,
      Subscription_ID: cleanSubId,
      Reminder_Sent: "No",
      Reminder_Error: "",
      Attachments: parsedAttachments,
      subscriptionSaved: Boolean(cleanSubId)
    }
  });
}

function handleEditNote_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var noteId = String(params.noteId || "").trim();

  if (!validateSession_(ss, userId, sessionToken)) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }

  var notesSheet = ss.getSheetByName("Notes_Data");
  var h = getHeaderMap_(notesSheet);
  var data = notesSheet.getDataRange().getValues();

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][h.Note_ID]).trim() === noteId) {
      if (String(data[r][h.User_ID]).trim() !== userId) {
        return jsonResponse_({ success: false, message: "Forbidden: Access denied." });
      }

      var istNow = getISTNow_();
      if (params.title !== undefined) {
        var nextTitle = String(params.title).trim() || "Untitled Note";
        notesSheet.getRange(r + 1, h.Title + 1).setNumberFormat("@").setValue(nextTitle);
        data[r][h.Title] = nextTitle;
      }
      if (params.category !== undefined) {
        var nextCat = String(params.category).trim() || "General";
        notesSheet.getRange(r + 1, h.Category + 1).setNumberFormat("@").setValue(nextCat);
        data[r][h.Category] = nextCat;
      }
      if (params.content !== undefined) {
        var nextContent = String(params.content).trim() || SCHEMA_CONFIG.DEFAULT_VALUE;
        notesSheet.getRange(r + 1, h.Content + 1).setNumberFormat("@").setValue(nextContent);
        data[r][h.Content] = nextContent;
      }
      if (params.color !== undefined) {
        var nextColor = normalizeColor_(params.color);
        notesSheet.getRange(r + 1, h.Color + 1).setNumberFormat("@").setValue(nextColor);
        data[r][h.Color] = nextColor;
      }
      if (params.pinned !== undefined && h.Pinned !== undefined) {
        var nextPinnedVal = normalizePinned_(params.pinned) ? "true" : "false";
        notesSheet.getRange(r + 1, h.Pinned + 1).setNumberFormat("@").setValue(nextPinnedVal);
        data[r][h.Pinned] = nextPinnedVal;
      }
      var prevReminder = h.Reminder_At !== undefined ? normalizeReminderAt_(data[r][h.Reminder_At]) : "";
      var prevSent = h.Reminder_Sent !== undefined ? cleanSheetString_(data[r][h.Reminder_Sent]) : "";
      var nextReminderVal = prevReminder;
      var reminderModified = false;

      if (params.reminderAt !== undefined && h.Reminder_At !== undefined) {
        var nextReminder = normalizeReminderAt_(params.reminderAt);
        var storedReminder = nextReminder || SCHEMA_CONFIG.DEFAULT_VALUE;
        notesSheet.getRange(r + 1, h.Reminder_At + 1).setNumberFormat("@").setValue(storedReminder);
        data[r][h.Reminder_At] = storedReminder;
        nextReminderVal = nextReminder;
        reminderModified = (nextReminder !== prevReminder) || !nextReminder || prevSent === "Failed";
      }

      var cleanSubId = String(params.subscriptionId || "").trim();
      var currentSubId = h.Subscription_ID !== undefined ? cleanSheetString_(data[r][h.Subscription_ID]) : "";
      var subIdUpdated = false;
      if (cleanSubId && h.Subscription_ID !== undefined) {
        notesSheet.getRange(r + 1, h.Subscription_ID + 1).setNumberFormat("@").setValue(cleanSubId);
        data[r][h.Subscription_ID] = cleanSubId;
        subIdUpdated = (cleanSubId !== currentSubId);
        currentSubId = cleanSubId;
      }

      if ((reminderModified || (subIdUpdated && prevSent === "Failed")) && h.Reminder_Sent !== undefined) {
        notesSheet.getRange(r + 1, h.Reminder_Sent + 1).setNumberFormat("@").setValue("No");
        data[r][h.Reminder_Sent] = "No";
      }
      if ((reminderModified || (subIdUpdated && prevSent === "Failed")) && h.Reminder_Error !== undefined) {
        notesSheet.getRange(r + 1, h.Reminder_Error + 1).setNumberFormat("@").setValue(SCHEMA_CONFIG.DEFAULT_VALUE);
        data[r][h.Reminder_Error] = SCHEMA_CONFIG.DEFAULT_VALUE;
      }

      if (params.attachments !== undefined && h.Attachments !== undefined) {
        var nextSerializedAtts = serializeNoteAttachments_(params.attachments);
        var storedAtts = nextSerializedAtts || SCHEMA_CONFIG.DEFAULT_VALUE;
        notesSheet.getRange(r + 1, h.Attachments + 1).setNumberFormat("@").setValue(storedAtts);
        data[r][h.Attachments] = storedAtts;
      }

      notesSheet.getRange(r + 1, h.Updated_At + 1).setNumberFormat("@").setValue(istNow);

      var updatedNoteObj = {
        Note_ID: noteId,
        User_ID: userId,
        Date_Time: String(data[r][h.Date_Time]),
        Updated_At: istNow,
        Title: String(data[r][h.Title]),
        Category: String(data[r][h.Category]),
        Content: data[r][h.Content] === SCHEMA_CONFIG.DEFAULT_VALUE ? "" : String(data[r][h.Content]),
        Color: normalizeColor_(data[r][h.Color]),
        Status: (function (s) { return s === "Trashed" ? "Trashed" : (s === "Archived" ? "Archived" : "Active"); })(String(data[r][h.Status] || "Active").trim()),
        Trashed_At: String(data[r][h.Trashed_At]),
        Sort_Order: parseInt(data[r][h.Sort_Order], 10) || 0,
        Pinned: h.Pinned !== undefined ? normalizePinned_(data[r][h.Pinned]) : false,
        Reminder_At: nextReminderVal,
        Subscription_ID: currentSubId,
        Reminder_Sent: h.Reminder_Sent !== undefined ? cleanSheetString_(data[r][h.Reminder_Sent]) : "",
        Reminder_Error: h.Reminder_Error !== undefined ? cleanSheetString_(data[r][h.Reminder_Error]) : "",
        Attachments: h.Attachments !== undefined ? parseNoteAttachments_(data[r][h.Attachments]) : [],
        subscriptionSaved: Boolean(currentSubId)
      };

      syncShareNoteSnapshot_(ss, noteId, userId, updatedNoteObj, istNow);

      return jsonResponse_({
        success: true,
        data: updatedNoteObj
      });
    }
  }

  return jsonResponse_({ success: false, message: "Note not found." });
}

function handlePinNote_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var noteId = String(params.noteId || "").trim();

  if (!validateSession_(ss, userId, sessionToken)) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }

  var notesSheet = ss.getSheetByName("Notes_Data");
  var h = getHeaderMap_(notesSheet);
  var data = notesSheet.getDataRange().getValues();

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][h.Note_ID]).trim() === noteId) {
      if (String(data[r][h.User_ID]).trim() !== userId) {
        return jsonResponse_({ success: false, message: "Forbidden: Access denied." });
      }
      var currentPinned = h.Pinned !== undefined ? normalizePinned_(data[r][h.Pinned]) : false;
      var nextPinned = params.pinned !== undefined ? normalizePinned_(params.pinned) : !currentPinned;
      var istNow = getISTNow_();
      if (h.Pinned !== undefined) {
        notesSheet.getRange(r + 1, h.Pinned + 1).setNumberFormat("@").setValue(nextPinned ? "true" : "false");
      }
      notesSheet.getRange(r + 1, h.Updated_At + 1).setNumberFormat("@").setValue(istNow);
      return jsonResponse_({
        success: true,
        message: nextPinned ? "Note pinned to top." : "Note unpinned.",
        data: {
          Note_ID: noteId,
          Pinned: nextPinned,
          Updated_At: istNow
        }
      });
    }
  }

  return jsonResponse_({ success: false, message: "Note not found." });
}

function handleReminderNote_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var noteId = String(params.noteId || "").trim();

  if (!validateSession_(ss, userId, sessionToken)) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }

  var notesSheet = ss.getSheetByName("Notes_Data");
  var h = getHeaderMap_(notesSheet);
  var data = notesSheet.getDataRange().getValues();

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][h.Note_ID]).trim() === noteId) {
      if (String(data[r][h.User_ID]).trim() !== userId) {
        return jsonResponse_({ success: false, message: "Forbidden: Access denied." });
      }
      var nextReminder = normalizeReminderAt_(params.reminderAt);
      var cleanSubId = String(params.subscriptionId || "").trim();
      var currentSubId = h.Subscription_ID !== undefined ? cleanSheetString_(data[r][h.Subscription_ID]) : "";
      var finalSubId = cleanSubId || currentSubId;
      var istNow = getISTNow_();

      if (h.Reminder_At !== undefined) {
        notesSheet.getRange(r + 1, h.Reminder_At + 1).setNumberFormat("@").setValue(nextReminder || SCHEMA_CONFIG.DEFAULT_VALUE);
      }
      if (cleanSubId && h.Subscription_ID !== undefined) {
        notesSheet.getRange(r + 1, h.Subscription_ID + 1).setNumberFormat("@").setValue(cleanSubId);
      }
      if (h.Reminder_Sent !== undefined) {
        notesSheet.getRange(r + 1, h.Reminder_Sent + 1).setNumberFormat("@").setValue("No");
      }
      if (h.Reminder_Error !== undefined) {
        notesSheet.getRange(r + 1, h.Reminder_Error + 1).setNumberFormat("@").setValue(SCHEMA_CONFIG.DEFAULT_VALUE);
      }
      notesSheet.getRange(r + 1, h.Updated_At + 1).setNumberFormat("@").setValue(istNow);

      return jsonResponse_({
        success: true,
        message: nextReminder ? "Reminder saved." : "Reminder cleared.",
        data: {
          Note_ID: noteId,
          Reminder_At: nextReminder,
          Subscription_ID: finalSubId,
          Reminder_Sent: "No",
          Reminder_Error: "",
          subscriptionSaved: Boolean(finalSubId),
          Updated_At: istNow
        }
      });
    }
  }

  return jsonResponse_({ success: false, message: "Note not found." });
}

function handleSyncSubscription_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var cleanSubId = String(params.subscriptionId || "").trim();

  if (!validateSession_(ss, userId, sessionToken)) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }
  if (!cleanSubId) {
    return jsonResponse_({ success: false, message: "Subscription ID is required." });
  }

  var notesSheet = ss.getSheetByName("Notes_Data");
  var h = getHeaderMap_(notesSheet);
  if (h.Subscription_ID === undefined) {
    Logger.log("handleSyncSubscription_: Subscription_ID column missing in Notes_Data.");
    return jsonResponse_({ success: false, message: "Something went wrong. Please try again." });
  }
  var data = notesSheet.getDataRange().getValues();
  var updatedCount = 0;

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][h.User_ID]).trim() !== userId) continue;
    if (String(data[r][h.Status] || "Active").trim() !== "Active") continue;
    var hasReminder = h.Reminder_At !== undefined && Boolean(normalizeReminderAt_(data[r][h.Reminder_At]));
    if (!hasReminder) continue;

    var existingSubId = cleanSheetString_(data[r][h.Subscription_ID]);
    var sentVal = h.Reminder_Sent !== undefined ? cleanSheetString_(data[r][h.Reminder_Sent]) : "";
    var errVal = h.Reminder_Error !== undefined ? cleanSheetString_(data[r][h.Reminder_Error]) : "";
    var needsSubUpdate = existingSubId !== cleanSubId;
    var hasStaleMissingSubErr = errVal.indexOf("Missing Subscription_ID") !== -1;
    if (needsSubUpdate || hasStaleMissingSubErr) {
      if (needsSubUpdate) {
        notesSheet.getRange(r + 1, h.Subscription_ID + 1).setNumberFormat("@").setValue(cleanSubId);
      }
      updatedCount++;
      if (sentVal === "Failed" && h.Reminder_Sent !== undefined) {
        notesSheet.getRange(r + 1, h.Reminder_Sent + 1).setNumberFormat("@").setValue("No");
      }
      if (h.Reminder_Error !== undefined && (sentVal === "Failed" || hasStaleMissingSubErr)) {
        notesSheet.getRange(r + 1, h.Reminder_Error + 1).setNumberFormat("@").setValue(SCHEMA_CONFIG.DEFAULT_VALUE);
      }
    }
  }

  return jsonResponse_({
    success: true,
    message: "Subscription ID synced to active reminders.",
    data: {
      Subscription_ID: cleanSubId,
      updatedCount: updatedCount
    }
  });
}

function handleTrashNote_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var noteId = String(params.noteId || "").trim();

  if (!validateSession_(ss, userId, sessionToken)) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }

  var notesSheet = ss.getSheetByName("Notes_Data");
  var h = getHeaderMap_(notesSheet);
  var data = notesSheet.getDataRange().getValues();

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][h.Note_ID]).trim() === noteId) {
      if (String(data[r][h.User_ID]).trim() !== userId) {
        return jsonResponse_({ success: false, message: "Forbidden: Access denied." });
      }
      var istNow = getISTNow_();
      notesSheet.getRange(r + 1, h.Status + 1).setValue("Trashed");
      if (h.Pinned !== undefined) {
        notesSheet.getRange(r + 1, h.Pinned + 1).setNumberFormat("@").setValue("false");
      }
      if (h.Reminder_At !== undefined) {
        notesSheet.getRange(r + 1, h.Reminder_At + 1).setNumberFormat("@").setValue(SCHEMA_CONFIG.DEFAULT_VALUE);
      }
      if (h.Reminder_Sent !== undefined) {
        notesSheet.getRange(r + 1, h.Reminder_Sent + 1).setNumberFormat("@").setValue("No");
      }
      if (h.Reminder_Error !== undefined) {
        notesSheet.getRange(r + 1, h.Reminder_Error + 1).setNumberFormat("@").setValue(SCHEMA_CONFIG.DEFAULT_VALUE);
      }
      notesSheet.getRange(r + 1, h.Trashed_At + 1).setNumberFormat("@").setValue(istNow);
      notesSheet.getRange(r + 1, h.Updated_At + 1).setNumberFormat("@").setValue(istNow);
      var trashedShare = findShareRowByNote_(ss, noteId, userId);
      if (trashedShare && trashedShare.headerMap.Public_Enabled !== undefined) {
        trashedShare.sheet.getRange(trashedShare.rowIndex, trashedShare.headerMap.Public_Enabled + 1).setNumberFormat("@").setValue("false");
        if (trashedShare.headerMap.Updated_At !== undefined) {
          trashedShare.sheet.getRange(trashedShare.rowIndex, trashedShare.headerMap.Updated_At + 1).setNumberFormat("@").setValue(istNow);
        }
      }
      return jsonResponse_({ success: true, message: "Moved to Recycle Bin." });
    }
  }
  return jsonResponse_({ success: false, message: "Note not found." });
}

function handleArchiveNote_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var noteId = String(params.noteId || "").trim();
  var archived = params.archived === undefined ? true : String(params.archived).toLowerCase() !== "false";

  if (!validateSession_(ss, userId, sessionToken)) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }

  var notesSheet = ss.getSheetByName("Notes_Data");
  var h = getHeaderMap_(notesSheet);
  var data = notesSheet.getDataRange().getValues();

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][h.Note_ID]).trim() === noteId) {
      if (String(data[r][h.User_ID]).trim() !== userId) {
        return jsonResponse_({ success: false, message: "Forbidden: Access denied." });
      }
      var istNow = getISTNow_();
      var nextStatus = archived ? "Archived" : "Active";
      notesSheet.getRange(r + 1, h.Status + 1).setValue(nextStatus);
      if (archived && h.Pinned !== undefined) {
        notesSheet.getRange(r + 1, h.Pinned + 1).setNumberFormat("@").setValue("false");
      }
      if (h.Trashed_At !== undefined && !archived) {
        notesSheet.getRange(r + 1, h.Trashed_At + 1).setValue(SCHEMA_CONFIG.DEFAULT_VALUE);
      }
      notesSheet.getRange(r + 1, h.Updated_At + 1).setNumberFormat("@").setValue(istNow);
      return jsonResponse_({
        success: true,
        status: nextStatus,
        message: archived ? "Note archived." : "Note unarchived."
      });
    }
  }
  return jsonResponse_({ success: false, message: "Note not found." });
}

function handleRestoreNote_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var noteId = String(params.noteId || "").trim();

  if (!validateSession_(ss, userId, sessionToken)) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }

  var notesSheet = ss.getSheetByName("Notes_Data");
  var h = getHeaderMap_(notesSheet);
  var data = notesSheet.getDataRange().getValues();

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][h.Note_ID]).trim() === noteId) {
      if (String(data[r][h.User_ID]).trim() !== userId) {
        return jsonResponse_({ success: false, message: "Forbidden: Access denied." });
      }
      var istNow = getISTNow_();
      notesSheet.getRange(r + 1, h.Status + 1).setValue("Active");
      notesSheet.getRange(r + 1, h.Trashed_At + 1).setValue(SCHEMA_CONFIG.DEFAULT_VALUE);
      notesSheet.getRange(r + 1, h.Updated_At + 1).setNumberFormat("@").setValue(istNow);
      return jsonResponse_({ success: true, message: "Note restored." });
    }
  }
  return jsonResponse_({ success: false, message: "Note not found." });
}

function handleDeleteNoteForever_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var noteId = String(params.noteId || "").trim();

  if (!validateSession_(ss, userId, sessionToken)) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }

  var notesSheet = ss.getSheetByName("Notes_Data");
  var h = getHeaderMap_(notesSheet);
  var data = notesSheet.getDataRange().getValues();

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][h.Note_ID]).trim() === noteId) {
      if (String(data[r][h.User_ID]).trim() !== userId) {
        return jsonResponse_({ success: false, message: "Forbidden: Access denied." });
      }
      var deletedMediaCount = cleanupNoteMediaFiles_(h.Attachments !== undefined ? data[r][h.Attachments] : "");
      notesSheet.deleteRow(r + 1);
      cleanupSharesForNote_(ss, noteId, userId);
      return jsonResponse_({ success: true, deletedMediaCount: deletedMediaCount, message: "Note permanently deleted." });
    }
  }
  return jsonResponse_({ success: false, message: "Note not found." });
}

function handleReorderNotes_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var orderedIdsRaw = String(params.orderedIds || "").trim();

  if (!validateSession_(ss, userId, sessionToken)) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }
  if (!orderedIdsRaw) {
    return jsonResponse_({ success: false, message: "No note order provided." });
  }

  var ids = orderedIdsRaw.split(",");
  var orderMap = {};
  for (var i = 0; i < ids.length; i++) {
    var cleanId = ids[i].trim();
    if (cleanId) orderMap[cleanId] = i;
  }

  var notesSheet = ss.getSheetByName("Notes_Data");
  var h = getHeaderMap_(notesSheet);
  var data = notesSheet.getDataRange().getValues();
  var istNow = getISTNow_();

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][h.User_ID]).trim() !== userId) continue;
    var rowNoteId = String(data[r][h.Note_ID]).trim();
    if (orderMap[rowNoteId] !== undefined) {
      notesSheet.getRange(r + 1, h.Sort_Order + 1).setValue(String(orderMap[rowNoteId]));
      notesSheet.getRange(r + 1, h.Updated_At + 1).setNumberFormat("@").setValue(istNow);
    }
  }

  return jsonResponse_({ success: true, message: "Sort order saved." });
}

/* ============================================================================
 * 7. PUBLIC LINK SHARING & COLLABORATORS (100% Google Sheets Persistence)
 * ========================================================================== */

function normalizeSharePermission_(perm) {
  return String(perm || "").trim().toLowerCase() === "edit" ? "edit" : "view";
}

function normalizeShareTokenInput_(token) {
  var t = String(token || "").trim();
  return /^[A-Za-z0-9_-]{16,80}$/.test(t) ? t : "";
}

function generateShareToken_() {
  return (
    Utilities.getUuid().replace(/-/g, "") +
    Utilities.getUuid().replace(/-/g, "").substring(0, 8)
  );
}

function cleanSheetText_(val, fallback) {
  if (val === undefined || val === null || val === "" || val === SCHEMA_CONFIG.DEFAULT_VALUE) {
    return fallback !== undefined ? fallback : "";
  }
  return String(val);
}

function findNoteByIdAndOwner_(ss, noteId, ownerId) {
  var notesSheet = ss.getSheetByName("Notes_Data");
  if (!notesSheet) return null;
  var nh = getHeaderMap_(notesSheet);
  var data = notesSheet.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    var rowNoteId = String(data[r][nh.Note_ID] || "").trim();
    var rowOwnerId = String(data[r][nh.User_ID] || "").trim();
    if (rowNoteId === noteId && (!ownerId || rowOwnerId === ownerId)) {
      var rawStatus = String(data[r][nh.Status] || "Active").trim();
      var status = rawStatus === "Trashed" ? "Trashed" : (rawStatus === "Archived" ? "Archived" : "Active");
      return {
        sheet: notesSheet,
        headerMap: nh,
        rowIndex: r + 1,
        rowData: data[r],
        ownerId: rowOwnerId,
        status: status,
        note: {
          Title: cleanSheetText_(data[r][nh.Title], "Untitled Note"),
          Content: cleanSheetText_(data[r][nh.Content], ""),
          Category: cleanSheetText_(data[r][nh.Category], "General"),
          Color: normalizeColor_(data[r][nh.Color]),
          Updated_At: cleanSheetText_(data[r][nh.Updated_At], "")
        }
      };
    }
  }
  return null;
}

function findShareRowByNote_(ss, noteId, ownerId) {
  var shareSheet = ss.getSheetByName("Shared_Notes");
  if (!shareSheet) return null;
  var sh = getHeaderMap_(shareSheet);
  var data = shareSheet.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (
      String(data[r][sh.Note_ID] || "").trim() === noteId &&
      String(data[r][sh.Owner_ID] || "").trim() === ownerId
    ) {
      return {
        sheet: shareSheet,
        headerMap: sh,
        rowIndex: r + 1,
        rowData: data[r]
      };
    }
  }
  return null;
}

function isShareTokenInUse_(ss, token, excludeNoteId) {
  if (!token) return false;
  var shareSheet = ss.getSheetByName("Shared_Notes");
  if (!shareSheet) return false;
  var sh = getHeaderMap_(shareSheet);
  var data = shareSheet.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    var rowTok = cleanSheetText_(data[r][sh.Public_Token], "").trim();
    var rowNoteId = String(data[r][sh.Note_ID] || "").trim();
    if (rowTok && rowNoteId !== excludeNoteId && timingSafeEquals_(rowTok, token)) {
      return true;
    }
  }
  return false;
}

function getCollaboratorsForNote_(ss, noteId, ownerId) {
  var collabSheet = ss.getSheetByName("Note_Collaborators");
  if (!collabSheet) return [];
  var ch = getHeaderMap_(collabSheet);
  var data = collabSheet.getDataRange().getValues();
  var list = [];
  for (var r = 1; r < data.length; r++) {
    if (
      String(data[r][ch.Note_ID] || "").trim() === noteId &&
      String(data[r][ch.Owner_ID] || "").trim() === ownerId
    ) {
      var email = cleanSheetText_(data[r][ch.Collaborator_Email], "").trim().toLowerCase();
      if (!email) continue;
      list.push({
        email: email,
        permission: normalizeSharePermission_(data[r][ch.Permission]),
        addedAt: cleanSheetText_(data[r][ch.Added_At], "")
      });
    }
  }
  return list;
}

function buildShareNoteSnapshotFromRow_(rowData, sh) {
  return {
    Title: cleanSheetText_(rowData[sh.Note_Title], "Untitled Note"),
    Content: cleanSheetText_(rowData[sh.Note_Content], ""),
    Category: cleanSheetText_(rowData[sh.Note_Category], "General"),
    Color: normalizeColor_(rowData[sh.Note_Color]),
    Updated_At: cleanSheetText_(rowData[sh.Note_Updated_At], "")
  };
}

function formatShareRecord_(ss, rowData, sh, liveNoteMatch, collaborators) {
  var noteId = String(rowData[sh.Note_ID] || "").trim();
  var ownerId = String(rowData[sh.Owner_ID] || "").trim();
  var publicEnabled = normalizePinned_(rowData[sh.Public_Enabled]);
  var publicPermission = normalizeSharePermission_(rowData[sh.Public_Permission]);
  var publicToken = cleanSheetText_(rowData[sh.Public_Token], "").trim();
  var versionNum = parseInt(rowData[sh.Version], 10);
  var noteObj = liveNoteMatch && liveNoteMatch.note
    ? liveNoteMatch.note
    : buildShareNoteSnapshotFromRow_(rowData, sh);

  return {
    noteId: noteId,
    ownerId: ownerId,
    ownerName: cleanSheetText_(rowData[sh.Owner_Name], "SheetKeep User"),
    ownerEmail: cleanSheetText_(rowData[sh.Owner_Email], ""),
    publicEnabled: publicEnabled,
    publicPermission: publicPermission,
    publicToken: publicToken,
    collaborators: Array.isArray(collaborators) ? collaborators : getCollaboratorsForNote_(ss, noteId, ownerId),
    note: noteObj,
    version: isNaN(versionNum) || versionNum < 1 ? 1 : versionNum,
    lastEditedBy: cleanSheetText_(rowData[sh.Last_Edited_By], ""),
    updatedAt: cleanSheetText_(rowData[sh.Updated_At], "")
  };
}

function syncShareNoteSnapshot_(ss, noteId, ownerId, noteObj, istNow) {
  var shareMatch = findShareRowByNote_(ss, noteId, ownerId);
  if (!shareMatch || !noteObj) return;
  var sSheet = shareMatch.sheet;
  var sh = shareMatch.headerMap;
  var rIdx = shareMatch.rowIndex;

  if (sh.Note_Title !== undefined) {
    sSheet.getRange(rIdx, sh.Note_Title + 1).setNumberFormat("@").setValue(noteObj.Title || "Untitled Note");
  }
  if (sh.Note_Category !== undefined) {
    sSheet.getRange(rIdx, sh.Note_Category + 1).setNumberFormat("@").setValue(noteObj.Category || "General");
  }
  if (sh.Note_Content !== undefined) {
    sSheet.getRange(rIdx, sh.Note_Content + 1).setNumberFormat("@").setValue(noteObj.Content || SCHEMA_CONFIG.DEFAULT_VALUE);
  }
  if (sh.Note_Color !== undefined) {
    sSheet.getRange(rIdx, sh.Note_Color + 1).setNumberFormat("@").setValue(normalizeColor_(noteObj.Color));
  }
  if (sh.Note_Updated_At !== undefined) {
    sSheet.getRange(rIdx, sh.Note_Updated_At + 1).setNumberFormat("@").setValue(noteObj.Updated_At || istNow || getISTNow_());
  }
  if (sh.Updated_At !== undefined) {
    sSheet.getRange(rIdx, sh.Updated_At + 1).setNumberFormat("@").setValue(istNow || getISTNow_());
  }
}

function cleanupSharesForNote_(ss, noteId, ownerId) {
  var shareSheet = ss.getSheetByName("Shared_Notes");
  if (shareSheet) {
    var sh = getHeaderMap_(shareSheet);
    var sData = shareSheet.getDataRange().getValues();
    for (var r = sData.length - 1; r >= 1; r--) {
      if (
        String(sData[r][sh.Note_ID] || "").trim() === noteId &&
        String(sData[r][sh.Owner_ID] || "").trim() === ownerId
      ) {
        shareSheet.deleteRow(r + 1);
      }
    }
  }
  var collabSheet = ss.getSheetByName("Note_Collaborators");
  if (collabSheet) {
    var ch = getHeaderMap_(collabSheet);
    var cData = collabSheet.getDataRange().getValues();
    for (var c = cData.length - 1; c >= 1; c--) {
      if (
        String(cData[c][ch.Note_ID] || "").trim() === noteId &&
        String(cData[c][ch.Owner_ID] || "").trim() === ownerId
      ) {
        collabSheet.deleteRow(c + 1);
      }
    }
  }
}

function upsertShareRowForNote_(ss, auth, noteId, params) {
  var ownerId = String(auth.rowData[auth.headerMap.User_ID] || "").trim();
  var ownerName = String(params.ownerName || "").trim() || cleanSheetText_(auth.rowData[auth.headerMap.Full_Name], "SheetKeep User");
  var ownerEmail = String(params.ownerEmail || "").trim().toLowerCase() || cleanSheetText_(auth.rowData[auth.headerMap.Email], "").toLowerCase();

  var liveNoteMatch = findNoteByIdAndOwner_(ss, noteId, ownerId);
  if (liveNoteMatch && liveNoteMatch.status === "Trashed") {
    return { error: "Restore this note from Recycle Bin before sharing." };
  }

  var noteObj = liveNoteMatch && liveNoteMatch.note
    ? liveNoteMatch.note
    : {
        Title: String(params.title || "").trim() || "Untitled Note",
        Category: String(params.category || "").trim() || "General",
        Content: String(params.content || "").trim(),
        Color: normalizeColor_(params.color),
        Updated_At: String(params.updatedAt || "").trim() || getISTNow_()
      };

  var existing = findShareRowByNote_(ss, noteId, ownerId);
  var istNow = getISTNow_();
  var shareSheet = ss.getSheetByName("Shared_Notes");
  var sh = getHeaderMap_(shareSheet);

  if (!existing) {
    var initPublicEnabled = params.publicEnabled !== undefined ? normalizePinned_(params.publicEnabled) : false;
    var initPerm = normalizeSharePermission_(params.publicPermission);
    var initToken = "";
    if (initPublicEnabled) {
      var candidate = normalizeShareTokenInput_(params.publicToken);
      initToken = candidate && !isShareTokenInUse_(ss, candidate, noteId) ? candidate : generateShareToken_();
    }
    var shareId = "SHR_" + Utilities.getUuid().replace(/-/g, "").substring(0, 12);
    var newRow = buildRowFromObject_(sh, {
      Share_ID: shareId,
      Note_ID: noteId,
      Owner_ID: ownerId,
      Owner_Name: ownerName,
      Owner_Email: ownerEmail,
      Public_Enabled: initPublicEnabled ? "true" : "false",
      Public_Permission: initPerm,
      Public_Token: initToken || SCHEMA_CONFIG.DEFAULT_VALUE,
      Note_Title: noteObj.Title,
      Note_Category: noteObj.Category,
      Note_Content: noteObj.Content || SCHEMA_CONFIG.DEFAULT_VALUE,
      Note_Color: noteObj.Color,
      Note_Updated_At: noteObj.Updated_At || istNow,
      Version: "1",
      Last_Edited_By: SCHEMA_CONFIG.DEFAULT_VALUE,
      Updated_At: istNow
    });
    appendPlainTextRow_(shareSheet, newRow);
    return {
      record: formatShareRecord_(ss, newRow, sh, liveNoteMatch, null)
    };
  }

  var rIdx = existing.rowIndex;
  var rowData = existing.rowData.slice();
  var curEnabled = normalizePinned_(rowData[sh.Public_Enabled]);
  var curPerm = normalizeSharePermission_(rowData[sh.Public_Permission]);
  var curToken = cleanSheetText_(rowData[sh.Public_Token], "").trim();

  var nextEnabled = params.publicEnabled !== undefined ? normalizePinned_(params.publicEnabled) : curEnabled;
  var nextPerm = params.publicPermission !== undefined ? normalizeSharePermission_(params.publicPermission) : curPerm;
  var rotateToken = normalizePinned_(params.rotateToken);
  var nextToken = curToken;

  if (nextEnabled && (!nextToken || rotateToken)) {
    var requestedTok = normalizeShareTokenInput_(params.publicToken);
    if (requestedTok && (!rotateToken || requestedTok !== curToken) && !isShareTokenInUse_(ss, requestedTok, noteId)) {
      nextToken = requestedTok;
    } else {
      nextToken = generateShareToken_();
    }
  }

  var updates = {
    Owner_Name: ownerName,
    Owner_Email: ownerEmail,
    Public_Enabled: nextEnabled ? "true" : "false",
    Public_Permission: nextPerm,
    Public_Token: nextToken || SCHEMA_CONFIG.DEFAULT_VALUE,
    Note_Title: noteObj.Title,
    Note_Category: noteObj.Category,
    Note_Content: noteObj.Content || SCHEMA_CONFIG.DEFAULT_VALUE,
    Note_Color: noteObj.Color,
    Note_Updated_At: noteObj.Updated_At || istNow,
    Updated_At: istNow
  };

  var uKeys = Object.keys(updates);
  for (var k = 0; k < uKeys.length; k++) {
    var colName = uKeys[k];
    if (sh[colName] !== undefined) {
      shareSheet.getRange(rIdx, sh[colName] + 1).setNumberFormat("@").setValue(updates[colName]);
      rowData[sh[colName]] = updates[colName];
    }
  }

  return {
    record: formatShareRecord_(ss, rowData, sh, liveNoteMatch, null)
  };
}

function handleGetPublicShare_(params) {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;

  try {
    lock.waitLock(SCHEMA_CONFIG.LOCK_TIMEOUT_MS);
    lockAcquired = true;

    var ss = ensureSchema_();
    var token = String(params.token || "").trim();
    if (!token || token === SCHEMA_CONFIG.DEFAULT_VALUE) {
      return jsonResponse_({ success: false, message: "This shared link is no longer active or could not be found." });
    }

    var shareSheet = ss.getSheetByName("Shared_Notes");
    var sh = getHeaderMap_(shareSheet);
    var data = shareSheet.getDataRange().getValues();

    for (var r = 1; r < data.length; r++) {
      var enabled = normalizePinned_(data[r][sh.Public_Enabled]);
      var rowToken = cleanSheetText_(data[r][sh.Public_Token], "").trim();
      if (!enabled || !rowToken) continue;
      if (timingSafeEquals_(rowToken, token)) {
        var noteId = String(data[r][sh.Note_ID] || "").trim();
        var ownerId = String(data[r][sh.Owner_ID] || "").trim();
        var liveMatch = findNoteByIdAndOwner_(ss, noteId, ownerId);

        if (liveMatch && liveMatch.status === "Trashed") {
          return jsonResponse_({ success: false, message: "This shared link is no longer active or could not be found." });
        }

        var noteObj = liveMatch && liveMatch.note
          ? liveMatch.note
          : buildShareNoteSnapshotFromRow_(data[r], sh);

        var versionNum = parseInt(data[r][sh.Version], 10);
        return jsonResponse_({
          success: true,
          data: {
            noteId: noteId,
            ownerName: cleanSheetText_(data[r][sh.Owner_Name], "SheetKeep User"),
            permission: normalizeSharePermission_(data[r][sh.Public_Permission]),
            note: noteObj,
            version: isNaN(versionNum) || versionNum < 1 ? 1 : versionNum,
            lastEditedBy: cleanSheetText_(data[r][sh.Last_Edited_By], "")
          }
        });
      }
    }

    return jsonResponse_({
      success: false,
      message: "This shared link is no longer active or could not be found."
    });
  } finally {
    if (lockAcquired) {
      try { lock.releaseLock(); } catch (e) {}
    }
  }
}

function handleGetNoteShare_(params) {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;

  try {
    lock.waitLock(SCHEMA_CONFIG.LOCK_TIMEOUT_MS);
    lockAcquired = true;

    var ss = ensureSchema_();
    var userId = String(params.userId || "").trim();
    var sessionToken = String(params.sessionToken || "").trim();
    var noteId = String(params.noteId || "").trim();

    var auth = getUserRowAndValidate_(ss, userId, sessionToken);
    if (!auth) {
      return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
    }
    if (!noteId) {
      return jsonResponse_({ success: false, message: "Note ID is required." });
    }

    var match = findShareRowByNote_(ss, noteId, userId);
    if (!match) {
      return jsonResponse_({
        success: true,
        data: {
          noteId: noteId,
          ownerId: userId,
          ownerName: cleanSheetText_(auth.rowData[auth.headerMap.Full_Name], "SheetKeep User"),
          ownerEmail: cleanSheetText_(auth.rowData[auth.headerMap.Email], "").toLowerCase(),
          publicEnabled: false,
          publicPermission: "view",
          publicToken: "",
          collaborators: getCollaboratorsForNote_(ss, noteId, userId),
          version: 1,
          lastEditedBy: ""
        }
      });
    }

    var liveMatch = findNoteByIdAndOwner_(ss, noteId, userId);
    return jsonResponse_({
      success: true,
      data: formatShareRecord_(ss, match.rowData, match.headerMap, liveMatch, null)
    });
  } finally {
    if (lockAcquired) {
      try { lock.releaseLock(); } catch (e) {}
    }
  }
}

function handleListShares_(params) {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;

  try {
    lock.waitLock(SCHEMA_CONFIG.LOCK_TIMEOUT_MS);
    lockAcquired = true;

    var ss = ensureSchema_();
    var userId = String(params.userId || "").trim();
    var sessionToken = String(params.sessionToken || "").trim();

    var auth = getUserRowAndValidate_(ss, userId, sessionToken);
    if (!auth) {
      return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
    }

    var userEmail = cleanSheetText_(auth.rowData[auth.headerMap.Email], "").trim().toLowerCase();

    var notesSheet = ss.getSheetByName("Notes_Data");
    var nh = getHeaderMap_(notesSheet);
    var nData = notesSheet.getDataRange().getValues();
    var notesMap = {};
    for (var nr = 1; nr < nData.length; nr++) {
      var nId = String(nData[nr][nh.Note_ID] || "").trim();
      var oId = String(nData[nr][nh.User_ID] || "").trim();
      if (!nId) continue;
      notesMap[oId + "::" + nId] = {
        status: (function (s) { return s === "Trashed" ? "Trashed" : (s === "Archived" ? "Archived" : "Active"); })(String(nData[nr][nh.Status] || "Active").trim()),
        note: {
          Title: cleanSheetText_(nData[nr][nh.Title], "Untitled Note"),
          Content: cleanSheetText_(nData[nr][nh.Content], ""),
          Category: cleanSheetText_(nData[nr][nh.Category], "General"),
          Color: normalizeColor_(nData[nr][nh.Color]),
          Updated_At: cleanSheetText_(nData[nr][nh.Updated_At], "")
        }
      };
    }

    var collabSheet = ss.getSheetByName("Note_Collaborators");
    var ch = getHeaderMap_(collabSheet);
    var cData = collabSheet.getDataRange().getValues();
    var collabsByKey = {};
    var sharedWithMeEntries = [];
    for (var cr = 1; cr < cData.length; cr++) {
      var cNoteId = String(cData[cr][ch.Note_ID] || "").trim();
      var cOwnerId = String(cData[cr][ch.Owner_ID] || "").trim();
      var cEmail = cleanSheetText_(cData[cr][ch.Collaborator_Email], "").trim().toLowerCase();
      if (!cNoteId || !cOwnerId || !cEmail) continue;
      var cPerm = normalizeSharePermission_(cData[cr][ch.Permission]);
      var key = cOwnerId + "::" + cNoteId;
      if (!collabsByKey[key]) collabsByKey[key] = [];
      collabsByKey[key].push({
        email: cEmail,
        permission: cPerm,
        addedAt: cleanSheetText_(cData[cr][ch.Added_At], "")
      });
      if (userEmail && cEmail === userEmail && cOwnerId !== userId) {
        sharedWithMeEntries.push({
          key: key,
          noteId: cNoteId,
          ownerId: cOwnerId,
          permission: cPerm
        });
      }
    }

    var shareSheet = ss.getSheetByName("Shared_Notes");
    var sh = getHeaderMap_(shareSheet);
    var sData = shareSheet.getDataRange().getValues();
    var shareByKey = {};
    var owned = [];

    for (var sr = 1; sr < sData.length; sr++) {
      var sNoteId = String(sData[sr][sh.Note_ID] || "").trim();
      var sOwnerId = String(sData[sr][sh.Owner_ID] || "").trim();
      if (!sNoteId || !sOwnerId) continue;
      var sKey = sOwnerId + "::" + sNoteId;
      var noteMatch = notesMap[sKey] || null;
      shareByKey[sKey] = { rowData: sData[sr], noteMatch: noteMatch };

      if (sOwnerId === userId) {
        if (noteMatch && noteMatch.status === "Trashed") continue;
        owned.push(formatShareRecord_(ss, sData[sr], sh, noteMatch, collabsByKey[sKey] || []));
      }
    }

    var sharedWithMe = [];
    for (var m = 0; m < sharedWithMeEntries.length; m++) {
      var entry = sharedWithMeEntries[m];
      var liveInfo = notesMap[entry.key] || null;
      if (liveInfo && liveInfo.status === "Trashed") continue;
      var shareInfo = shareByKey[entry.key] || null;
      if (!liveInfo && !shareInfo) continue;

      var noteObj = liveInfo && liveInfo.note
        ? liveInfo.note
        : buildShareNoteSnapshotFromRow_(shareInfo.rowData, sh);

      var sVer = shareInfo ? parseInt(shareInfo.rowData[sh.Version], 10) : 1;
      sharedWithMe.push({
        noteId: entry.noteId,
        ownerId: entry.ownerId,
        ownerName: shareInfo ? cleanSheetText_(shareInfo.rowData[sh.Owner_Name], "SheetKeep User") : "SheetKeep User",
        ownerEmail: shareInfo ? cleanSheetText_(shareInfo.rowData[sh.Owner_Email], "") : "",
        permission: entry.permission,
        note: noteObj,
        version: isNaN(sVer) || sVer < 1 ? 1 : sVer,
        lastEditedBy: shareInfo ? cleanSheetText_(shareInfo.rowData[sh.Last_Edited_By], "") : "",
        updatedAt: shareInfo ? cleanSheetText_(shareInfo.rowData[sh.Updated_At], "") : (noteObj.Updated_At || "")
      });
    }

    return jsonResponse_({
      success: true,
      data: {
        owned: owned,
        sharedWithMe: sharedWithMe
      }
    });
  } finally {
    if (lockAcquired) {
      try { lock.releaseLock(); } catch (e) {}
    }
  }
}

function handleUpdateShare_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var noteId = String(params.noteId || "").trim();

  var auth = getUserRowAndValidate_(ss, userId, sessionToken);
  if (!auth) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }
  if (!noteId) {
    return jsonResponse_({ success: false, message: "Note ID is required." });
  }

  var result = upsertShareRowForNote_(ss, auth, noteId, params);
  if (result.error) {
    return jsonResponse_({ success: false, message: result.error });
  }
  return jsonResponse_({
    success: true,
    message: "Sharing settings updated.",
    data: result.record
  });
}

function handleAddCollaborator_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var noteId = String(params.noteId || "").trim();
  var email = String(params.email || "").trim().toLowerCase();
  var permission = normalizeSharePermission_(params.permission);

  var auth = getUserRowAndValidate_(ss, userId, sessionToken);
  if (!auth) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }
  if (!noteId) {
    return jsonResponse_({ success: false, message: "Note ID is required." });
  }
  if (!email || email.length < 3 || email.length > 160) {
    return jsonResponse_({ success: false, message: "Enter a valid email address or username." });
  }

  var ownerEmail = cleanSheetText_(auth.rowData[auth.headerMap.Email], "").trim().toLowerCase();
  if (ownerEmail && email === ownerEmail) {
    return jsonResponse_({ success: false, message: "You already own this note." });
  }

  var shareEnsure = upsertShareRowForNote_(ss, auth, noteId, params);
  if (shareEnsure.error) {
    return jsonResponse_({ success: false, message: shareEnsure.error });
  }

  var collabSheet = ss.getSheetByName("Note_Collaborators");
  var ch = getHeaderMap_(collabSheet);
  var data = collabSheet.getDataRange().getValues();
  var existingRowIdx = -1;
  var existingCount = 0;

  for (var r = 1; r < data.length; r++) {
    if (
      String(data[r][ch.Note_ID] || "").trim() === noteId &&
      String(data[r][ch.Owner_ID] || "").trim() === userId
    ) {
      existingCount++;
      if (cleanSheetText_(data[r][ch.Collaborator_Email], "").trim().toLowerCase() === email) {
        existingRowIdx = r + 1;
      }
    }
  }

  var istNow = getISTNow_();
  if (existingRowIdx !== -1) {
    collabSheet.getRange(existingRowIdx, ch.Permission + 1).setNumberFormat("@").setValue(permission);
  } else {
    if (existingCount >= SCHEMA_CONFIG.MAX_COLLABORATORS) {
      return jsonResponse_({ success: false, message: "Collaborator limit reached for this note." });
    }
    var collabId = "COL_" + Utilities.getUuid().replace(/-/g, "").substring(0, 12);
    var newRow = buildRowFromObject_(ch, {
      Collab_ID: collabId,
      Note_ID: noteId,
      Owner_ID: userId,
      Collaborator_Email: email,
      Permission: permission,
      Added_At: istNow
    });
    appendPlainTextRow_(collabSheet, newRow);
  }

  var refreshed = findShareRowByNote_(ss, noteId, userId);
  var liveMatch = findNoteByIdAndOwner_(ss, noteId, userId);
  return jsonResponse_({
    success: true,
    data: formatShareRecord_(ss, refreshed.rowData, refreshed.headerMap, liveMatch, null)
  });
}

function handleRemoveCollaborator_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var noteId = String(params.noteId || "").trim();
  var email = String(params.email || "").trim().toLowerCase();

  var auth = getUserRowAndValidate_(ss, userId, sessionToken);
  if (!auth) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }
  if (!noteId || !email) {
    return jsonResponse_({ success: false, message: "Note ID and collaborator email are required." });
  }

  var collabSheet = ss.getSheetByName("Note_Collaborators");
  var ch = getHeaderMap_(collabSheet);
  var data = collabSheet.getDataRange().getValues();
  for (var r = data.length - 1; r >= 1; r--) {
    if (
      String(data[r][ch.Note_ID] || "").trim() === noteId &&
      String(data[r][ch.Owner_ID] || "").trim() === userId &&
      cleanSheetText_(data[r][ch.Collaborator_Email], "").trim().toLowerCase() === email
    ) {
      collabSheet.deleteRow(r + 1);
    }
  }

  var shareMatch = findShareRowByNote_(ss, noteId, userId);
  if (!shareMatch) {
    return jsonResponse_({
      success: true,
      data: {
        noteId: noteId,
        ownerId: userId,
        publicEnabled: false,
        publicPermission: "view",
        publicToken: "",
        collaborators: []
      }
    });
  }

  var liveMatch = findNoteByIdAndOwner_(ss, noteId, userId);
  return jsonResponse_({
    success: true,
    data: formatShareRecord_(ss, shareMatch.rowData, shareMatch.headerMap, liveMatch, null)
  });
}

function handleEditPublicShare_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var token = String(params.token || "").trim();
  if (!token || token === SCHEMA_CONFIG.DEFAULT_VALUE) {
    return jsonResponse_({ success: false, message: "This shared link is no longer active or could not be found." });
  }

  var title = String(params.title || "").trim();
  var category = String(params.category || "").trim() || "General";
  var content = String(params.content || "").trim();
  if (!title && !content) {
    return jsonResponse_({ success: false, message: "Note must have a title or content." });
  }

  var shareSheet = ss.getSheetByName("Shared_Notes");
  var sh = getHeaderMap_(shareSheet);
  var sData = shareSheet.getDataRange().getValues();

  for (var r = 1; r < sData.length; r++) {
    var enabled = normalizePinned_(sData[r][sh.Public_Enabled]);
    var rowToken = cleanSheetText_(sData[r][sh.Public_Token], "").trim();
    if (!enabled || !rowToken) continue;
    if (!timingSafeEquals_(rowToken, token)) continue;

    if (normalizeSharePermission_(sData[r][sh.Public_Permission]) !== "edit") {
      return jsonResponse_({ success: false, message: "This link is view-only." });
    }

    var noteId = String(sData[r][sh.Note_ID] || "").trim();
    var ownerId = String(sData[r][sh.Owner_ID] || "").trim();
    var liveMatch = findNoteByIdAndOwner_(ss, noteId, ownerId);
    if (liveMatch && liveMatch.status === "Trashed") {
      return jsonResponse_({ success: false, message: "This shared link is no longer active or could not be found." });
    }

    var finalTitle = title || "Untitled Note";
    var istNow = getISTNow_();
    var editorName = String(params.editorName || "Shared link editor").trim().slice(0, 60) || "Shared link editor";
    var nextColor = liveMatch && liveMatch.note ? liveMatch.note.Color : normalizeColor_(sData[r][sh.Note_Color]);

    if (liveMatch) {
      var nh = liveMatch.headerMap;
      liveMatch.sheet.getRange(liveMatch.rowIndex, nh.Title + 1).setNumberFormat("@").setValue(finalTitle);
      liveMatch.sheet.getRange(liveMatch.rowIndex, nh.Category + 1).setNumberFormat("@").setValue(category);
      liveMatch.sheet.getRange(liveMatch.rowIndex, nh.Content + 1).setNumberFormat("@").setValue(content || SCHEMA_CONFIG.DEFAULT_VALUE);
      liveMatch.sheet.getRange(liveMatch.rowIndex, nh.Updated_At + 1).setNumberFormat("@").setValue(istNow);
    }

    var curVer = parseInt(sData[r][sh.Version], 10);
    var nextVer = (isNaN(curVer) || curVer < 1 ? 1 : curVer) + 1;
    var sRowIdx = r + 1;
    shareSheet.getRange(sRowIdx, sh.Note_Title + 1).setNumberFormat("@").setValue(finalTitle);
    shareSheet.getRange(sRowIdx, sh.Note_Category + 1).setNumberFormat("@").setValue(category);
    shareSheet.getRange(sRowIdx, sh.Note_Content + 1).setNumberFormat("@").setValue(content || SCHEMA_CONFIG.DEFAULT_VALUE);
    shareSheet.getRange(sRowIdx, sh.Note_Updated_At + 1).setNumberFormat("@").setValue(istNow);
    shareSheet.getRange(sRowIdx, sh.Version + 1).setNumberFormat("@").setValue(String(nextVer));
    shareSheet.getRange(sRowIdx, sh.Last_Edited_By + 1).setNumberFormat("@").setValue(editorName);
    shareSheet.getRange(sRowIdx, sh.Updated_At + 1).setNumberFormat("@").setValue(istNow);

    return jsonResponse_({
      success: true,
      message: "Saved successfully.",
      data: {
        noteId: noteId,
        ownerName: cleanSheetText_(sData[r][sh.Owner_Name], "SheetKeep User"),
        permission: "edit",
        note: {
          Title: finalTitle,
          Content: content,
          Category: category,
          Color: nextColor,
          Updated_At: istNow
        },
        version: nextVer,
        lastEditedBy: editorName
      }
    });
  }

  return jsonResponse_({ success: false, message: "This shared link is no longer active or could not be found." });
}

function handleEditCollaboratorNote_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var ownerId = String(params.ownerId || "").trim();
  var noteId = String(params.noteId || "").trim();

  var auth = getUserRowAndValidate_(ss, userId, sessionToken);
  if (!auth) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }
  if (!ownerId || !noteId) {
    return jsonResponse_({ success: false, message: "Owner ID and Note ID are required." });
  }

  var title = String(params.title || "").trim();
  var category = String(params.category || "").trim() || "General";
  var content = String(params.content || "").trim();
  if (!title && !content) {
    return jsonResponse_({ success: false, message: "Note must have a title or content." });
  }

  var userEmail = cleanSheetText_(auth.rowData[auth.headerMap.Email], "").trim().toLowerCase();
  var userName = cleanSheetText_(auth.rowData[auth.headerMap.Full_Name], userEmail || "Collaborator");

  var collabSheet = ss.getSheetByName("Note_Collaborators");
  var ch = getHeaderMap_(collabSheet);
  var cData = collabSheet.getDataRange().getValues();
  var hasEditPermission = false;

  for (var cr = 1; cr < cData.length; cr++) {
    if (
      String(cData[cr][ch.Note_ID] || "").trim() === noteId &&
      String(cData[cr][ch.Owner_ID] || "").trim() === ownerId &&
      cleanSheetText_(cData[cr][ch.Collaborator_Email], "").trim().toLowerCase() === userEmail
    ) {
      if (normalizeSharePermission_(cData[cr][ch.Permission]) === "edit") {
        hasEditPermission = true;
      }
      break;
    }
  }

  if (!hasEditPermission) {
    return jsonResponse_({ success: false, message: "You do not have edit permission for this note." });
  }

  var liveMatch = findNoteByIdAndOwner_(ss, noteId, ownerId);
  if (liveMatch && liveMatch.status === "Trashed") {
    return jsonResponse_({ success: false, message: "This shared note is no longer available." });
  }

  var finalTitle = title || "Untitled Note";
  var istNow = getISTNow_();
  var nextColor = liveMatch && liveMatch.note ? liveMatch.note.Color : "white";

  if (liveMatch) {
    var nh = liveMatch.headerMap;
    liveMatch.sheet.getRange(liveMatch.rowIndex, nh.Title + 1).setNumberFormat("@").setValue(finalTitle);
    liveMatch.sheet.getRange(liveMatch.rowIndex, nh.Category + 1).setNumberFormat("@").setValue(category);
    liveMatch.sheet.getRange(liveMatch.rowIndex, nh.Content + 1).setNumberFormat("@").setValue(content || SCHEMA_CONFIG.DEFAULT_VALUE);
    liveMatch.sheet.getRange(liveMatch.rowIndex, nh.Updated_At + 1).setNumberFormat("@").setValue(istNow);
  }

  var shareMatch = findShareRowByNote_(ss, noteId, ownerId);
  var nextVer = 2;
  if (shareMatch) {
    var sSheet = shareMatch.sheet;
    var sh = shareMatch.headerMap;
    var sRowIdx = shareMatch.rowIndex;
    var curVer = parseInt(shareMatch.rowData[sh.Version], 10);
    nextVer = (isNaN(curVer) || curVer < 1 ? 1 : curVer) + 1;
    if (!liveMatch) nextColor = normalizeColor_(shareMatch.rowData[sh.Note_Color]);
    sSheet.getRange(sRowIdx, sh.Note_Title + 1).setNumberFormat("@").setValue(finalTitle);
    sSheet.getRange(sRowIdx, sh.Note_Category + 1).setNumberFormat("@").setValue(category);
    sSheet.getRange(sRowIdx, sh.Note_Content + 1).setNumberFormat("@").setValue(content || SCHEMA_CONFIG.DEFAULT_VALUE);
    sSheet.getRange(sRowIdx, sh.Note_Updated_At + 1).setNumberFormat("@").setValue(istNow);
    sSheet.getRange(sRowIdx, sh.Version + 1).setNumberFormat("@").setValue(String(nextVer));
    sSheet.getRange(sRowIdx, sh.Last_Edited_By + 1).setNumberFormat("@").setValue(userName);
    sSheet.getRange(sRowIdx, sh.Updated_At + 1).setNumberFormat("@").setValue(istNow);
  }

  return jsonResponse_({
    success: true,
    message: "Saved successfully.",
    data: {
      noteId: noteId,
      ownerId: ownerId,
      permission: "edit",
      note: {
        Title: finalTitle,
        Content: content,
        Category: category,
        Color: nextColor,
        Updated_At: istNow
      },
      version: nextVer,
      lastEditedBy: userName
    }
  });
}

function handleDeleteShare_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();
  var noteId = String(params.noteId || "").trim();

  if (!validateSession_(ss, userId, sessionToken)) {
    return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
  }
  if (!noteId) {
    return jsonResponse_({ success: false, message: "Note ID is required." });
  }

  cleanupSharesForNote_(ss, noteId, userId);
  return jsonResponse_({ success: true });
}

/* ============================================================================
 * 8. JSON RESPONSE HELPER
 * ========================================================================== */

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ============================================================================
 * 9. ONESIGNAL AUTO REMINDER NOTIFICATION SYSTEM (IST + v16 REST API)
 * ============================================================================ */

function getOneSignalConfig_() {
  var props = null;
  try {
    props = PropertiesService.getScriptProperties();
  } catch (e) {}
  var propAppId = props ? cleanSheetString_(props.getProperty("ONESIGNAL_APP_ID")) : "";
  var restApiKey = props ? cleanSheetString_(props.getProperty("ONESIGNAL_REST_API_KEY")) : "";
  return {
    appId: propAppId || "a3352f2b-4b7c-4881-9e04-8408185d504c",
    restApiKey: restApiKey
  };
}

function logReminderDiagnostic_(level, message, details) {
  var line = "[SheetKeep Reminder] " + message + (details ? " | " + JSON.stringify(details) : "");
  try {
    if (level === "error" && typeof console !== "undefined" && console.error) {
      console.error(line);
    } else if (typeof console !== "undefined" && console.log) {
      console.log(line);
    }
  } catch (e) {}
  try {
    if (typeof Logger !== "undefined" && Logger.log) {
      Logger.log(line);
    }
  } catch (e) {}
}

function checkAndSendOneSignalReminders() {
  ensureSchema_();

  var cfg = getOneSignalConfig_();
  var appId = cfg.appId;
  var restApiKey = cfg.restApiKey;

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("Notes_Data");
  var summary = {
    ok: true,
    checked: 0,
    sent: 0,
    failed: 0,
    missingSubId: 0,
    nowIST: formatISTFromMillis_(Date.now()),
    errors: []
  };

  if (!sheet) {
    var noSheetMsg = "Notes_Data sheet not found.";
    logReminderDiagnostic_("error", noSheetMsg, summary);
    summary.ok = false;
    summary.errors.push(noSheetMsg);
    return summary;
  }

  var data = sheet.getDataRange().getValues();
  if (data.length < 2) return summary;

  var h = getHeaderMap_(sheet);
  if (h.Reminder_At === undefined || h.Subscription_ID === undefined || h.Reminder_Sent === undefined) {
    var missingColsMsg = "Required columns missing in Notes_Data (Reminder_At, Subscription_ID, Reminder_Sent).";
    logReminderDiagnostic_("error", missingColsMsg, summary);
    summary.ok = false;
    summary.errors.push(missingColsMsg);
    return summary;
  }

  var nowMs = Date.now();
  summary.nowIST = formatISTFromMillis_(nowMs);

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var status = h.Status !== undefined ? String(row[h.Status] || "").trim() : "Active";
    if (status !== "Active") continue;

    var reminderMs = parseReminderToISTMillis_(row[h.Reminder_At]);
    if (reminderMs === null) continue;

    var alreadySent = cleanSheetString_(row[h.Reminder_Sent]);
    if (alreadySent === "Yes" || alreadySent === "Failed") continue;

    summary.checked++;
    if (nowMs < reminderMs) continue;

    var noteId = h.Note_ID !== undefined ? cleanSheetString_(row[h.Note_ID]) : ("ROW_" + (i + 1));
    var reminderIST = formatISTFromMillis_(reminderMs);
    var subId = cleanSheetString_(row[h.Subscription_ID]);

    if (!subId) {
      var missingSubMsg = "Missing Subscription_ID in Google Sheet — enable notifications on your device and re-save the reminder.";
      summary.missingSubId++;
      summary.errors.push({ noteId: noteId, row: i + 1, reminderIST: reminderIST, error: missingSubMsg });
      if (h.Reminder_Error !== undefined) {
        sheet.getRange(i + 1, h.Reminder_Error + 1).setNumberFormat("@").setValue(missingSubMsg);
      }
      sheet.getRange(i + 1, h.Reminder_Sent + 1).setNumberFormat("@").setValue("No");
      logReminderDiagnostic_("error", missingSubMsg, { noteId: noteId, row: i + 1, nowIST: summary.nowIST, reminderIST: reminderIST });
      continue;
    }

    if (!restApiKey) {
      var missingKeyMsg = "Missing ONESIGNAL_REST_API_KEY in Apps Script Project Settings -> Script Properties.";
      summary.ok = false;
      summary.failed++;
      summary.errors.push({ noteId: noteId, row: i + 1, reminderIST: reminderIST, error: missingKeyMsg });
      if (h.Reminder_Error !== undefined) {
        sheet.getRange(i + 1, h.Reminder_Error + 1).setNumberFormat("@").setValue(missingKeyMsg);
      }
      // Keep Reminder_Sent as "No" so adding the Script Property allows automatic retry on next trigger run
      sheet.getRange(i + 1, h.Reminder_Sent + 1).setNumberFormat("@").setValue("No");
      logReminderDiagnostic_("error", missingKeyMsg, { noteId: noteId, row: i + 1, nowIST: summary.nowIST, reminderIST: reminderIST });
      continue;
    }

    var noteTitle = (h.Title !== undefined && cleanSheetString_(row[h.Title])) || "SheetKeep Reminder";
    var noteBody = (h.Content !== undefined && cleanSheetString_(row[h.Content])) || "Aapka reminder time ho gaya hai!";

    var result = sendOneSignalPush_(appId, restApiKey, subId, noteTitle, noteBody);
    if (result.ok) {
      sheet.getRange(i + 1, h.Reminder_Sent + 1).setNumberFormat("@").setValue("Yes");
      if (h.Reminder_Error !== undefined) {
        sheet.getRange(i + 1, h.Reminder_Error + 1).setNumberFormat("@").setValue(SCHEMA_CONFIG.DEFAULT_VALUE);
      }
      summary.sent++;
      logReminderDiagnostic_("info", "Notification sent successfully", {
        noteId: noteId,
        row: i + 1,
        notificationId: result.notificationId,
        subId: subId,
        nowIST: summary.nowIST,
        reminderIST: reminderIST
      });
    } else {
      sheet.getRange(i + 1, h.Reminder_Sent + 1).setNumberFormat("@").setValue("Failed");
      if (h.Reminder_Error !== undefined) {
        sheet.getRange(i + 1, h.Reminder_Error + 1).setNumberFormat("@").setValue(result.error);
      }
      summary.ok = false;
      summary.failed++;
      summary.errors.push({
        noteId: noteId,
        row: i + 1,
        subId: subId,
        statusCode: result.statusCode,
        reminderIST: reminderIST,
        error: result.error
      });
      logReminderDiagnostic_("error", "Notification FAILED", {
        noteId: noteId,
        row: i + 1,
        subId: subId,
        statusCode: result.statusCode,
        nowIST: summary.nowIST,
        reminderIST: reminderIST,
        error: result.error,
        responseBody: result.responseBody
      });
    }
  }

  return summary;
}

function sendOneSignalPush_(appId, restApiKey, subscriptionId, heading, content) {
  var cleanKey = cleanSheetString_(restApiKey);
  var cleanSubId = cleanSheetString_(subscriptionId);
  if (!cleanKey) {
    return {
      ok: false,
      statusCode: 0,
      notificationId: "",
      error: "Missing ONESIGNAL_REST_API_KEY in Apps Script Project Settings -> Script Properties.",
      responseBody: ""
    };
  }
  if (!cleanSubId) {
    return {
      ok: false,
      statusCode: 0,
      notificationId: "",
      error: "Missing Subscription_ID.",
      responseBody: ""
    };
  }

  var url = "https://api.onesignal.com/notifications";
  var payload = {
    app_id: appId,
    target_channel: "push",
    include_subscription_ids: [cleanSubId],
    headings: { en: heading },
    contents: { en: content },
    url: "https://voxiodev.github.io/SheetKeep/"
  };

  var options = {
    method: "post",
    contentType: "application/json",
    headers: {
      "Authorization": "Key " + cleanKey,
      "Accept": "application/json"
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  try {
    var response = UrlFetchApp.fetch(url, options);
    var code = response.getResponseCode();
    var bodyText = "";
    try {
      bodyText = String(response.getContentText() || "");
    } catch (readErr) {
      bodyText = "";
    }

    var parsed = null;
    try {
      parsed = bodyText ? JSON.parse(bodyText) : null;
    } catch (jsonErr) {
      parsed = null;
    }

    if (code < 200 || code >= 300) {
      var httpErrDetail = parsed && parsed.errors
        ? JSON.stringify(parsed.errors)
        : bodyText.slice(0, 300);
      return {
        ok: false,
        statusCode: code,
        notificationId: "",
        error: "OneSignal HTTP " + code + ": " + (httpErrDetail || "Empty error response"),
        responseBody: bodyText.slice(0, 500)
      };
    }

    if (parsed && parsed.errors && (Array.isArray(parsed.errors) ? parsed.errors.length > 0 : Boolean(parsed.errors))) {
      return {
        ok: false,
        statusCode: code,
        notificationId: parsed.id ? String(parsed.id) : "",
        error: "OneSignal rejected notification: " + JSON.stringify(parsed.errors),
        responseBody: bodyText.slice(0, 500)
      };
    }

    var notificationId = parsed && parsed.id ? String(parsed.id).trim() : "";
    if (!notificationId) {
      return {
        ok: false,
        statusCode: code,
        notificationId: "",
        error: "OneSignal returned no notification id (check if Subscription_ID is active/subscribed): " + bodyText.slice(0, 300),
        responseBody: bodyText.slice(0, 500)
      };
    }

    return {
      ok: true,
      statusCode: code,
      notificationId: notificationId,
      error: "",
      responseBody: bodyText.slice(0, 500)
    };
  } catch (e) {
    return {
      ok: false,
      statusCode: 0,
      notificationId: "",
      error: "UrlFetchApp error: " + (e && e.message ? e.message : String(e)),
      responseBody: ""
    };
  }
}