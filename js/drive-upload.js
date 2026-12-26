// Google Drive Integration for SheetKeep (Firebase Auth + Client-Side Drive API v3)
// Access tokens are kept strictly in memory and cleared on sign-out.

const DEFAULT_DRIVE_FOLDER_URL =
  "https://drive.google.com/drive/folders/1xcUgdz01v8DIcY06N9hNgMhEEb4jte_H?usp=drive_link";
const DEFAULT_DRIVE_FOLDER_ID = "1xcUgdz01v8DIcY06N9hNgMhEEb4jte_H";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";

let firebaseApp = null;
let firebaseAuth = null;
let googleProvider = null;
let authMod = null;
let initPromise = null;
let isSigningIn = false;
let cachedAccessToken = null;
let currentUser = null;
const stateListeners = new Set();
const blobUrlCache = new Map(); // driveFileId -> objectURL
const pendingBlobFetches = new Map(); // driveFileId -> Promise<string|null>

function parseDriveFolderId(input) {
  const raw = String(input || "").trim();
  if (!raw) return DEFAULT_DRIVE_FOLDER_ID;
  const match = raw.match(/\/folders\/([A-Za-z0-9_-]{10,120})/);
  if (match && match[1]) return match[1];
  if (/^[A-Za-z0-9_-]{10,120}$/.test(raw)) return raw;
  return DEFAULT_DRIVE_FOLDER_ID;
}

function getTargetFolderId() {
  return parseDriveFolderId(DEFAULT_DRIVE_FOLDER_URL);
}

function getTargetFolderUrl() {
  return "https://drive.google.com/drive/folders/" + getTargetFolderId();
}

function emitState() {
  const snapshot = getState();
  stateListeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch (_err) {}
  });
}

function getState() {
  return {
    ready: Boolean(firebaseAuth),
    connected: Boolean(currentUser && cachedAccessToken),
    hasUserWithoutToken: Boolean(currentUser && !cachedAccessToken),
    email: currentUser && currentUser.email ? String(currentUser.email) : "",
    displayName: currentUser && currentUser.displayName ? String(currentUser.displayName) : "",
    photoURL: currentUser && currentUser.photoURL ? String(currentUser.photoURL) : "",
    folderId: getTargetFolderId(),
    folderUrl: getTargetFolderUrl()
  };
}

function onStateChange(listener) {
  if (typeof listener !== "function") return () => {};
  stateListeners.add(listener);
  try {
    listener(getState());
  } catch (_err) {}
  return () => stateListeners.delete(listener);
}

async function ensureInitialized() {
  if (firebaseAuth) return true;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const cfgRes = await fetch("./firebase-applet-config.json", { cache: "no-cache" });
      if (!cfgRes.ok) return false;
      const firebaseConfig = await cfgRes.json();
      if (!firebaseConfig || !firebaseConfig.apiKey || !firebaseConfig.projectId) {
        return false;
      }

      const appModule = await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js");
      authMod = await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js");

      const existing = typeof appModule.getApps === "function" ? appModule.getApps() : [];
      firebaseApp = existing.length > 0 ? existing[0] : appModule.initializeApp(firebaseConfig);
      firebaseAuth = authMod.getAuth(firebaseApp);

      googleProvider = new authMod.GoogleAuthProvider();
      googleProvider.addScope(DRIVE_SCOPE);
      googleProvider.setCustomParameters({ prompt: "select_account" });

      authMod.onAuthStateChanged(firebaseAuth, (user) => {
        if (user) {
          currentUser = user;
          if (!cachedAccessToken && !isSigningIn) {
            cachedAccessToken = null;
          }
        } else {
          currentUser = null;
          cachedAccessToken = null;
          clearBlobCache();
        }
        emitState();
      });

      emitState();
      return true;
    } catch (err) {
      console.warn("Google Drive auth init skipped:", err && err.message ? err.message : err);
      initPromise = null;
      return false;
    }
  })();

  return initPromise;
}

