const crypto = require("crypto");

const COOKIE_NAME = "sheetkeep_session";
const DEFAULT_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days

function deriveKey(secret) {
  if (Buffer.isBuffer(secret) && secret.length === 32) {
    return secret;
  }
  if (typeof secret === "string" && secret.trim().length > 0) {
    return crypto.createHash("sha256").update(secret.trim(), "utf8").digest();
  }
  return crypto.randomBytes(32);
}

function sanitizeSessionPayload(input) {
  if (!input || typeof input !== "object") return null;
  const userId = String(input.userId || "").trim();
  const fullName = String(input.fullName || "").trim();
  const email = String(input.email || "").trim();
  const sessionToken = String(input.sessionToken || "").trim();
  const theme = String(input.theme || "").trim().toLowerCase() === "light" ? "light" : "dark";

  if (!userId || !sessionToken || userId.length > 128 || sessionToken.length > 256) {
    return null;
  }
  return {
    userId,
    fullName: fullName.slice(0, 120) || "User",
    email: email.slice(0, 160),
    sessionToken,
    theme
  };
}

function sealSession(payload, keyBuf, maxAgeSec) {
  const clean = sanitizeSessionPayload(payload);
  if (!clean) return null;
  const ttlSec = Number(maxAgeSec) > 0 ? Number(maxAgeSec) : DEFAULT_MAX_AGE_SEC;
  const envelope = Object.assign({}, clean, {
    exp: Date.now() + ttlSec * 1000
  });
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", keyBuf, iv);
  const plaintext = Buffer.from(JSON.stringify(envelope), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

function unsealSession(token, keyBuf) {
  if (typeof token !== "string" || token.length < 32) return null;
  try {
    const raw = Buffer.from(token, "base64url");
    if (raw.length < 12 + 16 + 2) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", keyBuf, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(decrypted);
    if (!parsed || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    return sanitizeSessionPayload(parsed);
  } catch (_err) {
    return null;
  }
}

function parseCookies(cookieHeader) {
  const out = {};
  if (typeof cookieHeader !== "string" || !cookieHeader.trim()) return out;
  cookieHeader.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx <= 0) return;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = val;
  });
  return out;
}

function isValidCsrfRequest(req) {
  const headers = (req && req.headers) || {};
  const requestedWith = String(headers["x-requested-with"] || "").trim();
  const origin = String(headers.origin || "").trim();
  const host = String(headers["x-forwarded-host"] || headers.host || "").split(",")[0].trim().toLowerCase();

  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (host && originHost === host) return true;
      return false;
    } catch (_err) {
      return false;
    }
  }
  return requestedWith === "SheetKeep";
}

function buildSessionCookieHeader(value, maxAgeSec) {
  const isClearing = !value || maxAgeSec === 0;
  const age = isClearing ? 0 : (Number(maxAgeSec) > 0 ? Number(maxAgeSec) : DEFAULT_MAX_AGE_SEC);
  return [
    `${COOKIE_NAME}=${isClearing ? "" : value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=None",
    "Secure",
    "Partitioned",
    `Max-Age=${age}`
  ].join("; ");
}

module.exports = {
  COOKIE_NAME,
  DEFAULT_MAX_AGE_SEC,
  deriveKey,
  sanitizeSessionPayload,
  sealSession,
  unsealSession,
  parseCookies,
  isValidCsrfRequest,
  buildSessionCookieHeader
};
