// CRM API — everything under /api/crm/* requires  Authorization: Bearer <CRM_KEY>
//   GET   /api/crm/stats                 headline numbers
//   GET   /api/crm/leads?status=&q=      list (newest first, max 500)
//   GET   /api/crm/lead/:id              one lead + its visits + activity
//   PATCH /api/crm/lead/:id              {status?, value?, notes?, note?}  (note = append to activity)
//   DELETE /api/crm/lead/:id
//   POST  /api/crm/block                 {lead_id}  block the sender AND delete that lead
//   GET   /api/crm/blocked               blocked senders + how many times each tried again
//   DELETE /api/crm/blocked/:id          unblock
//   POST  /api/crm/verify/:id            run the full company check on one lead
//   PATCH lead/:id {not_spam:true}       "I know them", clears the warning on one lead
//   GET   /api/crm/visits?days=30        page-view summary + recent sessions
//   GET   /api/crm/sales                 PayPal events
//   GET   /api/crm/export.csv            all leads as CSV
// Marketing agent:
//   GET   /api/crm/marketing             setup status + posts from the last 60 days
//   POST  /api/crm/write                 {force?, slug?}  agent writes posts now
//   PATCH /api/crm/post/:id              {body?, status?}  edit, approve, reject, mark posted
//   POST  /api/crm/post/:id/publish      send to Facebook / Instagram
//   GET   /api/crm/results?days=90       clicks, leads, sales, spend and ROI per post and platform
//   POST  /api/crm/spend                 {day, platform, campaign?, amount, note?}
//   DELETE /api/crm/spend/:id
//   POST  /api/crm/linkedin/start        returns the LinkedIn sign-in link
//   POST  /api/crm/linkedin/disconnect
import { json, bad, readJson, clean, authed, lastEvents, logEvent } from "../../_lib.js";
import { fullVerify, ensureCheckTable } from "../../_verify.js";
import { blockTargets, ensureBlockTable } from "../../_spam.js";
import { setupStatus, today, writeDailyPosts, publishPost, carouselSlides, results, PLATFORMS, ensureArticleShares, publishArticleFacebook } from "../../_agent.js";
import { writeWeeklyArticle, listArticles, ensureArticlesTable, notifyIndexNow } from "../../_articles.js";
import { linkedinStatus, startUrl as linkedinStartUrl, setSetting } from "../../_linkedin.js";

const POST_STATUSES = ["draft", "approved", "posted", "rejected"];

const STATUSES = ["new", "contacted", "demo", "quoted", "won", "lost", "stop"];

