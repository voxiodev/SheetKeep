const test = require("node:test");
const assert = require("node:assert/strict");
const {
  DEFAULT_STORAGE_QUOTA_BYTES,
  computeNotesByteSize,
  formatStorageBytes,
  computeStoragePercent,
  escapeCsvCell,
  buildNotesCsv,
  buildNotesJson,
  isNotePinned,
  sortActiveNotes,
  mergePinOverrides,
  buildSharePayload,
  resolveAppBaseUrl,
  buildPublicShareLink,
  generateClientShareToken,
  computeHorizontalWheelDelta,
  parseNoteTags,
  collectTagsWithCounts,
  toggleTagSelection,
  pruneSelectedTags,
  noteMatchesSelectedTags,
  formatSelectedTagsSummary,
  evaluatePasswordStrength,
  buildGasGetOptions,
  buildGasPostOptions,
  buildGasFormPostOptions,
  reconcileOptimisticNote,
  mergeNotesWithUnsynced,
  normalizeReminderAt,
  toDateTimeLocalValue,
  isReminderDue,
  computeSnoozedReminderAt,
  formatReminderLabel,
  mergeReminderOverrides,
  computeKeepReminderPresets,
  splitISTDateAndTime,
  combineISTDateAndTime,
  formatKeepDateDropdownLabel,
  formatKeepTimeDropdownLabel,
  formatRepeatRuleLabel,
  parseISTToMillis,
  getTrashRetentionInfo,
  applyTextFormat,
  parseFormattedLines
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
  assert.equal(escapeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell("+1+2"), "'+1+2");
  assert.equal(escapeCsvCell("-100"), "'-100");
  assert.equal(escapeCsvCell("@cmd"), "'@cmd");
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
  assert.equal(lines[0], "Note_ID,Title,Category,Content,Color,Status,Sort_Order,Created_At,Updated_At,Trashed_At,Reminder_At");
  assert.ok(lines[1].includes('"Q3, ""Alpha"" Plan"'));
  assert.ok(lines[1].includes('"Line A\nLine B"'));
});

test("buildNotesJson wraps notes with metadata and computeNotesByteSize returns positive UTF-8 length", () => {
  const sample = [{ Note_ID: "N1", Title: "Roadmap 🚀", Content: "Ship PWA" }];
  assert.ok(computeNotesByteSize(sample) > 20);
  const parsed = JSON.parse(buildNotesJson(sample, { userId: "USR-1", exportedAt: "2026-12-14T12:00:00Z" }));
  assert.equal(parsed.app, "SheetKeep");
  assert.equal(parsed.userId, "USR-1");
  assert.equal(parsed.totalNotes, 1);
  assert.equal(parsed.notes[0].Title, "Roadmap 🚀");
});

test("isNotePinned normalizes booleans, strings, and numbers accurately", () => {
  assert.equal(isNotePinned({ Pinned: true }), true);
  assert.equal(isNotePinned({ Pinned: "true" }), true);
  assert.equal(isNotePinned({ Pinned: "TRUE" }), true);
  assert.equal(isNotePinned({ Pinned: 1 }), true);
  assert.equal(isNotePinned({ Pinned: false }), false);
  assert.equal(isNotePinned({ Pinned: "false" }), false);
  assert.equal(isNotePinned({ Pinned: "N/A" }), false);
  assert.equal(isNotePinned({}), false);
});

test("sortActiveNotes places pinned notes at the very top while preserving Sort_Order within each group", () => {
  const notes = [
    { Note_ID: "n1", Title: "Regular 1", Pinned: false, Sort_Order: 0 },
    { Note_ID: "n2", Title: "Regular 2", Pinned: false, Sort_Order: 1 },
    { Note_ID: "n3", Title: "Critical 2", Pinned: true, Sort_Order: 5 },
    { Note_ID: "n4", Title: "Critical 1", Pinned: "true", Sort_Order: 2 },
    { Note_ID: "n5", Title: "Regular 3", Pinned: "N/A", Sort_Order: 3 }
  ];

  const sorted = sortActiveNotes(notes);
  assert.deepEqual(
    sorted.map((n) => n.Note_ID),
    ["n4", "n3", "n1", "n2", "n5"]
  );
});

test("sortActiveNotes moves notes with active reminders to the very top and restores original position when cleared", () => {
  const baseNotes = [
    { Note_ID: "n1", Title: "Pinned", Pinned: true, Sort_Order: 0, Reminder_At: "" },
    { Note_ID: "n2", Title: "First", Pinned: false, Sort_Order: 1, Reminder_At: "" },
    { Note_ID: "n3", Title: "Second", Pinned: false, Sort_Order: 2, Reminder_At: "N/A" },
    { Note_ID: "n4", Title: "Third", Pinned: false, Sort_Order: 3, Reminder_At: "invalid" },
    { Note_ID: "n5", Title: "Fourth", Pinned: false, Sort_Order: 4, Reminder_At: "" }
  ];

  // Baseline order before any reminder is turned ON
  assert.deepEqual(
    sortActiveNotes(baseNotes).map((n) => n.Note_ID),
    ["n1", "n2", "n3", "n4", "n5"]
  );

  // Turn reminders ON for n4 (later) and n5 (sooner) — both jump above even pinned n1
  const withReminders = baseNotes.map((n) => {
    if (n.Note_ID === "n4") return Object.assign({}, n, { Reminder_At: "2026-12-26T15:00:00.000Z" });
    if (n.Note_ID === "n5") return Object.assign({}, n, { Reminder_At: "2026-12-26T09:00:00.000Z" });
    return n;
  });
  assert.deepEqual(
    sortActiveNotes(withReminders).map((n) => n.Note_ID),
    ["n5", "n4", "n1", "n2", "n3"]
  );

  // Turn reminders OFF — both return cleanly to their exact original positions
  const cleared = withReminders.map((n) =>
    n.Note_ID === "n4" || n.Note_ID === "n5" ? Object.assign({}, n, { Reminder_At: "" }) : n
  );
  assert.deepEqual(
    sortActiveNotes(cleared).map((n) => n.Note_ID),
    ["n1", "n2", "n3", "n4", "n5"]
  );
});

