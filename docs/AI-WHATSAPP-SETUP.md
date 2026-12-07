# KING DAY – AI WhatsApp & Sales System: setup, status and safe switch-over

Built 2026-12-07. Code: `src/features/wa/*`, `src/lib/whatsapp-cloud.ts`, `src/app/api/whatsapp/*`,
admin pages `src/app/admin/(panel)/ai-management/*`, migration `supabase/migrations/20261207005900_whatsapp_ai.sql`.

## 1. How it works (and why the website stays fast)

```
Customer WhatsApp ──► Meta Cloud API ──► POST /api/whatsapp/webhook  (signature checked, saved, 200 OK at once)
                                              │ after() — background, never on a storefront request
                                              ▼
                              job queue (wa_jobs) ──► AI agent (Gemini free tier, 1 call per turn)
                                              │        • catalogue = the same cached snapshot the shop uses (0 extra DB queries)
                                              │        • knowledge = Postgres full-text search (no paid embeddings)
                                              ▼
                     reply text + product cards (real photo, name, features, MRP, offer price; link only if enabled)
                     lead score/stage (computed in code) ──► alert to the main number when priority rises
```

* Nothing new is loaded on customer pages: no AI library, no new client JS. Admin pages are separate route chunks.
* Rules that need no AI run first (hi / ok / thanks / STOP / START / "call me"), so tokens are spent only on real questions.
* Each AI prompt carries only ~6 matching products + up to 4 knowledge snippets + a running summary (≈1.5–3k tokens).

## 2. Existing bot on 9846858479 — what I found and the safe plan (needs your approval)

**Found:** this codebase has **no** WhatsApp Cloud API integration — the website only opens `wa.me` links to
+91 94959 02904. The bot on 9846858479 runs outside this project (your desktop has a "WhatsAppBot" app shortcut).
Its Meta settings can only be read in Meta's dashboards, signed in as you.

**Step A – inspect (read-only, nothing changes):** open <https://business.facebook.com/settings> →
*Accounts → WhatsApp accounts* and note:
1. Which WhatsApp Business Account (WABA) holds 9846858479, and which Business portfolio owns it.
2. *WhatsApp Manager → Phone numbers*: the **Phone Number ID**, status, display name, quality rating.
3. *Partners / System users / Apps*: which app or BSP (bot provider) has access, and its **webhook URL**
   (developers.facebook.com → your app → WhatsApp → Configuration).
4. Whether the number is on the **WhatsApp Business app** (coexistence) or **Cloud API only**.

**Step B – decide the route (I recommend B1):**

| Case found | Route | Reversible? |
|---|---|---|
| B1. Number is already on the Cloud API in **your** WABA, the bot only uses a webhook | Point the app's webhook to KING DAY (`/api/whatsapp/webhook`). No re-registration, no OTP, history kept. | Yes – switch the URL back |
| B2. Number is in a **BSP's** WABA (e.g. the bot company) | Ask the BSP to *migrate* the number to your WABA, or keep it there and get API access via your own app. Migration needs an OTP. | Partly – needs a new migration |
| B3. Number is on the **WhatsApp Business app** | Use *coexistence* onboarding (keep the app + add Cloud API). Needs an OTP on the phone. | Yes, but follow Meta's flow |

**Step C – switch-over (only after your "yes"):**
1. Create a **System User** (Business settings → Users → System users) with `whatsapp_business_messaging`
   + `whatsapp_business_management` on the WABA; generate a permanent token.
2. Put the secrets in the hosting environment (never in chat or code): `WHATSAPP_TOKEN`,
   `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `CRON_SECRET`.
3. In the Meta app → WhatsApp → Configuration: Callback URL `https://<site>/api/whatsapp/webhook`,
   verify token = `WHATSAPP_VERIFY_TOKEN`, subscribe the **messages** field.
4. Admin → AI Management → API Settings → **Check WhatsApp connection**.
5. Send "hi" from another phone; watch WhatsApp Inbox. Only then switch the old bot's webhook off.

**Never done without you:** deleting the number, WABA, profile, message history or any Meta asset;
OTP/registration/migration; paid plans.

## 3. Templates to submit in WhatsApp Manager (free to create)

| Name (suggested) | Category | Body (variables in order) | Used for |
|---|---|---|---|
| `kingday_lead_alert` | Utility | `New lead: {{1}}. {{2}}. Product: {{3}}. {{4}} Open: {{5}}` | Lead alerts to the main number when it hasn't messaged the AI number in 24 h |
| `kingday_cart_reminder` | Marketing | `Hi {{1}}, you left {{2}} in your KING DAY cart…` | Abandoned cart (outside 24 h) |
| `kingday_back_in_stock` | Marketing | `Hi {{1}}, {{2}} is back in stock…` | Back-in-stock |
| `kingday_offer` | Marketing | `Hi {{1}}! {{2}}…` | Campaigns |

Variables follow the `{name} {product} {price} {order} {offer}` placeholders of the automation text, in order.
Type the approved name into Automation Center / Main Number Notifications.

## 4. Background worker (free)

Daily run is in `vercel.json`. For 15-minute runs (abandoned carts, follow-ups) add in Supabase SQL editor
(pg_cron + pg_net are free extensions):

```sql
select cron.schedule('kingday-wa-worker', '*/15 * * * *', $$
  select net.http_get(url := 'https://www.kingday.in/api/whatsapp/cron',
                      headers := jsonb_build_object('Authorization', 'Bearer ' || '<CRON_SECRET>'));
$$);
```

## 5. Estimated monthly cost

| Item | Cost |
|---|---|
| WhatsApp **service** conversations (customer writes first, replies within 24 h) | Free (Meta) |
| Utility templates inside an open service window | Free |
| Marketing templates (campaigns, reminders after 24 h) | Paid per message by Meta (India ≈ ₹0.8–1 each) — only if you use them |
| Gemini AI (free tier, `gemini-flash-lite-latest`) | ₹0 up to the free daily limit (default cap 900 calls/day) |
| Supabase / hosting | Existing plans; new tables are small (logs auto-deleted after 30 days) |
| Voice replies | Off. Needs your own GPU TTS server (OmniVoice) if ever enabled |
