const test = require("node:test");
const assert = require("node:assert/strict");
const pwa = require("../js/pwa.js");

test("isStandaloneMode detects standalone display-mode, iOS standalone, and TWA referrer", () => {
  assert.equal(
    pwa.isStandaloneMode({
      matchMedia: (q) => ({ matches: q === "(display-mode: standalone)" }),
      navigator: {},
      document: { referrer: "" }
    }),
    true
  );

  assert.equal(
    pwa.isStandaloneMode({
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: true },
      document: { referrer: "" }
    }),
    true
  );

  assert.equal(
    pwa.isStandaloneMode({
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: false },
      document: { referrer: "android-app://com.example.sheetkeep" }
    }),
    true
  );

  assert.equal(
    pwa.isStandaloneMode({
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: false },
      document: { referrer: "https://google.com" }
    }),
    false
  );
});

test("shouldShowInstallButton hides button on logout page and in standalone/installed mode", () => {
  assert.equal(
    pwa.shouldShowInstallButton({ isSignedIn: false, isStandalone: false, isInstalled: false }),
    false
  );
  assert.equal(
    pwa.shouldShowInstallButton({ isSignedIn: true, isStandalone: true, isInstalled: false }),
    false
  );
  assert.equal(
    pwa.shouldShowInstallButton({ isSignedIn: true, isStandalone: false, isInstalled: true }),
    false
  );
  assert.equal(
    pwa.shouldShowInstallButton({ isSignedIn: true, isStandalone: false, isInstalled: false }),
    true
  );
});

test("detectPlatform distinguishes Android, iOS, and desktop user agents", () => {
  assert.deepEqual(
    pwa.detectPlatform("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0"),
    { isIOS: false, isAndroid: true, isMobile: true }
  );
  assert.deepEqual(
    pwa.detectPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15"),
    { isIOS: true, isAndroid: false, isMobile: true }
  );
  assert.deepEqual(
    pwa.detectPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0"),
    { isIOS: false, isAndroid: false, isMobile: false }
  );
});

test("resolveInstallAction uses native prompt directly when available and avoids manual popup on Android", () => {
  assert.equal(
    pwa.resolveInstallAction({ hasDeferredPrompt: true, isIOS: false, isAndroid: true }),
    "native-prompt"
  );
  assert.equal(
    pwa.resolveInstallAction({ hasDeferredPrompt: true, isIOS: false, isAndroid: false }),
    "native-prompt"
  );
  assert.equal(
    pwa.resolveInstallAction({ hasDeferredPrompt: false, isIOS: true, isAndroid: false }),
    "ios-guide"
  );
  assert.equal(
    pwa.resolveInstallAction({ hasDeferredPrompt: false, isIOS: false, isAndroid: true }),
    "android-wait"
  );
  assert.equal(
    pwa.resolveInstallAction({ hasDeferredPrompt: false, isIOS: false, isAndroid: false }),
    "browser-guide"
  );
});

test("buildManifestConfig produces relative-path standalone manifest with 192, 512, and maskable icons", () => {
  const manifest = pwa.buildManifestConfig();
  assert.equal(manifest.id, "./");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.name, "SheetKeep");
  assert.ok(manifest.short_name.length <= 12);
  assert.equal(manifest.icons.length, 3);
  assert.deepEqual(
    manifest.icons.map((i) => `${i.sizes}:${i.purpose}`),
    ["192x192:any", "512x512:any", "512x512:maskable"]
  );
});