function clearBlobCache() {
  blobUrlCache.forEach((url) => {
    try {
      URL.revokeObjectURL(url);
    } catch (_err) {}
  });
  blobUrlCache.clear();
  pendingBlobFetches.clear();
}

async function connectGoogleDrive() {
  const ready = await ensureInitialized();
  if (!ready || !firebaseAuth || !googleProvider || !authMod) {
    console.error("Cloud storage auth is not initialized yet.");
    throw new Error("Something went wrong. Please try again.");
  }
  try {
    isSigningIn = true;
    const result = await authMod.signInWithPopup(firebaseAuth, googleProvider);
    const credential = authMod.GoogleAuthProvider.credentialFromResult(result);
    if (!credential || !credential.accessToken) {
      console.error("Missing OAuth access token from credential result.");
      throw new Error("Something went wrong. Please try again.");
    }
    currentUser = result.user;
    cachedAccessToken = credential.accessToken;
    emitState();
    return getState();
  } finally {
    isSigningIn = false;
  }
}

async function disconnectGoogleDrive() {
  cachedAccessToken = null;
  clearBlobCache();
  if (firebaseAuth && typeof firebaseAuth.signOut === "function") {
    try {
      await firebaseAuth.signOut();
    } catch (_err) {}
  }
  currentUser = null;
  emitState();
  return getState();
}

function getAccessToken() {
  return cachedAccessToken;
}

async function ensureConnectedToken() {
  if (cachedAccessToken) return cachedAccessToken;
  const state = await connectGoogleDrive();
  if (!state.connected || !cachedAccessToken) {
    throw new Error("Please sign in to upload images.");
  }
  return cachedAccessToken;
}

