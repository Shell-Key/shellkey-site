// ==========================================================================
// SHELL KEY POST LIBRARY: every picture and video the marketing agent can post.
//
// HOW IT WORKS
//   - Posts go out Monday, Wednesday and Friday. Wednesday is video day.
//   - Each entry is one picture or video with two short captions, a and b.
//   - Nothing is used twice until at least REUSE_AFTER other posts have gone by,
//     and the second time it uses caption b, so it reads like a new post.
//   - When a picture has used both captions it retires. You get a notice in the
//     post email when the library is running low.
//
// SAFE TO EDIT: the captions, POST_DAYS, SKIP_DATES, REUSE_AFTER, and the order.
// DO NOT CHANGE: an entry's id after it has been posted (that is how repeats are caught).
//
// TO ADD YOUR OWN PHOTO: upload it to assets/post/ and copy an image line below.
//   Use a JPG, taller than wide (4 by 5 is best). Pictures of real job sites need
//   the site owner's OK first.
// ==========================================================================
import { ADS } from "./_ads.js";   // demo ads made by video/ads/make_ad.py: these go out first

export const POST_DAYS = ["Mon", "Wed", "Fri"];
export const VIDEO_DAYS = ["Wed"];
export const SKIP_DATES = ["12-25", "01-01"];   // month-day, no posts on these
export const REUSE_AFTER = 30;                  // posts that must go by before a picture comes back

const SITE = "https://shellkey.company/";
const demo = (slug) => SITE + "demo.html?item=" + slug;
const page = (slug) => SITE + "products/" + slug + ".html";
const talk = (interest) => SITE + "?interest=" + interest + "#contact";
const img = (id, item, label, url, tags, a, b) => ({ id, kind: "image", file: "assets/post/" + id + ".jpg", item, label, url, tags, a, b });
const vid = (id, item, label, url, tags, a, b) => ({ id, kind: "video", file: "assets/post/" + id + ".mp4", item, label, url, tags, a, b });

