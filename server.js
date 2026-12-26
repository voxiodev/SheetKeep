const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  COOKIE_NAME,
  DEFAULT_MAX_AGE_SEC,
  deriveKey,
  sanitizeSessionPayload,
  sealSession,
  unsealSession,
  parseCookies,
  isValidCsrfRequest,
  buildSessionCookieHeader
} = require('./lib/session-cookie');
const { createShareStore } = require('./lib/share-store');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const DATA_DIR = process.env.SHEETKEEP_DATA_DIR || path.join(os.tmpdir(), 'sheetkeep-data');

function loadPersistentSessionSecret() {
  if (typeof process.env.SESSION_SECRET === 'string' && process.env.SESSION_SECRET.trim().length > 0) {
    return process.env.SESSION_SECRET.trim();
  }
  if (process.env.NODE_ENV === 'production') {
    console.warn('Warning: SESSION_SECRET env var is not set; using persisted secret in temp storage.');
  }
  const secretPath = path.join(DATA_DIR, '.session_secret');
  try {
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretPath, generated, { mode: 0o600, encoding: 'utf8' });
    return generated;
  } catch (_err) {
    return crypto.randomBytes(32).toString('hex');
  }
}

function resolveAppsScriptUrl() {
  if (typeof process.env.APPS_SCRIPT_URL === 'string' && process.env.APPS_SCRIPT_URL.trim()) {
    return process.env.APPS_SCRIPT_URL.trim();
  }
  try {
    const scriptSrc = fs.readFileSync(path.join(__dirname, 'js', 'script.js'), 'utf8');
    const match = scriptSrc.match(/const\s+SCRIPT_URL\s*=\s*"([^"]+)"/);
    if (match && match[1]) return match[1].trim();
  } catch (_err) {}
  return '';
}

const SESSION_KEY = deriveKey(loadPersistentSessionSecret());
const APPS_SCRIPT_URL = resolveAppsScriptUrl();
const shareStore = createShareStore({
  filePath: path.join(DATA_DIR, 'shares.json')
});

async function verifySessionWithBackend(userId, sessionToken) {
  if (!APPS_SCRIPT_URL) {
    return { ok: false, status: 503, message: 'Session verification backend is not configured.' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'check_session',
        userId,
        sessionToken
      }),
      signal: controller.signal
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_err) {}
    if (!res.ok || !json) {
      return { ok: false, status: 503, message: 'Unable to verify session right now.' };
    }
    if (json.success !== true) {
      return { ok: false, status: 401, message: json.message || 'Invalid session.' };
    }
    return { ok: true, data: (json.data && typeof json.data === 'object') ? json.data : {} };
  } catch (_err) {
    return { ok: false, status: 503, message: 'Unable to reach authentication server.' };
  } finally {
    clearTimeout(timer);
  }
}

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));

const noCacheStaticOptions = {
  setHeaders(res) {
    res.setHeader('Cache-Control', 'no-cache');
  }
};

function getAuthenticatedSession(req) {
  const authHeader = String(req.headers.authorization || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    const fromBearer = unsealSession(token, SESSION_KEY);
    if (fromBearer) return fromBearer;
  }
  const cookies = parseCookies(req.headers.cookie || '');
  const sealed = cookies[COOKIE_NAME];
  return unsealSession(sealed, SESSION_KEY);
}

app.get('/api/session', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const cookies = parseCookies(req.headers.cookie || '');
  const sealed = cookies[COOKIE_NAME];
  const session = unsealSession(sealed, SESSION_KEY);
  if (!session) {
    return res.json({ authenticated: false });
  }
  return res.json({ authenticated: true, data: session, apiToken: sealed });
});

app.post('/api/session', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isValidCsrfRequest(req)) {
    return res.status(403).json({ success: false, message: 'Forbidden origin.' });
  }
  const candidate = sanitizeSessionPayload(req.body);
  if (!candidate) {
    return res.status(400).json({ success: false, message: 'Invalid session payload.' });
  }
  const check = await verifySessionWithBackend(candidate.userId, candidate.sessionToken);
  if (!check.ok) {
    return res.status(check.status || 401).json({ success: false, message: check.message });
  }
  const verifiedPayload = {
    userId: check.data.userId || candidate.userId,
    fullName: check.data.fullName || candidate.fullName,
    email: check.data.email || candidate.email,
    sessionToken: candidate.sessionToken,
    theme: check.data.theme || candidate.theme
  };
  const sealed = sealSession(verifiedPayload, SESSION_KEY, DEFAULT_MAX_AGE_SEC);
  if (!sealed) {
    return res.status(400).json({ success: false, message: 'Invalid session payload.' });
  }
  res.setHeader('Set-Cookie', buildSessionCookieHeader(sealed, DEFAULT_MAX_AGE_SEC));
  return res.json({ success: true, apiToken: sealed });
});

app.delete('/api/session', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isValidCsrfRequest(req)) {
    return res.status(403).json({ success: false, message: 'Forbidden origin.' });
  }
  res.setHeader('Set-Cookie', buildSessionCookieHeader('', 0));
  return res.json({ success: true });
});

// =========================================================================
// SECURE NOTE SHARING & COLLABORATION API
// =========================================================================

app.get('/api/shares/public/:token', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const shared = shareStore.getPublicShare(req.params.token);
  if (!shared) {
    return res.status(404).json({ success: false, message: 'This shared link is invalid or has been turned off.' });
  }
  return res.json({ success: true, data: shared });
});