test("mergePinOverrides preserves local pin state and clears pins on trashed notes", () => {
  const serverNotes = [
    { Note_ID: "n1", Status: "Active" },
    { Note_ID: "n2", Status: "Active", Pinned: false },
    { Note_ID: "n3", Status: "Trashed", Pinned: true }
  ];
  const merged = mergePinOverrides(serverNotes, { n1: true, n3: true });
  assert.equal(merged[0].Pinned, true);
  assert.equal(merged[1].Pinned, false);
  assert.equal(merged[2].Pinned, false);
});

test("buildSharePayload formats title, category, and content cleanly", () => {
  const full = buildSharePayload({
    Title: "Sprint Release",
    Category: "Work",
    Content: "Deploy v2 at 5 PM."
  });
  assert.equal(full.title, "Sprint Release");
  assert.equal(full.text, "Sprint Release\nCategory: Work\n\nDeploy v2 at 5 PM.");

  const minimal = buildSharePayload({ Title: "", Category: "N/A", Content: "" });
  assert.equal(minimal.title, "Untitled Note");
  assert.equal(minimal.text, "Untitled Note");
});

test("resolveAppBaseUrl handles root hosts and GitHub Pages subdirectories", () => {
  assert.equal(
    resolveAppBaseUrl({ origin: "http://localhost:3000", pathname: "/" }),
    "http://localhost:3000/"
  );
  assert.equal(
    resolveAppBaseUrl({ origin: "https://alice.github.io", pathname: "/sheetkeep" }),
    "https://alice.github.io/sheetkeep/"
  );
  assert.equal(
    resolveAppBaseUrl({ origin: "https://alice.github.io", pathname: "/sheetkeep/" }),
    "https://alice.github.io/sheetkeep/"
  );
  assert.equal(
    resolveAppBaseUrl({ origin: "https://alice.github.io", pathname: "/sheetkeep/index.html" }),
    "https://alice.github.io/sheetkeep/"
  );
  assert.equal(
    resolveAppBaseUrl({ origin: "https://alice.github.io", pathname: "/sheetkeep/share/abc1234567890" }),
    "https://alice.github.io/sheetkeep/"
  );
});

test("buildGasGetOptions and buildGasPostOptions configure CORS-safe headers without preflight", () => {
  const getOpts = buildGasGetOptions();
  assert.equal(getOpts.method, "GET");
  assert.equal(getOpts.mode, "cors");
  assert.equal(getOpts.credentials, "omit");
  assert.equal(getOpts.redirect, "follow");
  assert.equal(getOpts.cache, "no-store");

  const postOpts = buildGasPostOptions({ action: "login", email: "a@b.com" });
  assert.equal(postOpts.method, "POST");
  assert.equal(postOpts.mode, "cors");
  assert.equal(postOpts.credentials, "omit");
  assert.equal(postOpts.redirect, "follow");
  assert.equal(postOpts.cache, "no-store");
  assert.equal(postOpts.headers["Content-Type"], "text/plain;charset=utf-8");
  assert.deepEqual(JSON.parse(postOpts.body), { action: "login", email: "a@b.com" });

  const formOpts = buildGasFormPostOptions({ action: "login", email: "a@b.com" });
  assert.equal(formOpts.headers["Content-Type"], "application/x-www-form-urlencoded;charset=UTF-8");
  assert.equal(formOpts.redirect, "follow");
  assert.equal(formOpts.mode, "cors");
  assert.equal(formOpts.credentials, "omit");
  assert.ok(formOpts.body.includes("action=login"));
});

test("reconcileOptimisticNote swaps TEMP_ ID with server Note_ID while preserving concurrent local edits and pins", () => {
  const localList = [
    {
      Note_ID: "TEMP_123",
      Title: "Updated Locally",
      Category: "Work",
      Content: "Edited before server replied",
      Color: "mint",
      Status: "Active",
      Pinned: true,
      Updated_At: "14-12-2026 08:10:00 PM",
      _localEdited: true,
      _localPinDirty: true
    }
  ];
  const serverNote = {
    Note_ID: "NOTE_real_999",
    Title: "Original Title",
    Category: "General",
    Content: "Original content",
    Color: "white",
    Status: "Active",
    Pinned: false,
    Updated_At: "14-12-2026 08:09:58 PM"
  };

  const result = reconcileOptimisticNote(localList, "TEMP_123", serverNote);
  assert.equal(result.notes[0].Note_ID, "NOTE_real_999");
  assert.equal(result.notes[0].Title, "Updated Locally");
  assert.equal(result.notes[0].Pinned, true);
  assert.equal(result.localEdited, true);
  assert.equal(result.localPinnedChanged, true);
});

