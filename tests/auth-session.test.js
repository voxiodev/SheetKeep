const test = require("node:test");
const assert = require("node:assert/strict");
const auth = require("../js/auth-session.js");

function createMemoryStorage() {
  const map = new Map();
  return {
    get(k) {
      return map.has(k) ? map.get(k) : null;
    },
    set(k, v) {
      map.set(k, String(v));
    },
    remove(k) {
      map.delete(k);
    }
  };
}

test("savePersistedSession and loadPersistedSession persist and restore user session permanently", () => {
  const storage = createMemoryStorage();
  const saved = auth.savePersistedSession(storage, {
    userId: "USR_998877",
    fullName: "Abhishek Ranjan",
    email: "abhishek@sheetkeep.app",
    sessionToken: "tok_persistent_uuid_1234",
    theme: "light"
  });

  assert.ok(saved);
  assert.equal(saved.userId, "USR_998877");
  assert.equal(saved.theme, "light");

  const loaded = auth.loadPersistedSession(storage);
  assert.equal(loaded.userId, "USR_998877");
  assert.equal(loaded.fullName, "Abhishek Ranjan");
  assert.equal(loaded.email, "abhishek@sheetkeep.app");
  assert.equal(loaded.sessionToken, "tok_persistent_uuid_1234");
  assert.equal(loaded.theme, "light");

  // Explicit logout clears storage
  assert.equal(auth.clearPersistedSession(storage), true);
  assert.equal(auth.loadPersistedSession(storage), null);
});

test("sanitizeAuthSession rejects incomplete payloads", () => {
  assert.equal(auth.sanitizeAuthSession(null), null);
  assert.equal(auth.sanitizeAuthSession({ userId: "USR_1" }), null);
  assert.equal(auth.sanitizeAuthSession({ sessionToken: "tok" }), null);
});

test("resolveInitialAuthState restores localStorage session before checking server and survives offline reload", async () => {
  const storage = createMemoryStorage();
  auth.savePersistedSession(storage, {
    userId: "USR_OFFLINE",
    fullName: "Offline User",
    email: "offline@sheetkeep.app",
    sessionToken: "tok_offline_999",
    theme: "dark"
  });

  let serverCalled = false;
  const result = await auth.resolveInitialAuthState({
    storage,
    fetchServerSession: async () => {
      serverCalled = true;
      throw new Error("Network offline");
    }
  });

  assert.equal(result.isAuthLoading, false);
  assert.equal(result.authenticated, true);
  assert.equal(result.source, "localStorage");
  assert.equal(result.session.userId, "USR_OFFLINE");
  assert.equal(serverCalled, false);
});

test("resolveInitialAuthState migrates cookie session to localStorage when localStorage is empty", async () => {
  const storage = createMemoryStorage();

  const result = await auth.resolveInitialAuthState({
    storage,
    fetchServerSession: async () => ({
      userId: "USR_COOKIE",
      fullName: "Cookie User",
      email: "cookie@sheetkeep.app",
      sessionToken: "tok_cookie_123",
      theme: "light"
    })
  });

  assert.equal(result.isAuthLoading, false);
  assert.equal(result.authenticated, true);
  assert.equal(result.source, "cookie");
  assert.equal(result.session.userId, "USR_COOKIE");

  // Must now be permanently saved in localStorage
  const persisted = auth.loadPersistedSession(storage);
  assert.equal(persisted.userId, "USR_COOKIE");
  assert.equal(persisted.sessionToken, "tok_cookie_123");
});

test("resolveInitialAuthState returns unauthenticated only when both storage and cookie are empty", async () => {
  const storage = createMemoryStorage();

  const result = await auth.resolveInitialAuthState({
    storage,
    fetchServerSession: async () => null
  });

  assert.equal(result.isAuthLoading, false);
  assert.equal(result.authenticated, false);
  assert.equal(result.source, "none");
  assert.equal(result.session, null);
});

test("resolveInitialAuthState times out stalled server session check on another device instead of hanging", async () => {
  const storage = createMemoryStorage();

  const result = await auth.resolveInitialAuthState({
    storage,
    timeoutMs: 25,
    fetchServerSession: () => new Promise(() => {})
  });

  assert.equal(result.isAuthLoading, false);
  assert.equal(result.authenticated, false);
  assert.equal(result.source, "none");
  assert.equal(result.session, null);
});

test("resolveInitialAuthState skips server session fetch on fresh device when offline", async () => {
  const storage = createMemoryStorage();
  let fetchCalled = false;

  const result = await auth.resolveInitialAuthState({
    storage,
    isOnline: false,
    fetchServerSession: async () => {
      fetchCalled = true;
      return null;
    }
  });

  assert.equal(fetchCalled, false);
  assert.equal(result.isAuthLoading, false);
  assert.equal(result.authenticated, false);
  assert.equal(result.source, "offline");
  assert.equal(result.session, null);
});

test("isUnauthorizedSessionResponse detects replaced and unauthorized sessions cleanly", () => {
  assert.equal(
    auth.isUnauthorizedSessionResponse({ success: false, code: "SESSION_REPLACED", message: "Replaced" }),
    true
  );
  assert.equal(
    auth.isUnauthorizedSessionResponse({ success: false, message: "Unauthorized: Invalid session." }),
    true
  );
  assert.equal(
    auth.isUnauthorizedSessionResponse({ success: false, message: "Signed in on another device." }),
    true
  );
  assert.equal(
    auth.isUnauthorizedSessionResponse({ success: false, message: "Network timeout" }),
    false
  );
  assert.equal(auth.isUnauthorizedSessionResponse({ success: true, data: [] }), false);
  assert.equal(auth.isUnauthorizedSessionResponse(null), false);
});

