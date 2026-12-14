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

  return {
    DEFAULT_STORAGE_QUOTA_BYTES: DEFAULT_STORAGE_QUOTA_BYTES,
    computeNotesByteSize: computeNotesByteSize,
    formatStorageBytes: formatStorageBytes,
    computeStoragePercent: computeStoragePercent,
    escapeCsvCell: escapeCsvCell,
    buildNotesCsv: buildNotesCsv,
    buildNotesJson: buildNotesJson
  };
});
