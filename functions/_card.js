// SHARE CARDS: the picture LinkedIn, Facebook and others show for a shellkey.company link.
//   - A link from a library post (utm_campaign=p123) shows that post's own card, so no two posts look alike.
//   - A demo link without a post shows that product's card.
//   - Anything else keeps the page's own picture (share-plant.jpg).
// Cards are made by make_post_cards.py. If anything here fails, the normal page is served.
import { CATALOG } from "./_catalog.js";
import { libraryEntry } from "./_library.js";

const SITE = "https://shellkey.company/";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const flat = (s) => String(s || "").replace(/\s+/g, " ").trim();

async function findCard(env, url) {
  const m = /^p(\d{1,9})$/.exec(url.searchParams.get("utm_campaign") || "");
  if (m && env.DB) {
    try {
      const p = await env.DB.prepare("SELECT angle, body FROM posts WHERE id=?").bind(+m[1]).first();
      const e = p && libraryEntry(p.angle);
      if (e) {
        const cap = e.b && flat(p.body).startsWith(flat(e.b)) ? "b" : "a";
        return { image: SITE + "assets/post/cards/" + e.id + "-" + cap + ".jpg", title: e[cap].split("\n")[0] + " | " + e.label };
      }
    } catch { /* no posts table: use the product card */ }
  }
  const slug = url.searchParams.get("item");
  const c = slug && CATALOG.find((x) => x.slug === slug);
  return c && c.social ? { image: SITE + "assets/img/social/links/" + c.slug + ".jpg", title: c.name + " | Shell Key" } : null;
}

export async function withCard({ request, env, next }) {
  const url = new URL(request.url);
  if (request.method !== "GET" || !(url.searchParams.has("utm_campaign") || url.searchParams.has("item"))) return next();
  let card = null;
  try { card = await findCard(env, url); } catch { card = null; }
  if (!card) return next();
  const r = await env.ASSETS.fetch(new Request(url.toString()));   // no If-None-Match, so the full page comes back
  if (r.status !== 200) return r;                                  // e.g. /demo.html moving to /demo
  const set = (html, attr, name, value) => html.replace(new RegExp(`(<meta ${attr}="${name}" content=")[^"]*`), (_, a) => a + esc(value));
  let html = await r.text();
  html = set(html, "property", "og:image", card.image);
  html = set(html, "name", "twitter:image", card.image);
  html = set(html, "property", "og:title", card.title);
  html = set(html, "name", "twitter:title", card.title);
  // Facebook reads the picture from og:url, so it has to be this exact link
  html = set(html, "property", "og:url", SITE + url.pathname.slice(1) + url.search);
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, must-revalidate" } });
}
