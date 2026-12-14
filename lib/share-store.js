const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ALLOWED_PERMISSIONS = new Set(["view", "edit"]);
const ALLOWED_COLORS = new Set(["white", "yellow", "mint", "sky", "lavender", "peach"]);
const MAX_COLLABORATORS = 25;

function generateShareToken() {
  return crypto.randomBytes(24).toString("base64url");
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase().slice(0, 160);
}

function normalizePermission(perm) {
  const p = String(perm || "").trim().toLowerCase();
  return ALLOWED_PERMISSIONS.has(p) ? p : "view";
}

function normalizeColor(color) {
  const c = String(color || "white").trim().toLowerCase();
  return ALLOWED_COLORS.has(c) ? c : "white";
}

function sanitizeNoteSnapshot(input, existing) {
  const src = input && typeof input === "object" ? input : {};
  const prev = existing && typeof existing === "object" ? existing : {};
  const rawTitle = src.Title !== undefined ? src.Title : src.title !== undefined ? src.title : prev.Title;
  const rawContent = src.Content !== undefined ? src.Content : src.content !== undefined ? src.content : prev.Content;
  const rawCategory = src.Category !== undefined ? src.Category : src.category !== undefined ? src.category : prev.Category;
  const rawColor = src.Color !== undefined ? src.Color : src.color !== undefined ? src.color : prev.Color;
  const rawUpdated = src.Updated_At !== undefined ? src.Updated_At : src.updatedAt !== undefined ? src.updatedAt : prev.Updated_At;

  return {
    Title: String(rawTitle || "").trim().slice(0, 200) || "Untitled Note",
    Content: String(rawContent || "").slice(0, 20000),
    Category: String(rawCategory || "").trim().slice(0, 80) || "General",
    Color: normalizeColor(rawColor),
    Updated_At: String(rawUpdated || "").trim().slice(0, 64) || new Date().toISOString()
  };
}

