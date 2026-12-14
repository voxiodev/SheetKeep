const test = require("node:test");
const assert = require("node:assert/strict");
const {
  DEFAULT_STORAGE_QUOTA_BYTES,
  computeNotesByteSize,
  formatStorageBytes,
  computeStoragePercent,
  escapeCsvCell,
  buildNotesCsv,
  buildNotesJson
} = require("../js/workspace-utils.js");

test("formatStorageBytes formats bytes, KB, and MB cleanly", () => {
  assert.equal(formatStorageBytes(0), "0 B");
  assert.equal(formatStorageBytes(512), "512 B");
  assert.equal(formatStorageBytes(1536), "1.5 KB");
  assert.equal(formatStorageBytes(2.5 * 1024 * 1024), "2.50 MB");
});

test("computeStoragePercent clamps between 2% and 100%", () => {
  assert.equal(computeStoragePercent(0, DEFAULT_STORAGE_QUOTA_BYTES), 2);
  assert.equal(computeStoragePercent(500, DEFAULT_STORAGE_QUOTA_BYTES), 2);
  assert.equal(computeStoragePercent(2.5 * 1024 * 1024, DEFAULT_STORAGE_QUOTA_BYTES), 50);
  assert.equal(computeStoragePercent(10 * 1024 * 1024, DEFAULT_STORAGE_QUOTA_BYTES), 100);
});

test("escapeCsvCell properly quotes commas, quotes, and newlines", () => {
  assert.equal(escapeCsvCell("Simple"), "Simple");
  assert.equal(escapeCsvCell('Hello, "World"'), '"Hello, ""World"""');
  assert.equal(escapeCsvCell("Line 1\nLine 2"), '"Line 1\nLine 2"');
});

test("buildNotesCsv serializes headers and escaped note rows", () => {
  const csv = buildNotesCsv([
    {
      Note_ID: "N1",
      Title: 'Q3, "Alpha" Plan',
      Category: "Work",
      Content: "Line A\nLine B",
      Color: "yellow",
      Status: "Trashed",
      Sort_Order: 0,
      Created_At: "14-12-2026 05:00:00 PM",
      Updated_At: "14-12-2026 05:10:00 PM",
      Trashed_At: "14-12-2026 05:15:00 PM"
    }
  ]);
  const lines = csv.split("\r\n");
  assert.equal(lines[0], "Note_ID,Title,Category,Content,Color,Status,Sort_Order,Created_At,Updated_At,Trashed_At");
  assert.ok(lines[1].includes('"Q3, ""Alpha"" Plan"'));
  assert.ok(lines[1].includes('"Line A\nLine B"'));
});

test("buildNotesJson wraps notes with metadata and computeNotesByteSize returns positive UTF-8 length", () => {
  const sample = [{ Note_ID: "N1", Title: "Roadmap 🚀", Content: "Ship PWA" }];
  assert.ok(computeNotesByteSize(sample) > 20);
  const parsed = JSON.parse(buildNotesJson(sample, { userId: "USR-1", exportedAt: "2026-12-14T12:00:00Z" }));
  assert.equal(parsed.app, "SheetKeep Pro");
  assert.equal(parsed.userId, "USR-1");
  assert.equal(parsed.totalNotes, 1);
  assert.equal(parsed.notes[0].Title, "Roadmap 🚀");
});