test("mergeNotesWithUnsynced keeps TEMP_ offline notes ahead of fetched server notes", () => {
  const merged = mergeNotesWithUnsynced(
    [{ Note_ID: "NOTE_1", Title: "Cloud Note" }],
    [{ Note_ID: "TEMP_1", Title: "Offline Note" }, { Note_ID: "NOTE_1", Title: "Old Cached" }]
  );
  assert.deepEqual(
    merged.map((n) => n.Note_ID),
    ["TEMP_1", "NOTE_1"]
  );
});

test("buildPublicShareLink generates ?share=token URLs for GitHub Pages and root hosts", () => {
  assert.equal(
    buildPublicShareLink({ origin: "https://voxodev.github.io", pathname: "/SheetKeep/" }, "tok_123456"),
    "https://voxodev.github.io/SheetKeep/?share=tok_123456"
  );
  assert.equal(
    buildPublicShareLink({ origin: "https://voxodev.github.io", pathname: "/SheetKeep/index.html" }, "tok_123456"),
    "https://voxodev.github.io/SheetKeep/?share=tok_123456"
  );
  assert.equal(
    buildPublicShareLink({ origin: "https://voxodev.github.io", pathname: "/SheetKeep" }, "tok_123456"),
    "https://voxodev.github.io/SheetKeep/?share=tok_123456"
  );
  assert.equal(
    buildPublicShareLink({ origin: "http://localhost:3000", pathname: "/" }, "tok_123456"),
    "http://localhost:3000/?share=tok_123456"
  );
  assert.equal(
    buildPublicShareLink({ origin: "https://voxodev.github.io", pathname: "/SheetKeep/" }, ""),
    ""
  );
});

test("generateClientShareToken creates URL-safe unique tokens of sufficient length", () => {
  const a = generateClientShareToken();
  const b = generateClientShareToken();
  assert.match(a, /^[A-Za-z0-9_-]{16,80}$/);
  assert.match(b, /^[A-Za-z0-9_-]{16,80}$/);
  assert.notEqual(a, b);
});

test("computeHorizontalWheelDelta maps vertical mouse wheel deltas to horizontal scroll", () => {
  assert.equal(computeHorizontalWheelDelta({ deltaX: 0, deltaY: 120, deltaMode: 0 }, 360), 120);
  assert.equal(computeHorizontalWheelDelta({ deltaX: 0, deltaY: -80, deltaMode: 0 }, 360), -80);
  assert.equal(computeHorizontalWheelDelta({ deltaX: 0, deltaY: 3, deltaMode: 1 }, 360), 48);
  assert.equal(computeHorizontalWheelDelta({ deltaX: 0, deltaY: 1, deltaMode: 2 }, 400), 400);
  assert.equal(computeHorizontalWheelDelta({ deltaX: 60, deltaY: 10, deltaMode: 0 }, 360), 0);
  assert.equal(computeHorizontalWheelDelta({ deltaX: 0, deltaY: 0, deltaMode: 0 }, 360), 0);
});

test("parseNoteTags extracts deduplicated tags from comma-separated categories and content hashtags", () => {
  assert.deepEqual(
    parseNoteTags({
      Category: "Work, Urgent, work",
      Content: "Ship release #frontend and #urgent (#Q4-goal)"
    }),
    ["Work", "Urgent", "frontend", "Q4-goal"]
  );
  assert.deepEqual(parseNoteTags({ Category: "N/A", Content: "Plain text" }), []);
  assert.deepEqual(parseNoteTags({ Category: "All", Content: "Check #123 numbers only" }), []);
});

test("collectTagsWithCounts counts unique tags across notes sorted by frequency then name", () => {
  const sample = [
    { Category: "Work, Urgent", Content: "#frontend" },
    { Category: "Work", Content: "" },
    { Category: "Personal, Urgent", Content: "" },
    { Category: "Ideas", Content: "#frontend" }
  ];
  assert.deepEqual(collectTagsWithCounts(sample), [
    { tag: "frontend", key: "frontend", count: 2 },
    { tag: "Urgent", key: "urgent", count: 2 },
    { tag: "Work", key: "work", count: 2 },
    { tag: "Ideas", key: "ideas", count: 1 },
    { tag: "Personal", key: "personal", count: 1 }
  ]);
});

test("toggleTagSelection, pruneSelectedTags, noteMatchesSelectedTags, and formatSelectedTagsSummary work cleanly", () => {
  let selected = [];
  selected = toggleTagSelection(selected, "Work");
  selected = toggleTagSelection(selected, "Urgent");
  assert.deepEqual(selected, ["Work", "Urgent"]);

  assert.deepEqual(toggleTagSelection(selected, "work"), ["Urgent"]);
  assert.deepEqual(toggleTagSelection(selected, "All"), []);

  assert.deepEqual(
    pruneSelectedTags(["Work", "DeletedTag", "urgent"], [{ tag: "Work" }, { tag: "Urgent" }]),
    ["Work", "urgent"]
  );

  const noteBoth = { Category: "Work, Urgent", Content: "#frontend" };
  const noteWork = { Category: "Work", Content: "" };
  const noteOther = { Category: "Ideas", Content: "" };

  assert.equal(noteMatchesSelectedTags(noteOther, [], "all"), true);
  assert.equal(noteMatchesSelectedTags(noteWork, ["Work", "Urgent"], "any"), true);
  assert.equal(noteMatchesSelectedTags(noteWork, ["Work", "Urgent"], "all"), false);
  assert.equal(noteMatchesSelectedTags(noteBoth, ["work", "URGENT"], "all"), true);
  assert.equal(noteMatchesSelectedTags(noteOther, ["Work", "Urgent"], "any"), false);

  assert.deepEqual(formatSelectedTagsSummary(["Work"], "any", 1), {
    heading: "Work",
    subheading: "Showing 1 note tagged Work"
  });
  assert.deepEqual(formatSelectedTagsSummary(["Work", "Urgent"], "all", 2), {
    heading: "2 Tags Selected",
    subheading: "Showing 2 notes matching Work and Urgent"
  });
});

