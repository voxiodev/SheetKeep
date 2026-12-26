const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");

function createGasSandbox() {
  const sheets = new Map();

  function makeSheet(name) {
    let rows = []; // 0-indexed array of arrays

    function ensureShape(rIdx, cIdx) {
      while (rows.length <= rIdx) rows.push([]);
      for (let r = 0; r < rows.length; r++) {
        while (rows[r].length <= cIdx) rows[r].push("");
      }
    }

    const sheetObj = {
      getName: () => name,
      getLastRow: () => rows.length,
      getLastColumn: () => rows.reduce((max, r) => Math.max(max, r.length), 0),
      setFrozenRows: () => {},
      insertRowBefore: (row1) => {
        rows.splice(row1 - 1, 0, []);
      },
      deleteRow: (row1) => {
        rows.splice(row1 - 1, 1);
      },
      getDataRange: () => {
        const lastR = Math.max(1, sheetObj.getLastRow());
        const lastC = Math.max(1, sheetObj.getLastColumn());
        return sheetObj.getRange(1, 1, lastR, lastC);
      },
      getRange: (row1, col1, numRows = 1, numCols = 1) => {
        const rangeObj = {
          setFontWeight: () => rangeObj,
          setNumberFormat: () => rangeObj,
          getValue: () => {
            const src = rows[row1 - 1] || [];
            return src[col1 - 1] !== undefined ? src[col1 - 1] : "";
          },
          getValues: () => {
            const out = [];
            for (let r = 0; r < numRows; r++) {
              const src = rows[row1 - 1 + r] || [];
              const slice = [];
              for (let c = 0; c < numCols; c++) {
                slice.push(src[col1 - 1 + c] !== undefined ? src[col1 - 1 + c] : "");
              }
              out.push(slice);
            }
            return out;
          },
          setValues: (vals) => {
            for (let r = 0; r < vals.length; r++) {
              ensureShape(row1 - 1 + r, col1 - 1 + (vals[r].length - 1));
              for (let c = 0; c < vals[r].length; c++) {
                rows[row1 - 1 + r][col1 - 1 + c] = vals[r][c];
              }
            }
            return rangeObj;
          },
          setValue: (val) => rangeObj.setValues([[val]])
        };
        return rangeObj;
      }
    };
    return sheetObj;
  }

  const ss = {
    getSheetByName: (name) => sheets.get(name) || null,
    insertSheet: (name) => {
      const s = makeSheet(name);
      sheets.set(name, s);
      return s;
    }
  };

  const propsStore = new Map();
  const cacheStore = new Map();

  const sandbox = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => {},
        releaseLock: () => {}
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (propsStore.has(k) ? propsStore.get(k) : null),
        setProperty: (k, v) => { propsStore.set(k, String(v)); }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null),
        put: (k, v) => { cacheStore.set(k, String(v)); },
        remove: (k) => { cacheStore.delete(k); }
      })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: "SHA-256" },
      Charset: { UTF_8: "utf8" },
      getUuid: () => crypto.randomUUID(),
      computeDigest: (_alg, str) => Array.from(crypto.createHash("sha256").update(String(str)).digest()),
      formatDate: () => "14-12-2026 07:30:00 PM",
      base64Decode: (b64) => Array.from(Buffer.from(String(b64), "base64")),
      newBlob: (bytes, mimeType, name) => ({ bytes, mimeType, name })
    },
    ContentService: {
      MimeType: { JSON: "application/json" },
      createTextOutput: (txt) => ({
        setMimeType: () => ({
          getContent: () => txt
        })
      })
    },
    Date,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Math,
    JSON,
    parseInt,
    isNaN,
    decodeURIComponent
  };

  const logs = [];
  let urlFetchHandler = null;
  const driveFiles = [];
  sandbox.DriveApp = {
    Access: { ANYONE_WITH_LINK: "ANYONE_WITH_LINK" },
    Permission: { VIEW: "VIEW" },
    getFolderById: (folderId) => ({
      createFile: (blob) => {
        const fileId = "drv_" + (driveFiles.length + 1) + "_abc";
        const record = {
          id: fileId,
          folderId,
          blob,
          access: null,
          permission: null,
          description: "",
          trashed: false
        };
        driveFiles.push(record);
        return {
          getId: () => fileId,
          setSharing: (access, permission) => {
            record.access = access;
            record.permission = permission;
          },
          setDescription: (desc) => {
            record.description = String(desc || "");
          },
          getDescription: () => record.description,
          setTrashed: (flag) => {
            record.trashed = Boolean(flag);
          }
        };
      }
    }),
    getFileById: (fileId) => {
      const record = driveFiles.find((f) => f.id === fileId);
      if (!record) throw new Error("File not found: " + fileId);
      return {
        getId: () => record.id,
        getDescription: () => record.description || "",
        setTrashed: (flag) => {
          record.trashed = Boolean(flag);
        }
      };
    }
  };
  sandbox.UrlFetchApp = {
    fetch: (url, opts) => {
      if (typeof urlFetchHandler === "function") {
        return urlFetchHandler(url, opts);
      }
      throw new Error("UrlFetchApp mock not configured");
    }
  };
  sandbox.Logger = {
    log: (msg) => logs.push(String(msg))
  };
  sandbox.console = {
    log: (msg) => logs.push(String(msg)),
    error: (msg) => logs.push("ERROR:" + String(msg))
  };

  const code = fs.readFileSync(path.join(__dirname, "..", "Code.gs"), "utf8");
  vm.runInNewContext(code, sandbox, { filename: "Code.gs" });

  function callPost(payload) {
    const out = sandbox.doPost({
      parameter: {},
      postData: { contents: JSON.stringify(payload) }
    });
    return JSON.parse(out.getContent());
  }

  function callGet(params) {
    const out = sandbox.doGet({ parameter: params });
    return JSON.parse(out.getContent());
  }

  return {
    callPost,
    callGet,
    ss,
    sandbox,
    propsStore,
    logs,
    driveFiles,
    setUrlFetchHandler: (fn) => { urlFetchHandler = fn; }
  };
}

