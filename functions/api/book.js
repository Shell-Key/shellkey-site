// ============================================================
// BOOKING PAGE API (public) - used by book.html
//   GET  /api/book            open times and the business name, logo and phone
//   GET  /api/book?c=TOKEN    one booking, so the person can cancel it
//   POST /api/book            {start, name, email, phone, ...}  book a time
//   POST /api/book            {cancel: TOKEN}                   cancel it
// PSEUDOCODE for a new booking:
//   1. Drop robots (hidden field, too many tries, blocked senders).
//   2. The time must be one of the open times. Never trust the browser.
//   3. Save the lead in the CRM, then the booking. The database refuses a
//      time that is already taken, so two people can never get the same one.
//   4. Run the fake-sender check and tell the owner.
// ============================================================
import { json, bad, readJson, clean, isEmail, geo } from "../_lib.js";
import { findBlock } from "../_spam.js";
import { quickVerify } from "../_verify.js";
import { ensureTeam, loadProfile, publicProfile, openSlots, token, sendMail, bookingEmail, niceTime, sqlTime, ms } from "../_team.js";

const TRIES = new Map();   // 6 tries per 10 minutes from one address
function tooMany(request) {
  const ip = request.headers.get("cf-connecting-ip") || "?", now = Date.now(), hits = (TRIES.get(ip) || []).filter((t) => now - t < 600000);
  hits.push(now); TRIES.set(ip, hits); return hits.length > 6;
}
const taken = async (db) => new Set(((await db.prepare("SELECT start_utc FROM team_bookings WHERE status='booked' AND start_utc >= datetime('now')").all()).results || []).map((r) => r.start_utc));

export async function onRequestGet({ request, env }) {
  if (!env.DB) return bad("Booking is not set up yet.", 500);
  await ensureTeam(env.DB);
  const { p } = await loadProfile(env.DB), c = clean(new URL(request.url).searchParams.get("c"), 60);
  if (c) {
    const b = await env.DB.prepare("SELECT start_utc, minutes, status FROM team_bookings WHERE token=?").bind(c).first();
    if (!b) return bad("That booking was not found.", 404);
    return json({ ok: true, business: publicProfile(p), booking: { ...b, when: niceTime(ms(b.start_utc), p.timezone), past: ms(b.start_utc) < Date.now() } });
  }
  return json({ ok: true, business: publicProfile(p), title: p.booking.title, minutes: p.booking.minutes, topics: p.booking.topics,
    slots: openSlots(p, await taken(env.DB)).map((t) => new Date(t).toISOString()) });
}

export async function onRequestPost(context) {
  const { request, env } = context, db = env.DB;
  if (!db) return bad("Booking is not set up yet.", 500);
  const b = await readJson(request);
  if (!b) return bad("Expected JSON.");
  if (tooMany(request)) return bad("Too many tries. Please call instead.", 429);
  await ensureTeam(db);
  const { p } = await loadProfile(db);
  const tellOwner = (subject, lines) => sendMail(env, p, { to: env.NOTIFY_TO || p.email, subject, text: lines.join("\n") + `\n\nOpen it: ${p.site}/team.html#calls` });

  if (b.cancel) {
    const row = await db.prepare("SELECT * FROM team_bookings WHERE token=?").bind(clean(b.cancel, 60)).first();
    if (!row) return bad("That booking was not found.", 404);
    const r = await db.prepare("UPDATE team_bookings SET status='canceled' WHERE id=? AND status='booked'").bind(row.id).run();
    if (r.meta.changes) context.waitUntil(tellOwner(`Call canceled: ${row.name}`, [`${row.name} canceled the call set for ${niceTime(ms(row.start_utc), p.timezone)}.`, "The time is open again."]));
    return json({ ok: true });
  }

  if (b.website) return json({ ok: true, when: "" });   // hidden field only robots fill in
  const f = { name: clean(b.name, 120), company: clean(b.company, 160), email: clean(b.email, 160).toLowerCase(), phone: clean(b.phone, 40), topic: clean(b.topic, 100), message: clean(b.message, 2000), sid: clean(b.sid, 60) };
  if (!f.name || !f.phone) return bad("Please give your name and a phone number.");
  if (!isEmail(f.email)) return bad("That email address does not look right.");
  const start = Date.parse(b.start || "");
  if (!start || !openSlots(p, await taken(db)).includes(start)) return bad("That time was just taken. Please pick another one.", 409);
  if (await findBlock(db, f.email)) return json({ ok: true, when: niceTime(start, p.timezone) });
  if (await db.prepare("SELECT 1 FROM team_bookings WHERE email=? AND status='booked' AND start_utc > datetime('now')").bind(f.email).first()) return bad("You already have a call booked. Use the link in your email to change it, or call us.", 409);

  const tok = token(), g = geo(request);
  let row;
  try {
    row = await db.prepare("INSERT INTO team_bookings (token, start_utc, minutes, name, company, email, phone, topic, message) VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(tok, sqlTime(start), p.booking.minutes, f.name, f.company, f.email, f.phone, f.topic, f.message).run();
  } catch { return bad("That time was just taken. Please pick another one.", 409); }
  const lead = await db.prepare(`INSERT INTO leads (kind, name, company, email, phone, interest, timeframe, message, page, sid, ip_country, user_agent) VALUES ('booking',?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(f.name, f.company, f.email, f.phone, f.topic, "Call " + niceTime(start, p.timezone), f.message, "/book.html", f.sid, g.country, g.ua).run();
  const leadId = lead.meta.last_row_id;
  await db.prepare("UPDATE team_bookings SET lead_id=? WHERE id=?").bind(leadId, row.meta.last_row_id).run();

  context.waitUntil((async () => {
    let v = { level: "unver" };
    try { v = await quickVerify(env, { ...f, kind: "booking", id: leadId }); } catch { /* the owner still gets told */ }
    if (p.site_sends_email && v.level !== "scam") await sendMail(env, p, { to: f.email, ...bookingEmail(p, { ...f, token: tok, start_utc: sqlTime(start) }, "new") });
    await tellOwner((v.level === "scam" ? "LIKELY SCAM - " : "") + `Call booked: ${f.name}, ${niceTime(start, p.timezone)}`, [
      "Name:    " + f.name, "Company: " + f.company, "Phone:   " + f.phone, "Email:   " + f.email, "About:   " + f.topic, "", f.message]);
  })());
  return json({ ok: true, when: niceTime(start, p.timezone), cancel: "/book.html?c=" + tok, start: new Date(start).toISOString(), minutes: p.booking.minutes });
}
