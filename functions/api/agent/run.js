// POST /api/agent/run — the daily timer (or the CRM button) starts the marketing agent here.
// Authorization: Bearer <AGENT_KEY> (the timer) or Bearer <CRM_KEY> (you, from the CRM).
// Body (optional): {"force": true} writes another set even if today's already exist,
//                  {"slug": "bid-board"} writes about that product instead of the agent's pick.
import { json, bad, readJson, authed, logEvent } from "../../_lib.js";
import { writeDailyPosts, today } from "../../_agent.js";
import { isPostDay } from "../../_library.js";
import { runTeam } from "../../_team.js";
import { writeWeeklyArticle, retryIndexNow } from "../../_articles.js";

function agentKeyOk(request, env) {
  const key = env.AGENT_KEY || "";
  const h = request.headers.get("authorization") || "";
  return !!key && h === "Bearer " + key;
}

export async function onRequestPost({ request, env }) {
  if (!authed(request, env) && !agentKeyOk(request, env)) return bad("Unauthorized", 401);
  const b = (await readJson(request)) || {};
  // The rest of the team (functions/_team.js): only the morning timer starts it here.
  // From the Team screen it has its own Run button.
  const team = async () => {
    if (!agentKeyOk(request, env)) return null;
    try { return (await runTeam(env)).report; } catch (e) { await logEvent(env, "team_run", false, String(e.message || e)); return { error: String(e.message || e) }; }
  };
  try {
    const indexing = await retryIndexNow(env, request);
    // The timer still runs every morning (articles need it), but social posts only go out
    // on the days set in _library.js: Monday, Wednesday and Friday.
    const off = agentKeyOk(request, env) && !b.force && !b.slug && !isPostDay(today());
    const posts = off ? { ok: true, skipped: true, off: true } : await writeDailyPosts(env, { force: !!b.force, slug: String(b.slug || "") });
    // Weekdays: the daily article draft (never lets an article problem stop the daily posts)
    let article;
    try { article = await writeWeeklyArticle(env, { request }); } catch (e) { article = { ok: false, error: String(e.message || e) }; }
    const who = agentKeyOk(request, env) ? "Timer" : "CRM button";
    await logEvent(env, "morning_run", true, posts.off ? `${who}: no social post today (posts go out Mon, Wed, Fri)` : posts.skipped ? `${who}: today's posts were already written`
      : `${who}: wrote ${(posts.created || []).length} posts about ${posts.product}`);
    return json({ ...posts, article, indexing, team: await team() });
  } catch (e) {
    await logEvent(env, "morning_run", false, "Failed: " + String(e.message || e));
    await team();   // a post problem never stops follow-ups, invoices or the brief
    return bad(String(e.message || e), 500);
  }
}
