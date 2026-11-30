/* Flowline Studio client portal
   Talks to the existing portal-api actions only (no backend changes needed). */
const API = "https://ajouqrblnocyancldrsn.supabase.co/functions/v1/portal-api";
const SUPPORT_EMAIL = "hello@flowlinestudio.co.za";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const safe = {
  get(store, k) { try { return window[store].getItem(k); } catch { return null; } },
  set(store, k, v) { try { window[store].setItem(k, v); } catch {} },
  del(store, k) { try { window[store].removeItem(k); } catch {} },
};

const state = {
  token: safe.get("localStorage", "flowline_session") || safe.get("sessionStorage", "flowline_session"),
  client: null,
  data: null,
  adminCode: safe.get("sessionStorage", "flowline_admin"),
  admin: false,
  view: "overview",
  filters: { invoices: "all", approvals: "pending", files: "" },
  adminQ: "",
  adminData: null,
  poll: null,
};

/* ---------- helpers ---------- */
const esc = (v = "") => String(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const date = v => v ? new Date(v).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" }) : "—";
const money = (v, c = "ZAR") => { try { return new Intl.NumberFormat("en-ZA", { style: "currency", currency: c || "ZAR", maximumFractionDigits: 2 }).format(Number(v || 0)); } catch { return "R" + Number(v || 0).toFixed(2); } };
const label = s => { const t = String(s || "").replace(/_/g, " "); return t.charAt(0).toUpperCase() + t.slice(1); };
const byDateAsc = (a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0);
const byDateDesc = (a, b) => byDateAsc(b, a);
const pct = v => Math.max(0, Math.min(100, Number(v || 0)));
const safeUrl = u => /^https?:\/\//i.test(String(u || "")) ? String(u) : "";

function relTime(v) {
  if (!v) return "";
  const diff = (Date.now() - new Date(v).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return Math.floor(diff / 60) + " min ago";
  if (diff < 86400) return Math.floor(diff / 3600) + " h ago";
  if (diff < 86400 * 7) return Math.floor(diff / 86400) + " d ago";
  return date(v);
}
function daysUntil(v) {
  if (!v) return null;
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const d = new Date(v); d.setHours(0, 0, 0, 0);
  return Math.round((d - t) / 86400000);
}
function dueLabel(v, done) {
  const n = daysUntil(v);
  if (n === null) return "";
  if (done) return "Delivered";
  if (n < 0) return Math.abs(n) + (Math.abs(n) === 1 ? " day" : " days") + " past target";
  if (n === 0) return "Due today";
  return n + (n === 1 ? " day" : " days") + " to target";
}
function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
function tone(status) {
  const s = String(status || "").toLowerCase();
  if (["completed", "approved", "paid", "resolved", "closed", "done"].includes(s)) return "good";
  if (["overdue", "rejected", "on_hold"].includes(s)) return "bad";
  if (["pending", "review", "unpaid", "partially_paid", "changes_requested", "open"].includes(s)) return "warn";
  if (["in_progress", "planning", "shared"].includes(s)) return "info";
  return "neutral";
}
const badge = (status, text) => `<span class="badge ${tone(status)}">${esc(text || label(status))}</span>`;

const outstanding = i => ["unpaid", "overdue", "partially_paid"].includes(i.status);
const isOverdue = i => i.status === "overdue" || (outstanding(i) && i.due_date && daysUntil(i.due_date) < 0);
function sumByCurrency(list) {
  const m = {};
  list.forEach(i => { const c = i.currency || "ZAR"; m[c] = (m[c] || 0) + Number(i.amount || 0); });
  const parts = Object.entries(m).map(([c, v]) => money(v, c));
  return parts.length ? parts.join(" · ") : money(0);
}

/* ---------- icons ---------- */
const ICON = {
  overview: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  project: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
  messages: '<path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.2A8 8 0 1 1 21 12z"/>',
  files: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  invoices: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  approvals: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
  support: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9.2a3 3 0 0 1 5.8 1c0 2-2.9 2.4-2.9 4.3"/><path d="M12 17.5h.01"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  alert: '<path d="M12 3l10 18H2L12 3z"/><path d="M12 10v5M12 18h.01"/>',
  check: '<path d="M5 13l4 4L19 7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  send: '<path d="M21 3L10 14"/><path d="M21 3l-7 18-4-7-7-4 18-7z"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5"/><path d="M5 20h14"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .7 3.2 2.4 3.5 5.2"/>',
};
const icon = (n, s = 18) => `<svg class="ic" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n] || ""}</svg>`;

/* ---------- theme ---------- */
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  const m = $('meta[name="theme-color"]'); if (m) m.content = t === "dark" ? "#0b1220" : "#ffffff";
}
function initTheme() {
  const saved = safe.get("localStorage", "flowline_theme");
  applyTheme(saved || (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
}
function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  safe.set("localStorage", "flowline_theme", next);
  applyTheme(next);
  $$("[data-theme-toggle]").forEach(b => b.innerHTML = icon(next === "dark" ? "sun" : "moon"));
}
const themeButton = () => `<button class="icon-btn" data-theme-toggle aria-label="Toggle dark mode" title="Toggle dark mode">${icon(document.documentElement.dataset.theme === "dark" ? "sun" : "moon")}</button>`;
const wireTheme = () => $$("[data-theme-toggle]").forEach(b => b.onclick = toggleTheme);

/* ---------- api / toast ---------- */
async function call(action, payload = {}, admin = false) {
  const headers = { "Content-Type": "application/json" };
  if (state.token) headers.Authorization = "Bearer " + state.token;
  if (admin && state.adminCode) headers["x-admin-code"] = state.adminCode;
  let res;
  try { res = await fetch(API, { method: "POST", headers, body: JSON.stringify({ action, ...payload }) }); }
  catch { throw new Error("Can't reach the server. Check your connection and try again."); }
  const data = await res.json().catch(() => ({ error: "The server returned an invalid response." }));
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}
function toast(message, type = "ok") {
  let host = $("#toasts");
  if (!host) { host = document.createElement("div"); host.id = "toasts"; host.setAttribute("aria-live", "polite"); document.body.append(host); }
  const el = document.createElement("div");
  el.className = "toast " + type;
  el.innerHTML = icon(type === "err" ? "alert" : "check", 16) + "<span>" + esc(message) + "</span>";
  host.append(el);
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 250); }, type === "err" ? 5000 : 3000);
}

