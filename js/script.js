// =========================================================================
// CONFIGURATION: Live Google Apps Script Web App URL
// =========================================================================
const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzLYgPe-NrhQzLQZQcSdoisHYhmVKQIiO6yLhX2UUJx-G-nEqxYLCxw1Afvu3ETbFL1/exec";

// Dark & Light bento color themes mapped 1:1 to Google Sheets backend ALLOWED_COLORS
const NOTE_COLORS = [
  {
    key: "white",
    label: "Slate",
    swatch: "#64748B",
    accent: "#64748B",
    bg: "#151B2B",
    surface: "linear-gradient(180deg, rgba(100,116,139,0.12) 0%, #151B2B 45%)",
    border: "rgba(148,163,184,0.22)",
    badgeBg: "rgba(148,163,184,0.12)",
    badgeText: "#CBD5E1",
    lightBg: "#FFFFFF",
    lightSurface: "linear-gradient(180deg, rgba(241,245,249,0.85) 0%, #FFFFFF 45%)",
    lightBorder: "#CBD5E1",
    lightBadgeBg: "#F1F5F9",
    lightBadgeText: "#334155"
  },
  {
    key: "yellow",
    label: "Amber Gold",
    swatch: "#F59E0B",
    accent: "#F59E0B",
    bg: "#181A22",
    surface: "linear-gradient(180deg, rgba(245,158,11,0.16) 0%, #181A22 46%)",
    border: "rgba(245,158,11,0.34)",
    badgeBg: "rgba(245,158,11,0.15)",
    badgeText: "#FCD34D",
    lightBg: "#FFFFFF",
    lightSurface: "linear-gradient(180deg, rgba(254,243,199,0.75) 0%, #FFFFFF 52%)",
    lightBorder: "#FCD34D",
    lightBadgeBg: "#FEF3C7",
    lightBadgeText: "#92400E"
  },
  {
    key: "mint",
    label: "Emerald Mint",
    swatch: "#10B981",
    accent: "#10B981",
    bg: "#131E24",
    surface: "linear-gradient(180deg, rgba(16,185,129,0.16) 0%, #131E24 46%)",
    border: "rgba(16,185,129,0.34)",
    badgeBg: "rgba(16,185,129,0.15)",
    badgeText: "#6EE7B7",
    lightBg: "#FFFFFF",
    lightSurface: "linear-gradient(180deg, rgba(209,250,229,0.72) 0%, #FFFFFF 52%)",
    lightBorder: "#6EE7B7",
    lightBadgeBg: "#D1FAE5",
    lightBadgeText: "#065F46"
  },
  {
    key: "sky",
    label: "Cyan Sky",
    swatch: "#06B6D4",
    accent: "#38BDF8",
    bg: "#131C2B",
    surface: "linear-gradient(180deg, rgba(56,189,248,0.15) 0%, #131C2B 46%)",
    border: "rgba(56,189,248,0.32)",
    badgeBg: "rgba(56,189,248,0.15)",
    badgeText: "#7DD3FC",
    lightBg: "#FFFFFF",
    lightSurface: "linear-gradient(180deg, rgba(224,242,254,0.78) 0%, #FFFFFF 52%)",
    lightBorder: "#7DD3FC",
    lightBadgeBg: "#E0F2FE",
    lightBadgeText: "#075985"
  },
  {
    key: "lavender",
    label: "Violet Indigo",
    swatch: "#8B5CF6",
    accent: "#8B5CF6",
    bg: "#17182B",
    surface: "linear-gradient(180deg, rgba(139,92,246,0.17) 0%, #17182B 46%)",
    border: "rgba(139,92,246,0.34)",
    badgeBg: "rgba(139,92,246,0.16)",
    badgeText: "#C4B5FD",
    lightBg: "#FFFFFF",
    lightSurface: "linear-gradient(180deg, rgba(237,233,254,0.8) 0%, #FFFFFF 52%)",
    lightBorder: "#C4B5FD",
    lightBadgeBg: "#EDE9FE",
    lightBadgeText: "#5B21B6"
  },
  {
    key: "peach",
    label: "Coral Peach",
    swatch: "#F97316",
    accent: "#FB7185",
    bg: "#1D1824",
    surface: "linear-gradient(180deg, rgba(251,113,133,0.16) 0%, #1D1824 46%)",
    border: "rgba(251,113,133,0.32)",
    badgeBg: "rgba(251,113,133,0.15)",
    badgeText: "#FDA4AF",
    lightBg: "#FFFFFF",
    lightSurface: "linear-gradient(180deg, rgba(255,228,230,0.78) 0%, #FFFFFF 52%)",
    lightBorder: "#FDA4AF",
    lightBadgeBg: "#FFE4E6",
    lightBadgeText: "#9F1239"
  }
];

const CATEGORY_DOT_PALETTE = [
  "#6366F1",
  "#10B981",
  "#F59E0B",
  "#38BDF8",
  "#A855F7",
  "#FB7185"
];

// Safe localStorage wrapper with in-memory fallback (iframe safe)
const memStore = new Map();
const safeStorage = {
  get(k) {
    try { const v = window.localStorage.getItem(k); if (v !== null) return v; } catch (e) {}
    return memStore.has(k) ? memStore.get(k) : null;
  },
  set(k, v) {
    memStore.set(k, v);
    try { window.localStorage.setItem(k, v); } catch (e) {}
  },
  remove(k) {
    memStore.delete(k);
    try { window.localStorage.removeItem(k); } catch (e) {}
  }
};

// Strict IST (Asia/Kolkata) Formatter: dd-MM-yyyy hh:mm:ss a
function formatIST(date) {
  const ist = new Date((date || new Date()).getTime() + 5.5 * 3600 * 1000);
  const p = (n) => (n < 10 ? "0" + n : String(n));
  const h24 = ist.getUTCHours();
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return p(ist.getUTCDate()) + "-" + p(ist.getUTCMonth() + 1) + "-" + ist.getUTCFullYear() +
    " " + p(h12) + ":" + p(ist.getUTCMinutes()) + ":" + p(ist.getUTCSeconds()) + " " + ampm;
}

function startISTClock() {
  const deskEl = document.getElementById("ist-clock-desktop");
  const mobEl = document.getElementById("ist-clock-mobile");
  if (!deskEl && !mobEl) return;
  const tick = () => {
    const full = formatIST(new Date());
    if (deskEl) deskEl.textContent = full;
    if (mobEl) mobEl.textContent = full.split(" ").slice(1).join(" ");
  };
  tick();
  setInterval(tick, 1000);
}

// =========================================================================
// TOP-RIGHT FLOATING NOTIFICATION SYSTEM (DARK THEME)
// =========================================================================
const notifTimers = new Map();
function dismissNotification(id) {
  const t = notifTimers.get(id);
  if (t) { clearTimeout(t); notifTimers.delete(id); }
  const el = document.getElementById(id);
  if (el && el.parentNode) el.parentNode.removeChild(el);
}

