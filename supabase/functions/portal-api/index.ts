// Flowline client portal API (Supabase Edge Function).
// All actions are POST { action, ...payload }. Existing actions are unchanged;
// v2 adds admin messaging/invoices/approvals/files, file transfer via signed URLs,
// draft-invoice hiding and basic login throttling.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-code",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const enc = new TextEncoder();
const sha = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(value));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
};
const randomCode = (prefix = "FL-") => {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return prefix + [...bytes].map(b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
};
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default;
const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

const BUCKET = "portal-files";
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const BLOCKED_EXT = new Set(["exe", "bat", "cmd", "com", "scr", "msi", "vbs", "ps1", "sh", "jar", "apk", "dll", "app", "pif"]);
const INVOICE_STATUSES = ["draft", "sent", "unpaid", "partially_paid", "paid", "overdue", "cancelled"];
const SUPPORT_STATUSES = ["open", "in_progress", "resolved", "closed"];
const PROJECT_STATUSES = ["planning", "in_progress", "review", "completed", "on_hold"];

class UserError extends Error {}
const bad = (msg: string): never => { throw new UserError(msg); };
const txt = (v: unknown, max = 2000) => String(v ?? "").trim().slice(0, max);
const optTxt = (v: unknown, max = 500) => { const s = txt(v, max); return s || null; };
const optDate = (v: unknown) => { const s = txt(v, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };
const optUrl = (v: unknown) => { const s = txt(v, 1000); if (!s) return null; if (!/^https?:\/\//i.test(s)) bad("Payment link must start with http:// or https://"); return s; };

/* ---- basic brute-force throttle (per IP, per function instance) ---- */
const attempts = new Map<string, { n: number; t: number }>();
const WINDOW_MS = 10 * 60 * 1000, MAX_FAILS = 8;
const ipOf = (req: Request) => (req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
function throttled(req: Request, scope: string) {
  const k = scope + ":" + ipOf(req), a = attempts.get(k);
  if (a && Date.now() - a.t < WINDOW_MS && a.n >= MAX_FAILS) bad("Too many attempts. Please wait a few minutes and try again.");
}
function failed(req: Request, scope: string) {
  const k = scope + ":" + ipOf(req), a = attempts.get(k);
  if (!a || Date.now() - a.t >= WINDOW_MS) attempts.set(k, { n: 1, t: Date.now() });
  else a.n++;
}
const cleared = (req: Request, scope: string) => attempts.delete(scope + ":" + ipOf(req));

async function requireAdmin(req: Request) {
  throttled(req, "admin");
  const code = req.headers.get("x-admin-code") || "";
  if (!code) bad("Administrator access required.");
  const hash = await sha(code);
  const { data, error } = await db.from("portal_admin_access").select("id").eq("code_hash", hash).is("revoked_at", null).maybeSingle();
  if (error || !data) { failed(req, "admin"); bad("Invalid administrator code."); }
  cleared(req, "admin");
  return true;
}
async function requireClient(req: Request) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) bad("Please sign in again.");
  const hash = await sha(token);
  const { data: session, error } = await db.from("portal_sessions").select("client_id,expires_at,revoked_at").eq("token_hash", hash).maybeSingle();
  if (error || !session || session.revoked_at || new Date(session.expires_at).getTime() < Date.now()) bad("Your session has expired. Please sign in again.");
  const { data: client } = await db.from("portal_clients").select("*").eq("id", session!.client_id).eq("is_active", true).maybeSingle();
  if (!client) bad("This client account is disabled.");
  return client!;
}
async function createClientCode(clientId: string) {
  const code = randomCode();
  const hash = await sha(code);
  await db.from("portal_access_codes").update({ is_active: false, revoked_at: new Date().toISOString() }).eq("client_id", clientId);
  const { error } = await db.from("portal_access_codes").insert({ client_id: clientId, code_hash: hash, code_hint: code.slice(-4), is_active: true });
  if (error) throw error;
  return code;
}

/* ---- files ---- */
async function newFileRecord(clientId: string, projectId: unknown, uploadedBy: "admin" | "client", body: any) {
  const rawName = txt(body.file_name, 200).replace(/[\\/\u0000-\u001f]/g, "_");
  if (!rawName) bad("File name is required.");
  const ext = (rawName.split(".").pop() || "").toLowerCase();
  if (BLOCKED_EXT.has(ext)) bad("That file type isn't allowed.");
  const size = Number(body.file_size || 0);
  if (!(size > 0)) bad("The file looks empty.");
  if (size > MAX_FILE_BYTES) bad("Files can be up to 25 MB.");
  const safeName = rawName.replace(/[^A-Za-z0-9._ -]/g, "_");
  const path = `${clientId}/${crypto.randomUUID()}-${safeName}`;
  const { data: up, error: upErr } = await db.storage.from(BUCKET).createSignedUploadUrl(path);
  if (upErr || !up) throw upErr || new Error("Could not prepare the upload.");
  const { data: file, error } = await db.from("portal_files").insert({
    client_id: clientId, project_id: projectId || null, file_name: rawName, storage_path: path,
    content_type: optTxt(body.content_type, 120), file_size: Math.round(size), uploaded_by: uploadedBy,
  }).select().single();
  if (error) throw error;
  return { file, upload: { signedUrl: up.signedUrl, path } };
}
async function removeFile(file: any) {
  await db.storage.from(BUCKET).remove([file.storage_path]);
  await db.from("portal_files").delete().eq("id", file.id);
}

/* ---- invoices ---- */
async function nextInvoiceNumber(offset = 0) {
  const year = new Date().getFullYear();
  const { count } = await db.from("portal_invoices").select("id", { count: "exact", head: true }).like("invoice_number", `INV-${year}-%`);
  return `INV-${year}-${String((count || 0) + 1 + offset).padStart(3, "0")}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  try {
    const body = await req.json();
    const action = String(body.action || "");

    /* ============ auth ============ */
    if (action === "client_login") {
      throttled(req, "client");
      const code = String(body.code || "").trim().toUpperCase();
      if (!code || code.length > 80) return json({ error: "Enter your client access code." }, 400);
      const hash = await sha(code);
      const { data: access } = await db.from("portal_access_codes").select("client_id").eq("code_hash", hash).eq("is_active", true).maybeSingle();
      if (!access) { failed(req, "client"); return json({ error: "That access code is not valid. Check it and try again." }, 401); }
      const { data: client } = await db.from("portal_clients").select("*").eq("id", access.client_id).eq("is_active", true).maybeSingle();
      if (!client) return json({ error: "This client account is disabled. Contact Flowline Studio." }, 403);
      cleared(req, "client");
      const token = randomCode("fls_") + randomCode("");
      const tokenHash = await sha(token);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const { error } = await db.from("portal_sessions").insert({ client_id: client.id, token_hash: tokenHash, expires_at: expiresAt });
      if (error) throw error;
      return json({ token, client: { id: client.id, name: client.name, company_name: client.company_name } });
    }

    if (action === "admin_login") {
      throttled(req, "admin");
      const code = String(body.code || req.headers.get("x-admin-code") || "");
      const hash = await sha(code);
      const { data } = await db.from("portal_admin_access").select("id").eq("code_hash", hash).is("revoked_at", null).maybeSingle();
      if (!data) { failed(req, "admin"); return json({ error: "Administrator code is incorrect." }, 401); }
      cleared(req, "admin");
      return json({ ok: true });
    }

    /* ============ admin ============ */
    if (action === "admin_dashboard") {
      await requireAdmin(req);
      const [clients, projects, approvals, invoices, support, files, messages] = await Promise.all([
        db.from("portal_clients").select("*").order("created_at", { ascending: false }),
        db.from("portal_projects").select("*").order("created_at", { ascending: false }),
        db.from("portal_approvals").select("*").order("created_at", { ascending: false }),
        db.from("portal_invoices").select("*").order("created_at", { ascending: false }),
        db.from("portal_support_requests").select("*").order("created_at", { ascending: false }),
        db.from("portal_files").select("*").order("created_at", { ascending: false }),
        db.from("portal_messages").select("*").order("created_at", { ascending: false }).limit(500),
      ]);
      return json({
        clients: clients.data || [], projects: projects.data || [], approvals: approvals.data || [],
        invoices: invoices.data || [], support: support.data || [], files: files.data || [], messages: messages.data || [],
      });
    }

    if (action === "create_client") {
      await requireAdmin(req);
      const name = txt(body.name, 120);
      if (!name) return json({ error: "Client name is required." }, 400);
      const { data: client, error } = await db.from("portal_clients").insert({
        name, company_name: optTxt(body.company_name, 120), contact_email: optTxt(body.contact_email, 160),
        contact_phone: optTxt(body.contact_phone, 40),
      }).select().single();
      if (error) throw error;
      const code = await createClientCode(client.id);
      return json({ client, code });
    }

    if (action === "reset_client_code") {
      await requireAdmin(req);
      const { data: client } = await db.from("portal_clients").select("id").eq("id", body.client_id).maybeSingle();
      if (!client) return json({ error: "Client not found." }, 404);
      const code = await createClientCode(client.id);
      await db.from("portal_sessions").update({ revoked_at: new Date().toISOString() }).eq("client_id", client.id).is("revoked_at", null);
      return json({ code });
    }

    if (action === "toggle_client") {
      await requireAdmin(req);
      const { data: client } = await db.from("portal_clients").select("is_active").eq("id", body.client_id).single();
      const next = !client!.is_active;
      const { error } = await db.from("portal_clients").update({ is_active: next, updated_at: new Date().toISOString() }).eq("id", body.client_id);
      if (error) throw error;
      if (!next) {
        await db.from("portal_access_codes").update({ is_active: false, revoked_at: new Date().toISOString() }).eq("client_id", body.client_id);
        await db.from("portal_sessions").update({ revoked_at: new Date().toISOString() }).eq("client_id", body.client_id).is("revoked_at", null);
      }
      return json({ ok: true, is_active: next });
    }

    if (action === "create_project") {
      await requireAdmin(req);
      const name = txt(body.name, 160);
      if (!name) return json({ error: "Project name is required." }, 400);
      const { data, error } = await db.from("portal_projects").insert({
        client_id: body.client_id, name, service_type: optTxt(body.service_type, 120),
        description: optTxt(body.description, 2000), target_date: optDate(body.target_date), start_date: optDate(body.start_date),
      }).select().single();
      if (error) throw error;
      return json({ project: data });
    }

    if (action === "edit_project") {
      await requireAdmin(req);
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.name !== undefined) { const n = txt(body.name, 160); if (!n) bad("Project name is required."); patch.name = n; }
      if (body.service_type !== undefined) patch.service_type = optTxt(body.service_type, 120);
      if (body.description !== undefined) patch.description = optTxt(body.description, 2000);
      if (body.target_date !== undefined) patch.target_date = optDate(body.target_date);
      if (body.start_date !== undefined) patch.start_date = optDate(body.start_date);
      if (body.website_url !== undefined) patch.website_url = optTxt(body.website_url, 300);
      if (body.domain_name !== undefined) patch.domain_name = optTxt(body.domain_name, 200);
      const { error } = await db.from("portal_projects").update(patch).eq("id", body.project_id);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "update_project") {
      await requireAdmin(req);
      const progress = Math.max(0, Math.min(100, Number(body.progress_percent || 0)));
      if (!PROJECT_STATUSES.includes(body.status)) bad("Choose a valid status.");
      const { error } = await db.from("portal_projects").update({
        progress_percent: progress, status: body.status, updated_at: new Date().toISOString(),
      }).eq("id", body.project_id);
      if (error) throw error;
      const { error: updateError } = await db.from("portal_project_updates").insert({
        project_id: body.project_id, title: txt(body.title, 160) || "Project update", body: txt(body.body, 4000), progress_percent: progress,
      });
      if (updateError) throw updateError;
      return json({ ok: true });
    }

    if (action === "admin_send_message") {
      await requireAdmin(req);
      const text = txt(body.body, 5000);
      if (!text) bad("Message cannot be empty.");
      const { data: client } = await db.from("portal_clients").select("id").eq("id", body.client_id).maybeSingle();
      if (!client) bad("Client not found.");
      const { error } = await db.from("portal_messages").insert({ client_id: body.client_id, project_id: body.project_id || null, sender_type: "admin", body: text });
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "admin_mark_read") {
      await requireAdmin(req);
      const { error } = await db.from("portal_messages").update({ read_at: new Date().toISOString() }).eq("client_id", body.client_id).eq("sender_type", "client").is("read_at", null);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "admin_create_invoice") {
      await requireAdmin(req);
      const { data: client } = await db.from("portal_clients").select("id").eq("id", body.client_id).maybeSingle();
      if (!client) bad("Client not found.");
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount < 0) bad("Enter a valid amount.");
      const status = body.status || "unpaid";
      if (!INVOICE_STATUSES.includes(status)) bad("Invalid invoice status.");
      const currency = (txt(body.currency, 3) || "ZAR").toUpperCase();
      const row = {
        client_id: body.client_id, project_id: body.project_id || null, description: optTxt(body.description, 400),
        amount, currency, status, issue_date: optDate(body.issue_date) || new Date().toISOString().slice(0, 10),
        due_date: optDate(body.due_date), payment_url: optUrl(body.payment_url),
      };
      const custom = optTxt(body.invoice_number, 40);
      for (let i = 0; i < 6; i++) {
        const invoice_number = custom || await nextInvoiceNumber(i);
        const { data, error } = await db.from("portal_invoices").insert({ ...row, invoice_number }).select().single();
        if (!error) return json({ invoice: data });
        if ((error as any).code === "23505") { if (custom) bad("That invoice number is already used."); continue; }
        throw error;
      }
      bad("Couldn't generate an invoice number. Try again.");
    }

    if (action === "admin_update_invoice") {
      await requireAdmin(req);
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.status !== undefined) { if (!INVOICE_STATUSES.includes(body.status)) bad("Invalid invoice status."); patch.status = body.status; }
      if (body.due_date !== undefined) patch.due_date = optDate(body.due_date);
      if (body.payment_url !== undefined) patch.payment_url = optUrl(body.payment_url);
      if (body.description !== undefined) patch.description = optTxt(body.description, 400);
      if (body.amount !== undefined) { const a = Number(body.amount); if (!Number.isFinite(a) || a < 0) bad("Enter a valid amount."); patch.amount = a; }
      const { error } = await db.from("portal_invoices").update(patch).eq("id", body.invoice_id);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "admin_create_approval") {
      await requireAdmin(req);
      const title = txt(body.title, 200);
      if (!title) bad("Give the approval a title.");
      const { data: client } = await db.from("portal_clients").select("id").eq("id", body.client_id).maybeSingle();
      if (!client) bad("Client not found.");
      const { data, error } = await db.from("portal_approvals").insert({
        client_id: body.client_id, project_id: body.project_id || null, title, description: optTxt(body.description, 2000),
      }).select().single();
      if (error) throw error;
      return json({ approval: data });
    }

    if (action === "admin_update_support") {
      await requireAdmin(req);
      if (!SUPPORT_STATUSES.includes(body.status)) bad("Invalid status.");
      const { error } = await db.from("portal_support_requests").update({ status: body.status, updated_at: new Date().toISOString() }).eq("id", body.support_id);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "admin_file_upload") {
      await requireAdmin(req);
      const { data: client } = await db.from("portal_clients").select("id").eq("id", body.client_id).maybeSingle();
      if (!client) bad("Client not found.");
      return json(await newFileRecord(body.client_id, body.project_id, "admin", body));
    }

    if (action === "admin_file_url") {
      await requireAdmin(req);
      const { data: file } = await db.from("portal_files").select("*").eq("id", body.file_id).maybeSingle();
      if (!file) bad("File not found.");
      const { data, error } = await db.storage.from(BUCKET).createSignedUrl(file!.storage_path, 300, { download: file!.file_name });
      if (error || !data) bad("That file isn't available.");
      return json({ url: data!.signedUrl });
    }

    if (action === "admin_file_delete") {
      await requireAdmin(req);
      const { data: file } = await db.from("portal_files").select("*").eq("id", body.file_id).maybeSingle();
      if (!file) bad("File not found.");
      await removeFile(file);
      return json({ ok: true });
    }

    /* ============ client ============ */
    if (action === "client_portal") {
      const client = await requireClient(req);
      const [projects, messages, invoices, approvals, files, support] = await Promise.all([
        db.from("portal_projects").select("*").eq("client_id", client.id).order("created_at", { ascending: false }),
        db.from("portal_messages").select("*").eq("client_id", client.id).order("created_at", { ascending: false }),
        db.from("portal_invoices").select("*").eq("client_id", client.id).neq("status", "draft").order("created_at", { ascending: false }),
        db.from("portal_approvals").select("*").eq("client_id", client.id).order("created_at", { ascending: false }),
        db.from("portal_files").select("*").eq("client_id", client.id).order("created_at", { ascending: false }),
        db.from("portal_support_requests").select("*").eq("client_id", client.id).order("created_at", { ascending: false }),
      ]);
      const projectIds = (projects.data || []).map((p: any) => p.id);
      let updates: any[] = [];
      if (projectIds.length) {
        const result = await db.from("portal_project_updates").select("*").in("project_id", projectIds).order("created_at", { ascending: false });
        updates = result.data || [];
      }
      // never expose internal storage paths to the browser
      const filesOut = (files.data || []).map(({ storage_path, ...f }: any) => f);
      return json({
        client: { id: client.id, name: client.name, company_name: client.company_name },
        projects: projects.data || [], updates, messages: messages.data || [],
        invoices: invoices.data || [], approvals: approvals.data || [], files: filesOut, support: support.data || [],
      });
    }

    if (action === "send_message") {
      const client = await requireClient(req);
      const text = txt(body.body, 5000);
      if (!text) return json({ error: "Message cannot be empty." }, 400);
      const { error } = await db.from("portal_messages").insert({ client_id: client.id, project_id: body.project_id || null, sender_type: "client", body: text });
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "mark_messages_read") {
      const client = await requireClient(req);
      await db.from("portal_messages").update({ read_at: new Date().toISOString() }).eq("client_id", client.id).eq("sender_type", "admin").is("read_at", null);
      return json({ ok: true });
    }

    if (action === "create_support") {
      const client = await requireClient(req);
      const subject = txt(body.subject, 200), message = txt(body.message, 5000);
      if (!subject || !message) return json({ error: "Add a subject and message." }, 400);
      const { error } = await db.from("portal_support_requests").insert({ client_id: client.id, project_id: body.project_id || null, subject, message });
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "respond_approval") {
      const client = await requireClient(req);
      const status = body.status === "approved" ? "approved" : "changes_requested";
      const { error } = await db.from("portal_approvals").update({
        status, client_response: txt(body.response, 4000), responded_at: new Date().toISOString(),
      }).eq("id", body.approval_id).eq("client_id", client.id).eq("status", "pending");
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "client_file_upload") {
      const client = await requireClient(req);
      return json(await newFileRecord(client.id, body.project_id, "client", body));
    }

    if (action === "client_file_abort") {
      const client = await requireClient(req);
      const { data: file } = await db.from("portal_files").select("*").eq("id", body.file_id).eq("client_id", client.id).eq("uploaded_by", "client").maybeSingle();
      if (file && Date.now() - new Date(file.created_at).getTime() < 15 * 60 * 1000) await removeFile(file);
      return json({ ok: true });
    }

    if (action === "client_file_url") {
      const client = await requireClient(req);
      const { data: file } = await db.from("portal_files").select("*").eq("id", body.file_id).eq("client_id", client.id).maybeSingle();
      if (!file) bad("File not found.");
      const { data, error } = await db.storage.from(BUCKET).createSignedUrl(file!.storage_path, 300, { download: file!.file_name });
      if (error || !data) bad("That file isn't available yet.");
      return json({ url: data!.signedUrl });
    }

    return json({ error: "Unknown action." }, 400);
  } catch (error) {
    if (error instanceof UserError) return json({ error: error.message }, 400);
    console.error(error);
    return json({ error: error instanceof Error ? error.message : "Unexpected server error." }, 400);
  }
});
