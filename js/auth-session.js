(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SheetKeepAuth = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  const AUTH_STORAGE_KEY = "sheetkeep_auth_session";

  function sanitizeAuthSession(input) {
    if (!input || typeof input !== "object") return null;
    const userId = String(input.userId || "").trim();
    const sessionToken = String(input.sessionToken || "").trim();
    if (!userId || !sessionToken || userId.length > 128 || sessionToken.length > 256) {
      return null;
    }
    const fullName = String(input.fullName || "").trim().slice(0, 120) || "User";
    const email = String(input.email || "").trim().slice(0, 160);
    const username = String(input.username || "").trim().replace(/^@+/, "").toLowerCase().slice(0, 30);
    const theme = String(input.theme || "").trim().toLowerCase() === "light" ? "light" : "dark";
    const rawAvatar = String(input.avatarUrl || "").trim();
    const avatarUrl = /^https:\/\/[^\s]+$/i.test(rawAvatar) && rawAvatar.length <= 512 ? rawAvatar : "";
    const savedAt = Number(input.savedAt) > 0 ? Number(input.savedAt) : Date.now();
    return {
      userId,
      fullName,
      email,
      username,
      sessionToken,
      theme,
      avatarUrl,
      savedAt
    };
  }

  function savePersistedSession(storage, sessionData) {
    if (!storage || typeof storage.set !== "function") return null;
    const clean = sanitizeAuthSession(sessionData);
    if (!clean) return null;
    try {
      storage.set(AUTH_STORAGE_KEY, JSON.stringify(clean));
      return clean;
    } catch (_) {
      return null;
    }
  }

  function loadPersistedSession(storage) {
    if (!storage || typeof storage.get !== "function") return null;
    try {
      const raw = storage.get(AUTH_STORAGE_KEY);
      if (!raw || typeof raw !== "string") return null;
      const parsed = JSON.parse(raw);
      return sanitizeAuthSession(parsed);
    } catch (_) {
      return null;
    }
  }

  function clearPersistedSession(storage) {
    if (!storage || typeof storage.remove !== "function") return false;
    try {
      storage.remove(AUTH_STORAGE_KEY);
      return true;
    } catch (_) {
      return false;
    }
  }

  const DEFAULT_SERVER_SESSION_TIMEOUT_MS = 2500;

  async function resolveInitialAuthState(options) {
    const opts = options || {};
    const storage = opts.storage;
    const isOnline = opts.isOnline !== false;
    const timeoutMs =
      Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : DEFAULT_SERVER_SESSION_TIMEOUT_MS;
    const fetchServerSession =
      typeof opts.fetchServerSession === "function" ? opts.fetchServerSession : null;

    // 1. Check permanent localStorage first so refresh, reopen, and offline launches never log out
    const localSession = loadPersistedSession(storage);
    if (localSession) {
      return {
        isAuthLoading: false,
        authenticated: true,
        source: "localStorage",
        session: localSession
      };
    }

    // 2. On a fresh device while offline, show login screen immediately without waiting on network
    if (!isOnline) {
      return {
        isAuthLoading: false,
        authenticated: false,
        source: "offline",
        session: null
      };
    }

    // 3. Fall back to server HttpOnly cookie session with a strict timeout guard
    if (fetchServerSession) {
      let timerId = null;
      try {
        const timeoutPromise = new Promise((resolve) => {
          timerId = setTimeout(() => resolve(null), timeoutMs);
        });
        const rawServerSession = await Promise.race([
          Promise.resolve().then(() => fetchServerSession()),
          timeoutPromise
        ]);
        const serverSession = sanitizeAuthSession(rawServerSession);
        if (serverSession) {
          savePersistedSession(storage, serverSession);
          return {
            isAuthLoading: false,
            authenticated: true,
            source: "cookie",
            session: serverSession
          };
        }
      } catch (_) {
        // Ignore network/offline/timeout errors during cookie check
      } finally {
        if (timerId !== null) {
          clearTimeout(timerId);
        }
      }
    }

    return {
      isAuthLoading: false,
      authenticated: false,
      source: "none",
      session: null
    };
  }

  function isUnauthorizedSessionResponse(res) {
    if (!res || res.success !== false) return false;
    const code = String(res.code || "").trim().toUpperCase();
    if (code === "SESSION_REPLACED" || code === "UNAUTHORIZED") return true;
    const msg = String(res.message || "").trim();
    return /unauthorized|invalid session|another device/i.test(msg);
  }

  return {
    AUTH_STORAGE_KEY,
    DEFAULT_SERVER_SESSION_TIMEOUT_MS,
    sanitizeAuthSession,
    savePersistedSession,
    loadPersistedSession,
    clearPersistedSession,
    resolveInitialAuthState,
    isUnauthorizedSessionResponse
  };
});