function notify(type, title, message, durationMs) {
  const container = document.getElementById("notification-center");
  const id = "notif_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
  const ms = durationMs || (type === "error" ? 4500 : 3500);

  while (container.children.length >= 4) {
    dismissNotification(container.firstElementChild.id);
  }

  const palette = type === "success"
    ? { iconBg: "bg-emerald-500/15 border border-emerald-500/30", iconColor: "text-emerald-400", bar: "bg-emerald-400", path: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>' }
    : type === "error"
      ? { iconBg: "bg-red-500/15 border border-red-500/30", iconColor: "text-red-400", bar: "bg-red-400", path: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>' }
      : { iconBg: "bg-indigo-500/15 border border-indigo-500/30", iconColor: "text-indigo-400", bar: "bg-indigo-400", path: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>' };

  const card = document.createElement("div");
  card.id = id;
  card.setAttribute("role", type === "error" ? "alert" : "status");
  card.setAttribute("aria-live", type === "error" ? "assertive" : "polite");
  card.className = "notif-enter pointer-events-auto w-full relative overflow-hidden rounded-2xl bg-[#161D2E] border border-white/[0.12] shadow-2xl shadow-black/60 p-3.5 flex items-start gap-3";

  const iconWrap = document.createElement("div");
  iconWrap.className = "h-8 w-8 rounded-xl flex items-center justify-center shrink-0 " + palette.iconBg;
  iconWrap.innerHTML = '<svg class="h-4 w-4 ' + palette.iconColor + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + palette.path + '</svg>';

  const textWrap = document.createElement("div");
  textWrap.className = "min-w-0 flex-1 pt-0.5";
  const titleEl = document.createElement("p");
  titleEl.className = "font-display text-xs font-bold text-white leading-tight";
  titleEl.textContent = title;
  const msgEl = document.createElement("p");
  msgEl.className = "mt-0.5 text-xs text-slate-300 leading-snug break-words";
  msgEl.textContent = message;
  textWrap.appendChild(titleEl);
  textWrap.appendChild(msgEl);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Dismiss notification");
  closeBtn.className = "rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white transition-colors shrink-0 -mr-1 -mt-1 min-h-[28px] min-w-[28px] flex items-center justify-center";
  closeBtn.innerHTML = '<svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
  closeBtn.addEventListener("click", () => dismissNotification(id));

  const bar = document.createElement("span");
  bar.setAttribute("aria-hidden", "true");
  bar.className = "absolute bottom-0 left-0 right-0 h-[2px] " + palette.bar + " opacity-80 " + (ms >= 4000 ? "notif-timer-long" : "notif-timer-short");

  card.appendChild(iconWrap);
  card.appendChild(textWrap);
  card.appendChild(closeBtn);
  card.appendChild(bar);
  container.appendChild(card);

  notifTimers.set(id, setTimeout(() => dismissNotification(id), ms));
}

// =========================================================================
// STATE & API HELPERS (Persistent localStorage + HttpOnly cookie session)
// =========================================================================
let session = null;
let isAuthLoading = true;
let notes = [];
let activeTab = "notes"; // 'notes' | 'trash' | 'profile'
let selectedCategory = "All";
let selectedColor = "white";
let selectedPinned = false;
let editColor = "white";
let editPinned = false;
let sortableInstance = null;
let reorderTimer = null;
let syncMessage = "Ready";
let isEditingProfile = false;
let isComposerExpanded = false;
let currentTheme = "dark";

async function apiGet(params) {
  const url = new URL(SCRIPT_URL);
  Object.keys(params).forEach((k) => url.searchParams.set(k, params[k]));
  const res = await fetch(url.toString(), { method: "GET", redirect: "follow" });
  return res.json();
}

async function apiPost(params) {
  const body = new URLSearchParams(params);
  const res = await fetch(SCRIPT_URL, {
    method: "POST",
    redirect: "follow",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
    body: body.toString()
  });
  return res.json();
}

function setSyncStatus(msg) {
  syncMessage = msg;
  const s1 = document.getElementById("sidebar-sync-status");
  const s2 = document.getElementById("profile-sync-status");
  if (s1) s1.textContent = msg;
  if (s2) s2.textContent = msg;
}

function getInitials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getColorObj(key) {
  return NOTE_COLORS.find((c) => c.key === key) || NOTE_COLORS[0];
}

function getCategoryDotColor(catName, index) {
  const lower = String(catName || "").toLowerCase();
  if (lower.includes("work") || lower.includes("core")) return "#6366F1";
  if (lower.includes("personal") || lower.includes("home")) return "#10B981";
  if (lower.includes("idea") || lower.includes("startup")) return "#F59E0B";
  if (lower.includes("design") || lower.includes("book")) return "#FB7185";
  if (lower.includes("eng") || lower.includes("dev") || lower.includes("sprint")) return "#38BDF8";
  return CATEGORY_DOT_PALETTE[index % CATEGORY_DOT_PALETTE.length];
}

function isLightMode() {
  return currentTheme === "light";
}

function getColorTheme(col) {
  const light = isLightMode();
  return {
    accent: col.accent,
    bg: light ? col.lightBg : col.bg,
    surface: light ? col.lightSurface : col.surface,
    border: light ? col.lightBorder : col.border,
    badgeBg: light ? col.lightBadgeBg : col.badgeBg,
    badgeText: light ? col.lightBadgeText : col.badgeText
  };
}

function renderColorPicker(containerId, activeKey, onPick) {
  const wrap = document.getElementById(containerId);
  if (!wrap) return;
  wrap.textContent = "";
  const activeRing = isLightMode()
    ? "ring-2 ring-slate-900 ring-offset-2 ring-offset-white scale-105"
    : "ring-2 ring-white ring-offset-2 ring-offset-[#151B2B] scale-105";
  NOTE_COLORS.forEach((c) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.title = c.label;
    btn.setAttribute("aria-label", "Color " + c.label);
    btn.style.backgroundColor = c.swatch;
    btn.className =
      "h-5 w-5 sm:h-6 sm:w-6 rounded-full transition-transform hover:scale-110 " +
      (c.key === activeKey ? activeRing : "opacity-80 hover:opacity-100");
    btn.addEventListener("click", () => onPick(c.key));
    wrap.appendChild(btn);
  });
}

function applyComposerSurface() {
  const form = document.getElementById("composer-form");
  const bar = document.getElementById("composer-accent-bar");
  const surf = getColorTheme(getColorObj(selectedColor));
  if (form) {
    form.style.borderColor =
      selectedColor === "white"
        ? (isLightMode() ? "#E2E8F0" : "rgba(255,255,255,0.09)")
        : surf.border;
  }
  if (bar) {
    bar.style.background =
      selectedColor === "white"
        ? "linear-gradient(90deg, #5E5CE6 0%, #7C5CFF 55%, #38BDF8 100%)"
        : surf.accent;
  }
}

function applyEditSurface() {
  const form = document.getElementById("edit-form");
  const bar = document.getElementById("edit-accent-bar");
  const surf = getColorTheme(getColorObj(editColor));
  if (form) form.style.borderColor = surf.border;
  if (bar) bar.style.backgroundColor = surf.accent;
}

function isNotePinned(note) {
  if (window.SheetKeepUtils && typeof window.SheetKeepUtils.isNotePinned === "function") {
    return window.SheetKeepUtils.isNotePinned(note);
  }
  return Boolean(note && (note.Pinned === true || note.Pinned === 1 || String(note.Pinned || "").toLowerCase() === "true"));
}

function loadPinOverrides(userId) {
  if (!userId) return {};
  const raw = safeStorage.get("sheetkeep_pins_" + userId);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    return {};
  }
}

function savePinOverrides(userId, map) {
  if (!userId) return;
  const clean = map && typeof map === "object" ? map : {};
  if (Object.keys(clean).length === 0) {
    safeStorage.remove("sheetkeep_pins_" + userId);
  } else {
    safeStorage.set("sheetkeep_pins_" + userId, JSON.stringify(clean));
  }
}

function setPinOverride(noteId, pinned) {
  if (!session || !noteId) return;
  const map = loadPinOverrides(session.userId);
  map[noteId] = Boolean(pinned);
  savePinOverrides(session.userId, map);
}

function clearPinOverride(noteId) {
  if (!session || !noteId) return;
  const map = loadPinOverrides(session.userId);
  if (Object.prototype.hasOwnProperty.call(map, noteId)) {
    delete map[noteId];
    savePinOverrides(session.userId, map);
  }
}

function mergeWithPinOverrides(list) {
  const arr = Array.isArray(list) ? list.filter((n) => n && typeof n === "object" && n.Note_ID) : [];
  if (!session) return arr;
  const map = loadPinOverrides(session.userId);
  if (window.SheetKeepUtils && typeof window.SheetKeepUtils.mergePinOverrides === "function") {
    return window.SheetKeepUtils.mergePinOverrides(arr, map);
  }
  return arr.map((note) => {
    if (note.Status === "Trashed") return Object.assign({}, note, { Pinned: false });
    if (Object.prototype.hasOwnProperty.call(map, note.Note_ID)) {
      return Object.assign({}, note, { Pinned: Boolean(map[note.Note_ID]) });
    }
    return Object.assign({}, note, { Pinned: isNotePinned(note) });
  });
}

function syncPinToggleButton(btnId, labelId, pinned) {
  const btn = document.getElementById(btnId);
  const lbl = document.getElementById(labelId);
  if (!btn) return;
  const active = Boolean(pinned);
  btn.setAttribute("aria-pressed", String(active));
  btn.setAttribute("aria-label", active ? "Unpin note from top" : "Pin note to top");
  btn.title = active ? "Pinned to top (click to unpin)" : "Pin note to top";
  btn.classList.toggle("pin-btn-active", active);
  btn.classList.toggle("border-amber-400/50", active);
  btn.classList.toggle("bg-amber-500/15", active);
  btn.classList.toggle("text-amber-300", active);
  btn.classList.toggle("border-white/[0.1]", !active);
  btn.classList.toggle("text-slate-300", !active);
  const svg = btn.querySelector("svg");
  if (svg) svg.setAttribute("fill", active ? "currentColor" : "none");
  if (lbl) lbl.textContent = active ? "Pinned" : "Pin";
}

function saveCache() {
  if (session) safeStorage.set("sheetkeep_cache_" + session.userId, JSON.stringify(notes));
}

function loadCache() {
  if (!session) return [];
  const raw = safeStorage.get("sheetkeep_cache_" + session.userId);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? mergeWithPinOverrides(arr) : [];
  } catch (e) {
    return [];
  }
}

function getSearchQuery() {
  const desk = document.getElementById("search-input");
  const mob = document.getElementById("mobile-search-input");
  const val = (desk && desk.value) || (mob && mob.value) || "";
  return val.trim().toLowerCase();
}

function syncSearchInputs(value) {
  const desk = document.getElementById("search-input");
  const mob = document.getElementById("mobile-search-input");
  if (desk && desk.value !== value) desk.value = value;
  if (mob && mob.value !== value) mob.value = value;
  const hasVal = Boolean(value);
  const clearDesk = document.getElementById("clear-search-btn");
  const hintDesk = document.getElementById("search-shortcut-hint");
  const clearMob = document.getElementById("mobile-clear-search-btn");
  if (clearDesk) clearDesk.classList.toggle("hidden", !hasVal);
  if (hintDesk) hintDesk.classList.toggle("hidden", hasVal);
  if (clearMob) clearMob.classList.toggle("hidden", !hasVal);
}

// =========================================================================
// AUTH SCREEN SWITCHING
// =========================================================================
function switchAuthTab(tab) {
  const titleEl = document.getElementById("auth-card-title");
  const subEl = document.getElementById("auth-card-subtitle");
  const tablist = document.getElementById("auth-tablist");
  const tabLogin = document.getElementById("tab-login");
  const tabSignup = document.getElementById("tab-signup");

  document.getElementById("login-form").classList.toggle("hidden", tab !== "login");
  document.getElementById("signup-form").classList.toggle("hidden", tab !== "signup");
  document.getElementById("forgot-form").classList.toggle("hidden", tab !== "forgot");
  tablist.classList.toggle("hidden", tab === "forgot");

  tabLogin.className = "rounded-lg py-2 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap min-h-[40px] " +
    (tab === "login" ? "bg-[#1E273D] text-white shadow-sm" : "text-slate-400 hover:text-white");
  tabSignup.className = "rounded-lg py-2 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap min-h-[40px] " +
    (tab === "signup" ? "bg-[#1E273D] text-white shadow-sm" : "text-slate-400 hover:text-white");
  tabLogin.setAttribute("aria-selected", String(tab === "login"));
  tabSignup.setAttribute("aria-selected", String(tab === "signup"));

  if (tab === "login") {
    titleEl.textContent = "Sign back in";
    subEl.innerHTML = '<span class="hidden sm:inline">Access your synced Google Sheets workspace</span><span class="sm:hidden">Access your notes</span>';
  } else if (tab === "signup") {
    titleEl.textContent = "Create account";
    subEl.textContent = "Set up your private synced notes account";
  } else {
    titleEl.textContent = "Reset password";
    subEl.textContent = "Verify your 4-digit Security PIN to set a new password";
  }
}

// =========================================================================
// WORKSPACE NAVIGATION & RENDERING
// =========================================================================
function loadProfilePrefs(userId) {
  if (!userId) return {};
  const raw = safeStorage.get("sheetkeep_profile_" + userId);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (e) {
    return {};
  }
}

function saveProfilePrefs(userId, prefs) {
  if (!userId) return;
  safeStorage.set("sheetkeep_profile_" + userId, JSON.stringify(prefs || {}));
}