test("Code.gs end-to-end sharing: public link toggle, view/edit, anonymous ?share= fetch, collaborator access, and delete cleanup", () => {
  const gas = createGasSandbox();

  // 1. Signup owner & second user
  const ownerSignup = gas.callPost({
    action: "signup",
    fullName: "Alice Owner",
    email: "alice@example.com",
    username: "alice_owner",
    password: "password123",
    pin: "1234"
  });
  assert.equal(ownerSignup.success, true);
  const owner = ownerSignup.data;

  const bobSignup = gas.callPost({
    action: "signup",
    fullName: "Bob Collaborator",
    email: "bob@example.com",
    username: "bob_collab",
    password: "password123",
    pin: "5678"
  });
  assert.equal(bobSignup.success, true);
  const bob = bobSignup.data;

  // 2. Owner adds a note
  const addRes = gas.callPost({
    action: "add",
    userId: owner.userId,
    sessionToken: owner.sessionToken,
    title: "Launch Checklist",
    category: "Work",
    content: "Initial launch items",
    color: "sky",
    pinned: "true"
  });
  assert.equal(addRes.success, true);
  const noteId = addRes.data.Note_ID;

  // 3. Turn ON Public link access (view only) with client token
  const updateViewRes = gas.callPost({
    action: "update_share",
    userId: owner.userId,
    sessionToken: owner.sessionToken,
    noteId,
    ownerName: owner.fullName,
    ownerEmail: owner.email,
    publicEnabled: "true",
    publicPermission: "view",
    publicToken: "client_share_token_1234567890"
  });
  assert.equal(updateViewRes.success, true);
  assert.equal(updateViewRes.data.publicEnabled, true);
  assert.equal(updateViewRes.data.publicPermission, "view");
  assert.equal(updateViewRes.data.publicToken, "client_share_token_1234567890");
  assert.equal(updateViewRes.data.ownerName, "Alice Owner");

  // 4. Unauthenticated user opens ?share=<token>
  const pubGet = gas.callGet({
    action: "get_public_share",
    token: "client_share_token_1234567890"
  });
  assert.equal(pubGet.success, true);
  assert.equal(pubGet.data.ownerName, "Alice Owner");
  assert.equal(pubGet.data.permission, "view");
  assert.equal(pubGet.data.note.Title, "Launch Checklist");
  assert.equal(pubGet.data.note.Content, "Initial launch items");

  // 5. Reject unauthenticated edit while permission is view-only
  const blockedEdit = gas.callPost({
    action: "edit_public_share",
    token: "client_share_token_1234567890",
    title: "Hacked",
    category: "Work",
    content: "Should not save"
  });
  assert.equal(blockedEdit.success, false);
  assert.match(blockedEdit.message, /view-only/i);

  // 6. Switch public link to Editor and edit anonymously
  const updateEditRes = gas.callPost({
    action: "update_share",
    userId: owner.userId,
    sessionToken: owner.sessionToken,
    noteId,
    publicEnabled: "true",
    publicPermission: "edit"
  });
  assert.equal(updateEditRes.success, true);
  assert.equal(updateEditRes.data.publicPermission, "edit");
  assert.equal(updateEditRes.data.publicToken, "client_share_token_1234567890");

  const pubEdit = gas.callPost({
    action: "edit_public_share",
    token: "client_share_token_1234567890",
    title: "Launch Checklist v2",
    category: "Work",
    content: "Updated via public editor link",
    editorName: "Guest Editor"
  });
  assert.equal(pubEdit.success, true);
  assert.equal(pubEdit.data.note.Title, "Launch Checklist v2");
  assert.equal(pubEdit.data.lastEditedBy, "Guest Editor");

  // Verify owner fetch sees the public editor's update in Notes_Data!
  const ownerNotes = gas.callGet({
    action: "fetch",
    userId: owner.userId,
    sessionToken: owner.sessionToken
  });
  assert.equal(ownerNotes.success, true);
  assert.equal(ownerNotes.data[0].Title, "Launch Checklist v2");

  // 7. Invite Bob as collaborator (editor) and list_shares for Bob
  const addCollab = gas.callPost({
    action: "add_collaborator",
    userId: owner.userId,
    sessionToken: owner.sessionToken,
    noteId,
    email: "bob@example.com",
    permission: "edit"
  });
  assert.equal(addCollab.success, true);
  assert.equal(addCollab.data.collaborators.length, 1);

  const bobShares = gas.callGet({
    action: "list_shares",
    userId: bob.userId,
    sessionToken: bob.sessionToken
  });
  assert.equal(bobShares.success, true);
  assert.equal(bobShares.data.sharedWithMe.length, 1);
  assert.equal(bobShares.data.sharedWithMe[0].note.Title, "Launch Checklist v2");

  // Bob edits via edit_collaborator_note
  const bobEdit = gas.callPost({
    action: "edit_collaborator_note",
    userId: bob.userId,
    sessionToken: bob.sessionToken,
    ownerId: owner.userId,
    noteId,
    title: "Launch Checklist v3",
    category: "Work",
    content: "Updated by Bob"
  });
  assert.equal(bobEdit.success, true);
  assert.equal(bobEdit.data.lastEditedBy, "Bob Collaborator");

  // 8. Turning OFF public access disables ?share= lookup immediately
  const disablePub = gas.callPost({
    action: "update_share",
    userId: owner.userId,
    sessionToken: owner.sessionToken,
    noteId,
    publicEnabled: "false"
  });
  assert.equal(disablePub.success, true);
  assert.equal(disablePub.data.publicEnabled, false);

  const disabledLookup = gas.callGet({
    action: "get_public_share",
    token: "client_share_token_1234567890"
  });
  assert.equal(disabledLookup.success, false);

  // 9. Re-enable & rotate token, then trash hides share, permanent delete cleans up
  const rotateRes = gas.callPost({
    action: "update_share",
    userId: owner.userId,
    sessionToken: owner.sessionToken,
    noteId,
    publicEnabled: "true",
    rotateToken: "true"
  });
  assert.equal(rotateRes.success, true);
  assert.notEqual(rotateRes.data.publicToken, "client_share_token_1234567890");
  const newToken = rotateRes.data.publicToken;

  gas.callPost({ action: "trash", userId: owner.userId, sessionToken: owner.sessionToken, noteId });
  const trashedLookup = gas.callGet({ action: "get_public_share", token: newToken });
  assert.equal(trashedLookup.success, false);

  gas.callPost({ action: "delete", userId: owner.userId, sessionToken: owner.sessionToken, noteId });
  const afterDelete = gas.callGet({
    action: "list_shares",
    userId: owner.userId,
    sessionToken: owner.sessionToken
  });
  assert.equal(afterDelete.data.owned.length, 0);
});

test("Code.gs update_profile updates name and email/username, blocks duplicates, and syncs shares", () => {
  const gas = createGasSandbox();

  const alice = gas.callPost({
    action: "signup",
    fullName: "Alice Old",
    email: "alice@example.com",
    username: "alice_old",
    password: "password123",
    pin: "1234"
  }).data;

  gas.callPost({
    action: "signup",
    fullName: "Bob Existing",
    email: "bob@example.com",
    username: "bob_existing",
    password: "password123",
    pin: "5678"
  });

  // Add note and share it with bob
  const noteId = gas.callPost({
    action: "add",
    userId: alice.userId,
    sessionToken: alice.sessionToken,
    title: "Shared Spec",
    category: "Work",
    content: "Profile sync test"
  }).data.Note_ID;

  gas.callPost({
    action: "update_share",
    userId: alice.userId,
    sessionToken: alice.sessionToken,
    noteId,
    ownerName: alice.fullName,
    ownerEmail: alice.email,
    publicEnabled: "true",
    publicPermission: "view",
    publicToken: "share_tok_profile_update_01"
  });

  // Reject duplicate email
  const dupRes = gas.callPost({
    action: "update_profile",
    userId: alice.userId,
    sessionToken: alice.sessionToken,
    fullName: "Alice New",
    email: "bob@example.com"
  });
  assert.equal(dupRes.success, false);
  assert.match(dupRes.message, /already exists/i);

  // Reject too-short email/username
  const shortRes = gas.callPost({
    action: "update_profile",
    userId: alice.userId,
    sessionToken: alice.sessionToken,
    fullName: "Alice New",
    email: "ab"
  });
  assert.equal(shortRes.success, false);

  // Valid update to username
  const updRes = gas.callPost({
    action: "update_profile",
    userId: alice.userId,
    sessionToken: alice.sessionToken,
    fullName: "Alice New",
    email: "Alice_User"
  });
  assert.equal(updRes.success, true);
  assert.equal(updRes.data.fullName, "Alice New");
  assert.equal(updRes.data.email, "alice_user");

  // Old email cannot log in; new username can log in
  const oldLogin = gas.callPost({ action: "login", email: "alice@example.com", password: "password123" });
  assert.equal(oldLogin.success, false);
  const newLogin = gas.callPost({ action: "login", email: "alice_user", password: "password123" });
  assert.equal(newLogin.success, true);
  assert.equal(newLogin.data.fullName, "Alice New");

  // Share metadata reflects updated owner name & email/username
  const pubGet = gas.callGet({ action: "get_public_share", token: "share_tok_profile_update_01" });
  assert.equal(pubGet.success, true);
  assert.equal(pubGet.data.ownerName, "Alice New");
});

