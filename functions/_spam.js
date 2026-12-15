// ============================================================
// SHELL KEY CRM - LEAD WARNINGS AND BLOCKED SENDERS
// ============================================================
// PURPOSE:
// 1. Put a warning on leads that look like scams or spam.
// 2. Turn away people you have blocked.
//
// PSEUDOCODE:
// checkLead   -> look at the wording and spelling, return points and reasons.
//                _verify.js adds these to its outside checks and sets the label.
// blockTargets-> decide what to block: the email, plus its company domain
//                (never a shared one such as gmail.com).
// findBlock   -> is this sender on the blocked list?
//
// IMPORTANT: a warning never blocks or deletes anything by itself.
// Only the "Delete and block" button in the CRM does that.
//
// SAFE TO CHANGE: the word lists and the point limit below.
// ============================================================
import { clean, isEmail } from "./_lib.js";

// ---------- POINT LIMITS ----------
const CHECK_POINTS = 2;   // fewer points than this = wording is ignored

// ---------- SHARED EMAIL SERVICES: the domain is never blocked ----------
export const SHARED = new Set(["gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "outlook.com", "hotmail.com", "live.com",
  "msn.com", "aol.com", "icloud.com", "me.com", "mac.com", "proton.me", "protonmail.com", "gmx.com", "mail.com", "zoho.com",
  "comcast.net", "att.net", "bellsouth.net", "cox.net", "verizon.net", "charter.net", "sbcglobal.net", "eatel.net", "lusfiber.net"]);
const OWN = new Set(["shellkey.company"]);   // never block yourself

// ---------- BIG NAMES SCAMMERS BORROW: name -> their real email domains ----------
const BIG_NAMES = {
  mitsubishi: ["mitsubishicorp.com", "mitsubishielectric.com", "mhi.com", "mitsubishi-motors.com"],
  exxonmobil: ["exxonmobil.com"], chevron: ["chevron.com"], conocophillips: ["conocophillips.com"],
  halliburton: ["halliburton.com"], schlumberger: ["slb.com"], bechtel: ["bechtel.com"],
  amazon: ["amazon.com"], microsoft: ["microsoft.com"], paypal: ["paypal.com"],
};

// ---------- CANNED LINES: wording sent to any business ----------
const CANNED = [
  /seeking a (qualified|reliable|reputable) (company|contractor|vendor|supplier)/i,
  /provide the required services/i, /design concept ready/i, /(details|specifications|information) upon request/i,
  /available to review (the|our) project/i, /thorough vetting process/i, /internal review/i,
  /align(s)? with what we need/i, /(forward|pass) this to (whoever|the (right|appropriate))/i,
  /identifying qualified (vendors|suppliers|contractors)/i, /confirm(ation of)? your interest|confirmation of interest/i,
  /participating in the (proposal|bid|tender) process/i, /requisition package/i,
  /evaluating your products/i, /(quotation|quote) based on our requirements/i, /scope of work and supporting/i,
  /pricing, (current )?availability,? (and )?lead time/i, /kindly (also )?advise/i, /steps required to proceed with an order/i,
  /upcoming project/i, /full project brief/i, /potential suppliers/i, /do you accept (credit cards?|checks?)/i,
];

// ---------- SALES SPAM ----------
const SALES_SPAM = /\b(seo (services?|package|expert)|first page of google|backlinks?|guest post|crypto|bitcoin|casino|web traffic|business loan)\b/i;

// ---------- SIGNS OF A REAL INQUIRY: your services and products ----------
const REAL_TOPIC = /\b(schedul\w*|p6|primavera|dashboards?|power ?bi|turnarounds?|outages?|shutdowns?|inspections?|api ?(1104|653|570|510)|cwi|bid ?board|4d|project controls|demo|training)\b/i;

const squash = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
export const domainOf = (email) => String(email || "").toLowerCase().split("@")[1] || "";

