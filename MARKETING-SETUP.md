# Marketing agent — setup

Every Monday, Wednesday and Friday the agent takes the next picture or video from the post library (`functions/_library.js`), and puts a Facebook, Instagram and LinkedIn post in the **Marketing** tab of your CRM (`shellkey.company/crm.html`). You read them, fix anything, and press **Approve & Post**. The **Results** tab shows clicks, leads, sales, money spent and return for every post.

Everything runs on Cloudflare (free plan) and GitHub. The only cost is the Claude API, which is pay as you go.

Do the steps in order. Steps 1 to 3 get you posting today by copy and paste. Step 4 lets the agent post to Facebook and Instagram itself. Step 5 makes it run every morning on its own.

---

## Step 1. Add the marketing tables to your database (2 min)

1. Cloudflare dashboard → **Storage & Databases → D1 → shellkey-crm → Console**.
2. Open `schema.sql` on GitHub, copy everything from the line `-- Marketing agent (added Oct 2026)` down to the end, paste it in the console, press **Execute**.
3. The Tables tab now shows `posts` and `spend` next to your other tables. Nothing in your existing tables changes.

## Step 2. Give the agent a Claude API key (10 min)

1. Go to **console.anthropic.com** and sign in (or create an account).
2. **Billing** → add a payment method and a small amount of credit. Set a **monthly spend limit** so it can never surprise you.
3. **API Keys → Create Key** → name it `shellkey-marketing` → copy the key. You only see it once.
4. Cloudflare → **Workers & Pages → shellkey-site → Settings → Variables and Secrets → Add**. Type: **Secret**. Name: `ANTHROPIC_API_KEY`. Value: paste the key. Save.
5. **Deployments** → latest → **⋯ → Retry deployment** so the site picks up the key.

Never paste the key into a chat, an email or a file in GitHub.

## Step 3. Write your first posts (1 min)

1. Open `shellkey.company/crm.html` → **Marketing** tab.
2. The green chips at the top show what is connected. Marketing tables and Claude writer should be green now.
3. Press **Get the next post**. The next picture or video shows up with a post for each platform.
4. For each one: read it, fix it in the box, press **Copy**, paste it on that site (use the **Image** button to save the picture), then press **Mark as posted**. Marking it posted is what lets the Results tab track it.

## Step 4. Let the agent post to Facebook and Instagram itself (30–45 min, once)

You need a Facebook **Page** for Shell Key, not a personal profile. Software is not allowed to post on personal profiles. If you don't have a Page yet: facebook.com/pages/create → name it Shell Key → category Software company.

For Instagram, the account must be a **professional** account (Business or Creator) and linked to that Page. In the Instagram app: Settings → Account type and tools → Switch to professional account. Then in the Page's settings → Linked accounts → Instagram → Connect.

### 4a. Make a developer app

1. Go to **developers.facebook.com** and log in with your normal Facebook login. The first time it asks you to register as a developer: accept, verify by phone or email.
2. **My Apps → Create App**. Name: `Shell Key Marketing`. Contact email: yours.
3. When it asks what the app is for, pick the option about **managing your Page** (the wording changes now and then; look for Pages or "Manage everything on your Page"). Add Instagram when it offers it.
4. You can leave the app in **Development** mode. As the app's admin, you can post to your own Page without Meta reviewing the app.

### 4b. Get the Page id and a token that doesn't expire

1. Open **developers.facebook.com/tools/explorer** (Graph API Explorer).
2. Top right: pick your app **Shell Key Marketing**. Under **Permissions** add:
   `pages_show_list, pages_read_engagement, pages_manage_posts, instagram_basic, instagram_content_publish, business_management`
3. Press **Generate Access Token** and approve the pop-up. Choose your Shell Key Page and Instagram account when asked.
4. Click the little **ⓘ** next to the token → **Open in Access Token Tool** → **Extend Access Token** at the bottom → copy the long token it shows.
5. Back in the Explorer, paste that long token in the token box, type `me/accounts` in the request box, press **Submit**.
6. Find your Shell Key Page in the result. Copy its `id` (that's your **Page id**) and its `access_token` (that's your **Page token**; this one does not expire).
7. For Instagram, put the Page token in the box, type `YOUR_PAGE_ID?fields=instagram_business_account` and Submit. Copy the `id` inside `instagram_business_account`.

### 4c. Put them in Cloudflare

Workers & Pages → shellkey-site → Settings → Variables and Secrets → add each as a **Secret**:

| Name | Value |
|---|---|
| `FB_PAGE_ID` | Page id from 4b step 6 |
| `FB_PAGE_TOKEN` | Page token from 4b step 6 |
| `IG_USER_ID` | Instagram id from 4b step 7 |

Retry deployment. In the CRM, the Facebook and Instagram chips turn green and **Approve & Post** sends the post for you.

If you ever change your Facebook password or remove the app, the token stops working. Posting will show the error on the card; repeat 4b and paste the new token.

## Step 5. Run it every morning on its own (5 min)

