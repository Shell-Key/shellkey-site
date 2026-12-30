// ============================================================
// TEAM API - everything the Team screen (team.html) needs.
// Every address here requires the CRM password:  Authorization: Bearer <CRM_KEY>
// ============================================================
//   GET    /api/team/state            everything for the screen in one call
//   POST   /api/team/run              {job?}  run the morning team, or one job
//   PATCH  /api/team/member/:id       {on}    turn a member on or off
//   PATCH  /api/team/item/:id         {action: save|approve|sent|skip|answered, subject?, body?}
//   POST   /api/team/reply            {text, where}  draft a reply to a pasted comment
//   PATCH  /api/team/booking/:id      {action: done|missed|canceled|remind, notes?}
//   POST   /api/team/doc              make or change a quote / invoice (send id to change a draft)
//   POST   /api/team/doc/:id/:action  send | sent | invoice | paid | void
//   POST   /api/team/job              add a job        PATCH /api/team/job/:id   change it
//   POST   /api/team/expense          add an expense   DELETE /api/team/expense/:id
//   GET    /api/team/books.csv        money in and out, for your tax person
//   PUT    /api/team/profile          save the Setup tab
// ============================================================
import { json, bad, readJson, clean, authed, isEmail } from "../../_lib.js";
import { setupStatus } from "../../_agent.js";
import { linkedinStatus } from "../../_linkedin.js";
import { TEAM, DEPARTMENTS, DEFAULT_PROFILE } from "../../_team_config.js";
import { ensureTeam, loadProfile, setSetting, loadLeads, buildBrief, runTeam, sendMail, mailto, writeReply, bookingEmail, docEmail,
  totals, token, payUrl, openJob, logRun, localParts, addDays, ms } from "../../_team.js";

const arr = (r) => (r && r.results) || [];
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "") && !isNaN(Date.parse(d));
// PayPal money in. The same events the CRM Results tab counts.
const PAID = "event_type IN ('PAYMENT.CAPTURE.COMPLETED','PAYMENT.SALE.COMPLETED')";

// All money in: PayPal payments, plus invoices paid that are not already in the PayPal list
const incomeSql = `SELECT date(at) day, COALESCE(NULLIF(payer_name,''), payer_email) who, COALESCE(NULLIF(item,''),'PayPal payment') what, amount, 'PayPal' how FROM sales WHERE ${PAID}
  UNION ALL SELECT paid_day, client, number, total, COALESCE(paid_how,'') FROM team_docs WHERE type='invoice' AND status='paid' AND sale_id IS NULL`;

export async function onRequest({ request, env, params }) {
  if (!authed(request, env)) return bad("Unauthorized", 401);
  if (!env.DB) return bad("Database not bound", 500);
  try { return await route(request, env, params.path || []); }
  catch (e) { return bad(String(e.message || e), 500); }
}