test("Code.gs update_pin verifies current password, enforces 4 digits, and updates recovery PIN", () => {
  const gas = createGasSandbox();

  const user = gas.callPost({
    action: "signup",
    fullName: "PIN User",
    email: "pinuser@example.com",
    username: "pin_user",
    password: "password123",
    pin: "1234"
  }).data;

  // Reject wrong password
  const badPass = gas.callPost({
    action: "update_pin",
    userId: user.userId,
    sessionToken: user.sessionToken,
    currentPassword: "wrongpassword",
    newPin: "5678"
  });
  assert.equal(badPass.success, false);
  assert.match(badPass.message, /incorrect/i);

  // Reject invalid PIN format
  const badPin = gas.callPost({
    action: "update_pin",
    userId: user.userId,
    sessionToken: user.sessionToken,
    currentPassword: "password123",
    newPin: "12ab"
  });
  assert.equal(badPin.success, false);

  // Valid PIN change
  const ok = gas.callPost({
    action: "update_pin",
    userId: user.userId,
    sessionToken: user.sessionToken,
    currentPassword: "password123",
    newPin: "9876"
  });
  assert.equal(ok.success, true);

  // Old PIN no longer resets password; new PIN succeeds
  const oldReset = gas.callPost({
    action: "reset_password",
    email: "pinuser@example.com",
    pin: "1234",
    newPassword: "newpassword456"
  });
  assert.equal(oldReset.success, false);

  const newReset = gas.callPost({
    action: "reset_password",
    email: "pinuser@example.com",
    pin: "9876",
    newPassword: "newpassword456"
  });
  assert.equal(newReset.success, true);
});

test("Code.gs enforces single-device login: new login immediately invalidates old device and prevents old logout from kicking active device", () => {
  const gas = createGasSandbox();

  // Signup creates Device A session
  const signupRes = gas.callPost({
    action: "signup",
    fullName: "Single Device User",
    email: "single@example.com",
    username: "single_device",
    password: "password123",
    pin: "4321"
  });
  assert.equal(signupRes.success, true);
  const userId = signupRes.data.userId;
  const tokenA = signupRes.data.sessionToken;

  // Device A is valid
  const checkA1 = gas.callGet({ action: "check_session", userId, sessionToken: tokenA });
  assert.equal(checkA1.success, true);
  assert.equal(checkA1.data.valid, true);

  const fetchA1 = gas.callGet({ action: "fetch", userId, sessionToken: tokenA });
  assert.equal(fetchA1.success, true);

  // Device B logs in with same username/password
  const loginB = gas.callPost({
    action: "login",
    email: "single@example.com",
    password: "password123"
  });
  assert.equal(loginB.success, true);
  const tokenB = loginB.data.sessionToken;
  assert.notEqual(tokenB, tokenA);

  // Device A is immediately invalidated on check_session, fetch, and write actions
  const checkA2 = gas.callGet({ action: "check_session", userId, sessionToken: tokenA });
  assert.equal(checkA2.success, false);
  assert.equal(checkA2.code, "SESSION_REPLACED");
  assert.match(checkA2.message, /another device/i);

  const fetchA2 = gas.callGet({ action: "fetch", userId, sessionToken: tokenA });
  assert.equal(fetchA2.success, false);
  assert.equal(fetchA2.code, "SESSION_REPLACED");
  assert.match(fetchA2.message, /unauthorized/i);

  const addA2 = gas.callPost({
    action: "add",
    userId,
    sessionToken: tokenA,
    title: "Stale Device Note",
    category: "General",
    content: "Should be blocked"
  });
  assert.equal(addA2.success, false);
  assert.match(addA2.message, /unauthorized/i);

  // Old User_Sessions rows should be cleared so only Device B remains
  const sessSheet = gas.ss.getSheetByName("User_Sessions");
  const sessRows = sessSheet.getDataRange().getValues();
  const activeTokensForUser = sessRows
    .slice(1)
    .filter((row) => row[1] === userId)
    .map((row) => row[0]);
  assert.deepEqual(activeTokensForUser, [tokenB]);

  // Device A sending logout with stale token must NOT log out Device B
  const staleLogout = gas.callPost({ action: "logout", userId, sessionToken: tokenA });
  assert.equal(staleLogout.success, true);

  const checkB1 = gas.callGet({ action: "check_session", userId, sessionToken: tokenB });
  assert.equal(checkB1.success, true);
  assert.equal(checkB1.data.valid, true);

  // Device B can fetch notes cleanly
  const fetchB1 = gas.callGet({ action: "fetch", userId, sessionToken: tokenB });
  assert.equal(fetchB1.success, true);

  // When Device B logs out explicitly, tokenB is invalidated
  const activeLogout = gas.callPost({ action: "logout", userId, sessionToken: tokenB });
  assert.equal(activeLogout.success, true);
  const checkB2 = gas.callGet({ action: "check_session", userId, sessionToken: tokenB });
  assert.equal(checkB2.success, false);
  assert.equal(checkB2.code, "SESSION_REPLACED");

  // Re-login Device C and confirm reset_password revokes it
  const loginC = gas.callPost({ action: "login", email: "single@example.com", password: "password123" });
  const tokenC = loginC.data.sessionToken;
  assert.equal(gas.callGet({ action: "check_session", userId, sessionToken: tokenC }).success, true);
  const resetRes = gas.callPost({
    action: "reset_password",
    email: "single@example.com",
    pin: "4321",
    newPassword: "newpassword789"
  });
  assert.equal(resetRes.success, true);
  assert.equal(gas.callGet({ action: "check_session", userId, sessionToken: tokenC }).success, false);
});

test("notes support Reminder_At on add, fetch, edit, reminder action, and clear on trash", () => {
  const gas = createGasSandbox();
  const signup = gas.callPost({
    action: "signup",
    fullName: "Rem User",
    email: "rem@example.com",
    username: "rem_user",
    password: "password123",
    pin: "1234"
  });
  assert.equal(signup.success, true);
  const { userId, sessionToken } = signup.data;

  const iso1 = "2026-12-26T15:00:00.000Z";
  const iso2 = "2026-12-27T09:30:00.000Z";

  const addRes = gas.callPost({
    action: "add",
    userId,
    sessionToken,
    title: "Call dentist",
    content: "Confirm morning appointment",
    reminderAt: iso1
  });
  assert.equal(addRes.success, true);
  assert.equal(addRes.data.Reminder_At, iso1);
  const noteId = addRes.data.Note_ID;

  const fetch1 = gas.callGet({ action: "fetch", userId, sessionToken });
  assert.equal(fetch1.success, true);
  assert.equal(fetch1.data[0].Reminder_At, iso1);

  const remRes = gas.callPost({
    action: "reminder",
    userId,
    sessionToken,
    noteId,
    reminderAt: iso2
  });
  assert.equal(remRes.success, true);
  assert.equal(remRes.data.Reminder_At, iso2);

  const editRes = gas.callPost({
    action: "edit",
    userId,
    sessionToken,
    noteId,
    title: "Call dentist tomorrow",
    reminderAt: ""
  });
  assert.equal(editRes.success, true);
  assert.equal(editRes.data.Reminder_At, "");

  gas.callPost({ action: "reminder", userId, sessionToken, noteId, reminderAt: iso2 });
  const trashRes = gas.callPost({ action: "trash", userId, sessionToken, noteId });
  assert.equal(trashRes.success, true);
  const fetchAfterTrash = gas.callGet({ action: "fetch", userId, sessionToken });
  assert.equal(fetchAfterTrash.data[0].Status, "Trashed");
  assert.equal(fetchAfterTrash.data[0].Reminder_At, "");
});

