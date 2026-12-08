# KING DAY optimization report (8 Dec 2026)

Nothing is committed or deployed yet. No database change is needed for any of this.

## 1. The big finding: Supabase is NOT nearly full

Supabase usage, billing cycle 13 Nov – 13 Dec (Free plan), read on 8 Dec:

| Item | Used | Free limit | % |
|---|---|---|---|
| Cached egress (photos/files from the CDN) | 1.12 GB | 5 GB | 22% |
| Log ingestion | 0.21 GB | 1 GB | 21% |
| Egress (data sent out) | 0.71 GB | 5 GB | 14% |
| Database size | 22 MB (39 MB billed) | 500 MB | 8% |
| File storage | 21 MB | 1 GB | 2% |
| Users | 30 | 50,000 | <1% |

- The whole database is 22 MB. The biggest table (`audit_logs`) is only 360 kB. Nothing needs cleaning.
- Storage: product photos 20 MB (147 files), product videos 14 MB (2 files), service media 7.7 MB. All small.
- Egress grows with visitors: 30–100 MB a day, rising. At 100 MB/day you use about 3 GB a month, still under 5 GB.

**The limit that IS getting close is on Vercel (the website host), not Supabase:**

| Vercel item (Hobby plan, last 30 days to 7 Dec) | Used | Limit | % |
|---|---|---|---|
| **Image transformations** | **3,098** | **5,000** | **62%** |
| Fluid Active CPU | 1 h 30 m | 4 h* | ~37% |
| ISR writes | 62.8K | 200K* | ~31% |
| Fast Origin Transfer | 2.59 GB | 10 GB* | ~26% |
| Fast Data Transfer | 3.56 GB | 100 GB* | ~4% |
| Function invocations | 72.2K | 1M* | ~7% |

\* Hobby limits as published by Vercel; only the 5,000 image limit was shown on the page itself.

If image transformations pass 5,000, new product photos stop being resized and can show broken.

## 2. What I changed (code only)

**Less cloud usage**
- **Product photos (Vercel limit):** the image resizer now makes far fewer versions of each photo: WebP only (was WebP + AVIF), one quality (was two), 4 screen widths + 3 small sizes (was 8 + 7), and resized photos are kept 31 days. Expect roughly half or fewer transformations per photo.
- **Catalogue (Supabase egress):** the full product list was downloaded from Supabase **8,773 times** this cycle, because each Vercel server kept its own copy in memory. It now uses the shared cache (`"use cache: remote"`), so it should download about once an hour, plus right after an admin edit.
- **WhatsApp chat screen:** it reloaded the whole chat (150 messages + every product) every 5 seconds while open. Now it asks "anything new?" every 5 seconds (a few hundred bytes) and reloads only when something changed.
- **Thumbnails:** cart, cart pop-up, search suggestions, recently viewed, wishlist and category pictures downloaded the full 1600 px photo for a 48 px picture. They now get a small resized copy that shares one size (128 px) with the other small pictures.

**Faster pages** (JavaScript every visitor downloads, gzip)
- Removed the Zod library from every store page (env check is now plain code): about −32 KB.
- The Supabase library now loads only when a visitor arrives with an affiliate `?ref=` link: about −68 KB.

| Page | Before | After |
|---|---|---|
| Home | 349 KB | 282 KB (−19%) |
| Product | 350 KB | 252 KB (−28%) |
| Shop | 340 KB | 241 KB (−29%) |
| Checkout | 344 KB | 250 KB (−27%) |
| Cart, Login, Account, Categories | 336–340 KB | 239–247 KB (about −28%) |

**Admin can now edit**
- **Website → Policies** (new): Shipping, Returns, Warranty, Privacy and Terms. These pages said "being finalised" and could not be edited. Payment gateways (Razorpay) expect them.
- Stock changes in Inventory now show on the store at once (before: up to 1 hour late).

**Customers**
- **Share button** on every product page: phones open the normal share sheet; laptops get WhatsApp and Copy link.
- Search suggestions and the cart show pictures faster (small images).

## 3. What to buy

- **Supabase: nothing.** You use under a quarter of the Free plan.
- **Vercel: Pro ($20 a month) is recommended.** Two reasons: the image limit above, and Vercel's Hobby plan is only for non-commercial sites. A shop selling online should be on Pro. On Pro, going over a limit costs a small usage fee instead of images breaking (check the current prices on vercel.com/pricing before buying).
- If you'd rather wait: deploy these changes, then check Vercel → Usage → Image Transformations after 2 weeks. If it is still above 60%, buy Pro.
- Later, Supabase Pro ($25 a month) is worth it for daily backups once orders grow. It is not needed for space.

## 4. Still to do (not done here)

- **Deploy** (needs your OK). Deploy early in a new Vercel usage month: the new image sizes cause one burst of about 2–3 transformations per photo.
- After deploy, check in the Supabase SQL editor that the catalogue query count stops climbing fast.
- Write the 5 policies in Admin → Website → Policies.
- Customers must sign in before checkout. Guest checkout (name + mobile only) would remove that step, but it changes the checkout code another update is editing now. Do it after that update is pushed.
- Online orders do not refresh the store's stock display (up to 1 hour late). Checkout always re-checks stock, so nobody can buy what is gone.
- The local development server also uses the live database, which adds to egress. A separate free Supabase project for development would stop that.
- "Why choose KING DAY" on the home page is still fixed text (not editable in admin).