/* ---------- modal ---------- */
function openModal({ title, body }) {
  closeModal();
  const wrap = document.createElement("div");
  wrap.className = "modal-backdrop";
  wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-head"><h2 id="modal-title">${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">${icon("x")}</button></div><div class="modal-body">${body}</div></div>`;
  document.body.append(wrap);
  document.body.classList.add("modal-open");
  wrap.addEventListener("mousedown", e => { if (e.target === wrap) closeModal(); });
  $$("[data-close]", wrap).forEach(b => b.onclick = closeModal);
  wrap._prev = document.activeElement;
  const first = $("input:not([type=hidden]),textarea,select", wrap);
  (first || $(".btn.primary", wrap))?.focus();
  return wrap;
}
function closeModal() {
  const m = $(".modal-backdrop");
  if (!m) return;
  document.body.classList.remove("modal-open");
  m._prev?.focus?.();
  m.remove();
}
document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });

function fieldHtml(f) {
  const id = "f-" + f.name, req = f.required ? " required" : "", ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : "";
  const val = f.value != null ? esc(f.value) : "";
  let input;
  if (f.type === "textarea") input = `<textarea id="${id}" name="${f.name}"${req}${ph} rows="${f.rows || 4}">${val}</textarea>`;
  else if (f.type === "select") input = `<select id="${id}" name="${f.name}">${f.options.map(o => `<option value="${esc(o[0])}"${String(o[0]) === String(f.value) ? " selected" : ""}>${esc(o[1])}</option>`).join("")}</select>`;
  else if (f.type === "range") input = `<div class="range-row"><input id="${id}" name="${f.name}" type="range" min="0" max="100" step="5" value="${val || 0}"><output data-out="${f.name}">${val || 0}%</output></div>`;
  else input = `<input id="${id}" name="${f.name}" type="${f.type || "text"}"${req}${ph}${f.list ? ` list="${id}-list"` : ""} value="${val}" autocomplete="off">${f.list ? `<datalist id="${id}-list">${f.list.map(o => `<option value="${esc(o)}">`).join("")}</datalist>` : ""}`;
  return `<label for="${id}">${esc(f.label)}${input}${f.help ? `<span class="help">${esc(f.help)}</span>` : ""}</label>`;
}
/* Form modal. onSubmit may throw to keep the modal open and show the error. */
function formModal({ title, intro, fields, submit = "Save", onSubmit }) {
  const body = `${intro ? `<p class="modal-intro">${esc(intro)}</p>` : ""}<form id="modal-form" class="form-stack" novalidate>${fields.map(fieldHtml).join("")}<p class="form-error" id="modal-error" aria-live="polite"></p><div class="modal-actions"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">${esc(submit)}</button></div></form>`;
  const m = openModal({ title, body });
  const form = $("#modal-form", m);
  $$("input[type=range]", form).forEach(r => { const o = $(`[data-out="${r.name}"]`, form); const u = () => o.textContent = r.value + "%"; r.oninput = u; u(); });
  form.onsubmit = async e => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const btn = $(".btn.primary", form), txt = btn.textContent;
    btn.disabled = true; btn.textContent = "Working…"; $("#modal-error", m).textContent = "";
    try { await onSubmit(Object.fromEntries(new FormData(form))); closeModal(); }
    catch (err) { $("#modal-error", m).textContent = err.message; btn.disabled = false; btn.textContent = txt; }
  };
}
function confirmModal({ title, text, confirm = "Confirm", danger = false, onConfirm }) {
  const m = openModal({ title, body: `<p class="modal-intro">${esc(text)}</p><p class="form-error" id="modal-error" aria-live="polite"></p><div class="modal-actions"><button class="btn" data-close>Cancel</button><button class="btn ${danger ? "danger" : "primary"}" id="confirm-ok">${esc(confirm)}</button></div>` });
  $("#confirm-ok", m).onclick = async e => {
    const b = e.currentTarget; b.disabled = true; b.textContent = "Working…";
    try { await onConfirm(); closeModal(); }
    catch (err) { $("#modal-error", m).textContent = err.message; b.disabled = false; b.textContent = confirm; }
  };
}
function codeModal({ title, intro, code }) {
  const m = openModal({ title, body: `<p class="modal-intro">${esc(intro)}</p><div class="code-box"><code id="code-val">${esc(code)}</code><button class="btn sm" id="copy-code">${icon("copy", 15)} Copy</button></div><p class="help">This code is only shown once. Send it to the client through a private channel.</p><div class="modal-actions"><button class="btn primary" data-close>Done</button></div>` });
  $("#copy-code", m).onclick = async e => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(code); }
    catch { const r = document.createRange(); r.selectNodeContents($("#code-val", m)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand?.("copy"); }
    b.innerHTML = icon("check", 15) + " Copied";
  };
}

/* ---------- shared UI ---------- */
const brand = () => `<a class="brand" href="#/overview" aria-label="Flowline Studio"><span class="brand-emblem" aria-hidden="true"><img src="./flowline-icon.svg" alt="" width="38" height="38" decoding="async"></span><span class="brand-wordmark"><span>FLOWLINE</span><small>STUDIO</small></span></a>`;

