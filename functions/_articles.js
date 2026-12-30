// Shell Key weekly articles: one how-to article a week about a Shell Key portal or service:
// what it does, how it helps a team, and where it saves time and money. Published on
// shellkey.company/articles/<slug> so Google can send searchers to it for years.
//
//   writeWeeklyArticle(env, {force, slug})  called by the morning agent run (Mondays) or the CRM button
//   renderArticle / renderIndex            used by functions/articles/*.js
//
// Rules: plain English, real job language, no invented customers, numbers, savings figures,
// testimonials or deadlines. Savings are explained (what takes hours today, what replaces it),
// never promised as percentages.
import { approvedTopics } from "./_team.js";
import { CATALOG } from "./_catalog.js";
import { ELI_SERVICE } from "./_services.js";
const ARTICLE_OFFERS = [ELI_SERVICE, ...CATALOG];
import { BRAND } from "./_brand.js";
import { notify, logEvent } from "./_lib.js";
// INDEXNOW: notify on published article changes only.
// Pseudocode: save pending slug, submit once, defer transient failures,
// retry at most one due submission per daily marketing run.
// Safe change: rotate public verification key and matching root text file together.
// Never retry authentication/validation errors automatically.
const INDEXNOW_KEY = "69fd053f927d4c7ebc2c039847ab587d";
const liveRequest = request => request && new URL(request.url).hostname === "shellkey.company";
async function ensureIndexNowQueue(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS indexnow_queue (slug TEXT PRIMARY KEY, attempts INTEGER NOT NULL DEFAULT 0, next_at TEXT NOT NULL DEFAULT (datetime('now')), state TEXT NOT NULL DEFAULT 'pending')").run();
}
async function sendIndexNow(env, slug, attempts) {
  let status = 0, retryAfter = 0;
  try {
    const r = await fetch("https://api.indexnow.org/indexnow", {
      method:"POST", headers:{"content-type":"application/json; charset=utf-8"},
      body:JSON.stringify({host:"shellkey.company",key:INDEXNOW_KEY,keyLocation:"https://shellkey.company/"+INDEXNOW_KEY+".txt",urlList:["https://shellkey.company/articles/"+slug,"https://shellkey.company/articles"]}),
      signal:AbortSignal.timeout(8000)
    });
    status = r.status;
    const header = r.headers.get("Retry-After");
    if(header) retryAfter = /^\d+$/.test(header) ? Number(header)*1000 : Math.max(0,Date.parse(header)-Date.now()) || 0;
  } catch(e) { /* Network errors remain eligible for a later retry. */ }
  const ok = status===200 || status===202;
  const transient = status===0 || status===429 || status>=500;
  const count=attempts+1;
  const state=ok?"accepted":transient&&count<5?"pending":"failed";
  const delay=Math.max(retryAfter,86400000*Math.pow(2,Math.min(attempts,3)));
  const next=new Date(Date.now()+Math.min(delay, 30*86400000)).toISOString().slice(0,19).replace("T"," ");
  await env.DB.prepare("UPDATE indexnow_queue SET attempts=?,next_at=?,state=? WHERE slug=?").bind(count,next,state,slug).run();
  await logEvent(env,"indexnow",ok,(status?"HTTP "+status:"Network failure")+" — "+slug+" ("+state+", attempt "+count+")");
  return {ok,status,state};
}
export async function notifyIndexNow(env, request, slug) {
  if (!liveRequest(request) || !/^[a-z0-9-]+$/.test(slug)) return {skipped:true};
  try {
    await ensureIndexNowQueue(env.DB);
    await env.DB.prepare("INSERT INTO indexnow_queue (slug) VALUES (?) ON CONFLICT(slug) DO UPDATE SET attempts=0,next_at=datetime('now'),state='pending'").bind(slug).run();
    // Respect a recent domain-wide rate limit; leave the new URL queued.
    const recent=await env.DB.prepare("SELECT 1 AS hit FROM system_log WHERE kind='indexnow' AND detail LIKE 'HTTP 429%' AND at > datetime('now','-1 day') LIMIT 1").first();
    if(recent) return {queued:true};
    return await sendIndexNow(env,slug,0);
  } catch(e) { await logEvent(env,"indexnow",false,"Queue failure — "+slug);return {ok:false}; }
}
export async function retryIndexNow(env, request) {
  if(!liveRequest(request)) return {skipped:true};
  try {
    await ensureIndexNowQueue(env.DB);
    // Recover the existing failed ELI submission (and any earlier legacy 429s).
    await env.DB.prepare("INSERT OR IGNORE INTO indexnow_queue (slug,attempts,next_at) SELECT a.slug,1,datetime(MAX(l.at),'+1 day') FROM articles a JOIN system_log l ON l.kind='indexnow' AND l.detail='HTTP 429 — '||a.slug GROUP BY a.slug").run();
    const recent=await env.DB.prepare("SELECT 1 AS hit FROM system_log WHERE kind='indexnow' AND detail LIKE 'HTTP 429%' AND at > datetime('now','-1 day') LIMIT 1").first();
    if(recent) return {skipped:true};
    const due=await env.DB.prepare("SELECT slug,attempts FROM indexnow_queue WHERE state='pending' AND next_at<=datetime('now') ORDER BY next_at LIMIT 1").first();
    if(!due) return {skipped:true};
    return await sendIndexNow(env,due.slug,due.attempts);
  } catch(e) {await logEvent(env,"indexnow",false,"Retry queue error");return {ok:false};}
}