async function route(request, env, parts) {
  const db = env.DB, what = parts[0] || "", id = parseInt(parts[1] || "0", 10), action = parts[2] || "", verb = request.method;
  await ensureTeam(db);
  const { p, off, learned } = await loadProfile(db);
  const today = localParts(Date.now(), p.timezone).day;
  const body = verb === "GET" || verb === "DELETE" ? {} : (await readJson(request)) || {};

  // ---------------------------------------------------------------- the whole screen
  if (what === "state" && verb === "GET") {
    const leads = await loadLeads(db);
    const [items, bookings, docs, jobs, expenses, runs, income, search] = (await db.batch([
      "SELECT * FROM team_items WHERE status='waiting' OR at >= datetime('now','-90 days') ORDER BY id DESC LIMIT 400",
      "SELECT * FROM team_bookings ORDER BY start_utc DESC LIMIT 200",
      "SELECT * FROM team_docs ORDER BY id DESC LIMIT 300",
      "SELECT * FROM team_jobs ORDER BY status DESC, id DESC LIMIT 200",
      "SELECT * FROM team_expenses ORDER BY day DESC, id DESC LIMIT 500",
      "SELECT job, at, ok, detail FROM team_runs WHERE id IN (SELECT MAX(id) FROM team_runs GROUP BY job)",
      incomeSql + " ORDER BY day DESC LIMIT 1000",
      "SELECT v FROM settings WHERE k='team_search'",
    ].map((s) => db.prepare(s)))).map(arr);
    // When the members that were already on the site last did something
    const live = {};
    for (const [k, sql] of [["posts", "SELECT MAX(created_at) t FROM posts"], ["posted", "SELECT MAX(posted_at) t FROM posts"], ["articles", "SELECT MAX(created_at) t FROM articles"],
      ["leads", "SELECT MAX(created_at) t FROM leads"], ["downloads", "SELECT MAX(created_at) t FROM leads WHERE kind='download'"], ["sales", "SELECT MAX(at) t FROM sales"], ["runs", "SELECT MAX(at) t FROM system_log WHERE kind='morning_run'"]])
      try { live[k] = ((await db.prepare(sql).first()) || {}).t || ""; } catch { live[k] = ""; }
    const li = await linkedinStatus(env).catch(() => ({}));
    const s = setupStatus(env);
    return json({ ok: true, today, profile: p, defaults: DEFAULT_PROFILE, departments: DEPARTMENTS, team: TEAM, off, live, runs,
      setup: { ai: s.claude, timer: s.timer_key, email: !!env.CF_EMAIL_API_TOKEN, facebook: s.facebook, instagram: s.instagram, linkedin: !!li.connected, pay: !!p.pay_link },
      brief: buildBrief({ p, leads, items, bookings, docs, jobs, today, learned }),
      search: search[0] ? JSON.parse(search[0].v) : null,
      leads: leads.map(({ message, sid, ...l }) => ({ ...l, message: String(message || "").slice(0, 300) })),
      items: items.map((i) => ({ ...i, data: JSON.parse(i.data || "{}") })), bookings, jobs: jobs.map((j) => ({ ...j, steps: JSON.parse(j.steps) })),
      docs: docs.map((d) => ({ ...d, lines: JSON.parse(d.lines), link: `${p.site}/doc.html?t=${d.token}` })), expenses, income });
  }

  if (what === "run" && verb === "POST") {
    const job = clean(body.job, 20);
    if (job && !TEAM.some((m) => m.run === job)) return bad("Unknown job");
    if (job === "score") return json({ ok: true, report: { score: { ok: true, detail: "Scores are always up to date" } } });
    return json(await runTeam(env, { only: job }));
  }

  if (what === "member" && verb === "PATCH") {
    const m = TEAM.find((x) => x.id === parts[1]);
    if (!m || m.how !== "auto" || m.run === "score") return bad("This team member cannot be turned off here");
    await setSetting(db, "team_off", JSON.stringify(body.on ? off.filter((x) => x !== m.id) : [...new Set([...off, m.id])]));
    return json({ ok: true });
  }

  // ---------------------------------------------------------------- approvals
  if (what === "item" && id && verb === "PATCH") {
    const it = await db.prepare("SELECT * FROM team_items WHERE id=?").bind(id).first();
    if (!it) return bad("Not found", 404);
    const a = body.action;
    if (a === "answered") { await db.prepare("UPDATE team_items SET answered=? WHERE id=?").bind(body.on === false ? 0 : 1, id).run(); return json({ ok: true }); }
    if (it.status !== "waiting") return bad("This one is already done. Refresh the page.");
    if (body.subject !== undefined || body.body !== undefined) {
      it.subject = clean(body.subject ?? it.subject, 200); it.body = clean(body.body ?? it.body, 8000);
      if (!it.body) return bad("The text is empty");
      await db.prepare("UPDATE team_items SET subject=?, body=? WHERE id=?").bind(it.subject, it.body, id).run();
    }
    const finish = async (status) => {
      // "AND status='waiting'" means a double tap can never send or log twice
      const r = await db.prepare("UPDATE team_items SET status=?, done_at=datetime('now') WHERE id=? AND status='waiting'").bind(status, id).run();
      return r.meta.changes === 1;
    };
    const logSent = async () => {
      if (!it.lead_id) return;
      await db.prepare("INSERT INTO activity (lead_id, kind, body) VALUES (?,?,?)").bind(it.lead_id, "email", "Sent: " + it.subject).run();
      await db.prepare("UPDATE leads SET status=CASE WHEN status='new' THEN 'contacted' ELSE status END, updated_at=datetime('now') WHERE id=?").bind(it.lead_id).run();
    };
    if (a === "save") return json({ ok: true });
    if (a === "skip") { await finish("skipped"); return json({ ok: true }); }
    if (a === "sent") { if (await finish("sent")) await logSent(); return json({ ok: true }); }
    if (a === "approve") {
      if (it.kind === "newsletter") return bad("Copy the newsletter and send it from your own mail app, then press Mark as sent.");
      if (it.kind !== "email") { await finish("approved"); return json({ ok: true }); }
      // Someone may have been marked "do not contact" after the draft was made
      if (it.lead_id) {
        const l = await db.prepare("SELECT (SELECT COUNT(*) FROM leads x WHERE x.email=l.email AND x.email!='' AND x.status='stop') + (l.status='stop') AS stops FROM leads l WHERE l.id=?").bind(it.lead_id).first();
        if (!l || l.stops) { await finish("skipped"); return bad("This person is marked do not contact, so nothing was sent."); }
      }
      if (it.marketing || !p.site_sends_email) return json({ ok: true, open: mailto(it.to_email, it.subject, it.body) });
      if (!(await finish("sent"))) return bad("This one was already sent.");
      const r = await sendMail(env, p, { to: it.to_email, subject: it.subject, text: it.body });
      if (!r.ok) { await db.prepare("UPDATE team_items SET status='waiting', done_at=NULL WHERE id=?").bind(id).run(); return json({ ok: false, error: r.error, open: mailto(it.to_email, it.subject, it.body) }, 502); }
      await logSent();
      return json({ ok: true, sent: true });
    }
    return bad("Unknown action");
  }

  if (what === "reply" && verb === "POST") {
    const text = clean(body.text, 4000); if (!text) return bad("Paste the comment or message first");
    const r = await writeReply(env, p, { text, where: ["comment", "message", "email"].includes(body.where) ? body.where : "message" });
    await logRun(db, "replies", true, r.escalate ? "Wrote a reply and flagged it for you" : "Wrote a reply");
    return json({ ok: true, reply: String(r.reply || ""), escalate: !!r.escalate, why: String(r.why || "") });
  }

  // ---------------------------------------------------------------- calls
  if (what === "booking" && id && verb === "PATCH") {
    const b = await db.prepare("SELECT * FROM team_bookings WHERE id=?").bind(id).first();
    if (!b) return bad("Not found", 404);
    if (body.action === "remind") {
      const m = bookingEmail(p, b, "remind");
      if (!p.site_sends_email) { await db.prepare("UPDATE team_bookings SET reminded=1 WHERE id=?").bind(id).run(); return json({ ok: true, open: mailto(b.email, m.subject, m.text) }); }
      const r = await sendMail(env, p, { to: b.email, ...m });
      if (!r.ok) return json({ ok: false, error: r.error, open: mailto(b.email, m.subject, m.text) }, 502);
      await db.prepare("UPDATE team_bookings SET reminded=1 WHERE id=?").bind(id).run();
      return json({ ok: true, sent: true });
    }
    if (!["done", "missed", "canceled"].includes(body.action)) return bad("Unknown action");
    await db.prepare("UPDATE team_bookings SET status=?, notes=? WHERE id=?").bind(body.action, clean(body.notes ?? b.notes, 4000), id).run();
    if (b.lead_id) {
      await db.prepare("INSERT INTO activity (lead_id, kind, body) VALUES (?,?,?)").bind(b.lead_id, "call", "Call " + body.action + (body.notes ? ": " + clean(body.notes, 1000) : "")).run();
      await db.prepare("UPDATE leads SET status=CASE WHEN status='new' THEN 'contacted' ELSE status END, updated_at=datetime('now') WHERE id=?").bind(b.lead_id).run();
    }
    return json({ ok: true });
  }

  // ---------------------------------------------------------------- quotes and invoices
  if (what === "doc" && !id && verb === "POST") {
    const type = body.type === "invoice" ? "invoice" : "quote", t = totals(body.lines, body.tax_rate ?? p.tax_rate);
    const client = clean(body.client, 160), email = clean(body.email, 160).toLowerCase();
    if (!client) return bad("Who is it for? Add the client name.");
    if (!t.lines.length || !(t.total > 0)) return bad("Add at least one line with a quantity and a price.");
    if (email && !isEmail(email)) return bad("That email address does not look right.");
    const due = isDay(body.due_day) ? body.due_day : addDays(today, Number(type === "quote" ? p.quote_days : p.net_days) || 15);
    const vals = [client, clean(body.contact, 120), email, clean(body.address, 300), clean(body.title, 200), JSON.stringify(t.lines), clean(body.notes, 3000), t.tax_rate, t.subtotal, t.tax, t.total, due, parseInt(body.lead_id, 10) || null];
    if (body.id) {
      const r = await db.prepare("UPDATE team_docs SET client=?, contact=?, email=?, address=?, title=?, lines=?, notes=?, tax_rate=?, subtotal=?, tax=?, total=?, due_day=?, lead_id=? WHERE id=? AND status='draft'").bind(...vals, parseInt(body.id, 10)).run();
      return r.meta.changes ? json({ ok: true, id: parseInt(body.id, 10) }) : bad("Only drafts can be changed. Void this one and make a new one.");
    }
    return json({ ok: true, id: await addDoc(db, type, today, vals) });
  }
  if (what === "doc" && id && verb === "POST") {
    const d = await db.prepare("SELECT * FROM team_docs WHERE id=?").bind(id).first();
    if (!d) return bad("Not found", 404);
    const markSent = async () => {
      await db.prepare("UPDATE team_docs SET status='sent' WHERE id=? AND status='draft'").bind(id).run();
      if (d.type === "quote" && d.lead_id && d.status === "draft") {
        await db.prepare("UPDATE leads SET status=CASE WHEN status IN ('new','contacted','demo') THEN 'quoted' ELSE status END, value=CASE WHEN value=0 THEN ? ELSE value END, updated_at=datetime('now') WHERE id=?").bind(d.total, d.lead_id).run();
        await db.prepare("INSERT INTO activity (lead_id, kind, body) VALUES (?,?,?)").bind(d.lead_id, "note", `Quote ${d.number} sent, $${d.total}`).run();
      }
    };
    if (action === "sent") { await markSent(); return json({ ok: true }); }
    if (action === "send") {
      if (["void", "paid"].includes(d.status)) return bad("This one is " + d.status + ".");
      if (!d.email) return bad("Add the client's email first, or copy the link and text it.");
      const m = docEmail(d, p);
      if (!p.site_sends_email) return json({ ok: true, open: mailto(d.email, m.subject, m.body) });
      const r = await sendMail(env, p, { to: d.email, subject: m.subject, text: m.body });
      if (!r.ok) return json({ ok: false, error: r.error, open: mailto(d.email, m.subject, m.body) }, 502);
      await markSent(); return json({ ok: true, sent: true });
    }
    if (action === "invoice") {
      if (d.type !== "quote" || !["sent", "accepted"].includes(d.status)) return bad("Send the quote first.");
      const old = await db.prepare("SELECT number FROM team_docs WHERE from_quote=? AND status!='void'").bind(id).first();
      if (old) return bad(`This quote already has invoice ${old.number}.`);
      const newId = await addDoc(db, "invoice", today, [d.client, d.contact, d.email, d.address, d.title, d.lines, "", d.tax_rate, d.subtotal, d.tax, d.total, addDays(today, Number(p.net_days) || 15), d.lead_id]);
      await db.prepare("UPDATE team_docs SET from_quote=? WHERE id=?").bind(id, newId).run();
      return json({ ok: true, id: newId });
    }
    if (action === "paid") {
      if (d.type !== "invoice" || !["sent", "draft"].includes(d.status)) return bad("Only an open invoice can be marked paid.");
      const day = isDay(body.day) ? body.day : today, how = clean(body.how, 30) || "Other";
      // If PayPal already reported this payment, link the two so the money is counted once
      const sale = how === "PayPal" ? await db.prepare(`SELECT id FROM sales WHERE ${PAID} AND ABS(amount-?)<0.01 AND date(at) BETWEEN date(?,'-4 days') AND date(?,'+4 days') AND id NOT IN (SELECT sale_id FROM team_docs WHERE sale_id IS NOT NULL) ORDER BY (payer_email=?) DESC LIMIT 1`).bind(d.total, day, day, d.email).first() : null;
      await db.prepare("UPDATE team_docs SET status='paid', paid_day=?, paid_how=?, sale_id=? WHERE id=?").bind(day, how, sale ? sale.id : null, id).run();
      if (d.lead_id) await db.prepare("UPDATE leads SET status='won', updated_at=datetime('now') WHERE id=?").bind(d.lead_id).run();
      await db.prepare("UPDATE team_items SET status='skipped', done_at=datetime('now') WHERE doc_id=? AND status='waiting'").bind(id).run();   // no reminder for a paid bill
      return json({ ok: true });
    }
    if (action === "void") {
      if (d.status === "paid") return bad("A paid invoice cannot be voided.");
      await db.prepare("UPDATE team_docs SET status='void' WHERE id=?").bind(id).run();
      await db.prepare("UPDATE team_items SET status='skipped', done_at=datetime('now') WHERE doc_id=? AND status='waiting'").bind(id).run();
      return json({ ok: true });
    }
    return bad("Unknown action");
  }

  // ---------------------------------------------------------------- jobs
  if (what === "job" && verb === "POST") {
    const name = clean(body.name, 200); if (!name) return bad("Name the job");
    await db.prepare("INSERT INTO team_jobs (name, client, value, due_day, steps) VALUES (?,?,?,?,?)")
      .bind(name, clean(body.client, 160), Number(body.value) || 0, isDay(body.due_day) ? body.due_day : "", JSON.stringify((p.job_steps || []).map((s) => ({ s, done: false })))).run();
    return json({ ok: true });
  }
  if (what === "job" && id && verb === "PATCH") {
    const j = await db.prepare("SELECT * FROM team_jobs WHERE id=?").bind(id).first(); if (!j) return bad("Not found", 404);
    const steps = Array.isArray(body.steps) ? JSON.stringify(body.steps.slice(0, 60).map((x) => ({ s: clean(x.s, 200), done: !!x.done })).filter((x) => x.s)) : j.steps;
    await db.prepare("UPDATE team_jobs SET steps=?, due_day=?, notes=?, status=? WHERE id=?").bind(steps, body.due_day !== undefined ? (isDay(body.due_day) ? body.due_day : "") : j.due_day,
      clean(body.notes ?? j.notes, 4000), ["open", "done"].includes(body.status) ? body.status : j.status, id).run();
    return json({ ok: true });
  }

  // ---------------------------------------------------------------- money
  if (what === "expense" && verb === "POST") {
    const amount = Math.round(Number(body.amount) * 100) / 100; if (!(amount > 0)) return bad("Enter the amount");
    if (!clean(body.what, 200)) return bad("What was it for?");
    await db.prepare("INSERT INTO team_expenses (day, what, category, amount) VALUES (?,?,?,?)").bind(isDay(body.day) ? body.day : today, clean(body.what, 200), clean(body.category, 40) || "Other", amount).run();
    return json({ ok: true });
  }
  if (what === "expense" && id && verb === "DELETE") { await db.prepare("DELETE FROM team_expenses WHERE id=?").bind(id).run(); return json({ ok: true }); }
  if (what === "books.csv" && verb === "GET") {
    const rows = arr(await db.prepare(`SELECT * FROM (SELECT day, 'Income' type, who, what, how detail, amount FROM (${incomeSql}) UNION ALL SELECT day, 'Expense', '', what, category, -amount FROM team_expenses) ORDER BY day`).all());
    // A leading quote mark stops Excel from running text that starts like a formula
    const cell = (v) => '"' + String(v ?? "").replace(/"/g, '""').replace(/^([=+\-@])(?!\d)/, "'$1") + '"';
    return new Response(["Date,Type,Who,What,Category or method,Amount", ...rows.map((r) => [r.day, r.type, r.who, r.what, r.detail, r.amount].map(cell).join(","))].join("\r\n"),
      { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=books.csv" } });
  }

  // ---------------------------------------------------------------- setup
  if (what === "profile" && verb === "PUT") {
    const out = {}, src = body.profile || {};
    for (const [k, d] of Object.entries(DEFAULT_PROFILE)) {      // only known fields are saved
      if (src[k] === undefined || k === "booking") continue;
      if (typeof d === "string") out[k] = clean(src[k], 4000);
      else if (typeof d === "number") out[k] = Number(src[k]) || 0;
      else if (typeof d === "boolean") out[k] = !!src[k];
      else if (k === "services" && Array.isArray(src[k])) out[k] = src[k].slice(0, 100).map((s) => ({ name: clean(s.name, 200), unit: clean(s.unit, 20) || "each", price: Math.max(0, Number(s.price) || 0) })).filter((s) => s.name);
      else if (Array.isArray(d) && Array.isArray(src[k])) out[k] = src[k].slice(0, 60).map((s) => clean(s, 200)).filter(Boolean);
    }
    if (!out.name) return bad("The business name is empty");
    if (out.email && !isEmail(out.email)) return bad("That email address does not look right.");
    if (out.pay_link && !/^https:\/\/\S+$/.test(out.pay_link)) return bad("The payment link must start with https://");
    if (out.accent && !/^#[0-9a-fA-F]{6}$/.test(out.accent)) return bad("The color must look like #7CFF00");
    try { new Intl.DateTimeFormat("en-US", { timeZone: out.timezone }); } catch { return bad("That time zone is not one I know. Example: America/Chicago"); }
    out.site = (out.site || "").replace(/\/+$/, "");
    const b = src.booking || {}, time = (t, d) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t || "") ? t : d, B = DEFAULT_PROFILE.booking;
    out.booking = { title: clean(b.title, 120) || B.title, days: (Array.isArray(b.days) ? b.days : B.days).map(Number).filter((n) => n >= 0 && n <= 6), start: time(b.start, B.start), end: time(b.end, B.end),
      minutes: Math.min(240, Math.max(10, Number(b.minutes) || 30)), notice_hours: Math.max(0, Number(b.notice_hours) || 0), days_ahead: Math.min(90, Math.max(1, Number(b.days_ahead) || 21)),
      closed: (Array.isArray(b.closed) ? b.closed : B.closed).map((x) => clean(x, 10)).filter((x) => /^(\d{4}-)?\d{2}-\d{2}$/.test(x)).slice(0, 100),
      topics: (Array.isArray(b.topics) ? b.topics : B.topics).map((x) => clean(x, 100)).filter(Boolean).slice(0, 20) };
    if (out.booking.end <= out.booking.start) return bad("The booking end time must be after the start time.");
    await setSetting(db, "team_profile", JSON.stringify(out));
    return json({ ok: true });
  }
  return bad("Unknown route", 404);
}

// Numbers run Q-1001, Q-1002 ... and INV-1001, INV-1002 ...
async function addDoc(db, type, today, v) {
  const pre = type === "quote" ? "Q-" : "INV-";
  const r = await db.prepare(`INSERT INTO team_docs (client, contact, email, address, title, lines, notes, tax_rate, subtotal, tax, total, due_day, lead_id, type, token, doc_day, number)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, ? || (SELECT COALESCE(MAX(CAST(SUBSTR(number, ?) AS INTEGER)),1000)+1 FROM team_docs WHERE type=?))`).bind(...v, type, token(), today, pre, pre.length + 1, type).run();
  return r.meta.last_row_id;
}