function ring(value, size = 96) {
  const r = 42, c = 2 * Math.PI * r, v = pct(value);
  return `<div class="ring" style="width:${size}px;height:${size}px" role="img" aria-label="${v}% complete"><svg viewBox="0 0 100 100"><circle class="ring-bg" cx="50" cy="50" r="${r}"/><circle class="ring-fg" cx="50" cy="50" r="${r}" stroke-dasharray="${(c * v / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 50 50)"/></svg><span>${v}%</span></div>`;
}
const STEPS = [["planning", "Planning"], ["in_progress", "In progress"], ["review", "Review"], ["completed", "Delivered"]];
function stepper(status) {
  const idx = STEPS.findIndex(s => s[0] === status);
  const hold = status === "on_hold";
  return `<ol class="stepper">${STEPS.map((s, i) => `<li class="${idx > i ? "done" : idx === i ? "current" : ""}"><span class="dot">${idx > i ? icon("check", 12) : i + 1}</span><span>${s[1]}</span></li>`).join("")}</ol>${hold ? `<p class="hold-note">${icon("clock", 14)} This project is currently on hold.</p>` : ""}`;
}
function projectSummary(p, full) {
  const done = p.status === "completed";
  return `<div class="project-card"><div class="project-top">${ring(p.progress_percent, full ? 104 : 88)}<div class="project-info"><div class="project-name">${esc(p.name)}</div><div class="project-meta">${esc(p.service_type || "Project")}${p.target_date ? " · Target " + date(p.target_date) : ""}</div><div class="project-badges">${badge(p.status)}${p.target_date ? `<span class="badge ${!done && daysUntil(p.target_date) < 0 ? "bad" : "neutral"}">${esc(dueLabel(p.target_date, done))}</span>` : ""}</div></div></div>${full ? stepper(p.status) : ""}</div>`;
}
function updateItem(u) {
  return `<li class="tl-item"><span class="tl-dot"></span><div class="tl-body"><div class="tl-head"><strong>${esc(u.title)}</strong>${u.progress_percent != null ? `<span class="badge info">${pct(u.progress_percent)}%</span>` : ""}</div>${u.body ? `<p>${esc(u.body)}</p>` : ""}<time>${date(u.created_at)} · ${relTime(u.created_at)}</time></div></li>`;
}
const empty = (iconName, title, text) => `<div class="empty-state">${icon(iconName, 26)}<strong>${esc(title)}</strong><span>${esc(text)}</span></div>`;

/* ---------- login screens ---------- */
function authSide(kind) {
  return kind === "admin"
    ? `<aside class="auth-side"><div class="side-orb orb-one"></div><div class="side-orb orb-two"></div><div class="side-content"><div class="side-label">FLOWLINE STUDIO · PRIVATE</div><div class="side-heading">Your studio.<br><em>Your workflow.</em></div><p>Manage projects and keep every client in the loop.</p></div></aside>`
    : `<aside class="auth-side"><div class="side-orb orb-one"></div><div class="side-orb orb-two"></div><div class="side-content"><div class="side-label"><span class="live-dot"></span> FLOWLINE CLIENT SPACE</div><div class="side-heading">Good work.<br><em>Clear progress.</em></div><p>Follow your project, review deliverables and stay connected with the team.</p><div class="side-footer"><span>DESIGN · DEVELOPMENT · SYSTEMS</span><span>© FLOWLINE STUDIO</span></div></div></aside>`;
}
function loginScreen() {
  stopPolling();
  document.title = "Client Portal — Flowline Studio";
  $("#app").innerHTML = `<main class="auth-shell"><section class="auth-card"><div class="auth-top">${brand()}${themeButton()}</div><div class="auth-copy"><div class="eyebrow">CLIENT ACCESS</div><h1>Your project,<br><span>all in one place.</span></h1><p>Sign in with the private access code supplied by Flowline Studio.</p></div><form id="client-login" class="login-form"><label for="access-code">Your access code</label><input id="access-code" autocomplete="one-time-code" autocapitalize="off" spellcheck="false" placeholder="Enter your client code" required /><label class="remember-option"><input id="remember-device" type="checkbox" checked /><span>Remember me on this device</span></label><button class="btn primary lg">Continue ${icon("arrow", 16)}</button><p class="form-error" id="login-error" aria-live="polite"></p></form><div class="auth-foot"><span>Need help accessing your account?</span><a href="mailto:${SUPPORT_EMAIL}">Contact support</a><span class="admin-access"><a href="#" id="admin-link">Studio admin access →</a></span></div></section>${authSide("client")}</main>`;
  wireTheme();
  $("#client-login").addEventListener("submit", async e => {
    e.preventDefault();
    const b = e.submitter || $(".btn.primary", e.target);
    b.disabled = true; b.textContent = "Checking code…"; $("#login-error").textContent = "";
    try {
      const d = await call("client_login", { code: $("#access-code").value.trim() });
      state.token = d.token; state.client = d.client;
      if ($("#remember-device").checked) { safe.set("localStorage", "flowline_session", d.token); safe.del("sessionStorage", "flowline_session"); }
      else { safe.set("sessionStorage", "flowline_session", d.token); safe.del("localStorage", "flowline_session"); }
      await loadClient();
    } catch (err) { $("#login-error").textContent = err.message; }
    finally { b.disabled = false; b.innerHTML = `Continue ${icon("arrow", 16)}`; }
  });
  $("#admin-link").addEventListener("click", e => { e.preventDefault(); adminLoginScreen(); });
}
function adminLoginScreen() {
  document.title = "Studio workspace — Flowline Studio";
  $("#app").innerHTML = `<main class="auth-shell"><section class="auth-card"><div class="auth-top">${brand()}${themeButton()}</div><div class="auth-copy"><div class="eyebrow">TEAM ACCESS</div><h1>Studio<br><span>workspace.</span></h1><p>Sign in to manage client access, projects and updates.</p></div><form id="admin-login" class="login-form"><label for="admin-code">Administrator code</label><input id="admin-code" type="password" autocomplete="current-password" placeholder="Enter admin code" required /><button class="btn primary lg">Open workspace ${icon("arrow", 16)}</button><p class="form-error" id="login-error" aria-live="polite"></p></form><div class="auth-foot"><a href="#" id="back-login">← Back to client access</a></div></section>${authSide("admin")}</main>`;
  wireTheme();
  $("#back-login").onclick = e => { e.preventDefault(); loginScreen(); };
  $("#admin-login").onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter || $(".btn.primary", e.target); b.disabled = true;
    try { const code = $("#admin-code").value.trim(); await call("admin_login", { code }); state.adminCode = code; state.admin = true; safe.set("sessionStorage", "flowline_admin", code); await loadAdmin(); }
    catch (err) { $("#login-error").textContent = err.message; }
    finally { b.disabled = false; }
  };
}
function bootScreen() { $("#app").innerHTML = `<div class="boot" role="status" aria-label="Loading"><div class="spinner"></div></div>`; }

/* ---------- client portal ---------- */
const VIEWS = [["overview", "Overview", "Home"], ["project", "My project", "Project"], ["messages", "Messages", "Chat"], ["files", "Files", "Files"], ["invoices", "Invoices", "Invoices"], ["approvals", "Approvals", "Approve"], ["support", "Support", "Help"]];