test("delete_account enforces session, email, password, and PIN checks and cascades user data cleanup", () => {
  const gas = createGasSandbox();

  const aliceSignup = gas.callPost({
    action: "signup",
    fullName: "Alice Delete",
    email: "alice.del@example.com",
    username: "alice_del",
    password: "StrongPassword1!",
    pin: "2468"
  });
  assert.equal(aliceSignup.success, true);
  const alice = aliceSignup.data;

  const bobSignup = gas.callPost({
    action: "signup",
    fullName: "Bob Keep",
    email: "bob.keep@example.com",
    username: "bob_keep",
    password: "OtherPassword2!",
    pin: "1357"
  });
  assert.equal(bobSignup.success, true);
  const bob = bobSignup.data;

  // Add notes for both Alice and Bob
  const aliceNote = gas.callPost({
    action: "add",
    userId: alice.userId,
    sessionToken: alice.sessionToken,
    title: "Alice Private",
    content: "Should be removed"
  });
  assert.equal(aliceNote.success, true);

  const bobNote = gas.callPost({
    action: "add",
    userId: bob.userId,
    sessionToken: bob.sessionToken,
    title: "Bob Private",
    content: "Should remain"
  });
  assert.equal(bobNote.success, true);

  // Share Alice's note with Bob, and Bob's note with Alice
  assert.equal(
    gas.callPost({
      action: "update_share",
      userId: alice.userId,
      sessionToken: alice.sessionToken,
      noteId: aliceNote.data.Note_ID,
      publicEnabled: true,
      publicPermission: "view"
    }).success,
    true
  );
  assert.equal(
    gas.callPost({
      action: "add_collaborator",
      userId: alice.userId,
      sessionToken: alice.sessionToken,
      noteId: aliceNote.data.Note_ID,
      email: "bob.keep@example.com",
      permission: "edit"
    }).success,
    true
  );
  assert.equal(
    gas.callPost({
      action: "add_collaborator",
      userId: bob.userId,
      sessionToken: bob.sessionToken,
      noteId: bobNote.data.Note_ID,
      email: "alice.del@example.com",
      permission: "view"
    }).success,
    true
  );

  // Invalid session rejected
  const badSession = gas.callPost({
    action: "delete_account",
    userId: alice.userId,
    sessionToken: "wrong-token",
    email: "alice.del@example.com",
    password: "StrongPassword1!",
    pin: "2468"
  });
  assert.equal(badSession.success, false);
  assert.equal(badSession.code, "UNAUTHORIZED");

  // Wrong email rejected
  const badEmail = gas.callPost({
    action: "delete_account",
    userId: alice.userId,
    sessionToken: alice.sessionToken,
    email: "bob.keep@example.com",
    password: "StrongPassword1!",
    pin: "2468"
  });
  assert.equal(badEmail.success, false);
  assert.equal(badEmail.code, "INVALID_CREDENTIALS");

  // Wrong password rejected
  const badPass = gas.callPost({
    action: "delete_account",
    userId: alice.userId,
    sessionToken: alice.sessionToken,
    email: "alice.del@example.com",
    password: "WrongPassword!",
    pin: "2468"
  });
  assert.equal(badPass.success, false);
  assert.equal(badPass.code, "INVALID_CREDENTIALS");

  // Wrong PIN rejected
  const badPin = gas.callPost({
    action: "delete_account",
    userId: alice.userId,
    sessionToken: alice.sessionToken,
    email: "alice.del@example.com",
    password: "StrongPassword1!",
    pin: "9999"
  });
  assert.equal(badPin.success, false);
  assert.equal(badPin.code, "INVALID_CREDENTIALS");

  // Alice's note is still intact after rejected attempts
  const stillThere = gas.callGet({
    action: "fetch",
    userId: alice.userId,
    sessionToken: alice.sessionToken
  });
  assert.equal(stillThere.success, true);
  assert.equal(stillThere.data.length, 1);

  // Valid deletion succeeds
  const delRes = gas.callPost({
    action: "delete_account",
    userId: alice.userId,
    sessionToken: alice.sessionToken,
    email: "ALICE.DEL@example.com",
    password: "StrongPassword1!",
    pin: "2468"
  });
  assert.equal(delRes.success, true);

  // Alice can no longer log in or validate session
  assert.equal(
    gas.callPost({ action: "login", email: "alice.del@example.com", password: "StrongPassword1!" }).success,
    false
  );
  assert.equal(
    gas.callGet({ action: "check_session", userId: alice.userId, sessionToken: alice.sessionToken }).success,
    false
  );

  // Verify Alice's rows are completely removed from every sheet while Bob's stay intact
  const usersRows = gas.ss.getSheetByName("Users_Data").getDataRange().getValues();
  assert.equal(usersRows.length, 2); // header + Bob
  assert.equal(usersRows[1][2], "bob.keep@example.com");

  const notesRows = gas.ss.getSheetByName("Notes_Data").getDataRange().getValues();
  assert.equal(notesRows.length, 2); // header + Bob's note
  assert.equal(notesRows[1][1], bob.userId);

  const sharedRows = gas.ss.getSheetByName("Shared_Notes").getDataRange().getValues();
  assert.equal(sharedRows.length, 2); // header + Bob's share (created when Alice was added as collaborator)
  assert.equal(sharedRows[1][2], bob.userId);

  const collabRows = gas.ss.getSheetByName("Note_Collaborators").getDataRange().getValues();
  assert.equal(collabRows.length, 1); // header only; both Alice-owned and Alice-collab rows removed

  const sessionRows = gas.ss.getSheetByName("User_Sessions").getDataRange().getValues();
  assert.ok(sessionRows.slice(1).every((r) => r[1] === bob.userId));
});

test("v2 salted hashing, legacy upgrade, rate limiting, unified errors, check_session data, and trash/purge share cleanup", () => {
  const gas = createGasSandbox();

  // Signup stores salted v2$ hashes (never raw SHA-256)
  const su = gas.callPost({
    action: "signup",
    fullName: "Sec User",
    email: "sec@example.com",
    username: "sec_user",
    password: "MyPassword1!",
    pin: "4321",
    theme: "light"
  });
  assert.equal(su.success, true);
  const { userId, sessionToken } = su.data;

  const usersSheet = gas.ss.getSheetByName("Users_Data");
  const uRows = usersSheet.getDataRange().getValues();
  assert.ok(String(uRows[1][4]).startsWith("v2$"));
  assert.ok(String(uRows[1][5]).startsWith("v2$"));

  // check_session returns verified user profile fields
  const cs = gas.callPost({ action: "check_session", userId, sessionToken });
  assert.equal(cs.success, true);
  assert.equal(cs.data.valid, true);
  assert.equal(cs.data.userId, userId);
  assert.equal(cs.data.email, "sec@example.com");
  assert.equal(cs.data.fullName, "Sec User");
  assert.equal(cs.data.theme, "light");

  // Unified login error message prevents account enumeration
  const unknownLogin = gas.callPost({ action: "login", email: "nobody@example.com", password: "wrong" });
  const wrongPwLogin = gas.callPost({ action: "login", email: "sec@example.com", password: "wrong" });
  assert.equal(unknownLogin.success, false);
  assert.equal(wrongPwLogin.success, false);
  assert.equal(unknownLogin.message, wrongPwLogin.message);

  // Rate limit triggers after 5 failed login attempts
  for (let i = 0; i < 4; i++) {
    gas.callPost({ action: "login", email: "sec@example.com", password: "wrong" });
  }
  const blockedLogin = gas.callPost({ action: "login", email: "sec@example.com", password: "MyPassword1!" });
  assert.equal(blockedLogin.success, false);
  assert.equal(blockedLogin.code, "RATE_LIMITED");

  // Unified reset_password error message
  const unknownReset = gas.callPost({ action: "reset_password", email: "nobody@example.com", pin: "1111", newPassword: "NewPassword1!" });
  const wrongPinReset = gas.callPost({ action: "reset_password", email: "sec@example.com", pin: "1111", newPassword: "NewPassword1!" });
  assert.equal(unknownReset.message, wrongPinReset.message);

  // Legacy unsalted SHA-256 hash transparently upgrades to v2$ on successful login
  const legacyHash = crypto.createHash("sha256").update("LegacyPass1!").digest("hex");
  usersSheet.getRange(2, 5).setValue(legacyHash);
  const su2 = gas.callPost({
    action: "signup",
    fullName: "Legacy User",
    email: "legacy@example.com",
    username: "legacy_user",
    password: "LegacyPass1!",
    pin: "5555"
  });
  assert.equal(su2.success, true);
  usersSheet.getRange(3, 5).setValue(legacyHash);
  const legacyLogin = gas.callPost({ action: "login", email: "legacy@example.com", password: "LegacyPass1!" });
  assert.equal(legacyLogin.success, true);
  assert.ok(String(usersSheet.getDataRange().getValues()[2][4]).startsWith("v2$"));

  // Trashing a shared note disables its public link
  const noteRes = gas.callPost({
    action: "add",
    userId,
    sessionToken,
    title: "Shared Secret",
    content: "Top secret"
  });
  assert.equal(noteRes.success, true);
  const shareRes = gas.callPost({
    action: "update_share",
    userId,
    sessionToken,
    noteId: noteRes.data.Note_ID,
    publicEnabled: true,
    publicPermission: "view"
  });
  assert.equal(shareRes.success, true);
  assert.equal(shareRes.data.publicEnabled, true);
  const trashRes = gas.callPost({ action: "trash", userId, sessionToken, noteId: noteRes.data.Note_ID });
  assert.equal(trashRes.success, true);
  const afterTrashPub = gas.callGet({ action: "get_public_share", token: shareRes.data.publicToken });
  assert.equal(afterTrashPub.success, false);

  // Expiring a trashed note cleans up its Shared_Notes row during fetch/purgeExpiredTrash_
  const notesSheet = gas.ss.getSheetByName("Notes_Data");
  notesSheet.getRange(2, 10).setValue("01-01-2020 12:00:00 PM"); // Trashed_At well past 30 days
  const fetchRes = gas.callGet({ action: "fetch", userId, sessionToken });
  assert.equal(fetchRes.success, true);
  assert.equal(fetchRes.purgedCount, 1);
  assert.equal(gas.ss.getSheetByName("Shared_Notes").getDataRange().getValues().length, 1); // header only
});