export const LIBRARY = [
  ...ADS,
  // ---------------- pictures (Monday and Friday), used in this order ----------------
  img("r-weld", "api-1104-im", "API 1104 IM", demo("api-1104-im"), "#Welding #NDE #Pipeline",
    "Can you pull up any weld on the job and know where it stands?\nTry it on sample welds.",
    "How long does it take you to find one weld's film status?"),
  img("s-grade", "dcma-health-reviewer", "DCMA Schedule Health Reviewer", demo("dcma-health-reviewer"), "#PrimaveraP6 #Scheduling #ProjectControls",
    "This sample schedule got a D. What would yours get?",
    "Would you baseline this one?\nFive of these checks failed."),
  img("blinds", "turnaround-management", "Turnaround Planning", talk("turnaround-support"), "#Turnaround #Refinery #Shutdown",
    "Are your blinds in the schedule, or just on a clipboard?\nWe build isolations into the turnaround plan.",
    "Who has the blind list right now?\nLet's get it tied to the schedule."),
  img("r-tank", "api-653-im", "API 653 IM", demo("api-653-im"), "#API653 #Inspection #StorageTank",
    "Every tank, every due date, one screen.\nTake a look.",
    "How many of your tanks are overdue today?\nYou should know without opening a spreadsheet."),
  img("s-returns", "contractor-system", "Shell Key Contractor System", demo("contractor-system"), "#Construction #ProjectControls #Contractors",
    "Still chasing contractors for weekly updates?\nSee who sent theirs and who didn't.",
    "One contractor's missing.\nHow long would it take you to find out?"),
  img("critical-path", "project-controls-specialist", "P6 Scheduling", talk("new-construction-scheduling"), "#PrimaveraP6 #CriticalPath #Scheduling",
    "Which job on your schedule has zero float today?\nIf you had to look it up, call us.",
    "Painting can wait. The bundle can't.\nDo your crews know which is which?"),
  img("r-bundle", "turnaround-management", "Turnaround Planning", talk("turnaround-support"), "#Turnaround #HeatExchanger #Refinery",
    "Wash pad, hydroblast, inspection, test.\nIs every handoff in your schedule?",
    "Got a turnaround coming?\nSend us the worklist. We'll build the schedule."),
  img("s-nde", "inspection-system", "NDE OneSystem", demo("inspection-system"), "#NDE #NDT #Inspection",
    "Every NDE request, from asked for to reported.\nLook around the demo.",
    "Still taking NDE requests by text message?"),
  img("portal", "contractor-system", "Shell Key Contractor System", demo("contractor-system"), "#ProjectControls #Construction #Portal",
    "Who puts all that together at your place?\nThere's an easier way.",
    "What's the worst format a contractor ever sent you?"),
  img("r-flange", "digital-project-tracker", "Digital Project Tracker", page("digital-project-tracker"), "#Flange #Turnaround #Mechanical",
    "Would your flange log catch it?",
    "Leak check's in an hour. Does anybody know about this one?"),
  img("s-critical", "dcma-health-reviewer", "DCMA Schedule Health Reviewer", demo("dcma-health-reviewer"), "#CriticalPath #PrimaveraP6 #Scheduling",
    "Know what's driving your finish date before the meeting starts.",
    "One late package. Everything behind it moved.\nSee the path on a sample job."),
  img("hydro", "inspection-system", "NDE OneSystem", demo("inspection-system"), "#Hydrotest #NDE #Piping",
    "When do you find out? Today, or at the test?",
    "38 of 40 is not done.\nTrack the last two before test day."),
  img("r-steel", "4d-schedule-sequence", "4D Schedule Sequence", demo("4d-schedule-sequence"), "#Construction #4D #StructuralSteel",
    "See the next six weeks before the crane gets there.\nPlay the 4D demo.",
    "Could your crew point to what gets set next week?"),
  img("s-manpower", "contractor-system", "Shell Key Contractor System", demo("contractor-system"), "#Manpower #Construction #ProjectControls",
    "Short on hands? Your schedule already knows.\nDo you?",
    "Planned manpower or actual? Which one's in your report?"),
  img("open-end", "dcma-health-reviewer", "DCMA Schedule Health Reviewer", demo("dcma-health-reviewer"), "#PrimaveraP6 #Scheduling #DCMA",
    "How many open ends are in your schedule right now?\nFind them in the demo.",
    "Planners: what's the worst open end you ever found?"),
  img("r-blind", "turnaround-management", "Turnaround Planning", talk("turnaround-support"), "#Turnaround #LOTO #Refinery",
    "Every blind needs a tag, a name and a date.\nWe put all three in the plan.",
    "Startup's Friday. Is every blind accounted for?"),
  img("s-welders", "aws-cwi-im", "AWS-CWI IM", demo("aws-cwi-im"), "#CWI #Welding #QAQC",
    "Know before he strikes an arc.\nSee the CWI demo.",
    "CWIs: where do you keep your continuity log?"),
  img("ten-hours", "project-controls-specialist", "P6 Scheduling", SITE + "#contact", "#PrimaveraP6 #Scheduling #ProjectControls",
    "P6 and MS Project scheduling, starting at 10 hours a week.\nTell us about your job.",
    "What would you hand off first: updates, reports or logic?"),
  img("r-pipe", "project-system", "Shell Key Project System", demo("project-system"), "#Piping #Workpack #Construction",
    "Material on site doesn't mean ready to work.\nSee what ready looks like.",
    "What holds up your crews more: pipe or paperwork?"),
  img("s-materials", "project-system", "Shell Key Project System", demo("project-system"), "#Materials #Construction #Planning",
    "Find the short items before the crew does.",
    "Which shortage stops work Monday?\nSee it on the sample job."),
  img("weld-map", "api-1104-im", "API 1104 IM", demo("api-1104-im"), "#WeldMap #Welding #NDE",
    "Could you answer all four right now?\nWelder, procedure, repair, re-shot.",
    "A weld number is no good without the story behind it."),
  img("r-dusk", "project-controls-specialist", "Project Controls Specialist", SITE + "#contact", "#Refinery #ProjectControls #Scheduling",
    "Scheduling, updates and reporting for turnarounds and new builds.\nLet's talk about yours.",
    "Need a scheduler, but not a full-time one?"),
  img("s-wallchart", "digital-wall-charts", "Digital Wall Charts", page("digital-wall-charts"), "#WallChart #PowerBI #Turnaround",
    "Every test pack, every step, on one screen.\nWant one for your job?",
    "Anybody still coloring in a paper wall chart?"),
  img("tank", "api-653-im", "API 653 IM", demo("api-653-im"), "#API653 #UT #TankInspection",
    "Are your UT readings in a file, or in a system?",
    "When was your last UT survey?\nAnd can you find the data?"),

  // ---------------- videos (Wednesday), used in this order ----------------
  vid("v-build", "4d-schedule-sequence", "4D Schedule Sequence", demo("4d-schedule-sequence"), "#4D #Construction #PrimaveraP6",
    "What if the whole crew could see the plan?\nSend us a P6 schedule and we'll build it.",
    "Dirt to piping in 10 seconds.\nWhat would your job look like?"),
  vid("v-grade", "dcma-health-reviewer", "DCMA Schedule Health Reviewer", demo("dcma-health-reviewer"), "#PrimaveraP6 #DCMA #Scheduling",
    "Is your schedule any good? Find out.",
    "What to fix first, with the activity IDs.\nSee it work."),
  vid("v-weld", "aws-cwi-im", "AWS-CWI IM", demo("aws-cwi-im"), "#Welding #CWI #NDE",
    "The weld's the easy part. Can you find the paperwork?",
    "Good weld, no record. Would you accept it?"),
  vid("v-refinery", "4d-schedule-sequence", "4D Schedule Sequence", demo("4d-schedule-sequence"), "#Refinery #4D #Construction",
    "Watch a refinery expansion go up.\nThen play it yourself.",
    "Could you explain your plan this fast?"),
  vid("v-owner", "contractor-system", "Shell Key Contractor System", demo("contractor-system"), "#Construction #ProjectControls #Portal",
    "Running more than one contractor?\nPut them on one page.",
    "Owners: do all your contractors report the same way?"),
  vid("v-late", "project-controls-specialist", "Free Schedule Health Check", talk("schedule-health-assessment"), "#Turnaround #CriticalPath #PrimaveraP6",
    "Would your schedule have caught this?\nWe'll check it free.",
    "Two days late on delivery. What does it do to startup?"),
  vid("v-bundle", "turnaround-management", "Turnaround Planning", talk("turnaround-support"), "#Turnaround #HeatExchanger #Refinery",
    "The pull is planned. Is everything after it?",
    "What gets missed most between crews?"),
  vid("v-nde", "inspection-system", "NDE OneSystem", demo("inspection-system"), "#NDE #NDT #Inspection",
    "Run an NDE company? Take this for a spin.",
    "Whose certs run out this month?\nYou shouldn't have to ask."),
  vid("v-4d", "4d-schedule-sequence", "4D Schedule Sequence", demo("4d-schedule-sequence"), "#PrimaveraP6 #4D #Planning",
    "400 lines, or one picture?\nWhich one gets used in your toolbox talk?",
    "Bar charts are for planners. Pictures are for everybody."),
  vid("v-project", "project-system", "Shell Key Project System", demo("project-system"), "#ProjectControls #Turnaround #Planning",
    "Scope to turnover on one screen. Click around.",
    "If the boss asked \"are we ahead?\", could you show him?"),
  vid("v-scurve", "project-system", "Shell Key Project System", demo("project-system"), "#SCurve #ProjectControls #Construction",
    "How old is the news in your weekly report?",
    "Three weeks is a long time to be wrong.\nCatch it sooner."),
  vid("v-1104", "api-1104-im", "API 1104 IM", demo("api-1104-im"), "#Pipeline #Welding #API1104",
    "Pipeline weld tracking, start to release.\nTry it, no card needed.",
    "Still tracking pipeline welds in Excel?"),
];

