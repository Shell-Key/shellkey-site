// ============================================================
// SHELL KEY - SHARE PICTURE FOR DEMO LINKS
// ============================================================
// PURPOSE: when a demo link like demo.html?item=project-system is shared on
// Facebook or LinkedIn, show that product's own picture
// (assets/img/social/links/project-system.jpg) instead of the site picture.
//
// PSEUDOCODE:
// 1. Only touch the demo page. Every other page passes straight through.
// 2. Read ?item= and keep only letters, numbers and dashes.
// 3. If that product picture exists, swap it into the og:image and twitter:image tags.
// 4. If anything goes wrong, send the page unchanged.
// ============================================================
export async function onRequest(context) {
  const res = await context.next();
  try {
    const url = new URL(context.request.url);
    if (!/^\/demo(\.html)?$/.test(url.pathname)) return res;
    const item = (url.searchParams.get("item") || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 60);
    if (!item || !(res.headers.get("content-type") || "").includes("text/html")) return res;
    const path = "/assets/img/social/links/" + item + ".jpg";
    const pic = await context.env.ASSETS.fetch(new URL(path, url.origin));
    if (!pic.ok || !(pic.headers.get("content-type") || "").startsWith("image/")) return res;
    const full = url.origin + path;
    return new HTMLRewriter()
      .on('meta[property="og:image"]', { element: (e) => e.setAttribute("content", full) })
      .on('meta[name="twitter:image"]', { element: (e) => e.setAttribute("content", full) })
      .transform(res);
  } catch {
    return res;
  }
}
// ================= END SHARE PICTURE =================