test("evaluatePasswordStrength classifies empty, weak, fair, good, and strong passwords", () => {
  assert.deepEqual(evaluatePasswordStrength(""), { score: 0, label: "", level: "empty", percent: 0 });
  assert.equal(evaluatePasswordStrength("123").level, "weak");
  assert.equal(evaluatePasswordStrength("abcdef").level, "weak");
  assert.equal(evaluatePasswordStrength("Abcdef1").level, "fair");
  assert.equal(evaluatePasswordStrength("Abcdef1234").level, "good");
  assert.deepEqual(evaluatePasswordStrength("Str0ng!Pass#99"), {
    score: 4,
    label: "Strong",
    level: "strong",
    percent: 100
  });
});

test("reminder helpers normalize, format, check due status, and merge overrides cleanly", () => {
  assert.equal(normalizeReminderAt(""), "");
  assert.equal(normalizeReminderAt("N/A"), "");
  assert.equal(normalizeReminderAt("not-a-date"), "");

  const iso = normalizeReminderAt("2026-12-26T09:30:00.000Z");
  assert.equal(iso, "2026-12-26T09:30:00.000Z");
  // Naive datetime-local strings must be interpreted strictly as IST (+05:30)
  assert.equal(normalizeReminderAt("2026-12-26T20:30"), "2026-12-26T15:00:00.000Z");
  assert.equal(normalizeReminderAt("26-12-2026 08:30:00 PM"), "2026-12-26T15:00:00.000Z");
  assert.equal(toDateTimeLocalValue("2026-12-26T15:00:00.000Z"), "2026-12-26T20:30");
  assert.equal(toDateTimeLocalValue(iso), "2026-12-26T15:00");
  assert.equal(toDateTimeLocalValue("invalid"), "");

  const pastMs = new Date("2026-12-25T10:00:00.000Z").getTime();
  const futureMs = new Date("2026-12-27T10:00:00.000Z").getTime();
  assert.equal(isReminderDue(iso, pastMs), false);
  assert.equal(isReminderDue(iso, futureMs), true);
  assert.equal(isReminderDue("", futureMs), false);

  assert.equal(computeSnoozedReminderAt(15, pastMs), "2026-12-25T10:15:00.000Z");
  assert.equal(computeSnoozedReminderAt(60, pastMs), "2026-12-25T11:00:00.000Z");
  assert.equal(computeSnoozedReminderAt(0, pastMs), "");
  assert.equal(computeSnoozedReminderAt(-10, pastMs), "");
  assert.equal(computeSnoozedReminderAt("bad", pastMs), "");

  assert.equal(formatReminderLabel("", pastMs), "");
  assert.ok(formatReminderLabel(iso, pastMs).includes("IST"));
  assert.ok(formatReminderLabel(iso, futureMs).startsWith("Due · "));

  const merged = mergeReminderOverrides(
    [
      { Note_ID: "N1", Status: "Active", Reminder_At: "" },
      { Note_ID: "N2", Status: "Active", Reminder_At: iso },
      { Note_ID: "N3", Status: "Trashed", Reminder_At: iso }
    ],
    { N1: iso, N2: "" }
  );
  assert.equal(merged[0].Reminder_At, iso);
  assert.equal(merged[1].Reminder_At, "");
  assert.equal(merged[2].Reminder_At, "");
});