// Sun, Mon, ... for a YYYY-MM-DD date
const weekday = (day) => new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

// Does the morning timer post today?
export function isPostDay(day) {
  return POST_DAYS.includes(weekday(day)) && !SKIP_DATES.includes(day.slice(5));
}

// Pick what to post. `history` is every library id used so far, oldest first.
// Returns { entry, text, left } where left = how many posts remain, or null when the library is used up.
export function pickFromLibrary(history, day) {
  const want = VIDEO_DAYS.includes(weekday(day)) ? "video" : "image";
  const uses = {}, last = {};
  history.forEach((id, i) => { uses[id] = (uses[id] || 0) + 1; last[id] = i; });
  const captions = (e) => [e.a, e.b].filter(Boolean);
  const ready = LIBRARY.filter((e) => {
    const n = uses[e.id] || 0;
    return n < captions(e).length && (n === 0 || history.length - last[e.id] > REUSE_AFTER);
  });
  if (!ready.length) return null;
  // Demo ads first (any post day), then the right kind for the day, then never used, then the one that has waited longest
  const kind = (e) => (e.kind === "carousel" ? "image" : e.kind);   // a carousel is a picture post (Mon, Fri)
  ready.sort((x, y) => (!!y.top - !!x.top) || (kind(y) === want) - (kind(x) === want) || (uses[x.id] || 0) - (uses[y.id] || 0) || (last[x.id] ?? -1) - (last[y.id] ?? -1));
  const entry = ready[0];
  const left = LIBRARY.reduce((n, e) => n + Math.max(0, captions(e).length - (uses[e.id] || 0)), 0) - 1;
  return { entry, text: captions(entry)[uses[entry.id] || 0], left };
}

// The library entry behind a post (its angle is "lib:<id>"), e.g. to find a carousel's slides
export function libraryEntry(angle) {
  const id = String(angle || "").startsWith("lib:") ? String(angle).slice(4) : "";
  return id ? LIBRARY.find((e) => e.id === id) || null : null;
}
