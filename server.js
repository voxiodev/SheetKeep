const express = require('express');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.disable('x-powered-by');

const noCacheStaticOptions = {
  setHeaders(res) {
    res.setHeader('Cache-Control', 'no-cache');
  }
};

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