test("Keep-style reminder presets, IST date/time split-combine, and repeat formatters work accurately", () => {
  // Saturday Dec 26, 2026 at 17:57 IST (12:27 UTC)
  const sat557pmIST = Date.UTC(2026, 11, 26, 12, 27, 0);
  const presets = computeKeepReminderPresets(sat557pmIST);
  assert.equal(presets.laterToday.label, "Later today");
  assert.equal(presets.laterToday.timeText, "6:00 PM");
  assert.equal(presets.laterToday.iso, "2026-12-26T12:30:00.000Z"); // 18:00 IST
  assert.equal(presets.tomorrowMorning.label, "Tomorrow morning");
  assert.equal(presets.tomorrowMorning.timeText, "8:00 AM");
  assert.equal(presets.tomorrowMorning.iso, "2026-12-27T02:30:00.000Z"); // Dec 27 08:00 IST
  assert.equal(presets.nextWeek.label, "Next Saturday");
  assert.equal(presets.nextWeek.timeText, "8:00 AM");
  assert.equal(presets.nextWeek.iso, "2027-01-02T02:30:00.000Z"); // Jan 2 08:00 IST

  // Past 6:00 PM IST -> rolls Later today cleanly to 9:00 PM IST
  const sat610pmIST = Date.UTC(2026, 11, 26, 12, 40, 0);
  const eveningPresets = computeKeepReminderPresets(sat610pmIST);
  assert.equal(eveningPresets.laterToday.timeText, "9:00 PM");
  assert.equal(eveningPresets.laterToday.iso, "2026-12-26T15:30:00.000Z");

  // Default split when no reminder exists before 9 PM IST -> Dec 26 at 21:00 (9:00 PM)
  assert.deepEqual(splitISTDateAndTime("", sat557pmIST), {
    dateStr: "2026-12-26",
    timeStr: "21:00"
  });
  // Existing ISO -> exact IST date & time
  assert.deepEqual(splitISTDateAndTime("2026-12-26T15:30:00.000Z", sat557pmIST), {
    dateStr: "2026-12-26",
    timeStr: "21:00"
  });
  assert.equal(combineISTDateAndTime("2026-12-26", "21:00"), "2026-12-26T15:30:00.000Z");
  assert.equal(combineISTDateAndTime("2026-02-31", "21:00"), "");

  assert.equal(formatKeepDateDropdownLabel("2026-12-26", sat557pmIST), "December 26");
  assert.equal(formatKeepDateDropdownLabel("2027-01-02", sat557pmIST), "January 2, 2027");
  assert.equal(formatKeepTimeDropdownLabel("21:00"), "9:00 PM");
  assert.equal(formatKeepTimeDropdownLabel("08:00"), "8:00 AM");

  assert.equal(formatRepeatRuleLabel("none"), "Does not repeat");
  assert.equal(formatRepeatRuleLabel("daily"), "Daily");
  assert.equal(formatRepeatRuleLabel("weekly"), "Weekly");
  assert.equal(formatRepeatRuleLabel("monthly"), "Monthly");
  assert.equal(formatRepeatRuleLabel("yearly"), "Yearly");
  assert.equal(formatRepeatRuleLabel("custom:2:weeks"), "Every 2 weeks");
  assert.equal(formatRepeatRuleLabel("custom:1:months"), "Every month");
});

test("parseISTToMillis and getTrashRetentionInfo compute exact 30-day Recycle Bin countdown", () => {
  assert.equal(parseISTToMillis(""), null);
  assert.equal(parseISTToMillis("N/A"), null);
  assert.equal(parseISTToMillis("not-a-date"), null);

  // 25-12-2026 12:00:00 PM IST === 2026-12-25T06:30:00.000Z
  const dec25NoonIST = parseISTToMillis("25-12-2026 12:00:00 PM");
  assert.equal(dec25NoonIST, Date.UTC(2026, 11, 25, 6, 30, 0));

  // Midnight AM edge case: 25-12-2026 12:00:00 AM IST === 2026-12-24T18:30:00.000Z
  assert.equal(parseISTToMillis("25-12-2026 12:00:00 AM"), Date.UTC(2026, 11, 24, 18, 30, 0));

  const DAY = 24 * 60 * 60 * 1000;
  assert.equal(getTrashRetentionInfo("N/A", dec25NoonIST), null);

  const justTrashed = getTrashRetentionInfo("25-12-2026 12:00:00 PM", dec25NoonIST + 10000);
  assert.equal(justTrashed.daysLeft, 30);
  assert.equal(justTrashed.label, "30 days left");
  assert.equal(justTrashed.urgency, "normal");

  const tenDaysLater = getTrashRetentionInfo("25-12-2026 12:00:00 PM", dec25NoonIST + 10 * DAY);
  assert.equal(tenDaysLater.daysLeft, 20);
  assert.equal(tenDaysLater.label, "20 days left");
  assert.equal(tenDaysLater.urgency, "normal");

  const twentyFiveDaysLater = getTrashRetentionInfo("25-12-2026 12:00:00 PM", dec25NoonIST + 25 * DAY);
  assert.equal(twentyFiveDaysLater.daysLeft, 5);
  assert.equal(twentyFiveDaysLater.label, "5 days left");
  assert.equal(twentyFiveDaysLater.urgency, "urgent");

  const almostExpired = getTrashRetentionInfo("25-12-2026 12:00:00 PM", dec25NoonIST + 29.5 * DAY);
  assert.equal(almostExpired.daysLeft, 1);
  assert.equal(almostExpired.label, "1 day left");
  assert.equal(almostExpired.urgency, "urgent");

  const expired = getTrashRetentionInfo("25-12-2026 12:00:00 PM", dec25NoonIST + 31 * DAY);
  assert.equal(expired.daysLeft, 0);
  assert.equal(expired.label, "Deletes soon");
  assert.equal(expired.urgency, "expired");
});

