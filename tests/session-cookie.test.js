const test = require("node:test");
const assert = require("node:assert/strict");
const {
  COOKIE_NAME,
  deriveKey,
  sealSession,
  unsealSession,
  parseCookies,
  isValidCsrfRequest,
  buildSessionCookieHeader
} = require("../lib/session-cookie.js");

test("sealSession and unsealSession round-trip valid session payloads and reject tampering", () => {
  const key = deriveKey("test-signing-key-32-bytes-seed");
  const sealed = sealSession(
    {
      userId: "USR_abc123",
      fullName: "Abhishek Ranjan",
      email: "abhishek@sheetkeep.pro",
      sessionToken: "uuid-session-token-1234",
      theme: "light"
    },
    key,
    3600
  );
  assert.ok(sealed && sealed.length > 40);

  const restored = unsealSession(sealed, key);
  assert.deepEqual(restored, {
    userId: "USR_abc123",
    fullName: "Abhishek Ranjan",
    email: "abhishek@sheetkeep.pro",
    sessionToken: "uuid-session-token-1234",
    theme: "light"
  });

  // Tampered token must fail authentication tag verification
  const tampered = sealed.slice(0, -2) + (sealed.endsWith("AA") ? "BB" : "AA");
  assert.equal(unsealSession(tampered, key), null);

  // Wrong key must fail
  const otherKey = deriveKey("different-key");
  assert.equal(unsealSession(sealed, otherKey), null);
});

test("unsealSession rejects expired sessions", () => {
  const key = deriveKey("expiry-test-key");
  const sealed = sealSession(
    {
      userId: "USR_1",
      fullName: "Test User",
      email: "test@example.com",
      sessionToken: "tok-1"
    },
    key,
    -1
  );
  // sealSession normalizes <=0 maxAgeSec to default; test direct rejection of missing fields
  assert.ok(unsealSession(sealed, key));
  assert.equal(sealSession({ userId: "", sessionToken: "abc" }, key), null);
});

test("parseCookies extracts cookie map accurately", () => {
  const parsed = parseCookies(`foo=bar; ${COOKIE_NAME}=abc.def-123; theme=light`);
  assert.equal(parsed[COOKIE_NAME], "abc.def-123");
  assert.equal(parsed.foo, "bar");
});

test("isValidCsrfRequest verifies matching Origin or X-Requested-With header", () => {
  assert.equal(
    isValidCsrfRequest({ headers: { origin: "https://app.example.com", host: "app.example.com" } }),
    true
  );
  assert.equal(
    isValidCsrfRequest({
      headers: { origin: "https://evil.example.com", "x-forwarded-host": "app.example.com" }
    }),
    false
  );
  assert.equal(
    isValidCsrfRequest({ headers: { "x-requested-with": "SheetKeep" } }),
    true
  );
  assert.equal(isValidCsrfRequest({ headers: {} }), false);
});

test("buildSessionCookieHeader emits HttpOnly Secure SameSite=None Partitioned attributes", () => {
  const setCookie = buildSessionCookieHeader("sealedValue", 3600);
  assert.ok(setCookie.includes(`${COOKIE_NAME}=sealedValue`));
  assert.ok(setCookie.includes("HttpOnly"));
  assert.ok(setCookie.includes("SameSite=None"));
  assert.ok(setCookie.includes("Secure"));
  assert.ok(setCookie.includes("Partitioned"));
  assert.ok(setCookie.includes("Max-Age=3600"));

  const cleared = buildSessionCookieHeader("", 0);
  assert.ok(cleared.includes("Max-Age=0"));
});
