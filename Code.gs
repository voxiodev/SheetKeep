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
  ALLOWED_COLORS: ["white", "yellow", "mint", "sky", "lavender", "peach"],
  ALLOWED_THEMES: ["dark", "light"],
  SHEETS: {
    Users_Data: [
      "User_ID",
      "Full_Name",
      "Email",
      "Password_Hash",
      "PIN_Hash",
      "Session_Token",
      "Created_At",
      "Theme"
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
      "Pinned"
    ],
    User_Sessions: [
      "Token",
      "User_ID",
      "Created_At"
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
        message: "SheetKeep Apps Script API is online.",
        serverTimeIST: getISTNow_()
      });
    }

    if (action === "fetch") {
      return handleFetchNotes_(params);
    }

    return jsonResponse_({
      success: false,
      message: "Unsupported GET action: " + action
    });
  } catch (err) {
    return jsonResponse_({
      success: false,
      message: "Server error: " + (err && err.message ? err.message : String(err))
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
          message: "SheetKeep Apps Script API is online.",
          serverTimeIST: getISTNow_()
        });
      case "fetch":
        return handleFetchNotes_(params);
      case "signup":
        return handleSignup_(params);
      case "login":
        return handleLogin_(params);
      case "reset_password":
        return handleResetPassword_(params);
      case "logout":
        return handleLogout_(params);
      case "set_theme":
        return handleSetTheme_(params);
      case "add":
        return handleAddNote_(params);
      case "edit":
        return handleEditNote_(params);
      case "trash":
        return handleTrashNote_(params);
      case "restore":
        return handleRestoreNote_(params);
      case "delete":
        return handleDeleteNoteForever_(params);
      case "reorder":
        return handleReorderNotes_(params);
      case "pin":
        return handlePinNote_(params);
      default:
        return jsonResponse_({
          success: false,
          message: "Unsupported POST action: " + action
        });
    }
  } catch (err) {
    return jsonResponse_({
      success: false,
      message: "Write error: " + (err && err.message ? err.message : String(err))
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
  var h = getHeaderMap_(usersSheet);
  var data = usersSheet.getDataRange().getValues();

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][h.User_ID]).trim() === cleanUserId) {
      var storedToken = String(data[r][h.Session_Token] || "").trim();
      var matchesPrimary = storedToken !== SCHEMA_CONFIG.DEFAULT_VALUE && timingSafeEquals_(storedToken, cleanToken);
      if (matchesPrimary || hasValidDeviceSession_(ss, cleanUserId, cleanToken)) {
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
        notesSheet.deleteRow(r + 1);
        purged++;
      }
    }
  }
  return purged;
}

/* ============================================================================
 * 5. AUTHENTICATION & USER PREFERENCES HANDLERS
 * ========================================================================== */