app.put('/api/shares/public/:token', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isValidCsrfRequest(req)) {
    return res.status(403).json({ success: false, message: 'Forbidden origin.' });
  }
  const caller = getAuthenticatedSession(req);
  const editorName = caller ? caller.fullName : (req.body && req.body.editorName) || 'Shared link editor';
  const result = shareStore.editPublicShare(req.params.token, req.body || {}, editorName);
  if (result.error) {
    return res.status(result.status || 400).json({ success: false, message: result.error });
  }
  return res.json({ success: true, data: result.data });
});

app.get('/api/shares/shared-with-me', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const caller = getAuthenticatedSession(req);
  if (!caller) {
    return res.status(401).json({ success: false, message: 'Sign in required.' });
  }
  const items = shareStore.listSharedWithUser(caller.email);
  return res.json({ success: true, data: items });
});

app.get('/api/shares/owned', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const caller = getAuthenticatedSession(req);
  if (!caller) {
    return res.status(401).json({ success: false, message: 'Sign in required.' });
  }
  return res.json({ success: true, data: shareStore.listOwnedShares(caller.userId) });
});

app.get('/api/shares/note/:noteId', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const caller = getAuthenticatedSession(req);
  if (!caller) {
    return res.status(401).json({ success: false, message: 'Sign in required.' });
  }
  const data = shareStore.getShareForOwner(caller, req.params.noteId);
  return res.json({ success: true, data });
});

app.post('/api/shares/note/:noteId', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isValidCsrfRequest(req)) {
    return res.status(403).json({ success: false, message: 'Forbidden origin.' });
  }
  const caller = getAuthenticatedSession(req);
  if (!caller) {
    return res.status(401).json({ success: false, message: 'Sign in required.' });
  }
  const result = shareStore.updateShareSettings(caller, req.params.noteId, req.body || {});
  if (result.error) {
    return res.status(result.status || 400).json({ success: false, message: result.error });
  }
  return res.json({ success: true, data: result.data });
});

app.delete('/api/shares/note/:noteId', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isValidCsrfRequest(req)) {
    return res.status(403).json({ success: false, message: 'Forbidden origin.' });
  }
  const caller = getAuthenticatedSession(req);
  if (!caller) {
    return res.status(401).json({ success: false, message: 'Sign in required.' });
  }
  shareStore.deleteShareForOwner(caller.userId, req.params.noteId);
  return res.json({ success: true });
});

app.post('/api/shares/note/:noteId/collaborators', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isValidCsrfRequest(req)) {
    return res.status(403).json({ success: false, message: 'Forbidden origin.' });
  }
  const caller = getAuthenticatedSession(req);
  if (!caller) {
    return res.status(401).json({ success: false, message: 'Sign in required.' });
  }
  const body = req.body || {};
  const result = shareStore.addOrUpdateCollaborator(
    caller,
    req.params.noteId,
    body.email,
    body.permission,
    body.note
  );
  if (result.error) {
    return res.status(result.status || 400).json({ success: false, message: result.error });
  }
  return res.json({ success: true, data: result.data });
});

app.delete('/api/shares/note/:noteId/collaborators', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isValidCsrfRequest(req)) {
    return res.status(403).json({ success: false, message: 'Forbidden origin.' });
  }
  const caller = getAuthenticatedSession(req);
  if (!caller) {
    return res.status(401).json({ success: false, message: 'Sign in required.' });
  }
  const email = (req.body && req.body.email) || req.query.email || '';
  const result = shareStore.removeCollaborator(caller, req.params.noteId, email);
  if (result.error) {
    return res.status(result.status || 400).json({ success: false, message: result.error });
  }
  return res.json({ success: true, data: result.data });
});

app.put('/api/shares/collaborator/:ownerId/:noteId', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isValidCsrfRequest(req)) {
    return res.status(403).json({ success: false, message: 'Forbidden origin.' });
  }
  const caller = getAuthenticatedSession(req);
  if (!caller) {
    return res.status(401).json({ success: false, message: 'Sign in required.' });
  }
  const result = shareStore.editCollaboratorNote(
    caller,
    req.params.ownerId,
    req.params.noteId,
    req.body || {}
  );
  if (result.error) {
    return res.status(result.status || 400).json({ success: false, message: result.error });
  }
  return res.json({ success: true, data: result.data });
});

app.use('/css', express.static(path.join(__dirname, 'css'), noCacheStaticOptions));
app.use('/js', express.static(path.join(__dirname, 'js'), noCacheStaticOptions));
app.use('/icons', express.static(path.join(__dirname, 'icons'), { maxAge: '1d' }));

app.get('/manifest.json', (_req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'manifest.json'));
});

app.get('/firebase-applet-config.json', (_req, res) => {
  const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
  if (!fs.existsSync(cfgPath)) {
    return res.status(404).json({ error: 'Firebase configuration not found.' });
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(cfgPath);
});

app.get(['/sw.js', '/service-worker.js'], (_req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Service-Worker-Allowed', '/');
  res.sendFile(path.join(__dirname, 'sw.js'));
});

app.get(['/OneSignalSDKWorker.js', '/SheetKeep/OneSignalSDKWorker.js'], (_req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Service-Worker-Allowed', '/');
  res.sendFile(path.join(__dirname, 'OneSignalSDKWorker.js'));
});

app.get('/apple-touch-icon.png', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(path.join(__dirname, 'apple-touch-icon.png'));
});

app.get('/share/:token', (req, res) => {
  res.redirect(302, '/?share=' + encodeURIComponent(req.params.token || ''));
});

app.get(['/', '/index.html'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`SheetKeep server listening on http://${HOST}:${PORT}`);
});