function counts() {
  const d = state.data || {};
  return {
    approvals: (d.approvals || []).filter(a => a.status === "pending").length,
    invoices: (d.invoices || []).filter(outstanding).length,
  };
}
function navBtn(id, text, short, active) {
  const c = counts()[id];
  return `<a class="nav-btn ${active === id ? "active" : ""}" href="#/${id}" data-view="${id}" ${active === id ? 'aria-current="page"' : ""}>${icon(id)}<span class="nav-text">${text}</span><span class="nav-short">${short}</span>${c ? `<span class="nav-badge" data-badge="${id}">${c}</span>` : `<span class="nav-badge hidden" data-badge="${id}"></span>`}</a>`;
}
function updateBadges() {
  const c = counts();
  Object.keys(c).forEach(k => $$(`[data-badge="${k}"]`).forEach(el => { el.textContent = c[k]; el.classList.toggle("hidden", !c[k]); }));
}
function shell(active, title, subtitle, body) {
  const name = state.client?.name || "Client";
  $("#app").innerHTML = `<div class="app-shell"><header class="topbar">${brand()}<div class="user-chip"><span class="user-name">${esc(name)}</span><span class="avatar">${esc(name.slice(0, 1).toUpperCase())}</span>${themeButton()}<button class="btn sm" id="logout">Sign out</button></div></header><div class="layout"><nav class="sidebar" aria-label="Portal sections"><div class="nav-caption">WORKSPACE</div>${VIEWS.map(v => navBtn(v[0], v[1], v[2], active)).join("")}</nav><main class="content" id="main"><div class="page-heading"><div><h1>${title}</h1><p>${subtitle}</p></div></div>${body}</main></div></div>`;
  $("#logout").onclick = signOut;
  wireTheme();
}
function signOut() {
  state.token = null; state.client = null; state.data = null;
  safe.del("sessionStorage", "flowline_session"); safe.del("localStorage", "flowline_session");
  history.replaceState(null, "", location.pathname);
  loginScreen();
}

