(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.SheetKeepUtils = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : window, function () {
  "use strict";

  const DEFAULT_STORAGE_QUOTA_BYTES = 5 * 1024 * 1024; // 5 MB local workspace budget

  function computeNotesByteSize(notes) {
    const json = JSON.stringify(Array.isArray(notes) ? notes : []);
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(json).length;
    }
    return json.length;
  }

  function formatStorageBytes(bytes) {
    const safeBytes = Math.max(0, Number(bytes) || 0);
    if (safeBytes < 1024) {
      return safeBytes + " B";
    }
    if (safeBytes < 1024 * 1024) {
      return (safeBytes / 1024).toFixed(1) + " KB";
    }
    return (safeBytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  function computeStoragePercent(bytes, quotaBytes) {
    const safeBytes = Math.max(0, Number(bytes) || 0);
    const quota = Number(quotaBytes) > 0 ? Number(quotaBytes) : DEFAULT_STORAGE_QUOTA_BYTES;
    if (safeBytes === 0) return 2;
    const raw = (safeBytes / quota) * 100;
    return Number(Math.min(100, Math.max(2, raw)).toFixed(1));
  }

  function escapeCsvCell(value) {
    let str = value === null || value === undefined ? "" : String(value);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = "'" + str;
    }
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function buildNotesCsv(notes) {
    const headers = [
      "Note_ID",
      "Title",
      "Category",
      "Content",
      "Color",
      "Status",
      "Sort_Order",
      "Created_At",
      "Updated_At",
      "Trashed_At",
      "Reminder_At"
    ];
    const rows = [headers.join(",")];
    const list = Array.isArray(notes) ? notes : [];
    list.forEach(function (note) {
      const row = headers.map(function (key) {
        return escapeCsvCell(note && note[key] !== undefined ? note[key] : "");
      });
      rows.push(row.join(","));
    });
    return rows.join("\r\n");
  }

  function buildNotesJson(notes, meta) {
    const list = Array.isArray(notes) ? notes : [];
    const payload = {
      app: "SheetKeep",
      exportedAt: meta && meta.exportedAt ? meta.exportedAt : new Date().toISOString(),
      userId: meta && meta.userId ? meta.userId : "",
      totalNotes: list.length,
      notes: list
    };
    return JSON.stringify(payload, null, 2);
  }

  function isNotePinned(note) {
    if (!note || typeof note !== "object") return false;
    return (
      note.Pinned === true ||
      note.Pinned === 1 ||
      String(note.Pinned || "").trim().toLowerCase() === "true" ||
      String(note.Pinned || "").trim() === "1"
    );
  }

  function sortActiveNotes(notes) {
    const list = Array.isArray(notes) ? notes.slice() : [];
    return list.sort(function (a, b) {
      const aRem = normalizeReminderAt(a && a.Reminder_At);
      const bRem = normalizeReminderAt(b && b.Reminder_At);
      const aHasRem = aRem ? 1 : 0;
      const bHasRem = bRem ? 1 : 0;
      if (aHasRem !== bHasRem) {
        return bHasRem - aHasRem;
      }
      if (aHasRem && bHasRem) {
        const aTime = new Date(aRem).getTime();
        const bTime = new Date(bRem).getTime();
        if (aTime !== bTime) {
          return aTime - bTime;
        }
      }
      const aPinned = isNotePinned(a) ? 1 : 0;
      const bPinned = isNotePinned(b) ? 1 : 0;
      if (aPinned !== bPinned) {
        return bPinned - aPinned;
      }
      const aOrder = Number(a && a.Sort_Order);
      const bOrder = Number(b && b.Sort_Order);
      const safeA = Number.isFinite(aOrder) ? aOrder : 0;
      const safeB = Number.isFinite(bOrder) ? bOrder : 0;
      return safeA - safeB;
    });
  }

  function mergePinOverrides(notes, pinOverrides) {
    const list = Array.isArray(notes) ? notes : [];
    const map = pinOverrides && typeof pinOverrides === "object" ? pinOverrides : {};
    return list.map(function (note) {
      if (!note || typeof note !== "object") return note;
      const id = String(note.Note_ID || "");
      const hasOverride = Object.prototype.hasOwnProperty.call(map, id);
      if (note.Status === "Trashed") {
        return Object.assign({}, note, { Pinned: false });
      }
      if (hasOverride) {
        return Object.assign({}, note, { Pinned: Boolean(map[id]) });
      }
      return Object.assign({}, note, { Pinned: isNotePinned(note) });
    });
  }

  function buildSharePayload(note) {
    const item = note && typeof note === "object" ? note : {};
    const title = String(item.Title || "").trim() || "Untitled Note";
    const category = String(item.Category || "").trim();
    const content = String(item.Content || "").trim();
    const lines = [title];
    if (category && category !== "N/A") {
      lines.push("Category: " + category);
    }
    if (content) {
      lines.push("", content);
    }
    return {
      title: title,
      text: lines.join("\n")
    };
  }

  function resolveAppBaseUrl(locationLike) {
    const loc =
      locationLike ||
      (typeof window !== "undefined" && window.location ? window.location : null);
    if (!loc || !loc.origin || loc.origin === "null") {
      return "./";
    }
    let pathname = String(loc.pathname || "/");
    // Strip /share/<token> virtual route if present
    pathname = pathname.replace(/\/share\/[A-Za-z0-9_-]{12,128}\/?$/, "/");
    // Strip explicit HTML file name (e.g., /repo/index.html -> /repo/)
    pathname = pathname.replace(/\/[^/]+\.html$/i, "/");
    if (!pathname.startsWith("/")) {
      pathname = "/" + pathname;
    }
    if (!pathname.endsWith("/")) {
      pathname += "/";
    }
    return loc.origin + pathname;
  }

  function buildGasGetOptions() {
    return {
      method: "GET",
      mode: "cors",
      credentials: "omit",
      redirect: "follow",
      cache: "no-store"
    };
  }

  function buildGasPostOptions(params) {
    const payload = params && typeof params === "object" ? params : {};
    return {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      redirect: "follow",
      cache: "no-store",
      headers: {
        "Content-Type": "text/plain;charset=utf-8"
      },
      body: JSON.stringify(payload)
    };
  }

  function buildGasFormPostOptions(params) {
    const payload = params && typeof params === "object" ? params : {};
    return {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      redirect: "follow",
      cache: "no-store",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"
      },
      body: new URLSearchParams(payload).toString()
    };
  }

  function reconcileOptimisticNote(notesList, tempId, serverNote) {
    const list = Array.isArray(notesList) ? notesList.slice() : [];
    if (!tempId || !serverNote || !serverNote.Note_ID) return { notes: list, localEdited: false, localTrashed: false, localPinnedChanged: false };
    const idx = list.findIndex((n) => n && n.Note_ID === tempId);
    if (idx === -1) {
      return { notes: list, localEdited: false, localTrashed: false, localPinnedChanged: false };
    }
    const localNote = list[idx];
    const localEdited = Boolean(localNote._localEdited);
    const localTrashed = localNote.Status === "Trashed";
    const localPinned = isNotePinned(localNote);
    const serverPinned = isNotePinned(serverNote);
    const localPinnedChanged = Boolean(localNote._localPinDirty) && localPinned !== serverPinned;

    const merged = Object.assign({}, serverNote, {
      Note_ID: serverNote.Note_ID,
      Title: localEdited ? localNote.Title : serverNote.Title,
      Category: localEdited ? localNote.Category : serverNote.Category,
      Content: localEdited ? localNote.Content : serverNote.Content,
      Color: localEdited ? localNote.Color : serverNote.Color,
      Status: localTrashed ? "Trashed" : serverNote.Status,
      Trashed_At: localTrashed ? localNote.Trashed_At : serverNote.Trashed_At,
      Updated_At: localEdited || localTrashed ? localNote.Updated_At : serverNote.Updated_At,
      Pinned: localNote._localPinDirty ? localPinned : (typeof serverNote.Pinned === "boolean" ? serverNote.Pinned : localPinned),
      Reminder_At: localNote._localReminderDirty ? normalizeReminderAt(localNote.Reminder_At) : normalizeReminderAt(serverNote.Reminder_At),
      Attachments: Array.isArray(serverNote.Attachments) && serverNote.Attachments.length > 0
        ? serverNote.Attachments.map(normalizeAttachment).filter(Boolean)
        : Array.isArray(localNote.Attachments)
        ? localNote.Attachments.map(normalizeAttachment).filter(Boolean)
        : []
    });

    list[idx] = merged;
    return {
      notes: list,
      mergedNote: merged,
      localEdited: localEdited,
      localTrashed: localTrashed,
      localPinnedChanged: localPinnedChanged,
      localReminderChanged: Boolean(localNote._localReminderDirty) && normalizeReminderAt(localNote.Reminder_At) !== normalizeReminderAt(serverNote.Reminder_At)
    };
  }

  function mergeNotesWithUnsynced(serverNotes, localNotes) {
    const server = Array.isArray(serverNotes) ? serverNotes.slice() : [];
    const local = Array.isArray(localNotes) ? localNotes : [];
    const unsynced = local.filter((n) => n && typeof n.Note_ID === "string" && n.Note_ID.startsWith("TEMP_"));
    if (unsynced.length === 0) return server;
    return unsynced.concat(server);
  }

  function buildPublicShareLink(locationLike, token) {
    const cleanToken = String(token || "").trim();
    if (!cleanToken) return "";
    const loc =
      locationLike ||
      (typeof window !== "undefined" && window.location ? window.location : null);
    if (!loc || !loc.origin || loc.origin === "null") {
      return "?share=" + encodeURIComponent(cleanToken);
    }
    const rawPath = String(loc.pathname || "/");
    const isNormalizedDir =
      rawPath.endsWith("/") && !/\/share\/[A-Za-z0-9_-]{12,128}\/?$/.test(rawPath);
    let basePath = rawPath;
    if (!isNormalizedDir) {
      const baseUrl = resolveAppBaseUrl(loc);
      try {
        basePath = new URL(baseUrl).pathname;
      } catch (_) {
        basePath = "/";
      }
    }
    return loc.origin + basePath + "?share=" + encodeURIComponent(cleanToken);
  }

  function generateClientShareToken() {
    if (
      typeof globalThis !== "undefined" &&
      globalThis.crypto &&
      typeof globalThis.crypto.randomUUID === "function"
    ) {
      return (
        globalThis.crypto.randomUUID().replace(/-/g, "") +
        Math.random().toString(36).slice(2, 10)
      );
    }
    return (
      Date.now().toString(36) +
      Math.random().toString(36).slice(2, 14) +
      Math.random().toString(36).slice(2, 14)
    );
  }

  function computeHorizontalWheelDelta(eventLike, containerClientWidth) {
    if (!eventLike || typeof eventLike !== "object") return 0;
    const dx = Number(eventLike.deltaX) || 0;
    const dy = Number(eventLike.deltaY) || 0;
    if (dy === 0 || Math.abs(dy) < Math.abs(dx)) {
      return 0;
    }
    const mode = Number(eventLike.deltaMode) || 0;
    let multiplier = 1;
    if (mode === 1) {
      multiplier = 16;
    } else if (mode === 2) {
      multiplier = Math.max(100, Number(containerClientWidth) || 300);
    }
    return dy * multiplier;
  }

  function normalizeTagKey(tag) {
    return String(tag === undefined || tag === null ? "" : tag).trim().toLowerCase();
  }

  function parseNoteTags(note) {
    const item = note && typeof note === "object" ? note : {};
    const seen = new Set();
    const tags = [];

    function addTag(raw) {
      const clean = String(raw === undefined || raw === null ? "" : raw).trim().replace(/^#+/, "");
      if (!clean) return;
      const key = clean.toLowerCase();
      if (key === "n/a" || key === "all") return;
      if (seen.has(key)) return;
      seen.add(key);
      tags.push(clean);
    }

    const rawCategory = String(item.Category || "");
    if (rawCategory) {
      rawCategory.split(",").forEach(addTag);
    }

    const rawContent = String(item.Content || "");
    if (rawContent) {
      const hashRe = /(?:^|[\s,(])#([A-Za-z][A-Za-z0-9_-]{0,30})/g;
      let match;
      while ((match = hashRe.exec(rawContent)) !== null) {
        addTag(match[1]);
      }
    }

    return tags;
  }

  function collectTagsWithCounts(notes) {
    const list = Array.isArray(notes) ? notes : [];
    const map = new Map();

    list.forEach(function (note) {
      const noteTags = parseNoteTags(note);
      noteTags.forEach(function (tag) {
        const key = normalizeTagKey(tag);
        if (!key) return;
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(key, { tag: tag, key: key, count: 1 });
        }
      });
    });

    return Array.from(map.values()).sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      return a.tag.localeCompare(b.tag, undefined, { sensitivity: "base" });
    });
  }

  function toggleTagSelection(selectedTags, tag) {
    const current = Array.isArray(selectedTags) ? selectedTags.slice() : [];
    const clean = String(tag === undefined || tag === null ? "" : tag).trim().replace(/^#+/, "");
    const key = normalizeTagKey(clean);
    if (!key || key === "all") return [];

    const existingIdx = current.findIndex(function (t) {
      return normalizeTagKey(t) === key;
    });
    if (existingIdx !== -1) {
      current.splice(existingIdx, 1);
      return current;
    }
    current.push(clean);
    return current;
  }

  function pruneSelectedTags(selectedTags, tagEntries) {
    const current = Array.isArray(selectedTags) ? selectedTags : [];
    if (current.length === 0) return [];
    const availableKeys = new Set(
      (Array.isArray(tagEntries) ? tagEntries : []).map(function (entry) {
        return typeof entry === "string" ? normalizeTagKey(entry) : normalizeTagKey(entry && entry.tag);
      })
    );
    return current.filter(function (t) {
      return availableKeys.has(normalizeTagKey(t));
    });
  }

  function noteMatchesSelectedTags(note, selectedTags, matchMode) {
    const selected = Array.isArray(selectedTags) ? selectedTags : [];
    if (selected.length === 0) return true;
    const noteKeys = new Set(parseNoteTags(note).map(normalizeTagKey));
    const selectedKeys = selected.map(normalizeTagKey).filter(Boolean);
    if (selectedKeys.length === 0) return true;

    if (matchMode === "all") {
      return selectedKeys.every(function (k) {
        return noteKeys.has(k);
      });
    }
    return selectedKeys.some(function (k) {
      return noteKeys.has(k);
    });
  }

  function formatSelectedTagsSummary(selectedTags, matchMode, visibleCount) {
    const selected = Array.isArray(selectedTags) ? selectedTags : [];
    const count = Math.max(0, Number(visibleCount) || 0);
    const noun = count === 1 ? "note" : "notes";
    if (selected.length === 0) {
      return { heading: "Notes", subheading: "" };
    }
    if (selected.length === 1) {
      return {
        heading: selected[0],
        subheading: "Showing " + count + " " + noun + " tagged " + selected[0]
      };
    }
    const joiner = matchMode === "all" ? " and " : " or ";
    const labelList = selected.slice(0, -1).join(", ") + joiner + selected[selected.length - 1];
    return {
      heading: selected.length + " Tags Selected",
      subheading: "Showing " + count + " " + noun + " matching " + labelList
    };
  }

  function evaluatePasswordStrength(password) {
    const raw = String(password === undefined || password === null ? "" : password);
    if (!raw) {
      return { score: 0, label: "", level: "empty", percent: 0 };
    }
    let points = 0;
    if (raw.length >= 6) points += 1;
    if (raw.length >= 10) points += 1;
    if (/[a-z]/.test(raw) && /[A-Z]/.test(raw)) points += 1;
    if (/\d/.test(raw)) points += 1;
    if (/[^A-Za-z0-9]/.test(raw)) points += 1;

    if (raw.length < 6 || points <= 2) {
      return { score: 1, label: "Weak", level: "weak", percent: 25 };
    }
    if (points === 3) {
      return { score: 2, label: "Fair", level: "fair", percent: 50 };
    }
    if (points === 4) {
      return { score: 3, label: "Good", level: "good", percent: 75 };
    }
    return { score: 4, label: "Strong", level: "strong", percent: 100 };
  }

  const IST_TIMEZONE = "Asia/Kolkata";
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

  function parseReminderToMillis(value) {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) {
      const ms = value.getTime();
      return Number.isNaN(ms) ? null : ms;
    }
    const str = String(value).trim();
    if (!str || str.toUpperCase() === "N/A") return null;

    // Interpret naive YYYY-MM-DDTHH:mm or YYYY-MM-DD HH:mm[:ss] strictly as IST (+05:30)
    // before falling back to parseISTToMillis (which calls Date.parse).
    const naiveMatch = /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(str);
    if (naiveMatch) {
      const year = parseInt(naiveMatch[1], 10);
      const month = parseInt(naiveMatch[2], 10);
      const day = parseInt(naiveMatch[3], 10);
      const hours = parseInt(naiveMatch[4], 10);
      const minutes = parseInt(naiveMatch[5], 10);
      const seconds = naiveMatch[6] ? parseInt(naiveMatch[6], 10) : 0;
      const millis = naiveMatch[7] ? parseInt((naiveMatch[7] + "000").slice(0, 3), 10) : 0;
      return Date.UTC(year, month - 1, day, hours, minutes, seconds, millis) - IST_OFFSET_MS;
    }

    const istFormattedMs = parseISTToMillis(str);
    if (istFormattedMs !== null) return istFormattedMs;

    const parsed = new Date(str);
    return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
  }

  function normalizeReminderAt(value) {
    const ms = parseReminderToMillis(value);
    if (ms === null) return "";
    return new Date(ms).toISOString();
  }

  function toDateTimeLocalValue(isoString) {
    const ms = parseReminderToMillis(isoString);
    if (ms === null) return "";
    const istDate = new Date(ms + IST_OFFSET_MS);
    const pad = function (n) { return String(n).padStart(2, "0"); };
    return (
      istDate.getUTCFullYear() +
      "-" +
      pad(istDate.getUTCMonth() + 1) +
      "-" +
      pad(istDate.getUTCDate()) +
      "T" +
      pad(istDate.getUTCHours()) +
      ":" +
      pad(istDate.getUTCMinutes())
    );
  }

  function isReminderDue(isoString, nowMs) {
    const normalized = normalizeReminderAt(isoString);
    if (!normalized) return false;
    const now = typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now();
    return new Date(normalized).getTime() <= now;
  }

  function computeSnoozedReminderAt(minutes, nowMs) {
    const mins = Number(minutes);
    if (!Number.isFinite(mins) || mins <= 0) return "";
    const now = typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now();
    return new Date(now + Math.round(mins * 60000)).toISOString();
  }

  function formatReminderLabel(isoString, nowMs) {
    const normalized = normalizeReminderAt(isoString);
    if (!normalized) return "";
    const targetMs = new Date(normalized).getTime();
    const target = new Date(targetMs);
    const currentMs = typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now();
    const targetIST = new Date(targetMs + IST_OFFSET_MS);
    const nowIST = new Date(currentMs + IST_OFFSET_MS);
    const startOfISTDay = function (d) {
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    };
    const dayDiff = Math.round((startOfISTDay(targetIST) - startOfISTDay(nowIST)) / 86400000);
    let timeStr = "";
    try {
      timeStr = target.toLocaleTimeString("en-IN", {
        timeZone: IST_TIMEZONE,
        hour: "numeric",
        minute: "2-digit"
      });
    } catch (_err) {
      const h24 = targetIST.getUTCHours();
      const mins = String(targetIST.getUTCMinutes()).padStart(2, "0");
      const h12 = h24 % 12 || 12;
      timeStr = h12 + ":" + mins + " " + (h24 >= 12 ? "PM" : "AM");
    }
    let dateLabel = "";
    if (dayDiff === 0) {
      dateLabel = "Today, " + timeStr + " IST";
    } else if (dayDiff === 1) {
      dateLabel = "Tomorrow, " + timeStr + " IST";
    } else if (dayDiff === -1) {
      dateLabel = "Yesterday, " + timeStr + " IST";
    } else if (targetIST.getUTCFullYear() === nowIST.getUTCFullYear()) {
      let shortDate = "";
      try {
        shortDate = target.toLocaleDateString("en-IN", {
          timeZone: IST_TIMEZONE,
          month: "short",
          day: "numeric"
        });
      } catch (_err) {
        shortDate = targetIST.getUTCDate() + "/" + (targetIST.getUTCMonth() + 1);
      }
      dateLabel = shortDate + ", " + timeStr + " IST";
    } else {
      let fullDate = "";
      try {
        fullDate = target.toLocaleDateString("en-IN", {
          timeZone: IST_TIMEZONE,
          month: "short",
          day: "numeric",
          year: "numeric"
        });
      } catch (_err) {
        fullDate = targetIST.getUTCDate() + "/" + (targetIST.getUTCMonth() + 1) + "/" + targetIST.getUTCFullYear();
      }
      dateLabel = fullDate + ", " + timeStr + " IST";
    }
    return targetMs <= currentMs ? "Due · " + dateLabel : dateLabel;
  }

  function mergeReminderOverrides(notes, reminderOverrides) {
    const list = Array.isArray(notes) ? notes : [];
    const map = reminderOverrides && typeof reminderOverrides === "object" ? reminderOverrides : {};
    return list.map(function (note) {
      if (!note || typeof note !== "object") return note;
      if (note.Status === "Trashed") {
        return Object.assign({}, note, { Reminder_At: "" });
      }
      const id = String(note.Note_ID || "");
      if (Object.prototype.hasOwnProperty.call(map, id)) {
        return Object.assign({}, note, { Reminder_At: normalizeReminderAt(map[id]) });
      }
      return Object.assign({}, note, { Reminder_At: normalizeReminderAt(note.Reminder_At) });
    });
  }

  const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function format12HourTime(hours24, minutes) {
    const h = Number(hours24);
    const m = Number(minutes);
    const period = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 || 12;
    return h12 + ":" + pad2(m) + " " + period;
  }

  function computeKeepReminderPresets(nowMs) {
    const baseMs = typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now();
    const nowIST = new Date(baseMs + IST_OFFSET_MS);
    const y = nowIST.getUTCFullYear();
    const m = nowIST.getUTCMonth();
    const d = nowIST.getUTCDate();

    let laterHour = 18;
    let laterMin = 0;
    let laterMs = Date.UTC(y, m, d, laterHour, laterMin, 0) - IST_OFFSET_MS;
    if (laterMs <= baseMs) {
      laterHour = 21;
      laterMs = Date.UTC(y, m, d, laterHour, 0, 0) - IST_OFFSET_MS;
    }
    if (laterMs <= baseMs) {
      laterHour = 23;
      laterMs = Date.UTC(y, m, d, laterHour, 0, 0) - IST_OFFSET_MS;
    }
    if (laterMs <= baseMs) {
      const nextHourIST = new Date(baseMs + IST_OFFSET_MS + 60 * 60 * 1000);
      laterHour = nextHourIST.getUTCHours();
      laterMin = 0;
      laterMs = Date.UTC(nextHourIST.getUTCFullYear(), nextHourIST.getUTCMonth(), nextHourIST.getUTCDate(), laterHour, 0, 0) - IST_OFFSET_MS;
    }

    const tomorrowMs = Date.UTC(y, m, d + 1, 8, 0, 0) - IST_OFFSET_MS;

    const nextWeekDateIST = new Date(Date.UTC(y, m, d + 7, 8, 0, 0));
    const nextWeekMs = nextWeekDateIST.getTime() - IST_OFFSET_MS;
    const nextWeekday = WEEKDAY_NAMES[nextWeekDateIST.getUTCDay()];

    return {
      laterToday: {
        id: "later_today",
        label: "Later today",
        timeText: format12HourTime(laterHour, laterMin),
        iso: new Date(laterMs).toISOString()
      },
      tomorrowMorning: {
        id: "tomorrow_morning",
        label: "Tomorrow morning",
        timeText: "8:00 AM",
        iso: new Date(tomorrowMs).toISOString()
      },
      nextWeek: {
        id: "next_week",
        label: "Next " + nextWeekday,
        timeText: "8:00 AM",
        iso: new Date(nextWeekMs).toISOString()
      }
    };
  }

  function splitISTDateAndTime(isoString, fallbackNowMs) {
    const norm = normalizeReminderAt(isoString);
    if (norm) {
      const localStr = toDateTimeLocalValue(norm);
      const parts = localStr.split("T");
      if (parts.length === 2) {
        return { dateStr: parts[0], timeStr: parts[1] };
      }
    }
    const baseMs = typeof fallbackNowMs === "number" && Number.isFinite(fallbackNowMs) ? fallbackNowMs : Date.now();
    const nowIST = new Date(baseMs + IST_OFFSET_MS);
    const y = nowIST.getUTCFullYear();
    const m = nowIST.getUTCMonth();
    const d = nowIST.getUTCDate();
    const targetTonightMs = Date.UTC(y, m, d, 21, 0, 0) - IST_OFFSET_MS;
    if (baseMs < targetTonightMs) {
      return {
        dateStr: y + "-" + pad2(m + 1) + "-" + pad2(d),
        timeStr: "21:00"
      };
    }
    const tomorrowIST = new Date(Date.UTC(y, m, d + 1, 9, 0, 0));
    return {
      dateStr: tomorrowIST.getUTCFullYear() + "-" + pad2(tomorrowIST.getUTCMonth() + 1) + "-" + pad2(tomorrowIST.getUTCDate()),
      timeStr: "09:00"
    };
  }

  function combineISTDateAndTime(dateStr, timeStr) {
    const dMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || "").trim());
    const tMatch = /^(\d{2}):(\d{2})$/.exec(String(timeStr || "").trim());
    if (!dMatch || !tMatch) return "";
    const y = parseInt(dMatch[1], 10);
    const m = parseInt(dMatch[2], 10);
    const d = parseInt(dMatch[3], 10);
    const hh = parseInt(tMatch[1], 10);
    const mm = parseInt(tMatch[2], 10);
    if (m < 1 || m > 12 || d < 1 || d > 31 || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
      return "";
    }
    const check = new Date(Date.UTC(y, m - 1, d, hh, mm, 0));
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
      return "";
    }
    return new Date(check.getTime() - IST_OFFSET_MS).toISOString();
  }

  function formatKeepDateDropdownLabel(dateStr, nowMs) {
    const dMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || "").trim());
    if (!dMatch) return "Select date";
    const y = parseInt(dMatch[1], 10);
    const m = parseInt(dMatch[2], 10);
    const d = parseInt(dMatch[3], 10);
    if (m < 1 || m > 12 || d < 1 || d > 31) return String(dateStr);
    const baseMs = typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now();
    const currentISTYear = new Date(baseMs + IST_OFFSET_MS).getUTCFullYear();
    const monthName = MONTH_NAMES[m - 1];
    return y === currentISTYear ? monthName + " " + d : monthName + " " + d + ", " + y;
  }

  function formatKeepTimeDropdownLabel(timeStr) {
    const tMatch = /^(\d{2}):(\d{2})$/.exec(String(timeStr || "").trim());
    if (!tMatch) return "Select time";
    const hh = parseInt(tMatch[1], 10);
    const mm = parseInt(tMatch[2], 10);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return String(timeStr);
    return format12HourTime(hh, mm);
  }

  function formatRepeatRuleLabel(repeatRule) {
    const raw = String(repeatRule || "").trim().toLowerCase();
    if (!raw || raw === "none") return "Does not repeat";
    if (raw === "daily") return "Daily";
    if (raw === "weekly") return "Weekly";
    if (raw === "monthly") return "Monthly";
    if (raw === "yearly") return "Yearly";
    const customMatch = /^custom:(\d+):(days?|weeks?|months?|years?)$/.exec(raw);
    if (customMatch) {
      const count = Math.max(1, parseInt(customMatch[1], 10) || 1);
      const unitBase = customMatch[2].replace(/s$/, "");
      if (count === 1) {
        return "Every " + unitBase;
      }
      return "Every " + count + " " + unitBase + "s";
    }
    return "Does not repeat";
  }

  const TRASH_RETENTION_DAYS = 30;
  const DAY_MS = 24 * 60 * 60 * 1000;

  function parseISTToMillis(value) {
    const str = String(value || "").trim();
    if (!str || str.toUpperCase() === "N/A") return null;
    const m = /^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2}):(\d{2})\s+(AM|PM)$/i.exec(str);
    if (m) {
      const day = parseInt(m[1], 10);
      const month = parseInt(m[2], 10);
      const year = parseInt(m[3], 10);
      let hours = parseInt(m[4], 10);
      const minutes = parseInt(m[5], 10);
      const seconds = parseInt(m[6], 10);
      const period = m[7].toUpperCase();
      if (period === "PM" && hours !== 12) hours += 12;
      if (period === "AM" && hours === 12) hours = 0;
      const ms = Date.UTC(year, month - 1, day, hours, minutes, seconds) - IST_OFFSET_MS;
      return isNaN(ms) ? null : ms;
    }
    const parsed = Date.parse(str);
    return isNaN(parsed) ? null : parsed;
  }

  function getTrashRetentionInfo(trashedAt, nowMs, retentionDays) {
    const trashedMs = parseISTToMillis(trashedAt);
    if (trashedMs === null) return null;
    const totalDays =
      typeof retentionDays === "number" && retentionDays > 0 ? retentionDays : TRASH_RETENTION_DAYS;
    const now = typeof nowMs === "number" && !isNaN(nowMs) ? nowMs : Date.now();
    const elapsedMs = Math.max(0, now - trashedMs);
    const remainingMs = Math.max(0, totalDays * DAY_MS - elapsedMs);
    const daysLeft = remainingMs === 0 ? 0 : Math.min(totalDays, Math.ceil(remainingMs / DAY_MS));
    if (daysLeft === 0) {
      return {
        daysLeft: 0,
        label: "Deletes soon",
        urgency: "expired",
        title: "Due for permanent deletion"
      };
    }
    const dayWord = daysLeft === 1 ? "day" : "days";
    return {
      daysLeft: daysLeft,
      label: daysLeft + " " + dayWord + " left",
      urgency: daysLeft <= 7 ? "urgent" : "normal",
      title: "Auto-deletes in " + daysLeft + " " + dayWord + " (" + totalDays + "-day Recycle Bin retention)"
    };
  }

  function countTrailingStars(str) {
    let count = 0;
    for (let i = str.length - 1; i >= 0 && str[i] === "*"; i -= 1) {
      count += 1;
    }
    return count;
  }

  function countLeadingStars(str) {
    let count = 0;
    for (let i = 0; i < str.length && str[i] === "*"; i += 1) {
      count += 1;
    }
    return count;
  }

  function applyTextFormat(text, selStart, selEnd, format) {
    const str = text === null || text === undefined ? "" : String(text);
    const len = str.length;
    let start = typeof selStart === "number" && Number.isFinite(selStart) ? Math.floor(selStart) : len;
    let end = typeof selEnd === "number" && Number.isFinite(selEnd) ? Math.floor(selEnd) : start;
    start = Math.max(0, Math.min(len, start));
    end = Math.max(0, Math.min(len, end));
    if (start > end) {
      const tmp = start;
      start = end;
      end = tmp;
    }

    const before = str.slice(0, start);
    const selected = str.slice(start, end);
    const after = str.slice(end);

    if (format === "bold") {
      if (selected.length >= 4 && selected.startsWith("**") && selected.endsWith("**")) {
        const inner = selected.slice(2, -2);
        return {
          value: before + inner + after,
          selectionStart: start,
          selectionEnd: start + inner.length
        };
      }
      if (before.endsWith("**") && after.startsWith("**")) {
        return {
          value: before.slice(0, -2) + selected + after.slice(2),
          selectionStart: start - 2,
          selectionEnd: end - 2
        };
      }
      if (selected.length > 0) {
        return {
          value: before + "**" + selected + "**" + after,
          selectionStart: start + 2,
          selectionEnd: end + 2
        };
      }
      const placeholder = "bold text";
      return {
        value: before + "**" + placeholder + "**" + after,
        selectionStart: start + 2,
        selectionEnd: start + 2 + placeholder.length
      };
    }

    if (format === "italic") {
      const lead = countLeadingStars(selected);
      const trail = countTrailingStars(selected);
      if (lead % 2 === 1 && trail % 2 === 1 && selected.length >= lead + trail) {
        const inner = selected.slice(1, -1);
        return {
          value: before + inner + after,
          selectionStart: start,
          selectionEnd: start + inner.length
        };
      }
      const beforeStars = countTrailingStars(before);
      const afterStars = countLeadingStars(after);
      if (beforeStars % 2 === 1 && afterStars % 2 === 1) {
        return {
          value: before.slice(0, -1) + selected + after.slice(1),
          selectionStart: start - 1,
          selectionEnd: end - 1
        };
      }
      if (selected.length > 0) {
        return {
          value: before + "*" + selected + "*" + after,
          selectionStart: start + 1,
          selectionEnd: end + 1
        };
      }
      const placeholder = "italic text";
      return {
        value: before + "*" + placeholder + "*" + after,
        selectionStart: start + 1,
        selectionEnd: start + 1 + placeholder.length
      };
    }

    if (format === "bullet") {
      const lineStart = start === 0 ? 0 : str.lastIndexOf("\n", start - 1) + 1;
      const effectiveEnd = end > start && str[end - 1] === "\n" ? end - 1 : end;
      const nextNewline = str.indexOf("\n", effectiveEnd);
      const lineEnd = nextNewline === -1 ? len : nextNewline;

      const block = str.slice(lineStart, lineEnd);
      const lines = block.split("\n");
      const bulletRe = /^(\s*)(?:[-*•])\s+/;
      const nonEmptyLines = lines.filter(function (line) {
        return line.trim().length > 0;
      });

      if (lines.length === 1 && lines[0].length === 0) {
        const inserted = "- ";
        return {
          value: str.slice(0, lineStart) + inserted + str.slice(lineEnd),
          selectionStart: lineStart + inserted.length,
          selectionEnd: lineStart + inserted.length
        };
      }

      const shouldRemove =
        nonEmptyLines.length > 0 &&
        nonEmptyLines.every(function (line) {
          return bulletRe.test(line);
        });

      const nextLines = lines.map(function (line) {
        if (shouldRemove) {
          return line.replace(bulletRe, "$1");
        }
        if (line.trim().length === 0 || bulletRe.test(line)) {
          return line;
        }
        return line.replace(/^(\s*)/, "$1- ");
      });

      const nextBlock = nextLines.join("\n");
      return {
        value: str.slice(0, lineStart) + nextBlock + str.slice(lineEnd),
        selectionStart: lineStart,
        selectionEnd: lineStart + nextBlock.length
      };
    }

    return { value: str, selectionStart: start, selectionEnd: end };
  }

  function pushRun(runs, text, bold, italic) {
    if (!text) return;
    const prev = runs.length > 0 ? runs[runs.length - 1] : null;
    if (prev && prev.bold === bold && prev.italic === italic) {
      prev.text += text;
    } else {
      runs.push({ text: text, bold: Boolean(bold), italic: Boolean(italic) });
    }
  }

  function findClosingDelimiter(str, fromIndex, delim) {
    let idx = fromIndex;
    while (idx <= str.length - delim.length) {
      const found = str.indexOf(delim, idx);
      if (found === -1) return -1;
      const prevChar = found > 0 ? str[found - 1] : "";
      if (prevChar && !/\s/.test(prevChar)) {
        // For single "*", make sure we don't accidentally match the middle of "**" unless triple
        if (delim === "*") {
          const prevStar = str[found - 1] === "*";
          const nextStar = str[found + 1] === "*";
          if (!prevStar && !nextStar) return found;
          if (prevStar && nextStar) return found;
        } else if (delim === "**" && str[found + 2] === "*" && str.slice(fromIndex, found).indexOf("*") !== -1) {
          return found + 1;
        } else {
          return found;
        }
      }
      idx = found + 1;
    }
    return -1;
  }

  function parseInlineFormatting(text, bold, italic, out) {
    const str = text === null || text === undefined ? "" : String(text);
    const runs = Array.isArray(out) ? out : [];
    const isBold = Boolean(bold);
    const isItalic = Boolean(italic);
    let i = 0;

    while (i < str.length) {
      if (str[i] === "*") {
        // Check triple *** (bold + italic)
        if (!isBold && !isItalic && str.slice(i, i + 3) === "***" && i + 3 < str.length && !/\s/.test(str[i + 3])) {
          const closeIdx = findClosingDelimiter(str, i + 3, "***");
          if (closeIdx !== -1 && closeIdx > i + 3) {
            parseInlineFormatting(str.slice(i + 3, closeIdx), true, true, runs);
            i = closeIdx + 3;
            continue;
          }
        }
        // Check double ** (bold)
        if (!isBold && str.slice(i, i + 2) === "**" && i + 2 < str.length && !/\s/.test(str[i + 2])) {
          const closeIdx = findClosingDelimiter(str, i + 2, "**");
          if (closeIdx !== -1 && closeIdx > i + 2) {
            parseInlineFormatting(str.slice(i + 2, closeIdx), true, isItalic, runs);
            i = closeIdx + 2;
            continue;
          }
        }
        // Check single * (italic)
        if (!isItalic && str[i] === "*" && i + 1 < str.length && !/\s/.test(str[i + 1]) && str[i + 1] !== "*") {
          const closeIdx = findClosingDelimiter(str, i + 1, "*");
          if (closeIdx !== -1 && closeIdx > i + 1) {
            parseInlineFormatting(str.slice(i + 1, closeIdx), isBold, true, runs);
            i = closeIdx + 1;
            continue;
          }
        }
      }
      pushRun(runs, str[i], isBold, isItalic);
      i += 1;
    }

    return runs;
  }

  function parseFormattedLines(rawText) {
    const str = rawText === null || rawText === undefined ? "" : String(rawText);
    if (!str) return [];
    const rawLines = str.replace(/\r\n?/g, "\n").split("\n");
    const checkboxRe = /^\s*[-*•]\s+\[([ xX])\]\s*(.*)$/;
    const bulletRe = /^\s*(?:[-*•])\s+(.*)$/;
    return rawLines.map(function (line) {
      const cb = checkboxRe.exec(line);
      if (cb) {
        return {
          type: "checkbox",
          checked: cb[1].toLowerCase() === "x",
          runs: parseInlineFormatting(cb[2], false, false, [])
        };
      }
      const m = bulletRe.exec(line);
      if (m) {
        return {
          type: "bullet",
          runs: parseInlineFormatting(m[1], false, false, [])
        };
      }
      return {
        type: "line",
        runs: parseInlineFormatting(line, false, false, [])
      };
    });
  }

  function extractChecklistItems(rawText) {
    const str = rawText === null || rawText === undefined ? "" : String(rawText);
    const lines = str.replace(/\r\n?/g, "\n").split("\n");
    const checkboxRe = /^\s*[-*•]\s+\[([ xX])\]\s*(.*)$/;
    const items = [];
    lines.forEach(function (line) {
      const cb = checkboxRe.exec(line);
      if (cb) {
        items.push({ checked: cb[1].toLowerCase() === "x", text: cb[2] });
      } else if (line.trim().length > 0) {
        items.push({ checked: false, text: line.replace(/^\s*[-*•]\s+/, "") });
      }
    });
    return items;
  }

  function serializeChecklistItems(items) {
    const list = Array.isArray(items) ? items : [];
    return list
      .filter(function (it) {
        return it && String(it.text || "").trim().length > 0;
      })
      .map(function (it) {
        return "- [" + (it.checked ? "x" : " ") + "] " + String(it.text || "").trim();
      })
      .join("\n");
  }

  function formatEditedShortDate(rawDate) {
    const str = String(rawDate || "").trim();
    if (!str) return "Edited just now";
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const istMs = parseISTToMillis(str);
    const parsedMs = Number.isFinite(istMs) ? istMs : Date.parse(str);
    if (!Number.isFinite(parsedMs)) {
      return "Edited " + str;
    }
    const d = new Date(parsedMs);
    return "Edited " + months[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear();
  }

  function parseDriveFolderId(input) {
    const raw = String(input || "").trim();
    if (!raw) return "";
    const match = raw.match(/\/folders\/([A-Za-z0-9_-]{10,120})/);
    if (match && match[1]) return match[1];
    if (/^[A-Za-z0-9_-]{10,120}$/.test(raw)) return raw;
    return "";
  }

  function extractDriveFileId(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    if (/^[A-Za-z0-9_-]{5,128}$/.test(s)) return s;
    if (!/^https:\/\/(drive\.google\.com|docs\.google\.com|lh3\.googleusercontent\.com)\//i.test(s)) {
      return "";
    }
    const queryMatch = s.match(/[?&]id=([A-Za-z0-9_-]{5,128})/);
    if (queryMatch && queryMatch[1]) return queryMatch[1];
    const pathMatch = s.match(/\/(?:file\/)?d\/([A-Za-z0-9_-]{5,128})/);
    if (pathMatch && pathMatch[1]) return pathMatch[1];
    return "";
  }

  function normalizeMediaKind(kindOrMime) {
    const val = String(kindOrMime || "").trim().toLowerCase();
    if (val === "audio" || val.indexOf("audio/") === 0) return "audio";
    if (val === "drawing") return "drawing";
    return "image";
  }

  function buildPermanentMediaUrl(fileId, kindOrMime) {
    const cleanId = extractDriveFileId(fileId);
    if (!cleanId) return "";
    const kind = normalizeMediaKind(kindOrMime);
    if (kind === "audio") {
      return "https://drive.google.com/uc?export=download&id=" + encodeURIComponent(cleanId);
    }
    return "https://lh3.googleusercontent.com/d/" + encodeURIComponent(cleanId);
  }

  function sanitizeMediaName(rawName, kind) {
    const fallback = kind === "audio" ? "voice-note.webm" : kind === "drawing" ? "drawing.jpg" : "photo.jpg";
    const cleaned = String(rawName || "")
      .replace(/\|\|/g, " ")
      .replace(/::/g, " ")
      .replace(/[\r\n\t\x00-\x1f<>:"/\\|?*]+/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    return cleaned || fallback;
  }

  function normalizeAttachment(att) {
    if (!att || typeof att !== "object") return null;
    const rawId = att.fileId || att.driveFileId || att.url || att.webViewLink || "";
    const fileId = extractDriveFileId(rawId);
    const rawMime = String(att.mimeType || "").trim().toLowerCase();
    const kind = att.kind
      ? normalizeMediaKind(att.kind)
      : normalizeMediaKind(rawMime || (String(att.name || "").toLowerCase().indexOf("drawing") !== -1 ? "drawing" : "image"));
    const mimeType = rawMime || (kind === "audio" ? "audio/webm" : "image/jpeg");
    const permanentUrl = fileId ? buildPermanentMediaUrl(fileId, kind) : "";
    const safeName = sanitizeMediaName(att.name, kind);
    const id = String(att.id || "").trim() || (fileId ? (kind === "audio" ? "aud_" : "att_") + fileId : "");
    if (!fileId) {
      return null;
    }
    return {
      id: id,
      fileId: fileId,
      driveFileId: fileId,
      kind: kind,
      name: safeName,
      mimeType: mimeType,
      url: permanentUrl,
      webViewLink: permanentUrl,
      size: Number(att.size || att.sizeBytes || 0) || 0,
      uploadedAt: String(att.uploadedAt || "").trim()
    };
  }

  function serializeNoteAttachments(list) {
    if (!Array.isArray(list) || list.length === 0) return "";
    const seen = new Set();
    const records = [];
    for (let i = 0; i < list.length; i++) {
      const norm = normalizeAttachment(list[i]);
      if (!norm || !norm.fileId || seen.has(norm.fileId)) continue;
      seen.add(norm.fileId);
      const safeMime = String(norm.mimeType || "").replace(/\|\||::|[\r\n\t]/g, "").trim() || (norm.kind === "audio" ? "audio/webm" : "image/jpeg");
      records.push([norm.kind, norm.fileId, safeMime, sanitizeMediaName(norm.name, norm.kind)].join("::"));
    }
    return records.join("||");
  }

  function parseNoteAttachments(raw) {
    if (Array.isArray(raw)) {
      const seenArr = new Set();
      const outArr = [];
      for (let i = 0; i < raw.length; i++) {
        const norm = normalizeAttachment(raw[i]);
        if (!norm || seenArr.has(norm.fileId)) continue;
        seenArr.add(norm.fileId);
        outArr.push(norm);
      }
      return outArr;
    }
    const str = String(raw || "").trim();
    if (!str || str.toUpperCase() === "N/A") return [];
    const parts = str.split("||");
    const seen = new Set();
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      const token = String(parts[i] || "").trim();
      if (!token) continue;
      if (token.indexOf("::") !== -1) {
        const fields = token.split("::");
        const kind = normalizeMediaKind(fields[0]);
        const fileId = extractDriveFileId(fields[1]);
        if (!fileId || seen.has(fileId)) continue;
        seen.add(fileId);
        const mimeType = String(fields[2] || "").trim().toLowerCase() || (kind === "audio" ? "audio/webm" : "image/jpeg");
        const name = sanitizeMediaName(fields.slice(3).join(" "), kind);
        const url = buildPermanentMediaUrl(fileId, kind);
        out.push({
          id: (kind === "audio" ? "aud_" : "att_") + fileId,
          fileId: fileId,
          driveFileId: fileId,
          kind: kind,
          name: name,
          mimeType: mimeType,
          url: url,
          webViewLink: url,
          size: 0,
          uploadedAt: ""
        });
      } else {
        const fileId = extractDriveFileId(token);
        if (!fileId || seen.has(fileId)) continue;
        seen.add(fileId);
        const isAudioUrl = /export=download/i.test(token);
        const kind = isAudioUrl ? "audio" : "image";
        const url = buildPermanentMediaUrl(fileId, kind);
        out.push({
          id: (kind === "audio" ? "aud_" : "att_") + fileId,
          fileId: fileId,
          driveFileId: fileId,
          kind: kind,
          name: sanitizeMediaName("", kind),
          mimeType: kind === "audio" ? "audio/webm" : "image/jpeg",
          url: url,
          webViewLink: url,
          size: 0,
          uploadedAt: ""
        });
      }
    }
    return out;
  }

  function getOneSignalConfig(pathname, hostname) {
    const pathStr = String(pathname || "");
    const hostStr = String(hostname || "").toLowerCase();
    const isSheetKeepSubpath = pathStr === "/SheetKeep" || pathStr.indexOf("/SheetKeep/") === 0;
    const isLocalhost = hostStr === "localhost" || hostStr === "127.0.0.1";
    return {
      appId: "a3352f2b-4b7c-4881-9e04-8408185d504c",
      serviceWorkerPath: isSheetKeepSubpath ? "SheetKeep/OneSignalSDKWorker.js" : "OneSignalSDKWorker.js",
      serviceWorkerParam: { scope: isSheetKeepSubpath ? "/SheetKeep/" : "/" },
      allowLocalhostAsSecureOrigin: isLocalhost
    };
  }

  function getSafeOneSignalSubscriptionId(oneSignalInstance, fallbackId) {
    try {
      const pushSub =
        oneSignalInstance &&
        oneSignalInstance.User &&
        oneSignalInstance.User.PushSubscription;
      const liveId = pushSub && typeof pushSub.id === "string" ? pushSub.id.trim() : "";
      if (liveId) return liveId;
      if (pushSub && pushSub.optedIn === false) return "";
    } catch (_err) {}
    return typeof fallbackId === "string" ? fallbackId.trim() : "";
  }

  function extractSubscriptionIdFromChangeEvent(event, oneSignalInstance) {
    try {
      const eventId =
        event &&
        event.current &&
        typeof event.current.id === "string"
          ? event.current.id.trim()
          : "";
      if (eventId) return eventId;
    } catch (_err) {}
    return getSafeOneSignalSubscriptionId(oneSignalInstance, "");
  }

  function attachSubscriptionId(payload, subscriptionId) {
    const base = payload && typeof payload === "object" ? payload : {};
    const cleanId = typeof subscriptionId === "string" ? subscriptionId.trim() : "";
    return Object.assign({}, base, { subscriptionId: cleanId });
  }

  function shouldHideNotificationPrompt(opts) {
    const options = opts && typeof opts === "object" ? opts : {};
    const subscribed = Boolean(options.subscribed);
    const permission = String(options.permission || "").trim().toLowerCase();
    return subscribed || permission === "granted";
  }

  const INDIAN_MOBILE_PREFIX = "+91 ";

  function extractIndianMobileDigits(rawValue) {
    const raw = String(rawValue || "").trim();
    if (!raw || raw === "+" || raw === "+9" || raw === "+91") {
      return "";
    }
    if (raw.indexOf("+91") === 0) {
      return raw.slice(3).replace(/\D+/g, "").slice(0, 10);
    }
    if (/^\+9\s+/.test(raw)) {
      return raw.replace(/^\+9\s+/, "").replace(/\D+/g, "").slice(0, 10);
    }
    const digits = raw.replace(/\D+/g, "");
    if (digits.length > 10 && digits.indexOf("91") === 0) {
      return digits.slice(2, 12);
    }
    if (digits.length === 11 && digits.indexOf("0") === 0) {
      return digits.slice(1, 11);
    }
    return digits.slice(0, 10);
  }

  function formatIndianMobileInput(rawValue) {
    return INDIAN_MOBILE_PREFIX + extractIndianMobileDigits(rawValue);
  }

  function normalizeIndianMobileForSave(rawValue) {
    const digits = extractIndianMobileDigits(rawValue);
    if (!digits) {
      return { valid: true, value: "", digits: "" };
    }
    if (digits.length !== 10) {
      return { valid: false, value: INDIAN_MOBILE_PREFIX + digits, digits: digits };
    }
    return { valid: true, value: INDIAN_MOBILE_PREFIX + digits, digits: digits };
  }

  function computeNotesListSignature(list) {
    if (!Array.isArray(list)) return "";
    return list
      .map(function (n) {
        if (!n || typeof n !== "object") return "";
        return [
          n.Note_ID || "",
          n.Updated_At || "",
          n.Title || "",
          n.Category || "",
          n.Content || "",
          n.Color || "",
          n.Status || "",
          n.Trashed_At || "",
          n.Sort_Order !== undefined && n.Sort_Order !== null ? n.Sort_Order : "",
          isNotePinned(n) ? "1" : "0",
          normalizeReminderAt(n.Reminder_At),
          n.Reminder_Sent || "",
          n.Reminder_Error || "",
          n.Subscription_ID && String(n.Subscription_ID).toUpperCase() !== "N/A" ? "1" : "0",
          serializeNoteAttachments(n.Attachments)
        ].join("\x1f");
      })
      .sort()
      .join("\x1e");
  }

  function computeSharesSignature(ownedList, sharedWithMeList) {
    const owned = Array.isArray(ownedList) ? ownedList : [];
    const shared = Array.isArray(sharedWithMeList) ? sharedWithMeList : [];
    const ownedSig = owned
      .map(function (item) {
        if (!item || !item.noteId) return "";
        const collabs = Array.isArray(item.collaborators)
          ? item.collaborators
              .map(function (c) {
                return (c && (c.email || c.userId) ? String(c.email || c.userId) : "") + ":" + (c && c.permission ? c.permission : "");
              })
              .sort()
              .join(",")
          : "";
        return [
          item.noteId,
          item.publicEnabled ? "1" : "0",
          item.publicPermission || "",
          item.publicToken || "",
          item.version !== undefined ? item.version : "",
          item.lastEditedBy || "",
          collabs
        ].join("\x1f");
      })
      .sort()
      .join("\x1e");
    const sharedSig = shared
      .map(function (item) {
        if (!item) return "";
        const n = item.note || {};
        return [
          item.shareKey || ((item.ownerId || "") + ":" + (item.noteId || "")),
          item.permission || "",
          item.ownerName || "",
          item.ownerEmail || "",
          n.Title || "",
          n.Category || "",
          n.Content || "",
          n.Color || "",
          n.Updated_At || ""
        ].join("\x1f");
      })
      .sort()
      .join("\x1e");
    return ownedSig + "\x1d" + sharedSig;
  }

  return {
    DEFAULT_STORAGE_QUOTA_BYTES: DEFAULT_STORAGE_QUOTA_BYTES,
    TRASH_RETENTION_DAYS: TRASH_RETENTION_DAYS,
    parseISTToMillis: parseISTToMillis,
    getTrashRetentionInfo: getTrashRetentionInfo,
    computeNotesByteSize: computeNotesByteSize,
    formatStorageBytes: formatStorageBytes,
    computeStoragePercent: computeStoragePercent,
    escapeCsvCell: escapeCsvCell,
    buildNotesCsv: buildNotesCsv,
    buildNotesJson: buildNotesJson,
    isNotePinned: isNotePinned,
    sortActiveNotes: sortActiveNotes,
    mergePinOverrides: mergePinOverrides,
    normalizeReminderAt: normalizeReminderAt,
    toDateTimeLocalValue: toDateTimeLocalValue,
    isReminderDue: isReminderDue,
    computeSnoozedReminderAt: computeSnoozedReminderAt,
    formatReminderLabel: formatReminderLabel,
    mergeReminderOverrides: mergeReminderOverrides,
    computeKeepReminderPresets: computeKeepReminderPresets,
    splitISTDateAndTime: splitISTDateAndTime,
    combineISTDateAndTime: combineISTDateAndTime,
    formatKeepDateDropdownLabel: formatKeepDateDropdownLabel,
    formatKeepTimeDropdownLabel: formatKeepTimeDropdownLabel,
    formatRepeatRuleLabel: formatRepeatRuleLabel,
    buildSharePayload: buildSharePayload,
    resolveAppBaseUrl: resolveAppBaseUrl,
    buildPublicShareLink: buildPublicShareLink,
    generateClientShareToken: generateClientShareToken,
    computeHorizontalWheelDelta: computeHorizontalWheelDelta,
    normalizeTagKey: normalizeTagKey,
    parseNoteTags: parseNoteTags,
    collectTagsWithCounts: collectTagsWithCounts,
    toggleTagSelection: toggleTagSelection,
    pruneSelectedTags: pruneSelectedTags,
    noteMatchesSelectedTags: noteMatchesSelectedTags,
    formatSelectedTagsSummary: formatSelectedTagsSummary,
    evaluatePasswordStrength: evaluatePasswordStrength,
    buildGasGetOptions: buildGasGetOptions,
    buildGasPostOptions: buildGasPostOptions,
    buildGasFormPostOptions: buildGasFormPostOptions,
    reconcileOptimisticNote: reconcileOptimisticNote,
    mergeNotesWithUnsynced: mergeNotesWithUnsynced,
    applyTextFormat: applyTextFormat,
    parseFormattedLines: parseFormattedLines,
    extractChecklistItems: extractChecklistItems,
    serializeChecklistItems: serializeChecklistItems,
    formatEditedShortDate: formatEditedShortDate,
    parseDriveFolderId: parseDriveFolderId,
    extractDriveFileId: extractDriveFileId,
    normalizeMediaKind: normalizeMediaKind,
    buildPermanentMediaUrl: buildPermanentMediaUrl,
    sanitizeMediaName: sanitizeMediaName,
    normalizeAttachment: normalizeAttachment,
    serializeNoteAttachments: serializeNoteAttachments,
    parseNoteAttachments: parseNoteAttachments,
    getOneSignalConfig: getOneSignalConfig,
    getSafeOneSignalSubscriptionId: getSafeOneSignalSubscriptionId,
    extractSubscriptionIdFromChangeEvent: extractSubscriptionIdFromChangeEvent,
    attachSubscriptionId: attachSubscriptionId,
    shouldHideNotificationPrompt: shouldHideNotificationPrompt,
    INDIAN_MOBILE_PREFIX: INDIAN_MOBILE_PREFIX,
    extractIndianMobileDigits: extractIndianMobileDigits,
    formatIndianMobileInput: formatIndianMobileInput,
    normalizeIndianMobileForSave: normalizeIndianMobileForSave,
    computeNotesListSignature: computeNotesListSignature,
    computeSharesSignature: computeSharesSignature
  };
});
