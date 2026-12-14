const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { generateShareToken, createShareStore } = require("../lib/share-store");

const owner = {
  userId: "USR_OWNER_1",
  fullName: "Aarav Sharma",
  email: "aarav@sheetkeep.io"
};

const sampleNote = {
  Title: "Q4 Architecture Plan",
  Content: "Ship sharing and offline sync.",
  Category: "Work",
  Color: "sky",
  Updated_At: "14-12-2026 10:00:00 AM"
};

test("generateShareToken produces high-entropy URL-safe unique tokens", () => {
  const t1 = generateShareToken();
  const t2 = generateShareToken();
  assert.ok(t1.length >= 32);
  assert.match(t1, /^[A-Za-z0-9_-]+$/);
  assert.notEqual(t1, t2);
});

test("public link enforces view-only vs editor permissions and token rotation invalidates old links", () => {
  const store = createShareStore();

  // Enable view-only link
  const enabled = store.updateShareSettings(owner, "NOTE_1", {
    publicEnabled: true,
    publicPermission: "view",
    note: sampleNote
  });
  assert.ok(enabled.data.publicEnabled);
  assert.equal(enabled.data.publicPermission, "view");
  const token1 = enabled.data.publicToken;
  assert.ok(token1.length >= 32);

  // Public reader can fetch
  const pubRead = store.getPublicShare(token1);
  assert.equal(pubRead.permission, "view");
  assert.equal(pubRead.note.Title, "Q4 Architecture Plan");
  assert.equal(pubRead.ownerName, "Aarav Sharma");

  // View-only blocks public edit with 403
  const deniedEdit = store.editPublicShare(token1, { Title: "Hacked" }, "Guest");
  assert.equal(deniedEdit.status, 403);

  // Switch to editor and verify edit succeeds
  store.updateShareSettings(owner, "NOTE_1", { publicPermission: "edit" });
  const okEdit = store.editPublicShare(token1, { Title: "Updated Plan", Content: "New details" }, "Guest");
  assert.ok(okEdit.data);
  assert.equal(okEdit.data.note.Title, "Updated Plan");
  assert.equal(okEdit.data.note.Content, "New details");

  // Rotate token invalidates old token immediately
  const rotated = store.updateShareSettings(owner, "NOTE_1", { rotateToken: true });
  assert.notEqual(rotated.data.publicToken, token1);
  assert.equal(store.getPublicShare(token1), null);
  assert.equal(store.getPublicShare(rotated.data.publicToken).note.Title, "Updated Plan");

  // Disable public link revokes access
  store.updateShareSettings(owner, "NOTE_1", { publicEnabled: false });
  assert.equal(store.getPublicShare(rotated.data.publicToken), null);
});

test("collaborator sharing enforces role permissions, blocks self-invite, and persists to disk", () => {
  const tmpFile = path.join(os.tmpdir(), `sheetkeep-shares-test-${Date.now()}.json`);
  try {
    const store = createShareStore({ filePath: tmpFile });

    // Block inviting self
    const selfRes = store.addOrUpdateCollaborator(owner, "NOTE_2", "AARAV@sheetkeep.io", "edit", sampleNote);
    assert.equal(selfRes.status, 400);

    // Add Priya as view-only
    const added = store.addOrUpdateCollaborator(owner, "NOTE_2", "Priya@SheetKeep.io", "view", sampleNote);
    assert.equal(added.data.collaborators.length, 1);
    assert.equal(added.data.collaborators[0].email, "priya@sheetkeep.io");
    assert.equal(added.data.collaborators[0].permission, "view");

    // Priya sees it in Shared with Me
    const sharedList = store.listSharedWithUser("priya@sheetkeep.io");
    assert.equal(sharedList.length, 1);
    assert.equal(sharedList[0].permission, "view");

    // Priya cannot edit while view-only
    const blocked = store.editCollaboratorNote(
      { email: "priya@sheetkeep.io", fullName: "Priya" },
      owner.userId,
      "NOTE_2",
      { Title: "Should Fail" }
    );
    assert.equal(blocked.status, 403);

    // Upgrade Priya to edit
    store.addOrUpdateCollaborator(owner, "NOTE_2", "priya@sheetkeep.io", "edit");
    const edited = store.editCollaboratorNote(
      { email: "priya@sheetkeep.io", fullName: "Priya" },
      owner.userId,
      "NOTE_2",
      { Title: "Co-Authored Plan", Content: "Updated by Priya" }
    );
    assert.ok(edited.data);
    assert.equal(edited.data.note.Title, "Co-Authored Plan");

    // Unrelated user cannot edit
    const stranger = store.editCollaboratorNote(
      { email: "stranger@example.com", fullName: "Stranger" },
      owner.userId,
      "NOTE_2",
      { Title: "Blocked" }
    );
    assert.equal(stranger.status, 403);

    // Reload from disk verifies persistence
    const reloadedStore = createShareStore({ filePath: tmpFile });
    const reloadedList = reloadedStore.listSharedWithUser("priya@sheetkeep.io");
    assert.equal(reloadedList.length, 1);
    assert.equal(reloadedList[0].note.Title, "Co-Authored Plan");

    // Removing collaborator revokes access
    reloadedStore.removeCollaborator(owner, "NOTE_2", "priya@sheetkeep.io");
    assert.equal(reloadedStore.listSharedWithUser("priya@sheetkeep.io").length, 0);
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});
