/* Flowline Studio client portal
   Talks to the portal-api edge function (Supabase). */
const API = "https://ajouqrblnocyancldrsn.supabase.co/functions/v1/portal-api";
const SUPABASE_KEY = "sb_publishable_5viIGCWuc6y4IHU8JKfzUg_5VusuTaw"; // publishable key, safe in the browser (used for storage uploads)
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
  adminCode: safe.get("localStorage", "flowline_admin") || safe.get("sessionStorage", "flowline_admin"),
  admin: false,
  view: "overview",
  filters: { invoices: "all", approvals: "pending", files: "" },
  adminQ: "",
  adminData: null,
  adminClient: null,
  adminTab: "messages",
  busy: false,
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
  if (["pending", "review", "unpaid", "sent", "partially_paid", "changes_requested", "open"].includes(s)) return "warn";
  if (["in_progress", "planning", "shared"].includes(s)) return "info";
  return "neutral";
}
const badge = (status, text) => `<span class="badge ${tone(status)}">${esc(text || label(status))}</span>`;

const outstanding = i => ["unpaid", "sent", "overdue", "partially_paid"].includes(i.status);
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

/* ---------- fixed light theme ---------- */
function initTheme() {
  document.documentElement.dataset.theme = "light";
  const m = $('meta[name="theme-color"]');
  if (m) m.content = "#ffffff";
}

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
  else input = `<input id="${id}" name="${f.name}" type="${f.type || "text"}"${f.step ? ` step="${f.step}" min="0"` : ""}${req}${ph}${f.list ? ` list="${id}-list"` : ""} value="${val}" autocomplete="off">${f.list ? `<datalist id="${id}-list">${f.list.map(o => `<option value="${esc(o)}">`).join("")}</datalist>` : ""}`;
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
  $("#app").innerHTML = `<main class="auth-shell"><section class="auth-card"><div class="auth-top">${brand()}</div><div class="auth-copy"><div class="eyebrow">CLIENT ACCESS</div><h1>Your project,<br><span>all in one place.</span></h1><p>Sign in with the private access code supplied by Flowline Studio.</p></div><form id="client-login" class="login-form"><label for="access-code">Your access code</label><input id="access-code" autocomplete="one-time-code" autocapitalize="off" spellcheck="false" placeholder="Enter your client code" required /><label class="remember-option"><input id="remember-device" type="checkbox" checked /><span>Remember me on this device</span></label><button class="btn primary lg">Continue ${icon("arrow", 16)}</button><p class="form-error" id="login-error" aria-live="polite"></p></form><div class="auth-foot"><span>Need help accessing your account?</span><a href="mailto:${SUPPORT_EMAIL}">Contact support</a><span class="admin-access"><a href="#" id="admin-link">Studio admin access →</a></span></div></section>${authSide("client")}</main>`;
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
  $("#app").innerHTML = `<main class="auth-shell"><section class="auth-card"><div class="auth-top">${brand()}</div><div class="auth-copy"><div class="eyebrow">TEAM ACCESS</div><h1>Studio<br><span>workspace.</span></h1><p>Sign in to manage client access, projects and updates.</p></div><form id="admin-login" class="login-form"><label for="admin-code">Administrator code</label><input id="admin-code" type="password" autocomplete="current-password" placeholder="Enter admin code" required /><label class="remember-option"><input id="remember-admin" type="checkbox" checked /><span>Remember this device</span></label><button class="btn primary lg">Open workspace ${icon("arrow", 16)}</button><p class="form-error" id="login-error" aria-live="polite"></p></form><div class="auth-foot"><a href="#" id="back-login">← Back to client access</a></div></section>${authSide("admin")}</main>`;
  $("#back-login").onclick = e => { e.preventDefault(); loginScreen(); };
  $("#admin-login").onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter || $(".btn.primary", e.target); b.disabled = true;
    try { const code = $("#admin-code").value.trim(); await call("admin_login", { code }); state.adminCode = code; state.admin = true; safe.set($("#remember-admin").checked ? "localStorage" : "sessionStorage", "flowline_admin", code); if ($("#remember-admin").checked) safe.del("sessionStorage", "flowline_admin"); await loadAdmin(); }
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
    messages: (d.messages || []).filter(m => m.sender_type === "admin" && !m.read_at).length,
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
  $("#app").innerHTML = `<div class="app-shell"><header class="topbar">${brand()}<div class="user-chip"><span class="user-name">${esc(name)}</span><span class="avatar">${esc(name.slice(0, 1).toUpperCase())}</span><button class="btn sm" id="logout">Sign out</button></div></header><div class="layout"><nav class="sidebar" aria-label="Portal sections"><div class="nav-caption">WORKSPACE</div>${VIEWS.map(v => navBtn(v[0], v[1], v[2], active)).join("")}</nav><main class="content" id="main"><div class="page-heading"><div><h1>${title}</h1><p>${subtitle}</p></div></div>${body}</main></div></div>`;
  $("#logout").onclick = signOut;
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
      `<section class="panel"><div class="panel-head"><h2>Shared files</h2><div class="head-tools"><button class="btn primary sm" id="client-upload-btn" type="button">${icon("plus", 15)} Upload file</button><input type="file" id="client-file-input" class="sr-only" multiple tabindex="-1"><div class="search"><span>${icon("search", 15)}</span><input id="file-search" type="search" placeholder="Search files" value="${esc(state.filters.files)}" aria-label="Search files"></div></div></div><div id="upload-status" aria-live="polite"></div><div id="file-list">${filesHtml()}</div></section>`];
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
  if (!list.length) return q ? empty("search", "No files match", "Try a different search.") : empty("files", "No files yet", "Files your team shares will appear here. You can upload files for us too.");
  return list.map(f => {
    const ext = (String(f.file_name || "").split(".").pop() || "file").slice(0, 4).toUpperCase();
    return `<div class="list-row"><div class="file-ic">${esc(ext)}</div><div class="grow"><div class="list-title">${esc(f.file_name)}</div><div class="list-meta">${esc(fileRowMeta(f, false))}</div></div><button class="btn sm" data-download="${esc(f.id)}">${icon("download", 15)} Download</button></div>`;
  }).join("");
}
function fmtSize(n) {
  n = Number(n || 0); if (!n) return "";
  return n < 1024 ? n + " B" : n < 1048576 ? Math.round(n / 1024) + " KB" : (n / 1048576).toFixed(1) + " MB";
}
function fileRowMeta(f, admin) {
  const who = f.uploaded_by === "client" ? (admin ? "Uploaded by client" : "Uploaded by you") : (admin ? "Shared by you" : "Shared by Flowline");
  return [fmtSize(f.file_size), who, date(f.created_at)].filter(Boolean).join(" · ");
}
async function downloadFile(id, admin, btn) {
  if (btn) btn.disabled = true;
  try {
    const r = await call(admin ? "admin_file_url" : "client_file_url", { file_id: id }, admin);
    const a = document.createElement("a"); a.href = r.url; a.rel = "noopener"; document.body.append(a); a.click(); a.remove();
  } catch (e) { toast(e.message, "err"); }
  finally { if (btn) setTimeout(() => { btn.disabled = false; }, 800); }
}
function wireUpload(btn, input, dropEl, handler) {
  btn.onclick = () => input.click();
  input.onchange = () => { const fl = Array.from(input.files || []); input.value = ""; if (fl.length) handler(fl); };
  ["dragenter", "dragover"].forEach(ev => dropEl.addEventListener(ev, e => { if (e.dataTransfer?.types?.includes("Files")) { e.preventDefault(); dropEl.classList.add("dragging"); } }));
  ["dragleave", "drop"].forEach(ev => dropEl.addEventListener(ev, e => { if (ev === "drop") e.preventDefault(); if (ev === "dragleave" && dropEl.contains(e.relatedTarget)) return; dropEl.classList.remove("dragging"); }));
  dropEl.addEventListener("drop", e => { const fl = Array.from(e.dataTransfer?.files || []); if (fl.length) handler(fl); });
}
/* Uploads files straight to private storage via signed URLs. Returns true if any succeeded. */
async function uploadFiles(fileList, opts, statusEl) {
  const MAX = 25 * 1024 * 1024;
  let okCount = 0;
  state.busy = true;
  const line = (n, f, text, cls) => { let el = statusEl.querySelector(`[data-up="${n}"]`); if (!el) { el = document.createElement("div"); el.dataset.up = n; statusEl.append(el); } el.className = "upload-line " + (cls || ""); el.textContent = f.name + " — " + text; };
  statusEl.innerHTML = "";
  for (let n = 0; n < fileList.length; n++) {
    const f = fileList[n];
    if (f.size > MAX) { line(n, f, "too large (25 MB max)", "err"); continue; }
    if (!f.size) { line(n, f, "file is empty", "err"); continue; }
    line(n, f, "uploading…");
    let rec = null;
    try {
      const payload = { file_name: f.name, file_size: f.size, content_type: f.type || "application/octet-stream" };
      if (opts.admin) { payload.client_id = opts.clientId; if (opts.projectId) payload.project_id = opts.projectId; }
      rec = await call(opts.admin ? "admin_file_upload" : "client_file_upload", payload, opts.admin);
      const fd = new FormData(); fd.append("cacheControl", "3600"); fd.append("", f);
      const res = await fetch(rec.upload.signedUrl, { method: "PUT", headers: { apikey: SUPABASE_KEY, "x-upsert": "false" }, body: fd });
      if (!res.ok) throw new Error("The upload didn't finish. Please try again.");
      okCount++; line(n, f, "uploaded", "ok");
    } catch (e) {
      line(n, f, e.message || "failed", "err");
      if (rec?.file?.id) (opts.admin ? call("admin_file_delete", { file_id: rec.file.id }, true) : call("client_file_abort", { file_id: rec.file.id })).catch(() => {});
    }
  }
  state.busy = false;
  if (okCount) toast(okCount === 1 ? "File uploaded" : okCount + " files uploaded");
  return okCount > 0;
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
  return list.map(a => `<div class="approval"><div class="approval-top"><div><div class="list-title">${esc(a.title)}</div>${a.description ? `<p class="approval-desc">${esc(a.description)}</p>` : ""}</div>${badge(a.status)}</div>${a.client_response ? `<p class="approval-resp"><strong>Your note:</strong> ${esc(a.client_response)}</p>` : ""}${a.status === "pending" ? `<div class="approval-actions"><button class="btn primary sm" data-approve="${esc(a.id)}">${icon("check", 15)} Approve</button><button class="btn sm" data-changes="${esc(a.id)}">Request changes</button></div>` : ""}</div>`).join("");
}