export async function onRequest({ request, env, params }) {
  if (!authed(request, env)) return bad("Unauthorized", 401);
  if (!env.DB) return bad("Database not bound", 500);
  const db = env.DB;
  const parts = (params.path || []);
  const url = new URL(request.url);
  const route = parts[0] || "";
  const id = parseInt(parts[1] || "0", 10);

  if (route === "stats" && request.method === "GET") {
    const q = async (sql, ...b) => (await db.prepare(sql).bind(...b).first()) || {};
    const byStatus = (await db.prepare("SELECT status, COUNT(*) n FROM leads GROUP BY status").all()).results;
    return json({
      ok: true,
      leads_total: (await q("SELECT COUNT(*) n FROM leads")).n || 0,
      leads_7d: (await q("SELECT COUNT(*) n FROM leads WHERE created_at >= datetime('now','-7 days')")).n || 0,
      leads_new: (await q("SELECT COUNT(*) n FROM leads WHERE status='new'")).n || 0,
      views_7d: (await q("SELECT COUNT(*) n FROM visits WHERE type='view' AND at >= datetime('now','-7 days')")).n || 0,
      visitors_7d: (await q("SELECT COUNT(DISTINCT sid) n FROM visits WHERE at >= datetime('now','-7 days')")).n || 0,
      checkouts_7d: (await q("SELECT COUNT(*) n FROM visits WHERE type='checkout' AND at >= datetime('now','-7 days')")).n || 0,
      sales_30d: (await q("SELECT COALESCE(SUM(amount),0) s, COUNT(*) n FROM sales WHERE at >= datetime('now','-30 days') AND event_type IN ('PAYMENT.CAPTURE.COMPLETED','PAYMENT.SALE.COMPLETED','BILLING.SUBSCRIPTION.ACTIVATED')")),
      pipeline_value: (await q("SELECT COALESCE(SUM(value),0) v FROM leads WHERE status IN ('contacted','demo','quoted')")).v || 0,
      by_status: byStatus,
    });
  }

  if (route === "leads" && request.method === "GET") {
    const status = clean(url.searchParams.get("status"), 20);
    const qs = clean(url.searchParams.get("q"), 100);
    await ensureCheckTable(db);
    let sql = "SELECT id, created_at, updated_at, kind, status, priority, name, company, email, phone, city, item, item_label, interest, timeframe, value, page, sid, ip_country, message, EXISTS(SELECT 1 FROM activity a WHERE a.lead_id=leads.id AND a.kind='notspam') AS cleared, (SELECT level FROM lead_checks c WHERE c.lead_id=leads.id) AS chk, (SELECT stage FROM lead_checks c WHERE c.lead_id=leads.id) AS stage FROM leads WHERE 1=1";
    const b = [];
    if (status && STATUSES.includes(status)) { sql += " AND status=?"; b.push(status); }
    if (qs) { sql += " AND (name LIKE ? OR company LIKE ? OR email LIKE ? OR item_label LIKE ? OR message LIKE ?)"; for (let i = 0; i < 5; i++) b.push("%" + qs + "%"); }
    sql += " ORDER BY id DESC LIMIT 500";
    // flag = label for the Check column. needs_check = the full company check has not been tried yet.
    const leads = (await db.prepare(sql).bind(...b).all()).results.map(({ message, cleared, chk, stage, ...l }) => {
      const known = cleared || l.kind === "paypal" || l.status === "won";
      return { ...l, snippet: String(message || "").slice(0, 160), flag: known ? "known" : chk || "none",
        needs_check: !known && l.status === "new" && (!stage || stage === "quick") };
    });
    return json({ ok: true, leads });
  }

  if (route === "lead" && id) {
    if (request.method === "GET") {
      const lead = await db.prepare("SELECT * FROM leads WHERE id=?").bind(id).first();
      if (!lead) return bad("Not found", 404);
      const visits = lead.sid ? (await db.prepare("SELECT at, type, page, item, ref, country, device FROM visits WHERE sid=? ORDER BY at DESC LIMIT 200").bind(lead.sid).all()).results : [];
      const activity = (await db.prepare("SELECT at, kind, body FROM activity WHERE lead_id=? ORDER BY id DESC").bind(id).all()).results;
      const sales = lead.email ? (await db.prepare("SELECT at, event_type, item, amount, currency, subscription_id FROM sales WHERE payer_email=? ORDER BY id DESC").bind(lead.email).all()).results : [];
      const cleared = activity.some((a) => a.kind === "notspam");
      await ensureCheckTable(db);
      const row = await db.prepare("SELECT at, result FROM lead_checks WHERE lead_id=?").bind(id).first();
      const known = cleared || lead.kind === "paypal" || lead.status === "won";
      const check = { known, at: row ? row.at : "", ...(row ? JSON.parse(row.result) : { level: "none", stage: "", checks: [], sources: [], summary: "" }) };
      return json({ ok: true, lead, visits, activity, sales, check, block_targets: blockTargets(lead.email) });
    }
    if (request.method === "PATCH") {
      const b = await readJson(request); if (!b) return bad("Expected JSON");
      const sets = [], vals = [];
      if (b.status !== undefined) { if (!STATUSES.includes(b.status)) return bad("Bad status"); sets.push("status=?"); vals.push(b.status);
        await db.prepare("INSERT INTO activity (lead_id, kind, body) VALUES (?,?,?)").bind(id, "status", "Status → " + b.status).run(); }
      if (b.value !== undefined) { sets.push("value=?"); vals.push(parseFloat(b.value) || 0); }
      if (b.notes !== undefined) { sets.push("notes=?"); vals.push(clean(b.notes, 8000)); }
      if (b.not_spam) await db.prepare("INSERT INTO activity (lead_id, kind, body) VALUES (?,?,?)").bind(id, "notspam", "You marked this sender as known").run();
      if (b.note) await db.prepare("INSERT INTO activity (lead_id, kind, body) VALUES (?,?,?)").bind(id, clean(b.note_kind, 10) || "note", clean(b.note, 4000)).run();
      if (sets.length) { sets.push("updated_at=datetime('now')"); vals.push(id);
        await db.prepare("UPDATE leads SET " + sets.join(", ") + " WHERE id=?").bind(...vals).run(); }
      return json({ ok: true });
    }
    if (request.method === "DELETE") {
      await ensureCheckTable(db);
      await db.prepare("DELETE FROM lead_checks WHERE lead_id=?").bind(id).run();
      await db.prepare("DELETE FROM activity WHERE lead_id=?").bind(id).run();
      await db.prepare("DELETE FROM leads WHERE id=?").bind(id).run();
      return json({ ok: true });
    }
  }

  // ---------------------------------------------------------------- full company check
  if (route === "verify" && id && request.method === "POST") {
    const lead = await db.prepare("SELECT * FROM leads WHERE id=?").bind(id).first();
    if (!lead) return bad("Lead not found", 404);
    return json({ ok: true, check: await fullVerify(env, lead) });
  }

  // ---------------------------------------------------------------- blocked senders
  if (route === "block" && request.method === "POST") {
    const b = await readJson(request); if (!b) return bad("Expected JSON");
    const leadId = parseInt(b.lead_id || "0", 10);
    const lead = await db.prepare("SELECT id, name, company, email FROM leads WHERE id=?").bind(leadId).first();
    if (!lead) return bad("Lead not found", 404);
    const targets = blockTargets(lead.email);
    if (!targets.length) return bad("This lead has no email that can be blocked. Use Delete lead instead.");
    await ensureBlockTable(db); await ensureCheckTable(db);
    // All together: if the block fails, the lead is not deleted
    await db.batch([
      ...targets.map((v) => db.prepare("INSERT OR IGNORE INTO blocked_senders (value, label) VALUES (?,?)").bind(v, lead.company || lead.name || "")),
      db.prepare("DELETE FROM lead_checks WHERE lead_id=?").bind(leadId),
      db.prepare("DELETE FROM activity WHERE lead_id=?").bind(leadId),
      db.prepare("DELETE FROM leads WHERE id=?").bind(leadId),
    ]);
    return json({ ok: true, blocked: targets });
  }
  if (route === "blocked") {
    await ensureBlockTable(db);
    if (request.method === "GET") return json({ ok: true, blocked: (await db.prepare("SELECT * FROM blocked_senders ORDER BY id DESC LIMIT 500").all()).results });
    if (request.method === "DELETE" && id) { await db.prepare("DELETE FROM blocked_senders WHERE id=?").bind(id).run(); return json({ ok: true }); }
  }

  if (route === "visits" && request.method === "GET") {
    const days = Math.min(365, Math.max(1, parseInt(url.searchParams.get("days") || "30", 10)));
    const since = "-" + days + " days";
    const pages = (await db.prepare("SELECT page, COUNT(*) views, COUNT(DISTINCT sid) visitors FROM visits WHERE type='view' AND at >= datetime('now',?) GROUP BY page ORDER BY views DESC LIMIT 40").bind(since).all()).results;
    const daily = (await db.prepare("SELECT date(at) d, COUNT(*) views, COUNT(DISTINCT sid) visitors FROM visits WHERE type='view' AND at >= datetime('now',?) GROUP BY d ORDER BY d").bind(since).all()).results;
    const refs = (await db.prepare("SELECT CASE WHEN ref='' THEN '(direct)' ELSE ref END ref, COUNT(*) n FROM visits WHERE type='view' AND at >= datetime('now',?) GROUP BY 1 ORDER BY n DESC LIMIT 20").bind(since).all()).results;
    const countries = (await db.prepare("SELECT country, COUNT(DISTINCT sid) n FROM visits WHERE at >= datetime('now',?) GROUP BY country ORDER BY n DESC LIMIT 15").bind(since).all()).results;
    const sessions = (await db.prepare(
      `SELECT v.sid, MIN(v.at) first_at, MAX(v.at) last_at, COUNT(*) hits, SUM(v.type='checkout') checkouts,
              MAX(v.country) country, MAX(v.device) device, MAX(v.ref) ref,
              (SELECT GROUP_CONCAT(page, ' → ') FROM (SELECT page FROM visits WHERE sid=v.sid ORDER BY at LIMIT 8)) path,
              (SELECT id FROM leads WHERE leads.sid=v.sid ORDER BY id DESC LIMIT 1) lead_id,
              (SELECT COALESCE(company,name,email) FROM leads WHERE leads.sid=v.sid ORDER BY id DESC LIMIT 1) lead_name
       FROM visits v WHERE v.at >= datetime('now',?) GROUP BY v.sid ORDER BY last_at DESC LIMIT 200`).bind(since).all()).results;
    return json({ ok: true, days, pages, daily, refs, countries, sessions });
  }

  if (route === "sales" && request.method === "GET") {
    return json({ ok: true, sales: (await db.prepare("SELECT id, at, event_type, payer_email, payer_name, item, amount, currency, subscription_id, txn_id, status FROM sales ORDER BY id DESC LIMIT 500").all()).results });
  }

  if (route === "export.csv" && request.method === "GET") {
    const rows = (await db.prepare("SELECT id, created_at, status, kind, priority, name, company, email, phone, address, city, zip, item_label, interest, timeframe, value, notes, message FROM leads ORDER BY id DESC").all()).results;
    const esc = (v) => '"' + String(v === null || v === undefined ? "" : v).replace(/"/g, '""') + '"';
    const head = Object.keys(rows[0] || { id: 0 });
    const csv = [head.join(",")].concat(rows.map((r) => head.map((k) => esc(r[k])).join(","))).join("\r\n");
    return new Response(csv, { headers: { "content-type": "text/csv", "content-disposition": "attachment; filename=shellkey-leads.csv" } });
  }

  // ---------------------------------------------------------------- marketing agent
  if (route === "marketing" && request.method === "GET") {
    let posts = [], tables = true;
    try {
      posts = (await db.prepare("SELECT * FROM posts WHERE day >= date('now','-60 days') ORDER BY day DESC, id ASC").all()).results;
      posts.forEach((p) => { const sl = carouselSlides(p); if (sl) { p.slides = sl; p.pdf = sl[0].replace(/-1\.jpg$/, ".pdf"); } });
    }
    catch (e) { tables = false; }
    const li = await linkedinStatus(env);
    return json({ ok: true, setup: Object.assign(setupStatus(env), { tables, linkedin: li.connected, linkedin_app: li.app,
      linkedin_days_left: li.days_left, linkedin_name: li.name, email: !!env.CF_EMAIL_API_TOKEN }), today: today(), posts,
      last: await lastEvents(env) });
  }

  if (route === "write" && request.method === "POST") {
    const b = (await readJson(request)) || {};
    try {
      const r = await writeDailyPosts(env, { force: !!b.force, slug: clean(b.slug, 80) });
      await logEvent(env, "morning_run", true, "CRM button: " + (r.skipped ? "today's posts were already written" : `wrote ${(r.created || []).length} posts about ${r.product}`));
      return json(r);
    } catch (e) { await logEvent(env, "morning_run", false, "CRM button failed: " + String(e.message || e)); return bad(String(e.message || e), 500); }
  }

  if (route === "linkedin" && request.method === "POST") {
    try {
      if (parts[1] === "start") return json({ ok: true, url: await linkedinStartUrl(env) });
      if (parts[1] === "disconnect") { await setSetting(db, "linkedin", "{}"); return json({ ok: true }); }
    } catch (e) { return bad(String(e.message || e).includes("no such table") ? "Run the settings table SQL in the D1 console first." : String(e.message || e), 400); }
  }

  if (route === "post" && id) {
    if (request.method === "POST" && parts[2] === "publish") {
      try { return json(await publishPost(env, id)); }
      catch (e) { return bad(String(e.message || e), 400); }
    }
    if (request.method === "PATCH") {
      const b = await readJson(request); if (!b) return bad("Expected JSON");
      const sets = [], vals = [];
      if (b.body !== undefined) { const t = clean(b.body, 5000); if (!t) return bad("Post text is empty"); sets.push("body=?"); vals.push(t); }
      if (b.status !== undefined) {
        if (!POST_STATUSES.includes(b.status)) return bad("Bad status");
        sets.push("status=?"); vals.push(b.status);
        if (b.status === "posted") sets.push("posted_at=COALESCE(posted_at, datetime('now'))", "error=NULL");
      }
      if (!sets.length) return bad("Nothing to change");
      sets.push("updated_at=datetime('now')"); vals.push(id);
      await db.prepare("UPDATE posts SET " + sets.join(", ") + " WHERE id=?").bind(...vals).run();
      return json({ ok: true });
    }
  }

  // =====================================================================
  // ARTICLE DISTRIBUTION RESULTS — READ ONLY
  // PURPOSE: Attribute tracked article landing-page visits and leads to
  //          the channel chosen in the article-share dropdown.
  // PSEUDOCODE: 1. Find visits with article campaign tags.
  //             2. Group by article and channel.
  //             3. Count distinct visitor sessions and resulting leads.
  //             4. Return summary for the CRM, never modify records.
  // SAFE TO EDIT: Default lookback (90) or allowed maximum (365) days.
  // =====================================================================
  if (route === "article-distribution" && request.method === "GET") {
    const days = Math.min(365, Math.max(1, parseInt(url.searchParams.get("days") || "90", 10) || 90));
    const since = "-" + days + " days";
    const rows = (await db.prepare(`
      SELECT
        v.utm_source AS channel,
        v.utm_campaign AS campaign,
        COUNT(*) AS views,
        COUNT(DISTINCT v.sid) AS visitors,
        (SELECT COUNT(DISTINCT l.id) FROM leads l WHERE l.sid IN
          (SELECT DISTINCT v2.sid FROM visits v2 WHERE v2.utm_campaign=v.utm_campaign)) AS leads
      FROM visits v
      WHERE v.utm_campaign LIKE 'article_%'
        AND v.at >= datetime('now', ?)
      GROUP BY v.utm_campaign, v.utm_source
      ORDER BY leads DESC, visitors DESC, views DESC
      LIMIT 200
    `).bind(since).all()).results || [];
    // Campaign format is article_<article id>_<channel>.
    const articleIds = [...new Set(rows.map(x => Number((x.campaign || "").match(/^article_(\d+)_/)?.[1] || 0)).filter(Boolean))];
    const articleMap = new Map();
    for (const id of articleIds) {
      const a = await db.prepare("SELECT id, title, slug FROM articles WHERE id=?").bind(id).first().catch(() => null);
      if (a) articleMap.set(id,a);
    }
    return json({ok:true,days,rows:rows.map(x=>{
      const id = Number((x.campaign || "").match(/^article_(\d+)_/)?.[1] || 0);
      return {...x,id,title:articleMap.get(id)?.title || "",slug:articleMap.get(id)?.slug || ""};
    })});
  }
  // =================== END ARTICLE DISTRIBUTION RESULTS =================

  // ---------------------------------------------------------------- weekly articles
  if (route === "articles" && request.method === "GET") {
    try {
      const articles=await listArticles(db);
      let shares=[];
      try {await ensureArticleShares(db);shares=(await db.prepare("SELECT article_id,status FROM article_shares WHERE platform='facebook'").all()).results||[];} catch(e) {}
      const statusById=Object.fromEntries(shares.map(s=>[s.article_id,s.status]));
      return json({ok:true,articles:articles.map(a=>({...a,facebook_status:statusById[a.id]||""}))});
    }
    catch (e) { return bad(String(e.message || e), 500); }
  }
  if (route === "article" && !id && request.method === "POST") {      // "Write an article now"
    const b = (await readJson(request)) || {};
    try { return json(await writeWeeklyArticle(env, { force: true, slug: clean(b.slug, 80), request })); }
    catch (e) { return bad(String(e.message || e), 500); }
  }
  if (route === "article" && id && parts[2] === "facebook" && request.method === "POST") {
    const body=await readJson(request);
    if(body?.approved!==true) return bad("Explicit approval required.");
    const caption=clean(body.caption,2000);
    if(!caption) return bad("Caption required.");
    try {return json(await publishArticleFacebook(env,request,id,caption));}
    catch(e){return bad(String(e.message||e),400);}
  }
  if (route === "article" && id && request.method === "PATCH") {      // Hide / Show
    const b = (await readJson(request)) || {};
    if (!["published", "hidden"].includes(b.status)) return bad("Bad status");
    await ensureArticlesTable(db);
    const oldArticle = await db.prepare("SELECT slug,status FROM articles WHERE id=?").bind(id).first();
    await db.prepare("UPDATE articles SET status=? WHERE id=?").bind(b.status, id).run();
    if (oldArticle && oldArticle.status !== b.status) await notifyIndexNow(env, request, oldArticle.slug);
    return json({ ok: true });
  }

  if (route === "results" && request.method === "GET") {
    const days = Math.min(730, Math.max(1, parseInt(url.searchParams.get("days") || "90", 10)));
    try { return json(await results(db, days)); }
    catch (e) { return bad("Results need the marketing tables. Run the new part of schema.sql in the D1 console. (" + e.message + ")", 500); }
  }

  if (route === "spend") {
    if (request.method === "POST") {
      const b = await readJson(request); if (!b) return bad("Expected JSON");
      const amount = parseFloat(b.amount);
      const platform = clean(b.platform, 20).toLowerCase();
      if (!(amount > 0)) return bad("Enter the amount you spent");
      if (!PLATFORMS.includes(platform) && platform !== "fbgroup" && platform !== "other") return bad("Pick a platform");
      const day = /^\d{4}-\d{2}-\d{2}$/.test(b.day || "") ? b.day : today();
      await db.prepare("INSERT INTO spend (day, platform, campaign, amount, note) VALUES (?,?,?,?,?)")
        .bind(day, platform, clean(b.campaign, 20), amount, clean(b.note, 300)).run();
      return json({ ok: true });
    }
    if (request.method === "DELETE" && id) {
      await db.prepare("DELETE FROM spend WHERE id=?").bind(id).run();
      return json({ ok: true });
    }
  }

  return bad("Unknown route", 404);
}