async function loadClient() {
  const d = await call("client_portal");
  state.client = d.client; state.data = d;
  const v = viewFromHash();
  renderView(v || state.view);
  startPolling();
}
function viewFromHash() {
  const m = location.hash.match(/^#\/([a-z]+)/);
  return m && VIEWS.some(v => v[0] === m[1]) ? m[1] : null;
}
window.addEventListener("hashchange", () => {
  if (!state.client || state.admin) return;
  const v = viewFromHash();
  if (v && v !== state.view) renderView(v);
});

function renderView(view) {
  if (!VIEWS.some(v => v[0] === view)) view = "overview";
  state.view = view;
  const h = "#/" + view;
  if (location.hash !== h) history.replaceState(null, "", h);
  const [title, subtitle, body] = pages[view]();
  shell(view, title, subtitle, body);
  const vt = VIEWS.find(v => v[0] === view)[1];
  document.title = vt + " — Flowline Studio";
  window.scrollTo({ top: 0 });
  wire[view]?.();
  $$("[data-go]").forEach(b => b.onclick = e => { e.preventDefault(); renderView(b.dataset.go); });
  $$("a[data-view]").forEach(a => a.onclick = e => { e.preventDefault(); renderView(a.dataset.view); });
}

function groupData() {
  const d = state.data || {};
  const projects = d.projects || [];
  return { d, projects, project: projects[0], updates: (d.updates || []).slice().sort(byDateDesc), messages: (d.messages || []).slice().sort(byDateAsc), invoices: d.invoices || [], approvals: d.approvals || [], files: d.files || [], support: d.support || [] };
}

const pages = {
  overview() {
    const { projects, project, updates, messages, invoices, approvals, files } = groupData();
    const first = (state.client?.name || "").trim().split(/\s+/)[0] || "there";
    const pending = approvals.filter(a => a.status === "pending");
    const due = invoices.filter(outstanding);
    const overdue = due.filter(isOverdue);
    const attn = [];
    if (pending.length) attn.push(`<button class="attn warn" data-go="approvals">${icon("approvals", 20)}<span><strong>${pending.length} ${pending.length === 1 ? "approval needs" : "approvals need"} your review</strong><small>${esc(pending[0].title)}${pending.length > 1 ? " and more" : ""}</small></span>${icon("arrow", 16)}</button>`);
    if (overdue.length) attn.push(`<button class="attn bad" data-go="invoices">${icon("alert", 20)}<span><strong>${overdue.length} overdue ${overdue.length === 1 ? "invoice" : "invoices"}</strong><small>${esc(sumByCurrency(overdue))} past the due date</small></span>${icon("arrow", 16)}</button>`);
    else if (due.length) attn.push(`<button class="attn info" data-go="invoices">${icon("invoices", 20)}<span><strong>${due.length} ${due.length === 1 ? "invoice" : "invoices"} to pay</strong><small>${esc(sumByCurrency(due))} outstanding</small></span>${icon("arrow", 16)}</button>`);
    const feed = [
      ...updates.map(u => ({ at: u.created_at, icon: "project", title: u.title, text: u.body, go: "project" })),
      ...messages.filter(m => m.sender_type === "admin").map(m => ({ at: m.created_at, icon: "messages", title: "Message from Flowline Studio", text: m.body, go: "messages" })),
      ...files.map(f => ({ at: f.created_at, icon: "files", title: "File shared: " + f.file_name, text: "", go: "files" })),
    ].filter(x => x.at).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 6);
    return [`${greeting()}, ${esc(first)}`, "Here’s where your Flowline project stands today.",
      `<section class="attn-wrap" aria-label="Needs your attention">${attn.join("") || `<div class="attn good static">${icon("check", 20)}<span><strong>You’re all caught up</strong><small>Nothing needs your attention right now.</small></span></div>`}</section>
      <section class="card-grid">
        <button class="stat-card" data-go="project"><div class="muted-label">Active projects</div><div class="stat-value">${projects.filter(p => p.status !== "completed").length}</div><div class="stat-sub">In your workspace</div></button>
        <button class="stat-card" data-go="approvals"><div class="muted-label">Pending approvals</div><div class="stat-value">${pending.length}</div><div class="stat-sub">Waiting for your review</div></button>
        <button class="stat-card" data-go="invoices"><div class="muted-label">Outstanding invoices</div><div class="stat-value">${due.length}</div><div class="stat-sub">${due.length ? esc(sumByCurrency(due)) : "Nothing to pay"}</div></button>
      </section>
      <div class="two-col">
        <section class="panel"><div class="panel-head"><h2>Project overview</h2><button class="text-link" data-go="project">View project ${icon("arrow", 14)}</button></div>${project ? projectSummary(project, false) : empty("project", "No project yet", "Your project details will appear here once your team adds them.")}</section>
        <section class="panel"><div class="panel-head"><h2>Recent activity</h2></div>${feed.length ? `<ul class="feed">${feed.map(f => `<li><button data-go="${f.go}"><span class="feed-ic">${icon(f.icon, 16)}</span><span class="feed-tx"><strong>${esc(f.title)}</strong>${f.text ? `<small>${esc(f.text)}</small>` : ""}</span><time>${relTime(f.at)}</time></button></li>`).join("")}</ul>` : empty("clock", "No activity yet", "Updates, messages and files will show up here.")}</section>
      </div>`];
  },
  project() {
    const { projects, updates } = groupData();
    return ["My project", "Track milestones, progress and the latest work.",
      `${projects.map(p => `<section class="panel">${projectSummary(p, true)}</section>`).join("") || `<section class="panel">${empty("project", "Your project hasn’t been added yet", "We’ll set it up shortly.")}</section>`}
      <section class="panel"><div class="panel-head"><h2>Project timeline</h2><span class="muted-label">${updates.length} ${updates.length === 1 ? "UPDATE" : "UPDATES"}</span></div>${updates.length ? `<ul class="timeline">${updates.map(updateItem).join("")}</ul>` : empty("clock", "No updates yet", "Updates will appear here as work progresses.")}</section>`];
  },
  messages() {
    return ["Messages", "Keep project conversations in one place.",
      `<section class="panel chat"><div class="panel-head"><h2>Conversation with Flowline Studio</h2></div><div class="thread" id="thread" role="log" aria-live="polite">${threadHtml()}</div><form id="message-form" class="composer"><label class="sr-only" for="message-body">New message</label><textarea id="message-body" rows="1" required placeholder="Write a message…  (Enter to send, Shift+Enter for a new line)"></textarea><button class="btn primary" id="send-btn">${icon("send", 16)} <span>Send</span></button></form></section>`];
  },
  files() {
    return ["Files & documents", "Your project files and shared deliverables.",
      `<section class="panel"><div class="panel-head"><h2>Shared files</h2><div class="search"><span>${icon("search", 15)}</span><input id="file-search" type="search" placeholder="Search files" value="${esc(state.filters.files)}" aria-label="Search files"></div></div><div id="file-list">${filesHtml()}</div></section>`];
  },
  invoices() {
    const { invoices } = groupData();
    const due = invoices.filter(outstanding), paid = invoices.filter(i => i.status === "paid");
    return ["Invoices", "Review invoice details and payment status.",
      `<section class="card-grid">
        <div class="stat-card static"><div class="muted-label">Outstanding</div><div class="stat-value sm">${esc(sumByCurrency(due))}</div><div class="stat-sub">${due.length} ${due.length === 1 ? "invoice" : "invoices"}</div></div>
        <div class="stat-card static"><div class="muted-label">Paid</div><div class="stat-value sm">${esc(sumByCurrency(paid))}</div><div class="stat-sub">${paid.length} ${paid.length === 1 ? "invoice" : "invoices"}</div></div>
        <div class="stat-card static"><div class="muted-label">Total invoices</div><div class="stat-value sm">${invoices.length}</div><div class="stat-sub">All time</div></div>
      </section>
      <section class="panel"><div class="panel-head"><h2>Your invoices</h2><div class="chips" role="tablist">${[["all", "All"], ["outstanding", "Outstanding"], ["paid", "Paid"]].map(c => `<button class="chip ${state.filters.invoices === c[0] ? "active" : ""}" data-inv-filter="${c[0]}">${c[1]}</button>`).join("")}</div></div><div id="invoice-list">${invoicesHtml()}</div></section>`];
  },
  approvals() {
    const { approvals } = groupData();
    const pend = approvals.filter(a => a.status === "pending").length;
    return ["Approvals", "Review items that need your sign-off.",
      `<section class="panel"><div class="panel-head"><h2>${state.filters.approvals === "pending" ? "Waiting for your approval" : "Approval history"}</h2><div class="chips">${[["pending", "Pending" + (pend ? " (" + pend + ")" : "")], ["history", "History"]].map(c => `<button class="chip ${state.filters.approvals === c[0] ? "active" : ""}" data-appr-filter="${c[0]}">${c[1]}</button>`).join("")}</div></div><div id="approval-list">${approvalsHtml()}</div></section>`];
  },
  support() {
    const { support } = groupData();
    return ["Support", "Need a hand? Send the Flowline team a support request.",
      `<div class="two-col wide-left"><section class="panel"><div class="panel-head"><h2>New support request</h2></div><form id="support-form" class="form-stack"><label for="support-subject">Subject<input class="field" id="support-subject" required placeholder="What do you need help with?" /></label><label for="support-message">Message<textarea id="support-message" required rows="5" placeholder="Tell us a little more…"></textarea></label><div><button class="btn primary">${icon("send", 16)} Send request</button></div></form></section>
      <section class="panel contact-card"><div class="panel-head"><h2>Prefer email?</h2></div><p class="muted">You can also reach the team directly.</p><a class="btn" href="mailto:${SUPPORT_EMAIL}">${icon("mail", 16)} ${SUPPORT_EMAIL}</a></section></div>
      <section class="panel"><div class="panel-head"><h2>Your requests</h2></div>${support.length ? support.slice().sort(byDateDesc).map(s => `<div class="list-row"><div><div class="list-title">${esc(s.subject)}</div><div class="list-meta">${date(s.created_at)}</div></div>${badge(s.status)}</div>`).join("") : empty("support", "No support requests yet", "When you send one it will be tracked here.")}</section>`];
  },
};

