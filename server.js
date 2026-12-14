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

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const SESSION_KEY = deriveKey(process.env.SESSION_SECRET);

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '16kb' }));

const noCacheStaticOptions = {
  setHeaders(res) {
    res.setHeader('Cache-Control', 'no-cache');
  }
};

app.get('/api/session', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const cookies = parseCookies(req.headers.cookie || '');
  const sealed = cookies[COOKIE_NAME];
  const session = unsealSession(sealed, SESSION_KEY);
  if (!session) {
    return res.json({ authenticated: false });
  }
  return res.json({ authenticated: true, data: session });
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
  return res.json({ success: true });
});

app.delete('/api/session', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isValidCsrfRequest(req)) {
    return res.status(403).json({ success: false, message: 'Forbidden origin.' });
  }
  res.setHeader('Set-Cookie', buildSessionCookieHeader('', 0));
  return res.json({ success: true });
});

app.use('/css', express.static(path.join(__dirname, 'css'), noCacheStaticOptions));
app.use('/js', express.static(path.join(__dirname, 'js'), noCacheStaticOptions));
app.use('/icons', express.static(path.join(__dirname, 'icons'), { maxAge: '1d' }));

app.get('/manifest.json', (_req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'manifest.json'));
});

app.get('/service-worker.js', (_req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Service-Worker-Allowed', '/');
  res.sendFile(path.join(__dirname, 'service-worker.js'));
});

app.get('/apple-touch-icon.png', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(path.join(__dirname, 'apple-touch-icon.png'));
});

app.get(['/', '/index.html'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`SheetKeep server listening on http://${HOST}:${PORT}`);
});
