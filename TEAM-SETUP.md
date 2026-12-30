# The Team: how it works and how to turn it on

The Team screen (`/team.html`) runs the business side of the site: morning brief, follow-up, booking, quotes, invoices, jobs and money. It uses the same password as the CRM.

## What it needs

| Need | Why | Already set up for Shell Key? |
|---|---|---|
| Cloudflare Pages + D1 database | Runs the site and holds the records | Yes |
| `CRM_KEY` | Password for the screens | Yes |
| `AGENT_KEY` and the morning timer | Starts the team every morning | Yes, the same timer |
| `ANTHROPIC_API_KEY` | The writers and the researcher | Yes |
| `CF_EMAIL_API_TOKEN` | Emails the brief to the owner | Yes |
| PayPal.me address | Pay button on invoices | Add it on the Setup tab |
| Workers Paid plan | Only if the site should email customers for you | Your choice |

The database tables make themselves the first time the page opens. There is nothing to paste in the D1 console.

## First day

1. Open `/crm.html` and press **Team**.
2. Open **Setup**. Check the services, prices, booking hours and payment link. Press **Save**.
3. Open **Today** and press **Run the team now**.
4. Open **Approvals** and work the list.

## What runs when

- Every morning: follow-up drafts, late invoice reminders, call reminders, morning brief
- Monday: topic research, page checker, results loop, repurposer
- 1st of the month: newsletter draft

## Rules built in

- Nothing goes to a lead or customer until you approve it. Booking notices the customer asked for are the only exception.
- Two follow-ups, then it stops. "Do not contact" is checked again at the moment you approve.
- Newsletters, check-ins and win-back notes always open in your own mail app. Cloudflare Email is for business (transactional) email only.
- No more than 5 new email drafts a day. Change `MAX_DRAFTS_A_DAY` at the top of `functions/_team.js`.

## Files

```
team.html                      the Team screen
book.html                      public booking page
doc.html                       quote and invoice page the client sees
functions/_team_config.js      the team list and the starting business profile
functions/_team.js             the engine
functions/api/team/[[path]].js private API for team.html
functions/api/book.js          public API for book.html
functions/api/doc.js           public API for doc.html
```

Changed files: `functions/api/agent/run.js` (starts the team), `functions/_articles.js` (uses topics you approve), `crm.html` (Team button), `_headers` and `robots.txt` (keep private pages out of Google).

## Setting up another business

Give each business its own copy: its own Cloudflare account, database and keys. Records never mix.

1. Copy the files above plus `functions/_lib.js`, `_spam.js`, `_verify.js`.
2. Put their facts in `functions/_brand.js` and their products in the store catalog.
3. Set `CF_ACCOUNT_ID`, `MAIL_FROM` and `NOTIFY_TO` in Cloudflare so email comes from them.
4. Fill in the Setup tab.

Not ready to resell yet: `crm.html`, the store pages, the post library and `_lib.js` new-lead alerts still say Shell Key. Those need the same Setup-tab treatment first.