function threadHtml() {
  const { messages } = groupData();
  if (!messages.length) return empty("messages", "No messages yet", "Send a message to start the conversation.");
  let last = "", out = "";
  messages.forEach(m => {
    const day = date(m.created_at);
    if (day !== last) { out += `<div class="day-sep"><span>${day}</span></div>`; last = day; }
    const mine = m.sender_type !== "admin";
    out += `<div class="bubble-row ${mine ? "mine" : "theirs"}"><div class="bubble"><div class="bubble-who">${mine ? "You" : "Flowline Studio"}</div><div class="bubble-text">${esc(m.body)}</div><time>${new Date(m.created_at).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" })}</time></div></div>`;
  });
  return out;
}
function paintThread(stick) {
  const t = $("#thread"); if (!t) return;
  const nearBottom = t.scrollHeight - t.scrollTop - t.clientHeight < 80;
  t.innerHTML = threadHtml();
  if (stick || nearBottom) t.scrollTop = t.scrollHeight;
}
function filesHtml() {
  const { files } = groupData();
  const q = state.filters.files.trim().toLowerCase();
  const list = files.filter(f => !q || String(f.file_name || "").toLowerCase().includes(q)).sort(byDateDesc);
  if (!list.length) return q ? empty("search", "No files match", "Try a different search.") : empty("files", "No files shared yet", "Files your team shares will appear here.");
  return list.map(f => {
    const ext = (String(f.file_name || "").split(".").pop() || "file").slice(0, 4).toUpperCase();
    const url = safeUrl(f.url || f.file_url || f.download_url || f.signed_url);
    return `<div class="list-row"><div class="file-ic">${esc(ext)}</div><div class="grow"><div class="list-title">${esc(f.file_name)}</div><div class="list-meta">Added ${date(f.created_at)}</div></div>${url ? `<a class="btn sm" href="${esc(url)}" target="_blank" rel="noopener">${icon("download", 15)} Download</a>` : badge("shared", "Shared")}</div>`;
  }).join("");
}
function invoicesHtml() {
  const { invoices } = groupData();
  const f = state.filters.invoices;
  const list = invoices.filter(i => f === "all" || (f === "outstanding" ? outstanding(i) : i.status === "paid")).sort(byDateDesc);
  if (!list.length) return empty("invoices", f === "all" ? "No invoices yet" : "Nothing here", f === "all" ? "Invoices will appear here when they’re issued." : "No invoices match this filter.");
  return list.map(i => {
    const od = isOverdue(i), url = safeUrl(i.payment_url);
    return `<div class="list-row invoice"><div class="grow"><div class="list-title">${esc(i.invoice_number)} · ${esc(i.description || "Project invoice")}</div><div class="list-meta">Due ${date(i.due_date)}${od && i.status !== "overdue" ? " · past due" : ""}</div></div><div class="inv-right"><strong>${money(i.amount, i.currency)}</strong>${badge(od ? "overdue" : i.status)}</div><div class="inv-actions">${url && outstanding(i) ? `<a class="btn primary sm" target="_blank" rel="noopener" href="${esc(url)}">Pay now</a>` : ""}<button class="icon-btn" data-print="${esc(i.id)}" aria-label="Print invoice ${esc(i.invoice_number)}" title="Print">${icon("print", 16)}</button></div></div>`;
  }).join("");
}
function approvalsHtml() {
  const { approvals } = groupData();
  const pend = state.filters.approvals === "pending";
  const list = approvals.filter(a => pend ? a.status === "pending" : a.status !== "pending").sort(byDateDesc);
  if (!list.length) return pend ? empty("approvals", "Nothing to approve", "There are no approvals waiting for you.") : empty("clock", "No history yet", "Items you’ve responded to will show here.");
  return list.map(a => `<div class="approval"><div class="approval-top"><div><div class="list-title">${esc(a.title)}</div>${a.description ? `<p class="approval-desc">${esc(a.description)}</p>` : ""}</div>${badge(a.status)}</div>${a.response ? `<p class="approval-resp"><strong>Your note:</strong> ${esc(a.response)}</p>` : ""}${a.status === "pending" ? `<div class="approval-actions"><button class="btn primary sm" data-approve="${esc(a.id)}">${icon("check", 15)} Approve</button><button class="btn sm" data-changes="${esc(a.id)}">Request changes</button></div>` : ""}</div>`).join("");
}

const wire = {
  messages() {
    const t = $("#thread"); if (t) t.scrollTop = t.scrollHeight;
    const ta = $("#message-body"), form = $("#message-form");
    const grow = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 160) + "px"; };
    ta.addEventListener("input", grow);
    ta.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
    form.onsubmit = async e => {
      e.preventDefault();
      const body = ta.value.trim(); if (!body) return;
      const btn = $("#send-btn"); btn.disabled = true;
      try {
        await call("send_message", { body, project_id: groupData().project?.id || null });
        ta.value = ""; grow();
        const d = await call("client_portal"); state.data = d; state.client = d.client;
        paintThread(true); updateBadges();
      } catch (err) { toast(err.message, "err"); }
      finally { btn.disabled = false; ta.focus(); }
    };
  },
  files() {
    $("#file-search").oninput = e => { state.filters.files = e.target.value; $("#file-list").innerHTML = filesHtml(); };
  },
  invoices() {
    $$("[data-inv-filter]").forEach(b => b.onclick = () => { state.filters.invoices = b.dataset.invFilter; renderView("invoices"); });
    $$("[data-print]").forEach(b => b.onclick = () => printInvoice(b.dataset.print));
  },
  approvals() {
    $$("[data-appr-filter]").forEach(b => b.onclick = () => { state.filters.approvals = b.dataset.apprFilter; renderView("approvals"); });
    $$("[data-approve]").forEach(b => b.onclick = () => {
      const a = groupData().approvals.find(x => String(x.id) === b.dataset.approve);
      confirmModal({ title: "Approve this item?", text: `You’re approving “${a?.title || "this item"}”. The team will be notified.`, confirm: "Approve", onConfirm: () => respondApproval(b.dataset.approve, "approved", "") });
    });
    $$("[data-changes]").forEach(b => b.onclick = () => {
      const a = groupData().approvals.find(x => String(x.id) === b.dataset.changes);
      formModal({ title: "Request changes", intro: a ? `What would you like changed on “${a.title}”?` : "", fields: [{ name: "note", label: "Your feedback", type: "textarea", required: true, placeholder: "Describe the changes you’d like…", rows: 5 }], submit: "Send feedback", onSubmit: v => respondApproval(b.dataset.changes, "changes_requested", v.note.trim()) });
    });
  },
  support() {
    $("#support-form").onsubmit = async e => {
      e.preventDefault();
      const btn = $(".btn.primary", e.target); btn.disabled = true;
      try { await call("create_support", { subject: $("#support-subject").value.trim(), message: $("#support-message").value.trim(), project_id: groupData().project?.id || null }); toast("Support request sent"); await refreshData(); renderView("support"); }
      catch (err) { toast(err.message, "err"); btn.disabled = false; }
    };
  },
};
async function respondApproval(id, status, response) {
  await call("respond_approval", { approval_id: id, status, response });
  toast(status === "approved" ? "Approved — thank you" : "Your feedback was sent");
  await refreshData(); renderView("approvals");
}
async function refreshData() { const d = await call("client_portal"); state.data = d; state.client = d.client; }