test("applyTextFormat toggles bold, italic, and bullet lists cleanly", () => {
  // Bold: empty selection inserts placeholder and selects it
  const boldEmpty = applyTextFormat("Hello ", 6, 6, "bold");
  assert.equal(boldEmpty.value, "Hello **bold text**");
  assert.equal(boldEmpty.value.slice(boldEmpty.selectionStart, boldEmpty.selectionEnd), "bold text");

  // Bold: wrap selection and toggle back off (surrounding markers)
  const boldWrap = applyTextFormat("Hello world", 6, 11, "bold");
  assert.equal(boldWrap.value, "Hello **world**");
  assert.equal(boldWrap.value.slice(boldWrap.selectionStart, boldWrap.selectionEnd), "world");

  const boldUnwrap = applyTextFormat(boldWrap.value, boldWrap.selectionStart, boldWrap.selectionEnd, "bold");
  assert.equal(boldUnwrap.value, "Hello world");
  assert.equal(boldUnwrap.value.slice(boldUnwrap.selectionStart, boldUnwrap.selectionEnd), "world");

  // Bold: unwrap when markers are inside selection
  const boldInnerUnwrap = applyTextFormat("Hello **world**", 6, 15, "bold");
  assert.equal(boldInnerUnwrap.value, "Hello world");

  // Italic: empty selection inserts placeholder
  const italicEmpty = applyTextFormat("", 0, 0, "italic");
  assert.equal(italicEmpty.value, "*italic text*");
  assert.equal(italicEmpty.value.slice(italicEmpty.selectionStart, italicEmpty.selectionEnd), "italic text");

  // Italic: wrap and unwrap without confusing **bold** markers
  const italicOnBold = applyTextFormat("**world**", 2, 7, "italic");
  assert.equal(italicOnBold.value, "***world***");
  const unwrapItalicFromBold = applyTextFormat("***world***", 3, 8, "italic");
  assert.equal(unwrapItalicFromBold.value, "**world**");

  // Bullet: empty line inserts "- "
  const bulletEmpty = applyTextFormat("", 0, 0, "bullet");
  assert.equal(bulletEmpty.value, "- ");
  assert.equal(bulletEmpty.selectionStart, 2);
  assert.equal(bulletEmpty.selectionEnd, 2);

  // Bullet: single line toggle on and off
  const bulletSingle = applyTextFormat("Buy milk", 2, 5, "bullet");
  assert.equal(bulletSingle.value, "- Buy milk");
  const bulletSingleOff = applyTextFormat(bulletSingle.value, 0, bulletSingle.value.length, "bullet");
  assert.equal(bulletSingleOff.value, "Buy milk");

  // Bullet: multi-line adds to non-empty lines and preserves already-bulleted lines, then removes all
  const multi = "First\n- Second\n\nThird";
  const multiOn = applyTextFormat(multi, 0, multi.length, "bullet");
  assert.equal(multiOn.value, "- First\n- Second\n\n- Third");
  const multiOff = applyTextFormat(multiOn.value, 0, multiOn.value.length, "bullet");
  assert.equal(multiOff.value, "First\nSecond\n\nThird");

  // Bullet: trailing newline does not pull in the following line
  const trailingNl = applyTextFormat("One\nTwo\nThree", 0, 4, "bullet");
  assert.equal(trailingNl.value, "- One\nTwo\nThree");
});

test("parseFormattedLines parses bold, italic, combined, nested, bullets, and literal asterisks", () => {
  assert.deepEqual(parseFormattedLines(""), []);

  const parsed = parseFormattedLines("Hello **bold** and *italic*\n- First ***both*** item\n2 * 3 * 4\nUnclosed **star");
  assert.equal(parsed.length, 4);

  assert.deepEqual(parsed[0], {
    type: "line",
    runs: [
      { text: "Hello ", bold: false, italic: false },
      { text: "bold", bold: true, italic: false },
      { text: " and ", bold: false, italic: false },
      { text: "italic", bold: false, italic: true }
    ]
  });

  assert.deepEqual(parsed[1], {
    type: "bullet",
    runs: [
      { text: "First ", bold: false, italic: false },
      { text: "both", bold: true, italic: true },
      { text: " item", bold: false, italic: false }
    ]
  });

  assert.deepEqual(parsed[2], {
    type: "line",
    runs: [{ text: "2 * 3 * 4", bold: false, italic: false }]
  });

  assert.deepEqual(parsed[3], {
    type: "line",
    runs: [{ text: "Unclosed **star", bold: false, italic: false }]
  });

  // Nested italic inside bold
  const nested = parseFormattedLines("**bold *and italic***");
  assert.deepEqual(nested[0], {
    type: "line",
    runs: [
      { text: "bold ", bold: true, italic: false },
      { text: "and italic", bold: true, italic: true }
    ]
  });
});

test("checklist helpers, edited short date, and Drive folder ID parser work accurately", () => {
  const {
    parseFormattedLines,
    extractChecklistItems,
    serializeChecklistItems,
    formatEditedShortDate,
    parseDriveFolderId
  } = require("../js/workspace-utils.js");

  const parsed = parseFormattedLines("- [ ] Buy milk\n- [x] Call **Alex**");
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].type, "checkbox");
  assert.equal(parsed[0].checked, false);
  assert.equal(parsed[1].type, "checkbox");
  assert.equal(parsed[1].checked, true);
  assert.deepEqual(parsed[1].runs, [
    { text: "Call ", bold: false, italic: false },
    { text: "Alex", bold: true, italic: false }
  ]);

  const items = extractChecklistItems("- [x] Done task\n- [ ] Open task\nPlain note line");
  assert.deepEqual(items, [
    { checked: true, text: "Done task" },
    { checked: false, text: "Open task" },
    { checked: false, text: "Plain note line" }
  ]);
  assert.equal(
    serializeChecklistItems([
      { checked: true, text: "Done task" },
      { checked: false, text: "   " },
      { checked: false, text: "Next task" }
    ]),
    "- [x] Done task\n- [ ] Next task"
  );

  assert.equal(formatEditedShortDate("22 Oct 2024, 10:27 AM"), "Edited Oct 22, 2024");
  assert.equal(formatEditedShortDate(""), "Edited just now");

  assert.equal(
    parseDriveFolderId("https://drive.google.com/drive/folders/1xcUgdz01v8DIcY06N9hNgMhEEb4jte_H?usp=drive_link"),
    "1xcUgdz01v8DIcY06N9hNgMhEEb4jte_H"
  );
  assert.equal(parseDriveFolderId("invalid"), "");
});