function handleSignup_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var fullName = String(params.fullName || "").trim();
  var email = String(params.email || "").trim().toLowerCase();
  var password = String(params.password || "");
  var pin = String(params.pin || "").trim();
  var theme = normalizeTheme_(params.theme);

  if (fullName.length < 2) {
    return jsonResponse_({ success: false, message: "Full name must be at least 2 characters." });
  }
  if (email.length < 3) {
    return jsonResponse_({ success: false, message: "Please enter a valid email or username." });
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
    if (String(data[r][h.Email] || "").trim().toLowerCase() === email) {
      return jsonResponse_({ success: false, message: "An account with this email or username already exists." });
    }
  }

  var userId = "USR_" + Utilities.getUuid().replace(/-/g, "").substring(0, 12);
  var sessionToken = Utilities.getUuid();
  var createdAt = getISTNow_();

  var newRow = buildRowFromObject_(h, {
    User_ID: userId,
    Full_Name: fullName,
    Email: email,
    Password_Hash: sha256Hex_(password),
    PIN_Hash: sha256Hex_(pin),
    Session_Token: sessionToken,
    Created_At: createdAt,
    Theme: theme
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
      sessionToken: sessionToken,
      theme: theme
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

  var usersSheet = ss.getSheetByName("Users_Data");
  var h = getHeaderMap_(usersSheet);
  var data = usersSheet.getDataRange().getValues();
  var incomingHash = sha256Hex_(password);

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][h.Email] || "").trim().toLowerCase() === email) {
      var storedHash = String(data[r][h.Password_Hash] || "").trim();
      if (!timingSafeEquals_(storedHash, incomingHash)) {
        return jsonResponse_({ success: false, message: "Invalid credentials." });
      }

      var userId = String(data[r][h.User_ID]).trim();
      var fullName = String(data[r][h.Full_Name]).trim();
      var theme = h.Theme !== undefined ? normalizeTheme_(data[r][h.Theme]) : "dark";
      var sessionToken = Utilities.getUuid();

      usersSheet.getRange(r + 1, h.Session_Token + 1).setNumberFormat("@").setValue(sessionToken);
      registerDeviceSession_(ss, userId, sessionToken);

      var purgedCount = purgeExpiredTrash_(ss, userId);

      return jsonResponse_({
        success: true,
        message: "Signed in successfully.",
        purgedCount: purgedCount,
        data: {
          userId: userId,
          fullName: fullName,
          email: email,
          sessionToken: sessionToken,
          theme: theme
        }
      });
    }
  }

  return jsonResponse_({ success: false, message: "Account not found." });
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

  var usersSheet = ss.getSheetByName("Users_Data");
  var h = getHeaderMap_(usersSheet);
  var data = usersSheet.getDataRange().getValues();
  var incomingPinHash = sha256Hex_(pin);

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][h.Email] || "").trim().toLowerCase() === email) {
      var storedPinHash = String(data[r][h.PIN_Hash] || "").trim();
      if (!timingSafeEquals_(storedPinHash, incomingPinHash)) {
        return jsonResponse_({ success: false, message: "Security PIN does not match." });
      }

      var resetUid = String(data[r][h.User_ID]).trim();
      usersSheet.getRange(r + 1, h.Password_Hash + 1).setNumberFormat("@").setValue(sha256Hex_(newPassword));
      usersSheet.getRange(r + 1, h.Session_Token + 1).setNumberFormat("@").setValue(SCHEMA_CONFIG.DEFAULT_VALUE);
      revokeDeviceSession_(ss, resetUid, "", true);

      return jsonResponse_({
        success: true,
        message: "Password updated successfully. Please sign in with your new password."
      });
    }
  }

  return jsonResponse_({ success: false, message: "Account not found." });
}

function handleLogout_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var userId = String(params.userId || "").trim();
  var sessionToken = String(params.sessionToken || "").trim();

  var auth = getUserRowAndValidate_(ss, userId, sessionToken);
  if (!auth) {
    return jsonResponse_({ success: true });
  }

  revokeDeviceSession_(ss, userId, sessionToken, false);
  var primaryTok = String(auth.rowData[auth.headerMap.Session_Token] || "").trim();
  if (timingSafeEquals_(primaryTok, sessionToken)) {
    auth.sheet
      .getRange(auth.rowIndex, auth.headerMap.Session_Token + 1)
      .setValue(SCHEMA_CONFIG.DEFAULT_VALUE);
  }

  return jsonResponse_({ success: true });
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
      return jsonResponse_({ success: false, message: "Unauthorized: Invalid session." });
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
        Status: String(data[r][h.Status] || "Active") === "Trashed" ? "Trashed" : "Active",
        Trashed_At: String(data[r][h.Trashed_At] || SCHEMA_CONFIG.DEFAULT_VALUE),
        Sort_Order: isNaN(sortNum) ? r : sortNum,
        Pinned: isPinned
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

  if (!title && !content) {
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
    Pinned: pinned ? "true" : "false"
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
      Pinned: pinned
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
      notesSheet.getRange(r + 1, h.Updated_At + 1).setNumberFormat("@").setValue(istNow);

      return jsonResponse_({
        success: true,
        data: {
          Note_ID: noteId,
          User_ID: userId,
          Date_Time: String(data[r][h.Date_Time]),
          Updated_At: istNow,
          Title: String(data[r][h.Title]),
          Category: String(data[r][h.Category]),
          Content: data[r][h.Content] === SCHEMA_CONFIG.DEFAULT_VALUE ? "" : String(data[r][h.Content]),
          Color: normalizeColor_(data[r][h.Color]),
          Status: String(data[r][h.Status]) === "Trashed" ? "Trashed" : "Active",
          Trashed_At: String(data[r][h.Trashed_At]),
          Sort_Order: parseInt(data[r][h.Sort_Order], 10) || 0,
          Pinned: h.Pinned !== undefined ? normalizePinned_(data[r][h.Pinned]) : false
        }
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
      notesSheet.getRange(r + 1, h.Trashed_At + 1).setNumberFormat("@").setValue(istNow);
      notesSheet.getRange(r + 1, h.Updated_At + 1).setNumberFormat("@").setValue(istNow);
      return jsonResponse_({ success: true, message: "Moved to Recycle Bin." });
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
      notesSheet.deleteRow(r + 1);
      return jsonResponse_({ success: true, message: "Note permanently deleted." });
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
 * 7. JSON RESPONSE HELPER
 * ========================================================================== */

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