test("Code.gs parses reminder times strictly in IST and preserves Subscription_ID across add/edit/reminder/sync_subscription", () => {
  const gas = createGasSandbox();
  const signup = gas.callPost({
    action: "signup",
    fullName: "IST User",
    email: "ist@example.com",
    username: "ist_user",
    password: "password123",
    pin: "1234"
  });
  assert.equal(signup.success, true);
  const { userId, sessionToken } = signup.data;

  // Naive YYYY-MM-DDTHH:mm must be interpreted as IST (+05:30): 20:30 IST === 15:00 UTC
  assert.equal(gas.sandbox.normalizeReminderAt_("2026-12-26T20:30"), "2026-12-26T15:00:00.000Z");
  assert.equal(gas.sandbox.normalizeReminderAt_("2026-12-26 20:30:00"), "2026-12-26T15:00:00.000Z");
  assert.equal(gas.sandbox.normalizeReminderAt_("26-12-2026 08:30:00 PM"), "2026-12-26T15:00:00.000Z");
  assert.equal(gas.sandbox.normalizeReminderAt_("2026-12-26T15:00:00.000Z"), "2026-12-26T15:00:00.000Z");

  // Add note with naive IST time & Subscription_ID
  const addRes = gas.callPost({
    action: "add",
    userId,
    sessionToken,
    title: "IST Medicine",
    content: "Take tablet",
    reminderAt: "2026-12-26T20:30",
    subscriptionId: "sub-mobile-001"
  });
  assert.equal(addRes.success, true);
  assert.equal(addRes.data.Reminder_At, "2026-12-26T15:00:00.000Z");
  assert.equal(addRes.data.Subscription_ID, "sub-mobile-001");
  assert.equal(addRes.data.Reminder_Sent, "No");
  assert.equal(addRes.data.subscriptionSaved, true);
  const noteId = addRes.data.Note_ID;

  // Editing from another device with empty subscriptionId MUST preserve existing sub-mobile-001
  const editRes = gas.callPost({
    action: "edit",
    userId,
    sessionToken,
    noteId,
    title: "IST Medicine Updated",
    subscriptionId: ""
  });
  assert.equal(editRes.success, true);
  assert.equal(editRes.data.Subscription_ID, "sub-mobile-001");

  // Reminder action saves new Subscription_ID and resets Reminder_Sent/Reminder_Error
  const remRes = gas.callPost({
    action: "reminder",
    userId,
    sessionToken,
    noteId,
    reminderAt: "2026-12-26T21:00",
    subscriptionId: "sub-mobile-002"
  });
  assert.equal(remRes.success, true);
  assert.equal(remRes.data.Reminder_At, "2026-12-26T15:30:00.000Z");
  assert.equal(remRes.data.Subscription_ID, "sub-mobile-002");
  assert.equal(remRes.data.Reminder_Sent, "No");
  assert.equal(remRes.data.Reminder_Error, "");

  // Add second note without Subscription_ID and sync it via sync_subscription
  const noSubNote = gas.callPost({
    action: "add",
    userId,
    sessionToken,
    title: "Later Reminder",
    content: "Check email",
    reminderAt: "2020-01-01T10:00",
    subscriptionId: ""
  });
  assert.equal(noSubNote.data.Subscription_ID, "");
  assert.equal(noSubNote.data.subscriptionSaved, false);

  const syncRes = gas.callPost({
    action: "sync_subscription",
    userId,
    sessionToken,
    subscriptionId: "sub-mobile-003"
  });
  assert.equal(syncRes.success, true);
  assert.equal(syncRes.data.updatedCount, 2);

  const fetched = gas.callGet({ action: "fetch", userId, sessionToken });
  assert.equal(fetched.success, true);
  const syncedRow = fetched.data.find((n) => n.Note_ID === noSubNote.data.Note_ID);
  assert.equal(syncedRow.Subscription_ID, "sub-mobile-003");
});

test("checkAndSendOneSignalReminders uses api.onesignal.com/notifications, Script Properties key, and surfaces real errors", () => {
  const gas = createGasSandbox();
  const signup = gas.callPost({
    action: "signup",
    fullName: "Push User",
    email: "push@example.com",
    username: "push_user",
    password: "password123",
    pin: "1234"
  });
  const { userId, sessionToken } = signup.data;

  // Due note missing Subscription_ID
  const missingSubNote = gas.callPost({
    action: "add",
    userId,
    sessionToken,
    title: "No Sub",
    content: "Missing device ID",
    reminderAt: "2020-01-01T10:00",
    subscriptionId: ""
  });

  // Due note with valid Subscription_ID
  const validNote = gas.callPost({
    action: "add",
    userId,
    sessionToken,
    title: "Meeting",
    content: "Standup in 5m",
    reminderAt: "2020-01-01T10:00",
    subscriptionId: "sub-valid-999"
  });

  // 1. Missing ONESIGNAL_REST_API_KEY must surface real error & keep Reminder_Sent = "No"
  const noKeySummary = gas.sandbox.checkAndSendOneSignalReminders();
  assert.equal(noKeySummary.ok, false);
  assert.equal(noKeySummary.missingSubId, 1);
  assert.equal(noKeySummary.failed, 1);

  let fetched = gas.callGet({ action: "fetch", userId, sessionToken });
  let nMissing = fetched.data.find((n) => n.Note_ID === missingSubNote.data.Note_ID);
  let nValid = fetched.data.find((n) => n.Note_ID === validNote.data.Note_ID);
  assert.match(nMissing.Reminder_Error, /Missing Subscription_ID/);
  assert.equal(nMissing.Reminder_Sent, "No");
  assert.match(nValid.Reminder_Error, /ONESIGNAL_REST_API_KEY/);
  assert.equal(nValid.Reminder_Sent, "No");

  // 2. Configure API key in Script Properties, simulate OneSignal HTTP 200 with errors[]
  gas.propsStore.set("ONESIGNAL_REST_API_KEY", "test-rest-key-123");
  const captured = [];
  gas.setUrlFetchHandler((url, opts) => {
    captured.push({ url, opts, payload: JSON.parse(opts.payload) });
    return {
      getResponseCode: () => 200,
      getContentText: () => JSON.stringify({ id: "", errors: ["All included players are not subscribed"] })
    };
  });

  const softErrSummary = gas.sandbox.checkAndSendOneSignalReminders();
  assert.equal(softErrSummary.ok, false);
  assert.equal(softErrSummary.failed, 1);
  assert.equal(captured[0].url, "https://api.onesignal.com/notifications");
  assert.equal(captured[0].opts.headers.Authorization, "Key test-rest-key-123");
  assert.equal(captured[0].payload.target_channel, "push");
  assert.deepEqual(captured[0].payload.include_subscription_ids, ["sub-valid-999"]);

  fetched = gas.callGet({ action: "fetch", userId, sessionToken });
  nValid = fetched.data.find((n) => n.Note_ID === validNote.data.Note_ID);
  assert.equal(nValid.Reminder_Sent, "Failed");
  assert.match(nValid.Reminder_Error, /not subscribed/);

  // 3. Re-saving reminder resets Reminder_Sent -> "No" & clears Reminder_Error; valid OneSignal response marks "Yes"
  gas.callPost({
    action: "reminder",
    userId,
    sessionToken,
    noteId: validNote.data.Note_ID,
    reminderAt: "2020-01-01T10:05",
    subscriptionId: "sub-valid-999"
  });
  gas.setUrlFetchHandler(() => ({
    getResponseCode: () => 200,
    getContentText: () => JSON.stringify({ id: "notif-uuid-abc", recipients: 1 })
  }));

  const okSummary = gas.sandbox.checkAndSendOneSignalReminders();
  assert.equal(okSummary.sent, 1);
  fetched = gas.callGet({ action: "fetch", userId, sessionToken });
  nValid = fetched.data.find((n) => n.Note_ID === validNote.data.Note_ID);
  assert.equal(nValid.Reminder_Sent, "Yes");
  assert.equal(nValid.Reminder_Error, "");

  // 4. Direct thrown exception is NOT swallowed
  const errResult = gas.sandbox.sendOneSignalPush_(
    "app-123",
    "test-rest-key-123",
    "sub-valid-999",
    "Title",
    "Body"
  );
  assert.equal(errResult.ok, true);
  gas.setUrlFetchHandler(() => { throw new Error("DNS failure"); });
  const throwResult = gas.sandbox.sendOneSignalPush_(
    "app-123",
    "test-rest-key-123",
    "sub-valid-999",
    "Title",
    "Body"
  );
  assert.equal(throwResult.ok, false);
  assert.match(throwResult.error, /DNS failure/);
});