const wire = {
  messages() {
    const t = $("#thread"); if (t) t.scrollTop = t.scrollHeight;
    markClientRead();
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
    $("#file-list").onclick = e => { const b = e.target.closest("[data-download]"); if (b) downloadFile(b.dataset.download, false, b); };
    wireUpload($("#client-upload-btn"), $("#client-file-input"), $("#main .panel"), async fl => {
      const ok = await uploadFiles(fl, { admin: false, projectId: groupData().project?.id }, $("#upload-status"));
      if (ok) { await refreshData(); $("#file-list").innerHTML = filesHtml(); updateBadges(); }
    });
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
function markClientRead() {
  const un = (state.data?.messages || []).filter(m => m.sender_type === "admin" && !m.read_at);
  if (!un.length) return;
  const now = new Date().toISOString();
  un.forEach(m => { m.read_at = now; });
  call("mark_messages_read").catch(() => {});
  updateBadges();
}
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
      if (state.view === "messages") { paintThread(false); markClientRead(); }
      else if (!$(".modal-backdrop") && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")) { const y = scrollY; renderView(state.view); scrollTo({ top: y }); }
    } catch {}
  }, 30000);
}
function stopPolling() { if (state.poll) clearInterval(state.poll); state.poll = null; }

/* ---------- admin ---------- */
const ADMIN_TABS = [["messages", "Messages"], ["projects", "Projects"], ["invoices", "Invoices"], ["approvals", "Approvals"], ["files", "Files"], ["support", "Support"]];
const HOT_TABS = new Set(["messages", "approvals", "support"]);
const PROJECT_STATUS_OPTS = [["planning", "Planning"], ["in_progress", "In progress"], ["review", "In review"], ["completed", "Completed"], ["on_hold", "On hold"]];
const INVOICE_STATUS_OPTS = [["unpaid", "Unpaid"], ["sent", "Sent"], ["partially_paid", "Partially paid"], ["paid", "Paid"], ["overdue", "Overdue"], ["cancelled", "Cancelled"], ["draft", "Draft (hidden from client)"]];
const SUPPORT_STATUS_OPTS = [["open", "Open"], ["in_progress", "In progress"], ["resolved", "Resolved"], ["closed", "Closed"]];
const CURRENCIES = ["ZAR", "USD", "EUR", "GBP"];
const SERVICE_TYPES = ["Business website", "Brand system", "Web app", "Video", "Motion graphics", "Systems & automation"];

