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
    const str = value === null || value === undefined ? "" : String(value);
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
      Reminder_At: localNote._localReminderDirty ? normalizeReminderAt(localNote.Reminder_At) : normalizeReminderAt(serverNote.Reminder_At)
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

  function normalizeReminderAt(value) {
    if (value === null || value === undefined) return "";
    const str = String(value).trim();
    if (!str || str.toUpperCase() === "N/A") return "";
    const parsed = new Date(str);
    if (Number.isNaN(parsed.getTime())) return "";
    return parsed.toISOString();
  }

  function toDateTimeLocalValue(isoString) {
    const normalized = normalizeReminderAt(isoString);
    if (!normalized) return "";
    const d = new Date(normalized);
    const pad = function (n) { return String(n).padStart(2, "0"); };
    return (
      d.getFullYear() +
      "-" +
      pad(d.getMonth() + 1) +
      "-" +
      pad(d.getDate()) +
      "T" +
      pad(d.getHours()) +
      ":" +
      pad(d.getMinutes())
    );
  }

  function isReminderDue(isoString, nowMs) {
    const normalized = normalizeReminderAt(isoString);
    if (!normalized) return false;
    const now = typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now();
    return new Date(normalized).getTime() <= now;
  }

  function formatReminderLabel(isoString, nowMs) {
    const normalized = normalizeReminderAt(isoString);
    if (!normalized) return "";
    const target = new Date(normalized);
    const now = new Date(typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now());
    const startOfDay = function (d) {
      return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    };
    const dayDiff = Math.round((startOfDay(target) - startOfDay(now)) / 86400000);
    const timeStr = target.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit"
    });
    let dateLabel = "";
    if (dayDiff === 0) {
      dateLabel = "Today, " + timeStr;
    } else if (dayDiff === 1) {
      dateLabel = "Tomorrow, " + timeStr;
    } else if (dayDiff === -1) {
      dateLabel = "Yesterday, " + timeStr;
    } else if (target.getFullYear() === now.getFullYear()) {
      dateLabel =
        target.toLocaleDateString(undefined, { month: "short", day: "numeric" }) +
        ", " +
        timeStr;
    } else {
      dateLabel =
        target.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) +
        ", " +
        timeStr;
    }
    return target.getTime() <= now.getTime() ? "Due · " + dateLabel : dateLabel;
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

  const TRASH_RETENTION_DAYS = 30;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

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
    formatReminderLabel: formatReminderLabel,
    mergeReminderOverrides: mergeReminderOverrides,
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
    mergeNotesWithUnsynced: mergeNotesWithUnsynced
  };
});
