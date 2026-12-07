# WhatsApp AI — അവസാന ഘട്ടങ്ങൾ (Final steps)

2026-12-07 വരെ ചെയ്തത്:
- AI WhatsApp code **live** ആണ് (www.kingday.in) — പക്ഷേ WhatsApp keys ഇടുന്നതു വരെ off ആയിരിക്കും.
- Supabase migration 0059 **apply ചെയ്തു**.
- 15 മിനിറ്റ് background worker (pg_cron `kingday-wa-worker`) **on** ആണ്.
- Meta-യിൽ System User **"KingDay Bot"** (ID 61596933797827) ഉണ്ടാക്കി — WhatsApp account + Pixel കൊടുത്തു.
- **ബാക്കി:** Meta developer account confirm ആകണം (Meta-യുടെ error കാരണം നിന്നു). അത് ശരിയായാൽ താഴെയുള്ളത് ~15 മിനിറ്റ്.

Verify token: `D:\Work\KING DAY-STORE\.env.development.local` ഫയലിൽ `WHATSAPP_VERIFY_TOKEN=` എന്ന വരിയിൽ ഉണ്ട്.
Keys ഒന്നും ആർക്കും ചാറ്റിൽ അയക്കരുത്.

---

## 1. Developer account confirm
1. Chrome-ൽ https://developers.facebook.com/apps തുറക്കുക.
2. "Confirm Account" വന്നാൽ എല്ലാ steps-ഉം തീർക്കുക. Apps list കാണാൻ പറ്റിയാൽ OK.

## 2. KING DAY app-ൽ WhatsApp ചേർക്കുക
1. Apps → **KING DAY** (ID 3378617725651962) തുറക്കുക.
2. WhatsApp product ഇല്ലെങ്കിൽ **Add product → WhatsApp → Set up**. Business portfolio: **digital_dive_**.
3. WhatsApp → **API Setup**: WhatsApp Business Account = **digital_dive_ - Appdron…** (1163370086365805), From number = **+91 98468 58479**.
4. അവിടെ കാണുന്ന **Phone number ID** കോപ്പി ചെയ്യുക (നമ്പർ മാത്രം, ഇത് secret അല്ല).
5. App settings → **Basic** → **App secret** → Show → കോപ്പി (ഇത് secret).
6. App settings → Basic → Privacy policy URL: `https://www.kingday.in/policies/privacy` → Save. മുകളിൽ App mode **Live** ആക്കുക.

## 3. Token ഉണ്ടാക്കുക
1. https://business.facebook.com/latest/settings/system_users?business_id=608018941276667
2. **KingDay Bot** → (Apps-ൽ KING DAY ഇല്ലെങ്കിൽ: Business settings → Apps → KING DAY → Assign people → KingDay Bot → **Manage app** → Assign).
3. **Generate token** → App: KING DAY → Expiration: **Never** → permissions: `whatsapp_business_messaging`, `whatsapp_business_management` → Generate → **കോപ്പി** (ഒരിക്കൽ മാത്രം കാണിക്കും).

## 4. Vercel-ൽ keys ഇടുക
https://vercel.com → kingday-shop → Settings → Environment Variables (Production), ഓരോന്നും **Sensitive** ആയി:

| Name | Value |
|---|---|
| `WHATSAPP_TOKEN` | Step 3 token |
| `WHATSAPP_PHONE_NUMBER_ID` | Step 2.4 |
| `WHATSAPP_APP_SECRET` | Step 2.5 |
| `WHATSAPP_VERIFY_TOKEN` | `.env.development.local`-ലെ value |

(`CRON_SECRET` ഇപ്പോൾ തന്നെ ഉണ്ട് — മാറ്റരുത്.)
പിന്നെ Deployments → ഏറ്റവും പുതിയത് → **⋯ → Redeploy**.

## 5. Webhook
1. developers.facebook.com → KING DAY → WhatsApp → **Configuration**.
2. Callback URL: `https://www.kingday.in/api/whatsapp/webhook`
3. Verify token: Step 4-ലെ അതേ `WHATSAPP_VERIFY_TOKEN` → **Verify and save**.
4. Webhook fields → **messages** → **Subscribe**.
5. API Setup page-ൽ WABA select ചെയ്തിട്ടും messages വരുന്നില്ലെങ്കിൽ: Tools → **Graph API Explorer** → app KING DAY, token = Step 3 token → `POST` `1163370086365805/subscribed_apps` → Submit (`success: true` വരണം).

## 6. Test
1. kingday.in Admin → **AI Management → API Settings → Check WhatsApp connection** — പച്ച ആകണം.
2. വേറൊരു ഫോണിൽ നിന്ന് +91 98468 58479-ലേക്ക് "hi" അയക്കുക → AI മറുപടി വരണം. Admin → AI Management-ൽ chat കാണണം.

## 7. പഴയ bot off (test OK ആയ ശേഷം മാത്രം)
രണ്ട് bot-ഉം ഒരേ സമയം മറുപടി അയക്കാം. AI ശരിയായി പ്രവർത്തിച്ചാൽ:
- പഴയ "WhatsAppBot" desktop app / Appdron dashboard-ൽ bot **off** ആക്കുക, അല്ലെങ്കിൽ
- Business settings → WhatsApp accounts → digital_dive_ → **Partners** → Appdron → Remove (ഇത് അവരുടെ access മുഴുവൻ കളയും — ഉറപ്പാണെങ്കിൽ മാത്രം).
നമ്പർ, WABA, chat history ഒന്നും delete ചെയ്യരുത്.

## 8. പിന്നീട് (optional)
WhatsApp Manager → Message templates: `kingday_lead_alert` (Utility), `kingday_cart_reminder`, `kingday_back_in_stock`, `kingday_offer` (Marketing) — വിവരങ്ങൾ `docs/AI-WHATSAPP-SETUP.md`-ൽ.