const MODEL = "claude-sonnet-5-5";
// DAILY ARTICLES (Dec 2026): one article every weekday.
//   Monday     = a product article (how one Shell Key portal or service helps a team)
//   Tue-Fri    = a field article from BRAND.article_topics (turnarounds, shutdowns, new construction,
//                inspection/NDE), teaching first and pointing to the related Shell Key service.
// New articles are saved as DRAFTS. Kirby gets the full text by email and presses Publish in
// the CRM to publish. Set ARTICLES_AUTO_PUBLISH = yes in Cloudflare to publish without approval.
const ARTICLE_DAYS = ["Mon", "Wed", "Fri"];   // same days as the social posts
const PRODUCT_DAY = "Mon";
const CATEGORIES = [...(BRAND.post_categories || ["software", "wallcharts", "apps", "builds"]), "services"];

export async function ensureArticlesTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS articles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    slug TEXT NOT NULL UNIQUE,
    item TEXT, item_label TEXT,
    title TEXT NOT NULL, description TEXT NOT NULL,
    body TEXT NOT NULL,                       -- JSON: {lede, sections:[{heading, paragraphs[], bullets[]}]}
    status TEXT NOT NULL DEFAULT 'published'  -- published | hidden
  )`).run();
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);

async function askClaude(env, system, user) {
  const r = await fetch((env.ANTHROPIC_BASE_URL || "https://api.anthropic.com") + "/v1/messages", {
    method: "POST",
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: env.CLAUDE_MODEL || MODEL, max_tokens: 4000, system, messages: [{ role: "user", content: user }] }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("Claude API " + r.status + ": " + ((d.error && d.error.message) || "no detail"));
  const text = (d.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("Claude did not return JSON");
  return JSON.parse(text.slice(a, b + 1));
}

function todayParts() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, weekday: p.weekday };
}

export async function writeWeeklyArticle(env, { force = false, slug = "", request = null } = {}) {
  const db = env.DB;
  await ensureArticlesTable(db);
  const { weekday } = todayParts();
  if (!force) {
    if (!ARTICLE_DAYS.includes(weekday)) return { ok: true, skipped: true, message: "Articles are written Monday, Wednesday and Friday." };
    const recent = await db.prepare("SELECT COUNT(*) n FROM articles WHERE created_at >= datetime('now','-20 hours')").first();
    if (recent.n) return { ok: true, skipped: true, message: "Today's article is already written." };
  }
  if (!env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set in Cloudflare yet");

  // Which product: the one written about least recently (portals, dashboards, apps, development services)
  const pool = ARTICLE_OFFERS.filter((p) => CATEGORIES.includes(p.cat) && !(BRAND.never || []).includes(p.slug));
  const last = {};
  ((await db.prepare("SELECT item, MAX(created_at) d FROM articles GROUP BY item").all()).results || []).forEach((r) => { last[r.item] = r.d; });
  // Field-topic day (Tue-Fri, or a forced run on those days): pick the topic used least recently.
  const findOffer = (s) => ARTICLE_OFFERS.find((p) => p.slug === s) || (s === "project-controls-specialist" ? ELI_SERVICE : null);
  let topic = null;
  // Topics Kirby approved on the Team screen go into the same rotation (new ones have never been used, so they come up first)
  const topics = [...(await approvedTopics(db)), ...(BRAND.article_topics || [])].filter((t) => t && t.topic && findOffer(t.item) && !(BRAND.never || []).includes(t.item));
  if (!slug && last.eli && weekday !== PRODUCT_DAY && topics.length) {
    const used = {};
    ((await db.prepare("SELECT item_label, MAX(created_at) d FROM articles GROUP BY item_label").all()).results || []).forEach((r) => { used[r.item_label] = r.d; });
    topic = [...topics].sort((a, b) => (used[a.topic] || "").localeCompare(used[b.topic] || ""))[0];
  }
  const product = topic ? findOffer(topic.item) : slug ? ARTICLE_OFFERS.find((p) => p.slug === slug) : (!last.eli ? ELI_SERVICE : pool.sort((a, b) => (last[a.slug] || "").localeCompare(last[b.slug] || ""))[0]);
  if (!product) throw new Error("No product to write about");
  const pastTitles = ((await db.prepare("SELECT title FROM articles ORDER BY id DESC LIMIT 20").all()).results || []).map((r) => r.title);

  const system = [
    `You write helpful articles for ${BRAND.company}'s website (${BRAND.site}), ${BRAND.place}, in the owner's voice.`,
    "", "MAIN FOCUS", BRAND.main_focus || "",
    "", "WHO WE ARE", ...BRAND.who_we_are.map((x) => "- " + x),
    "", "AUDIENCES", ...BRAND.audiences.map((x) => "- " + x),
    "", "RULES",
    "- Write for a busy reader who found this on Google. Plain English, short paragraphs (2-3 sentences), US spelling.",
    "- Teach something useful first: the problem, why it costs the team time and money, and how to fix it. The product is the shortcut, not the whole article.",
    "- Explain savings concretely (hours spent re-keying spreadsheets, rework from late information, idle crews, missed bid dates), but NEVER invent numbers, percentages, customers, testimonials, results or deadlines.",
    "- Use real job language where it fits (P6, XER, critical path, workpacks, turnaround, NDE, weld map).",
    "- For ELI and professional services, never publish rates or promise a self-service demo. Request a personalized consultation. Do not overstate capabilities.",
    ...BRAND.avoid.map((x) => "- " + x),
    "- 700 to 1000 words total. 4 to 6 sections. A section may have a short bullet list.",
    "- Title: what someone would type into Google, under 65 characters, no clickbait. Description: one sentence under 155 characters.",
    "", 'Reply with JSON only: {"title":"...","description":"...","lede":"one or two sentences","sections":[{"heading":"...","paragraphs":["..."],"bullets":["..."]}]}',
  ].join("\n");
  const user = topic ? [
    `Write today's article on this topic: ${topic.topic}`,
    "Teach it the way an experienced turnaround and construction hand would explain it to a planner or superintendent: the problem, why it costs time and money on the job, and a practical way to handle it. Most of the article is the lesson.",
    "In the last section, explain in two or three sentences how this Shell Key service or portal helps with it (only use these facts), and invite the reader to get in touch or try the demo if there is one:",
    JSON.stringify({ name: product.name, tagline: product.tagline, description: product.short, highlights: product.bullets,
      free_demo: product.demo ? "yes, free in the browser, no card, no install" : "no" }, null, 1),
    "Only state industry facts and code requirements you are certain of; if unsure, describe the practice in general terms instead.",
    pastTitles.length ? "\nEarlier article titles (do not repeat them):\n" + pastTitles.map((t) => "- " + t).join("\n") : "",
  ].join("\n") : [
    "Write today's article about this product: how it helps a team on turnarounds, shutdowns or new construction, where it saves time and money, and who it is for.",
    "PRODUCT (only use these facts):",
    JSON.stringify({ name: product.name, tagline: product.tagline, description: product.short, highlights: product.bullets,
      price: product.price ? product.price + (product.price_note ? " " + product.price_note : "") : "",
      free_demo: product.demo ? "yes, free in the browser, no card, no install" : "no" }, null, 1),
    pastTitles.length ? "\nEarlier article titles (pick a different angle):\n" + pastTitles.map((t) => "- " + t).join("\n") : "",
  ].join("\n");

  // Owner-approved introductory ELI article; future articles use the normal writer.
  const a = product.slug === "eli" && !last.eli ? {
    title:"From Worklist to Master Schedule with Shell Key ELI",
    description:"Professional scheduling support and intelligent project controls for industrial projects and turnarounds.",
    lede:"A reliable master schedule starts with an organized worklist, a clear scope breakdown and realistic execution logic. Shell Key combines professional scheduling services with ELI (Executive Logic Intelligence) to support this process.",
    sections:[
      {heading:"Start with the worklist",paragraphs:["Work orders and equipment tags often arrive from several sources. Organize the scope by area, system and discipline, then identify missing information before developing activities and logic. A representative worklist can help demonstrate this approach during an initial consultation."]},
      {heading:"Build an integrated master schedule",paragraphs:["Shell Key provides Primavera P6 and Microsoft Project scheduling support. Engineering, procurement, construction, outages and commissioning need to be connected through real execution dependencies. ELI supports professional scheduling workflows; the scheduler still reviews logic, constraints and critical paths before client acceptance."]},
      {heading:"Connect scheduling and reporting",paragraphs:["Project teams need to see progress, milestone changes and upcoming work. Qualifying ongoing scheduling contracts include complimentary access to a project or site reporting portal, with scope agreed during consultation."]},
      {heading:"Choose the right coverage",paragraphs:["Part-time coverage is available at 10 hours per week, dedicated project coverage at 20 hours per week, and customized full site coverage for multiple projects and turnarounds. Remote and onsite support are available. Contact Shell Key for current rates and availability."]},
      {heading:"See ELI with your worklist",paragraphs:["Watch the promotional video in our store and request a personalized demonstration. Bring a representative worklist subject to agreed confidentiality arrangements. Please do not upload confidential project files through the public inquiry form."]}
    ]
  } : await askClaude(env, system, user);
  if (!a.title || !Array.isArray(a.sections) || !a.sections.length) throw new Error("The article came back incomplete; try again.");
  let s = slugify(a.title) || slugify(product.name);
  if (await db.prepare("SELECT 1 FROM articles WHERE slug=?").bind(s).first()) s += "-" + Date.now().toString(36);
  const body = JSON.stringify({ lede: a.lede || "", sections: a.sections });
  // The owner-approved ELI intro goes live; everything else is a draft unless auto-publish is on.
  const autoPublish = String(env.ARTICLES_AUTO_PUBLISH || "").toLowerCase() === "yes" || (product.slug === "eli" && !last.eli);
  const status = autoPublish ? "published" : "draft";
  await db.prepare("INSERT INTO articles (slug, item, item_label, title, description, body, status) VALUES (?,?,?,?,?,?,?)")
    .bind(s, product.slug, topic ? topic.topic : product.name, String(a.title).slice(0, 120), String(a.description || a.lede || "").slice(0, 200), body, status).run();

  const url = `${BRAND.site}/articles/${s}`;
  if (autoPublish) await notifyIndexNow(env, request, s);
  // The whole article goes in the email so it can be read on a phone before publishing.
  const fullText = [a.lede || "", ...a.sections.flatMap((x) => ["", String(x.heading || "").toUpperCase(),
    ...(x.paragraphs || []), ...(x.bullets || []).map((b) => "  - " + b)])];
  await notify(env, autoPublish ? `New article published: ${a.title}` : `Article ready to publish: ${a.title}`, [
    autoPublish ? `Today's article is live on your website:` : `Today's article is written and waiting as a draft (${topic ? "field topic" : "about " + product.name}).`,
    autoPublish ? url : "To publish it: open the CRM, Marketing tab, find it under Articles and press Publish. It goes live at:",
    autoPublish ? "" : url, "",
    autoPublish ? "If you want it taken down, press Hide on the Marketing tab in the CRM." : "Not happy with it? Leave it as a draft, or press Write an article now for a new one.",
    "", "----- ARTICLE -----", "", a.title, "", ...fullText, "",
    "https://shellkey.company/crm.html#marketing",
  ]);
  return { ok: true, slug: s, url, title: a.title, product: product.slug, topic: topic ? topic.topic : "", status };
}