function printInvoice(id) {
  const i = groupData().invoices.find(x => String(x.id) === String(id)); if (!i) return;
  const w = window.open("", "_blank");
  if (!w) { toast("Allow pop-ups to print this invoice.", "err"); return; }
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(i.invoice_number)}</title><style>body{font:14px/1.6 Inter,Arial,sans-serif;color:#111;margin:56px auto;max-width:640px}h1{font-size:12px;letter-spacing:4px;margin:0}small{letter-spacing:5px;font-size:9px;color:#555}hr{border:0;border-top:1px solid #ddd;margin:28px 0}table{width:100%;border-collapse:collapse}td{padding:10px 0;border-bottom:1px solid #eee}td:last-child{text-align:right}.total{font-size:22px;font-weight:700}.muted{color:#666}</style></head><body><h1>FLOWLINE</h1><small>STUDIO</small><hr><p class="muted">Invoice</p><h2 style="margin:0 0 4px">${esc(i.invoice_number)}</h2><p class="muted">Billed to ${esc(state.client?.name || "")}${state.client?.company_name ? " · " + esc(state.client.company_name) : ""}</p><table><tr><td>Description</td><td>${esc(i.description || "Project invoice")}</td></tr><tr><td>Due date</td><td>${date(i.due_date)}</td></tr><tr><td>Status</td><td>${esc(label(i.status))}</td></tr><tr><td class="total">Amount</td><td class="total">${money(i.amount, i.currency)}</td></tr></table><hr><p class="muted">Questions? ${SUPPORT_EMAIL}</p></body></html>`);
  w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
}

