# Xero — Scan. Print. Go.

Print from your phone at any xerox shop. Customers scan the shop's QR (or find a shop nearby), add files, pay, and get a queue token. The shop owner sees a live queue with a **PRINT** button for each customer. Files are deleted automatically after pickup.

A Fndora product · Made in Hyderabad.

## What's inside

**Customers** (no login, no app install)
- `/shops`: nearby shops sorted by distance, with open/closed status, queue length, prices, search by area, and Directions (opens Google Maps)
- `/s/<shop>`: order page. Add PDFs, photos, camera shots, typed text (any language), images from the web (search, paste a copied image, or paste a link), and ID cards (front + back on one A4). Choose B/W or colour, one or both sides, A4 or A3, copies and page range per file. Add services such as lamination, binding and photos. Live price.
- `/o/<order>`: the live queue: "You're 4th in line", who's printing now, live status (In queue → Printing → Ready → Collected), and a sound/vibration alert when the order is ready. No token or code to remember; the customer just says their name at the counter.

**Shop owners** (`/owner`)
- Live queue with sound alerts. Each customer is a card with their own **PRINT** button; files with different printer settings (colour vs B/W, two-sided) get a separate button so you can set the printer correctly.
- Buttons for Got ₹ (cash/UPI), Mark ready and Cancel (online payments are refunded automatically)
- **Earnings**: live daily tracker showing what you earned after Xero's fee, total collected, pages printed, payments by hour/day, how customers paid, and every payment (when, who, phone, what, amount, you get). Today / Yesterday / 7 days / This month / any dates, plus CSV export.
- Services & prices: 14 common services pre-filled; edit any price, switch any off, add your own
- QR poster (A4, English + Telugu + Hindi), ready to print, plus a share link for orders from home
- Shop profile: UPI ID, location, timings, open/closed toggle

**Privacy**: Files are stored privately and deleted when the customer taps COLLECTED or the order is cancelled. A cleanup every 30 minutes (Supabase cron → `/api/cron/tidy`) deletes files 2 hours after "Ready", and anything older than 24 hours.

**Shop billing (how Xero earns)**: each shop picks a plan at signup and can switch from the 1st of any month:
- **5% per order**: counted on orders the shop prints (or marks ready, for services) through Xero, including cash orders. Billed every Monday for the week before. Bills under ₹100 roll into the next week.
- **₹1,999 per month**: by autopay (one Razorpay subscription per shop, made from the plan behind `TEMPLATE_SUBSCRIPTION` in `src/lib/autopay.ts`, or `RAZORPAY_PLAN_ID`), or billed on the 1st for the month before, prorated in the first month.

Bills are sent as Razorpay Payment Links on Xero's own account, which needs the `payment_link.paid` webhook. The shop sees the bill on every page with a Pay button. If it isn't paid within 3 days, **new** orders pause until it's paid; orders already in the queue are never affected. In `/admin` you can mark a bill paid by hand or waive it. The fee can't be dodged: the database records when an order is printed and never clears it, and owners can't change amounts or mark payments refunded.

**Customer payments**: Xero keeps 5% of every order (`COMMISSION_PCT` in `src/lib/config.ts`). There are three modes, set by environment variables:

| Mode | How the money moves | Needs |
|---|---|---|
| **Pilot** (no Razorpay keys) | Customer pays the shop's UPI ID or cash. The owner confirms on the card. Xero's 5% shows in Earnings as "due" to settle monthly. | Nothing |
| **Route** (`XERO_PAYOUT_MODE=route`, recommended) | Customer pays online. Razorpay splits it: 95% settles to the shop's linked account and 5% stays with Xero. | Razorpay account with Route activated, and each shop linked in `/admin` |
| **Payouts** (`XERO_PAYOUT_MODE=payouts`) | Customer pays online and Xero receives 100%. When the customer taps COLLECTED, 95% is sent to the shop's UPI ID through RazorpayX. | RazorpayX business account with KYC done and a funded balance |

Online orders join the queue only after payment. Unpaid ones expire after 2 hours, and a late payment on an expired order is refunded automatically. Shop owners can't change their payout account or the order amounts; the database blocks it. `/admin` (for emails listed in `ADMIN_EMAILS`) links shops to Razorpay, shows today's totals, and retries failed payouts.

## Setup (about 10 minutes)

1. **Supabase**: create a project (region: Mumbai). Open **SQL Editor**, run each file in `supabase/migrations/` in order (`001_initial.sql`, then `002_billing.sql`).
2. In Supabase → **Authentication → URL Configuration**, set Site URL to your site (e.g. `http://localhost:3000` while testing) and add `http://localhost:3000/owner/auth/callback` to Redirect URLs.
3. Copy `.env.example` to `.env.local` and fill in the values from Supabase → **Project Settings → API Keys**. Never commit `.env.local`.
4. Run:
   ```bash
   npm install
   npm run dev
   ```
   Open http://localhost:3000.

## Deploy (Vercel)

Import the GitHub repo in Vercel and add the variables from `.env.local` (pick any long random string for `CRON_SECRET`). For online payments, add a Razorpay webhook to `https://your-site/api/razorpay/webhook` with the `order.paid` event (in payouts mode, also add a RazorpayX webhook to the same URL for `payout.*` events). Then add your Vercel URL to Supabase's Site URL and Redirect URLs (`https://your-site/owner/auth/callback`). The daily cleanup job in `vercel.json` runs automatically.

## Pilot checklist (the Vanasthalipuram shop)

- [ ] Sign up as the owner on the shop PC and tap "Use my location" while standing in the shop
- [ ] Set real prices and enter the UPI ID
- [ ] Print the QR poster and stick it on the counter
- [ ] Keep the Queue page open in Chrome on the PC connected to the printer and turn on "Sound on"
- [ ] Do 3 test orders from your phone: a PDF, a photo, and an ID card with lamination

## Next up (v2)

- Word/PowerPoint files (server-side conversion to PDF)
- Opening password-protected PDFs (e-Aadhaar) in the browser
- Passport photo maker (auto crop + white background)
- WhatsApp/SMS "your order is ready" message
- A Windows print helper that prints silently with the right settings