function syncProfileIdentityUI() {
  if (!session) return;
  const prefs = loadProfilePrefs(session.userId);
  const displayName = (prefs.fullName || session.fullName || "User").trim();
  const phoneVal = prefs.phone || "";
  session.fullName = displayName;

  const initials = getInitials(displayName);
  document.getElementById("sidebar-avatar").textContent = initials;
  document.getElementById("mobile-header-avatar").textContent = initials;
  document.getElementById("sidebar-fullname").textContent = displayName;
  document.getElementById("sidebar-email").textContent = session.email || "";
  document.getElementById("profile-avatar").textContent = initials;
  document.getElementById("profile-fullname").textContent = displayName;
  document.getElementById("profile-email").textContent = session.email || "";
  const profileUserIdEl = document.getElementById("profile-userid");
  if (profileUserIdEl) profileUserIdEl.textContent = session.userId || "";

  const nameField = document.getElementById("profile-field-name");
  const uidField = document.getElementById("profile-field-userid");
  const emailField = document.getElementById("profile-field-email");
  const phoneField = document.getElementById("profile-field-phone");
  if (nameField) nameField.value = displayName;
  if (uidField) uidField.value = session.userId || "";
  if (emailField) emailField.value = session.email || "";
  if (phoneField) phoneField.value = phoneVal;
}

function setProfileEditMode(editing) {
  isEditingProfile = Boolean(editing);
  const nameField = document.getElementById("profile-field-name");
  const phoneField = document.getElementById("profile-field-phone");
  const actionsWrap = document.getElementById("profile-edit-actions");
  const editBtn = document.getElementById("profile-edit-btn");

  [nameField, phoneField].forEach((inp) => {
    if (!inp) return;
    inp.readOnly = !isEditingProfile;
    inp.classList.toggle("border-indigo-500/60", isEditingProfile);
    inp.classList.toggle("bg-[#12192B]", isEditingProfile);
    inp.classList.toggle("border-white/[0.08]", !isEditingProfile);
    inp.classList.toggle("bg-[#0E1320]", !isEditingProfile);
  });

  if (actionsWrap) actionsWrap.classList.toggle("hidden", !isEditingProfile);
  if (editBtn) editBtn.setAttribute("aria-pressed", String(isEditingProfile));
  if (isEditingProfile && nameField) {
    nameField.focus();
    nameField.select();
  }
}

function setAuthLoading(loading) {
  isAuthLoading = Boolean(loading);
  const loader = document.getElementById("auth-loading-screen");
  if (loader) loader.classList.toggle("hidden", !isAuthLoading);
  document.documentElement.dataset.authLoading = String(isAuthLoading);
  document.documentElement.dataset.authState = isAuthLoading
    ? "loading"
    : session
      ? "authenticated"
      : "unauthenticated";
}

function persistLocalSession(authData) {
  if (!authData || !authData.userId || !authData.sessionToken) return null;
  if (window.SheetKeepAuth && typeof window.SheetKeepAuth.savePersistedSession === "function") {
    return window.SheetKeepAuth.savePersistedSession(safeStorage, authData);
  }
  try {
    safeStorage.set("sheetkeep_auth_session", JSON.stringify(authData));
  } catch (e) {}
  return authData;
}

function clearLocalSession() {
  if (window.SheetKeepAuth && typeof window.SheetKeepAuth.clearPersistedSession === "function") {
    window.SheetKeepAuth.clearPersistedSession(safeStorage);
  } else {
    safeStorage.remove("sheetkeep_auth_session");
  }
}

async function persistSessionCookie(authData) {
  if (!authData || !authData.userId || !authData.sessionToken) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  try {
    await fetch("/api/session", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "SheetKeep"
      },
      body: JSON.stringify({
        userId: authData.userId,
        fullName: authData.fullName,
        email: authData.email,
        sessionToken: authData.sessionToken,
        theme: authData.theme || currentTheme
      })
    });
  } catch (e) {
    // Non-fatal on static-only hosting or offline launch
  }
}

async function clearSessionCookie() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  try {
    await fetch("/api/session", {
      method: "DELETE",
      credentials: "same-origin",
      headers: { "X-Requested-With": "SheetKeep" }
    });
  } catch (e) {
    // Non-fatal
  }
}

function showAuthScreenFallback() {
  const pill = document.getElementById("header-loggedout-pill");
  const authScreen = document.getElementById("auth-screen");
  const appScreen = document.getElementById("app-screen");
  const mobNav = document.getElementById("mobile-bottom-nav");
  const signedInActions = document.getElementById("header-signedin-actions");
  const searchWrap = document.getElementById("header-search-wrap");
  if (appScreen) appScreen.classList.add("hidden");
  if (mobNav) mobNav.classList.add("hidden");
  if (signedInActions) signedInActions.classList.add("hidden");
  if (searchWrap) searchWrap.classList.remove("lg:flex");
  if (pill) pill.classList.remove("hidden");
  if (authScreen) authScreen.classList.remove("hidden");
  setAuthLoading(false);
  if (pwaController) pwaController.syncVisibility(false);
}

async function fetchServerCookieSession(timeoutMs) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return null;
  }
  const ms = Number(timeoutMs) > 0 ? Number(timeoutMs) : 2500;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timerId = controller ? setTimeout(() => controller.abort(), ms) : null;
  try {
    const fetchOpts = {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store"
    };
    if (controller) fetchOpts.signal = controller.signal;
    const res = await fetch("/api/session", fetchOpts);
    if (!res.ok) return null;
    const contentType = (res.headers && res.headers.get("content-type")) || "";
    if (!contentType.toLowerCase().includes("application/json")) return null;
    const json = await res.json();
    if (json && json.authenticated && json.data && json.data.userId && json.data.sessionToken) {
      return json.data;
    }
    return null;
  } catch (e) {
    return null;
  } finally {
    if (timerId !== null) clearTimeout(timerId);
  }
}

async function restoreSessionOnLoad() {
  setAuthLoading(true);
  const hardTimeoutId = setTimeout(() => {
    if (isAuthLoading && !session) {
      showAuthScreenFallback();
    }
  }, 3500);
  try {
    const authResolver = window.SheetKeepAuth && window.SheetKeepAuth.resolveInitialAuthState;
    const result = authResolver
      ? await authResolver({
          storage: safeStorage,
          isOnline: typeof navigator === "undefined" ? true : navigator.onLine !== false,
          timeoutMs: 2500,
          fetchServerSession: () => fetchServerCookieSession(2500)
        })
      : { authenticated: false, session: null };

    if (result && result.authenticated && result.session) {
      const savedTab = safeStorage.get("sheetkeep_active_tab");
      const validTab = savedTab === "trash" || savedTab === "profile" ? savedTab : "notes";
      enterWorkspace(result.session, 0, {
        skipPersist: false,
        initialTab: validTab
      });
      return;
    }

    // Only show login screen after auth restoration completes with no saved session
    showAuthScreenFallback();
  } catch (err) {
    clearLocalSession();
    showAuthScreenFallback();
  } finally {
    clearTimeout(hardTimeoutId);
    setAuthLoading(false);
  }
}

function setWorkspaceTab(tab) {
  activeTab = tab;
  if (session) safeStorage.set("sheetkeep_active_tab", tab);
  const isNotes = tab === "notes";
  const isTrash = tab === "trash";
  const isProfile = tab === "profile";

  document.getElementById("notes-workspace-view").classList.toggle("hidden", isProfile);
  document.getElementById("profile-view").classList.toggle("hidden", !isProfile);

  // Swap contextual search placeholder & primary header CTA (Empty Bin on Recycle Bin, + New Note otherwise)
  const searchPlaceholder = isTrash
    ? "Search deleted notes..."
    : isProfile
      ? "Search profile & settings..."
      : "Search notes, titles, or categories...";
  const deskSearch = document.getElementById("search-input");
  const mobSearch = document.getElementById("mobile-search-input");
  if (deskSearch) deskSearch.placeholder = searchPlaceholder;
  if (mobSearch) mobSearch.placeholder = searchPlaceholder;

  if (isTrash || isProfile) {
    setComposerExpanded(false);
  }

  const headerNewBtn = document.getElementById("header-new-note-btn");
  const headerEmptyBtn = document.getElementById("header-empty-bin-btn");
  if (headerNewBtn) {
    headerNewBtn.classList.toggle("hidden", isTrash);
    headerNewBtn.classList.toggle("inline-flex", !isTrash);
  }
  if (headerEmptyBtn) {
    headerEmptyBtn.classList.toggle("sm:inline-flex", isTrash);
  }

  const deskActive = "bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] text-white shadow-md shadow-indigo-500/20";
  const deskIdle = "text-slate-300 hover:bg-white/[0.05] hover:text-white";
  document.getElementById("desk-nav-notes").className = "w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all whitespace-nowrap min-h-[42px] " + (isNotes ? deskActive : deskIdle);
  document.getElementById("desk-nav-trash").className = "w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all whitespace-nowrap min-h-[42px] " + (isTrash ? deskActive : deskIdle);
  document.getElementById("desk-nav-profile").className = "w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all whitespace-nowrap min-h-[42px] " + (isProfile ? deskActive : deskIdle);

  document.getElementById("mob-nav-notes").className = "flex flex-col items-center justify-center h-full gap-0.5 text-[11px] font-semibold " + (isNotes ? "text-indigo-400" : "text-slate-400");
  document.getElementById("mob-nav-trash").className = "flex flex-col items-center justify-center h-full gap-0.5 text-[11px] font-semibold " + (isTrash ? "text-indigo-400" : "text-slate-400");
  document.getElementById("mob-nav-profile").className = "flex flex-col items-center justify-center h-full gap-0.5 text-[11px] font-semibold " + (isProfile ? "text-indigo-400" : "text-slate-400");

  renderWorkspace();
}

