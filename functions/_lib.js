// Shared helpers for Shell Key Pages Functions.

export const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });

export const bad = (msg, status = 400) => json({ ok: false, error: msg }, status);

export async function readJson(request) {
  try { return await request.json(); } catch { return null; }
}

export const clean = (v, max = 2000) =>
  (v === undefined || v === null) ? "" : String(v).trim().slice(0, max);

export const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

export function geo(request) {
  const cf = request.cf || {};
  const ua = request.headers.get("user-agent") || "";
  const device = /Mobi|Android|iPhone/i.test(ua) ? "mobile" : /iPad|Tablet/i.test(ua) ? "tablet" : "desktop";
  return { country: cf.country || "", city: cf.city || "", device, ua: ua.slice(0, 300) };
}

// CRM auth: Authorization: Bearer <CRM_KEY>. Constant-time-ish compare.
export function authed(request, env) {
  const key = env.CRM_KEY || "";
  if (!key) return false;
  const h = request.headers.get("authorization") || "";
  const given = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (given.length !== key.length) return false;
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

// ---------------------------------------------------------------- system log
// A small table that records each morning run and each email, so the CRM can show
// "last morning run" and "last email" instead of failing silently.
export async function logEvent(env, kind, ok, detail) {
  try {
    if (!env.DB) return;
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS system_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL DEFAULT (datetime('now')),
      kind TEXT NOT NULL, ok INTEGER NOT NULL, detail TEXT)`).run();
    await env.DB.prepare("INSERT INTO system_log (kind, ok, detail) VALUES (?,?,?)").bind(kind, ok ? 1 : 0, String(detail || "").slice(0, 500)).run();
  } catch { /* logging never breaks anything */ }
}

export async function lastEvents(env) {
  const out = {};
  try {
    for (const kind of ["morning_run", "email"]) {
      out[kind] = await env.DB.prepare("SELECT at, ok, detail FROM system_log WHERE kind=? ORDER BY id DESC LIMIT 1").bind(kind).first();
    }
  } catch { /* table not made yet */ }
  return out;
}

// ============================================================
// SHELL KEY - CLOUDFLARE EMAIL NOTIFICATIONS
// ============================================================
// PURPOSE:
// Send internal CRM alerts using Cloudflare Email Sending.
//
// PSEUDOCODE:
// 1. Read the encrypted Cloudflare API token.
// 2. Send notification to the verified support mailbox.
// 3. Check delivery or queued status.
// 4. Record success or failure in the system log.
// 5. Never interrupt CRM operations if email fails.
//
// SAFE TO CHANGE:
// Sender and verified recipient addresses.
//
// DO NOT CHANGE:
// API endpoint, authentication or system logging.
// ============================================================

const NOTIFY_TO = "support@shellkey.company";
const NOTIFY_FROM = "alerts@notifications.shellkey.company";
const CF_ACCOUNT_ID = "d7e1a30be10497b940d165dc4c17c3ed";

export async function notify(env, subject, lines) {

  const message = lines.join("\n");
  let ok = false;
  let detail = "";

  try {

    if (!env.CF_EMAIL_API_TOKEN) {

      detail = "Cloudflare email token is not configured.";

    } else {

      const endpoint =
        "https://api.cloudflare.com/client/v4/accounts/" +
        CF_ACCOUNT_ID + "/email/sending/send";

      const r = await fetch(endpoint, {
        method: "POST",
        headers: {
          authorization: "Bearer " + env.CF_EMAIL_API_TOKEN,
          "content-type": "application/json"
        },
        body: JSON.stringify({
          from: NOTIFY_FROM,
          to: NOTIFY_TO,
          subject: subject,
          text: message
        })
      });

      const d = await r.json().catch(() => ({}));

      const delivered = d.result?.delivered || [];
      const queued = d.result?.queued || [];

      ok = r.ok && d.success === true &&
        (delivered.length > 0 || queued.length > 0);

      if (ok) {
        detail = (delivered.length > 0
          ? "Delivered: "
          : "Queued: ") + subject;
      } else {
        detail = "Cloudflare email failed (" +
          r.status + "): " +
          (d.errors?.[0]?.message || "Not accepted");
      }

    }

  } catch (e) {

    detail = "Email error: " + (e.message || e);

  }

  await logEvent(env, "email", ok, detail);

  return { ok, detail };
}

// ============================================================
// END SHELL KEY EMAIL NOTIFICATIONS
// ============================================================