test("OneSignal config, subscriptionId extraction, and reminder payload attachment work safely", () => {
  const {
    getOneSignalConfig,
    getSafeOneSignalSubscriptionId,
    extractSubscriptionIdFromChangeEvent,
    attachSubscriptionId
  } = require("../js/workspace-utils.js");

  const ghCfg = getOneSignalConfig("/SheetKeep/", "voxiodev.github.io");
  assert.equal(ghCfg.appId, "a3352f2b-4b7c-4881-9e04-8408185d504c");
  assert.equal(ghCfg.serviceWorkerPath, "SheetKeep/OneSignalSDKWorker.js");
  assert.deepEqual(ghCfg.serviceWorkerParam, { scope: "/SheetKeep/" });
  assert.equal(ghCfg.allowLocalhostAsSecureOrigin, false);

  const localCfg = getOneSignalConfig("/", "localhost");
  assert.equal(localCfg.serviceWorkerPath, "OneSignalSDKWorker.js");
  assert.deepEqual(localCfg.serviceWorkerParam, { scope: "/" });
  assert.equal(localCfg.allowLocalhostAsSecureOrigin, true);

  assert.equal(
    getSafeOneSignalSubscriptionId({ User: { PushSubscription: { id: "  sub-12345  " } } }),
    "sub-12345"
  );
  assert.equal(getSafeOneSignalSubscriptionId({ User: { PushSubscription: { id: null } } }), "");
  assert.equal(getSafeOneSignalSubscriptionId(undefined), "");
  assert.equal(
    getSafeOneSignalSubscriptionId({ User: { PushSubscription: { id: null, optedIn: true } } }, " cached-99 "),
    "cached-99"
  );
  assert.equal(
    getSafeOneSignalSubscriptionId({ User: { PushSubscription: { id: "", optedIn: false } } }, "cached-99"),
    ""
  );
  assert.equal(
    extractSubscriptionIdFromChangeEvent(
      { current: { id: "  ev-sub-777  " } },
      { User: { PushSubscription: { id: "old-111" } } }
    ),
    "ev-sub-777"
  );
  assert.equal(
    extractSubscriptionIdFromChangeEvent(
      { current: { id: "" } },
      { User: { PushSubscription: { id: "live-222" } } }
    ),
    "live-222"
  );

  const original = { action: "reminder", noteId: "N1", reminderAt: "2026-12-26T09:00:00+05:30" };
  const enriched = attachSubscriptionId(original, " sub-abc ");
  assert.equal(enriched.subscriptionId, "sub-abc");
  assert.equal(enriched.noteId, "N1");
  assert.equal(Object.prototype.hasOwnProperty.call(original, "subscriptionId"), false);
  assert.equal(attachSubscriptionId(original, null).subscriptionId, "");
});

test("computeNotesListSignature and computeSharesSignature are order-stable and detect real edits", () => {
  const {
    computeNotesListSignature,
    computeSharesSignature
  } = require("../js/workspace-utils.js");

  const n1 = { Note_ID: "N1", Title: "Alpha", Content: "One", Category: "Work", Color: "white", Status: "Active", Sort_Order: 1, Pinned: false, Reminder_At: "" };
  const n2 = { Note_ID: "N2", Title: "Beta", Content: "Two", Category: "Home", Color: "yellow", Status: "Active", Sort_Order: 2, Pinned: true, Reminder_At: "" };
  assert.equal(computeNotesListSignature([n1, n2]), computeNotesListSignature([n2, n1]));
  assert.notEqual(
    computeNotesListSignature([n1, n2]),
    computeNotesListSignature([Object.assign({}, n1, { Content: "One updated" }), n2])
  );
  assert.notEqual(
    computeNotesListSignature([n1, n2]),
    computeNotesListSignature([Object.assign({}, n1, { Reminder_Error: "OneSignal HTTP 401" }), n2])
  );
  assert.notEqual(
    computeNotesListSignature([n1, n2]),
    computeNotesListSignature([Object.assign({}, n1, { Reminder_Sent: "Yes" }), n2])
  );

  const ownedA = [{ noteId: "N1", publicEnabled: true, publicPermission: "view", publicToken: "abc", version: 2, collaborators: [{ email: "b@x.com", permission: "edit" }, { email: "a@x.com", permission: "view" }] }];
  const ownedB = [{ noteId: "N1", publicEnabled: true, publicPermission: "view", publicToken: "abc", version: 2, collaborators: [{ email: "a@x.com", permission: "view" }, { email: "b@x.com", permission: "edit" }] }];
  const sharedA = [{ shareKey: "u1:N9", permission: "edit", ownerName: "Sam", ownerEmail: "sam@x.com", note: { Title: "S", Content: "C", Category: "G", Color: "mint", Updated_At: "2026-12-26" } }];
  assert.equal(computeSharesSignature(ownedA, sharedA), computeSharesSignature(ownedB, sharedA));
  assert.notEqual(
    computeSharesSignature(ownedA, sharedA),
    computeSharesSignature(ownedA, [Object.assign({}, sharedA[0], { permission: "view" })])
  );
});

