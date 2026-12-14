const express = require('express');
const path = require('path');
const {
  COOKIE_NAME,
  DEFAULT_MAX_AGE_SEC,
  deriveKey,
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
const SESSION_KEY = deriveKey(process.env.SESSION_SECRET);
const shareStore = createShareStore({
  filePath: path.join(__dirname, '.data', 'shares.json')
});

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

app.post('/api/session', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isValidCsrfRequest(req)) {
    return res.status(403).json({ success: false, message: 'Forbidden origin.' });
  }
  const sealed = sealSession(req.body, SESSION_KEY, DEFAULT_MAX_AGE_SEC);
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

app.get(['/sw.js', '/service-worker.js'], (_req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Service-Worker-Allowed', '/');
  res.sendFile(path.join(__dirname, 'sw.js'));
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