function enterWorkspace(authData, purgedCount, options) {
  const opts = options || {};
  session = Object.assign({}, authData);
  const startTab = opts.initialTab === "trash" || opts.initialTab === "profile" ? opts.initialTab : "notes";
  activeTab = startTab;
  selectedCategory = "All";
  syncSearchInputs("");

  if (authData && (authData.theme === "light" || authData.theme === "dark")) {
    applyTheme(authData.theme);
  }
  const sessionToPersist = Object.assign({}, session, { theme: currentTheme });
  persistLocalSession(sessionToPersist);
  if (!opts.skipPersist) {
    persistSessionCookie(sessionToPersist);
  }

  document.getElementById("brand-badge-loggedout").classList.add("hidden");
  document.getElementById("brand-badge-signedin").classList.remove("hidden");
  document.getElementById("header-loggedout-pill").classList.add("hidden");
  document.getElementById("header-search-wrap").classList.add("lg:flex");
  document.getElementById("header-signedin-actions").classList.remove("hidden");
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("app-screen").classList.remove("hidden");
  document.getElementById("mobile-bottom-nav").classList.remove("hidden");
  setAuthLoading(false);
  if (pwaController) pwaController.syncVisibility(true);

  syncProfileIdentityUI();
  setProfileEditMode(false);

  notes = loadCache();
  setWorkspaceTab(startTab);
  setSyncStatus(
    navigator.onLine === false
      ? "Offline — showing cached notes"
      : notes.length > 0
        ? "Loaded from cache · Syncing..."
        : "Syncing with Google Sheets..."
  );

  if (purgedCount && purgedCount > 0) {
    notify("info", "Recycle Bin Cleaned", "Auto-cleaned " + purgedCount + " note(s) older than 30 days from Recycle Bin.");
  }
  if (navigator.onLine !== false) {
    syncFromSheets(notes.length > 0, false);
  }
}

async function logoutUser(options) {
  // Accept either boolean silentToast or { explicit, silentToast }
  const opts =
    typeof options === "boolean"
      ? { explicit: true, silentToast: options }
      : (options && typeof options === "object" && !(options instanceof Event))
        ? options
        : { explicit: true, silentToast: false };

  if (reorderTimer) { clearTimeout(reorderTimer); reorderTimer = null; }
  const prevSession = session;
  session = null;
  notes = [];
  safeStorage.remove("sheetkeep_active_tab");

  // Only clear persistent localStorage & server session cookie on explicit Logout
  if (opts.explicit !== false) {
    clearLocalSession();
    clearSessionCookie();
  }
  if (prevSession) {
    apiPost({ action: "logout", userId: prevSession.userId, sessionToken: prevSession.sessionToken }).catch(() => {});
  }
  closeEditModal();
  closeEmptyBinModal();
  closeChangePassModal();
  setProfileEditMode(false);

  document.getElementById("brand-badge-loggedout").classList.remove("hidden");
  document.getElementById("brand-badge-signedin").classList.add("hidden");
  document.getElementById("header-loggedout-pill").classList.remove("hidden");
  document.getElementById("header-search-wrap").classList.remove("lg:flex");
  document.getElementById("header-signedin-actions").classList.add("hidden");
  document.getElementById("header-empty-bin-btn").classList.remove("sm:inline-flex");
  const headerNewBtn = document.getElementById("header-new-note-btn");
  if (headerNewBtn) {
    headerNewBtn.classList.remove("hidden");
    headerNewBtn.classList.add("inline-flex");
  }
  setComposerExpanded(false);
  document.getElementById("mobile-search-bar").classList.add("hidden");
  document.getElementById("app-screen").classList.add("hidden");
  document.getElementById("mobile-bottom-nav").classList.add("hidden");
  document.getElementById("auth-screen").classList.remove("hidden");
  setAuthLoading(false);
  if (pwaController) pwaController.syncVisibility(false);
  switchAuthTab("login");
  if (!opts.silentToast) {
    notify("info", "Signed Out", "Session ended safely.");
  }
}

async function syncFromSheets(silent, notifyOnSuccess) {
  if (!session) return;
  const spinA = document.getElementById("manual-sync-icon");
  const spinB = document.getElementById("profile-sync-icon");
  if (!silent) {
    if (spinA) spinA.classList.add("animate-spin");
    if (spinB) spinB.classList.add("animate-spin");
  }
  try {
    const res = await apiGet({
      action: "fetch",
      userId: session.userId,
      sessionToken: session.sessionToken
    });
    if (res.success && Array.isArray(res.data)) {
      notes = mergeWithPinOverrides(res.data);
      saveCache();
      if (res.theme === "light" || res.theme === "dark") {
        if (res.theme !== currentTheme) {
          applyTheme(res.theme);
          const updatedSession = Object.assign({}, session, { theme: res.theme });
          session = updatedSession;
          persistLocalSession(updatedSession);
          persistSessionCookie(updatedSession);
        }
      }
      const nowStr = formatIST(new Date());
      setSyncStatus("Synced " + nowStr + " IST");
      renderWorkspace();
      if (res.purgedCount && res.purgedCount > 0) {
        notify("info", "Recycle Bin Cleaned", "Recycle Bin cleaned: " + res.purgedCount + " expired note(s) permanently removed.");
      } else if (notifyOnSuccess) {
        notify("success", "Workspace Synced", "Notes synced at " + nowStr + " IST.");
      }
    } else if (res && res.success === false && String(res.message || "").toLowerCase().includes("unauthorized")) {
      // Keep the user's local session active until they explicitly click Sign Out
      setSyncStatus("Sync paused — sign out & sign in to refresh cloud token");
      if (!silent) {
        notify("info", "Cloud Sync Paused", "Your cloud token changed on another device. Cached notes remain available until you sign out.");
      }
    } else {
      setSyncStatus((res && res.message) || "Offline — showing cached notes");
      if (!silent) notify("error", "Sync Unavailable", (res && res.message) || "Could not sync notes.");
    }
  } catch (e) {
    setSyncStatus("Offline — showing cached notes");
    if (!silent) notify("error", "Sync Unavailable", "Offline — showing cached notes.");
  } finally {
    if (spinA) spinA.classList.remove("animate-spin");
    if (spinB) spinB.classList.remove("animate-spin");
  }
}