// True when one letter was added, dropped or swapped in the MIDDLE of the name.
function oneLetterOff(a, b) {
  if (a === b || Math.min(a.length, b.length) < 8 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return i > 0 && j > 0 && a.length - i - j <= 1 && b.length - i - j <= 1;
}

// ============================================================
// SECTION: SCORE ONE LEAD
// ============================================================
export function checkLead(lead) {
  const reasons = []; let points = 0;
  const add = (n, why) => { points += n; reasons.push(why); };
  const domain = domainOf(lead.email), message = String(lead.message || "");
  const company = squash(lead.company);
  if (lead.kind === "paypal") return { points: 0, reasons };   // paying customers are never flagged

  // Rule 1: the email domain is one letter off the company name
  const site = squash(domain.split(".").slice(0, -1).join("."));
  const names = [company, company.replace(/(inc|llc|corp|co|ltd)$/, "")];
  if (domain && !SHARED.has(domain) && names.some((n) => oneLetterOff(n, site)))
    add(3, "Email domain (" + domain + ") is one letter off the company name. Check the spelling.");

  // Rule 1b: company name with a stray "s" and "corp" or similar stuck on (Battalion Oil -> battalionscorp.com)
  const first = squash(String(lead.company || "").trim().split(/\s+/)[0]);
  if (first.length >= 6 && !first.endsWith("s") && new RegExp("^" + first + "s(corp|corporation|group|global|usa|inc|llc|co)$").test(site))
    add(2, "Email domain (" + domain + ") does not match the company name. Look up the company's real website.");

  // Rule 2: a big company's name on an address that company does not use
  const said = squash(lead.company + " " + lead.name + " " + message);
  for (const [name, real] of Object.entries(BIG_NAMES)) {
    const official = real.some((d) => domain === d || domain.endsWith("." + d));
    if (!domain || official) continue;
    if (squash(domain).includes(name)) add(4, "Email uses the " + name + " name, but " + domain + " is not on the list of its known domains.");
    else if (company.replace(/(corporation|company|usa|inc|llc|corp|co|ltd)+$/, "") === name || (SHARED.has(domain) && said.includes(name)))
      add(2, "Mentions " + name + ", but the email is from " + domain + ".");
  }

  // Rule 3: canned wording, and nothing about what you actually sell
  const canned = CANNED.filter((r) => r.test(message)).length;
  if (canned >= 2) add(2, "Message uses stock wording that could go to any business.");
  if (canned >= 1 && !REAL_TOPIC.test(message)) add(1, "Never says which service or product they want.");

  // Rule 4: points you to a file or link to open ("available for your review here:")
  if (/(available|attached|download|view|access|review)[^.\n]{0,60}\bhere\s*:/i.test(message)) add(2, "Pushes you to open a project file or link. Do not open it.");

  // Rule 5: company name is only a job title
  if (/^(general contractors?|contractors?|construction|company|business|procurement)$/i.test(String(lead.company || "").trim())) add(1, "Company name is generic, not a real business name.");

  // Rule 6: sales pitches and link dumps
  if (SALES_SPAM.test(message)) add(3, "Reads like a sales pitch or spam.");
  if ((message.match(/https?:\/\//gi) || []).length >= 3) add(2, "Message has three or more links.");

  return points >= CHECK_POINTS ? { points, reasons } : { points: 0, reasons: [] };
}

// ============================================================
// SECTION: BLOCKED SENDERS (table makes itself on first use)
// ============================================================
export async function ensureBlockTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS blocked_senders (
    id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL DEFAULT (datetime('now')),
    value TEXT NOT NULL UNIQUE, label TEXT, hits INTEGER NOT NULL DEFAULT 0, last_hit TEXT)`).run();
}

export function blockTargets(email) {
  email = clean(email, 160).toLowerCase();
  const domain = domainOf(email);
  if (!isEmail(email) || OWN.has(domain)) return [];
  return SHARED.has(domain) ? [email] : [email, domain];
}

// Returns true and counts the attempt when the sender is blocked.
// If anything goes wrong it returns false, so a real lead is never lost.
export async function findBlock(db, email) {
  if (!email) return false;
  try {
    const hit = await db.prepare("SELECT id FROM blocked_senders WHERE value IN (?,?) LIMIT 1").bind(email, domainOf(email)).first();
    if (!hit) return false;
    await db.prepare("UPDATE blocked_senders SET hits=hits+1, last_hit=datetime('now') WHERE id=?").bind(hit.id).run();
    return true;
  } catch { return false; }   // table not made yet = nobody blocked yet
}
// ================= END LEAD WARNINGS AND BLOCKING =================