// ---------------------------------------------------------------- pages
async function shell(env, request) {
  const r = await env.ASSETS.fetch(new URL("/article-template.html", request.url));
  if (!r.ok) throw new Error("article-template.html is missing; run build_store.py");
  return r.text();
}
const fill = (tpl, v) => {
  let out = tpl.replaceAll("{{TITLE}}", esc(v.title)).replaceAll("{{DESC}}", esc(v.desc)).replaceAll("{{PATH}}", v.path).replace("{{BODY}}", v.body);
  if(v.image) out=out.replaceAll("https://shellkey.company/assets/img/social/og-image.jpg",esc(v.image)).replace(/<meta property="og:image:(?:width|height)"[^>]*>/g,"");
  return out;
};
const page = (html, status = 200) => new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=600" } });


 // ARTICLE VISUALS: resolve approved product data, escape content, track links.
 // Safe to edit labels; preserve article and product slugs.
 function articleProduct(a){return ARTICLE_OFFERS.find(p=>p.slug===a.item)||(a.item==="project-controls-specialist"?ELI_SERVICE:null);}
 function articleLinks(a,p){
   const track=url=>{const u=new URL(url,BRAND.site);u.searchParams.set("utm_source","article");u.searchParams.set("utm_medium","web");u.searchParams.set("utm_campaign","a"+a.id);return u.toString();};
   const store=track(p?"/store#"+p.slug:"/store"), details=track(p?.url||"/store");
   const action=p?.slug==="eli"?track("/?interest=eli#contact"):p?.demo?track("/demo.html?item="+encodeURIComponent(p.slug)):details;
   return {store,details,action,label:p?.slug==="eli"?"Request demonstration":p?.demo?"Try free demo":"View product",image:new URL(p?.img||"assets/img/social/og-image.jpg",BRAND.site+"/").toString()};
 }
 function articleCover(a,l,p){return '<a class="sk-article-cover" href="'+esc(l.details)+'" aria-label="'+esc("View "+(p?.name||"Shell Key store"))+'"><img src="'+esc(l.image)+'" alt="'+esc(p?.name||a.title)+'" loading="lazy" /></a>';}
 function articleActions(l,slug){return '<div class="sk-article-actions">'+(slug?'<a class="btn btn-primary" href="/articles/'+esc(slug)+'">Read article</a>':'')+'<a class="btn btn-ghost" href="'+esc(l.action)+'">'+esc(l.label)+'</a></div>';}

