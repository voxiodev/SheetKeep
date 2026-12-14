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
    const theme = String(input.theme || "").trim().toLowerCase() === "light" ? "light" : "dark";
    const savedAt = Number(input.savedAt) > 0 ? Number(input.savedAt) : Date.now();
    return {
      userId,
      fullName,
      email,
      sessionToken,
      theme,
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

  async function resolveInitialAuthState(options) {
    const opts = options || {};
    const storage = opts.storage;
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

    // 2. Fall back to server HttpOnly cookie session if available (e.g. upgrading existing session)
    if (fetchServerSession) {
      try {
        const serverSession = sanitizeAuthSession(await fetchServerSession());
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
        // Ignore network/offline errors during cookie check
      }
    }

    return {
      isAuthLoading: false,
      authenticated: false,
      source: "none",
      session: null
    };
  }

  return {
    AUTH_STORAGE_KEY,
    sanitizeAuthSession,
    savePersistedSession,
    loadPersistedSession,
    clearPersistedSession,
    resolveInitialAuthState
  };
});
