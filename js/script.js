// =========================================================================
// CONFIGURATION: Live Google Apps Script Web App URL
// =========================================================================
const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzLYgPe-NrhQzLQZQcSdoisHYhmVKQIiO6yLhX2UUJx-G-nEqxYLCxw1Afvu3ETbFL1/exec";

const NOTE_COLORS = [
  { key: "white", label: "White", hex: "#FFFFFF", border: "#E2E8F0" },
  { key: "yellow", label: "Soft Yellow", hex: "#FEF9C3", border: "#FDE047" },
  { key: "mint", label: "Mint Green", hex: "#DCFCE7", border: "#86EFAC" },
  { key: "sky", label: "Sky Blue", hex: "#E0F2FE", border: "#7DD3FC" },
  { key: "lavender", label: "Lavender", hex: "#F3E8FF", border: "#D8B4FE" },
  { key: "peach", label: "Peach", hex: "#FFEDD5", border: "#FDBA74" }
];

// Safe localStorage wrapper with in-memory fallback (Google Sites iframe safe)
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
  const tick = () => {
    const full = formatIST(new Date());
    deskEl.textContent = full;
    mobEl.textContent = full.split(" ").slice(1).join(" ");
  };
  tick();
  setInterval(tick, 1000);
}

// =========================================================================
// TOP-RIGHT FLOATING NOTIFICATION SYSTEM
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
    ? { iconBg: "bg-emerald-50 border border-emerald-200/70", iconColor: "text-emerald-600", bar: "bg-emerald-500", path: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>' }
    : type === "error"
      ? { iconBg: "bg-red-50 border border-red-200/70", iconColor: "text-red-600", bar: "bg-red-500", path: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>' }
      : { iconBg: "bg-indigo-50 border border-indigo-200/70", iconColor: "text-[#5E5CE6]", bar: "bg-[#5E5CE6]", path: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>' };

  const card = document.createElement("div");
  card.id = id;
  card.setAttribute("role", type === "error" ? "alert" : "status");
  card.setAttribute("aria-live", type === "error" ? "assertive" : "polite");
  card.className = "notif-enter pointer-events-auto w-full relative overflow-hidden rounded-2xl bg-white border border-slate-200 shadow-[0_14px_34px_-10px_rgba(15,23,42,0.22)] p-3.5 flex items-start gap-3";

  const iconWrap = document.createElement("div");
  iconWrap.className = "h-8 w-8 rounded-xl flex items-center justify-center shrink-0 " + palette.iconBg;
  iconWrap.innerHTML = '<svg class="h-4 w-4 ' + palette.iconColor + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + palette.path + '</svg>';

  const textWrap = document.createElement("div");
  textWrap.className = "min-w-0 flex-1 pt-0.5";
  const titleEl = document.createElement("p");
  titleEl.className = "font-display text-xs font-bold text-slate-900 leading-tight";
  titleEl.textContent = title;
  const msgEl = document.createElement("p");
  msgEl.className = "mt-0.5 text-xs text-slate-600 leading-snug break-words";
  msgEl.textContent = message;
  textWrap.appendChild(titleEl);
  textWrap.appendChild(msgEl);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Dismiss notification");
  closeBtn.className = "rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors shrink-0 -mr-1 -mt-1 min-h-[28px] min-w-[28px] flex items-center justify-center";
  closeBtn.innerHTML = '<svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
  closeBtn.addEventListener("click", () => dismissNotification(id));

  const bar = document.createElement("span");
  bar.setAttribute("aria-hidden", "true");
  bar.className = "absolute bottom-0 left-0 right-0 h-[2px] " + palette.bar + " opacity-75 " + (ms >= 4000 ? "notif-timer-long" : "notif-timer-short");

  card.appendChild(iconWrap);
  card.appendChild(textWrap);
  card.appendChild(closeBtn);
  card.appendChild(bar);
  container.appendChild(card);

  notifTimers.set(id, setTimeout(() => dismissNotification(id), ms));
}

// =========================================================================
// STATE & API HELPERS (Session token stays strictly in JS memory)
// =========================================================================
let session = null;
let notes = [];
let activeTab = "notes"; // 'notes' | 'trash' | 'profile'
let selectedCategory = "All";
let selectedColor = "white";
let editColor = "white";
let sortableInstance = null;
let reorderTimer = null;
let syncMessage = "Ready";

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
  document.getElementById("sidebar-sync-status").textContent = msg;
  document.getElementById("profile-sync-status").textContent = msg;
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

function renderColorPicker(containerId, activeKey, onPick) {
  const wrap = document.getElementById(containerId);
  wrap.textContent = "";
  NOTE_COLORS.forEach((c) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.title = c.label;
    btn.setAttribute("aria-label", "Color " + c.label);
    btn.style.backgroundColor = c.hex;
    btn.style.borderColor = c.key === activeKey ? "#0F172A" : c.border;
    btn.className = "h-7 w-7 rounded-full border-2 transition-transform hover:scale-105 " + (c.key === activeKey ? "ring-2 ring-slate-900 ring-offset-1" : "");
    btn.addEventListener("click", () => onPick(c.key));
    wrap.appendChild(btn);
  });
}

function applyComposerSurface() {
  const form = document.getElementById("composer-form");
  const surf = getColorObj(selectedColor);
  form.style.backgroundColor = surf.hex;
  form.style.borderColor = surf.border;
}

function applyEditSurface() {
  const form = document.getElementById("edit-form");
  const surf = getColorObj(editColor);
  form.style.backgroundColor = surf.hex;
  form.style.borderColor = surf.border;
}

function saveCache() {
  if (session) safeStorage.set("sheetkeep_cache_" + session.userId, JSON.stringify(notes));
}

function loadCache() {
  if (!session) return [];
  const raw = safeStorage.get("sheetkeep_cache_" + session.userId);
  if (!raw) return [];
  try { const arr = JSON.parse(raw); return Array.isArray(arr) ? arr : []; } catch (e) { return []; }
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
    (tab === "login" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900");
  tabSignup.className = "rounded-lg py-2 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap min-h-[40px] " +
    (tab === "signup" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900");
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
function setWorkspaceTab(tab) {
  activeTab = tab;
  const isNotes = tab === "notes";
  const isTrash = tab === "trash";
  const isProfile = tab === "profile";

  document.getElementById("notes-workspace-view").classList.toggle("hidden", isProfile);
  document.getElementById("profile-view").classList.toggle("hidden", !isProfile);

  const deskActive = "bg-slate-900 text-white";
  const deskIdle = "text-slate-700 hover:bg-slate-200/60 hover:text-slate-900";
  document.getElementById("desk-nav-notes").className = "w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap min-h-[42px] " + (isNotes ? deskActive : deskIdle);
  document.getElementById("desk-nav-trash").className = "w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap min-h-[42px] " + (isTrash ? deskActive : deskIdle);
  document.getElementById("desk-nav-profile").className = "w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap min-h-[42px] " + (isProfile ? deskActive : deskIdle);

  document.getElementById("mob-nav-notes").className = "flex flex-col items-center justify-center h-full gap-0.5 text-[11px] font-semibold " + (isNotes ? "text-slate-900" : "text-slate-500");
  document.getElementById("mob-nav-trash").className = "flex flex-col items-center justify-center h-full gap-0.5 text-[11px] font-semibold " + (isTrash ? "text-slate-900" : "text-slate-500");
  document.getElementById("mob-nav-profile").className = "flex flex-col items-center justify-center h-full gap-0.5 text-[11px] font-semibold " + (isProfile ? "text-slate-900" : "text-slate-500");

  renderWorkspace();
}

function enterWorkspace(authData, purgedCount) {
  session = authData;
  activeTab = "notes";
  selectedCategory = "All";
  document.getElementById("search-input").value = "";
  document.getElementById("clear-search-btn").classList.add("hidden");

  const body = document.getElementById("app-body");
  body.classList.remove("bg-white");
  body.classList.add("bg-[#F8F9FA]");

  document.getElementById("brand-badge-loggedout").classList.add("hidden");
  document.getElementById("brand-badge-signedin").classList.remove("hidden");
  document.getElementById("header-loggedout-pill").classList.add("hidden");
  document.getElementById("header-clock-wrap").classList.remove("hidden");
  document.getElementById("header-signedin-actions").classList.remove("hidden");
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("app-screen").classList.remove("hidden");
  document.getElementById("mobile-bottom-nav").classList.remove("hidden");

  document.getElementById("sidebar-fullname").textContent = session.fullName;
  document.getElementById("sidebar-email").textContent = session.email || "";
  document.getElementById("profile-avatar").textContent = getInitials(session.fullName);
  document.getElementById("profile-fullname").textContent = session.fullName;
  document.getElementById("profile-email").textContent = session.email || "";
  document.getElementById("profile-userid").textContent = session.userId;

  notes = loadCache();
  setWorkspaceTab("notes");
  setSyncStatus(notes.length > 0 ? "Loaded from instant cache · Syncing..." : "Syncing with Google Sheets...");

  if (purgedCount && purgedCount > 0) {
    notify("info", "Recycle Bin Cleaned", "Auto-cleaned " + purgedCount + " note(s) older than 30 days from Recycle Bin.");
  }
  syncFromSheets(notes.length > 0, false);
}

async function logoutUser() {
  if (reorderTimer) { clearTimeout(reorderTimer); reorderTimer = null; }
  if (session) {
    apiPost({ action: "logout", userId: session.userId, sessionToken: session.sessionToken }).catch(() => {});
  }
  session = null;
  notes = [];
  const body = document.getElementById("app-body");
  body.classList.remove("bg-[#F8F9FA]");
  body.classList.add("bg-white");

  document.getElementById("brand-badge-loggedout").classList.remove("hidden");
  document.getElementById("brand-badge-signedin").classList.add("hidden");
  document.getElementById("header-loggedout-pill").classList.remove("hidden");
  document.getElementById("header-clock-wrap").classList.add("hidden");
  document.getElementById("header-signedin-actions").classList.add("hidden");
  document.getElementById("app-screen").classList.add("hidden");
  document.getElementById("mobile-bottom-nav").classList.add("hidden");
  document.getElementById("auth-screen").classList.remove("hidden");
  switchAuthTab("login");
  notify("info", "Signed Out", "Session ended safely.");
}

async function syncFromSheets(silent, notifyOnSuccess) {
  if (!session) return;
  const spinA = document.getElementById("manual-sync-icon");
  const spinB = document.getElementById("profile-sync-icon");
  if (!silent) {
    spinA.classList.add("animate-spin");
    spinB.classList.add("animate-spin");
  }
  try {
    const res = await apiGet({
      action: "fetch",
      userId: session.userId,
      sessionToken: session.sessionToken
    });
    if (res.success && Array.isArray(res.data)) {
      notes = res.data;
      saveCache();
      const nowStr = formatIST(new Date());
      setSyncStatus("Synced " + nowStr + " IST");
      renderWorkspace();
      if (res.purgedCount && res.purgedCount > 0) {
        notify("info", "Recycle Bin Cleaned", "Recycle Bin cleaned: " + res.purgedCount + " expired note(s) permanently removed.");
      } else if (notifyOnSuccess) {
        notify("success", "Workspace Synced", "Notes synced at " + nowStr + " IST.");
      }
    } else {
      setSyncStatus(res.message || "Offline — showing cached notes");
      if (!silent) notify("error", "Sync Unavailable", res.message || "Could not sync notes.");
    }
  } catch (e) {
    setSyncStatus("Offline — showing cached notes");
    if (!silent) notify("error", "Sync Unavailable", "Offline — showing cached notes.");
  } finally {
    spinA.classList.remove("animate-spin");
    spinB.classList.remove("animate-spin");
  }
}

function renderWorkspace() {
  const activeList = notes.filter((n) => n.Status === "Active").sort((a, b) => Number(a.Sort_Order) - Number(b.Sort_Order));
  const trashedList = notes.filter((n) => n.Status === "Trashed");
  const catSet = new Set();
  activeList.forEach((n) => { if (n.Category && n.Category !== "N/A") catSet.add(n.Category); });
  const categories = ["All"].concat(Array.from(catSet).sort());

  document.getElementById("desk-active-count").textContent = String(activeList.length);
  document.getElementById("desk-trash-count").textContent = String(trashedList.length);
  document.getElementById("mob-active-count").textContent = String(activeList.length);
  document.getElementById("mob-trash-count").textContent = String(trashedList.length);
  document.getElementById("profile-active-count").textContent = String(activeList.length);
  document.getElementById("profile-trash-count").textContent = String(trashedList.length);
  document.getElementById("profile-cat-count").textContent = String(catSet.size);

  if (activeTab === "profile") return;

  const isTrash = activeTab === "trash";
  document.getElementById("workspace-heading").textContent = isTrash ? "Recycle Bin" : "Notes";
  document.getElementById("workspace-subheading").textContent = isTrash
    ? "Trashed notes are permanently deleted automatically 30 days after moving here"
    : activeList.length + " active · Drag handles reorder cards with a 2s debounce sync";

  document.getElementById("composer-form").classList.toggle("hidden", isTrash);

  // Category Filter Chips
  const catWrap = document.getElementById("category-filters");
  catWrap.textContent = "";
  if (!isTrash && categories.length > 1) {
    catWrap.classList.remove("hidden");
    if (!categories.includes(selectedCategory)) selectedCategory = "All";
    categories.forEach((cat) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const active = selectedCategory === cat;
      btn.textContent = cat;
      btn.className = "rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] " +
        (active ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100");
      btn.addEventListener("click", () => { selectedCategory = cat; renderWorkspace(); });
      catWrap.appendChild(btn);
    });
  } else {
    catWrap.classList.add("hidden");
  }

  const query = document.getElementById("search-input").value.trim().toLowerCase();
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
      const col = getColorObj(note.Color);
      const card = document.createElement("article");
      card.dataset.noteId = note.Note_ID;
      card.style.backgroundColor = col.hex;
      card.style.borderColor = col.border;
      card.className = "rounded-2xl border p-4 flex flex-col justify-between gap-3 transition shadow-xs";

      const top = document.createElement("div");
      const meta = document.createElement("div");
      meta.className = "text-xs font-medium text-slate-600 mb-2 flex items-center justify-between gap-2";
      const catEl = document.createElement("span");
      catEl.textContent = note.Category || "General";
      meta.appendChild(catEl);

      if (!isTrash && !query && selectedCategory === "All" && visible.length > 1) {
        const handle = document.createElement("span");
        handle.className = "drag-handle cursor-grab text-slate-400 hover:text-slate-700 select-none px-1";
        handle.title = "Drag to reorder";
        handle.textContent = "⋮⋮";
        meta.appendChild(handle);
      }

      const titleEl = document.createElement("h3");
      titleEl.className = "font-display text-base font-bold text-slate-900 break-words leading-snug";
      titleEl.textContent = note.Title || "Untitled Note";

      const bodyEl = document.createElement("p");
      bodyEl.className = "mt-1.5 text-sm text-slate-700 whitespace-pre-wrap break-words leading-relaxed";
      bodyEl.textContent = note.Content || "";

      top.appendChild(meta);
      top.appendChild(titleEl);
      if (note.Content) top.appendChild(bodyEl);

      const foot = document.createElement("div");
      foot.className = "pt-2.5 border-t border-slate-900/10 flex items-center justify-between gap-2";
      const timeEl = document.createElement("span");
      timeEl.className = "font-mono tabular-nums text-[11px] text-slate-600";
      timeEl.textContent = isTrash ? "Trashed: " + note.Trashed_At : note.Updated_At;

      const actions = document.createElement("div");
      actions.className = "flex items-center gap-1";

      if (!isTrash) {
        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.setAttribute("aria-label", "Edit note");
        editBtn.title = "Edit";
        editBtn.className = "rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/10 hover:text-slate-900 transition-colors";
        editBtn.innerHTML = '<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
        editBtn.addEventListener("click", () => openEditModal(note));

        const trashBtn = document.createElement("button");
        trashBtn.type = "button";
        trashBtn.setAttribute("aria-label", "Move to Recycle Bin");
        trashBtn.title = "Move to Recycle Bin";
        trashBtn.className = "rounded-lg p-1.5 text-slate-600 hover:bg-red-100 hover:text-red-700 transition-colors";
        trashBtn.innerHTML = '<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>';
        trashBtn.addEventListener("click", () => trashNote(note.Note_ID));

        actions.appendChild(editBtn);
        actions.appendChild(trashBtn);
      } else {
        const restoreBtn = document.createElement("button");
        restoreBtn.type = "button";
        restoreBtn.className = "rounded-lg px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors";
        restoreBtn.textContent = "Restore";
        restoreBtn.addEventListener("click", () => restoreNote(note.Note_ID));

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "rounded-lg px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 transition-colors";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", () => deleteForever(note.Note_ID));

        actions.appendChild(restoreBtn);
        actions.appendChild(delBtn);
      }

      foot.appendChild(timeEl);
      foot.appendChild(actions);
      card.appendChild(top);
      card.appendChild(foot);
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
    onEnd() {
      const orderedIds = Array.from(grid.children).map((el) => el.dataset.noteId).filter(Boolean);
      const orderMap = new Map(orderedIds.map((id, i) => [id, i]));
      notes.forEach((n) => { if (orderMap.has(n.Note_ID)) n.Sort_Order = orderMap.get(n.Note_ID); });
      saveCache();
      setSyncStatus("Reordered · Saving batch to Sheets in 2s...");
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

function openEditModal(note) {
  document.getElementById("edit-id").value = note.Note_ID;
  document.getElementById("edit-title").value = note.Title;
  document.getElementById("edit-category").value = note.Category || "General";
  document.getElementById("edit-content").value = note.Content || "";
  editColor = note.Color || "white";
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
  notes = notes.map((n) => n.Note_ID === noteId ? Object.assign({}, n, { Status: "Trashed", Trashed_At: istNow, Updated_At: istNow }) : n);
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

["signup-pin", "forgot-pin"].forEach((id) => {
  document.getElementById(id).addEventListener("input", (e) => {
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
    const res = await apiPost({ action: "signup", fullName, email, password, pin });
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

document.getElementById("header-logout-btn").addEventListener("click", logoutUser);
document.getElementById("profile-logout-btn").addEventListener("click", logoutUser);

document.getElementById("desk-nav-notes").addEventListener("click", () => setWorkspaceTab("notes"));
document.getElementById("desk-nav-trash").addEventListener("click", () => setWorkspaceTab("trash"));
document.getElementById("desk-nav-profile").addEventListener("click", () => setWorkspaceTab("profile"));
document.getElementById("mob-nav-notes").addEventListener("click", () => setWorkspaceTab("notes"));
document.getElementById("mob-nav-trash").addEventListener("click", () => setWorkspaceTab("trash"));
document.getElementById("mob-nav-profile").addEventListener("click", () => setWorkspaceTab("profile"));

document.getElementById("manual-sync-btn").addEventListener("click", () => syncFromSheets(false, true));
document.getElementById("profile-sync-btn").addEventListener("click", () => syncFromSheets(false, true));

document.getElementById("search-input").addEventListener("input", (e) => {
  document.getElementById("clear-search-btn").classList.toggle("hidden", !e.target.value);
  renderWorkspace();
});
document.getElementById("clear-search-btn").addEventListener("click", () => {
  document.getElementById("search-input").value = "";
  document.getElementById("clear-search-btn").classList.add("hidden");
  renderWorkspace();
});

// Expandable Composer
function setComposerExpanded(expanded) {
  document.getElementById("composer-collapsed").classList.toggle("hidden", expanded);
  document.getElementById("composer-expanded").classList.toggle("hidden", !expanded);
  if (expanded) document.getElementById("note-title").focus();
}
document.getElementById("composer-expand-text").addEventListener("click", () => setComposerExpanded(true));
document.getElementById("composer-expand-btn").addEventListener("click", () => setComposerExpanded(true));
document.getElementById("composer-cancel-btn").addEventListener("click", () => setComposerExpanded(false));

document.getElementById("composer-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = document.getElementById("note-title").value.trim();
  const category = document.getElementById("note-category").value.trim() || "General";
  const content = document.getElementById("note-content").value.trim();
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
      title, category, content, color: selectedColor
    });
    if (res.success && res.data) {
      notes.forEach((n) => { if (n.Status === "Active") n.Sort_Order = Number(n.Sort_Order) + 1; });
      notes.unshift(res.data);
      saveCache();
      setSyncStatus("Saved " + formatIST(new Date()) + " IST");
      notify("success", "Note Saved", "Note saved.");
      document.getElementById("note-title").value = "";
      document.getElementById("note-content").value = "";
      document.getElementById("note-category").value = "General";
      selectedColor = "white";
      renderColorPicker("composer-colors", selectedColor, pickComposerColor);
      applyComposerSurface();
      setComposerExpanded(false);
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
window.addEventListener("keydown", (e) => { if (e.key === "Escape") closeEditModal(); });

document.getElementById("edit-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const noteId = document.getElementById("edit-id").value;
  const title = document.getElementById("edit-title").value.trim();
  const category = document.getElementById("edit-category").value.trim() || "General";
  const content = document.getElementById("edit-content").value.trim();
  if (!title && !content) {
    notify("error", "Empty Note", "Note must have a title or content.");
    return;
  }
  const istNow = formatIST(new Date());
  notes = notes.map((n) => n.Note_ID === noteId ? Object.assign({}, n, { Title: title || "Untitled Note", Category: category, Content: content, Color: editColor, Updated_At: istNow }) : n);
  saveCache(); renderWorkspace(); closeEditModal();
  try {
    const res = await apiPost({
      action: "edit",
      userId: session.userId,
      sessionToken: session.sessionToken,
      noteId, title: title || "Untitled Note", category, content, color: editColor
    });
    if (res.success && res.data) {
      notes = notes.map((n) => n.Note_ID === noteId ? res.data : n);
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

// PWA Install Prompt & Service Worker Registration
let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
});
document.getElementById("pwa-install-btn").addEventListener("click", async () => {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") document.getElementById("pwa-install-btn").classList.add("hidden");
    deferredPrompt = null;
  } else {
    document.getElementById("install-modal").classList.remove("hidden");
  }
});
document.getElementById("install-modal-close").addEventListener("click", () => document.getElementById("install-modal").classList.add("hidden"));
document.getElementById("install-modal-ok").addEventListener("click", () => document.getElementById("install-modal").classList.add("hidden"));

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

// Online / Offline Floating Notifications
window.addEventListener("offline", () => notify("info", "Offline Mode", "Showing locally cached notes.", 4500));
window.addEventListener("online", () => notify("success", "Back Online", "Connection restored.", 3000));

// Init
startISTClock();
const pickComposerColor = (k) => {
  selectedColor = k;
  renderColorPicker("composer-colors", selectedColor, pickComposerColor);
  applyComposerSurface();
};
renderColorPicker("composer-colors", selectedColor, pickComposerColor);