1. Make up a long password (20+ characters). Add it on **shellkey-site** as a Secret named `AGENT_KEY`. Retry deployment.
2. **Workers & Pages → Create → Worker** → name it `shellkey-marketing-timer` → Deploy.
3. **Edit code** → delete the sample, paste the whole of `workers/marketing-timer/worker.js` → **Deploy**.
4. The timer worker → **Settings → Variables and Secrets** → add Secret `AGENT_KEY` with the same password.
5. **Settings → Trigger Events → Add → Cron Triggers** → `0 12 * * *` → Add. That is 7 AM Lafayette in summer, 6 AM in winter.

The timer runs every morning for the articles; social posts come in Monday, Wednesday and Friday. They're waiting for you those mornings, and you get an email when they're ready (through the same email notice the site already uses for new leads).

## Step 6. LinkedIn: the Shell Key company page

Posts go on the **Shell Key company page only**, never your personal profile. LinkedIn only allows that through its **Community Management API**, which it approves for registered businesses. Until it's approved, press **Copy** on the LinkedIn card, paste the post on the company page, then press **Mark as posted**.

**Already done (Oct 12):** LinkedIn app "Shell Key Marketing" created, verified by the Shell Key page, and Community Management API requested.

**6a. Fill in LinkedIn's access form** when it appears on the app's Products tab (you have 21 days). Use the registered LLC name and address, your shellkey.company email, and this use case: *Shell Key is a small software company in Lafayette, Louisiana that sells project controls and inspection software. This app is used only by our own staff to publish posts to our own Shell Key LinkedIn Page. Our team writes and approves each post in our internal admin portal, and the app publishes it to the Page. We do not access other members' or other companies' data, and we do not offer this app to anyone else.*

**6b. Once approved:**

1. D1 → shellkey-crm → Console → paste and Execute:
   ```sql
   CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
   ```
2. LinkedIn app → **Auth** tab → **Authorized redirect URLs** → add `https://shellkey.company/api/linkedin/callback`. Copy the **Client ID** and **Primary Client Secret**.
3. Find the company page number: open the Shell Key page as admin; the address looks like `linkedin.com/company/12345678/admin/`. The number is the page ID.
4. Cloudflare → shellkey-site → Variables and Secrets → add Secrets `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `LINKEDIN_ORG_ID`. Retry deployment.
5. CRM → Marketing → **Connect LinkedIn** → sign in → Allow. The LinkedIn chip turns green.

If LinkedIn names the permission differently in the Products tab (for example `w_organization_social_feed`), add a Secret `LINKEDIN_SCOPES` with that exact name.

## Later: skip the approval step

Once you trust the posts, add a variable `AUTO_POST` = `yes` on shellkey-site and retry deployment. Every connected platform then posts the moment the agent writes it.

## Changing what the agent says

**Social posts:** edit `functions/_library.js`. It holds every picture and video, two short captions for each, the posting days, and the order. A picture isn't used again until 30 other posts have gone by, and then with its second caption. Pictures and videos live in `assets/post/`.

**Articles:** edit `functions/_brand.js` on GitHub. It holds the voice rules, audiences, which products to push (`focus`), which to never post (`never`), and what never to say. Commit, and the next set of posts follows the new rules.

When you add or change products: run `python build_store.py` and `python make_social_images.py`, then commit. The agent reads the same product list as the store.

## How results are counted

- Every post link carries a tag (`utm_campaign=p12`). A visitor belongs to the first tagged link they ever arrived on.
- **Leads** are form fills from those visitors.
- **Sales** are PayPal payments whose email matches one of those leads. Someone who pays without ever filling a form can't be matched to a post; they still show on the Sales tab.
- **Return** = (revenue − money spent) ÷ money spent. Add boost money on the Results tab, either against one post or as general spend for a platform.

## Demo ads (real product screens) — added Dec 2026
- The newest posts are 17-second demo ads: a 3-second real-looking opener from Google Veo, then the
  real Shell Key demo screens with camera moves, a mouse pointer, green callouts and an ending card.
- They live in assets/post/ad-*.mp4 and go out first on every post day (Mon, Wed, Fri), each one
  waiting for Approve in the CRM like every other post. After the ads, the older library picks up again.
- The ad list is video/ads/ads.json. Add or change an ad there and save it on main: the GitHub
  workflow "Make demo ads" makes any missing opener with Veo (about 50 cents each, from the Shell Key
  Google Cloud free credit), films the ad from the demo, and adds it to the post library.
- To film one again: GitHub > Actions > Make demo ads > Run workflow, and type the ad id.

## Carousels, in-house animation, and the Ready to post screen — added Dec 28 2026
- Every ad in video/ads/ads.json now also makes a carousel: 5 or 6 swipe slides (assets/post/car-<id>-N.jpg)
  plus the same slides as a PDF for LinkedIn document posts. Carousels go out Monday and Friday,
  demo videos on Wednesday. Facebook and Instagram carousels post from Approve & Post; LinkedIn goes up by
  hand with the Slides PDF.
- "opener": "kinetic" makes the opening 3 seconds with our own animated schedule (moving Gantt bars,
  data date line, a big counting number from hook_stat). No Veo, no cost. Use it for every new ad.
- The Marketing tab shows only what is ready to post: the current post and the next article.
  History (posted, rejected, older not-posted posts, all articles) opens with the History button.
- A post that was not posted and not rejected comes back by itself on the next post day instead of a new one.
  Reject it to move on to the next post.
