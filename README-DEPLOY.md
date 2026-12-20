# ⚠️ UPLOAD FIX — Hostinger par "Unsupported framework" error aaye to ye padho

Ye ZIP **flat** hai — files seedha root par hain (server.js, package.json, public/, data/).
Agar aap purani ZIP upload kar rahe the to usmein sab kuch `jnp-laptop-hub/` folder ke ANDAR tha,
is liye Hostinger ko package.json root par nahi mila aur "invalid project structure" bola.

**Sahi tareeqa:**
1. Hostinger hPanel → **Advanced → Node.js** (ya **Websites → Node.js App**) se deploy karo.
   **"Web Apps" wala naya page (node/deployments) use MAT karo** — wo sirf Next.js / React / Vue
   jaise frameworks ko support karta hai, plain Node.js Express app ko reject kar deta hai.
2. Isi flat ZIP ko upload karo.
3. Node.js version **20**, startup command: `node server.js`, phir `npm install` ek dafa.

---
# JNP Laptop — Deploy Guide (Hostinger Web Apps)

## What this ZIP is

JNP Laptop is a standalone **Node.js** marketplace app (WTB/WTS boards for used-laptop traders).

- **Entry point:** `server.js` — start it with `node server.js`.
- **Storage:** plain JSON files under `./data/` (members, posts, settings, uploads). **No external database** is needed.
- **Content:** articles and footer pages live in `public/data/articles.json` and `public/data/pages.json`.
- **Placeholders (never invented):** the domain is `jnplaptop.shop` (placeholder — change it in Admin → Settings once you have the real domain), bank account numbers show "To be added", and the contact email is info@jnplaptop.shop (change it in Admin → Settings).

## Design — clean Madeenat-style look

- **Light theme:** white background, crisp readable text. **Red** is the main colour (WTS / "Want to sell"), **blue** is the second colour (WTB / "Want to buy"), **gold** is the premium-plan button.
- **Homepage:** two big buttons — red "Want to sell" and blue "Want to buy" — plus a bottom navigation bar (Want to sell / Want to buy / Chat / Login).
- **WTS board:** a featured carousel at the top — featured ads slide automatically every 4 seconds, with dots underneath (tap a dot to jump to that slide).
- **Live visitors:** a small "LIVE VISITORS" panel at the bottom-left shows where people are opening the site from right now, and a "X people are live now" toast appears when 2+ people are online. Privacy: no IP is stored — the browser sends a random session id and its own timezone, and the server only remembers recent sessions (2 minutes) and shows the region derived from the timezone (city, country).
- **Post cards:** list style with a coloured left border (red for WTS, blue for WTB), title, specs, "Ask for price" / "Chat now", poster name and "View profile →" (no country shown on cards).
- **Categories & grades:** no filter blocks, dropdowns or chips on the homepage or the boards — browsing pages are just search, the two big buttons and the listings. Categories (Laptops / LCD / Battery / Desktops / Monitors / Parts / China Accessories) and grades (A+–E) are still picked when posting an ad.
- **Currency is automatic by visitor region:** the price currency follows the visitor's browser timezone (same signal as the live-visitors panel) — Gulf timezones (UAE, Qatar, Bahrain, Kuwait, Saudi Arabia, Oman, …) see AED, everywhere else sees USD. There is no manual currency switch in the header. Prices are unchanged (Monthly AED 10, Yearly AED 80, welcome AED 5; 1 USD = 3.6725 AED).
- **Mobile layout (compact):** small text, cards, buttons and spacing on phones (≤480px) — at least 3 listing cards fit in the first screen. The header is two clean rows (logo + menu, then a scrollable actions strip), the board search bar is not sticky on mobile, plan prices are stacked cards (never a squeezed table), the LIVE VISITORS panel is a small collapsed pill on mobile (tap to expand, × to collapse), the Admin tab sits bottom-right above the bottom navigation, and the page has enough bottom padding that the fixed bottom navigation never covers content.
- **Dark mode** (🌙 toggle) is still available and stays readable.

## Deploy steps (Hostinger)

1. In Hostinger **hPanel → Websites → Add Website / Web Apps**, create a new Web App.
2. Upload this ZIP (or connect your Git repository).
3. Set the **Node.js version to 20** (minimum 18).
4. Set the **startup command** to:
   ```
   node server.js
   ```
5. Run `npm install` once (needed for the `web-push` package — see Web Push below).
6. Open your domain — the site should load with the WTB/WTS boards.

## Admin panel — password only (no sign-in)

