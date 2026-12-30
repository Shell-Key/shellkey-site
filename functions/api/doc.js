// ============================================================
// QUOTE AND INVOICE PAGE API (public, but only with the private link)
//   GET  /api/doc?t=TOKEN             show the quote or invoice
//   POST /api/doc {t, name}           the client accepts the quote
// The token is 40 random characters, so nobody can guess someone else's.
// ============================================================
import { json, bad, readJson, clean } from "../_lib.js";
import { ensureTeam, loadProfile, publicProfile, payUrl, openJob, sendMail, money, localParts } from "../_team.js";

const find = (db, t) => /^[0-9a-f]{40}$/.test(t || "") ? db.prepare("SELECT * FROM team_docs WHERE token=?").bind(t).first() : null;

export async function onRequestGet({ request, env }) {
  await ensureTeam(env.DB);
  const d = await find(env.DB, new URL(request.url).searchParams.get("t"));
  if (!d || d.status === "void") return bad("This link is not active. Please ask for a new one.", 404);
  const { p } = await loadProfile(env.DB);
  const today = localParts(Date.now(), p.timezone).day;
  return json({ ok: true, business: publicProfile(p), pay: d.type === "invoice" && d.status !== "paid" ? payUrl(p, d.total) : "", pay_other: d.type === "invoice" ? p.pay_other : "", terms: d.type === "quote" ? p.quote_terms : "",
    expired: d.type === "quote" && d.status !== "accepted" && d.due_day < today, late: d.type === "invoice" && d.status !== "paid" && d.due_day < today,
    doc: { type: d.type, number: d.number, client: d.client, contact: d.contact, address: d.address, title: d.title, lines: JSON.parse(d.lines), notes: d.notes, tax_rate: d.tax_rate, subtotal: d.subtotal, tax: d.tax, total: d.total,
      doc_day: d.doc_day, due_day: d.due_day, status: d.status, accepted_by: d.accepted_by, accepted_at: d.accepted_at, paid_day: d.paid_day } });
}

export async function onRequestPost({ request, env, waitUntil }) {
  await ensureTeam(env.DB);
  const b = (await readJson(request)) || {}, name = clean(b.name, 120), d = await find(env.DB, b.t);
  if (!d || d.type !== "quote" || d.status === "void") return bad("This link is not active. Please ask for a new one.", 404);
  if (d.status === "accepted") return json({ ok: true });
  if (d.status === "draft") return bad("This quote has not been sent yet.");
  if (name.length < 3) return bad("Please type your full name.");
  const { p } = await loadProfile(env.DB);
  if (d.due_day < localParts(Date.now(), p.timezone).day) return bad("This quote has run out. Please ask for a fresh one.");
  const r = await env.DB.prepare("UPDATE team_docs SET status='accepted', accepted_by=?, accepted_at=datetime('now') WHERE id=? AND status='sent'").bind(name, d.id).run();
  if (r.meta.changes) {
    await openJob(env.DB, p, d).run();
    if (d.lead_id) {
      await env.DB.prepare("UPDATE leads SET status='won', value=?, updated_at=datetime('now') WHERE id=?").bind(d.total, d.lead_id).run();
      await env.DB.prepare("INSERT INTO activity (lead_id, kind, body) VALUES (?,?,?)").bind(d.lead_id, "status", `Accepted quote ${d.number} (${money(d.total)}), signed ${name}`).run();
    }
    waitUntil(sendMail(env, p, { to: env.NOTIFY_TO || p.email, subject: `Quote accepted: ${d.client}, ${money(d.total)}`, text: `${name} accepted quote ${d.number}.\n\nThe job is open on your Jobs tab. Next step: make the invoice.\n\n${p.site}/team.html#docs` }));
  }
  return json({ ok: true });
}
