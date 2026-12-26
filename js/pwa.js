(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SheetKeepPWA = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  const OFFLINE_BANNER_MESSAGE = "No internet connection. Please check your network.";

  function isStandaloneMode(win) {
    const w = win || (typeof window !== "undefined" ? window : null);
    if (!w) return false;
    const matches = (query) => {
      try {
        return !!(w.matchMedia && w.matchMedia(query).matches);
      } catch (_) {
        return false;
      }
    };
    const iosStandalone = !!(w.navigator && w.navigator.standalone === true);
    const twaReferrer = !!(
      w.document &&
      typeof w.document.referrer === "string" &&
      w.document.referrer.startsWith("android-app://")
    );
    return (
      matches("(display-mode: standalone)") ||
      matches("(display-mode: fullscreen)") ||
      matches("(display-mode: minimal-ui)") ||
      matches("(display-mode: window-controls-overlay)") ||
      iosStandalone ||
      twaReferrer
    );
  }

  function detectPlatform(userAgent) {
    const ua = String(
      userAgent !== undefined
        ? userAgent
        : typeof navigator !== "undefined" && navigator.userAgent
          ? navigator.userAgent
          : ""
    ).toLowerCase();
    const isIOS = /iphone|ipad|ipod/.test(ua);
    const isAndroid = /android/.test(ua);
    return {
      isIOS,
      isAndroid,
      isMobile: isIOS || isAndroid
    };
  }

  function shouldShowInstallButton(state) {
    if (!state) return false;
    return Boolean(state.isSignedIn && !state.isStandalone && !state.isInstalled);
  }

  function resolveInstallAction(opts) {
    if (opts && opts.hasDeferredPrompt) return "native-prompt";
    if (opts && opts.isIOS) return "ios-guide";
    if (opts && opts.isAndroid) return "android-wait";
    return "browser-guide";
  }

  function getConnectivityState(isOnline) {
    const online = isOnline !== false;
    return {
      isOnline: online,
      showBanner: !online,
      message: OFFLINE_BANNER_MESSAGE
    };
  }

  function buildManifestConfig(iconOverrides) {
    const icons = iconOverrides || {
      icon192: "./icons/icon-192.png",
      icon512: "./icons/icon-512.png",
      maskable192: "./icons/icon-maskable-192.png",
      maskable512: "./icons/icon-maskable-512.png"
    };
    return {
      id: "./",
      name: "SheetKeep",
      short_name: "SheetKeep",
      description:
        "Fast, private multi-user notes workspace with offline access and note sharing.",
      start_url: "./",
      scope: "./",
      display: "standalone",
      display_override: ["standalone", "minimal-ui"],
      prefer_related_applications: false,
      orientation: "portrait-primary",
      theme_color: "#0B0F17",
      background_color: "#0B0F17",
      icons: [
        {
          src: icons.icon192,
          sizes: "192x192",
          type: "image/png",
          purpose: "any"
        },
        {
          src: icons.icon512,
          sizes: "512x512",
          type: "image/png",
          purpose: "any"
        },
        {
          src: icons.maskable192 || icons.icon192,
          sizes: "192x192",
          type: "image/png",
          purpose: "maskable"
        },
        {
          src: icons.maskable512,
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable"
        }
      ]
    };
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function generateCanvasIconDataUrl(size, maskable) {
    if (typeof document === "undefined") return "";
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";

    const unit = size / 64;
    if (maskable) {
      ctx.fillStyle = "#0F172A";
      ctx.fillRect(0, 0, size, size);
      ctx.save();
      ctx.translate(size / 2, size / 2);
      ctx.scale(0.72, 0.72);
      ctx.translate(-size / 2, -size / 2);
    } else {
      ctx.fillStyle = "#0F172A";
      drawRoundedRect(ctx, 0, 0, size, size, 14 * unit);
      ctx.fill();
    }

    ctx.fillStyle = "#FEF08A";
    drawRoundedRect(ctx, 14 * unit, 12 * unit, 36 * unit, 40 * unit, 8 * unit);
    ctx.fill();

    ctx.strokeStyle = "#0F172A";
    ctx.lineWidth = 3.5 * unit;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(22 * unit, 24 * unit);
    ctx.lineTo(42 * unit, 24 * unit);
    ctx.moveTo(22 * unit, 32 * unit);
    ctx.lineTo(42 * unit, 32 * unit);
    ctx.moveTo(22 * unit, 40 * unit);
    ctx.lineTo(33 * unit, 40 * unit);
    ctx.stroke();

    ctx.fillStyle = "#D97706";
    ctx.beginPath();
    ctx.arc(42 * unit, 40 * unit, 4 * unit, 0, Math.PI * 2);
    ctx.fill();

    if (maskable) ctx.restore();
    return canvas.toDataURL("image/png");
  }

  async function ensureIconsAndManifest() {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    try {
      const res = await fetch("./icons/icon-192.png", { method: "HEAD" });
      if (res && res.ok) return;
    } catch (_) {
      // Static icon check failed (e.g. offline); keep static <link rel="manifest"> intact
      return;
    }

    const icon192 = generateCanvasIconDataUrl(192, false);
    const icon512 = generateCanvasIconDataUrl(512, false);
    const maskable192 = generateCanvasIconDataUrl(192, true);
    const maskable512 = generateCanvasIconDataUrl(512, true);
    const apple180 = generateCanvasIconDataUrl(180, true);
    if (!icon192 || !icon512) return;

    const manifestObj = buildManifestConfig({
      icon192,
      icon512,
      maskable192,
      maskable512
    });
    const blob = new Blob([JSON.stringify(manifestObj)], {
      type: "application/manifest+json"
    });
    const manifestUrl = URL.createObjectURL(blob);

    let manifestLink = document.querySelector('link[rel="manifest"]');
    if (!manifestLink) {
      manifestLink = document.createElement("link");
      manifestLink.rel = "manifest";
      document.head.appendChild(manifestLink);
    }
    manifestLink.href = manifestUrl;

    const appleLink = document.querySelector('link[rel="apple-touch-icon"]');
    if (appleLink && apple180) {
      appleLink.href = apple180;
    }
  }

  function initPWA(options) {
    const opts = options || {};
    const onNotify = typeof opts.onNotify === "function" ? opts.onNotify : function () {};
    const onOnline = typeof opts.onOnline === "function" ? opts.onOnline : function () {};
    const onOffline = typeof opts.onOffline === "function" ? opts.onOffline : function () {};

    let deferredPrompt =
      (typeof window !== "undefined" && window.__deferredPWAInstallPrompt) || null;
    if (typeof window !== "undefined") {
      window.__deferredPWAInstallPrompt = null;
    }

    const INSTALLED_STORAGE_KEY = "sheetkeep_pwa_installed";
    const readInstalledFlag = () => {
      try {
        return typeof localStorage !== "undefined" && localStorage.getItem(INSTALLED_STORAGE_KEY) === "1";
      } catch (_) {
        return false;
      }
    };
    const writeInstalledFlag = (val) => {
      try {
        if (typeof localStorage === "undefined") return;
        if (val) localStorage.setItem(INSTALLED_STORAGE_KEY, "1");
        else localStorage.removeItem(INSTALLED_STORAGE_KEY);
      } catch (_) {}
    };

    let isSignedIn = Boolean(opts.isSignedIn);
    let isInstalled = isStandaloneMode(window) || readInstalledFlag();
    if (isStandaloneMode(window)) writeInstalledFlag(true);
    let swRegistration = null;
    const platform = detectPlatform();

    const installBtn = document.getElementById("pwa-install-btn");
    const profileInstallBtn = document.getElementById("profile-install-btn");
    const profileAppRow = document.getElementById("profile-app-download-row");
    const installModal = document.getElementById("install-modal");
    const installModalClose = document.getElementById("install-modal-close");
    const installModalOk = document.getElementById("install-modal-ok");
    const iosStepsEl = document.getElementById("install-modal-ios-steps");
    const genericStepsEl = document.getElementById("install-modal-generic-steps");
    const offlineBanner = document.getElementById("offline-banner");
    const offlineBannerText = document.getElementById("offline-banner-text");

    function updateConnectivityUI(onlineOverride) {
      const online =
        typeof onlineOverride === "boolean"
          ? onlineOverride
          : typeof navigator !== "undefined"
            ? navigator.onLine !== false
            : true;
      const state = getConnectivityState(online);

      if (offlineBannerText) {
        offlineBannerText.textContent = state.message;
      }
      if (offlineBanner) {
        offlineBanner.classList.toggle("hidden", !state.showBanner);
        offlineBanner.setAttribute("aria-hidden", String(!state.showBanner));
      }
      if (typeof document !== "undefined" && document.documentElement) {
        document.documentElement.dataset.connectivity = state.isOnline ? "online" : "offline";
      }
      return state;
    }

    window.addEventListener("offline", () => {
      updateConnectivityUI(false);
      onOffline();
    });

    window.addEventListener("online", () => {
      updateConnectivityUI(true);
      if (swRegistration) {
        swRegistration.update().catch(() => {});
      }
      onOnline();
    });

    function closeInstallModal() {
      if (installModal) installModal.classList.add("hidden");
    }

    function openInstallModal(mode) {
      if (!installModal) return;
      if (iosStepsEl && genericStepsEl) {
        const showIOS = mode === "ios-guide";
        iosStepsEl.classList.toggle("hidden", !showIOS);
        genericStepsEl.classList.toggle("hidden", showIOS);
      }
      installModal.classList.remove("hidden");
    }

    function syncVisibility(nextSignedIn) {
      if (typeof nextSignedIn === "boolean") {
        isSignedIn = nextSignedIn;
      }
      const standalone = isStandaloneMode(window);
      if (standalone && !isInstalled) {
        isInstalled = true;
        writeInstalledFlag(true);
      }

      const visible = shouldShowInstallButton({
        isSignedIn,
        isStandalone: standalone,
        isInstalled
      });

      if (installBtn) {
        installBtn.classList.toggle("hidden", !visible);
        installBtn.classList.toggle("inline-flex", visible);
        installBtn.setAttribute("aria-hidden", String(!visible));
      }
      if (profileAppRow) {
        const showProfileRow = shouldShowInstallButton({
          isSignedIn: true,
          isStandalone: standalone,
          isInstalled
        });
        profileAppRow.classList.toggle("hidden", !showProfileRow);
        profileAppRow.setAttribute("aria-hidden", String(!showProfileRow));
      }
      if (!visible) {
        closeInstallModal();
      }
      return visible;
    }

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      deferredPrompt = event;
      if (!isStandaloneMode(window)) {
        isInstalled = false;
        writeInstalledFlag(false);
      }
      syncVisibility();
    });

    window.addEventListener("appinstalled", () => {
      isInstalled = true;
      writeInstalledFlag(true);
      deferredPrompt = null;
      syncVisibility();
      onNotify("success", "App Installed", "SheetKeep has been added to your home screen.");
    });

    if (typeof navigator !== "undefined" && typeof navigator.getInstalledRelatedApps === "function") {
      navigator.getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.length > 0) {
            isInstalled = true;
            writeInstalledFlag(true);
            syncVisibility();
          }
        })
        .catch(() => {});
    }

    try {
      const mqList = [
        "(display-mode: standalone)",
        "(display-mode: fullscreen)",
        "(display-mode: minimal-ui)",
        "(display-mode: window-controls-overlay)"
      ];
      const handleModeChange = (e) => {
        if (e.matches || isStandaloneMode(window)) {
          isInstalled = true;
          writeInstalledFlag(true);
          syncVisibility();
        }
      };
      mqList.forEach((query) => {
        const mq = window.matchMedia(query);
        if (typeof mq.addEventListener === "function") {
          mq.addEventListener("change", handleModeChange);
        } else if (typeof mq.addListener === "function") {
          mq.addListener(handleModeChange);
        }
      });
    } catch (_) {
      // Ignore if matchMedia change listener is unavailable
    }

    const handleInstallClick = async () => {
      const action = resolveInstallAction({
        hasDeferredPrompt: Boolean(deferredPrompt),
        isIOS: platform.isIOS,
        isAndroid: platform.isAndroid
      });

      if (action === "native-prompt" && deferredPrompt) {
        const promptEvent = deferredPrompt;
        deferredPrompt = null;
        try {
          await promptEvent.prompt();
          const choice = await promptEvent.userChoice;
          if (choice && choice.outcome === "accepted") {
            isInstalled = true;
            writeInstalledFlag(true);
            syncVisibility();
          }
        } catch (_) {
          onNotify("error", "Install Interrupted", "Please try tapping Install App again.");
        }
        return;
      }

      if (action === "ios-guide") {
        openInstallModal("ios-guide");
        return;
      }

      if (action === "android-wait") {
        onNotify(
          "info",
          "Install Ready",
          "Tap Chrome's Install App option or try again once the install prompt is ready."
        );
        return;
      }

      openInstallModal("browser-guide");
    };

    if (installBtn) {
      installBtn.addEventListener("click", handleInstallClick);
    }
    if (profileInstallBtn) {
      profileInstallBtn.addEventListener("click", handleInstallClick);
    }

    if (installModalClose) installModalClose.addEventListener("click", closeInstallModal);
    if (installModalOk) installModalOk.addEventListener("click", closeInstallModal);
    if (installModal) {
      installModal.addEventListener("click", (e) => {
        if (e.target === installModal) closeInstallModal();
      });
    }
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeInstallModal();
    });

    // Register sw.js with Network-First (HTML/API), Stale-While-Revalidate (static),
    // and silent automatic updates via controllerchange auto-reload
    if ("serviceWorker" in navigator) {
      let refreshing = false;
      let hadController = Boolean(navigator.serviceWorker.controller);

      navigator.serviceWorker.addEventListener("controllerchange", () => {
        // Apply updated service worker silently without force-reloading or blinking the active session
        hadController = true;
      });

      const registerSW = () => {
        navigator.serviceWorker
          .register("./OneSignalSDKWorker.js", { scope: "./", updateViaCache: "none" })
          .then((reg) => {
            swRegistration = reg;
            if (reg.waiting) {
              reg.waiting.postMessage({ type: "SKIP_WAITING" });
            }
            reg.addEventListener("updatefound", () => {
              const installing = reg.installing;
              if (!installing) return;
              installing.addEventListener("statechange", () => {
                if (installing.state === "installed" && navigator.serviceWorker.controller) {
                  installing.postMessage({ type: "SKIP_WAITING" });
                }
              });
            });

            // Check for updates immediately and whenever user returns to installed app
            reg.update().catch(() => {});
            document.addEventListener("visibilitychange", () => {
              if (document.visibilityState === "visible") {
                reg.update().catch(() => {});
              }
            });
            setInterval(() => {
              reg.update().catch(() => {});
            }, 30 * 60 * 1000);
          })
          .catch(() => {});
      };

      if (document.readyState === "complete") {
        registerSW();
      } else {
        window.addEventListener("load", registerSW, { once: true });
      }
    }

    updateConnectivityUI();
    ensureIconsAndManifest();
    syncVisibility(isSignedIn);

    return {
      syncVisibility,
      updateConnectivityUI,
      getState: () => ({
        isSignedIn,
        isInstalled,
        isStandalone: isStandaloneMode(window),
        isOnline: typeof navigator !== "undefined" ? navigator.onLine !== false : true,
        hasDeferredPrompt: Boolean(deferredPrompt)
      })
    };
  }

  return {
    OFFLINE_BANNER_MESSAGE,
    isStandaloneMode,
    detectPlatform,
    shouldShowInstallButton,
    resolveInstallAction,
    getConnectivityState,
    buildManifestConfig,
    generateCanvasIconDataUrl,
    ensureIconsAndManifest,
    initPWA
  };
});