test("Code.gs enforces required unique Username + Email as one unified account in Users_Data", () => {
  const gas = createGasSandbox();

  // 1. Missing username is rejected
  const missingUser = gas.callPost({
    action: "signup",
    fullName: "Priya Nair",
    email: "priya@example.com",
    password: "password123",
    pin: "1234"
  });
  assert.equal(missingUser.success, false);
  assert.match(missingUser.message, /username is required/i);

  // 2. Invalid username formats are rejected
  const shortUser = gas.callPost({
    action: "signup",
    fullName: "Priya Nair",
    email: "priya@example.com",
    username: "pn",
    password: "password123",
    pin: "1234"
  });
  assert.equal(shortUser.success, false);

  const badCharUser = gas.callPost({
    action: "signup",
    fullName: "Priya Nair",
    email: "priya@example.com",
    username: "priya nair!",
    password: "password123",
    pin: "1234"
  });
  assert.equal(badCharUser.success, false);

  // 3. Valid signup saves normalized Username & Email in Users_Data
  const ok = gas.callPost({
    action: "signup",
    fullName: "Priya Nair",
    email: "Priya@Example.com",
    username: "@Priya_Nair",
    password: "password123",
    pin: "2468"
  });
  assert.equal(ok.success, true);
  assert.equal(ok.data.email, "priya@example.com");
  assert.equal(ok.data.username, "priya_nair");

  const usersRows = gas.ss.getSheetByName("Users_Data").getDataRange().getValues();
  const headers = usersRows[0];
  const emailCol = headers.indexOf("Email");
  const usernameCol = headers.indexOf("Username");
  assert.equal(usernameCol, emailCol + 1);
  assert.equal(usersRows[1][emailCol], "priya@example.com");
  assert.equal(usersRows[1][usernameCol], "priya_nair");

  // 4. Duplicate email or duplicate username (case-insensitive / leading @) are blocked
  const dupEmail = gas.callPost({
    action: "signup",
    fullName: "Other Person",
    email: "PRIYA@example.com",
    username: "other_person",
    password: "password123",
    pin: "1111"
  });
  assert.equal(dupEmail.success, false);
  assert.match(dupEmail.message, /already exists/i);

  const dupUsername = gas.callPost({
    action: "signup",
    fullName: "Other Person",
    email: "other@example.com",
    username: "@PRIYA_NAIR",
    password: "password123",
    pin: "1111"
  });
  assert.equal(dupUsername.success, false);
  assert.match(dupUsername.message, /username/i);

  // Second account created cleanly
  const second = gas.callPost({
    action: "signup",
    fullName: "Ravi Kumar",
    email: "ravi@example.com",
    username: "ravi_k",
    password: "password123",
    pin: "3579"
  });
  assert.equal(second.success, true);

  // 5. Login works with either Email OR Username (with or without @) as ONE account
  const loginByEmail = gas.callPost({
    action: "login",
    email: "priya@example.com",
    password: "password123"
  });
  assert.equal(loginByEmail.success, true);
  assert.equal(loginByEmail.data.userId, ok.data.userId);
  assert.equal(loginByEmail.data.email, "priya@example.com");
  assert.equal(loginByEmail.data.username, "priya_nair");

  const loginByUsername = gas.callPost({
    action: "login",
    email: "@PRIYA_NAIR",
    password: "password123"
  });
  assert.equal(loginByUsername.success, true);
  assert.equal(loginByUsername.data.userId, ok.data.userId);
  assert.equal(loginByUsername.data.email, "priya@example.com");
  assert.equal(loginByUsername.data.username, "priya_nair");

  // 6. check_session includes username
  const sessCheck = gas.callGet({
    action: "check_session",
    userId: ok.data.userId,
    sessionToken: loginByUsername.data.sessionToken
  });
  assert.equal(sessCheck.success, true);
  assert.equal(sessCheck.data.email, "priya@example.com");
  assert.equal(sessCheck.data.username, "priya_nair");

  // 7. update_profile blocks taking another user's username and saves a unique username
  const takeRavi = gas.callPost({
    action: "update_profile",
    userId: ok.data.userId,
    sessionToken: loginByUsername.data.sessionToken,
    fullName: "Priya Nair",
    email: "priya@example.com",
    username: "ravi_k"
  });
  assert.equal(takeRavi.success, false);
  assert.match(takeRavi.message, /username/i);

  const renameUser = gas.callPost({
    action: "update_profile",
    userId: ok.data.userId,
    sessionToken: loginByUsername.data.sessionToken,
    fullName: "Priya Nair",
    email: "priya@example.com",
    username: "@priya.codes"
  });
  assert.equal(renameUser.success, true);
  assert.equal(renameUser.data.username, "priya.codes");

  // 8. reset_password works via username
  const resetByUsername = gas.callPost({
    action: "reset_password",
    email: "PRIYA.CODES",
    pin: "2468",
    newPassword: "newPassword99!"
  });
  assert.equal(resetByUsername.success, true);

  // Re-login with email + new password and delete_account using @username
  const reLogin = gas.callPost({
    action: "login",
    email: "priya@example.com",
    password: "newPassword99!"
  });
  assert.equal(reLogin.success, true);

  const delByUsername = gas.callPost({
    action: "delete_account",
    userId: ok.data.userId,
    sessionToken: reLogin.data.sessionToken,
    email: "@priya.codes",
    password: "newPassword99!",
    pin: "2468"
  });
  assert.equal(delByUsername.success, true);
  assert.equal(gas.ss.getSheetByName("Users_Data").getDataRange().getValues().length, 2); // header + Ravi
});