/* ---------- live refresh ---------- */
function startPolling() {
  stopPolling();
  state.poll = setInterval(async () => {
    if (document.hidden || !state.token || state.admin) return;
    try {
      const before = JSON.stringify(state.data), prevAdminMsgs = (state.data?.messages || []).filter(m => m.sender_type === "admin").length;
      const d = await call("client_portal");
      if (JSON.stringify(d) === before) return;
      state.data = d; state.client = d.client;
      updateBadges();
      const adminMsgs = (d.messages || []).filter(m => m.sender_type === "admin").length;
      if (adminMsgs > prevAdminMsgs && state.view !== "messages") toast("New message from Flowline Studio");
      if (state.view === "messages") paintThread(false);
      else if (!$(".modal-backdrop") && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")) { const y = scrollY; renderView(state.view); scrollTo({ top: y }); }
    } catch {}
  }, 30000);
}
function stopPolling() { if (state.poll) clearInterval(state.poll); state.poll = null; }

/* ---------- admin ---------- */
async function loadAdmin() { const d = await call("admin_dashboard", {}, true); state.adminData = d; state.admin = true; renderAdmin(); }
function renderAdmin() {
  const d = state.adminData;
  document.title = "Studio workspace — Flowline Studio";
  const q = state.adminQ.trim().toLowerCase();
  $("#app").innerHTML = `<div class="app-shell"><header class="topbar">${brand()}<div class="user-chip"><span class="user-name">Studio administration</span>${themeButton()}<button class="btn sm" id="admin-out">Sign out</button></div></header><main class="admin-layout"><div class="page-heading"><div><h1>Client workspace</h1><p>Manage access codes, projects and client activity.</p></div><button class="btn primary" id="new-client">${icon("plus", 16)} Add client</button></div>
  <section class="card-grid"><div class="stat-card static"><div class="muted-label">Total clients</div><div class="stat-value">${d.clients.length}</div></div><div class="stat-card static"><div class="muted-label">Active projects</div><div class="stat-value">${d.projects.filter(p => p.status !== "completed").length}</div></div><div class="stat-card static"><div class="muted-label">Pending approvals</div><div class="stat-value">${d.approvals.filter(a => a.status === "pending").length}</div></div></section>
  <div class="toolbar"><div class="search wide"><span>${icon("search", 15)}</span><input id="admin-search" type="search" placeholder="Search clients and projects" value="${esc(state.adminQ)}" aria-label="Search clients and projects"></div></div>
  <section class="panel"><div class="panel-head"><h2>Clients</h2><span class="muted-label">ACCESS MANAGEMENT</span></div><div class="table-wrap" id="client-table">${clientTable(d, q)}</div></section>
  <section class="panel"><div class="panel-head"><h2>All projects</h2></div><div class="table-wrap" id="project-table">${projectTable(d, q)}</div></section></main></div>`;
  wireTheme();
  $("#admin-out").onclick = () => { state.admin = false; state.adminCode = null; state.adminData = null; safe.del("sessionStorage", "flowline_admin"); loginScreen(); };
  $("#new-client").onclick = createClient;
  $("#admin-search").oninput = e => { state.adminQ = e.target.value; const qq = state.adminQ.trim().toLowerCase(); $("#client-table").innerHTML = clientTable(d, qq); $("#project-table").innerHTML = projectTable(d, qq); wireAdminTables(); };
  wireAdminTables();
}
function clientTable(d, q) {
  const rows = d.clients.filter(c => !q || [c.name, c.company_name, c.contact_email].some(v => String(v || "").toLowerCase().includes(q)));
  return `<table><thead><tr><th>Client</th><th>Company</th><th>Projects</th><th>Access</th><th>Actions</th></tr></thead><tbody>${rows.map(c => `<tr><td><strong>${esc(c.name)}</strong><div class="list-meta">${esc(c.contact_email || "")}</div></td><td>${esc(c.company_name || "—")}</td><td>${d.projects.filter(p => p.client_id === c.id).length}</td><td>${c.is_active ? badge("completed", "Active") : badge("on_hold", "Disabled")}</td><td class="actions"><button class="btn sm" data-toggle-client="${esc(c.id)}">${c.is_active ? "Disable" : "Enable"}</button><button class="btn sm" data-add-project="${esc(c.id)}">Add project</button><button class="btn sm" data-reset-code="${esc(c.id)}">Reset code</button></td></tr>`).join("") || `<tr><td colspan="5" class="muted">${q ? "No clients match your search." : "No clients added yet."}</td></tr>`}</tbody></table>`;
}
function projectTable(d, q) {
  const rows = d.projects.filter(p => { const cn = d.clients.find(c => c.id === p.client_id)?.name || ""; return !q || [p.name, cn, p.service_type].some(v => String(v || "").toLowerCase().includes(q)); });
  return `<table><thead><tr><th>Project</th><th>Client</th><th>Status</th><th>Progress</th><th>Action</th></tr></thead><tbody>${rows.map(p => `<tr><td><strong>${esc(p.name)}</strong><div class="list-meta">${esc(p.service_type || "")}</div></td><td>${esc(d.clients.find(c => c.id === p.client_id)?.name || "—")}</td><td>${badge(p.status)}</td><td><div class="mini-bar"><span style="width:${pct(p.progress_percent)}%"></span></div><span class="list-meta">${pct(p.progress_percent)}%</span></td><td class="actions"><button class="btn sm" data-update-project="${esc(p.id)}">Update</button></td></tr>`).join("") || `<tr><td colspan="5" class="muted">${q ? "No projects match your search." : "No projects yet."}</td></tr>`}</tbody></table>`;
}
function wireAdminTables() {
  const d = state.adminData;
  $$("[data-add-project]").forEach(b => b.onclick = () => createProject(b.dataset.addProject));
  $$("[data-toggle-client]").forEach(b => b.onclick = () => {
    const c = d.clients.find(x => String(x.id) === b.dataset.toggleClient);
    const run = async () => { await call("toggle_client", { client_id: b.dataset.toggleClient }, true); toast(c?.is_active ? "Client disabled" : "Client enabled"); await loadAdmin(); };
    if (c?.is_active) confirmModal({ title: "Disable this client?", text: `${c.name} will no longer be able to sign in with their access code. You can re-enable them at any time.`, confirm: "Disable access", danger: true, onConfirm: run });
    else run().catch(e => toast(e.message, "err"));
  });
  $$("[data-reset-code]").forEach(b => b.onclick = () => {
    const c = d.clients.find(x => String(x.id) === b.dataset.resetCode);
    confirmModal({ title: "Reset access code?", text: `${c?.name || "This client"}’s current code will stop working and a new one will be generated.`, confirm: "Reset code", danger: true, onConfirm: async () => { const r = await call("reset_client_code", { client_id: b.dataset.resetCode }, true); await loadAdmin(); setTimeout(() => codeModal({ title: "New access code", intro: `New access code for ${c?.name || "the client"}:`, code: r.code }), 50); } });
  });
  $$("[data-update-project]").forEach(b => b.onclick = () => updateProject(b.dataset.updateProject));
}
function createClient() {
  formModal({ title: "Add client", intro: "Create a client and generate their private access code.", submit: "Create client",
    fields: [{ name: "name", label: "Full name", required: true }, { name: "company_name", label: "Company (optional)" }, { name: "contact_email", label: "Email (optional)", type: "email" }],
    onSubmit: async v => { const r = await call("create_client", { name: v.name.trim(), company_name: v.company_name.trim(), contact_email: v.contact_email.trim() }, true); await loadAdmin(); setTimeout(() => codeModal({ title: "Client created", intro: `Access code for ${v.name.trim()}:`, code: r.code }), 50); } });
}
function createProject(client_id) {
  formModal({ title: "Add project", submit: "Create project",
    fields: [{ name: "name", label: "Project name", required: true }, { name: "service_type", label: "Service type", list: ["Business website", "Brand system", "Web app", "Video", "Motion graphics", "Systems & automation"], placeholder: "e.g. Business website" }],
    onSubmit: async v => { await call("create_project", { client_id, name: v.name.trim(), service_type: v.service_type.trim() }, true); toast("Project created"); await loadAdmin(); } });
}
function updateProject(project_id) {
  const p = state.adminData.projects.find(x => String(x.id) === String(project_id)) || {};
  formModal({ title: "Update project", intro: p.name ? p.name : "", submit: "Post update",
    fields: [
      { name: "progress_percent", label: "Progress", type: "range", value: pct(p.progress_percent) },
      { name: "status", label: "Status", type: "select", value: p.status || "in_progress", options: [["planning", "Planning"], ["in_progress", "In progress"], ["review", "In review"], ["completed", "Completed"], ["on_hold", "On hold"]] },
      { name: "title", label: "Update title", value: "Project progress update", required: true },
      { name: "body", label: "Details (shown to the client)", type: "textarea", rows: 4 },
    ],
    onSubmit: async v => { await call("update_project", { project_id, progress_percent: Number(v.progress_percent), status: v.status, title: v.title.trim(), body: (v.body || "").trim() }, true); toast("Project updated"); await loadAdmin(); } });
}

/* ---------- boot ---------- */
async function boot() {
  initTheme();
  if (state.token) {
    bootScreen();
    try { await loadClient(); return; }
    catch { state.token = null; safe.del("sessionStorage", "flowline_session"); safe.del("localStorage", "flowline_session"); }
  }
  if (state.adminCode) {
    bootScreen();
    try { await call("admin_login", { code: state.adminCode }); await loadAdmin(); return; }
    catch { state.adminCode = null; safe.del("sessionStorage", "flowline_admin"); }
  }
  loginScreen();
}
boot();
