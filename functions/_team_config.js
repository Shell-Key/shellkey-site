// ============================================================
// SHELL KEY TEAM - WHO IS ON THE TEAM, AND THE BUSINESS PROFILE
// ============================================================
// PURPOSE:
//   1. DEFAULT_PROFILE  the facts about the business (name, phone, services,
//                       booking hours, prices). Everything on the Team screen,
//                       the booking page and the invoices reads from here.
//                       You normally change these on the Setup tab, not here.
//   2. TEAM             every team member, what they do, and whether they
//                       run on their own or are a tool you use.
//
// PSEUDOCODE:
//   When a page opens -> read the saved profile from the database
//   -> fill anything missing from DEFAULT_PROFILE.
//
// SELLING THIS TO ANOTHER BUSINESS:
//   Their copy uses their own profile. Nothing about Shell Key is written
//   into the engine (_team.js), the booking page or the invoice page.
//
// SAFE TO CHANGE: any words in quotes, prices, hours, checklists.
// DO NOT CHANGE:  the "id" and "run" values. The engine looks them up.
// ============================================================
import { BRAND } from "./_brand.js";

export const DEFAULT_PROFILE = {
  // ---------- the business ----------
  name: BRAND.company,
  assistant: "ELI",                       // name of the chief of staff
  owner: "Kirby Billiot",
  owner_first: "Kirby",
  tagline: "Digital Project Controls",
  site: BRAND.site,
  phone: BRAND.phone,
  email: BRAND.email,
  place: BRAND.place,
  mailing_address: "",                    // printed on invoices
  logo: "assets/img/logo/ShellKeyWhiteTrace.png",
  accent: "#7CFF00",
  timezone: "America/Chicago",

  // ---------- how the writers should think and sound ----------
  what_we_do: BRAND.main_focus,
  who_we_serve: BRAND.audiences.join("\n"),
  voice: "Plain, direct and friendly, like the owner talking to someone on the job. Short sentences. No hype.",
  never_say: BRAND.avoid.concat(["Do not quote a price unless it is in the services list."]).join("\n"),

  // ---------- services that show up in the quote builder ----------
  // price 0 = you type the price on each quote
  services: [
    { name: "Project controls support, 10 hours a week", unit: "month", price: 0 },
    { name: "Project controls support, 20 hours a week", unit: "month", price: 0 },
    { name: "Schedule health review and fix list", unit: "each", price: 0 },
    { name: "Master schedule build (P6 or MS Project)", unit: "each", price: 0 },
    { name: "4D Schedule Sequence, first month", unit: "month", price: 75 },
    { name: "4D Schedule Sequence", unit: "month", price: 295 },
    { name: "Shell Key Project System", unit: "month", price: 295 },
    { name: "Shell Key Contractor System", unit: "month", price: 295 },
    { name: "Digital Wall Charts", unit: "each", price: 697 },
  ],

  // ---------- quotes and invoices ----------
  pay_link: "",                           // your PayPal.me address, e.g. https://paypal.me/yourname
  pay_other: "",                          // other ways to pay, printed on the invoice
  tax_rate: 0,                            // percent
  net_days: 15,                           // days until an invoice is due
  quote_days: 30,                         // days a quote stays good
  quote_terms: "Work starts after you accept this quote. Changes to the scope are quoted separately before any extra work is done.",

  // ---------- booking page ----------
  booking: {
    title: "Schedule a call",
    days: [1, 2, 3, 4, 5],                // 0 = Sunday ... 6 = Saturday
    start: "17:30", end: "19:30",         // your local time
    minutes: 30,                          // length of a call
    notice_hours: 18,                     // nobody can book sooner than this
    days_ahead: 21,
    closed: ["01-01", "07-04", "12-24", "12-25"],   // days off: month-day every year, or a full date like 2027-03-05
    topics: ["Schedule help (P6 or MS Project)", "Project controls support", "Reporting portal or dashboard", "See a product demo", "Something else"],
  },

  // ---------- first steps on every new job ----------
  job_steps: ["Call the client and confirm the scope", "Get the files or site access", "Set the due date and the update day", "Do the work", "Check the work", "Deliver it and walk the client through it", "Send the invoice", "Ask for a review or a referral"],

  // ---------- email ----------
  // false = customer emails open in your own mail app, ready to send.
  // true  = the site sends replies, booking notices, quotes and invoices for you.
  //         Needs the paid Cloudflare Workers plan. Newsletters and win-back
  //         emails always go from your own mail app (Cloudflare does not allow
  //         marketing email).
  site_sends_email: false,
};