function renderSidebarCategories(categories, isTrash) {
  const list = document.getElementById("sidebar-category-list");
  if (!list) return;
  list.textContent = "";

  const displayCats = categories.length > 1 ? categories : ["All", "General"];
  displayCats.forEach((cat, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    const isActive = !isTrash && selectedCategory === cat;
    btn.className =
      "w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap " +
      (isActive
        ? "bg-white/[0.08] text-white font-semibold"
        : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200");

    const dot = document.createElement("span");
    dot.setAttribute("aria-hidden", "true");
    dot.className = "h-2 w-2 rounded-full shrink-0";
    dot.style.backgroundColor = cat === "All" ? "#94A3B8" : getCategoryDotColor(cat, idx);

    const lbl = document.createElement("span");
    lbl.className = "truncate";
    lbl.textContent = cat === "All" ? "All Categories" : cat;

    btn.appendChild(dot);
    btn.appendChild(lbl);
    btn.addEventListener("click", () => {
      selectedCategory = cat;
      if (activeTab !== "notes") {
        setWorkspaceTab("notes");
      } else {
        renderWorkspace();
      }
    });
    list.appendChild(btn);
  });
}

function renderWorkspace() {
  const rawActive = notes.filter((n) => n.Status === "Active");
  const activeList =
    window.SheetKeepUtils && typeof window.SheetKeepUtils.sortActiveNotes === "function"
      ? window.SheetKeepUtils.sortActiveNotes(rawActive)
      : rawActive.sort((a, b) => {
          const ap = isNotePinned(a) ? 1 : 0;
          const bp = isNotePinned(b) ? 1 : 0;
          if (ap !== bp) return bp - ap;
          return Number(a.Sort_Order) - Number(b.Sort_Order);
        });
  const trashedList = notes.filter((n) => n.Status === "Trashed");
  const catSet = new Set();
  activeList.forEach((n) => { if (n.Category && n.Category !== "N/A") catSet.add(n.Category); });
  const categories = ["All"].concat(Array.from(catSet).sort());
  if (!categories.includes(selectedCategory)) selectedCategory = "All";

  document.getElementById("desk-active-count").textContent = String(activeList.length);
  document.getElementById("desk-trash-count").textContent = String(trashedList.length);
  document.getElementById("mob-active-count").textContent = String(activeList.length);
  document.getElementById("mob-trash-count").textContent = String(trashedList.length);
  document.getElementById("profile-active-count").textContent = String(activeList.length);
  document.getElementById("profile-trash-count").textContent = String(trashedList.length);
  document.getElementById("profile-cat-count").textContent = String(catSet.size);

  // Real computed local workspace storage metrics for Profile KPI card
  const utils = window.SheetKeepUtils;
  const noteBytes = utils ? utils.computeNotesByteSize(notes) : JSON.stringify(notes).length;
  const storageText = utils ? utils.formatStorageBytes(noteBytes) : noteBytes + " B";
  const storagePct = utils ? utils.computeStoragePercent(noteBytes) : 2;
  const storageUsedEl = document.getElementById("profile-storage-used");
  const storageBarEl = document.getElementById("profile-storage-bar");
  if (storageUsedEl) storageUsedEl.textContent = storageText;
  if (storageBarEl) storageBarEl.style.width = storagePct + "%";

  // Update Recycle Bin banner counts & Empty Bin button disabled state
  const trashCount = trashedList.length;
  const binCountEl = document.getElementById("bin-banner-title-count");
  const bannerEmptyLabel = document.getElementById("banner-empty-bin-label");
  const bannerEmptyBtn = document.getElementById("banner-empty-bin-btn");
  const headerEmptyBtn = document.getElementById("header-empty-bin-btn");
  if (binCountEl) binCountEl.textContent = "(" + trashCount + ")";
  if (bannerEmptyLabel) {
    bannerEmptyLabel.textContent = "Empty Bin (" + trashCount + (trashCount === 1 ? " item)" : " items)");
  }
  if (bannerEmptyBtn) bannerEmptyBtn.disabled = trashCount === 0;
  if (headerEmptyBtn) headerEmptyBtn.disabled = trashCount === 0;

  const isTrash = activeTab === "trash";
  renderSidebarCategories(categories, isTrash);

  if (activeTab === "profile") return;

  const binBanner = document.getElementById("recycle-bin-banner");
  if (binBanner) binBanner.classList.toggle("hidden", !isTrash);

  const contextBar = document.getElementById("workspace-context-bar");
  const resetCatBtn = document.getElementById("reset-category-btn");
  const showContext = !isTrash && selectedCategory !== "All";
  contextBar.classList.toggle("hidden", !showContext);
  if (showContext) {
    document.getElementById("workspace-heading").textContent = selectedCategory;
    document.getElementById("workspace-subheading").textContent = "Showing active notes in " + selectedCategory;
    resetCatBtn.classList.toggle("hidden", selectedCategory === "All");
  }

  const composerForm = document.getElementById("composer-form");
  if (composerForm) {
    if (isTrash) {
      composerForm.classList.add("hidden");
      composerForm.classList.remove("lg:block");
    } else {
      composerForm.classList.add("lg:block");
      composerForm.classList.toggle("hidden", !isComposerExpanded);
    }
  }

  // Mobile/Tablet Category Filter Chips
  const catWrap = document.getElementById("category-filters");
  catWrap.textContent = "";
  if (!isTrash && categories.length > 1) {
    catWrap.classList.remove("hidden");
    categories.forEach((cat) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const active = selectedCategory === cat;
      btn.textContent = cat;
      btn.className = "rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] " +
        (active ? "bg-gradient-to-r from-[#5E5CE6] to-[#7C5CFF] text-white" : "bg-[#151B2B] border border-white/[0.08] text-slate-300 hover:text-white");
      btn.addEventListener("click", () => { selectedCategory = cat; renderWorkspace(); });
      catWrap.appendChild(btn);
    });
  } else {
    catWrap.classList.add("hidden");
  }

  const query = getSearchQuery();
  const source = isTrash ? trashedList : activeList;
  const visible = source.filter((n) => {
    if (!isTrash && selectedCategory !== "All" && n.Category !== selectedCategory) return false;
    if (!query) return true;
    return (String(n.Title) + " " + String(n.Content) + " " + String(n.Category)).toLowerCase().includes(query);
  });

  const grid = document.getElementById("notes-grid");
  const emptyBox = document.getElementById("empty-state");
  grid.textContent = "";

  if (visible.length === 0) {
    emptyBox.classList.remove("hidden");
    document.getElementById("empty-state-title").textContent = query
      ? 'No notes match "' + query + '"'
      : isTrash ? "Recycle Bin is empty" : "No notes yet";
    document.getElementById("empty-state-desc").textContent = query
      ? "Try another keyword or clear your search filter."
      : isTrash
        ? "Deleted notes appear here for 30 days before automatic permanent removal."
        : "Use the composer above to capture your first note.";
  } else {
    emptyBox.classList.add("hidden");
    visible.forEach((note) => {
      const col = getColorTheme(getColorObj(note.Color));
      const pinned = !isTrash && isNotePinned(note);
      const card = document.createElement("article");
      card.dataset.noteId = note.Note_ID;
      card.dataset.pinned = pinned ? "true" : "false";
      card.style.backgroundColor = col.bg;
      card.style.backgroundImage = col.surface;
      card.style.backgroundRepeat = "no-repeat";
      card.style.borderColor = pinned && note.Color === "white" ? "rgba(245,158,11,0.45)" : col.border;
      card.className = "note-card rounded-2xl border flex flex-col justify-between " +
        (pinned ? "ring-1 ring-amber-400/25 " : "") +
        (isLightMode() ? "shadow-sm shadow-slate-900/5" : "shadow-lg shadow-black/25");

      // Luminous colored top accent strip matching the reference bento cards
      const topBar = document.createElement("div");
      topBar.setAttribute("aria-hidden", "true");
      topBar.className = "h-[3px] w-full shrink-0";
      topBar.style.backgroundColor = pinned && note.Color === "white" ? "#F59E0B" : col.accent;
      card.appendChild(topBar);

      const inner = document.createElement("div");
      inner.className = "p-3.5 sm:p-4 flex flex-col justify-between flex-1 gap-3";

      const top = document.createElement("div");

      if (isTrash) {
        const deletedKicker = document.createElement("span");
        deletedKicker.className = "block text-[11px] font-medium text-slate-400 mb-1";
        deletedKicker.textContent = "Deleted";
        top.appendChild(deletedKicker);
      } else if (pinned) {
        const pinnedKicker = document.createElement("span");
        pinnedKicker.className = "pinned-kicker inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-amber-300 mb-1";
        pinnedKicker.innerHTML = '<svg class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg><span>Pinned</span>';
        top.appendChild(pinnedKicker);
      }

      const titleRow = document.createElement("div");
      titleRow.className = "flex items-start justify-between gap-1.5";

      const titleEl = document.createElement("h3");
      titleEl.className = "font-display text-[13px] sm:text-[15px] font-bold text-white break-words leading-snug min-w-0 flex-1";
      titleEl.textContent = note.Title || "Untitled Note";
      titleRow.appendChild(titleEl);

      if (!isTrash) {
        const headerControls = document.createElement("div");
        headerControls.className = "flex items-center gap-0 sm:gap-0.5 shrink-0 -mr-1 -mt-0.5";

        const pinBtn = document.createElement("button");
        pinBtn.type = "button";
        pinBtn.setAttribute("aria-pressed", String(pinned));
        pinBtn.setAttribute("aria-label", (pinned ? "Unpin " : "Pin ") + (note.Title || "note") + (pinned ? " from top" : " to top"));
        pinBtn.title = pinned ? "Unpin note" : "Pin to top";
        pinBtn.className = "rounded-lg p-1 sm:p-1.5 transition-colors " +
          (pinned
            ? "pin-btn-active text-amber-300 bg-amber-500/15 hover:bg-amber-500/25"
            : "text-slate-400 hover:bg-white/10 hover:text-amber-300");
        pinBtn.innerHTML = '<svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="' + (pinned ? "currentColor" : "none") + '" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>';
        pinBtn.addEventListener("click", () => togglePinNote(note.Note_ID));
        headerControls.appendChild(pinBtn);

        if (!query && selectedCategory === "All" && visible.length > 1) {
          const handle = document.createElement("span");
          handle.className = "drag-handle cursor-grab text-slate-500 hover:text-slate-200 select-none px-0.5 sm:px-1 text-xs shrink-0";
          handle.title = "Drag to reorder";
          handle.textContent = "⋮⋮";
          headerControls.appendChild(handle);
        }

        titleRow.appendChild(headerControls);
      }

      top.appendChild(titleRow);

      if (note.Content) {
        const bodyEl = document.createElement("p");
        bodyEl.className = "mt-2 text-xs sm:text-[13px] text-slate-300/90 whitespace-pre-wrap break-words leading-relaxed";
        bodyEl.textContent = note.Content;
        top.appendChild(bodyEl);
      }

      if (!isTrash) {
        // Active note clean footer: category + timestamp + Edit/Trash icon buttons
        const foot = document.createElement("div");
        foot.className = "pt-2.5 border-t border-white/[0.07] flex items-center justify-between gap-2";

        const metaWrap = document.createElement("div");
        metaWrap.className = "min-w-0 flex flex-col gap-0.5";

        const catEl = document.createElement("span");
        catEl.className = "text-[11px] font-medium truncate";
        catEl.style.color = col.badgeText;
        catEl.textContent = note.Category || "General";

        const rawTime = String(note.Updated_At || "");
        const shortDate = rawTime.split(" ")[0] || rawTime;
        const timeEl = document.createElement("span");
        timeEl.className = "font-mono tabular-nums text-[10px] text-slate-500 truncate";
        const deskTime = document.createElement("span");
        deskTime.className = "hidden sm:inline";
        deskTime.textContent = rawTime;
        const mobTime = document.createElement("span");
        mobTime.className = "sm:hidden";
        mobTime.textContent = shortDate;
        timeEl.appendChild(deskTime);
        timeEl.appendChild(mobTime);

        metaWrap.appendChild(catEl);
        metaWrap.appendChild(timeEl);

        const actions = document.createElement("div");
        actions.className = "flex items-center gap-0.5 shrink-0";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.setAttribute("aria-label", "Edit " + (note.Title || "note"));
        editBtn.title = "Edit";
        editBtn.className = "rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors";
        editBtn.innerHTML = '<svg class="h-3.5 w-3.5 sm:h-4 sm:w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
        editBtn.addEventListener("click", () => openEditModal(note));

        const trashBtn = document.createElement("button");
        trashBtn.type = "button";
        trashBtn.setAttribute("aria-label", "Move " + (note.Title || "note") + " to Recycle Bin");
        trashBtn.title = "Move to Recycle Bin";
        trashBtn.className = "rounded-lg p-1.5 text-slate-400 hover:bg-red-500/20 hover:text-red-300 transition-colors";
        trashBtn.innerHTML = '<svg class="h-3.5 w-3.5 sm:h-4 sm:w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>';
        trashBtn.addEventListener("click", () => trashNote(note.Note_ID));

        actions.appendChild(editBtn);
        actions.appendChild(trashBtn);
        foot.appendChild(metaWrap);
        foot.appendChild(actions);
        inner.appendChild(top);
        inner.appendChild(foot);
      } else {
        // Recycle Bin card footer matching mockup: category tag + dual Restore & Delete Forever buttons
        const trashFoot = document.createElement("div");
        trashFoot.className = "space-y-2.5";

        const metaRow = document.createElement("div");
        metaRow.className = "flex items-center justify-between gap-2";

        const catTag = document.createElement("span");
        catTag.className = "inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold truncate max-w-[140px]";
        catTag.style.backgroundColor = col.badgeBg;
        catTag.style.color = col.badgeText;
        catTag.textContent = note.Category || "General";
        metaRow.appendChild(catTag);

        const trashedDate = String(note.Trashed_At || "").split(" ")[0];
        if (trashedDate && trashedDate !== "N/A") {
          const dateSpan = document.createElement("span");
          dateSpan.className = "hidden sm:inline font-mono tabular-nums text-[10px] text-slate-500 shrink-0";
          dateSpan.textContent = trashedDate;
          metaRow.appendChild(dateSpan);
        }

        const btnRow = document.createElement("div");
        btnRow.className = "grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2 pt-2.5 border-t border-white/[0.07]";

        const restoreBtn = document.createElement("button");
        restoreBtn.type = "button";
        restoreBtn.setAttribute("aria-label", "Restore " + (note.Title || "note"));
        restoreBtn.className = "inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-400/25 bg-sky-500/15 px-2.5 py-2 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/25 transition-colors whitespace-nowrap min-h-[34px]";
        restoreBtn.innerHTML = '<svg class="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg><span>Restore</span>';
        restoreBtn.addEventListener("click", () => restoreNote(note.Note_ID));

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.setAttribute("aria-label", "Delete forever " + (note.Title || "note"));
        delBtn.className = "inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-400/25 bg-red-500/15 px-2.5 py-2 text-[11px] font-semibold text-red-300 hover:bg-red-500/25 transition-colors whitespace-nowrap min-h-[34px]";
        delBtn.innerHTML = '<svg class="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg><span>Delete Forever</span>';
        delBtn.addEventListener("click", () => deleteForever(note.Note_ID));

        btnRow.appendChild(restoreBtn);
        btnRow.appendChild(delBtn);

        trashFoot.appendChild(metaRow);
        trashFoot.appendChild(btnRow);
        inner.appendChild(top);
        inner.appendChild(trashFoot);
      }

      card.appendChild(inner);
      grid.appendChild(card);
    });
  }

  setupSortable(!isTrash && !query && selectedCategory === "All" && visible.length > 1);
}