export async function renderArticle(env, request, slug) {
  await ensureArticlesTable(env.DB);
  const a = await env.DB.prepare("SELECT * FROM articles WHERE slug=? AND status='published'").bind(slug).first();
  const tpl = await shell(env, request);
  if (!a) return page(fill(tpl, { title: "Article not found | Shell Key", desc: "", path: "articles", body: '<div class="article"><h1>Article not found</h1><p><a href="/articles">See all articles</a></p></div>' }), 404);
  const b = JSON.parse(a.body);
  const product = articleProduct(a);
  const links = articleLinks(a, product);
  const sections = (b.sections || []).map((s) => `<h2>${esc(s.heading)}</h2>` +
    (s.paragraphs || []).map((p) => `<p>${esc(p)}</p>`).join("") +
    ((s.bullets || []).length ? `<ul>${s.bullets.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "")).join("\n");
  const date = new Date(a.created_at.replace(" ", "T") + "Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Chicago" });
  const schema = `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "Article", headline: a.title, description: a.description,
    datePublished: a.created_at.replace(" ", "T") + "Z", author: { "@type": "Person", name: BRAND.owner }, publisher: { "@type": "Organization", name: "Shell Key", url: BRAND.site } }).replace(/</g, "\\u003c")}</script>`;
  const body = `<article class="article">
  <p class="meta"><a href="/articles">Articles</a> · ${esc(date)} · ${esc(BRAND.owner)}</p>
  <h1>${esc(a.title)}</h1>
  ${articleCover(a, links, product)}
  ${b.lede ? `<p class="lede">${esc(b.lede)}</p>` : ""}
  ${sections}
  <div class="cta"><h2 style="margin-top:0">Explore Shell Key services and tools</h2><p>${esc(product?.name || "Shell Key")}</p>${articleActions(links, null)}</div>