// ============================================================
// THE TEAM
//   how:  "auto"  works by itself every morning (or weekly / monthly)
//         "tool"  works when you or a customer uses it
//         "live"  was already running on the website before this screen
//   run:  the job in _team.js that this member belongs to
// ============================================================
export const DEPARTMENTS = [
  { id: "office", name: "Front Office" },
  { id: "research", name: "Research & Content" },
  { id: "creative", name: "Creative Studio" },
  { id: "distribution", name: "Posting & Community" },
  { id: "nurture", name: "Email & Follow-Up" },
  { id: "leads", name: "Leads & Booking" },
  { id: "search", name: "Search & Website" },
  { id: "analytics", name: "Results Loop" },
];

export const TEAM = [
  // ---------- FRONT OFFICE (not in the video; this is what runs the business) ----------
  { id: "chief", dept: "office", name: "Chief of Staff", how: "auto", run: "brief", when: "Every morning", job: "Checks everybody's work and writes your one-page morning brief.", go: "today" },
  { id: "quotes", dept: "office", name: "Quote Builder", how: "tool", when: "When you need one", job: "Builds a quote with a private link the client can accept online.", go: "docs" },
  { id: "invoices", dept: "office", name: "Invoicing", how: "auto", run: "collections", when: "Every morning", job: "Makes invoices and drafts a polite reminder at 1, 7 and 14 days late.", go: "docs" },
  { id: "jobs", dept: "office", name: "Job Coordinator", how: "tool", when: "When a quote is accepted", job: "Opens the job with a checklist and tracks it to delivery.", go: "jobs" },
  { id: "books", dept: "office", name: "Bookkeeper", how: "tool", when: "All the time", job: "Tracks money in, money out and profit by month.", go: "money" },

  // ---------- RESEARCH & CONTENT ----------
  { id: "trends", dept: "research", name: "Trend Spotter", how: "auto", run: "research", ai: true, when: "Every Monday", job: "Searches the web for what your customers are talking about.", go: "approvals" },
  { id: "audience", dept: "research", name: "Audience Researcher", how: "auto", run: "research", ai: true, when: "Every Monday", job: "Finds the questions buyers are asking.", go: "approvals" },
  { id: "keywords", dept: "research", name: "Keyword Finder", how: "auto", run: "research", ai: true, when: "Every Monday", job: "Picks the search phrase each article should aim for.", go: "approvals" },
  { id: "postwriter", dept: "research", name: "Post Writer", how: "live", stat: "posts", when: "Mon, Wed, Fri", job: "Writes the Facebook, Instagram and LinkedIn posts.", go: "crm" },
  { id: "emailwriter", dept: "research", name: "Email Writer", how: "auto", run: "followups", when: "Every morning", job: "Drafts the first reply to each new lead.", go: "approvals" },

  // ---------- CREATIVE STUDIO ----------
  { id: "video", dept: "creative", name: "Video Maker", how: "live", when: "When you run it on GitHub", job: "Builds demo ads from your own product screens.", go: "crm" },
  { id: "designer", dept: "creative", name: "Graphic Designer", how: "live", stat: "posts", when: "Mon, Wed, Fri", job: "Picks the next picture or carousel, no repeats for 30 posts.", go: "crm" },
  { id: "voice", dept: "creative", name: "Voiceover", how: "live", when: "Mon, Wed, Fri", job: "Voices the YouTube Shorts.", go: "crm" },
  { id: "editor", dept: "creative", name: "Video Editor", how: "live", when: "Mon, Wed, Fri", job: "Cuts the Shorts with captions and an end card.", go: "crm" },
  { id: "approve", dept: "creative", name: "Approval Desk", how: "tool", when: "All the time", job: "Holds anything that needs your OK in one list.", go: "approvals" },

  // ---------- POSTING & COMMUNITY ----------
  { id: "scheduler", dept: "distribution", name: "Scheduler", how: "live", stat: "runs", when: "Every morning", job: "Starts the team and keeps the posting days.", go: "crm" },
  { id: "short", dept: "distribution", name: "Short-Form Poster", how: "live", stat: "posted", when: "After you approve", job: "Posts to Facebook and Instagram, and Shorts to YouTube.", go: "crm" },
  { id: "long", dept: "distribution", name: "Long-Form Poster", how: "live", stat: "articles", when: "After you approve", job: "Publishes articles on your website.", go: "crm" },
  { id: "replies", dept: "distribution", name: "Comment & Message Writer", how: "tool", ai: true, when: "Paste one in", job: "Paste a comment, message or email and get a reply to send.", go: "approvals" },
  { id: "escalate", dept: "distribution", name: "Escalation", how: "auto", run: "brief", when: "Every morning", job: "Puts hot leads, late money and unanswered people at the top.", go: "today" },

  // ---------- EMAIL & FOLLOW-UP ----------
  { id: "newsletter", dept: "nurture", name: "Newsletter Writer", how: "auto", run: "newsletter", ai: true, when: "1st of the month", job: "Turns your latest articles into a short monthly email.", go: "approvals" },
  { id: "sequence", dept: "nurture", name: "Follow-Up", how: "auto", run: "followups", when: "Every morning", job: "Drafts a check-in after 3 days, then 7 days later, then stops.", go: "approvals" },
  { id: "magnet", dept: "nurture", name: "Free Offers", how: "live", stat: "downloads", when: "All the time", job: "Free demos and guides that bring in names and emails.", go: "crm" },
  { id: "segment", dept: "nurture", name: "List Sorter", how: "auto", run: "score", when: "All the time", job: "Sorts everyone into hot, warm, cold, customer or do not contact.", go: "leads" },
  { id: "winback", dept: "nurture", name: "Win-Back", how: "auto", run: "followups", when: "Every morning", job: "Drafts one friendly note to people quiet for 60 days.", go: "approvals" },

  // ---------- LEADS & BOOKING ----------
  { id: "catcher", dept: "leads", name: "Lead Catcher", how: "live", stat: "leads", when: "All the time", job: "Saves every form and screens out fake senders.", go: "crm" },
  { id: "scorer", dept: "leads", name: "Lead Scorer", how: "auto", run: "score", when: "All the time", job: "Scores each lead 0 to 100 and says why.", go: "leads" },
  { id: "booker", dept: "leads", name: "Call Booker", how: "tool", when: "All the time", job: "Your own booking page with your open times.", go: "calls" },
  { id: "reminder", dept: "leads", name: "Reminder", how: "auto", run: "reminders", when: "Every morning", job: "Reminds people the day before their call.", go: "calls" },
  { id: "paylink", dept: "leads", name: "Payment Link", how: "tool", when: "On each invoice", job: "Puts a pay button with the right amount on each invoice.", go: "docs" },

  // ---------- SEARCH & WEBSITE ----------
  { id: "seo", dept: "search", name: "Article Writer", how: "live", stat: "articles", when: "Mon, Wed, Fri", job: "Writes articles people find on Google.", go: "crm" },
  { id: "rank", dept: "search", name: "Search Tracker", how: "auto", run: "website", when: "Every Monday", job: "Counts visitors from Google and Bing and which page they landed on.", go: "today" },
  { id: "pages", dept: "search", name: "Page Checker", how: "auto", run: "website", when: "Every Monday", job: "Finds pages with visitors but no leads, so you know what to fix.", go: "approvals" },
  { id: "repurpose", dept: "search", name: "Repurposer", how: "auto", run: "repurpose", ai: true, when: "Every Monday", job: "Turns your newest article into three short posts and a video script.", go: "approvals" },
  { id: "forms", dept: "search", name: "Website Forms", how: "live", stat: "leads", when: "All the time", job: "Contact, request and demo forms on every product.", go: "crm" },

  // ---------- RESULTS LOOP ----------
  { id: "postanalyst", dept: "analytics", name: "Post Analyst", how: "live", stat: "posted", when: "All the time", job: "Counts clicks, leads and sales from each post.", go: "crm" },
  { id: "calltracker", dept: "analytics", name: "Call Tracker", how: "tool", when: "All the time", job: "Shows calls booked, done and missed.", go: "calls" },
  { id: "revenue", dept: "analytics", name: "Revenue Tracker", how: "live", stat: "sales", when: "All the time", job: "Records PayPal payments and marks the lead won.", go: "money" },
  { id: "emailanalyst", dept: "analytics", name: "Email Analyst", how: "tool", when: "All the time", job: "Shows how many emails went out and how many got an answer.", go: "approvals" },
  { id: "loop", dept: "analytics", name: "Loop Feeder", how: "auto", run: "loop", when: "Every Monday", job: "Tells the researchers what worked last month so the next ideas are better.", go: "today" },
];