function setupSortable(enabled) {
  if (sortableInstance) { sortableInstance.destroy(); sortableInstance = null; }
  if (!enabled || !session) return;
  const grid = document.getElementById("notes-grid");
  sortableInstance = new Sortable(grid, {
    animation: 160,
    handle: ".drag-handle",
    ghostClass: "sortable-ghost",
    chosenClass: "sortable-chosen",
    onMove(evt) {
      if (evt && evt.dragged && evt.related) {
        return evt.dragged.dataset.pinned === evt.related.dataset.pinned;
      }
      return true;
    },
    onEnd() {
      const orderedIds = Array.from(grid.children).map((el) => el.dataset.noteId).filter(Boolean);
      const orderMap = new Map(orderedIds.map((id, i) => [id, i]));
      notes.forEach((n) => { if (orderMap.has(n.Note_ID)) n.Sort_Order = orderMap.get(n.Note_ID); });
      saveCache();
      setSyncStatus("Reordered · Saving to Sheets in 2s...");
      clearTimeout(reorderTimer);
      reorderTimer = setTimeout(async () => {
        if (!session) return;
        try {
          const res = await apiPost({
            action: "reorder",
            userId: session.userId,
            sessionToken: session.sessionToken,
            orderedIds: orderedIds.join(",")
          });
          if (res.success) {
            setSyncStatus("Order synced " + formatIST(new Date()) + " IST");
            notify("success", "Order Saved", "Note order synced.");
          } else {
            setSyncStatus(res.message || "Reorder sync failed");
            notify("error", "Reorder Failed", res.message || "Reorder sync failed.");
          }
        } catch (e) {
          notify("error", "Reorder Failed", "Network error while saving note order.");
        }
      }, 2000);
    }
  });
}

async function togglePinNote(noteId) {
  if (!session || !noteId) return;
  const target = notes.find((n) => n.Note_ID === noteId && n.Status === "Active");
  if (!target) return;
  const nextPinned = !isNotePinned(target);
  const istNow = formatIST(new Date());

  notes = notes.map((n) =>
    n.Note_ID === noteId
      ? Object.assign({}, n, { Pinned: nextPinned, Updated_At: istNow })
      : n
  );
  setPinOverride(noteId, nextPinned);
  saveCache();
  renderWorkspace();
  notify(
    "success",
    nextPinned ? "Pinned to Top" : "Unpinned",
    nextPinned ? "Critical note pinned to top of grid." : "Note returned to regular order.",
    2600
  );

  if (navigator.onLine === false) return;
  try {
    const res = await apiPost({
      action: "pin",
      userId: session.userId,
      sessionToken: session.sessionToken,
      noteId,
      pinned: String(nextPinned)
    });
    if (res && res.success) {
      clearPinOverride(noteId);
      setSyncStatus((nextPinned ? "Pinned " : "Unpinned ") + istNow + " IST");
    } else if (res && String(res.message || "").toLowerCase().includes("unsupported")) {
      setSyncStatus("Pinned locally · Redeploy Code.gs for cloud pin sync");
    }
  } catch (e) {
    // Keep optimistic local pin state
  }
}

function openEditModal(note) {
  document.getElementById("edit-id").value = note.Note_ID;
  document.getElementById("edit-title").value = note.Title;
  document.getElementById("edit-category").value = note.Category || "General";
  document.getElementById("edit-content").value = note.Content || "";
  editColor = note.Color || "white";
  editPinned = isNotePinned(note);
  syncPinToggleButton("edit-pin-btn", "edit-pin-label", editPinned);
  const pickEditColor = (k) => {
    editColor = k;
    renderColorPicker("edit-colors", editColor, pickEditColor);
    applyEditSurface();
  };
  renderColorPicker("edit-colors", editColor, pickEditColor);
  applyEditSurface();
  document.getElementById("edit-modal").classList.remove("hidden");
}

async function trashNote(noteId) {
  const istNow = formatIST(new Date());
  clearPinOverride(noteId);
  notes = notes.map((n) => n.Note_ID === noteId ? Object.assign({}, n, { Status: "Trashed", Pinned: false, Trashed_At: istNow, Updated_At: istNow }) : n);
  saveCache(); renderWorkspace();
  try {
    const res = await apiPost({ action: "trash", userId: session.userId, sessionToken: session.sessionToken, noteId });
    if (res.success) notify("info", "Moved to Recycle Bin", "Moved to Recycle Bin (auto-deletes in 30 days).");
    else { notify("error", "Trash Failed", res.message || "Failed to move note to Recycle Bin."); syncFromSheets(true, false); }
  } catch (e) {
    notify("error", "Trash Failed", "Network error."); syncFromSheets(true, false);
  }
}

async function restoreNote(noteId) {
  const istNow = formatIST(new Date());
  notes = notes.map((n) => n.Note_ID === noteId ? Object.assign({}, n, { Status: "Active", Trashed_At: "N/A", Updated_At: istNow }) : n);
  saveCache(); renderWorkspace();
  try {
    const res = await apiPost({ action: "restore", userId: session.userId, sessionToken: session.sessionToken, noteId });
    if (res.success) notify("success", "Note Restored", "Note restored to Active Notes.");
    else { notify("error", "Restore Failed", res.message || "Could not restore note."); syncFromSheets(true, false); }
  } catch (e) {
    notify("error", "Restore Failed", "Network error."); syncFromSheets(true, false);
  }
}

async function deleteForever(noteId) {
  notes = notes.filter((n) => n.Note_ID !== noteId);
  saveCache(); renderWorkspace();
  try {
    const res = await apiPost({ action: "delete", userId: session.userId, sessionToken: session.sessionToken, noteId });
    if (res.success) notify("info", "Deleted Permanently", "Note deleted permanently.");
    else { notify("error", "Delete Failed", res.message || "Failed to delete note."); syncFromSheets(true, false); }
  } catch (e) {
    notify("error", "Delete Failed", "Network error."); syncFromSheets(true, false);
  }
}

async function emptyRecycleBin() {
  if (!session) return;
  const trashed = notes.filter((n) => n.Status === "Trashed");
  if (trashed.length === 0) {
    closeEmptyBinModal();
    return;
  }
  const ids = trashed.map((n) => n.Note_ID);
  notes = notes.filter((n) => n.Status !== "Trashed");
  saveCache();
  closeEmptyBinModal();
  renderWorkspace();
  notify("info", "Recycle Bin Emptied", "Permanently removed " + ids.length + (ids.length === 1 ? " note." : " notes."));

  const results = await Promise.allSettled(
    ids.map((noteId) =>
      apiPost({ action: "delete", userId: session.userId, sessionToken: session.sessionToken, noteId })
    )
  );
  const failed = results.filter((r) => r.status === "rejected" || (r.value && !r.value.success));
  if (failed.length > 0) {
    setSyncStatus("Some deletions pending sync");
  } else {
    setSyncStatus("Synced " + formatIST(new Date()) + " IST");
  }
}

// =========================================================================
// EVENT LISTENERS
// =========================================================================
document.getElementById("tab-login").addEventListener("click", () => switchAuthTab("login"));
document.getElementById("tab-signup").addEventListener("click", () => switchAuthTab("signup"));
document.getElementById("open-forgot-btn").addEventListener("click", () => switchAuthTab("forgot"));
document.getElementById("back-to-login-btn").addEventListener("click", () => switchAuthTab("login"));

document.getElementById("toggle-password-btn").addEventListener("click", () => {
  const inp = document.getElementById("login-password");
  const show = inp.type === "password";
  inp.type = show ? "text" : "password";
  document.getElementById("toggle-password-btn").setAttribute("aria-label", show ? "Hide password" : "Show password");
});

["signup-pin", "forgot-pin", "change-pass-pin"].forEach((id) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener("input", (e) => {
    e.target.value = e.target.value.replace(/\D/g, "").slice(0, 4);
  });
});

document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;
  if (!email || !password) {
    notify("error", "Sign In Error", "Enter both your email/username and password.");
    return;
  }
  const btn = document.getElementById("login-submit-btn");
  const lbl = document.getElementById("login-submit-label");
  btn.disabled = true; lbl.textContent = "Signing in...";
  try {
    const res = await apiPost({ action: "login", email, password });
    if (res.success && res.data) {
      notify("success", "Welcome Back", "Signed in as " + res.data.fullName + ".");
      enterWorkspace(res.data, res.purgedCount);
    } else {
      notify("error", "Sign In Failed", res.message || "Unable to sign in. Please check your credentials.");
    }
  } catch (err) {
    notify("error", "Connection Error", "Could not reach Google Sheets backend.");
  } finally {
    btn.disabled = false; lbl.textContent = "Sign In";
  }
});

document.getElementById("signup-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fullName = document.getElementById("signup-name").value.trim();
  const email = document.getElementById("signup-email").value.trim();
  const password = document.getElementById("signup-password").value;
  const pin = document.getElementById("signup-pin").value.trim();
  if (fullName.length < 2) return notify("error", "Sign Up Error", "Full name must be at least 2 characters.");
  if (email.length < 3) return notify("error", "Sign Up Error", "Enter a valid email address or username.");
  if (password.length < 6) return notify("error", "Sign Up Error", "Password must be at least 6 characters.");
  if (!/^\d{4}$/.test(pin)) return notify("error", "Sign Up Error", "Security PIN must be exactly 4 numeric digits.");

  const btn = document.getElementById("signup-submit-btn");
  const lbl = document.getElementById("signup-submit-label");
  btn.disabled = true; lbl.textContent = "Creating account...";
  try {
    const res = await apiPost({ action: "signup", fullName, email, password, pin, theme: currentTheme });
    if (res.success && res.data) {
      notify("success", "Account Created", "Welcome to SheetKeep, " + res.data.fullName + ".");
      enterWorkspace(res.data, 0);
    } else {
      notify("error", "Sign Up Failed", res.message || "Could not create account.");
    }
  } catch (err) {
    notify("error", "Connection Error", "Could not reach Google Sheets backend.");
  } finally {
    btn.disabled = false; lbl.textContent = "Create Account";
  }
});