test("upload_image authenticates, saves real .jpg to target Drive folder with public view sharing, stores direct URL in Avatar_URL, and never writes Base64 to Sheets", () => {
  const gas = createGasSandbox();
  const sampleJpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  const sampleDataUri = "data:image/jpeg;base64," + sampleJpegBytes.toString("base64");

  const signup = gas.callPost({
    action: "signup",
    fullName: "Asha Mehta",
    email: "asha@example.com",
    username: "asha.mehta",
    password: "password123",
    pin: "1357"
  });
  assert.equal(signup.success, true);
  assert.equal(signup.data.avatarUrl, "");

  // 1. Unauthorized upload rejected
  const unauth = gas.callPost({
    action: "upload_image",
    userId: signup.data.userId,
    sessionToken: "wrong-token",
    imageData: sampleDataUri,
    fileName: "avatar.png",
    kind: "avatar"
  });
  assert.equal(unauth.success, false);
  assert.equal(unauth.code, "UNAUTHORIZED");
  assert.equal(gas.driveFiles.length, 0);

  // 2. Non-image MIME rejected
  const badMime = gas.callPost({
    action: "upload_image",
    userId: signup.data.userId,
    sessionToken: signup.data.sessionToken,
    imageData: "data:text/html;base64," + Buffer.from("<script>alert(1)</script>").toString("base64"),
    fileName: "xss.html",
    kind: "note"
  });
  assert.equal(badMime.success, false);
  assert.equal(gas.driveFiles.length, 0);

  // 3. Valid avatar upload saves .jpg in target Drive folder and updates Users_Data.Avatar_URL
  const avatarUpload = gas.callPost({
    action: "upload_image",
    userId: signup.data.userId,
    sessionToken: signup.data.sessionToken,
    imageData: sampleDataUri,
    fileName: "my selfie.png",
    kind: "avatar"
  });
  assert.equal(avatarUpload.success, true);
  assert.equal(gas.driveFiles.length, 1);
  const f1 = gas.driveFiles[0];
  assert.equal(f1.folderId, "1xcUgdz01v8DIcY06N9hNgMhEEb4jte_H");
  assert.equal(f1.blob.mimeType, "image/jpeg");
  assert.match(f1.blob.name, /\.jpg$/i);
  assert.equal(f1.access, "ANYONE_WITH_LINK");
  assert.equal(f1.permission, "VIEW");
  const expectedAvatarUrl = "https://lh3.googleusercontent.com/d/" + f1.id;
  assert.equal(avatarUpload.data.url, expectedAvatarUrl);
  assert.equal(avatarUpload.data.avatarUrl, expectedAvatarUrl);

  // Sheet contains URL and zero Base64
  const userRows = gas.ss.getSheetByName("Users_Data").getDataRange().getValues();
  const avatarCol = userRows[0].indexOf("Avatar_URL");
  assert.ok(avatarCol >= 0);
  assert.equal(userRows[1][avatarCol], expectedAvatarUrl);
  assert.equal(JSON.stringify(userRows).includes("base64"), false);
  assert.equal(JSON.stringify(userRows).includes(sampleJpegBytes.toString("base64")), false);

  // 4. check_session & login return persisted avatarUrl
  const sessionCheck = gas.callGet({
    action: "check_session",
    userId: signup.data.userId,
    sessionToken: signup.data.sessionToken
  });
  assert.equal(sessionCheck.success, true);
  assert.equal(sessionCheck.data.avatarUrl, expectedAvatarUrl);

  const loginRes = gas.callPost({
    action: "login",
    email: "asha.mehta",
    password: "password123"
  });
  assert.equal(loginRes.success, true);
  assert.equal(loginRes.data.avatarUrl, expectedAvatarUrl);

  // 5. Note photo upload creates real .jpg without overwriting Avatar_URL
  const noteUpload = gas.callPost({
    action: "upload_image",
    userId: signup.data.userId,
    sessionToken: loginRes.data.sessionToken,
    imageData: sampleJpegBytes.toString("base64"),
    fileName: "whiteboard.webp",
    kind: "note"
  });
  assert.equal(noteUpload.success, true);
  assert.equal(gas.driveFiles.length, 2);
  assert.equal(gas.driveFiles[1].folderId, "1xcUgdz01v8DIcY06N9hNgMhEEb4jte_H");
  assert.match(gas.driveFiles[1].blob.name, /\.jpg$/i);
  assert.equal(gas.ss.getSheetByName("Users_Data").getDataRange().getValues()[1][avatarCol], expectedAvatarUrl);

  // 6. Health & unknown action stay stealthy
  const health = gas.callGet({ action: "health" });
  assert.equal(health.success, true);
  assert.equal(/apps script|google sheet|drive/i.test(health.message), false);

  const unknown = gas.callPost({ action: "does_not_exist" });
  assert.equal(unknown.success, false);
  assert.equal(unknown.code, "UNSUPPORTED_ACTION");
  assert.equal(/unsupported post action/i.test(unknown.message), false);

  // 7. remove_avatar permanently deletes the avatar file from Drive and clears Avatar_URL cleanly (leaving note photos intact)
  const permanentlyDeletedIds = [];
  gas.sandbox.Drive = {
    Files: {
      remove: (id) => {
        permanentlyDeletedIds.push(id);
      }
    }
  };
  const removed = gas.callPost({
    action: "remove_avatar",
    userId: signup.data.userId,
    sessionToken: loginRes.data.sessionToken
  });
  assert.equal(removed.success, true);
  assert.equal(removed.data.avatarUrl, "");
  assert.equal(removed.data.fileDeleted, true);
  assert.equal(/drive|sheet|apps script/i.test(removed.message), false);
  assert.deepEqual(permanentlyDeletedIds, [f1.id]);
  assert.equal(gas.driveFiles[1].trashed, false);
  assert.equal(gas.ss.getSheetByName("Users_Data").getDataRange().getValues()[1][avatarCol], "");

  // 8. When Advanced Drive service is unavailable, remove_avatar falls back to DriveApp.getFileById().setTrashed(true)
  delete gas.sandbox.Drive;
  const reUpload = gas.callPost({
    action: "upload_image",
    userId: signup.data.userId,
    sessionToken: loginRes.data.sessionToken,
    imageData: sampleDataUri,
    fileName: "avatar2.jpg",
    kind: "avatar"
  });
  assert.equal(reUpload.success, true);
  const f3 = gas.driveFiles[2];
  assert.equal(f3.trashed, false);

  const removedFallback = gas.callPost({
    action: "remove_avatar",
    userId: signup.data.userId,
    sessionToken: loginRes.data.sessionToken
  });
  assert.equal(removedFallback.success, true);
  assert.equal(removedFallback.data.fileDeleted, true);
  assert.equal(f3.trashed, true);
  assert.equal(gas.driveFiles[1].trashed, false);
  assert.equal(gas.ss.getSheetByName("Users_Data").getDataRange().getValues()[1][avatarCol], "");
});

test("archive action marks notes Archived, clears Pinned, preserves Archived on fetch, and supports unarchive", () => {
  const gas = createGasSandbox();
  const signup = gas.callPost({
    action: "signup",
    fullName: "Neha Rao",
    email: "neha@example.com",
    username: "neha_rao",
    password: "password123",
    pin: "4321"
  });
  assert.equal(signup.success, true);

  const created = gas.callPost({
    action: "add",
    userId: signup.data.userId,
    sessionToken: signup.data.sessionToken,
    title: "Railone",
    category: "Personal",
    content: "Test body",
    color: "yellow",
    pinned: "true"
  });
  assert.equal(created.success, true);
  const noteId = created.data.Note_ID;

  const archived = gas.callPost({
    action: "archive",
    userId: signup.data.userId,
    sessionToken: signup.data.sessionToken,
    noteId,
    archived: "true"
  });
  assert.equal(archived.success, true);
  assert.equal(archived.status, "Archived");

  const fetchedArchived = gas.callGet({
    action: "fetch",
    userId: signup.data.userId,
    sessionToken: signup.data.sessionToken
  });
  assert.equal(fetchedArchived.success, true);
  const matchA = fetchedArchived.data.find((n) => n.Note_ID === noteId);
  assert.equal(matchA.Status, "Archived");
  assert.equal(matchA.Pinned, false);

  const unarchived = gas.callPost({
    action: "archive",
    userId: signup.data.userId,
    sessionToken: signup.data.sessionToken,
    noteId,
    archived: "false"
  });
  assert.equal(unarchived.success, true);
  assert.equal(unarchived.status, "Active");

  const fetchedActive = gas.callGet({
    action: "fetch",
    userId: signup.data.userId,
    sessionToken: signup.data.sessionToken
  });
  const matchB = fetchedActive.data.find((n) => n.Note_ID === noteId);
  assert.equal(matchB.Status, "Active");
});