Click the **🛠 Admin** button on the side of any page (or the **Admin** link in the footer). It asks for one password only — no email, no sign-in.

- **First run:** there is NO password yet — the screen says "Set your admin password". Enter a new password twice and the dashboard opens. Nobody needs any default password.
- **Later:** the screen shows one field, "Enter password", and a Log in button — nothing else. There is NO "Forgot password?" link.
- Change the password any time in **Admin → Settings → Admin password**. The old password stops working immediately.

The member account `admin@jnplaptop.shop` (role: admin) is still created on first run for posting, but it is **not** needed to open the Admin panel. `ADMIN_EMAIL` only changes that member account's email.

## Settings to fill in the Admin panel

After first login, go to **Admin → Settings** and fill in:

- **Bank account numbers** — two slots for membership payments (currently "To be added").
- **Contact email** — currently empty / placeholder.
- **WhatsApp group link** — the community group link.
- **Domain** — your real domain, once connected (sitemap and canonical URLs use it).
- Membership prices, Highlight / Urgent prices, welcome-offer duration, and site name / colours / tagline as needed.

## OTP / password recovery

- The default OTP provider is **"demo"**: when a login or password-reset code is requested, the 6-digit code is **shown on screen**, so the owner can use it immediately. This is intentional for getting started — do not leave it on demo for a live public site longer than needed.
- To send **real SMS codes**, go to **Admin → Settings → SMS provider**, set it to **"webhook"**, and paste your provider's API URL + key. Any provider that accepts a POST with `{phone, code}` works (Twilio, or any SMS/WhatsApp provider with a simple HTTP API).
- **WhatsApp recovery** works the same way: set the WhatsApp provider to "webhook" in Settings and paste your provider's API URL + key. The app sends `{phone, code}` to that URL.

## Web Push notifications

- The app **generates its own VAPID keys on first start** and stores them in `data/vapid.json` — you do not need to create keys yourself.
- The owner must run `npm install` once so the `web-push` package is present. Without it, push notifications are **stored but not delivered** (in-app notifications still work).

## Data & backups

- Everything lives in `./data/` — members, posts, settings, uploads, backups.
- Download backups regularly from **Admin → Backup**.
- **When redeploying, keep the `data/` folder.** If you upload a fresh ZIP over the old install, make sure the `data/` directory (and its contents) is preserved, or restore it from a backup afterwards — otherwise members, posts and settings will be lost.
- Uploads are stored in `data/uploads/`. Keep an eye on disk usage in **Admin → Storage**; posts (and their photos/video) auto-delete after 5 days, which keeps storage under control.

## Port

The app listens on `process.env.PORT` (Hostinger sets this automatically) or **3000** if no port is provided. You do not normally need to change this.

## Troubleshooting

- **Blank page after deploy:** check the Node.js version is **18 or higher** (20 recommended) and that the startup command is exactly `node server.js`. Check the app logs in hPanel for errors.
- **Push notifications not arriving:** run `npm install` so `web-push` is installed, then restart the app. VAPID keys are in `data/vapid.json`.
- **OTP code not received by SMS/WhatsApp:** the provider is probably still "demo" (code shown on screen) or the webhook URL/key in Settings is wrong. Check the app logs for the webhook response.
- **Disk full / uploads failing:** check **Admin → Storage**. Old expired posts delete themselves, but a large bulk upload or many videos can still fill the disk — delete old uploads or upgrade the plan.
- **Admin password not working:** the Admin panel takes only a password — no email, and there is NO "Forgot password?" link. Change the password from inside the panel (Admin → Settings → Admin password). If you are locked out, delete `data/admin.json` and restart the app: the first-run "Set your admin password" screen will appear (no default password exists). Your members and posts are not affected.

## Performance (PageSpeed) — 2026-11-25

Hostinger Page Speed score 81 tha; ye fixes lagaye gaye hain (score 90+ ke liye):
- **Gzip on:** `server.js` text files (app.js 179KB → ~50KB) ko gzip karke bhejta hai; static files par `Cache-Control: public, max-age=86400`, HTML par `no-cache`.
- **CLS fix:** feed/board par skeleton cards, featured carousel par skeleton (jagah pehle se reserved); gallery image par `aspect-ratio: 4/3`; avatars fail hon par bhi box rehta hai; board count aur Login button ki width stable.
- **Speed Index:** listing thumbnails Unsplash se 200px (pehle 800px) aate hain; `app.js` preload + Unsplash preconnect; settings/session parallel load hote hain; neeche wali photos lazy-load.
- Fonts system fonts hain (koi webfont nahi), is liye font-display ka masla nahi.