document.getElementById("forgot-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("forgot-email").value.trim();
  const pin = document.getElementById("forgot-pin").value.trim();
  const newPassword = document.getElementById("forgot-newpass").value;
  if (!email) return notify("error", "Reset Error", "Enter your registered email or username.");
  if (!/^\d{4}$/.test(pin)) return notify("error", "Reset Error", "Enter your 4-digit numeric Security PIN.");
  if (newPassword.length < 6) return notify("error", "Reset Error", "New password must be at least 6 characters.");

  const btn = document.getElementById("forgot-submit-btn");
  const lbl = document.getElementById("forgot-submit-label");
  btn.disabled = true; lbl.textContent = "Verifying PIN...";
  try {
    const res = await apiPost({ action: "reset_password", email, pin, newPassword });
    if (res.success) {
      notify("success", "Password Updated", res.message || "Password updated. Sign in with your new password.");
      document.getElementById("login-email").value = email;
      document.getElementById("login-password").value = "";
      document.getElementById("forgot-pin").value = "";
      document.getElementById("forgot-newpass").value = "";
      switchAuthTab("login");
    } else {
      notify("error", "Verification Failed", res.message || "Could not verify your Security PIN.");
    }
  } catch (err) {
    notify("error", "Connection Error", "Could not reach Google Sheets backend.");
  } finally {
    btn.disabled = false; lbl.textContent = "Verify PIN & Update Password";
  }
});

document.getElementById("header-logout-btn").addEventListener("click", () => logoutUser({ explicit: true }));
document.getElementById("profile-logout-btn").addEventListener("click", () => logoutUser({ explicit: true }));

document.getElementById("desk-nav-notes").addEventListener("click", () => setWorkspaceTab("notes"));
document.getElementById("desk-nav-trash").addEventListener("click", () => setWorkspaceTab("trash"));
document.getElementById("desk-nav-profile").addEventListener("click", () => setWorkspaceTab("profile"));
document.getElementById("sidebar-profile-card").addEventListener("click", () => setWorkspaceTab("profile"));
document.getElementById("mobile-header-avatar").addEventListener("click", () => setWorkspaceTab("profile"));
document.getElementById("mob-nav-notes").addEventListener("click", () => setWorkspaceTab("notes"));
document.getElementById("mob-nav-trash").addEventListener("click", () => setWorkspaceTab("trash"));
document.getElementById("mob-nav-profile").addEventListener("click", () => setWorkspaceTab("profile"));

document.getElementById("reset-category-btn").addEventListener("click", () => {
  selectedCategory = "All";
  renderWorkspace();
});

document.getElementById("manual-sync-btn").addEventListener("click", () => syncFromSheets(false, true));
const profileSyncBtn = document.getElementById("profile-sync-btn");
if (profileSyncBtn) profileSyncBtn.addEventListener("click", () => syncFromSheets(false, true));

// Desktop & Mobile Search Wiring + Cmd/Ctrl+K Shortcut
document.getElementById("search-input").addEventListener("input", (e) => {
  syncSearchInputs(e.target.value);
  if (activeTab === "profile" && e.target.value.trim()) {
    setWorkspaceTab("notes");
    return;
  }
  renderWorkspace();
});
document.getElementById("mobile-search-input").addEventListener("input", (e) => {
  syncSearchInputs(e.target.value);
  if (activeTab === "profile" && e.target.value.trim()) {
    setWorkspaceTab("notes");
    return;
  }
  renderWorkspace();
});
document.getElementById("clear-search-btn").addEventListener("click", () => {
  syncSearchInputs("");
  renderWorkspace();
});
document.getElementById("mobile-clear-search-btn").addEventListener("click", () => {
  syncSearchInputs("");
  renderWorkspace();
});
document.getElementById("mobile-search-toggle-btn").addEventListener("click", () => {
  const bar = document.getElementById("mobile-search-bar");
  const isHidden = bar.classList.toggle("hidden");
  if (!isHidden) {
    if (activeTab === "profile") setWorkspaceTab("notes");
    document.getElementById("mobile-search-input").focus();
  }
});

window.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && session) {
    e.preventDefault();
    const desk = document.getElementById("search-input");
    if (desk && desk.offsetParent !== null) {
      desk.focus();
      desk.select();
    } else {
      const bar = document.getElementById("mobile-search-bar");
      bar.classList.remove("hidden");
      document.getElementById("mobile-search-input").focus();
    }
  }
});

// Expandable Composer & Header + New Note Action
function setComposerExpanded(expanded) {
  isComposerExpanded = Boolean(expanded);
  const composerForm = document.getElementById("composer-form");
  const collapsed = document.getElementById("composer-collapsed");
  const expandedBox = document.getElementById("composer-expanded");
  const titleInput = document.getElementById("note-title");
  if (collapsed) collapsed.classList.add("hidden");

  if (isComposerExpanded) {
    if (composerForm && activeTab === "notes") {
      composerForm.classList.remove("hidden");
      composerForm.classList.add("lg:block");
    }
    if (expandedBox) expandedBox.classList.remove("hidden");
    if (titleInput) titleInput.focus();
  } else {
    if (composerForm) {
      composerForm.classList.add("hidden");
      composerForm.classList.toggle("lg:block", activeTab === "notes");
    }
    if (expandedBox) {
      expandedBox.classList.add("hidden");
      expandedBox.classList.add("lg:block");
    }
  }
}

const composerExpandText = document.getElementById("composer-expand-text");
if (composerExpandText) composerExpandText.addEventListener("click", () => setComposerExpanded(true));
const composerExpandBtn = document.getElementById("composer-expand-btn");
if (composerExpandBtn) composerExpandBtn.addEventListener("click", () => setComposerExpanded(true));
const composerCancelBtn = document.getElementById("composer-cancel-btn");
if (composerCancelBtn) composerCancelBtn.addEventListener("click", () => setComposerExpanded(false));
const headerNewNoteBtn = document.getElementById("header-new-note-btn");
if (headerNewNoteBtn) {
  headerNewNoteBtn.addEventListener("click", () => {
    if (activeTab !== "notes") setWorkspaceTab("notes");
    setComposerExpanded(true);
    const formEl = document.getElementById("composer-form");
    if (formEl) formEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
}

const composerPinBtn = document.getElementById("composer-pin-btn");
if (composerPinBtn) {
  composerPinBtn.addEventListener("click", () => {
    selectedPinned = !selectedPinned;
    syncPinToggleButton("composer-pin-btn", "composer-pin-label", selectedPinned);
  });
}

const editPinBtn = document.getElementById("edit-pin-btn");
if (editPinBtn) {
  editPinBtn.addEventListener("click", () => {
    editPinned = !editPinned;
    syncPinToggleButton("edit-pin-btn", "edit-pin-label", editPinned);
  });
}

document.getElementById("composer-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = document.getElementById("note-title").value.trim();
  const category = document.getElementById("note-category").value.trim() || "General";
  const content = document.getElementById("note-content").value.trim();
  const pinOnCreate = selectedPinned;
  if (!title && !content) {
    notify("error", "Empty Note", "Enter a note title or write some content before saving.");
    return;
  }
  const btn = document.getElementById("composer-save-btn");
  btn.disabled = true; btn.textContent = "Saving...";
  try {
    const res = await apiPost({
      action: "add",
      userId: session.userId,
      sessionToken: session.sessionToken,
      title, category, content, color: selectedColor, pinned: String(pinOnCreate)
    });
    if (res.success && res.data) {
      const createdNote = Object.assign({}, res.data, { Pinned: pinOnCreate });
      if (pinOnCreate && typeof res.data.Pinned !== "boolean") {
        setPinOverride(createdNote.Note_ID, true);
      }
      notes.forEach((n) => { if (n.Status === "Active") n.Sort_Order = Number(n.Sort_Order) + 1; });
      notes.unshift(createdNote);
      saveCache();
      setSyncStatus("Saved " + formatIST(new Date()) + " IST");
      notify("success", "Note Saved", pinOnCreate ? "Note saved and pinned to top." : "Note saved.");
      document.getElementById("note-title").value = "";
      document.getElementById("note-content").value = "";
      document.getElementById("note-category").value = "General";
      selectedColor = "white";
      selectedPinned = false;
      syncPinToggleButton("composer-pin-btn", "composer-pin-label", false);
      renderColorPicker("composer-colors", selectedColor, pickComposerColor);
      applyComposerSurface();
      if (window.innerWidth < 1024) setComposerExpanded(false);
      renderWorkspace();
    } else {
      notify("error", "Save Failed", res.message || "Failed to save note.");
    }
  } catch (err) {
    notify("error", "Save Failed", "Network error while saving note.");
  } finally {
    btn.disabled = false; btn.textContent = "Save Note";
  }
});

// Edit Modal
function closeEditModal() {
  document.getElementById("edit-modal").classList.add("hidden");
}
document.getElementById("edit-cancel-btn").addEventListener("click", closeEditModal);
document.getElementById("edit-close-x").addEventListener("click", closeEditModal);
document.getElementById("edit-modal").addEventListener("click", (e) => {
  if (e.target === document.getElementById("edit-modal")) closeEditModal();
});

// Empty Bin Confirmation Modal
function openEmptyBinModal() {
  const count = notes.filter((n) => n.Status === "Trashed").length;
  if (count === 0) return;
  const desc = document.getElementById("empty-bin-modal-desc");
  if (desc) {
    desc.textContent =
      "This will permanently delete " +
      count +
      (count === 1 ? " trashed note" : " trashed notes") +
      " from Google Sheets. This action cannot be undone.";
  }
  document.getElementById("empty-bin-modal").classList.remove("hidden");
}
function closeEmptyBinModal() {
  const modal = document.getElementById("empty-bin-modal");
  if (modal) modal.classList.add("hidden");
}
document.getElementById("header-empty-bin-btn").addEventListener("click", openEmptyBinModal);
document.getElementById("banner-empty-bin-btn").addEventListener("click", openEmptyBinModal);
document.getElementById("empty-bin-cancel-btn").addEventListener("click", closeEmptyBinModal);
document.getElementById("empty-bin-close-x").addEventListener("click", closeEmptyBinModal);
document.getElementById("empty-bin-confirm-btn").addEventListener("click", emptyRecycleBin);
document.getElementById("empty-bin-modal").addEventListener("click", (e) => {
  if (e.target === document.getElementById("empty-bin-modal")) closeEmptyBinModal();
});

// Change Password Modal (Apps Script reset_password via 4-Digit Security PIN)
function openChangePassModal() {
  document.getElementById("change-pass-pin").value = "";
  document.getElementById("change-pass-new").value = "";
  document.getElementById("change-pass-modal").classList.remove("hidden");
  document.getElementById("change-pass-pin").focus();
}
function closeChangePassModal() {
  const modal = document.getElementById("change-pass-modal");
  if (modal) modal.classList.add("hidden");
}
document.getElementById("profile-change-pass-btn").addEventListener("click", openChangePassModal);
document.getElementById("change-pass-cancel-btn").addEventListener("click", closeChangePassModal);
document.getElementById("change-pass-close-x").addEventListener("click", closeChangePassModal);
document.getElementById("change-pass-modal").addEventListener("click", (e) => {
  if (e.target === document.getElementById("change-pass-modal")) closeChangePassModal();
});

document.getElementById("change-pass-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!session) return;
  const pin = document.getElementById("change-pass-pin").value.trim();
  const newPassword = document.getElementById("change-pass-new").value;
  if (!/^\d{4}$/.test(pin)) {
    notify("error", "Invalid PIN", "Enter your 4-digit numeric Security PIN.");
    return;
  }
  if (newPassword.length < 6) {
    notify("error", "Weak Password", "New password must be at least 6 characters.");
    return;
  }
  const btn = document.getElementById("change-pass-submit-btn");
  btn.disabled = true;
  btn.textContent = "Updating...";
  try {
    const res = await apiPost({
      action: "reset_password",
      email: session.email,
      pin,
      newPassword
    });
    if (res.success) {
      closeChangePassModal();
      notify("success", "Password Updated", "Password updated in Google Sheets. Please sign in with your new password.", 5000);
      logoutUser(true);
    } else {
      notify("error", "Verification Failed", res.message || "Incorrect Security PIN.");
    }
  } catch (err) {
    notify("error", "Connection Error", "Could not reach Google Sheets backend.");
  } finally {
    btn.disabled = false;
    btn.textContent = "Update Password";
  }
});