function sanitizeFileName(name, fallback) {
  const clean = String(name || fallback || "note-image.jpg")
    .replace(/[\r\n\t\\/:*?"<>|]+/g, "_")
    .trim();
  return clean.slice(0, 120) || "note-image.jpg";
}

function createDriveMultipartBody(metadata, fileBlob, boundary) {
  const head =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${fileBlob.type || "application/octet-stream"}\r\n\r\n`;
  const tail = `\r\n--${boundary}--`;
  return new Blob([head, fileBlob, tail], {
    type: `multipart/related; boundary=${boundary}`
  });
}

async function uploadFileToDrive(fileOrBlob, options) {
  if (!fileOrBlob) throw new Error("No file selected.");
  const opts = options && typeof options === "object" ? options : {};
  const token = opts.token || (await ensureConnectedToken());
  const folderId = parseDriveFolderId(opts.folderId || DEFAULT_DRIVE_FOLDER_ID);
  const fileName = sanitizeFileName(
    opts.name || fileOrBlob.name,
    "sheetkeep-" + Date.now() + ".png"
  );
  const mimeType = fileOrBlob.type || opts.mimeType || "application/octet-stream";

  const metadata = {
    name: fileName,
    mimeType,
    parents: [folderId]
  };
  const boundary = "sheetkeep_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 9);
  const body = createDriveMultipartBody(metadata, fileOrBlob, boundary);

  const url =
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,mimeType,size,webViewLink,webContentLink,thumbnailLink";

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": `multipart/related; boundary=${boundary}`
    },
    body
  });

  if (res.status === 401) {
    cachedAccessToken = null;
    emitState();
    const err = new Error("Session expired. Please sign in again.");
    err.status = 401;
    throw err;
  }

  if (!res.ok) {
    let detail = "";
    try {
      const json = await res.json();
      detail = (json && json.error && json.error.message) || "";
    } catch (_err) {}
    console.error("Cloud upload failed:", res.status, detail);
    const err = new Error("Something went wrong. Please try again.");
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  if (fileOrBlob.type && fileOrBlob.type.startsWith("image/") && data && data.id) {
    try {
      const objUrl = URL.createObjectURL(fileOrBlob);
      blobUrlCache.set(data.id, objUrl);
    } catch (_err) {}
  }

  return {
    id: "att_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7),
    driveFileId: data.id,
    folderId,
    name: data.name || fileName,
    mimeType: data.mimeType || mimeType,
    size: Number(data.size || fileOrBlob.size || 0),
    webViewLink: data.webViewLink || "https://drive.google.com/file/d/" + encodeURIComponent(data.id) + "/view",
    webContentLink: data.webContentLink || "",
    thumbnailLink: data.thumbnailLink || "",
    uploadedAt: new Date().toISOString()
  };
}

async function fetchDriveFileObjectUrl(driveFileId) {
  if (!driveFileId) return null;
  if (blobUrlCache.has(driveFileId)) {
    return blobUrlCache.get(driveFileId);
  }
  if (!cachedAccessToken) return null;
  if (pendingBlobFetches.has(driveFileId)) {
    return pendingBlobFetches.get(driveFileId);
  }

  const promise = (async () => {
    try {
      const res = await fetch(
        "https://www.googleapis.com/drive/v3/files/" +
          encodeURIComponent(driveFileId) +
          "?alt=media&supportsAllDrives=true",
        {
          headers: {
            Authorization: `Bearer ${cachedAccessToken}`
          }
        }
      );
      if (res.status === 401) {
        cachedAccessToken = null;
        emitState();
        return null;
      }
      if (!res.ok) return null;
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      blobUrlCache.set(driveFileId, objUrl);
      return objUrl;
    } catch (_err) {
      return null;
    } finally {
      pendingBlobFetches.delete(driveFileId);
    }
  })();

  pendingBlobFetches.set(driveFileId, promise);
  return promise;
}

async function deleteDriveFile(driveFileId) {
  if (!driveFileId) {
    console.error("Missing file ID for deletion.");
    throw new Error("Something went wrong. Please try again.");
  }
  const token = await ensureConnectedToken();
  const res = await fetch(
    "https://www.googleapis.com/drive/v3/files/" +
      encodeURIComponent(driveFileId) +
      "?supportsAllDrives=true",
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );
  if (res.status === 401) {
    cachedAccessToken = null;
    emitState();
    const err = new Error("Session expired. Please sign in again.");
    err.status = 401;
    throw err;
  }
  if (!res.ok && res.status !== 404) {
    console.error("Cloud file delete failed:", res.status);
    const err = new Error("Something went wrong. Please try again.");
    err.status = res.status;
    throw err;
  }
  const cached = blobUrlCache.get(driveFileId);
  if (cached) {
    try {
      URL.revokeObjectURL(cached);
    } catch (_err) {}
    blobUrlCache.delete(driveFileId);
  }
  return true;
}

async function createCompressedThumbnail(fileOrBlob, maxDim = 420) {
  return new Promise((resolve) => {
    try {
      if (!fileOrBlob || !String(fileOrBlob.type || "").startsWith("image/")) {
        resolve("");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const w = img.naturalWidth || img.width || 1;
          const h = img.naturalHeight || img.height || 1;
          const scale = Math.min(1, maxDim / Math.max(w, h));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(w * scale));
          canvas.height = Math.max(1, Math.round(h * scale));
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve("");
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          try {
            resolve(canvas.toDataURL("image/jpeg", 0.72));
          } catch (_err) {
            resolve("");
          }
        };
        img.onerror = () => resolve("");
        img.src = reader.result;
      };
      reader.onerror = () => resolve("");
      reader.readAsDataURL(fileOrBlob);
    } catch (_err) {
      resolve("");
    }
  });
}

window.SheetKeepDrive = {
  DEFAULT_DRIVE_FOLDER_ID,
  DEFAULT_DRIVE_FOLDER_URL,
  DRIVE_SCOPE,
  parseDriveFolderId,
  getTargetFolderId,
  getTargetFolderUrl,
  getState,
  onStateChange,
  ensureInitialized,
  connectGoogleDrive,
  disconnectGoogleDrive,
  getAccessToken,
  uploadFileToDrive,
  fetchDriveFileObjectUrl,
  deleteDriveFile,
  createCompressedThumbnail
};

// Warm up Firebase Auth state quietly after load
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    ensureInitialized();
  });
} else {
  ensureInitialized();
}
