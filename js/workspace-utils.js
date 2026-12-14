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
      "Trashed_At"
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
      app: "SheetKeep Pro",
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
      Pinned: localNote._localPinDirty ? localPinned : (typeof serverNote.Pinned === "boolean" ? serverNote.Pinned : localPinned)
    });

    list[idx] = merged;
    return {
      notes: list,
      mergedNote: merged,
      localEdited: localEdited,
      localTrashed: localTrashed,
      localPinnedChanged: localPinnedChanged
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

  return {
    DEFAULT_STORAGE_QUOTA_BYTES: DEFAULT_STORAGE_QUOTA_BYTES,
    computeNotesByteSize: computeNotesByteSize,
    formatStorageBytes: formatStorageBytes,
    computeStoragePercent: computeStoragePercent,
    escapeCsvCell: escapeCsvCell,
    buildNotesCsv: buildNotesCsv,
    buildNotesJson: buildNotesJson,
    isNotePinned: isNotePinned,
    sortActiveNotes: sortActiveNotes,
    mergePinOverrides: mergePinOverrides,
    buildSharePayload: buildSharePayload,
    resolveAppBaseUrl: resolveAppBaseUrl,
    buildPublicShareLink: buildPublicShareLink,
    generateClientShareToken: generateClientShareToken,
    computeHorizontalWheelDelta: computeHorizontalWheelDelta,
    buildGasGetOptions: buildGasGetOptions,
    buildGasPostOptions: buildGasPostOptions,
    buildGasFormPostOptions: buildGasFormPostOptions,
    reconcileOptimisticNote: reconcileOptimisticNote,
    mergeNotesWithUnsynced: mergeNotesWithUnsynced
  };
});