// Profile Inline Editing (Display Name & Local Mobile/Note Tag)
document.getElementById("profile-edit-btn").addEventListener("click", () => {
  if (!session) return;
  setProfileEditMode(!isEditingProfile);
});
document.getElementById("profile-edit-cancel-btn").addEventListener("click", () => {
  syncProfileIdentityUI();
  setProfileEditMode(false);
});
document.getElementById("profile-edit-save-btn").addEventListener("click", () => {
  if (!session) return;
  const newName = document.getElementById("profile-field-name").value.trim();
  const newPhone = document.getElementById("profile-field-phone").value.trim();
  if (newName.length < 2) {
    notify("error", "Invalid Name", "Full name must be at least 2 characters.");
    return;
  }
  saveProfilePrefs(session.userId, { fullName: newName, phone: newPhone });
  session.fullName = newName;
  persistLocalSession(Object.assign({}, session, { theme: currentTheme }));
  persistSessionCookie(Object.assign({}, session, { theme: currentTheme }));
  syncProfileIdentityUI();
  setProfileEditMode(false);
  notify("success", "Profile Updated", "Display preferences saved for this workspace.");
});

// Dark Mode ON (Dark Obsidian) vs Dark Mode OFF (Full White Light Mode)
function applyTheme(mode) {
  const normalized = mode === "light" ? "light" : "dark";
  currentTheme = normalized;
  const isDark = currentTheme === "dark";

  const root = document.documentElement;
  root.classList.toggle("dark", isDark);
  root.classList.toggle("light-mode", !isDark);
  root.dataset.theme = currentTheme;

  const bg = isDark ? "#0B0F17" : "#F8FAFC";
  root.style.setProperty("--bg-canvas", bg);
  const body = document.getElementById("app-body");
  if (body) body.style.backgroundColor = bg;

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute("content", isDark ? "#0B0F17" : "#FFFFFF");

  const btn = document.getElementById("theme-toggle-btn");
  const knob = document.getElementById("theme-toggle-knob");
  const stateLabel = document.getElementById("theme-toggle-state");
  if (btn) {
    btn.setAttribute("aria-checked", String(isDark));
    btn.classList.toggle("bg-indigo-600", isDark);
    btn.classList.toggle("bg-slate-300", !isDark);
    btn.classList.remove("bg-slate-600");
  }
  if (knob) {
    knob.classList.toggle("translate-x-6", isDark);
    knob.classList.toggle("translate-x-1", !isDark);
  }
  if (stateLabel) {
    stateLabel.textContent = isDark ? "On" : "Off";
  }

  safeStorage.set("sheetkeep_theme", currentTheme);

  if (typeof pickComposerColor === "function") {
    renderColorPicker("composer-colors", selectedColor, pickComposerColor);
  }
  applyComposerSurface();
  applyEditSurface();
  if (session) renderWorkspace();
}

async function syncThemeToSheets(themeMode) {
  if (!session) return { synced: false };
  try {
    const res = await apiPost({
      action: "set_theme",
      userId: session.userId,
      sessionToken: session.sessionToken,
      theme: themeMode
    });
    if (res && res.success) {
      setSyncStatus("Theme synced " + formatIST(new Date()) + " IST");
      return { synced: true };
    }
    return { synced: false, message: (res && res.message) || "" };
  } catch (e) {
    return { synced: false, offline: true };
  }
}

document.getElementById("theme-toggle-btn").addEventListener("click", async () => {
  const next = currentTheme === "dark" ? "light" : "dark";
  applyTheme(next);
  if (session) {
    session.theme = next;
    const updatedSession = Object.assign({}, session, { theme: next });
    persistLocalSession(updatedSession);
    persistSessionCookie(updatedSession);
    const res = await syncThemeToSheets(next);
    if (res.synced) {
      notify(
        "success",
        next === "dark" ? "Dark Mode On" : "Light Mode On",
        "Saved to Google Sheets."
      );
    } else if (String(res.message || "").toLowerCase().includes("unsupported")) {
      notify(
        "info",
        next === "dark" ? "Dark Mode On" : "Light Mode On",
        "Saved locally. Redeploy Code.gs to sync theme in Google Sheets."
      );
    } else {
      notify(
        "info",
        next === "dark" ? "Dark Mode On" : "Light Mode On",
        "Saved on this device."
      );
    }
  } else {
    notify(
      "info",
      next === "dark" ? "Dark Mode On" : "Light Mode On",
      next === "dark" ? "Switched to Dark theme." : "Switched to White Light theme."
    );
  }
});

// Export Notes (CSV & JSON)
function triggerFileDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const exportCsvBtn = document.getElementById("export-csv-btn");
if (exportCsvBtn) {
  exportCsvBtn.addEventListener("click", () => {
    if (!notes.length) {
      notify("info", "Nothing to Export", "Create at least one note before exporting.");
      return;
    }
    const csv = window.SheetKeepUtils ? window.SheetKeepUtils.buildNotesCsv(notes) : "";
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload("sheetkeep-notes-" + stamp + ".csv", csv, "text/csv;charset=utf-8;");
    notify("success", "CSV Exported", "Downloaded " + notes.length + " note(s) as CSV.");
  });
}

const exportJsonBtn = document.getElementById("export-json-btn");
if (exportJsonBtn) {
  exportJsonBtn.addEventListener("click", () => {
    if (!notes.length) {
      notify("info", "Nothing to Export", "Create at least one note before exporting.");
      return;
    }
    const json = window.SheetKeepUtils
      ? window.SheetKeepUtils.buildNotesJson(notes, { userId: session ? session.userId : "" })
      : JSON.stringify(notes, null, 2);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload("sheetkeep-notes-" + stamp + ".json", json, "application/json;charset=utf-8;");
    notify("success", "JSON Exported", "Downloaded " + notes.length + " note(s) as JSON.");
  });
}

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeEditModal();
    closeEmptyBinModal();
    closeChangePassModal();
  }
});

document.getElementById("edit-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const noteId = document.getElementById("edit-id").value;
  const title = document.getElementById("edit-title").value.trim();
  const category = document.getElementById("edit-category").value.trim() || "General";
  const content = document.getElementById("edit-content").value.trim();
  const nextPinned = Boolean(editPinned);
  if (!title && !content) {
    notify("error", "Empty Note", "Note must have a title or content.");
    return;
  }
  const istNow = formatIST(new Date());
  setPinOverride(noteId, nextPinned);
  notes = notes.map((n) => n.Note_ID === noteId ? Object.assign({}, n, { Title: title || "Untitled Note", Category: category, Content: content, Color: editColor, Pinned: nextPinned, Updated_At: istNow }) : n);
  saveCache(); renderWorkspace(); closeEditModal();
  try {
    const res = await apiPost({
      action: "edit",
      userId: session.userId,
      sessionToken: session.sessionToken,
      noteId, title: title || "Untitled Note", category, content, color: editColor, pinned: String(nextPinned)
    });
    if (res.success && res.data) {
      if (typeof res.data.Pinned === "boolean") {
        clearPinOverride(noteId);
      }
      const updated = Object.assign({}, res.data, {
        Pinned: typeof res.data.Pinned === "boolean" ? res.data.Pinned : nextPinned
      });
      notes = notes.map((n) => n.Note_ID === noteId ? updated : n);
      saveCache(); renderWorkspace();
      setSyncStatus("Updated " + istNow + " IST");
      notify("success", "Note Updated", "Changes saved.");
    } else {
      notify("error", "Update Failed", res.message || "Could not update note.");
    }
  } catch (err) {
    notify("error", "Update Failed", "Network error while updating note.");
  }
});

// PWA Install Prompt, Offline Banner, Standalone Auto-Hide & Auto-Updating Service Worker
const pwaController = window.SheetKeepPWA
  ? window.SheetKeepPWA.initPWA({
      onNotify: notify,
      isSignedIn: false,
      onOffline: () => {
        if (session) setSyncStatus("Offline — showing cached notes");
      },
      onOnline: () => {
        notify("success", "Back Online", "Connection restored.", 3000);
        if (session) {
          persistSessionCookie(Object.assign({}, session, { theme: currentTheme }));
          syncFromSheets(true, false);
        }
      }
    })
  : null;

// Init
const pickComposerColor = (k) => {
  selectedColor = k;
  renderColorPicker("composer-colors", selectedColor, pickComposerColor);
  applyComposerSurface();
};
applyTheme(safeStorage.get("sheetkeep_theme") || "dark");
startISTClock();
restoreSessionOnLoad();