test("shouldHideNotificationPrompt hides prompt when granted or subscribed and keeps visible otherwise", () => {
  const { shouldHideNotificationPrompt } = require("../js/workspace-utils.js");

  assert.equal(shouldHideNotificationPrompt({ subscribed: false, permission: "default" }), false);
  assert.equal(shouldHideNotificationPrompt({ subscribed: false, permission: "denied" }), false);
  assert.equal(shouldHideNotificationPrompt({ subscribed: false, permission: "unsupported" }), false);
  assert.equal(shouldHideNotificationPrompt({ subscribed: false, permission: "granted" }), true);
  assert.equal(shouldHideNotificationPrompt({ subscribed: false, permission: "GRANTED" }), true);
  assert.equal(shouldHideNotificationPrompt({ subscribed: true, permission: "default" }), true);
  assert.equal(shouldHideNotificationPrompt({ subscribed: true, permission: "granted" }), true);
});

test("Indian +91 mobile helpers keep immutable prefix, format digits, and validate 10-digit numbers", () => {
  const {
    extractIndianMobileDigits,
    formatIndianMobileInput,
    normalizeIndianMobileForSave
  } = require("../js/workspace-utils.js");

  assert.equal(formatIndianMobileInput(""), "+91 ");
  assert.equal(formatIndianMobileInput("+"), "+91 ");
  assert.equal(formatIndianMobileInput("+9"), "+91 ");
  assert.equal(formatIndianMobileInput("+91"), "+91 ");
  assert.equal(formatIndianMobileInput("+91 "), "+91 ");
  assert.equal(formatIndianMobileInput("+9 98765"), "+91 98765");
  assert.equal(formatIndianMobileInput("9876543210"), "+91 9876543210");
  assert.equal(formatIndianMobileInput("919876543210"), "+91 9876543210");
  assert.equal(formatIndianMobileInput("09876543210"), "+91 9876543210");
  assert.equal(formatIndianMobileInput("+91 98765-4321099"), "+91 9876543210");
  assert.equal(extractIndianMobileDigits("+91 98765abc43210"), "9876543210");

  assert.deepEqual(normalizeIndianMobileForSave("+91 "), { valid: true, value: "", digits: "" });
  assert.deepEqual(normalizeIndianMobileForSave("+91 98765"), { valid: false, value: "+91 98765", digits: "98765" });
  assert.deepEqual(normalizeIndianMobileForSave("+91 9876543210"), { valid: true, value: "+91 9876543210", digits: "9876543210" });
});

test("permanent media helpers extract Drive IDs, build permanent URLs, serialize without JSON, and detect changes in list signature", () => {
  const {
    extractDriveFileId,
    buildPermanentMediaUrl,
    normalizeAttachment,
    serializeNoteAttachments,
    parseNoteAttachments,
    computeNotesListSignature
  } = require("../js/workspace-utils.js");

  assert.equal(extractDriveFileId("1abcDEF_234-567"), "1abcDEF_234-567");
  assert.equal(extractDriveFileId("https://lh3.googleusercontent.com/d/1abcDEF_234-567"), "1abcDEF_234-567");
  assert.equal(extractDriveFileId("https://drive.google.com/uc?export=download&id=1audXYZ_999"), "1audXYZ_999");
  assert.equal(extractDriveFileId("https://drive.google.com/thumbnail?id=1oldThumb_111&sz=w1000"), "1oldThumb_111");
  assert.equal(extractDriveFileId("blob:https://example.com/12345"), "");
  assert.equal(extractDriveFileId("https://evil.example.com/d/1abcDEF_234"), "");

  assert.equal(buildPermanentMediaUrl("1imgId_123", "image"), "https://lh3.googleusercontent.com/d/1imgId_123");
  assert.equal(buildPermanentMediaUrl("1drwId_456", "drawing"), "https://lh3.googleusercontent.com/d/1drwId_456");
  assert.equal(buildPermanentMediaUrl("1audId_789", "audio"), "https://drive.google.com/uc?export=download&id=1audId_789");

  const items = [
    { fileId: "1imgId_123", kind: "image", mimeType: "image/jpeg", name: "photo::one||bad.jpg" },
    { fileId: "1drwId_456", kind: "drawing", mimeType: "image/png", name: "sketch.png" },
    { fileId: "1audId_789", kind: "audio", mimeType: "audio/webm", name: "Voice Note.webm" },
    { url: "blob:https://example.com/temp-should-drop", mimeType: "image/jpeg", name: "temp.jpg" }
  ];
  const serialized = serializeNoteAttachments(items);
  assert.equal(serialized.includes("{"), false);
  assert.equal(serialized.includes("blob:"), false);

  const parsed = parseNoteAttachments(serialized);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].url, "https://lh3.googleusercontent.com/d/1imgId_123");
  assert.equal(parsed[1].kind, "drawing");
  assert.equal(parsed[1].url, "https://lh3.googleusercontent.com/d/1drwId_456");
  assert.equal(parsed[2].kind, "audio");
  assert.equal(parsed[2].url, "https://drive.google.com/uc?export=download&id=1audId_789");

  const legacyNorm = normalizeAttachment({
    driveFileId: "1legacy_999",
    url: "https://drive.google.com/thumbnail?id=1legacy_999&sz=w1000",
    mimeType: "image/jpeg",
    name: "legacy.jpg"
  });
  assert.equal(legacyNorm.fileId, "1legacy_999");
  assert.equal(legacyNorm.url, "https://lh3.googleusercontent.com/d/1legacy_999");

  const sigWithout = computeNotesListSignature([{ Note_ID: "N1", Title: "A", Attachments: [] }]);
  const sigWith = computeNotesListSignature([{ Note_ID: "N1", Title: "A", Attachments: parsed }]);
  assert.notEqual(sigWithout, sigWith);
});