</article>${schema}`;
  return page(fill(tpl, { title: `${a.title} | Shell Key`, desc: a.description, path: `articles/${a.slug}`, body, image:links.image }));
}

export async function renderIndex(env, request) {
  await ensureArticlesTable(env.DB);
  const rows=(await env.DB.prepare("SELECT id, slug, item, item_label, title, description, created_at FROM articles WHERE status='published' ORDER BY CASE WHEN item='eli' THEN 0 ELSE 1 END,id DESC LIMIT 200").all()).results||[];
  const tpl=await shell(env,request);
  const cards=rows.map(a=>{const p=articleProduct(a),l=articleLinks(a,p);return '<article class="sk-article-card">'+articleCover(a,l,p)+'<div class="sk-article-content"><span class="sk-article-tag">'+esc(p?.name||a.item_label||"Project controls")+'</span><h2><a style="color:inherit" href="/articles/'+esc(a.slug)+'">'+esc(a.title)+'</a></h2><p>'+esc(a.description)+'</p>'+articleActions(l,a.slug)+'</div></article>';}).join("");
  const body='<div class="section-head sk-article-feature"><h1>Articles &amp; Insights</h1><p>Practical guides for industrial projects, turnarounds and project controls. Explore the tools and professional services behind each article.</p></div><div class="sk-article-grid">'+(cards||'<p class="muted">The first article is coming soon.</p>')+'</div>';
  return page(fill(tpl,{title:"Articles | Shell Key",desc:"Practical guides for project controls, turnarounds, inspection and contractors.",path:"articles",body}));
}

export async function listArticles(db) {
  await ensureArticlesTable(db);
  // Drafts carry their text so they can be read in the CRM before publishing.
  const rows = (await db.prepare("SELECT id, slug, title, item, item_label, status, created_at, CASE WHEN status='draft' THEN body END AS body FROM articles ORDER BY id DESC LIMIT 100").all()).results || [];

  // CRM article media. Look up the same product used to render the article.
  // Safe to change the artwork in the catalog. Preserve item IDs and draft rules.
  return rows.map(row => {
    const product = articleProduct(row);
    return {...row, shareImage: row.status === "published" ? product?.social || product?.img || "" : ""};
  });
}