const clientOf = (d, id) => d.clients.find(c => c.id === id);
const isClientUnread = m => m.sender_type === "client" && !m.read_at;
const unreadFor = (d, id) => d.messages.filter(m => m.client_id === id && isClientUnread(m)).length;
const unreadAll = d => d.messages.filter(isClientUnread).length;
function adminCounts(d, id) {
  return {
    messages: unreadFor(d, id),
    projects: d.projects.filter(p => p.client_id === id).length,
    invoices: d.invoices.filter(i => i.client_id === id && outstanding(i)).length,
    approvals: d.approvals.filter(a => a.client_id === id && a.status === "pending").length,
    files: d.files.filter(f => f.client_id === id).length,
    support: d.support.filter(s => s.client_id === id && (s.status === "open" || s.status === "in_progress")).length,
  };
}
function adminRoute() {
  const m = location.hash.match(/^#\/admin\/([0-9a-fA-F-]{36})(?:\/([a-z]+))?/);
  return m ? { id: m[1], tab: ADMIN_TABS.some(t => t[0] === m[2]) ? m[2] : "messages" } : null;
}
function syncAdminRoute() {
  const r = adminRoute();
  if (r && clientOf(state.adminData, r.id)) { state.adminClient = r.id; state.adminTab = r.tab; }
  else state.adminClient = null;
}
window.addEventListener("hashchange", () => {
  if (!state.admin || !state.adminData) return;
  const prev = state.adminClient, prevTab = state.adminTab;
  syncAdminRoute();
  if (state.adminClient !== prev || (state.adminClient && state.adminTab !== prevTab)) renderAdmin();
});

async function loadAdmin() {
  state.adminData = await call("admin_dashboard", {}, true);
  state.admin = true;
  syncAdminRoute();
  renderAdmin();
  startAdminPolling();
}
async function reloadAdmin() { state.adminData = await call("admin_dashboard", {}, true); renderAdmin(true); }
function adminSignOut() {
  stopPolling();
  state.admin = false; state.adminCode = null; state.adminData = null; state.adminClient = null;
  safe.del("sessionStorage", "flowline_admin"); safe.del("localStorage", "flowline_admin");
  history.replaceState(null, "", location.pathname);
  loginScreen();
}

function startAdminPolling() {
  stopPolling();
  state.poll = setInterval(async () => {
    if (document.hidden || !state.admin || !state.adminCode || state.busy) return;
    try {
      const before = JSON.stringify(state.adminData), prev = state.adminData;
      const d = await call("admin_dashboard", {}, true);
      if (JSON.stringify(d) === before) return;
      state.adminData = d;
      const viewing = state.adminClient && state.adminTab === "messages" ? state.adminClient : null;
      const fresh = d.clients.find(c => c.id !== viewing && unreadFor(d, c.id) > unreadFor(prev, c.id));
      if (fresh) toast("New message from " + fresh.name);
      if (viewing) { paintAdminThread(false); markAdminRead(viewing); }
      else if (!$(".modal-backdrop") && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")) renderAdmin(true);
    } catch {}
  }, 30000);
}
function markAdminRead(cid) {
  const un = state.adminData.messages.filter(m => m.client_id === cid && isClientUnread(m));
  if (!un.length) return;
  const now = new Date().toISOString();
  un.forEach(m => { m.read_at = now; });
  call("admin_mark_read", { client_id: cid }, true).catch(() => {});
  $$('.tab[href$="/messages"] .tab-count').forEach(el => el.remove());
}

function renderAdmin(keep) {
  const d = state.adminData;
  const c = state.adminClient ? clientOf(d, state.adminClient) : null;
  if (!c) state.adminClient = null;
  document.title = (c ? c.name + " · " : "") + "Studio workspace — Flowline Studio";
  const y = window.scrollY;
  $("#app").innerHTML = `<div class="app-shell"><header class="topbar">${brand()}<div class="user-chip"><span class="user-name">Studio administration</span><button class="btn sm" id="admin-out">Sign out</button></div></header><main class="admin-layout">${c ? clientDetail(d, c) : adminHome(d)}</main></div>`;
  $("#admin-out").onclick = adminSignOut;
  if (c) wireClientDetail(c); else wireAdminHome();
  window.scrollTo({ top: keep ? y : 0 });
}

/* --- admin home --- */
function attentionItems(d) {
  const items = [], byClient = {};
  d.messages.filter(isClientUnread).forEach(m => { (byClient[m.client_id] = byClient[m.client_id] || []).push(m); });
  Object.keys(byClient).forEach(cid => {
    const ms = byClient[cid].sort(byDateDesc);
    items.push({ at: ms[0].created_at, icon: "messages", title: `${ms.length} new ${ms.length === 1 ? "message" : "messages"} from ${clientOf(d, cid)?.name || "a client"}`, text: ms[0].body, cid, tab: "messages" });
  });
  d.support.filter(s => s.status === "open").forEach(s => items.push({ at: s.created_at, icon: "support", title: "Support request: " + s.subject, text: clientOf(d, s.client_id)?.name || "", cid: s.client_id, tab: "support" }));
  d.approvals.filter(a => a.status === "changes_requested").forEach(a => items.push({ at: a.responded_at || a.created_at, icon: "approvals", title: "Changes requested: " + a.title, text: a.client_response || "", cid: a.client_id, tab: "approvals" }));
  d.invoices.filter(isOverdue).forEach(i => items.push({ at: i.due_date || i.created_at, icon: "alert", title: `Overdue: ${i.invoice_number} (${money(i.amount, i.currency)})`, text: clientOf(d, i.client_id)?.name || "", cid: i.client_id, tab: "invoices" }));
  return items.filter(x => x.cid && clientOf(d, x.cid)).sort((a, b) => new Date(b.at) - new Date(a.at));
}
function adminHome(d) {
  const q = state.adminQ.trim().toLowerCase();
  const att = attentionItems(d);
  return `<div class="page-heading"><div><h1>Client workspace</h1><p>Manage clients, projects, invoices and conversations.</p></div><button class="btn primary" id="new-client">${icon("plus", 16)} Add client</button></div>
  <section class="card-grid four"><div class="stat-card static"><div class="muted-label">Total clients</div><div class="stat-value">${d.clients.length}</div></div><div class="stat-card static"><div class="muted-label">Active projects</div><div class="stat-value">${d.projects.filter(p => p.status !== "completed").length}</div></div><div class="stat-card static"><div class="muted-label">Unread messages</div><div class="stat-value">${unreadAll(d)}</div></div><div class="stat-card static"><div class="muted-label">Pending approvals</div><div class="stat-value">${d.approvals.filter(a => a.status === "pending").length}</div></div></section>
  <section class="panel"><div class="panel-head"><h2>Needs your attention</h2><span class="muted-label">${att.length} ${att.length === 1 ? "ITEM" : "ITEMS"}</span></div>${att.length ? `<ul class="feed">${att.slice(0, 8).map(x => `<li><button data-open-client="${esc(x.cid)}" data-open-tab="${x.tab}"><span class="feed-ic">${icon(x.icon, 16)}</span><span class="feed-tx"><strong>${esc(x.title)}</strong>${x.text ? `<small>${esc(x.text)}</small>` : ""}</span><time>${relTime(x.at)}</time></button></li>`).join("")}</ul>` : empty("check", "All clear", "No unread messages or open requests.")}</section>
  <div class="toolbar"><div class="search wide"><span>${icon("search", 15)}</span><input id="admin-search" type="search" placeholder="Search clients and projects" value="${esc(state.adminQ)}" aria-label="Search clients and projects"></div></div>
  <section class="panel"><div class="panel-head"><h2>Clients</h2><span class="muted-label">ACCESS MANAGEMENT</span></div><div class="table-wrap" id="client-table">${clientTable(d, q)}</div></section>
  <section class="panel"><div class="panel-head"><h2>All projects</h2></div><div class="table-wrap" id="project-table">${projectTable(d, q)}</div></section>`;
}
function clientTable(d, q) {
  const rows = d.clients.filter(c => !q || [c.name, c.company_name, c.contact_email].some(v => String(v || "").toLowerCase().includes(q)));
  return `<table><thead><tr><th>Client</th><th>Company</th><th>Projects</th><th>Activity</th><th>Access</th><th>Actions</th></tr></thead><tbody>${rows.map(c => {
    const n = adminCounts(d, c.id);
    const act = [n.messages ? `<span class="badge info">${n.messages} unread</span>` : "", n.approvals ? `<span class="badge warn">${n.approvals} to approve</span>` : "", n.support ? `<span class="badge warn">${n.support} support</span>` : ""].filter(Boolean).join(" ");
    return `<tr><td><button class="link-cell" data-open-client="${esc(c.id)}"><strong>${esc(c.name)}</strong></button><div class="list-meta">${esc(c.contact_email || "")}</div></td><td>${esc(c.company_name || "—")}</td><td>${n.projects}</td><td class="activity">${act || '<span class="list-meta">—</span>'}</td><td>${c.is_active ? badge("completed", "Active") : badge("on_hold", "Disabled")}</td><td class="actions"><button class="btn sm primary" data-open-client="${esc(c.id)}">Open</button><button class="btn sm" data-reset-code="${esc(c.id)}">Reset code</button><button class="btn sm" data-toggle-client="${esc(c.id)}">${c.is_active ? "Disable" : "Enable"}</button></td></tr>`;
  }).join("") || `<tr><td colspan="6" class="muted">${q ? "No clients match your search." : "No clients added yet."}</td></tr>`}</tbody></table>`;
}
function projectTable(d, q) {
  const rows = d.projects.filter(p => { const cn = clientOf(d, p.client_id)?.name || ""; return !q || [p.name, cn, p.service_type].some(v => String(v || "").toLowerCase().includes(q)); });
  return `<table><thead><tr><th>Project</th><th>Client</th><th>Status</th><th>Progress</th><th>Action</th></tr></thead><tbody>${rows.map(p => `<tr><td><strong>${esc(p.name)}</strong><div class="list-meta">${esc(p.service_type || "")}</div></td><td>${esc(clientOf(d, p.client_id)?.name || "—")}</td><td>${badge(p.status)}</td><td><div class="mini-bar"><span style="width:${pct(p.progress_percent)}%"></span></div><span class="list-meta">${pct(p.progress_percent)}%</span></td><td class="actions"><button class="btn sm" data-update-project="${esc(p.id)}">Update</button><button class="btn sm" data-edit-project="${esc(p.id)}">Edit</button></td></tr>`).join("") || `<tr><td colspan="5" class="muted">${q ? "No projects match your search." : "No projects yet."}</td></tr>`}</tbody></table>`;
}
function wireAdminHome() {
  const d = state.adminData;
  $("#new-client").onclick = createClient;
  $("#admin-search").oninput = e => {
    state.adminQ = e.target.value; const qq = state.adminQ.trim().toLowerCase();
    $("#client-table").innerHTML = clientTable(d, qq); $("#project-table").innerHTML = projectTable(d, qq); wireAdminTables();
  };
  wireAdminTables();
}

/* --- client detail --- */
function clientDetail(d, c) {
  const tab = state.adminTab, n = adminCounts(d, c.id);
  const contact = [c.company_name, c.contact_email, c.contact_phone].filter(Boolean).map(esc).join(" · ");
  return `<a class="back-link" href="#/admin">${icon("arrow", 14)} All clients</a>
  <div class="page-heading"><div><h1>${esc(c.name)}</h1><p>${contact || "No contact details yet"}${c.is_active ? "" : ` ${badge("on_hold", "Access disabled")}`}</p></div><div class="head-actions"><button class="btn sm" data-reset-code="${esc(c.id)}">Reset code</button><button class="btn sm" data-toggle-client="${esc(c.id)}">${c.is_active ? "Disable access" : "Enable access"}</button></div></div>
  <nav class="tabs" aria-label="Client sections">${ADMIN_TABS.map(t => `<a class="tab ${tab === t[0] ? "active" : ""}" href="#/admin/${esc(c.id)}/${t[0]}"${tab === t[0] ? ' aria-current="page"' : ""}>${t[1]}${n[t[0]] ? `<span class="tab-count ${HOT_TABS.has(t[0]) ? "hot" : ""}">${n[t[0]]}</span>` : ""}</a>`).join("")}</nav>
  <div id="admin-tab">${adminTabs[tab](d, c)}</div>`;
}
function adminThreadHtml(msgs, c) {
  if (!msgs.length) return empty("messages", "No messages yet", `Say hello to ${c.name} to start the conversation.`);
  let last = "", out = "";
  msgs.forEach(m => {
    const day = date(m.created_at);
    if (day !== last) { out += `<div class="day-sep"><span>${day}</span></div>`; last = day; }
    const mine = m.sender_type === "admin";
    out += `<div class="bubble-row ${mine ? "mine" : "theirs"}"><div class="bubble"><div class="bubble-who">${mine ? "You" : esc(c.name)}</div><div class="bubble-text">${esc(m.body)}</div><time>${new Date(m.created_at).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" })}</time></div></div>`;
  });
  return out;
}
function paintAdminThread(stick) {
  const t = $("#thread"), c = state.adminClient && clientOf(state.adminData, state.adminClient);
  if (!t || !c) return;
  const near = t.scrollHeight - t.scrollTop - t.clientHeight < 80;
  t.innerHTML = adminThreadHtml(state.adminData.messages.filter(m => m.client_id === c.id).sort(byDateAsc), c);
  if (stick || near) t.scrollTop = t.scrollHeight;
}
const adminTabs = {
  messages(d, c) {
    const msgs = d.messages.filter(m => m.client_id === c.id).sort(byDateAsc);
    return `<section class="panel chat"><div class="panel-head"><h2>Conversation with ${esc(c.name)}</h2></div><div class="thread" id="thread" role="log" aria-live="polite">${adminThreadHtml(msgs, c)}</div><form id="admin-message-form" class="composer"><label class="sr-only" for="admin-message-body">Reply</label><textarea id="admin-message-body" rows="1" required placeholder="Reply to ${esc(c.name)}…  (Enter to send, Shift+Enter for a new line)"></textarea><button class="btn primary" id="send-btn">${icon("send", 16)} <span>Send</span></button></form></section>`;
  },
  projects(d, c) {
    const ps = d.projects.filter(p => p.client_id === c.id);
    return `<section class="panel"><div class="panel-head"><h2>Projects</h2><button class="btn primary sm" data-add-project="${esc(c.id)}">${icon("plus", 15)} Add project</button></div>${ps.length ? ps.map(p => `<div class="list-row project-row"><div class="grow"><div class="list-title">${esc(p.name)}</div><div class="list-meta">${esc(p.service_type || "Project")}${p.target_date ? " · Target " + date(p.target_date) : ""}</div><div class="mini-bar wide"><span style="width:${pct(p.progress_percent)}%"></span></div></div><div class="inv-right">${badge(p.status)}<span class="list-meta">${pct(p.progress_percent)}% complete</span></div><div class="inv-actions"><button class="btn sm" data-update-project="${esc(p.id)}">Post update</button><button class="btn sm" data-edit-project="${esc(p.id)}">Edit</button></div></div>`).join("") : empty("project", "No projects yet", "Add a project so the client can follow its progress.")}</section>`;
  },
  invoices(d, c) {
    const list = d.invoices.filter(i => i.client_id === c.id).sort(byDateDesc);
    const due = list.filter(outstanding), paid = list.filter(i => i.status === "paid");
    return `<section class="card-grid"><div class="stat-card static"><div class="muted-label">Outstanding</div><div class="stat-value sm">${esc(sumByCurrency(due))}</div><div class="stat-sub">${due.length} ${due.length === 1 ? "invoice" : "invoices"}</div></div><div class="stat-card static"><div class="muted-label">Paid</div><div class="stat-value sm">${esc(sumByCurrency(paid))}</div><div class="stat-sub">${paid.length} ${paid.length === 1 ? "invoice" : "invoices"}</div></div><div class="stat-card static"><div class="muted-label">Total invoices</div><div class="stat-value sm">${list.length}</div><div class="stat-sub">All time</div></div></section>
    <section class="panel"><div class="panel-head"><h2>Invoices</h2><button class="btn primary sm" id="new-invoice">${icon("plus", 15)} New invoice</button></div>${list.length ? list.map(i => { const od = isOverdue(i); return `<div class="list-row invoice"><div class="grow"><div class="list-title">${esc(i.invoice_number)} · ${esc(i.description || "Invoice")}</div><div class="list-meta">Issued ${date(i.issue_date || i.created_at)} · Due ${date(i.due_date)}${i.payment_url ? " · payment link set" : ""}</div></div><div class="inv-right"><strong>${money(i.amount, i.currency)}</strong>${badge(od ? "overdue" : i.status)}</div><div class="inv-actions">${outstanding(i) ? `<button class="btn sm" data-mark-paid="${esc(i.id)}">Mark paid</button>` : ""}<button class="btn sm" data-edit-invoice="${esc(i.id)}">Edit</button></div></div>`; }).join("") : empty("invoices", "No invoices yet", "Create an invoice and it appears in the client's portal straight away.")}</section>`;
  },
  approvals(d, c) {
    const list = d.approvals.filter(a => a.client_id === c.id).sort(byDateDesc);
    return `<section class="panel"><div class="panel-head"><h2>Approvals</h2><button class="btn primary sm" id="new-approval">${icon("plus", 15)} Request approval</button></div>${list.length ? list.map(a => `<div class="approval"><div class="approval-top"><div><div class="list-title">${esc(a.title)}</div>${a.description ? `<p class="approval-desc">${esc(a.description)}</p>` : ""}<div class="list-meta">Requested ${date(a.created_at)}${a.responded_at ? " · Responded " + date(a.responded_at) : ""}</div></div>${badge(a.status)}</div>${a.client_response ? `<p class="approval-resp"><strong>Client note:</strong> ${esc(a.client_response)}</p>` : ""}</div>`).join("") : empty("approvals", "No approvals yet", "Ask the client to sign off on designs, copy or milestones.")}</section>`;
  },
  files(d, c) {
    const list = d.files.filter(f => f.client_id === c.id).sort(byDateDesc);
    return `<section class="panel"><div class="panel-head"><h2>Files</h2><div class="head-tools"><button class="btn primary sm" id="admin-upload-btn" type="button">${icon("plus", 15)} Upload file</button><input type="file" id="admin-file-input" class="sr-only" multiple tabindex="-1"></div></div><div id="upload-status" aria-live="polite"></div><div id="admin-file-list">${list.length ? list.map(f => `<div class="list-row"><div class="file-ic">${esc((String(f.file_name || "").split(".").pop() || "file").slice(0, 4).toUpperCase())}</div><div class="grow"><div class="list-title">${esc(f.file_name)}</div><div class="list-meta">${esc(fileRowMeta(f, true))}</div></div><div class="inv-actions"><button class="btn sm" data-download="${esc(f.id)}">${icon("download", 15)} Download</button><button class="icon-btn" data-delete-file="${esc(f.id)}" aria-label="Delete ${esc(f.file_name)}" title="Delete">${icon("x", 16)}</button></div></div>`).join("") : empty("files", "No files yet", "Upload deliverables for the client, or wait for them to share files with you.")}</div></section>`;
  },
  support(d, c) {
    const list = d.support.filter(s => s.client_id === c.id).sort(byDateDesc);
    return `<section class="panel"><div class="panel-head"><h2>Support requests</h2></div>${list.length ? list.map(s => `<div class="approval"><div class="approval-top"><div><div class="list-title">${esc(s.subject)}</div><p class="approval-desc support-msg">${esc(s.message)}</p><div class="list-meta">${date(s.created_at)} · ${esc(label(s.priority || "normal"))} priority</div></div><select class="inline-select" data-support-status="${esc(s.id)}" aria-label="Status of ${esc(s.subject)}">${SUPPORT_STATUS_OPTS.map(o => `<option value="${o[0]}"${o[0] === s.status ? " selected" : ""}>${o[1]}</option>`).join("")}</select></div></div>`).join("") : empty("support", "No support requests", "Requests the client sends from their portal will show up here.")}</section>`;
  },
};

function wireClientDetail(c) {
  wireAdminTables();
  adminWire[state.adminTab]?.(c);
}
const adminWire = {
  messages(c) {
    const t = $("#thread"); if (t) t.scrollTop = t.scrollHeight;
    markAdminRead(c.id);
    const ta = $("#admin-message-body"), form = $("#admin-message-form");
    const grow = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 160) + "px"; };
    ta.addEventListener("input", grow);
    ta.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
    form.onsubmit = async e => {
      e.preventDefault();
      const body = ta.value.trim(); if (!body) return;
      const btn = $("#send-btn"); btn.disabled = true;
      try {
        await call("admin_send_message", { client_id: c.id, body }, true);
        ta.value = ""; grow();
        state.adminData = await call("admin_dashboard", {}, true);
        paintAdminThread(true);
      } catch (err) { toast(err.message, "err"); }
      finally { btn.disabled = false; ta.focus(); }
    };
  },
  invoices(c) {
    $("#new-invoice").onclick = () => invoiceForm(c);
    $$("[data-edit-invoice]").forEach(b => b.onclick = () => invoiceForm(c, state.adminData.invoices.find(i => i.id === b.dataset.editInvoice)));
    $$("[data-mark-paid]").forEach(b => b.onclick = () => {
      const i = state.adminData.invoices.find(x => x.id === b.dataset.markPaid);
      confirmModal({ title: "Mark invoice as paid?", text: `${i?.invoice_number || "This invoice"} (${i ? money(i.amount, i.currency) : ""}) will show as paid in ${c.name}'s portal.`, confirm: "Mark paid",
        onConfirm: async () => { await call("admin_update_invoice", { invoice_id: b.dataset.markPaid, status: "paid" }, true); toast("Invoice marked as paid"); await reloadAdmin(); } });
    });
  },
  approvals(c) {
    $("#new-approval").onclick = () => formModal({ title: "Request approval", intro: `${c.name} will see this under Approvals and can approve it or ask for changes.`, submit: "Send request",
      fields: [{ name: "title", label: "What needs approval?", required: true, placeholder: "e.g. Homepage design v2" }, { name: "description", label: "Details (optional)", type: "textarea", rows: 4, placeholder: "Anything the client should look at or know…" }],
      onSubmit: async v => { await call("admin_create_approval", { client_id: c.id, title: v.title.trim(), description: (v.description || "").trim() }, true); toast("Approval requested"); await reloadAdmin(); } });
  },
  files(c) {
    const list = $("#admin-file-list");
    list.onclick = e => {
      const dl = e.target.closest("[data-download]"), del = e.target.closest("[data-delete-file]");
      if (dl) downloadFile(dl.dataset.download, true, dl);
      if (del) {
        const f = state.adminData.files.find(x => x.id === del.dataset.deleteFile);
        confirmModal({ title: "Delete this file?", text: `“${f?.file_name || "This file"}” will be removed for ${c.name} too. This can't be undone.`, confirm: "Delete file", danger: true,
          onConfirm: async () => { await call("admin_file_delete", { file_id: del.dataset.deleteFile }, true); toast("File deleted"); await reloadAdmin(); } });
      }
    };
    wireUpload($("#admin-upload-btn"), $("#admin-file-input"), list.closest(".panel"), async fl => {
      const ok = await uploadFiles(fl, { admin: true, clientId: c.id }, $("#upload-status"));
      if (ok) await reloadAdmin();
    });
  },
  support(c) {
    $$("[data-support-status]").forEach(sel => sel.onchange = async () => {
      sel.disabled = true;
      try { await call("admin_update_support", { support_id: sel.dataset.supportStatus, status: sel.value }, true); toast("Status updated"); await reloadAdmin(); }
      catch (err) { toast(err.message, "err"); sel.disabled = false; }
    });
  },
};