function timingSafeTokenMatch(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createShareStore(options) {
  const opts = options || {};
  const filePath = opts.filePath || null;
  let records = {};

  function loadFromDisk() {
    if (!filePath) return;
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, "utf8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          records = parsed;
        }
      }
    } catch (_) {
      records = {};
    }
  }

  function saveToDisk() {
    if (!filePath) return;
    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmp = filePath + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(records, null, 2), "utf8");
      fs.renameSync(tmp, filePath);
    } catch (_) {
      // Keep in-memory store functioning even on read-only filesystems
    }
  }

  loadFromDisk();

  function recordKey(ownerId, noteId) {
    return String(ownerId) + "::" + String(noteId);
  }

  function formatOwnerView(rec) {
    if (!rec) return null;
    return {
      noteId: rec.noteId,
      ownerId: rec.ownerId,
      ownerName: rec.ownerName,
      ownerEmail: rec.ownerEmail,
      publicEnabled: Boolean(rec.publicEnabled),
      publicPermission: normalizePermission(rec.publicPermission),
      publicToken: rec.publicToken || "",
      collaborators: Array.isArray(rec.collaborators)
        ? rec.collaborators.map((c) => ({
            email: c.email,
            permission: normalizePermission(c.permission),
            addedAt: c.addedAt
          }))
        : [],
      note: Object.assign({}, rec.note),
      version: Number(rec.version) || 1,
      lastEditedBy: rec.lastEditedBy || ""
    };
  }

  function getOrInitRecord(owner, noteId, noteSnapshot) {
    const cleanOwnerId = String((owner && owner.userId) || "").trim();
    const cleanNoteId = String(noteId || "").trim();
    if (!cleanOwnerId || !cleanNoteId || cleanNoteId.length > 128) return null;

    const key = recordKey(cleanOwnerId, cleanNoteId);
    let rec = records[key];
    if (!rec) {
      rec = {
        noteId: cleanNoteId,
        ownerId: cleanOwnerId,
        ownerName: String((owner && owner.fullName) || "SheetKeep User").trim().slice(0, 120),
        ownerEmail: normalizeEmail(owner && owner.email),
        publicEnabled: false,
        publicPermission: "view",
        publicToken: generateShareToken(),
        collaborators: [],
        note: sanitizeNoteSnapshot(noteSnapshot, null),
        version: 1,
        lastEditedBy: "",
        updatedAtMs: Date.now()
      };
      records[key] = rec;
      saveToDisk();
    } else if (noteSnapshot) {
      rec.ownerName = String((owner && owner.fullName) || rec.ownerName).trim().slice(0, 120);
      rec.ownerEmail = normalizeEmail(owner && owner.email) || rec.ownerEmail;
      rec.note = sanitizeNoteSnapshot(noteSnapshot, rec.note);
      saveToDisk();
    }
    return rec;
  }

  function getShareForOwner(owner, noteId) {
    const cleanOwnerId = String((owner && owner.userId) || "").trim();
    const cleanNoteId = String(noteId || "").trim();
    const rec = records[recordKey(cleanOwnerId, cleanNoteId)];
    if (!rec) {
      return {
        noteId: cleanNoteId,
        ownerId: cleanOwnerId,
        ownerName: String((owner && owner.fullName) || "SheetKeep User").trim().slice(0, 120),
        ownerEmail: normalizeEmail(owner && owner.email),
        publicEnabled: false,
        publicPermission: "view",
        publicToken: "",
        collaborators: [],
        note: null,
        version: 0,
        lastEditedBy: ""
      };
    }
    return formatOwnerView(rec);
  }

  function updateShareSettings(owner, noteId, payload) {
    const body = payload && typeof payload === "object" ? payload : {};
    const rec = getOrInitRecord(owner, noteId, body.note);
    if (!rec) return { error: "Invalid note or owner.", status: 400 };

    if (typeof body.publicEnabled === "boolean") {
      rec.publicEnabled = body.publicEnabled;
      if (rec.publicEnabled && !rec.publicToken) {
        rec.publicToken = generateShareToken();
      }
    }
    if (body.publicPermission !== undefined) {
      rec.publicPermission = normalizePermission(body.publicPermission);
    }
    if (body.rotateToken === true) {
      rec.publicToken = generateShareToken();
    }
    if (body.note) {
      rec.note = sanitizeNoteSnapshot(body.note, rec.note);
    }
    rec.updatedAtMs = Date.now();
    saveToDisk();
    return { data: formatOwnerView(rec) };
  }

  function addOrUpdateCollaborator(owner, noteId, emailInput, permissionInput, noteSnapshot) {
    const cleanEmail = normalizeEmail(emailInput);
    if (!cleanEmail || cleanEmail.length < 3 || /\s/.test(cleanEmail)) {
      return { error: "Enter a valid email or username.", status: 400 };
    }
    const ownerEmail = normalizeEmail(owner && owner.email);
    if (ownerEmail && cleanEmail === ownerEmail) {
      return { error: "You already own this note.", status: 400 };
    }

    const rec = getOrInitRecord(owner, noteId, noteSnapshot);
    if (!rec) return { error: "Invalid note or owner.", status: 400 };

    const perm = normalizePermission(permissionInput);
    const existingIdx = rec.collaborators.findIndex((c) => c.email === cleanEmail);
    if (existingIdx !== -1) {
      rec.collaborators[existingIdx].permission = perm;
    } else {
      if (rec.collaborators.length >= MAX_COLLABORATORS) {
        return { error: "Maximum collaborator limit reached for this note.", status: 400 };
      }
      rec.collaborators.push({
        email: cleanEmail,
        permission: perm,
        addedAt: new Date().toISOString()
      });
    }
    rec.updatedAtMs = Date.now();
    saveToDisk();
    return { data: formatOwnerView(rec) };
  }

  function removeCollaborator(owner, noteId, emailInput) {
    const cleanOwnerId = String((owner && owner.userId) || "").trim();
    const cleanNoteId = String(noteId || "").trim();
    const cleanEmail = normalizeEmail(emailInput);
    const rec = records[recordKey(cleanOwnerId, cleanNoteId)];
    if (!rec) return { error: "Share record not found.", status: 404 };

    rec.collaborators = rec.collaborators.filter((c) => c.email !== cleanEmail);
    rec.updatedAtMs = Date.now();
    saveToDisk();
    return { data: formatOwnerView(rec) };
  }

  function findRecordByPublicToken(token) {
    const cleanToken = String(token || "").trim();
    if (!cleanToken || cleanToken.length < 16 || cleanToken.length > 128) return null;
    const keys = Object.keys(records);
    for (let i = 0; i < keys.length; i++) {
      const rec = records[keys[i]];
      if (rec && rec.publicEnabled && rec.publicToken && timingSafeTokenMatch(rec.publicToken, cleanToken)) {
        return rec;
      }
    }
    return null;
  }

  function getPublicShare(token) {
    const rec = findRecordByPublicToken(token);
    if (!rec) return null;
    return {
      noteId: rec.noteId,
      ownerName: rec.ownerName,
      permission: normalizePermission(rec.publicPermission),
      note: Object.assign({}, rec.note),
      version: Number(rec.version) || 1,
      lastEditedBy: rec.lastEditedBy || ""
    };
  }

  function editPublicShare(token, updates, editorName) {
    const rec = findRecordByPublicToken(token);
    if (!rec) return { error: "This shared link is invalid or no longer active.", status: 404 };
    if (normalizePermission(rec.publicPermission) !== "edit") {
      return { error: "This note is view-only.", status: 403 };
    }
    const nextNote = sanitizeNoteSnapshot(updates, rec.note);
    if (!nextNote.Title && !nextNote.Content) {
      return { error: "Note must have a title or content.", status: 400 };
    }
    rec.note = nextNote;
    rec.version = (Number(rec.version) || 1) + 1;
    rec.lastEditedBy = String(editorName || "Shared link editor").trim().slice(0, 120);
    rec.updatedAtMs = Date.now();
    saveToDisk();
    return {
      data: {
        noteId: rec.noteId,
        ownerName: rec.ownerName,
        permission: "edit",
        note: Object.assign({}, rec.note),
        version: rec.version,
        lastEditedBy: rec.lastEditedBy
      }
    };
  }

  function listSharedWithUser(userEmail) {
    const cleanEmail = normalizeEmail(userEmail);
    if (!cleanEmail) return [];
    const results = [];
    const keys = Object.keys(records);
    for (let i = 0; i < keys.length; i++) {
      const rec = records[keys[i]];
      if (!rec || !Array.isArray(rec.collaborators)) continue;
      const match = rec.collaborators.find((c) => c.email === cleanEmail);
      if (match) {
        results.push({
          shareKey: rec.ownerId + ":" + rec.noteId,
          noteId: rec.noteId,
          ownerId: rec.ownerId,
          ownerName: rec.ownerName,
          ownerEmail: rec.ownerEmail,
          permission: normalizePermission(match.permission),
          note: Object.assign({}, rec.note),
          version: Number(rec.version) || 1,
          lastEditedBy: rec.lastEditedBy || "",
          addedAt: match.addedAt
        });
      }
    }
    results.sort((a, b) => (b.version || 0) - (a.version || 0));
    return results;
  }

  function editCollaboratorNote(user, ownerId, noteId, updates) {
    const cleanEmail = normalizeEmail(user && user.email);
    const cleanOwnerId = String(ownerId || "").trim();
    const cleanNoteId = String(noteId || "").trim();
    if (!cleanEmail || !cleanOwnerId || !cleanNoteId) {
      return { error: "Invalid request.", status: 400 };
    }
    const rec = records[recordKey(cleanOwnerId, cleanNoteId)];
    if (!rec) return { error: "Shared note not found.", status: 404 };
    const match = Array.isArray(rec.collaborators)
      ? rec.collaborators.find((c) => c.email === cleanEmail)
      : null;
    if (!match) return { error: "You do not have access to this note.", status: 403 };
    if (normalizePermission(match.permission) !== "edit") {
      return { error: "You only have view permission on this note.", status: 403 };
    }
    rec.note = sanitizeNoteSnapshot(updates, rec.note);
    rec.version = (Number(rec.version) || 1) + 1;
    rec.lastEditedBy = String((user && user.fullName) || cleanEmail).trim().slice(0, 120);
    rec.updatedAtMs = Date.now();
    saveToDisk();
    return {
      data: {
        noteId: rec.noteId,
        ownerId: rec.ownerId,
        ownerName: rec.ownerName,
        permission: "edit",
        note: Object.assign({}, rec.note),
        version: rec.version,
        lastEditedBy: rec.lastEditedBy
      }
    };
  }

  function listOwnedShares(ownerId) {
    const cleanOwnerId = String(ownerId || "").trim();
    if (!cleanOwnerId) return [];
    const results = [];
    const keys = Object.keys(records);
    for (let i = 0; i < keys.length; i++) {
      const rec = records[keys[i]];
      if (rec && rec.ownerId === cleanOwnerId) {
        results.push(formatOwnerView(rec));
      }
    }
    return results;
  }

  function deleteShareForOwner(ownerId, noteId) {
    const key = recordKey(ownerId, noteId);
    if (records[key]) {
      delete records[key];
      saveToDisk();
      return true;
    }
    return false;
  }

  return {
    getShareForOwner,
    updateShareSettings,
    addOrUpdateCollaborator,
    removeCollaborator,
    getPublicShare,
    editPublicShare,
    listSharedWithUser,
    editCollaboratorNote,
    listOwnedShares,
    deleteShareForOwner
  };
}

module.exports = {
  generateShareToken,
  normalizeEmail,
  normalizePermission,
  normalizeColor,
  createShareStore
};