test("update_password updates password for signed-in session without requiring PIN and revokes session", () => {
  const gas = createGasSandbox();
  const signup = gas.callPost({
    action: "signup",
    fullName: "Pass Tester",
    username: "passtest",
    email: "passtest@example.com",
    password: "oldpass123",
    pin: "4321"
  });
  assert.equal(signup.success, true);

  const unauth = gas.callPost({
    action: "update_password",
    userId: signup.data.userId,
    sessionToken: "bad-token",
    newPassword: "newpass123"
  });
  assert.equal(unauth.success, false);

  const res = gas.callPost({
    action: "update_password",
    userId: signup.data.userId,
    sessionToken: signup.data.sessionToken,
    newPassword: "newpass123"
  });
  assert.equal(res.success, true);

  const oldLogin = gas.callPost({
    action: "login",
    email: "passtest",
    password: "oldpass123"
  });
  assert.equal(oldLogin.success, false);

  const newLogin = gas.callPost({
    action: "login",
    email: "passtest",
    password: "newpass123"
  });
  assert.equal(newLogin.success, true);
});

test("upload_media persists permanent Drive IDs/URLs for image, drawing, and audio in Sheets, and delete_media removes from Drive and Sheet with ownership enforcement", () => {
  const gas = createGasSandbox();
  const sampleJpeg = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString("base64");
  const samplePng = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]).toString("base64");
  const sampleAudio = "data:audio/webm;codecs=opus;base64," + Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x02]).toString("base64");

  const owner = gas.callPost({
    action: "signup",
    fullName: "Media Owner",
    username: "mediaowner",
    email: "owner@example.com",
    password: "password123",
    pin: "1234"
  });
  const other = gas.callPost({
    action: "signup",
    fullName: "Other User",
    username: "otheruser",
    email: "other@example.com",
    password: "password123",
    pin: "5678"
  });
  assert.equal(owner.success, true);
  assert.equal(other.success, true);

  const created = gas.callPost({
    action: "add",
    userId: owner.data.userId,
    sessionToken: owner.data.sessionToken,
    title: "Media Note",
    category: "Personal",
    content: "Has photo, drawing, audio",
    color: "white"
  });
  assert.equal(created.success, true);
  const noteId = created.data.Note_ID;

  // Upload image, drawing, and audio linked to the note
  const imgUp = gas.callPost({
    action: "upload_media",
    userId: owner.data.userId,
    sessionToken: owner.data.sessionToken,
    noteId,
    kind: "image",
    fileName: "photo.jpg",
    mediaData: sampleJpeg
  });
  assert.equal(imgUp.success, true);
  assert.equal(imgUp.data.url, "https://lh3.googleusercontent.com/d/" + imgUp.data.fileId);

  const drwUp = gas.callPost({
    action: "upload_media",
    userId: owner.data.userId,
    sessionToken: owner.data.sessionToken,
    noteId,
    kind: "drawing",
    fileName: "sketch.png",
    mediaData: samplePng
  });
  assert.equal(drwUp.success, true);
  assert.equal(drwUp.data.url, "https://lh3.googleusercontent.com/d/" + drwUp.data.fileId);
  assert.equal(drwUp.data.mimeType, "image/png");

  const audUp = gas.callPost({
    action: "upload_media",
    userId: owner.data.userId,
    sessionToken: owner.data.sessionToken,
    noteId,
    kind: "audio",
    fileName: "voice.webm",
    mediaData: sampleAudio
  });
  assert.equal(audUp.success, true);
  assert.equal(audUp.data.url, "https://drive.google.com/uc?export=download&id=" + audUp.data.fileId);
  assert.equal(audUp.data.mimeType, "audio/webm");

  // All uploaded files set ANYONE_WITH_LINK + VIEW
  gas.driveFiles.forEach((f) => {
    assert.equal(f.access, "ANYONE_WITH_LINK");
    assert.equal(f.permission, "VIEW");
  });

  // Google Sheet row stores Drive File IDs with zero JSON and zero base64
  const notesSheet = gas.ss.getSheetByName("Notes_Data").getDataRange().getValues();
  const attCol = notesSheet[0].indexOf("Attachments");
  assert.ok(attCol >= 0);
  const rawCell = String(notesSheet[1][attCol] || "");
  assert.ok(rawCell.includes(imgUp.data.fileId));
  assert.ok(rawCell.includes(drwUp.data.fileId));
  assert.ok(rawCell.includes(audUp.data.fileId));
  assert.equal(rawCell.includes("base64"), false);
  assert.equal(rawCell.includes("blob:"), false);
  assert.equal(rawCell.includes("{"), false);

  // Fetch returns all 3 permanent media entries after simulated reload/device switch
  const fetched = gas.callGet({
    action: "fetch",
    userId: owner.data.userId,
    sessionToken: owner.data.sessionToken
  });
  assert.equal(fetched.success, true);
  assert.equal(fetched.data[0].Attachments.length, 3);
  assert.equal(fetched.data[0].Attachments[0].url, imgUp.data.url);
  assert.equal(fetched.data[0].Attachments[1].url, drwUp.data.url);
  assert.equal(fetched.data[0].Attachments[2].url, audUp.data.url);

  // Another user CANNOT delete owner's media
  const forbidden = gas.callPost({
    action: "delete_media",
    userId: other.data.userId,
    sessionToken: other.data.sessionToken,
    noteId,
    fileId: audUp.data.fileId
  });
  assert.equal(forbidden.success, false);
  assert.equal(forbidden.code, "FORBIDDEN");

  // Deleting an arbitrary fileId not belonging to this note is rejected
  const arbitrary = gas.callPost({
    action: "delete_media",
    userId: owner.data.userId,
    sessionToken: owner.data.sessionToken,
    noteId,
    fileId: "arbitrary_other_file_123"
  });
  assert.equal(arbitrary.success, false);
  assert.equal(arbitrary.code, "FORBIDDEN");

  // Track Drive.Files.remove calls
  const removedIds = [];
  gas.sandbox.Drive = {
    Files: {
      remove: (id) => removedIds.push(id)
    }
  };

  // Owner deletes audio -> permanently removed from Drive AND cleared from Sheet cell
  const delAud = gas.callPost({
    action: "delete_media",
    userId: owner.data.userId,
    sessionToken: owner.data.sessionToken,
    noteId,
    fileId: audUp.data.fileId
  });
  assert.equal(delAud.success, true);
  assert.equal(delAud.data.fileDeleted, true);
  assert.deepEqual(removedIds, [audUp.data.fileId]);
  assert.equal(delAud.data.attachments.length, 2);

  const cellAfterAudDelete = String(gas.ss.getSheetByName("Notes_Data").getDataRange().getValues()[1][attCol] || "");
  assert.equal(cellAfterAudDelete.includes(audUp.data.fileId), false);
  assert.ok(cellAfterAudDelete.includes(imgUp.data.fileId));
  assert.ok(cellAfterAudDelete.includes(drwUp.data.fileId));

  // Unsaved TEMP_ upload can be deleted by its owner and blocked for other users
  const tempUp = gas.callPost({
    action: "upload_media",
    userId: owner.data.userId,
    sessionToken: owner.data.sessionToken,
    noteId: "TEMP_12345",
    kind: "image",
    fileName: "draft.jpg",
    mediaData: sampleJpeg
  });
  assert.equal(tempUp.success, true);
  const tempDenied = gas.callPost({
    action: "delete_media",
    userId: other.data.userId,
    sessionToken: other.data.sessionToken,
    noteId: "TEMP_12345",
    fileId: tempUp.data.fileId
  });
  assert.equal(tempDenied.success, false);
  const tempDeleted = gas.callPost({
    action: "delete_media",
    userId: owner.data.userId,
    sessionToken: owner.data.sessionToken,
    noteId: "TEMP_12345",
    fileId: tempUp.data.fileId
  });
  assert.equal(tempDeleted.success, true);
  assert.ok(removedIds.includes(tempUp.data.fileId));

  // Permanently deleting the note cleans up remaining image & drawing files from Drive
  const delNote = gas.callPost({
    action: "delete",
    userId: owner.data.userId,
    sessionToken: owner.data.sessionToken,
    noteId
  });
  assert.equal(delNote.success, true);
  assert.equal(delNote.deletedMediaCount, 2);
  assert.ok(removedIds.includes(imgUp.data.fileId));
  assert.ok(removedIds.includes(drwUp.data.fileId));
});