function wireAdminTables() {
  const d = state.adminData;
  $$("[data-open-client]").forEach(b => b.onclick = () => { location.hash = "#/admin/" + b.dataset.openClient + "/" + (b.dataset.openTab || "messages"); });
  $$("[data-add-project]").forEach(b => b.onclick = () => createProject(b.dataset.addProject));
  $$("[data-toggle-client]").forEach(b => b.onclick = () => {
    const c = clientOf(d, b.dataset.toggleClient);
    const run = async () => { await call("toggle_client", { client_id: b.dataset.toggleClient }, true); toast(c?.is_active ? "Client disabled" : "Client enabled"); await reloadAdmin(); };
    if (c?.is_active) confirmModal({ title: "Disable this client?", text: `${c.name} will no longer be able to sign in with their access code. You can re-enable them at any time.`, confirm: "Disable access", danger: true, onConfirm: run });
    else run().catch(e => toast(e.message, "err"));
  });
  $$("[data-reset-code]").forEach(b => b.onclick = () => {
    const c = clientOf(d, b.dataset.resetCode);
    confirmModal({ title: "Reset access code?", text: `${c?.name || "This client"}’s current code will stop working and a new one will be generated.`, confirm: "Reset code", danger: true, onConfirm: async () => { const r = await call("reset_client_code", { client_id: b.dataset.resetCode }, true); await reloadAdmin(); setTimeout(() => codeModal({ title: "New access code", intro: `New access code for ${c?.name || "the client"}:`, code: r.code }), 50); } });
  });
  $$("[data-update-project]").forEach(b => b.onclick = () => updateProject(b.dataset.updateProject));
  $$("[data-edit-project]").forEach(b => b.onclick = () => editProject(b.dataset.editProject));
}

/* --- admin forms --- */
function createClient() {
  formModal({ title: "Add client", intro: "Create a client and generate their private access code.", submit: "Create client",
    fields: [{ name: "name", label: "Full name", required: true }, { name: "company_name", label: "Company (optional)" }, { name: "contact_email", label: "Email (optional)", type: "email" }, { name: "contact_phone", label: "Phone (optional)", type: "tel" }],
    onSubmit: async v => { const r = await call("create_client", { name: v.name.trim(), company_name: v.company_name.trim(), contact_email: v.contact_email.trim(), contact_phone: (v.contact_phone || "").trim() }, true); await reloadAdmin(); setTimeout(() => codeModal({ title: "Client created", intro: `Access code for ${v.name.trim()}:`, code: r.code }), 50); } });
}
function createProject(client_id) {
  formModal({ title: "Add project", submit: "Create project",
    fields: [{ name: "name", label: "Project name", required: true }, { name: "service_type", label: "Service type", list: SERVICE_TYPES, placeholder: "e.g. Business website" }, { name: "target_date", label: "Target delivery date (optional)", type: "date" }],
    onSubmit: async v => { await call("create_project", { client_id, name: v.name.trim(), service_type: v.service_type.trim(), target_date: v.target_date || null }, true); toast("Project created"); await reloadAdmin(); } });
}
function editProject(project_id) {
  const p = state.adminData.projects.find(x => x.id === project_id) || {};
  formModal({ title: "Edit project details", intro: "Changes show on the client's project page.", submit: "Save changes",
    fields: [
      { name: "name", label: "Project name", required: true, value: p.name || "" },
      { name: "service_type", label: "Service type", list: SERVICE_TYPES, value: p.service_type || "" },
      { name: "description", label: "Description (optional)", type: "textarea", rows: 3, value: p.description || "" },
      { name: "start_date", label: "Start date", type: "date", value: p.start_date || "" },
      { name: "target_date", label: "Target delivery date", type: "date", value: p.target_date || "" },
      { name: "website_url", label: "Website address (optional)", value: p.website_url || "", placeholder: "https://…" },
    ],
    onSubmit: async v => { await call("edit_project", { project_id, name: v.name.trim(), service_type: v.service_type.trim(), description: (v.description || "").trim(), start_date: v.start_date || null, target_date: v.target_date || null, website_url: (v.website_url || "").trim() }, true); toast("Project saved"); await reloadAdmin(); } });
}
function updateProject(project_id) {
  const p = state.adminData.projects.find(x => String(x.id) === String(project_id)) || {};
  formModal({ title: "Update project", intro: p.name ? p.name : "", submit: "Post update",
    fields: [
      { name: "progress_percent", label: "Progress", type: "range", value: pct(p.progress_percent) },
      { name: "status", label: "Status", type: "select", value: p.status || "in_progress", options: PROJECT_STATUS_OPTS },
      { name: "title", label: "Update title", value: "Project progress update", required: true },
      { name: "body", label: "Details (shown to the client)", type: "textarea", rows: 4 },
    ],
    onSubmit: async v => { await call("update_project", { project_id, progress_percent: Number(v.progress_percent), status: v.status, title: v.title.trim(), body: (v.body || "").trim() }, true); toast("Project updated"); await reloadAdmin(); } });
}
function invoiceForm(c, inv) {
  const editing = !!inv, projects = state.adminData.projects.filter(p => p.client_id === c.id);
  const fields = [
    { name: "description", label: "Description", required: true, value: inv?.description || "", placeholder: "e.g. Website design — 50% deposit" },
    { name: "amount", label: "Amount", type: "number", step: "0.01", required: true, value: inv ? inv.amount : "" },
  ];
  if (!editing) fields.push({ name: "currency", label: "Currency", type: "select", value: "ZAR", options: CURRENCIES.map(x => [x, x]) });
  fields.push({ name: "due_date", label: "Due date", type: "date", value: inv?.due_date || "" });
  fields.push({ name: "status", label: "Status", type: "select", value: inv?.status || "unpaid", options: INVOICE_STATUS_OPTS });
  fields.push({ name: "payment_url", label: "Payment link (optional)", type: "url", value: inv?.payment_url || "", placeholder: "https://…", help: "When set, the client sees a “Pay now” button." });
  if (!editing) {
    if (projects.length) fields.push({ name: "project_id", label: "Project (optional)", type: "select", value: "", options: [["", "Not linked to a project"]].concat(projects.map(p => [p.id, p.name])) });
    fields.push({ name: "invoice_number", label: "Invoice number (optional)", placeholder: "Leave blank to number automatically" });
  }
  formModal({ title: editing ? "Edit invoice " + inv.invoice_number : "New invoice", intro: editing ? "" : `For ${c.name}. It appears in their portal as soon as you create it, unless it's a draft.`, submit: editing ? "Save changes" : "Create invoice", fields,
    onSubmit: async v => {
      const base = { description: v.description.trim(), amount: Number(v.amount), status: v.status, due_date: v.due_date || null, payment_url: (v.payment_url || "").trim() };
      if (editing) await call("admin_update_invoice", { invoice_id: inv.id, ...base }, true);
      else await call("admin_create_invoice", { client_id: c.id, currency: v.currency, project_id: v.project_id || null, invoice_number: (v.invoice_number || "").trim(), ...base }, true);
      toast(editing ? "Invoice saved" : "Invoice created"); await reloadAdmin();
    } });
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
    catch { state.adminCode = null; safe.del("sessionStorage", "flowline_admin"); safe.del("localStorage", "flowline_admin"); }
  }
  loginScreen();
}
boot();
