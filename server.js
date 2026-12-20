'use strict';
/**
 * JNP Laptop — standalone Node.js backend (no framework, no external DB).
 * Node built-ins only (http, fs, path, crypto, url) + OPTIONAL "web-push"
 * (wrapped in try/catch; the app runs fine without it — push just reports
 * "web-push not installed").
 *
 * ADMIN PANEL (password only — NO sign-in / email, NO default password):
 *   - Clicking Admin opens a password prompt. On a fresh install there is
 *     NO password yet — the owner sets their own password first (new +
 *     confirm only, no current password). After that, only that password
 *     opens the panel. Change it any time in
 *     Admin → Settings → Admin password (old password stops working at once).
 *   - There is NO "Forgot password?" link on the login screen. The
 *     password can only be changed from inside the panel:
 *     Admin → Settings → Admin password.
 *   - The password hash is stored in data/admin.json (salted scrypt).
 *     Deleting data/admin.json removes the password — the next visit shows
 *     the "set your password" screen again (no default password comes back).
 *   - A member account (admin@jnplaptop.shop, role: admin) is still
 *     seeded on first run for posting, with a random password nobody
 *     knows; it is NOT required to open the Admin panel.
 *
 * HARD RULES enforced here:
 *   - NO laptop prices anywhere ("Ask for price" only). Listings never
 *     accept/store a price field; membership & add-on prices stay visible.
 *   - Posts go live automatically on submit; no approval queue.
 *   - Every post auto-deletes 5 days after posting (+1-day grace, sweeper).
 *   - Max 3 photos, max 5-second video, min 1 photo per post.
 *   - No Google login — phone/email + password only, optional OTP.
 *   - No login wall — browsing is public; login only to post/chat/membership.
 *   - Edit/Delete are owner-or-admin only (403 otherwise, server-side).
 *
 * STORAGE: JSON files under ./data/ with atomic writes (tmp file + rename).
 * PORT: process.env.PORT || 3000, host 0.0.0.0.
 *
 * TRANSLATION: chat translate is DICTIONARY-based only (built-in EN/AR/UR
 * phrase dictionary below). There is no live auto-translate service; unknown
 * phrases are returned unchanged with translated:false.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { URL } = require('url');

let webPush = null;
try { webPush = require('web-push'); } catch (e) { webPush = null; }

const PORT = parseInt(process.env.PORT || '3000', 10);
const HOST = '0.0.0.0';
const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY = 15 * 1024 * 1024; // 15MB JSON body limit
const SESSION_DAYS = 30;
// Owner contact (shown to out-of-country viewers instead of the seller's number).
const OWNER_PHONE = '+1 (272) 438-9542';
const OWNER_WA = '12724389542';
const POST_LIFETIME_MS = 5 * 24 * 3600 * 1000;
const GRACE_MS = 1 * 24 * 3600 * 1000;

/* ------------------------------------------------------------------ */
/* Translation dictionary (EN / AR / UR) — 40+ common trading phrases */
/* ------------------------------------------------------------------ */
const DICT = {
  'hello': { ar: 'مرحباً', ur: 'السلام علیکم' },
  'hi': { ar: 'مرحباً', ur: 'ہیلو' },
  'good morning': { ar: 'صباح الخير', ur: 'صبح بخیر' },
  'good evening': { ar: 'مساء الخير', ur: 'شام بخیر' },
  'how are you': { ar: 'كيف حالك؟', ur: 'آپ کیسے ہیں؟' },
  'thank you': { ar: 'شكراً لك', ur: 'شکریہ' },
  'thanks': { ar: 'شكراً', ur: 'شکریہ' },
  'please': { ar: 'من فضلك', ur: 'براہ کرم' },
  'yes': { ar: 'نعم', ur: 'جی ہاں' },
  'no': { ar: 'لا', ur: 'نہیں' },
  'ok': { ar: 'حسناً', ur: 'ٹھیک ہے' },
  'price': { ar: 'السعر', ur: 'قیمت' },
  'what is the price': { ar: 'ما هو السعر؟', ur: 'قیمت کیا ہے؟' },
  'ask for price': { ar: 'اسأل عن السعر', ur: 'قیمت پوچھیں' },
  'is it available': { ar: 'هل هو متوفر؟', ur: 'کیا یہ دستیاب ہے؟' },
  'available': { ar: 'متوفر', ur: 'دستیاب' },
  'sold': { ar: 'تم البيع', ur: 'فروخت ہو گیا' },
  'where are you located': { ar: 'أين موقعك؟', ur: 'آپ کہاں واقع ہیں؟' },
  'where are you': { ar: 'أين أنت؟', ur: 'آپ کہاں ہیں؟' },
  'what is the condition': { ar: 'ما هي الحالة؟', ur: 'حالت کیسی ہے؟' },
  'condition': { ar: 'الحالة', ur: 'حالت' },
  'grade a': { ar: 'درجة أ', ur: 'گریڈ اے' },
  'new': { ar: 'جديد', ur: 'نیا' },
  'used': { ar: 'مستعمل', ur: 'استعمال شدہ' },
  'laptop': { ar: 'لابتوب', ur: 'لیپ ٹاپ' },
  'battery': { ar: 'بطارية', ur: 'بیٹری' },
  'screen': { ar: 'شاشة', ur: 'اسکرین' },
  'keyboard': { ar: 'لوحة مفاتيح', ur: 'کی بورڈ' },
  'charger': { ar: 'شاحن', ur: 'چارجر' },
  'ram': { ar: 'ذاكرة', ur: 'ریم' },
  'ssd': { ar: 'قرص صلب', ur: 'ایس ایس ڈی' },
  'quantity': { ar: 'الكمية', ur: 'مقدار' },
  'how many': { ar: 'كم العدد؟', ur: 'کتنے ہیں؟' },
  'delivery': { ar: 'توصيل', ur: 'ڈیلیوری' },
  'cash on delivery': { ar: 'الدفع عند الاستلام', ur: 'کیش آن ڈیلیوری' },
  'whatsapp': { ar: 'واتساب', ur: 'واٹس ایپ' },
  'call me': { ar: 'اتصل بي', ur: 'مجھے کال کریں' },
  'i am interested': { ar: 'أنا مهتم', ur: 'مجھے دلچسپی ہے' },
  'can you send photos': { ar: 'هل يمكنك إرسال الصور؟', ur: 'کیا آپ تصاویر بھیج سکتے ہیں؟' },
  'send photos': { ar: 'أرسل الصور', ur: 'تصاویر بھیجیں' },
  'last price': { ar: 'آخر سعر', ur: 'آخری قیمت' },
  'discount': { ar: 'خصم', ur: 'رعایت' },
  'deal': { ar: 'صفقة', ur: 'سودا' },
  'done deal': { ar: 'تم الاتفاق', ur: 'سودا طے' },
  'when can i pick up': { ar: 'متى يمكنني الاستلام؟', ur: 'میں کب لے سکتا ہوں؟' },
  'location': { ar: 'الموقع', ur: 'مقام' },
  'send location': { ar: 'أرسل الموقع', ur: 'لوکیشن بھیجیں' },
  'goodbye': { ar: 'مع السلامة', ur: 'اللہ حافظ' },
  'see you later': { ar: 'أراك لاحقاً', ur: 'بعد میں ملتے ہیں' },
  'welcome': { ar: 'أهلاً وسهلاً', ur: 'خوش آمدید' },
  'sorry': { ar: 'عذراً', ur: 'معذرت' },
  'no problem': { ar: 'لا مشكلة', ur: 'کوئی مسئلہ نہیں' },
  'i will reply later': { ar: 'سأرد لاحقاً', ur: 'میں بعد میں جواب دوں گا' },
  'is it original': { ar: 'هل هو أصلي؟', ur: 'کیا یہ اصلی ہے؟' },
  'warranty': { ar: 'ضمان', ur: 'وارنٹی' },
  'bulk': { ar: 'بالجملة', ur: 'تھوک' },
  'wholesale': { ar: 'جملة', ur: 'ہول سیل' },
  'model': { ar: 'الموديل', ur: 'ماڈل' },
  'brand': { ar: 'العلامة التجارية', ur: 'برانڈ' },
  'dell': { ar: 'ديل', ur: 'ڈیل' },
  'hp': { ar: 'إتش بي', ur: 'ایچ پی' },
  'lenovo': { ar: 'لينوفو', ur: 'لینووو' },
  'apple': { ar: 'أبل', ur: 'ایپل' },
};

function translateText(text, lang) {
  if (!text || !lang || lang === 'en') return { text, translated: false };
  const key = String(text).trim().toLowerCase();
  const entry = DICT[key];
  if (entry && entry[lang]) return { text: entry[lang], translated: true };
  // Word-by-word fallback for known words inside a sentence.
  let out = String(text);
  let hit = false;
  const keys = Object.keys(DICT).sort((a, b) => b.length - a.length);
  for (const k of keys) {
    const re = new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi');
    if (re.test(out)) { out = out.replace(re, DICT[k][lang] || k); hit = true; }
  }
  return { text: out, translated: hit };
}

/* ------------------------------------------------------------------ */
/* Data store (JSON files, atomic writes)                              */
/* ------------------------------------------------------------------ */
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_DIR, { recursive: true });

const FILES = ['users', 'listings', 'comments', 'chats', 'notifications', 'payments',
  'settings', 'admin', 'sessions', 'activity', 'subscriptions', 'reports', 'forum',
  'referrals', 'wants', 'drafts', 'saved', 'follows', 'ratings', 'polls',
  'vapid', 'uploads', 'groups', 'group_messages', 'support'];
const cache = {};
function dbPath(name) { return path.join(DATA_DIR, name + '.json'); }
function load(name) {
  // Chats change constantly (a message can arrive any second) and the app can
  // run two processes side by side during a deploy. Always re-read chats
  // from disk so a message saved by one process is visible to the other.
  // (Fixes 2026-11-29: sent messages not appearing in the chat view —
  // the view read a stale in-memory copy.) The re-read replaces the cache,
  // so in-place edits followed by save() still work as before.
  if (name === 'chats') {
    try {
      const p = dbPath(name);
      if (fs.existsSync(p)) cache[name] = JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (e) { console.error('load error', name, e.message); }
    if (!cache[name]) cache[name] = [];
    return cache[name];
  }
  if (cache[name]) return cache[name];
  const p = dbPath(name);
  try {
    if (fs.existsSync(p)) { cache[name] = JSON.parse(fs.readFileSync(p, 'utf8')); return cache[name]; }
  } catch (e) { console.error('load error', name, e.message); }
  cache[name] = name === 'settings' ? null : (name === 'vapid' ? {} : []);
  // settings handled separately; collections default to []
  if (name === 'settings') cache[name] = null;
  return cache[name];
}
function save(name) {
  const p = dbPath(name);
  const tmp = p + '.tmp-' + process.pid + '-' + Date.now();
  fs.writeFileSync(tmp, JSON.stringify(cache[name], null, 2));
  fs.renameSync(tmp, p);
}
function saveAll() { for (const n of FILES) { if (cache[n] !== undefined && cache[n] !== null) { try { save(n); } catch (e) {} } } }

function defaultSettings() {
  return {
    siteName: 'JNP Laptop', tagline: "UAE's Used-Laptop Trading Hub",
    domain: 'jnplaptop.shop', contactEmail: 'info@jnplaptop.shop', contactPhone: '+1 (272) 438-9542',
    businessHours: '11:00 AM \u2013 11:00 PM', businessHoursNote: 'Friday: Closed',
    bankAccounts: [
      { label: 'Bank Account 1', value: 'To be added' },
      { label: 'Bank Account 2', value: 'To be added' },
    ],
    bankDetails: { holderName: 'Muhammad Mujahid Muhammad Ibrahim', bankName: 'Zand Bank P.J.S.C.',
      bankAddress: 'Emaar Square, Building 6 - Dubai', iban: 'AE230961002432140310514',
      accountNumber: '1002432140310514', swift: 'ZANDAEAA' },
    communityLink: 'https://chat.whatsapp.com/HRbhuIuBx2XG1G1AYrTicC',
    pricing: { free: { postsPerDay: 5, featuredPerDay: 1 }, paid: { postsPer30Days: 30, featuredPerDay: 3 }, monthly: 10, yearly: 80,
      welcomeFirstMonth: 5, welcomeDurationDays: 30, highlight: 5, urgent: 10, combo: 12, extension: 0 },
    fxRate: 3.6725, referralRewardDays: 7, referralLinkExpiryDays: 30, freeTrialDays: 0,
    defaultLanguage: 'en', defaultCurrency: 'AED', maintenanceMode: false,
    maintenanceMessage: '', announcement: '', announcementExpiry: '',
    festivalOffer: '', siteColors: { primary: '#0b3d2e', gold: '#d4a017' },
    siteTitle: "JNP Laptop — UAE's Used-Laptop Trading Hub",
    metaDescription: 'JNP Laptop — UAE\'s used-laptop trading hub. Buy & sell Dell, HP, Lenovo, MacBook laptops, parts & accessories in Dubai & across the UAE. WTB & WTS boards. Ask for price.',
    keywords: 'used laptops Dubai, buy used laptop UAE, sell laptop Dubai, used laptop marketplace UAE, Dell Latitude Dubai, HP EliteBook UAE, Lenovo ThinkPad Dubai, MacBook Air M1 used, laptop parts UAE, wholesale laptops UAE, JNP Laptop', supportHours: '', welcomeMessage: '',
    sms: { provider: 'demo', apiUrl: '', apiKey: '' },
    whatsapp: { provider: 'demo', apiUrl: '', apiKey: '' },
  };
}
function getSettings() {
  let s = load('settings');
  if (!s || typeof s !== 'object') { s = defaultSettings(); cache.settings = s; save('settings'); }
  else { // merge missing defaults (forward-compatible)
    const d = defaultSettings();
    for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
    if (s.pricing) for (const k of Object.keys(d.pricing)) if (s.pricing[k] === undefined) s.pricing[k] = d.pricing[k];
  }
  // First 6 months FREE: on first boot the free period ends 6 months from now.
  // The owner can change the date in Admin -> Settings; clearing it ends the free period.
  if (s.freePeriodEndsAt === undefined) { const d = new Date(nowMs()); d.setMonth(d.getMonth() + 6); s.freePeriodEndsAt = d.toISOString(); save('settings'); }
  return s;
}
function publicSettings() {
  const s = getSettings();
  return { siteName: s.siteName, tagline: s.tagline, domain: s.domain,
    contactEmail: s.contactEmail, contactPhone: s.contactPhone,
    businessHours: s.businessHours, businessHoursNote: s.businessHoursNote,
    communityLink: s.communityLink,
    pricing: s.pricing, fxRate: s.fxRate, referralRewardDays: s.referralRewardDays,
    referralLinkExpiryDays: s.referralLinkExpiryDays, freeTrialDays: s.freeTrialDays,
    defaultLanguage: s.defaultLanguage, defaultCurrency: s.defaultCurrency,
    maintenanceMode: s.maintenanceMode, maintenanceMessage: s.maintenanceMessage,
    freePeriodEndsAt: s.freePeriodEndsAt,
    announcement: s.announcement, announcementExpiry: s.announcementExpiry,
    festivalOffer: s.festivalOffer, siteColors: s.siteColors, siteTitle: s.siteTitle,
    metaDescription: s.metaDescription, keywords: s.keywords, supportHours: s.supportHours,
    welcomeMessage: s.welcomeMessage, adsensePublisherId: s.adsensePublisherId || '' };
}

/* ------------------------------------------------------------------ */
/* Utils                                                               */
/* ------------------------------------------------------------------ */
function uid() { return crypto.randomBytes(12).toString('hex'); }
function nowISO() { return new Date().toISOString(); }
function nowMs() { return Date.now(); }
function esc(s) { return String(s == null ? '' : s).slice(0, 5000); }
function hashPassword(pw, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  // Trim: mobile keyboards often append a trailing space, so "pass " set at
  // change-time and "pass" typed at login must match. Trimmed everywhere.
  const hash = crypto.scryptSync(String(pw).trim(), salt, 64).toString('hex');
  return { salt, hash };
}
function verifyPassword(pw, user) {
  if (!user || !user.passwordHash || !user.salt) return false;
  const h = crypto.scryptSync(String(pw).trim(), user.salt, 64).toString('hex');
  const a = Buffer.from(h, 'hex'), b = Buffer.from(user.passwordHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function hashCode(code) { return crypto.createHash('sha256').update(String(code)).digest('hex'); }
function parseCookies(req) {
  const out = {};
  const h = req.headers.cookie || '';
  h.split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
function sendJSON(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
function sendErr(res, code, error) { sendJSON(res, code, { ok: false, error }); }
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let len = 0;
    req.on('data', c => { len += c.length; if (len > MAX_BODY) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(new Error('invalid JSON')); }
    });
    req.on('error', reject);
  });
}
function logActivity(type, userId, text, meta) {
  const a = load('activity');
  a.unshift({ id: uid(), type, userId: userId || null, text, meta: meta || {}, createdAt: nowISO() });
  if (a.length > 2000) a.length = 2000;
  save('activity');
}
function notify(userId, type, title, text, link) {
  const n = load('notifications');
  n.unshift({ id: uid(), userId, type, title, text, link: link || '', read: false, createdAt: nowISO() });
  if (n.length > 5000) n.length = 5000;
  save('notifications');
}
function pushToUser(userId, payload) {
  if (!webPush) return false;
  const subs = load('subscriptions').filter(s => s.userId === userId);
  const vapid = load('vapid');
  if (!vapid.publicKey || !subs.length) return false;
  for (const s of subs) {
    try { webPush.sendNotification(s.subscription, JSON.stringify(payload)).catch(() => {}); } catch (e) {}
  }
  return true;
}
function publicUser(u) {
  if (!u) return null;
  const { passwordHash, salt, otpHash, otpExpires, resetHash, resetExpires, notes, ...rest } = u;
  return rest;
}
function isAdmin(u) { return u && u.role === 'admin'; }
function isMod(u) { return u && (u.role === 'admin' || u.role === 'moderator'); }

/* ------------------------------------------------------------------ */
/* Admin panel gate — password only (NO sign-in / email).              */
/* The admin password hash lives in data/admin.json (salted scrypt,    */
/* never plain text, never sent to the frontend). There is NO default  */
/* password: on a fresh install (or if data/admin.json is deleted)     */
/* no password exists and the owner must set one first. The password   */
/* can be changed any time in Admin → Settings; changing it            */
/* invalidates all issued tokens at once, so the old password stops    */
/* working. Admin API routes accept EITHER a valid gate token OR a     */
/* logged-in admin/moderator member session (back-compat for           */
/* moderators).                                                        */
/* ------------------------------------------------------------------ */
const ADMIN_TOKEN_TTL_MS = 12 * 3600 * 1000;
const adminTokens = new Map(); // token -> expiresAt (in-memory only)
function getAdminGate() {
  // Always re-read admin.json from disk: the in-memory cache can go stale if
  // the file changes (another process, a manual reset, a Hostinger restart
  // with a new worker). admin.json is tiny, so a fresh read on every gate
  // check is cheap and always correct — a password saved on disk is the
  // password that is verified, never a cached old one.
  try {
    const ap = dbPath('admin');
    if (fs.existsSync(ap)) {
      const fresh = JSON.parse(fs.readFileSync(ap, 'utf8'));
      if (fresh && typeof fresh === 'object' && !Array.isArray(fresh) && fresh.passwordHash) {
        cache.admin = fresh;
        return fresh;
      }
    }
  } catch (e) { console.error('admin gate read error', e.message); }
  let g = load('admin');
  if (!g || typeof g !== 'object' || Array.isArray(g) || !g.passwordHash) {
    // No password set yet — do NOT invent a default password. The owner
    // must set one on the "Set your password" screen. Nothing is saved here.
    return { passwordHash: null, salt: null, changed: false };
  }
  return g;
}
function verifyAdminPassword(pw) {
  const g = getAdminGate();
  return verifyPassword(pw, g);
}
function setAdminPassword(pw) {
  const { salt, hash } = hashPassword(pw);
  const g = getAdminGate();
  g.passwordHash = hash; g.salt = salt; g.changed = true;
  cache.admin = g; save('admin');
  // Verify the write: re-read from disk and check the new password against
  // the freshly stored hash. If it does not verify, throw so the route
  // returns a 500 instead of reporting a success that is not real.
  const fresh = getAdminGate();
  if (!verifyPassword(pw, fresh)) throw new Error('admin password did not save — please try again');
  loginFails.clear(); // password changed: any old lock is gone, fresh start
  adminTokens.clear(); // every old token (and the old password) stops working at once
}
function issueAdminToken(res) {
  const tok = crypto.randomBytes(32).toString('hex');
  adminTokens.set(tok, nowMs() + ADMIN_TOKEN_TTL_MS);
  res.setHeader('Set-Cookie', 'ls_admin=' + tok + '; HttpOnly; Path=/; Max-Age=' + Math.floor(ADMIN_TOKEN_TTL_MS / 1000) + '; SameSite=Lax');
  return tok;
}
function adminTokenValid(req) {
  const cookies = parseCookies(req);
  const tok = req.headers['x-admin-token'] || cookies.ls_admin || '';
  if (!tok) return false;
  const exp = adminTokens.get(tok);
  if (!exp) return false;
  if (exp <= nowMs()) { adminTokens.delete(tok); return false; }
  return true;
}
function requireAdmin(req, res) {
  if (adminTokenValid(req)) return { id: 'admin-panel', role: 'admin', name: 'Admin' };
  const user = requireAuth(req, res); if (!user) return null;
  if (!isMod(user)) { sendErr(res, 403, 'moderator or admin only'); return null; }
  return user;
}
function requireAdminOnly(req, res) {
  if (adminTokenValid(req)) return { id: 'admin-panel', role: 'admin', name: 'Admin' };
  const user = requireAuth(req, res); if (!user) return null;
  if (!isAdmin(user)) { sendErr(res, 403, 'admin only'); return null; }
  return user;
}
function isSuspended(u) { return u && u.suspendedUntil && new Date(u.suspendedUntil).getTime() > nowMs(); }
function activePlan(u) {
  if (!u) return 'free';
  if (u.plan && u.plan !== 'free' && u.planExpiresAt && new Date(u.planExpiresAt).getTime() > nowMs()) return u.plan;
  return 'free';
}
/* First 6 months FREE: while the free period runs, every member gets paid benefits. */
function isFreePeriod() { const s = getSettings(); return !!(s.freePeriodEndsAt && nowMs() < new Date(s.freePeriodEndsAt).getTime()); }
function freePeriodDaysLeft() { const s = getSettings(); if (!s.freePeriodEndsAt) return 0; return Math.max(0, Math.ceil((new Date(s.freePeriodEndsAt).getTime() - nowMs()) / 86400000)); }
function referralCodeFor(u) { return 'JNP-' + String(u.id).slice(0, 6).toUpperCase(); }
function daysLeft(ms) { return Math.max(0, Math.ceil(ms / 86400000)); }
/* Mask phone-like digit runs so a seller cannot publish their number inside
   the listing text (title / description / specs / model). A phone run is 7+
   digits, optionally starting with + and with spaces, dashes, dots or
   brackets between digits. Ordinary text (model numbers, RAM/SSD sizes,
   quantities, years) has far fewer digits in a run and is left alone. */
function maskPhoneText(s) {
  return String(s || '').replace(/\+?\d(?:[\s\-().]?\d){6,14}/g, m => {
    const digits = m.replace(/\D/g, '');
    return digits.length >= 7 ? '••••••••' : m;
  });
}
function listingPublic(l, reqUser, viewerCountryIso) {
  const comments = load('comments').filter(c => c.listingId === l.id && !c.deleted);
  const polls = load('polls').find(p => p.listingId === l.id);
  const out = { ...l, price: undefined, commentCount: comments.length,
    likeCount: (l.likes || []).length,
    expiresInMs: Math.max(0, new Date(l.expiresAt).getTime() - nowMs()),
    daysLeft: daysLeft(new Date(l.expiresAt).getTime() - nowMs()),
    hasPoll: !!polls };
  // Owner's decision (2026-11-29, Madeenat-style): NO phone number is shown
  // to anyone except the listing's author and admins. Buyers contact the
  // seller only through the in-site Messenger (Ask price / Chat in-app).
  // The geo-number rule is retired — no number is shown to any viewer.
  const isAuthor = reqUser && reqUser.id === l.authorId;
  const isAdmin = reqUser && (reqUser.role === 'admin' || reqUser.role === 'moderator');
  if (!isAuthor && !isAdmin) {
    delete out.authorPhone;
    out.contactViaOwner = false;
    for (const k of ['title', 'description', 'specs', 'model']) {
      if (out[k]) out[k] = maskPhoneText(out[k]);
    }
  }
  return out;
}
function liveListings() {
  const t = nowMs();
  // Newest first, always: a new post goes on top, older posts sink down.
  return load('listings').filter(l => !l.deleted && !l.hidden && new Date(l.expiresAt).getTime() + GRACE_MS > t)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

/* Sample listings auto-remove: every new real listing deletes the oldest
   sample listing (isSample), so real content gradually replaces samples. */
function pruneOldestSampleListing() {
  const listings = load('listings');
  const samples = listings.filter(l => l.isSample && !l.deleted)
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  if (!samples.length) return null;
  samples[0].deleted = true;
  save('listings');
  return samples[0];
}
/* Posting limits (Madeenat-style): Free 5 posts/day + 1 featured/24h;
   paid (Monthly/Yearly) 30 posts per rolling 30 days + 3 featured/24h.
   WTB and WTS count together. Each post stays up 5 days (POST_LIFETIME_MS). */
function postLimits(plan, s) {
  const paid = (s.pricing && s.pricing.paid) || {};
  if (plan !== 'free' || isFreePeriod()) return { posts: paid.postsPer30Days || 30, postsWindow: '30days', featuredPerDay: paid.featuredPerDay || 3 };
  return { posts: (s.pricing.free && s.pricing.free.postsPerDay) || 5, postsWindow: 'day', featuredPerDay: (s.pricing.free && s.pricing.free.featuredPerDay) || 1 };
}
function postsUsedInWindow(userId, window) {
  const all = load('listings').filter(l => l.authorId === userId && !l.deleted);
  if (window === 'day') { const today = new Date().toISOString().slice(0, 10); return all.filter(l => (l.createdAt || '').slice(0, 10) === today).length; }
  return all.filter(l => nowMs() - new Date(l.createdAt).getTime() < 30 * 86400000).length;
}
function requireAuth(req, res) {
  const user = req.user;
  if (!user) { sendErr(res, 401, 'login required'); return null; }
  if (isSuspended(user)) { sendErr(res, 403, 'account suspended'); return null; }
  return user;
}

/* Login rate limiting: 5 fails -> 5-min lock per client.
   BUG FIX: the old code keyed on req.socket.remoteAddress. Behind Hostinger's
   reverse proxy that is the SAME proxy IP for every visitor, so one bot (or
   one person's typos) locked EVERYONE out — including the owner typing the
   correct password. Now the real client IP comes from X-Forwarded-For, and
   admin/member limits are separate scopes so traffic on one never locks the
   other. A CORRECT password always gets in (the lock only stops guessing);
   only a wrong password counts toward the lock. */
function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (fwd) return fwd.slice(0, 64);
  return req.socket.remoteAddress || 'unknown';
}
const loginFails = new Map();
function lockKey(scope, ip) { return scope + ':' + ip; }
function loginLocked(scope, ip) {
  const e = loginFails.get(lockKey(scope, ip));
  return e && e.lockedUntil > nowMs();
}
function lockRemainingMs(scope, ip) {
  const e = loginFails.get(lockKey(scope, ip));
  return e && e.lockedUntil > nowMs() ? e.lockedUntil - nowMs() : 0;
}
function loginFail(scope, ip) {
  const k = lockKey(scope, ip);
  const e = loginFails.get(k) || { count: 0, lockedUntil: 0 };
  e.count += 1;
  if (e.count >= 5) { e.lockedUntil = nowMs() + 5 * 60 * 1000; e.count = 0; }
  loginFails.set(k, e);
}
function loginOk(scope, ip) { loginFails.delete(lockKey(scope, ip)); }

/* Seed admin on first run */
function seed() {
  getSettings();
  getAdminGate(); // no password exists until the owner sets one (no default)
  const users = load('users');
  if (!users.length) {
    const email = process.env.ADMIN_EMAIL || 'admin@jnplaptop.shop';
    // Random password nobody knows — the admin member is only for posting;
    // the Admin panel has its own separate password (see getAdminGate).
    const pw = crypto.randomBytes(16).toString('hex');
    const { salt, hash } = hashPassword(pw);
    users.push({ id: uid(), name: 'Admin', phone: '', email, passwordHash: hash, salt,
      role: 'admin', plan: 'yearly', planExpiresAt: new Date(nowMs() + 365 * 86400000).toISOString(),
      businessName: 'JNP Laptop', verified: true, verifiedUntil: new Date(nowMs() + 365 * 86400000).toISOString(),
      createdAt: nowISO(), lastActiveAt: nowISO(), badges: ['Top Seller'], level: 'Gold',
      languages: ['English'], demo: false });
    save('users');
    console.log('[seed] admin created:', email);
  }
  // Official groups (admin-created only; members join and chat)
  const groups = load('groups');
  if (!groups.length) {
    const admin = users.find(u => u.role === 'admin');
    const mk = (name, description) => ({ id: uid(), name, description, official: true,
      createdBy: admin ? admin.id : 'admin', createdAt: nowISO(), members: admin ? [admin.id] : [] });
    groups.push(
      mk('JNP Laptop Official', 'Official announcements, updates and news from the JNP Laptop team.'),
      mk('Buy & Sell Discussion', 'Talk about buying and selling laptops, prices, deals and market trends.'),
      mk('Laptop Help & Support', 'Ask for help with laptop problems, repairs, upgrades and buying advice.')
    );
    save('groups');
    const gm = load('group_messages');
    for (const g of groups) gm.push({ id: uid(), groupId: g.id, authorId: admin ? admin.id : 'admin', authorName: 'Admin',
      text: 'Welcome to ' + g.name + '! This is an official JNP Laptop group. Be kind, no spam, and happy trading.', createdAt: nowISO() });
    save('group_messages');
    console.log('[seed] 3 official groups created');
  }
  // VAPID keys for web-push (generated once, only if web-push installed)
  const vapid = load('vapid');
  if (webPush && !vapid.publicKey) {
    try {
      const keys = webPush.generateVAPIDKeys();
      cache.vapid = { publicKey: keys.publicKey, privateKey: keys.privateKey, subject: 'mailto:admin@jnplaptop.shop' };
      save('vapid');
      webPush.setVapidDetails(cache.vapid.subject, keys.publicKey, keys.privateKey);
    } catch (e) {}
  } else if (webPush && vapid.publicKey) {
    try { webPush.setVapidDetails(vapid.subject || 'mailto:admin@jnplaptop.shop', vapid.publicKey, vapid.privateKey); } catch (e) {}
  }
}

/* ------------------------------------------------------------------ */
/* Background sweeper (every 10 min + on startup)                      */
/* ------------------------------------------------------------------ */
function sweeper() {
  try {
    const t = nowMs();
    const listings = load('listings');
    let changed = false;
    for (const l of listings) {
      if (!l.deleted && new Date(l.expiresAt).getTime() + GRACE_MS <= t) {
        l.deleted = true; changed = true;
        // delete uploaded files of this listing
        for (const u of [...(l.photoUrls || []), l.videoUrl].filter(Boolean)) {
          try { const f = path.join(UPLOADS_DIR, path.basename(decodeURIComponent(u))); if (fs.existsSync(f)) fs.unlinkSync(f); } catch (e) {}
        }
        logActivity('listing_auto_deleted', l.authorId, 'Post auto-deleted after 5 days + 1-day grace: ' + l.title, { listingId: l.id });
        notify(l.authorId, 'expiry', 'Your post expired', '"' + l.title + '" was removed after 5 days. Tap Repost to list it again.', '/');
      }
      // drop expired urgent boosts
      if (l.urgentUntil && new Date(l.urgentUntil).getTime() <= t && l.boost && l.boost.type === 'urgent') {
        l.urgentUntil = null; l.boost = null; changed = true;
      }
      // expiry reminder: 1 day left
      if (!l.deleted && !l.reminderSent && new Date(l.expiresAt).getTime() - t <= 86400000 && new Date(l.expiresAt).getTime() > t) {
        l.reminderSent = true; changed = true;
        notify(l.authorId, 'expiry', 'Your post ends tomorrow', '"' + l.title + '" expires tomorrow — tap Repost to extend it.', '/');
      }
      // boost reminder for old slow posts
      if (!l.deleted && !l.boostReminderSent && t - new Date(l.createdAt).getTime() > 3 * 86400000 && (l.viewCount || 0) < 10) {
        l.boostReminderSent = true; changed = true;
        notify(l.authorId, 'boost', 'Boost your post?', '"' + l.title + '" is getting few views — try a Highlight or Urgent boost.', '/');
      }
    }
    if (changed) save('listings');
    // drafts older than 30 days
    const drafts = load('drafts');
    const kept = drafts.filter(d => nowMs() - new Date(d.updatedAt || d.createdAt).getTime() < 30 * 86400000);
    if (kept.length !== drafts.length) { cache.drafts = kept; save('drafts'); }
    // disappearing chat messages older than 24h
    const chats = load('chats');
    let chatChanged = false;
    for (const c of chats) {
      if (!c.disappearing) continue;
      const before = (c.messages || []).length;
      c.messages = (c.messages || []).filter(m => nowMs() - new Date(m.createdAt).getTime() < 24 * 3600 * 1000);
      if (c.messages.length !== before) chatChanged = true;
    }
    if (chatChanged) save('chats');
    // membership downgrades / auto-resume / expiry reminders
    const users = load('users');
    let uChanged = false;
    for (const u of users) {
      if (u.plan && u.plan !== 'free' && u.planExpiresAt && new Date(u.planExpiresAt).getTime() <= t) {
        u.plan = 'free'; u.planExpiresAt = null; uChanged = true;
        notify(u.id, 'membership', 'Membership expired', 'Your JNP Laptop membership has expired. Renew to keep posting more.', '/membership');
        logActivity('membership_expired', u.id, 'Membership expired for ' + u.email, {});
      }
      if (u.paused && u.resumeDate && new Date(u.resumeDate).getTime() <= t) {
        u.paused = false; u.resumeDate = null; uChanged = true;
        notify(u.id, 'membership', 'Membership resumed', 'Your paused membership is active again.', '/membership');
      }
      if (u.planExpiresAt && !u.expiryWarned && new Date(u.planExpiresAt).getTime() - t <= 3 * 86400000 && new Date(u.planExpiresAt).getTime() > t) {
        u.expiryWarned = true; uChanged = true;
        notify(u.id, 'membership', 'Membership renews soon', 'Your membership expires in 3 days.', '/membership');
      }
      if (u.verifiedUntil && !u.verifiedWarned && new Date(u.verifiedUntil).getTime() - t <= 3 * 86400000 && new Date(u.verifiedUntil).getTime() > t) {
        u.verifiedWarned = true; uChanged = true;
        notify(u.id, 'verified', 'Verified badge expiring', 'Your Verified badge expires in 3 days — update your trade licence to keep it.', '/account');
      }
    }
    if (uChanged) save('users');
    // scheduled posts: publish when time arrived
    const sList = load('listings');
    let sChanged = false;
    for (const l of sList) {
      if (l.scheduled && l.scheduledAt && new Date(l.scheduledAt).getTime() <= t) {
        l.scheduled = false; l.scheduledAt = null; l.createdAt = nowISO();
        l.expiresAt = new Date(t + POST_LIFETIME_MS).toISOString(); sChanged = true;
        notify(l.authorId, 'post', 'Your scheduled post is live', '"' + l.title + '" is now live on the board.', '/');
      }
      if (l.scheduledBoost && l.scheduledBoost.at && new Date(l.scheduledBoost.at).getTime() <= t) {
        const sb = l.scheduledBoost; l.scheduledBoost = null;
        l.boost = { type: sb.type, startedAt: nowISO(), paused: false };
        if (sb.type === 'urgent' || sb.type === 'combo') l.urgentUntil = new Date(t + 24 * 3600 * 1000).toISOString();
        if (sb.type === 'highlight' || sb.type === 'combo') l.highlighted = true;
        sChanged = true;
      }
    }
    if (sChanged) save('listings');
    // expire referral links
    const refs = load('referrals');
    const s = getSettings();
    let rChanged = false;
    for (const r of refs) {
      if (!r.expired && r.createdAt && nowMs() - new Date(r.createdAt).getTime() > s.referralLinkExpiryDays * 86400000) { r.expired = true; rChanged = true; }
    }
    if (rChanged) save('referrals');
  } catch (e) { console.error('[sweeper]', e.message); }
}

/* ------------------------------------------------------------------ */
/* HTTP helpers / auth                                                 */
/* ------------------------------------------------------------------ */
/* Sessions AND users must be read fresh from disk on every auth check,
   never from the in-memory cache. During a deploy two server processes can
   run briefly side by side; a user/session created by one process is
   invisible to the other process's cached copies, so a logged-in user
   would get "login required" on publish. Reading the files keeps all
   processes in sync. */
function loadFresh(name) {
  try {
    const p = dbPath(name);
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) { console.error('loadFresh error', name, e.message); }
  return name === 'settings' ? null : [];
}
function getSessionUser(req) {
  const cookies = parseCookies(req);
  const token = cookies.ls_session;
  if (!token) return null;
  const sessions = loadFresh('sessions');
  const s = sessions.find(x => x.token === token);
  if (!s || new Date(s.expiresAt).getTime() <= nowMs()) return null;
  const u = loadFresh('users').find(x => x.id === s.userId);
  if (!u) return null;
  if (u) { u.lastActiveAt = nowISO(); }
  return u;
}
function createSession(res, user) {
  const sessions = loadFresh('sessions');
  const token = crypto.randomBytes(32).toString('hex');
  sessions.push({ token, userId: user.id, createdAt: nowISO(),
    expiresAt: new Date(nowMs() + SESSION_DAYS * 86400000).toISOString() });
  cache.sessions = sessions; save('sessions');
  res.setHeader('Set-Cookie', 'ls_session=' + token + '; HttpOnly; Path=/; Max-Age=' + (SESSION_DAYS * 86400) + '; SameSite=Lax');
  return token;
}
function destroySession(req, res) {
  const cookies = parseCookies(req);
  if (cookies.ls_session) {
    const sessions = loadFresh('sessions');
    cache.sessions = sessions.filter(s => s.token !== cookies.ls_session);
    save('sessions');
  }
  res.setHeader('Set-Cookie', 'ls_session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');
}
function normalizePhone(p) {
  let d = String(p || '').replace(/[^0-9+]/g, '');
  return d;
}
/* phoneParts: split a phone into {code, core} — the country code (when the number
   starts with a known one and the rest is 9-10 digits) and the national digits
   (trunk 0 stripped). So +92 306 9192293, 03069192293 and 3069192293 all reduce
   to core "3069192293". Used ONLY as a login fallback when the exact
   normalized-phone match fails AND exactly one user matches the core — and
   only when the two country codes do not contradict each other, so a +92
   number never matches a +971 number with the same national digits. */
const PHONE_CODES = ['971', '966', '974', '965', '968', '973', '880', '977', '92', '91', '94', '63', '62', '84', '44', '61', '49', '33', '31', '34', '39', '90', '20', '212', '213', '216', '234', '254', '256', '233', '27', '7', '380', '48', '1'];
function phoneParts(p) {
  let d = String(p || '').replace(/[^0-9]/g, '');
  let code = '';
  for (const c of PHONE_CODES) {
    if (d.startsWith(c) && d.length - c.length >= 9 && d.length - c.length <= 10) { code = c; d = d.slice(c.length); break; }
  }
  if (d.startsWith('0')) d = d.slice(1);
  return { code, core: d };
}
function findUserByLogin(users, login) {
  let user = users.find(u => (u.email && u.email.toLowerCase() === login) || (u.phone && normalizePhone(u.phone) === normalizePhone(login)));
  if (!user && login && !login.includes('@')) {
    const inp = phoneParts(login);
    if (inp.core && inp.core.length >= 9) {
      const cands = users.filter(u => {
        if (!u.phone) return false;
        const sp = phoneParts(u.phone);
        if (sp.core !== inp.core) return false;
        if (inp.code && sp.code && inp.code !== sp.code) return false;
        return true;
      });
      if (cands.length === 1) user = cands[0];
    }
  }
  return user;
}
function sendOtpViaProvider(settings, phone, code) {
  // Best-effort webhook delivery; demo provider returns the code to caller.
  const prov = (settings.sms && settings.sms.provider) || 'demo';
  if (prov === 'webhook' && settings.sms.apiUrl) {
    try {
      const u = new URL(settings.sms.apiUrl);
      const payload = JSON.stringify({ phone, code, message: 'Your JNP Laptop code is ' + code });
      const lib = u.protocol === 'https:' ? require('https') : require('http');
      const r = lib.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': settings.sms.apiKey || '' } }, () => {});
      r.on('error', () => {}); r.end(payload);
    } catch (e) {}
    return { demoCode: null };
  }
  return { demoCode: code };
}
function recordView(listing, req) {
  // once per session: use a simple cookie of viewed ids
  const cookies = parseCookies(req);
  let viewed = [];
  try { viewed = JSON.parse(decodeURIComponent(cookies.ls_viewed || '[]')); } catch (e) {}
  if (!viewed.includes(listing.id)) {
    listing.viewCount = (listing.viewCount || 0) + 1;
    viewed.push(listing.id);
    if (viewed.length > 100) viewed = viewed.slice(-100);
    return encodeURIComponent(JSON.stringify(viewed));
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Route helpers                                                       */
/* ------------------------------------------------------------------ */
const routes = [];
function route(method, pattern, fn) {
  const parts = pattern.split('/').filter(Boolean);
  routes.push({ method, parts, fn });
}
function matchRoute(method, pathname) {
  const segs = pathname.split('/').filter(Boolean);
  for (const r of routes) {
    if (r.method !== method || r.parts.length !== segs.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < r.parts.length; i++) {
      if (r.parts[i].startsWith(':')) params[r.parts[i].slice(1)] = decodeURIComponent(segs[i]);
      else if (r.parts[i] !== segs[i]) { ok = false; break; }
    }
    if (ok) return { fn: r.fn, params };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Public: health / settings / stats                                   */
/* ------------------------------------------------------------------ */
route('GET', '/api/health', (req, res) => sendJSON(res, 200, { ok: true, status: 'ok', time: nowISO() }));
route('GET', '/api/settings', (req, res) => sendJSON(res, 200, { ok: true, settings: publicSettings() }));
route('GET', '/api/stats', (req, res) => {
  const users = load('users');
  const live = liveListings();
  const deals = load('listings').filter(l => l.sold).length;
  const online = users.filter(u => u.lastActiveAt && nowMs() - new Date(u.lastActiveAt).getTime() < 5 * 60 * 1000).length;
  sendJSON(res, 200, { ok: true, members: users.length, livePosts: live.length, deals, onlineNow: online });
});

/* ------------------------------------------------------------------ */
/* Live visitors (Madeenat-style "LIVE VISITORS" panel)                */
/* Privacy: no IP is stored. The browser sends a random session id +  */
/* its own timezone; the server only remembers recent sessions (2 min) */
/* and shows the region derived from the timezone (city, country).     */
/* ------------------------------------------------------------------ */
const TZ_CITY = {
  'Asia/Dubai': ['Dubai', 'United Arab Emirates'], 'Asia/Muscat': ['Muscat', 'Oman'],
  'Asia/Riyadh': ['Riyadh', 'Saudi Arabia'], 'Asia/Qatar': ['Doha', 'Qatar'],
  'Asia/Kuwait': ['Kuwait City', 'Kuwait'], 'Asia/Bahrain': ['Manama', 'Bahrain'],
  'Asia/Karachi': ['Karachi', 'Pakistan'], 'Asia/Lahore': ['Lahore', 'Pakistan'],
  'Asia/Kolkata': ['Mumbai', 'India'], 'Asia/Dhaka': ['Dhaka', 'Bangladesh'],
  'Asia/Kathmandu': ['Kathmandu', 'Nepal'], 'Asia/Colombo': ['Colombo', 'Sri Lanka'],
  'Asia/Tashkent': ['Tashkent', 'Uzbekistan'], 'Asia/Baku': ['Baku', 'Azerbaijan'],
  'Asia/Tbilisi': ['Tbilisi', 'Georgia'], 'Asia/Tehran': ['Tehran', 'Iran'],
  'Asia/Baghdad': ['Baghdad', 'Iraq'], 'Asia/Amman': ['Amman', 'Jordan'],
  'Asia/Beirut': ['Beirut', 'Lebanon'], 'Asia/Damascus': ['Damascus', 'Syria'],
  'Asia/Jerusalem': ['Tel Aviv', 'Israel'], 'Asia/Istanbul': ['Istanbul', 'Turkey'],
  'Europe/London': ['London', 'United Kingdom'], 'Europe/Dublin': ['Dublin', 'Ireland'],
  'Europe/Paris': ['Paris', 'France'], 'Europe/Berlin': ['Berlin', 'Germany'],
  'Europe/Madrid': ['Madrid', 'Spain'], 'Europe/Rome': ['Rome', 'Italy'],
  'Europe/Amsterdam': ['Amsterdam', 'Netherlands'], 'Europe/Brussels': ['Brussels', 'Belgium'],
  'Europe/Vienna': ['Vienna', 'Austria'], 'Europe/Warsaw': ['Warsaw', 'Poland'],
  'Europe/Athens': ['Athens', 'Greece'], 'Europe/Moscow': ['Moscow', 'Russia'],
  'Europe/Kyiv': ['Kyiv', 'Ukraine'], 'Europe/Stockholm': ['Stockholm', 'Sweden'],
  'Africa/Cairo': ['Cairo', 'Egypt'], 'Africa/Lagos': ['Lagos', 'Nigeria'],
  'Africa/Accra': ['Accra', 'Ghana'], 'Africa/Nairobi': ['Nairobi', 'Kenya'],
  'Africa/Johannesburg': ['Johannesburg', 'South Africa'], 'Africa/Casablanca': ['Casablanca', 'Morocco'],
  'Africa/Tunis': ['Tunis', 'Tunisia'], 'Africa/Algiers': ['Algiers', 'Algeria'],
  'America/New_York': ['New York', 'United States'], 'America/Chicago': ['Chicago', 'United States'],
  'America/Denver': ['Denver', 'United States'], 'America/Los_Angeles': ['Los Angeles', 'United States'],
  'America/Toronto': ['Toronto', 'Canada'], 'America/Vancouver': ['Vancouver', 'Canada'],
  'America/Mexico_City': ['Mexico City', 'Mexico'], 'America/Sao_Paulo': ['São Paulo', 'Brazil'],
  'America/Bogota': ['Bogotá', 'Colombia'], 'America/Lima': ['Lima', 'Peru'],
  'America/Santiago': ['Santiago', 'Chile'], 'America/Buenos_Aires': ['Buenos Aires', 'Argentina'],
  'Asia/Singapore': ['Singapore', 'Singapore'], 'Asia/Kuala_Lumpur': ['Kuala Lumpur', 'Malaysia'],
  'Asia/Manila': ['Manila', 'Philippines'], 'Asia/Jakarta': ['Jakarta', 'Indonesia'],
  'Asia/Bangkok': ['Bangkok', 'Thailand'], 'Asia/Ho_Chi_Minh': ['Ho Chi Minh City', 'Vietnam'],
  'Asia/Hong_Kong': ['Hong Kong', 'China'], 'Asia/Shanghai': ['Shanghai', 'China'],
  'Asia/Tokyo': ['Tokyo', 'Japan'], 'Asia/Seoul': ['Seoul', 'South Korea'],
  'Asia/Taipei': ['Taipei', 'Taiwan'], 'Australia/Sydney': ['Sydney', 'Australia'],
  'Australia/Melbourne': ['Melbourne', 'Australia'], 'Pacific/Auckland': ['Auckland', 'New Zealand'], 'America/Guayaquil': ['Guayaquil', 'Ecuador'], 'America/Indianapolis': ['Indianapolis', 'United States'],
  'Africa/Abidjan': ['Abidjan', 'Côte d’Ivoire'], 'Africa/Addis_Ababa': ['Addis Ababa', 'Ethiopia'],
  'Africa/Asmera': ['Asmara', 'Eritrea'], 'Africa/Bamako': ['Bamako', 'Mali'],
  'Africa/Bangui': ['Bangui', 'Central African Republic'], 'Africa/Banjul': ['Banjul', 'Gambia'],
  'Africa/Bissau': ['Bissau', 'Guinea-Bissau'], 'Africa/Blantyre': ['Blantyre', 'Malawi'],
  'Africa/Brazzaville': ['Brazzaville', 'Congo'], 'Africa/Bujumbura': ['Bujumbura', 'Burundi'],
  'Africa/Ceuta': ['Ceuta', 'Spain'], 'Africa/Conakry': ['Conakry', 'Guinea'],
  'Africa/Dakar': ['Dakar', 'Senegal'], 'Africa/Dar_es_Salaam': ['Dar es Salaam', 'Tanzania'],
  'Africa/Djibouti': ['Djibouti', 'Djibouti'], 'Africa/Douala': ['Douala', 'Cameroon'],
  'Africa/El_Aaiun': ['El Aaiun', 'Western Sahara'], 'Africa/Freetown': ['Freetown', 'Sierra Leone'],
  'Africa/Gaborone': ['Gaborone', 'Botswana'], 'Africa/Harare': ['Harare', 'Zimbabwe'],
  'Africa/Juba': ['Juba', 'South Sudan'], 'Africa/Kampala': ['Kampala', 'Uganda'],
  'Africa/Khartoum': ['Khartoum', 'Sudan'], 'Africa/Kigali': ['Kigali', 'Rwanda'],
  'Africa/Kinshasa': ['Kinshasa', 'DR Congo'], 'Africa/Libreville': ['Libreville', 'Gabon'],
  'Africa/Lome': ['Lomé', 'Togo'], 'Africa/Luanda': ['Luanda', 'Angola'],
  'Africa/Lubumbashi': ['Lubumbashi', 'DR Congo'], 'Africa/Lusaka': ['Lusaka', 'Zambia'],
  'Africa/Malabo': ['Malabo', 'Equatorial Guinea'], 'Africa/Maputo': ['Maputo', 'Mozambique'],
  'Africa/Maseru': ['Maseru', 'Lesotho'], 'Africa/Mbabane': ['Mbabane', 'Eswatini'],
  'Africa/Mogadishu': ['Mogadishu', 'Somalia'], 'Africa/Monrovia': ['Monrovia', 'Liberia'],
  'Africa/Ndjamena': ['N’Djamena', 'Chad'], 'Africa/Niamey': ['Niamey', 'Niger'],
  'Africa/Nouakchott': ['Nouakchott', 'Mauritania'], 'Africa/Ouagadougou': ['Ouagadougou', 'Burkina Faso'],
  'Africa/Porto-Novo': ['Porto-Novo', 'Benin'], 'Africa/Sao_Tome': ['São Tomé', 'São Tomé and Príncipe'],
  'Africa/Tripoli': ['Tripoli', 'Libya'], 'Africa/Windhoek': ['Windhoek', 'Namibia'],
  'America/Adak': ['Adak', 'United States'], 'America/Anchorage': ['Anchorage', 'United States'],
  'America/Anguilla': ['The Valley', 'Anguilla'], 'America/Antigua': ['St. John’s', 'Antigua and Barbuda'],
  'America/Araguaina': ['Araguaína', 'Brazil'], 'America/Argentina/La_Rioja': ['La Rioja', 'Argentina'],
  'America/Argentina/Rio_Gallegos': ['Río Gallegos', 'Argentina'], 'America/Argentina/Salta': ['Salta', 'Argentina'],
  'America/Argentina/San_Juan': ['San Juan', 'Argentina'], 'America/Argentina/San_Luis': ['San Luis', 'Argentina'],
  'America/Argentina/Tucuman': ['Tucumán', 'Argentina'], 'America/Argentina/Ushuaia': ['Ushuaia', 'Argentina'],
  'America/Aruba': ['Oranjestad', 'Aruba'], 'America/Asuncion': ['Asunción', 'Paraguay'],
  'America/Bahia': ['Salvador', 'Brazil'], 'America/Bahia_Banderas': ['Bahía de Banderas', 'Mexico'],
  'America/Barbados': ['Bridgetown', 'Barbados'], 'America/Belem': ['Belém', 'Brazil'],
  'America/Belize': ['Belize City', 'Belize'], 'America/Blanc-Sablon': ['Blanc-Sablon', 'Canada'],
  'America/Boa_Vista': ['Boa Vista', 'Brazil'], 'America/Boise': ['Boise', 'United States'],
  'America/Cambridge_Bay': ['Cambridge Bay', 'Canada'], 'America/Campo_Grande': ['Campo Grande', 'Brazil'],
  'America/Cancun': ['Cancún', 'Mexico'], 'America/Caracas': ['Caracas', 'Venezuela'],
  'America/Catamarca': ['Catamarca', 'Argentina'], 'America/Cayenne': ['Cayenne', 'French Guiana'],
  'America/Cayman': ['George Town', 'Cayman Islands'], 'America/Chihuahua': ['Chihuahua', 'Mexico'],
  'America/Ciudad_Juarez': ['Ciudad Juárez', 'Mexico'], 'America/Coral_Harbour': ['Coral Harbour', 'Canada'],
  'America/Cordoba': ['Córdoba', 'Argentina'], 'America/Costa_Rica': ['San José', 'Costa Rica'],
  'America/Coyhaique': ['Coyhaique', 'Chile'], 'America/Creston': ['Creston', 'Canada'],
  'America/Cuiaba': ['Cuiabá', 'Brazil'], 'America/Curacao': ['Willemstad', 'Curaçao'],
  'America/Danmarkshavn': ['Danmarkshavn', 'Greenland'], 'America/Dawson': ['Dawson City', 'Canada'],
  'America/Dawson_Creek': ['Dawson Creek', 'Canada'], 'America/Detroit': ['Detroit', 'United States'],
  'America/Dominica': ['Roseau', 'Dominica'], 'America/Edmonton': ['Edmonton', 'Canada'],
  'America/Eirunepe': ['Eirunepé', 'Brazil'], 'America/El_Salvador': ['San Salvador', 'El Salvador'],
  'America/Fort_Nelson': ['Fort Nelson', 'Canada'], 'America/Fortaleza': ['Fortaleza', 'Brazil'],
  'America/Glace_Bay': ['Glace Bay', 'Canada'], 'America/Godthab': ['Nuuk', 'Greenland'],
  'America/Goose_Bay': ['Goose Bay', 'Canada'], 'America/Grand_Turk': ['Grand Turk', 'Turks and Caicos Islands'],
  'America/Grenada': ['St. George’s', 'Grenada'], 'America/Guadeloupe': ['Basse-Terre', 'Guadeloupe'],
  'America/Guatemala': ['Guatemala City', 'Guatemala'], 'America/Guyana': ['Georgetown', 'Guyana'],
  'America/Halifax': ['Halifax', 'Canada'], 'America/Havana': ['Havana', 'Cuba'],
  'America/Hermosillo': ['Hermosillo', 'Mexico'], 'America/Indiana/Indianapolis': ['Indianapolis', 'United States'],
  'America/Indiana/Knox': ['Knox', 'United States'], 'America/Indiana/Marengo': ['Marengo', 'United States'],
  'America/Indiana/Petersburg': ['Petersburg', 'United States'], 'America/Indiana/Tell_City': ['Tell City', 'United States'],
  'America/Indiana/Vevay': ['Vevay', 'United States'], 'America/Indiana/Vincennes': ['Vincennes', 'United States'],
  'America/Indiana/Winamac': ['Winamac', 'United States'], 'America/Inuvik': ['Inuvik', 'Canada'],
  'America/Iqaluit': ['Iqaluit', 'Canada'], 'America/Jamaica': ['Kingston', 'Jamaica'],
  'America/Jujuy': ['Jujuy', 'Argentina'], 'America/Juneau': ['Juneau', 'United States'],
  'America/Kentucky/Louisville': ['Louisville', 'United States'], 'America/Kentucky/Monticello': ['Monticello', 'United States'],
  'America/Kralendijk': ['Kralendijk', 'Bonaire'], 'America/La_Paz': ['La Paz', 'Bolivia'],
  'America/Louisville': ['Louisville', 'United States'], 'America/Lower_Princes': ['Lower Prince’s Quarter', 'Sint Maarten'],
  'America/Maceio': ['Maceió', 'Brazil'], 'America/Managua': ['Managua', 'Nicaragua'],
  'America/Manaus': ['Manaus', 'Brazil'], 'America/Marigot': ['Marigot', 'Saint Martin'],
  'America/Martinique': ['Fort-de-France', 'Martinique'], 'America/Matamoros': ['Matamoros', 'Mexico'],
  'America/Mazatlan': ['Mazatlán', 'Mexico'], 'America/Mendoza': ['Mendoza', 'Argentina'],
  'America/Menominee': ['Menominee', 'United States'], 'America/Merida': ['Mérida', 'Mexico'],
  'America/Metlakatla': ['Metlakatla', 'United States'], 'America/Miquelon': ['Miquelon', 'Saint Pierre and Miquelon'],
  'America/Moncton': ['Moncton', 'Canada'], 'America/Monterrey': ['Monterrey', 'Mexico'],
  'America/Montevideo': ['Montevideo', 'Uruguay'], 'America/Montserrat': ['Brades', 'Montserrat'],
  'America/Nassau': ['Nassau', 'Bahamas'], 'America/Nome': ['Nome', 'United States'],
  'America/Noronha': ['Fernando de Noronha', 'Brazil'], 'America/North_Dakota/Beulah': ['Beulah', 'United States'],
  'America/North_Dakota/Center': ['Center', 'United States'], 'America/North_Dakota/New_Salem': ['New Salem', 'United States'],
  'America/Ojinaga': ['Ojinaga', 'Mexico'], 'America/Panama': ['Panama City', 'Panama'],
  'America/Paramaribo': ['Paramaribo', 'Suriname'], 'America/Phoenix': ['Phoenix', 'United States'],
  'America/Port-au-Prince': ['Port-au-Prince', 'Haiti'], 'America/Port_of_Spain': ['Port of Spain', 'Trinidad and Tobago'],
  'America/Porto_Velho': ['Porto Velho', 'Brazil'], 'America/Puerto_Rico': ['San Juan', 'Puerto Rico'],
  'America/Punta_Arenas': ['Punta Arenas', 'Chile'], 'America/Rankin_Inlet': ['Rankin Inlet', 'Canada'],
  'America/Recife': ['Recife', 'Brazil'], 'America/Regina': ['Regina', 'Canada'],
  'America/Resolute': ['Resolute', 'Canada'], 'America/Rio_Branco': ['Rio Branco', 'Brazil'],
  'America/Santarem': ['Santarém', 'Brazil'], 'America/Santo_Domingo': ['Santo Domingo', 'Dominican Republic'],
  'America/Scoresbysund': ['Scoresbysund', 'Greenland'], 'America/Sitka': ['Sitka', 'United States'],
  'America/St_Barthelemy': ['Gustavia', 'Saint Barthélemy'], 'America/St_Johns': ['St. John’s', 'Canada'],
  'America/St_Kitts': ['Basseterre', 'Saint Kitts and Nevis'], 'America/St_Lucia': ['Castries', 'Saint Lucia'],
  'America/St_Thomas': ['Charlotte Amalie', 'U.S. Virgin Islands'], 'America/St_Vincent': ['Kingstown', 'Saint Vincent and the Grenadines'],
  'America/Swift_Current': ['Swift Current', 'Canada'], 'America/Tegucigalpa': ['Tegucigalpa', 'Honduras'],
  'America/Thule': ['Thule', 'Greenland'], 'America/Tijuana': ['Tijuana', 'Mexico'],
  'America/Tortola': ['Road Town', 'British Virgin Islands'], 'America/Whitehorse': ['Whitehorse', 'Canada'],
  'America/Winnipeg': ['Winnipeg', 'Canada'], 'America/Yakutat': ['Yakutat', 'United States'],
  'Antarctica/Casey': ['Casey', 'Antarctica'], 'Antarctica/Davis': ['Davis', 'Antarctica'],
  'Antarctica/DumontDUrville': ['Dumont d’Urville', 'Antarctica'], 'Antarctica/Macquarie': ['Macquarie Island', 'Antarctica'],
  'Antarctica/Mawson': ['Mawson', 'Antarctica'], 'Antarctica/McMurdo': ['McMurdo', 'Antarctica'],
  'Antarctica/Palmer': ['Palmer', 'Antarctica'], 'Antarctica/Rothera': ['Rothera', 'Antarctica'],
  'Antarctica/Syowa': ['Syowa', 'Antarctica'], 'Antarctica/Troll': ['Troll', 'Antarctica'],
  'Antarctica/Vostok': ['Vostok', 'Antarctica'], 'Arctic/Longyearbyen': ['Longyearbyen', 'Svalbard'],
  'Asia/Aden': ['Aden', 'Yemen'], 'Asia/Almaty': ['Almaty', 'Kazakhstan'],
  'Asia/Anadyr': ['Anadyr', 'Russia'], 'Asia/Aqtau': ['Aktau', 'Kazakhstan'],
  'Asia/Aqtobe': ['Aktobe', 'Kazakhstan'], 'Asia/Ashgabat': ['Ashgabat', 'Turkmenistan'],
  'Asia/Atyrau': ['Atyrau', 'Kazakhstan'], 'Asia/Barnaul': ['Barnaul', 'Russia'],
  'Asia/Bishkek': ['Bishkek', 'Kyrgyzstan'], 'Asia/Brunei': ['Bandar Seri Begawan', 'Brunei'],
  'Asia/Calcutta': ['Kolkata', 'India'], 'Asia/Chita': ['Chita', 'Russia'],
  'Asia/Dili': ['Dili', 'Timor-Leste'], 'Asia/Dushanbe': ['Dushanbe', 'Tajikistan'],
  'Asia/Famagusta': ['Famagusta', 'Cyprus'], 'Asia/Gaza': ['Gaza', 'Palestine'],
  'Asia/Hebron': ['Hebron', 'Palestine'], 'Asia/Hovd': ['Khovd', 'Mongolia'],
  'Asia/Irkutsk': ['Irkutsk', 'Russia'], 'Asia/Jayapura': ['Jayapura', 'Indonesia'],
  'Asia/Kabul': ['Kabul', 'Afghanistan'], 'Asia/Kamchatka': ['Petropavlovsk-Kamchatsky', 'Russia'],
  'Asia/Katmandu': ['Kathmandu', 'Nepal'], 'Asia/Khandyga': ['Khandyga', 'Russia'],
  'Asia/Krasnoyarsk': ['Krasnoyarsk', 'Russia'], 'Asia/Kuching': ['Kuching', 'Malaysia'],
  'Asia/Macau': ['Macau', 'Macao'], 'Asia/Magadan': ['Magadan', 'Russia'],
  'Asia/Makassar': ['Makassar', 'Indonesia'], 'Asia/Nicosia': ['Nicosia', 'Cyprus'],
  'Asia/Novokuznetsk': ['Novokuznetsk', 'Russia'], 'Asia/Novosibirsk': ['Novosibirsk', 'Russia'],
  'Asia/Omsk': ['Omsk', 'Russia'], 'Asia/Oral': ['Oral', 'Kazakhstan'],
  'Asia/Phnom_Penh': ['Phnom Penh', 'Cambodia'], 'Asia/Pontianak': ['Pontianak', 'Indonesia'],
  'Asia/Pyongyang': ['Pyongyang', 'North Korea'], 'Asia/Qostanay': ['Kostanay', 'Kazakhstan'],
  'Asia/Qyzylorda': ['Kyzylorda', 'Kazakhstan'], 'Asia/Rangoon': ['Yangon', 'Myanmar'],
  'Asia/Saigon': ['Ho Chi Minh City', 'Vietnam'], 'Asia/Sakhalin': ['Yuzhno-Sakhalinsk', 'Russia'],
  'Asia/Samarkand': ['Samarkand', 'Uzbekistan'], 'Asia/Srednekolymsk': ['Srednekolymsk', 'Russia'],
  'Asia/Thimphu': ['Thimphu', 'Bhutan'], 'Asia/Tomsk': ['Tomsk', 'Russia'],
  'Asia/Ulaanbaatar': ['Ulaanbaatar', 'Mongolia'], 'Asia/Urumqi': ['Ürümqi', 'China'],
  'Asia/Ust-Nera': ['Ust-Nera', 'Russia'], 'Asia/Vientiane': ['Vientiane', 'Laos'],
  'Asia/Vladivostok': ['Vladivostok', 'Russia'], 'Asia/Yakutsk': ['Yakutsk', 'Russia'],
  'Asia/Yekaterinburg': ['Yekaterinburg', 'Russia'], 'Asia/Yerevan': ['Yerevan', 'Armenia'],
  'Atlantic/Azores': ['Ponta Delgada', 'Portugal'], 'Atlantic/Bermuda': ['Hamilton', 'Bermuda'],
  'Atlantic/Canary': ['Las Palmas', 'Spain'], 'Atlantic/Cape_Verde': ['Praia', 'Cabo Verde'],
  'Atlantic/Faeroe': ['Tórshavn', 'Faroe Islands'], 'Atlantic/Madeira': ['Funchal', 'Portugal'],
  'Atlantic/Reykjavik': ['Reykjavik', 'Iceland'], 'Atlantic/South_Georgia': ['Grytviken', 'South Georgia'],
  'Atlantic/St_Helena': ['Jamestown', 'Saint Helena'], 'Atlantic/Stanley': ['Stanley', 'Falkland Islands'],
  'Australia/Adelaide': ['Adelaide', 'Australia'], 'Australia/Brisbane': ['Brisbane', 'Australia'],
  'Australia/Broken_Hill': ['Broken Hill', 'Australia'], 'Australia/Darwin': ['Darwin', 'Australia'],
  'Australia/Eucla': ['Eucla', 'Australia'], 'Australia/Hobart': ['Hobart', 'Australia'],
  'Australia/Lindeman': ['Lindeman Island', 'Australia'], 'Australia/Lord_Howe': ['Lord Howe Island', 'Australia'],
  'Australia/Perth': ['Perth', 'Australia'], 'Europe/Andorra': ['Andorra la Vella', 'Andorra'],
  'Europe/Astrakhan': ['Astrakhan', 'Russia'], 'Europe/Belgrade': ['Belgrade', 'Serbia'],
  'Europe/Bratislava': ['Bratislava', 'Slovakia'], 'Europe/Bucharest': ['Bucharest', 'Romania'],
  'Europe/Budapest': ['Budapest', 'Hungary'], 'Europe/Busingen': ['Büsingen', 'Germany'],
  'Europe/Chisinau': ['Chișinău', 'Moldova'], 'Europe/Copenhagen': ['Copenhagen', 'Denmark'],
  'Europe/Gibraltar': ['Gibraltar', 'Gibraltar'], 'Europe/Guernsey': ['St. Peter Port', 'Guernsey'],
  'Europe/Helsinki': ['Helsinki', 'Finland'], 'Europe/Isle_of_Man': ['Douglas', 'Isle of Man'],
  'Europe/Istanbul': ['Istanbul', 'Turkey'], 'Europe/Jersey': ['St. Helier', 'Jersey'],
  'Europe/Kaliningrad': ['Kaliningrad', 'Russia'], 'Europe/Kiev': ['Kyiv', 'Ukraine'],
  'Europe/Kirov': ['Kirov', 'Russia'], 'Europe/Lisbon': ['Lisbon', 'Portugal'],
  'Europe/Ljubljana': ['Ljubljana', 'Slovenia'], 'Europe/Luxembourg': ['Luxembourg', 'Luxembourg'],
  'Europe/Malta': ['Valletta', 'Malta'], 'Europe/Mariehamn': ['Mariehamn', 'Åland Islands'],
  'Europe/Minsk': ['Minsk', 'Belarus'], 'Europe/Monaco': ['Monaco', 'Monaco'],
  'Europe/Oslo': ['Oslo', 'Norway'], 'Europe/Podgorica': ['Podgorica', 'Montenegro'],
  'Europe/Prague': ['Prague', 'Czechia'], 'Europe/Riga': ['Riga', 'Latvia'],
  'Europe/Samara': ['Samara', 'Russia'], 'Europe/San_Marino': ['San Marino', 'San Marino'],
  'Europe/Sarajevo': ['Sarajevo', 'Bosnia and Herzegovina'], 'Europe/Saratov': ['Saratov', 'Russia'],
  'Europe/Simferopol': ['Simferopol', 'Ukraine'], 'Europe/Skopje': ['Skopje', 'North Macedonia'],
  'Europe/Sofia': ['Sofia', 'Bulgaria'], 'Europe/Tallinn': ['Tallinn', 'Estonia'],
  'Europe/Tirane': ['Tirana', 'Albania'], 'Europe/Ulyanovsk': ['Ulyanovsk', 'Russia'],
  'Europe/Vaduz': ['Vaduz', 'Liechtenstein'], 'Europe/Vatican': ['Vatican City', 'Vatican City'],
  'Europe/Vilnius': ['Vilnius', 'Lithuania'], 'Europe/Volgograd': ['Volgograd', 'Russia'],
  'Europe/Zagreb': ['Zagreb', 'Croatia'], 'Europe/Zurich': ['Zurich', 'Switzerland'],
  'Indian/Antananarivo': ['Antananarivo', 'Madagascar'], 'Indian/Chagos': ['Diego Garcia', 'British Indian Ocean Territory'],
  'Indian/Christmas': ['Flying Fish Cove', 'Christmas Island'], 'Indian/Cocos': ['West Island', 'Cocos Islands'],
  'Indian/Comoro': ['Moroni', 'Comoros'], 'Indian/Kerguelen': ['Port-aux-Français', 'French Southern Territories'],
  'Indian/Mahe': ['Victoria', 'Seychelles'], 'Indian/Maldives': ['Malé', 'Maldives'],
  'Indian/Mauritius': ['Port Louis', 'Mauritius'], 'Indian/Mayotte': ['Mamoudzou', 'Mayotte'],
  'Indian/Reunion': ['Saint-Denis', 'Réunion'], 'Pacific/Apia': ['Apia', 'Samoa'],
  'Pacific/Bougainville': ['Buka', 'Papua New Guinea'], 'Pacific/Chatham': ['Chatham Islands', 'New Zealand'],
  'Pacific/Easter': ['Hanga Roa', 'Chile'], 'Pacific/Efate': ['Port Vila', 'Vanuatu'],
  'Pacific/Enderbury': ['Enderbury', 'Kiribati'], 'Pacific/Fakaofo': ['Fakaofo', 'Tokelau'],
  'Pacific/Fiji': ['Suva', 'Fiji'], 'Pacific/Funafuti': ['Funafuti', 'Tuvalu'],
  'Pacific/Galapagos': ['Puerto Ayora', 'Ecuador'], 'Pacific/Gambier': ['Rikitea', 'French Polynesia'],
  'Pacific/Guadalcanal': ['Honiara', 'Solomon Islands'], 'Pacific/Guam': ['Hagåtña', 'Guam'],
  'Pacific/Honolulu': ['Honolulu', 'United States'], 'Pacific/Kiritimati': ['Kiritimati', 'Kiribati'],
  'Pacific/Kosrae': ['Tofol', 'Micronesia'], 'Pacific/Kwajalein': ['Kwajalein', 'Marshall Islands'],
  'Pacific/Majuro': ['Majuro', 'Marshall Islands'], 'Pacific/Marquesas': ['Taiohae', 'French Polynesia'],
  'Pacific/Midway': ['Midway', 'United States Minor Outlying Islands'], 'Pacific/Nauru': ['Yaren', 'Nauru'],
  'Pacific/Niue': ['Alofi', 'Niue'], 'Pacific/Norfolk': ['Kingston', 'Norfolk Island'],
  'Pacific/Noumea': ['Nouméa', 'New Caledonia'], 'Pacific/Pago_Pago': ['Pago Pago', 'American Samoa'],
  'Pacific/Palau': ['Ngerulmud', 'Palau'], 'Pacific/Pitcairn': ['Adamstown', 'Pitcairn Islands'],
  'Pacific/Ponape': ['Kolonia', 'Micronesia'], 'Pacific/Port_Moresby': ['Port Moresby', 'Papua New Guinea'],
  'Pacific/Rarotonga': ['Avarua', 'Cook Islands'], 'Pacific/Saipan': ['Saipan', 'Northern Mariana Islands'],
  'Pacific/Tahiti': ['Papeete', 'French Polynesia'], 'Pacific/Tarawa': ['Tarawa', 'Kiribati'],
  'Pacific/Tongatapu': ['Nuku’alofa', 'Tonga'], 'Pacific/Truk': ['Weno', 'Micronesia'],
  'Pacific/Wake': ['Wake Island', 'United States Minor Outlying Islands'], 'Pacific/Wallis': ['Mata-Utu', 'Wallis and Futuna'],
};
/* Country flags for the live counter — generic and worldwide. Any country
   name maps to its ISO code and then to a flag emoji, so a visitor from ANY
   country in the world is shown the same way; no country is ever picked,
   pre-selected or hardcoded. Unknown names get no flag (''), never a fake. */
const COUNTRY_ISO = {
  'Afghanistan': 'AF', 'Albania': 'AL', 'Algeria': 'DZ', 'Andorra': 'AD',
  'Angola': 'AO', 'Anguilla': 'AI', 'Antarctica': 'AQ', 'Antigua and Barbuda': 'AG',
  'Argentina': 'AR', 'Armenia': 'AM', 'Aruba': 'AW', 'Australia': 'AU',
  'Austria': 'AT', 'Azerbaijan': 'AZ', 'Bahamas': 'BS', 'Bahrain': 'BH',
  'Bangladesh': 'BD', 'Barbados': 'BB', 'Belarus': 'BY', 'Belgium': 'BE',
  'Belize': 'BZ', 'Benin': 'BJ', 'Bermuda': 'BM', 'Bhutan': 'BT',
  'Bolivia': 'BO', 'Bonaire': 'BQ', 'Bosnia and Herzegovina': 'BA', 'Botswana': 'BW',
  'Brazil': 'BR', 'British Indian Ocean Territory': 'IO', 'British Virgin Islands': 'VG', 'Brunei': 'BN',
  'Bulgaria': 'BG', 'Burkina Faso': 'BF', 'Burundi': 'BI', 'Cabo Verde': 'CV',
  'Cambodia': 'KH', 'Cameroon': 'CM', 'Canada': 'CA', 'Cayman Islands': 'KY',
  'Central African Republic': 'CF', 'Chad': 'TD', 'Chile': 'CL', 'China': 'CN',
  'Christmas Island': 'CX', 'Cocos Islands': 'CC', 'Colombia': 'CO', 'Comoros': 'KM',
  'Congo': 'CG', 'Cook Islands': 'CK', 'Costa Rica': 'CR', 'Croatia': 'HR',
  'Cuba': 'CU', 'Curaçao': 'CW', 'Cyprus': 'CY', 'Czechia': 'CZ',
  'DR Congo': 'CD', 'Denmark': 'DK', 'Djibouti': 'DJ', 'Dominica': 'DM',
  'Dominican Republic': 'DO', 'Ecuador': 'EC', 'Egypt': 'EG', 'El Salvador': 'SV',
  'Equatorial Guinea': 'GQ', 'Eritrea': 'ER', 'Estonia': 'EE', 'Eswatini': 'SZ',
  'Ethiopia': 'ET', 'Falkland Islands': 'FK', 'Faroe Islands': 'FO', 'Fiji': 'FJ',
  'Finland': 'FI', 'France': 'FR', 'French Guiana': 'GF', 'French Polynesia': 'PF',
  'French Southern Territories': 'TF', 'Gabon': 'GA', 'Gambia': 'GM', 'Georgia': 'GE',
  'Germany': 'DE', 'Ghana': 'GH', 'Gibraltar': 'GI', 'Greece': 'GR',
  'Greenland': 'GL', 'Grenada': 'GD', 'Guadeloupe': 'GP', 'Guam': 'GU',
  'Guatemala': 'GT', 'Guernsey': 'GG', 'Guinea': 'GN', 'Guinea-Bissau': 'GW',
  'Guyana': 'GY', 'Haiti': 'HT', 'Honduras': 'HN', 'Hong Kong': 'HK',
  'Hungary': 'HU', 'Iceland': 'IS', 'India': 'IN', 'Indonesia': 'ID',
  'Iran': 'IR', 'Iraq': 'IQ', 'Ireland': 'IE', 'Isle of Man': 'IM',
  'Israel': 'IL', 'Italy': 'IT', 'Jamaica': 'JM', 'Japan': 'JP',
  'Jersey': 'JE', 'Jordan': 'JO', 'Kazakhstan': 'KZ', 'Kenya': 'KE',
  'Kiribati': 'KI', 'Kuwait': 'KW', 'Kyrgyzstan': 'KG', 'Laos': 'LA',
  'Latvia': 'LV', 'Lebanon': 'LB', 'Lesotho': 'LS', 'Liberia': 'LR',
  'Libya': 'LY', 'Liechtenstein': 'LI', 'Lithuania': 'LT', 'Luxembourg': 'LU',
  'Macao': 'MO', 'Madagascar': 'MG', 'Malawi': 'MW', 'Malaysia': 'MY',
  'Maldives': 'MV', 'Mali': 'ML', 'Malta': 'MT', 'Marshall Islands': 'MH',
  'Martinique': 'MQ', 'Mauritania': 'MR', 'Mauritius': 'MU', 'Mayotte': 'YT',
  'Mexico': 'MX', 'Micronesia': 'FM', 'Moldova': 'MD', 'Monaco': 'MC',
  'Mongolia': 'MN', 'Montenegro': 'ME', 'Montserrat': 'MS', 'Morocco': 'MA',
  'Mozambique': 'MZ', 'Myanmar': 'MM', 'Namibia': 'NA', 'Nauru': 'NR',
  'Nepal': 'NP', 'Netherlands': 'NL', 'New Caledonia': 'NC', 'New Zealand': 'NZ',
  'Nicaragua': 'NI', 'Niger': 'NE', 'Nigeria': 'NG', 'Niue': 'NU',
  'Norfolk Island': 'NF', 'North Korea': 'KP', 'North Macedonia': 'MK', 'Northern Mariana Islands': 'MP',
  'Norway': 'NO', 'Oman': 'OM', 'Pakistan': 'PK', 'Palau': 'PW',
  'Palestine': 'PS', 'Panama': 'PA', 'Papua New Guinea': 'PG', 'Paraguay': 'PY',
  'Peru': 'PE', 'Philippines': 'PH', 'Pitcairn Islands': 'PN', 'Poland': 'PL',
  'Portugal': 'PT', 'Puerto Rico': 'PR', 'Qatar': 'QA', 'Réunion': 'RE',
  'Romania': 'RO', 'Russia': 'RU', 'Rwanda': 'RW', 'Saint Barthélemy': 'BL',
  'Saint Helena': 'SH', 'Saint Kitts and Nevis': 'KN', 'Saint Lucia': 'LC', 'Saint Martin': 'MF',
  'Saint Pierre and Miquelon': 'PM', 'Saint Vincent and the Grenadines': 'VC', 'Samoa': 'WS', 'San Marino': 'SM',
  'São Tomé and Príncipe': 'ST', 'Saudi Arabia': 'SA', 'Senegal': 'SN', 'Serbia': 'RS',
  'Seychelles': 'SC', 'Sierra Leone': 'SL', 'Singapore': 'SG', 'Sint Maarten': 'SX',
  'Slovakia': 'SK', 'Slovenia': 'SI', 'Solomon Islands': 'SB', 'Somalia': 'SO',
  'South Africa': 'ZA', 'South Georgia': 'GS', 'South Korea': 'KR', 'South Sudan': 'SS',
  'Spain': 'ES', 'Sri Lanka': 'LK', 'Sudan': 'SD', 'Suriname': 'SR',
  'Svalbard': 'SJ', 'Sweden': 'SE', 'Switzerland': 'CH', 'Syria': 'SY',
  'Taiwan': 'TW', 'Tajikistan': 'TJ', 'Tanzania': 'TZ', 'Thailand': 'TH',
  'Timor-Leste': 'TL', 'Togo': 'TG', 'Tokelau': 'TK', 'Tonga': 'TO',
  'Trinidad and Tobago': 'TT', 'Tunisia': 'TN', 'Turkey': 'TR', 'Turkmenistan': 'TM',
  'Turks and Caicos Islands': 'TC', 'Tuvalu': 'TV', 'U.S. Virgin Islands': 'VI', 'Uganda': 'UG',
  'Ukraine': 'UA', 'United Arab Emirates': 'AE', 'United Kingdom': 'GB', 'United States': 'US',
  'United States Minor Outlying Islands': 'UM', 'Uruguay': 'UY', 'Uzbekistan': 'UZ', 'Vanuatu': 'VU',
  'Vatican City': 'VA', 'Venezuela': 'VE', 'Vietnam': 'VN', 'Wallis and Futuna': 'WF',
  'Western Sahara': 'EH', 'Yemen': 'YE', 'Zambia': 'ZM', 'Zimbabwe': 'ZW',
  'Åland Islands': 'AX',
};
const COUNTRY_ALIAS = {
  'usa': 'United States', 'us': 'United States', 'america': 'United States',
  'uk': 'United Kingdom', 'england': 'United Kingdom', 'scotland': 'United Kingdom',
  'wales': 'United Kingdom', 'uae': 'United Arab Emirates', 'emirates': 'United Arab Emirates',
  'ivory coast': 'Côte d’Ivoire', 'cote d’ivoire': 'Côte d’Ivoire', 'congo-brazzaville': 'Congo',
  'congo-kinshasa': 'DR Congo', 's. korea': 'South Korea', 's. africa': 'South Africa',
  'n. zealand': 'New Zealand', 'bombay': 'India', 'madras': 'India',
  'calcutta': 'India', 'katmandu': 'Nepal', 'rangoon': 'Myanmar',
  'saigon': 'Vietnam', 'kiev': 'Ukraine', 'cape verde': 'Cabo Verde',
  'east timor': 'Timor-Leste', 'swaziland': 'Eswatini', 'macau': 'Macao',
  'hong kong': 'Hong Kong', 'bolivia': 'Bolivia',
};
const ISO_BY_NAME = {};
for (const [name, iso] of Object.entries(COUNTRY_ISO)) ISO_BY_NAME[name.toLowerCase().replace(/[\u2019\u2018]/g, "'")] = iso;
for (const [alias, name] of Object.entries(COUNTRY_ALIAS)) ISO_BY_NAME[alias.toLowerCase()] = COUNTRY_ISO[name] || '';
function flagForCountry(name) {
  if (!name) return '';
  const iso = ISO_BY_NAME[String(name).trim().toLowerCase().replace(/[\u2019\u2018]/g, "'")] || '';
  if (!iso) return '';
  return String.fromCodePoint(...[...iso].map(ch => 0x1F1E6 + ch.charCodeAt(0) - 65));
}
/* Country ISO code for a country name (handles 'UAE', 'United Arab Emirates',
   'USA', 'United States', etc. via the alias table). */
function isoForCountry(name){
  if (!name) return '';
  return ISO_BY_NAME[String(name).trim().toLowerCase().replace(/[\u2019\u2018]/g, "'")] || '';
}
/* Country ISO code for a browser timezone (via the TZ_CITY table). */
function isoForTimezone(tz){
  const hit = TZ_CITY[String(tz || '')];
  return hit ? isoForCountry(hit[1]) : '';
}
function tzParts(tz, country) {
  const hit = TZ_CITY[String(tz || '')];
  if (hit) return { city: hit[0], country: hit[1] };
  if (country) return { city: '', country: String(country) };
  const parts = String(tz || '').split('/');
  if (parts.length > 1) return { city: parts[parts.length - 1].replace(/_/g, ' '), country: '' };
  if (tz) return { city: String(tz), country: '' };
  return { city: '', country: '' };
}
const liveSessions = new Map(); // vid -> { tz, country, lastSeen } (in-memory only, pruned after 2 min)
function pruneLive() {
  const t = nowMs();
  for (const [k, v] of liveSessions) if (t - v.lastSeen > 120000) liveSessions.delete(k);
}
route('POST', '/api/live', (req, res) => {
  const b = req.body || {};
  let vid = String(b.vid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!vid) vid = 'anon-' + String(req.socket.remoteAddress || 'x').replace(/[^0-9a-fA-F.:]/g, '').slice(0, 24);
  liveSessions.set(vid, { tz: String(b.tz || '').slice(0, 64), country: String(b.country || '').slice(0, 64), lastSeen: nowMs() });
  if (req.user) { // also refresh the member's "online now" timestamp
    const users = load('users'); const u = users.find(x => x.id === req.user.id);
    if (u) { u.lastActiveAt = nowISO(); save('users'); }
  }
  pruneLive();
  sendJSON(res, 200, { ok: true, online: liveSessions.size });
});
route('GET', '/api/live-visitors', (req, res) => {
  pruneLive();
  const sessions = [...liveSessions.values()].sort((a, b) => b.lastSeen - a.lastSeen);
  const visitors = sessions.slice(0, 5).map(v => {
    const p = tzParts(v.tz, v.country);
    const label = (p.city && p.country) ? p.city + ', ' + p.country : (p.country || p.city || 'Online now');
    return { label, city: p.city, country: p.country, flag: flagForCountry(p.country) };
  }).filter(v => v.label);
  sendJSON(res, 200, { ok: true, online: liveSessions.size, visitors });
});

/* Category counts for the Browse row and Categories page (live listings only). */
route('GET', '/api/category-counts', (req, res) => {
  const live = liveListings();
  const counts = {};
  live.forEach(l => { if (l.category) counts[l.category] = (counts[l.category] || 0) + 1; });
  sendJSON(res, 200, { ok: true, counts, total: live.length });
});

/* Top 10 members by live listing count (Madeenat-style Top Ranking). */
route('GET', '/api/top-members', (req, res) => {
  const counts = {};
  liveListings().forEach(l => { if (l.authorId) counts[l.authorId] = (counts[l.authorId] || 0) + 1; });
  const users = load('users').filter(u => !u.suspendedUntil || new Date(u.suspendedUntil).getTime() <= nowMs());
  const ranked = users
    .map(u => ({ member: publicUser(u), posts: counts[u.id] || 0, deals: u.deals || 0 }))
    .sort((a, b) => (b.posts - a.posts) || (b.deals - a.deals) || (new Date(b.member.createdAt) - new Date(a.member.createdAt)))
    .slice(0, 10)
    .map((x, i) => ({ rank: i + 1, ...x.member, posts: x.posts, deals: x.deals }));
  sendJSON(res, 200, { ok: true, top: ranked });
});

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */
route('POST', '/api/auth/signup', async (req, res) => {
  const b = req.body;
  const name = esc(b.name), phone = normalizePhone(b.phone), email = esc(b.email).toLowerCase();
  const password = String(b.password || '');
  if (!name || !phone || !email || !password || password.length < 6 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return sendErr(res, 400, 'name, phone, email and password (min 6 chars) required');
  const users = load('users');
  if (email && users.some(u => u.email === email)) return sendErr(res, 400, 'email already registered');
  if (phone && users.some(u => u.phone === phone)) return sendErr(res, 400, 'phone already registered');
  const { salt, hash } = hashPassword(password);
  const user = { id: uid(), name, phone, email, businessName: esc(b.businessName || ''),
    passwordHash: hash, salt, role: 'member', plan: 'free', planExpiresAt: null,
    createdAt: nowISO(), lastActiveAt: nowISO(), phoneVerified: false,
    badges: ['New Trader'], level: 'Bronze', languages: [], hideNumber: false,
    demo: false, referralCode: '' };
  user.referralCode = referralCodeFor(user);
  users.push(user);
  // referral credit
  if (b.referralCode) {
    const ref = load('referrals');
    const inviter = users.find(u => referralCodeFor(u) === String(b.referralCode).toUpperCase());
    if (inviter) {
      ref.push({ id: uid(), inviterId: inviter.id, invitedUserId: user.id, code: String(b.referralCode).toUpperCase(),
        createdAt: nowISO(), expired: false, rewardDays: getSettings().referralRewardDays });
      save('referrals');
      const days = getSettings().referralRewardDays;
      for (const u of [inviter, user]) {
        if (u.plan === 'free') { u.plan = 'monthly'; u.planExpiresAt = new Date(nowMs() + days * 86400000).toISOString(); }
        else if (u.planExpiresAt) u.planExpiresAt = new Date(new Date(u.planExpiresAt).getTime() + days * 86400000).toISOString();
      }
      save('users');
      notify(inviter.id, 'referral', 'Referral reward', name + ' joined with your invite link — you both earned ' + days + ' free membership days.', '/account');
      // Milestone: every 5 successful invites = 1 month FREE membership for the inviter.
      const totalInvites = ref.filter(r => r.inviterId === inviter.id && !r.expired).length;
      if (totalInvites > 0 && totalInvites % 5 === 0) {
        const monthDays = 30;
        if (inviter.plan === 'free') { inviter.plan = 'monthly'; inviter.planExpiresAt = new Date(nowMs() + monthDays * 86400000).toISOString(); }
        else if (inviter.planExpiresAt) inviter.planExpiresAt = new Date(new Date(inviter.planExpiresAt).getTime() + monthDays * 86400000).toISOString();
        save('users');
        notify(inviter.id, 'referral', '🎉 1 month FREE membership!', 'You invited ' + totalInvites + ' friends — you earned 1 month FREE membership!', '/share');
      }
    }
  }
  save('users');
  logActivity('signup', user.id, 'New member signed up: ' + name, {});
  createSession(res, user);
  sendJSON(res, 201, { ok: true, user: publicUser(user) });
});
route('POST', '/api/auth/login', async (req, res) => {
  const ip = clientIp(req);
  const b = req.body;
  const login = esc(b.login || b.id || b.email || b.phone).toLowerCase();
  const users = load('users');
  const user = findUserByLogin(users, login);
  // The right password always works, even during a lockout — the lock only
  // stops guessing. A wrong password counts, and while locked returns 429.
  if (user && verifyPassword(b.password || '', user) && !isSuspended(user)) {
    loginOk('login', ip);
    user.lastActiveAt = nowISO(); save('users');
    createSession(res, user);
    return sendJSON(res, 200, { ok: true, user: publicUser(user) });
  }
  if (user && isSuspended(user) && verifyPassword(b.password || '', user)) return sendErr(res, 403, 'account suspended until ' + user.suspendedUntil);
  loginFail('login', ip);
  if (loginLocked('login', ip)) {
    const mins = Math.max(1, Math.ceil(lockRemainingMs('login', ip) / 60000));
    return sendErr(res, 429, 'too many failed attempts — try again in ' + mins + ' minute' + (mins === 1 ? '' : 's'));
  }
  return sendErr(res, 401, 'invalid login or password');
});
route('POST', '/api/auth/logout', async (req, res) => { destroySession(req, res); sendJSON(res, 200, { ok: true }); });
route('GET', '/api/auth/me', (req, res) => {
  if (!req.user) return sendJSON(res, 200, { ok: false, user: null });
  const u = publicUser(req.user);
  u.postsToday = postsUsedInWindow(req.user.id, 'day');
  u.posts30Days = postsUsedInWindow(req.user.id, '30days');
  sendJSON(res, 200, { ok: true, user: u, plan: activePlan(req.user) });
});
/* NOTE (2026-11-28): the demo-OTP routes were removed on purpose. The demo
   provider returned the reset/OTP code to whoever asked for it, so anyone
   who knew a member's phone could reset that member's password — a full
   account takeover. There is no real SMS/WhatsApp delivery, so no code is
   ever sent to the account owner. Password recovery is now admin-assisted:
   the member contacts the owner on WhatsApp and the admin resets the
   password from Admin → Members (POST /api/admin/members/:id/reset-password).
   When a real SMS/WhatsApp provider is configured, re-add code delivery
   here and never return the code in the API response. */

/* ------------------------------------------------------------------ */
/* Listings                                                            */
/* ------------------------------------------------------------------ */
route('GET', '/api/listings', (req, res) => {
  const q = req.query;
  let list = liveListings();
  if (q.board && q.board !== 'all') list = list.filter(l => l.board === q.board.toUpperCase());
  if (q.category) list = list.filter(l => l.category === q.category);
  if (q.subcategory) list = list.filter(l => l.subcategory === q.subcategory);
  if (q.brand) list = list.filter(l => l.brand === q.brand);
  if (q.grade) list = list.filter(l => l.grade === q.grade);
  if (q.quantity === '10+') list = list.filter(l => (l.quantity || 0) >= 10);
  if (q.quantity === '100+') list = list.filter(l => (l.quantity || 0) >= 100);
  if (q.country) list = list.filter(l => l.country === q.country);
  if (q.mine === '1') {
    if (!req.user) return sendErr(res, 401, 'login required');
    list = list.filter(l => l.authorId === req.user.id);
  }
  if (q.q) {
    const needle = q.q.toLowerCase();
    list = list.filter(l => [l.title, l.brand, l.model, l.specs, l.description, l.category, l.subcategory].join(' ').toLowerCase().includes(needle)
      || (req.user && l.authorPhone && l.authorPhone.includes(needle)));
    // search trend log
    const a = load('activity');
    a.unshift({ id: uid(), type: 'search', userId: req.user ? req.user.id : null, text: q.q, meta: {}, createdAt: nowISO() });
    if (a.length > 2000) a.length = 2000;
    save('activity');
  }
  if (q.sort === 'views') list.sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0));
  else if (q.sort === 'urgent') list.sort((a, b) => (b.urgentUntil ? 1 : 0) - (a.urgentUntil ? 1 : 0) || new Date(b.createdAt) - new Date(a.createdAt));
  else list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  // Strictly newest-first by default: a new post always goes on top.
  const page = parseInt(q.page || '1', 10), per = Math.min(50, parseInt(q.per || '20', 10));
  const slice = list.slice((page - 1) * per, page * per);
  sendJSON(res, 200, { ok: true, total: list.length, page, per, listings: slice.map(l => listingPublic(l, req.user, req.viewerCountryIso)) });
});
route('GET', '/api/listings/:id', (req, res, params) => {
  const l = load('listings').find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  if (l.hidden && !(req.user && (req.user.id === l.authorId || isMod(req.user)))) return sendErr(res, 404, 'listing not found');
  const viewedCookie = recordView(l, req);
  if (viewedCookie) res.setHeader('Set-Cookie', 'ls_viewed=' + viewedCookie + '; Path=/; Max-Age=86400; SameSite=Lax');
  save('listings');
  const owner = load('users').find(u => u.id === l.authorId);
  const similar = liveListings().filter(x => x.id !== l.id && (x.brand === l.brand || x.category === l.category)).slice(0, 6).map(x => listingPublic(x, req.user, req.viewerCountryIso));
  // Madeenat-style (2026-11-29): the seller's phone is hidden from everyone
  // except the listing's author and admins — buyers use the in-site Messenger.
  const showOwnerPhone = req.user && (req.user.id === l.authorId || isMod(req.user));
  sendJSON(res, 200, { ok: true, listing: listingPublic(l, req.user, req.viewerCountryIso), similar,
    owner: owner ? { id: owner.id, name: owner.name, businessName: owner.businessName, photo: owner.photo, verified: owner.verified, badges: owner.badges, level: owner.level, memberSince: owner.createdAt, responseTime: owner.responseTime, languages: owner.languages, lastActiveAt: owner.lastActiveAt, phone: showOwnerPhone ? (owner.phone || '') : '', whatsapp: showOwnerPhone ? (owner.phone || '') : '', hideNumber: !!owner.hideNumber, isPremium: activePlan(owner) !== 'free', plan: activePlan(owner) } : null });
});
route('POST', '/api/listings', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const b = req.body;
  // Accept both `photoUrls` (API) and `photos` (web form) field names.
  const photos = (Array.isArray(b.photoUrls) ? b.photoUrls : Array.isArray(b.photos) ? b.photos : []).slice(0, 10);
  if (photos.length < 1) return sendErr(res, 400, 'minimum 1 photo required');
  if (photos.length > 3) return sendErr(res, 400, 'maximum 3 photos per post');
  if (b.videoUrl && b.videoDuration && Number(b.videoDuration) > 5) return sendErr(res, 400, 'video must be 5 seconds or less');
  if (!b.title || !b.board || !['WTB', 'WTS'].includes(String(b.board).toUpperCase())) return sendErr(res, 400, 'title and board (WTB/WTS) required');
  const plan = activePlan(user);
  const s = getSettings();
  const lim = postLimits(plan, s);
  const used = postsUsedInWindow(user.id, lim.postsWindow);
  if (used >= lim.posts) return sendErr(res, 429, lim.postsWindow === 'day' ? 'daily post limit reached (' + used + '/' + lim.posts + ')' : '30-day post limit reached (' + used + '/' + lim.posts + ') — your membership allows 30 posts every 30 days');
  if (b.featured) {
    const feat24 = load('listings').filter(l => l.authorId === user.id && l.featured && nowMs() - new Date(l.createdAt).getTime() < 86400000).length;
    if (feat24 >= lim.featuredPerDay) return sendErr(res, 429, 'featured limit reached for 24h (' + feat24 + '/' + lim.featuredPerDay + ')');
  }
  const listings = load('listings');
  const dup = listings.some(l => !l.deleted && l.authorId === user.id && l.title.trim().toLowerCase() === String(b.title).trim().toLowerCase());
  const dupPhoto = photos.some(p => listings.some(l => !l.deleted && (l.photoUrls || []).includes(p) && l.authorId !== user.id));
  const now = nowMs();
  const l = { id: uid(), board: String(b.board).toUpperCase(), title: esc(b.title), category: esc(b.category || ''),
    subcategory: esc(b.subcategory || ''), brand: esc(b.brand || ''), model: esc(b.model || ''),
    specs: esc(b.specs || ''), quantity: parseInt(b.quantity || '1', 10) || 1, grade: esc(b.grade || ''),
    country: esc(b.country || ''), description: esc(b.description || ''),
    photoUrls: photos, videoUrl: b.videoUrl || null, videoThumbnail: b.videoThumbnail || null,
    videoDuration: b.videoDuration ? Number(b.videoDuration) : null,
    authorId: user.id, authorName: user.name, authorBusiness: user.businessName || '',
    authorPhone: (user.phone || ''),
    createdAt: nowISO(), expiresAt: new Date(now + POST_LIFETIME_MS).toISOString(),
    viewCount: 0, shareCount: 0, whatsappClicks: 0, likes: [], featured: !!b.featured,
    highlighted: false, urgentUntil: null, boost: null, sold: false, hidden: false,
    pinned: false, extended: false, bumped: false, scheduled: false, scheduledAt: null,
    scheduledBoost: null, qualityScore: Math.min(100, 40 + photos.length * 15 + (b.description ? 15 : 0) + (b.specs ? 10 : 0)),
    templates: b.templates || null, demo: false };
  if (b.scheduledAt && new Date(b.scheduledAt).getTime() > now) { l.scheduled = true; l.scheduledAt = new Date(b.scheduledAt).toISOString(); }
  listings.unshift(l);
  save('listings');
  const pruned = pruneOldestSampleListing();
  if (pruned) logActivity('sample_removed', user.id, 'Sample listing auto-removed: ' + pruned.title, { listingId: pruned.id });
  logActivity('post_created', user.id, 'Posted: ' + l.title, { listingId: l.id });
  // follower notifications
  const follows = load('follows').filter(f => f.followingId === user.id);
  for (const f of follows) notify(f.followerId, 'new_post', user.name + ' posted', '"' + l.title + '" is now live.', '/listing/' + l.id);
  // saved-search (wants) match alerts
  const wants = load('wants');
  for (const w of wants) {
    const hay = (l.title + ' ' + l.brand + ' ' + l.model + ' ' + l.category).toLowerCase();
    if (w.query && hay.includes(String(w.query).toLowerCase())) notify(w.userId, 'want_match', 'Match for your saved search', '"' + l.title + '" matches "' + w.query + '".', '/listing/' + l.id);
  }
  sendJSON(res, 201, { ok: true, listing: listingPublic(l, req.user, req.viewerCountryIso), sampleRemoved: !!pruned, duplicateWarning: dup, duplicatePhotoWarning: dupPhoto,
    message: dup ? 'A post with this title already exists — please check it is not a duplicate.' : undefined });
});
route('PUT', '/api/listings/:id', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const listings = load('listings');
  const l = listings.find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  if (l.authorId !== user.id && !isAdmin(user)) return sendErr(res, 403, 'only the owner or admin can edit this post');
  const b = req.body;
  const newPhotos = Array.isArray(b.photoUrls) ? b.photoUrls : Array.isArray(b.photos) ? b.photos : null;
  if (newPhotos) { if (newPhotos.length < 1) return sendErr(res, 400, 'minimum 1 photo required'); if (newPhotos.length > 3) return sendErr(res, 400, 'maximum 3 photos'); l.photoUrls = newPhotos; }
  for (const f of ['title', 'category', 'subcategory', 'brand', 'model', 'specs', 'grade', 'country', 'description']) if (b[f] !== undefined) l[f] = esc(b[f]);
  if (b.quantity !== undefined) l.quantity = parseInt(b.quantity, 10) || l.quantity;
  if (b.videoUrl !== undefined) l.videoUrl = b.videoUrl;
  if (b.board !== undefined && ['WTB', 'WTS'].includes(String(b.board).toUpperCase())) l.board = String(b.board).toUpperCase();
  // editing does NOT extend the 5 days
  l.updatedAt = nowISO();
  save('listings');
  logActivity('post_edited', user.id, 'Edited post: ' + l.title, { listingId: l.id });
  sendJSON(res, 200, { ok: true, listing: listingPublic(l, req.user, req.viewerCountryIso) });
});
route('DELETE', '/api/listings/:id', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const listings = load('listings');
  const l = listings.find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  if (l.authorId !== user.id && !isAdmin(user)) return sendErr(res, 403, 'only the owner or admin can delete this post');
  l.deleted = true;
  for (const u of [...(l.photoUrls || []), l.videoUrl].filter(Boolean)) {
    try { const f = path.join(UPLOADS_DIR, path.basename(decodeURIComponent(u))); if (fs.existsSync(f)) fs.unlinkSync(f); } catch (e) {}
  }
  save('listings');
  logActivity('post_deleted', user.id, 'Deleted post: ' + l.title, { listingId: l.id });
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/listings/:id/extend', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const listings = load('listings');
  const l = listings.find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  if (l.authorId !== user.id && !isAdmin(user)) return sendErr(res, 403, 'only the owner can extend this post');
  if (l.extended) return sendErr(res, 400, 'post can only be extended once');
  if (new Date(l.expiresAt).getTime() <= nowMs()) return sendErr(res, 400, 'post already expired — use Repost instead');
  const price = getSettings().pricing.extension || 0;
  l.expiresAt = new Date(new Date(l.expiresAt).getTime() + POST_LIFETIME_MS).toISOString();
  l.extended = true;
  save('listings');
  sendJSON(res, 200, { ok: true, listing: listingPublic(l, req.user, req.viewerCountryIso), priceAED: price, note: price === 0 ? 'first extension free' : 'extension costs AED ' + price });
});
route('POST', '/api/listings/:id/repost', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const listings = load('listings');
  const l = listings.find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  if (l.authorId !== user.id && !isAdmin(user)) return sendErr(res, 403, 'only the owner or admin can repost this post');
  const now = nowMs();
  l.createdAt = new Date(now).toISOString();
  l.expiresAt = new Date(now + POST_LIFETIME_MS).toISOString();
  l.extended = false;
  l.bumped = false;
  l.sold = false;
  l.hidden = false;
  l.updatedAt = l.createdAt;
  save('listings');
  logActivity('post_reposted', user.id, 'Reposted post: ' + l.title, { listingId: l.id });
  sendJSON(res, 200, { ok: true, listing: listingPublic(l, req.user, req.viewerCountryIso) });
});
route('POST', '/api/listings/:id/sold', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const listings = load('listings');
  const l = listings.find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  if (l.authorId !== user.id && !isAdmin(user)) return sendErr(res, 403, 'only the owner can mark sold');
  l.sold = true; save('listings');
  sendJSON(res, 200, { ok: true, listing: listingPublic(l, req.user, req.viewerCountryIso) });
});
route('POST', '/api/listings/:id/bump', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const listings = load('listings');
  const l = listings.find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  if (l.authorId !== user.id) return sendErr(res, 403, 'only the owner can bump');
  if (l.bumped) return sendErr(res, 400, 'one free bump already used');
  l.bumped = true; l.createdAt = nowISO(); save('listings');
  sendJSON(res, 200, { ok: true, listing: listingPublic(l, req.user, req.viewerCountryIso) });
});
function boostPrice(type) {
  const p = getSettings().pricing;
  return type === 'highlight' ? p.highlight : type === 'urgent' ? p.urgent : p.combo;
}
route('POST', '/api/listings/:id/boost', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const b = req.body;
  const type = b.type;
  if (!['highlight', 'urgent', 'combo'].includes(type)) return sendErr(res, 400, 'type must be highlight|urgent|combo');
  const listings = load('listings');
  const l = listings.find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  if (l.authorId !== user.id && !isAdmin(user)) return sendErr(res, 403, 'only the owner can boost');
  let price = boostPrice(type);
  const ageMs = nowMs() - new Date(l.createdAt).getTime();
  const discounted = ageMs <= 3600000;
  if (discounted) price = Math.round(price * 0.8 * 100) / 100;
  const payments = load('payments');
  const pay = { id: uid(), receiptId: 'JNP-' + Date.now().toString(36).toUpperCase(), userId: user.id, listingId: l.id,
    kind: 'boost', boostType: type, amountAED: price, status: 'pending', target: b.target || null,
    autoRenew: !!b.autoRenew, firstHourDiscount: discounted, createdAt: nowISO() };
  payments.unshift(pay); save('payments');
  l.boost = { type, startedAt: nowISO(), paused: false, paymentId: pay.id, target: b.target || null, autoRenew: !!b.autoRenew };
  if (type === 'highlight' || type === 'combo') l.highlighted = true;
  if (type === 'urgent' || type === 'combo') l.urgentUntil = new Date(nowMs() + 24 * 3600 * 1000).toISOString();
  save('listings');
  sendJSON(res, 200, { ok: true, paymentId: pay.id, totalAED: price, firstHourDiscount: discounted, listing: listingPublic(l, req.user, req.viewerCountryIso), bankAccounts: getSettings().bankAccounts });
});
route('POST', '/api/listings/:id/boost/pause', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const l = load('listings').find(x => x.id === params.id && !x.deleted);
  if (!l || !l.boost) return sendErr(res, 404, 'no active boost');
  if (l.authorId !== user.id) return sendErr(res, 403, 'only the owner');
  l.boost.paused = true; l.boost.pausedAt = nowISO(); save('listings');
  sendJSON(res, 200, { ok: true, listing: listingPublic(l, req.user, req.viewerCountryIso) });
});
route('POST', '/api/listings/:id/boost/resume', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const l = load('listings').find(x => x.id === params.id && !x.deleted);
  if (!l || !l.boost) return sendErr(res, 404, 'no active boost');
  if (l.authorId !== user.id) return sendErr(res, 403, 'only the owner');
  l.boost.paused = false; delete l.boost.pausedAt; save('listings');
  sendJSON(res, 200, { ok: true, listing: listingPublic(l, req.user, req.viewerCountryIso) });
});
route('POST', '/api/listings/:id/boost/gift', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const to = load('users').find(u => u.id === req.body.toUserId);
  if (!to) return sendErr(res, 404, 'recipient not found');
  const l = load('listings').find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  notify(to.id, 'boost_gift', 'Boost gifted to you', user.name + ' gifted a boost to the post "' + l.title + '".', '/listing/' + l.id);
  sendJSON(res, 200, { ok: true, giftedTo: to.name });
});
route('POST', '/api/listings/:id/schedule-boost', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const l = load('listings').find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  if (l.authorId !== user.id) return sendErr(res, 403, 'only the owner');
  if (!req.body.at || new Date(req.body.at).getTime() <= nowMs()) return sendErr(res, 400, 'schedule time must be in the future');
  l.scheduledBoost = { type: req.body.type || 'urgent', at: new Date(req.body.at).toISOString() };
  save('listings');
  sendJSON(res, 200, { ok: true, listing: listingPublic(l, req.user, req.viewerCountryIso) });
});
route('POST', '/api/listings/:id/report', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const reason = req.body.reason;
  if (!['fake', 'wrong info', 'spam', 'other'].includes(reason)) return sendErr(res, 400, 'reason must be fake|wrong info|spam|other');
  const l = load('listings').find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  const reports = load('reports');
  reports.unshift({ id: uid(), targetType: 'listing', targetId: l.id, reporterId: user.id, reason, text: esc(req.body.text || ''), status: 'open', createdAt: nowISO() });
  save('reports');
  const count = reports.filter(r => r.targetType === 'listing' && r.targetId === l.id && r.status !== 'dismissed').length;
  if (count >= 3 && !l.hidden) { l.hidden = true; l.autoHidden = true; save('listings'); notify(l.authorId, 'hidden', 'Your post was auto-hidden', '"' + l.title + '" received 3 reports and is hidden pending review. You can appeal from My Posts.', '/account'); }
  logActivity('report', user.id, 'Reported post: ' + l.title + ' (' + reason + ')', { listingId: l.id });
  sendJSON(res, 200, { ok: true, reportCount: count, autoHidden: !!l.hidden });
});
route('POST', '/api/listings/:id/appeal', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const l = load('listings').find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  if (l.authorId !== user.id) return sendErr(res, 403, 'only the owner can appeal');
  const reports = load('reports');
  reports.unshift({ id: uid(), targetType: 'appeal', targetId: l.id, reporterId: user.id, reason: 'appeal', text: esc(req.body.text || ''), status: 'open', createdAt: nowISO() });
  save('reports');
  sendJSON(res, 200, { ok: true });
});

/* Support Chat widget: guests and members can message support. No login
   needed. Stored in the 'support' queue; admin reads it in Admin -> Support. */
const supportHits = new Map();
route('POST', '/api/support', async (req, res) => {
  const b = req.body || {};
  const topic = String(b.topic || 'other').slice(0, 40);
  const name = String(b.name || (req.user && req.user.name) || 'Guest').slice(0, 80);
  const phone = String(b.phone || (req.user && req.user.phone) || '').slice(0, 30);
  const text = String(b.message || b.text || '').trim().slice(0, 2000);
  if (!text) return sendErr(res, 400, 'message is required');
  if (!phone) return sendErr(res, 400, 'phone / WhatsApp number is required');
  const ip = clientIp(req);
  const now = nowMs();
  const hits = (supportHits.get(ip) || []).filter(t => now - t < 10 * 60 * 1000);
  if (hits.length >= 5) return sendErr(res, 429, 'too many messages - please wait a few minutes');
  hits.push(now); supportHits.set(ip, hits);
  const items = load('support');
  items.unshift({ id: uid(), topic, topicLabel: String(b.topicLabel || topic).slice(0, 80),
    name, phone, message: text, userId: req.user ? req.user.id : null,
    status: 'open', createdAt: nowISO() });
  save('support');
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/listings/:id/feature', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  if (!isAdmin(user)) return sendErr(res, 403, 'admin only');
  const l = load('listings').find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  l.featured = true; save('listings');
  sendJSON(res, 200, { ok: true, listing: listingPublic(l, req.user, req.viewerCountryIso) });
});
route('POST', '/api/listings/:id/hide', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  if (!isMod(user)) return sendErr(res, 403, 'moderator or admin only');
  const l = load('listings').find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  l.hidden = true; save('listings'); logActivity('post_hidden', user.id, 'Hid post: ' + l.title, { listingId: l.id });
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/listings/:id/unhide', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  if (!isMod(user)) return sendErr(res, 403, 'moderator or admin only');
  const l = load('listings').find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  l.hidden = false; l.autoHidden = false; save('listings');
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/listings/:id/like', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const l = load('listings').find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  l.likes = l.likes || [];
  const i = l.likes.indexOf(user.id);
  if (i >= 0) l.likes.splice(i, 1); else l.likes.push(user.id);
  save('listings');
  sendJSON(res, 200, { ok: true, liked: i < 0, likeCount: l.likes.length });
});
route('POST', '/api/listings/:id/whatsapp-click', async (req, res, params) => {
  const l = load('listings').find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  l.whatsappClicks = (l.whatsappClicks || 0) + 1; save('listings');
  sendJSON(res, 200, { ok: true, whatsappClicks: l.whatsappClicks });
});
route('POST', '/api/listings/:id/share', async (req, res, params) => {
  const l = load('listings').find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  l.shareCount = (l.shareCount || 0) + 1; save('listings');
  sendJSON(res, 200, { ok: true, shareCount: l.shareCount });
});

/* ------------------------------------------------------------------ */
/* Upload                                                              */
/* ------------------------------------------------------------------ */
route('POST', '/api/upload', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const b = req.body;
  const kind = b.kind || 'photo';
  const limits = { photo: 2 * 1024 * 1024, video: 10 * 1024 * 1024, document: 5 * 1024 * 1024, voice: 2 * 1024 * 1024 };
  if (!limits[kind]) return sendErr(res, 400, 'kind must be photo|video|document|voice');
  const dataUrl = String(b.data || '');
  const m = dataUrl.match(/^data:([a-zA-Z0-9\/+.-]+);base64,(.+)$/);
  if (!m) return sendErr(res, 400, 'data must be a base64 data URL');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > limits[kind]) return sendErr(res, 400, kind + ' too large (max ' + (limits[kind] / 1048576) + 'MB)');
  const mime = m[1];
  const extMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
    'video/mp4': 'mp4', 'video/webm': 'webm', 'application/pdf': 'pdf', 'audio/mpeg': 'mp3',
    'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/wav': 'wav' };
  let ext = extMap[mime] || (kind === 'photo' ? 'jpg' : kind === 'video' ? 'mp4' : kind === 'voice' ? 'webm' : 'bin');
  const fname = crypto.randomBytes(10).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(UPLOADS_DIR, fname), buf);
  const recs = load('uploads');
  recs.push({ id: uid(), file: fname, kind, userId: user.id, size: buf.length, createdAt: nowISO() });
  save('uploads');
  sendJSON(res, 201, { ok: true, url: '/uploads/' + fname, size: buf.length });
});

/* ------------------------------------------------------------------ */
/* Comments & polls                                                    */
/* ------------------------------------------------------------------ */
route('GET', '/api/listings/:id/comments', (req, res, params) => {
  let list = load('comments').filter(c => c.listingId === params.id && !c.deleted);
  const sort = req.query.sort || 'newest';
  if (sort === 'oldest') list.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  else if (sort === 'top') list.sort((a, b) => ((b.likes || []).length) - ((a.likes || []).length));
  else list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  // pinned first
  list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  sendJSON(res, 200, { ok: true, comments: list });
});
route('POST', '/api/listings/:id/comments', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const l = load('listings').find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  const b = req.body;
  if (!b.text && !b.photoUrl && !b.videoUrl && !b.voiceUrl && !b.gif && !b.sticker && !b.documentUrl) return sendErr(res, 400, 'comment content required');
  const comments = load('comments');
  const c = { id: uid(), listingId: l.id, authorId: user.id, authorName: user.name,
    text: esc(b.text || ''), photoUrl: b.photoUrl || null, videoUrl: b.videoUrl || null,
    voiceUrl: b.voiceUrl || null, gif: b.gif || null, sticker: b.sticker || null,
    documentUrl: b.documentUrl || null, location: b.location || null,
    rating: b.rating ? Math.max(1, Math.min(5, parseInt(b.rating, 10))) : null,
    parentId: b.parentId || null, likes: [], pinned: false, createdAt: nowISO() };
  comments.unshift(c); save('comments');
  if (l.authorId !== user.id) notify(l.authorId, 'comment', 'New comment', user.name + ' commented on "' + l.title + '".', '/listing/' + l.id);
  sendJSON(res, 201, { ok: true, comment: c });
});
route('POST', '/api/comments/:id/like', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const c = load('comments').find(x => x.id === params.id && !x.deleted);
  if (!c) return sendErr(res, 404, 'comment not found');
  c.likes = c.likes || [];
  const i = c.likes.indexOf(user.id);
  if (i >= 0) c.likes.splice(i, 1); else c.likes.push(user.id);
  save('comments');
  sendJSON(res, 200, { ok: true, liked: i < 0, likeCount: c.likes.length });
});
route('POST', '/api/comments/:id/report', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const c = load('comments').find(x => x.id === params.id && !x.deleted);
  if (!c) return sendErr(res, 404, 'comment not found');
  const reports = load('reports');
  reports.unshift({ id: uid(), targetType: 'comment', targetId: c.id, reporterId: user.id, reason: esc(req.body.reason || 'spam'), text: '', status: 'open', createdAt: nowISO() });
  save('reports');
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/comments/:id/pin', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const c = load('comments').find(x => x.id === params.id && !x.deleted);
  if (!c) return sendErr(res, 404, 'comment not found');
  const l = load('listings').find(x => x.id === c.listingId);
  if (!l || l.authorId !== user.id) return sendErr(res, 403, 'only the poster of the listing can pin comments');
  c.pinned = !c.pinned; save('comments');
  sendJSON(res, 200, { ok: true, pinned: c.pinned });
});
route('DELETE', '/api/comments/:id', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const comments = load('comments');
  const c = comments.find(x => x.id === params.id && !x.deleted);
  if (!c) return sendErr(res, 404, 'comment not found');
  const l = load('listings').find(x => x.id === c.listingId);
  if (c.authorId !== user.id && (!l || l.authorId !== user.id) && !isAdmin(user)) return sendErr(res, 403, 'not allowed');
  c.deleted = true; save('comments');
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/listings/:id/poll', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const l = load('listings').find(x => x.id === params.id && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  if (l.authorId !== user.id) return sendErr(res, 403, 'only the listing owner can add a poll');
  const opts = Array.isArray(req.body.options) ? req.body.options.map(o => esc(o)).filter(Boolean).slice(0, 6) : [];
  if (!req.body.question || opts.length < 2) return sendErr(res, 400, 'question and at least 2 options required');
  const polls = load('polls');
  const p = { id: uid(), listingId: l.id, question: esc(req.body.question), options: opts.map(t => ({ text: t, votes: 0 })), voters: {}, createdAt: nowISO() };
  polls.push(p); save('polls');
  sendJSON(res, 201, { ok: true, poll: p });
});
route('GET', '/api/listings/:id/poll', (req, res, params) => {
  const p = load('polls').find(x => x.listingId === params.id);
  sendJSON(res, 200, { ok: true, poll: p || null });
});
route('POST', '/api/listings/:id/poll/vote', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const p = load('polls').find(x => x.listingId === params.id);
  if (!p) return sendErr(res, 404, 'no poll on this listing');
  const idx = parseInt(req.body.optionIndex, 10);
  if (isNaN(idx) || idx < 0 || idx >= p.options.length) return sendErr(res, 400, 'invalid option');
  if (p.voters[user.id] !== undefined) { p.options[p.voters[user.id]].votes = Math.max(0, p.options[p.voters[user.id]].votes - 1); }
  p.voters[user.id] = idx; p.options[idx].votes += 1;
  save('polls');
  sendJSON(res, 200, { ok: true, poll: p });
});

/* ------------------------------------------------------------------ */
/* Members                                                             */
/* ------------------------------------------------------------------ */
route('GET', '/api/members', (req, res) => {
  let list = load('users').filter(u => !u.suspendedUntil || new Date(u.suspendedUntil).getTime() <= nowMs());
  const q = (req.query.q || '').toLowerCase();
  if (q) list = list.filter(u => [u.name, u.businessName, u.phone].join(' ').toLowerCase().includes(q));
  if (req.query.sort === 'oldest') list.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  else list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  sendJSON(res, 200, { ok: true, total: list.length, members: list.map(u => {
    const p = publicUser(u);
    // Madeenat-style (2026-11-29): member phone numbers are hidden from
    // everyone except the member themself and admins.
    if (!(req.user && (req.user.id === u.id || isMod(req.user)))) { delete p.phone; delete p.whatsapp; }
    return p;
  }) });
});
route('GET', '/api/members/:id', (req, res, params) => {
  const u = load('users').find(x => x.id === params.id);
  if (!u) return sendErr(res, 404, 'member not found');
  const listings = liveListings().filter(l => l.authorId === u.id).map(l => listingPublic(l, req.user, req.viewerCountryIso));
  const ratings = load('ratings').filter(r => r.targetId === u.id);
  const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const r of ratings) breakdown[r.stars] = (breakdown[r.stars] || 0) + 1;
  const avg = ratings.length ? Math.round(ratings.reduce((a, r) => a + r.stars, 0) / ratings.length * 10) / 10 : null;
  const pub = publicUser(u);
  // Madeenat-style (2026-11-29): hide the member's phone from everyone
  // except the member themself and admins — buyers use the in-site Messenger.
  if (!(req.user && (req.user.id === u.id || isMod(req.user)))) { delete pub.phone; delete pub.whatsapp; }
  pub.isPremium = activePlan(u) !== 'free';
  pub.plan = activePlan(u);
  // profile completion %
  const fields = ['photo', 'businessName', 'phone', 'languages', 'mapLink', 'website', 'facebook', 'introVideo', 'cover'];
  const done = fields.filter(f => u[f] && (Array.isArray(u[f]) ? u[f].length : true)).length;
  pub.profileCompletion = Math.round(done / fields.length * 100);
  sendJSON(res, 200, { ok: true, member: pub, listings, ratings, ratingBreakdown: breakdown, averageRating: avg,
    badges: u.badges || [], level: u.level || 'Bronze', deals: load('listings').filter(l => l.authorId === u.id && l.sold).length });
});
route('GET', '/api/members/:id/ratings', (req, res, params) => {
  const u = load('users').find(x => x.id === params.id);
  if (!u) return sendErr(res, 404, 'member not found');
  const ratings = load('ratings').filter(r => r.targetId === u.id);
  const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const r of ratings) breakdown[r.stars] = (breakdown[r.stars] || 0) + 1;
  const avg = ratings.length ? Math.round(ratings.reduce((a, r) => a + r.stars, 0) / ratings.length * 10) / 10 : null;
  sendJSON(res, 200, { ok: true, ratings, ratingBreakdown: breakdown, averageRating: avg });
});
route('PUT', '/api/me/profile', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const b = req.body;
  const allowed = ['name', 'photo', 'logo', 'cover', 'introVideo', 'shopPhotos', 'shopVideo', 'mapLink', 'mapsLink',
    'website', 'facebook', 'instagram', 'whatsappStatus', 'businessHours', 'holidayClosed', 'awayMode',
    'secondPhone', 'languages', 'responseTime', 'hideNumber', 'businessName', 'bio'];
  for (const f of allowed) if (b[f] !== undefined) user[f] = b[f];
  if (b.phone !== undefined) user.phone = normalizePhone(b.phone);
  save('users');
  sendJSON(res, 200, { ok: true, user: publicUser(user) });
});
route('GET', '/api/me/posts', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const list = load('listings').filter(l => l.authorId === user.id && !l.deleted)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  sendJSON(res, 200, { ok: true, posts: list.map(l => listingPublic(l, req.user, req.viewerCountryIso)) });
});
route('GET', '/api/me/saved', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const saved = load('saved').filter(s => s.userId === user.id);
  const listings = saved.map(s => { const l = load('listings').find(x => x.id === s.listingId); return l && !l.deleted ? { ...listingPublic(l, req.user, req.viewerCountryIso), folder: s.folder || '' } : null; }).filter(Boolean);
  sendJSON(res, 200, { ok: true, saved: listings });
});
route('POST', '/api/me/saved/:listingId', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const l = load('listings').find(x => x.id === params.listingId && !x.deleted);
  if (!l) return sendErr(res, 404, 'listing not found');
  const saved = load('saved');
  if (!saved.some(s => s.userId === user.id && s.listingId === l.id)) {
    saved.push({ id: uid(), userId: user.id, listingId: l.id, folder: esc(req.body.folder || ''), createdAt: nowISO() });
    save('saved');
  }
  sendJSON(res, 200, { ok: true });
});
route('DELETE', '/api/me/saved/:listingId', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  cache.saved = load('saved').filter(s => !(s.userId === user.id && s.listingId === params.listingId));
  save('saved');
  sendJSON(res, 200, { ok: true });
});
route('GET', '/api/me/saved-folders', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const folders = [...new Set(load('saved').filter(s => s.userId === user.id).map(s => s.folder || 'Saved'))];
  sendJSON(res, 200, { ok: true, folders });
});
route('POST', '/api/members/:id/follow', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  if (params.id === user.id) return sendErr(res, 400, 'cannot follow yourself');
  const target = load('users').find(u => u.id === params.id);
  if (!target) return sendErr(res, 404, 'member not found');
  const follows = load('follows');
  if (!follows.some(f => f.followerId === user.id && f.followingId === params.id)) {
    follows.push({ id: uid(), followerId: user.id, followingId: params.id, createdAt: nowISO() });
    save('follows');
  }
  sendJSON(res, 200, { ok: true });
});
route('DELETE', '/api/members/:id/follow', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  cache.follows = load('follows').filter(f => !(f.followerId === user.id && f.followingId === params.id));
  save('follows');
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/members/:id/rate', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const stars = parseInt(req.body.stars, 10);
  if (!stars || stars < 1 || stars > 5) return sendErr(res, 400, 'stars must be 1-5');
  const target = load('users').find(u => u.id === params.id);
  if (!target) return sendErr(res, 404, 'member not found');
  const ratings = load('ratings');
  ratings.unshift({ id: uid(), targetId: params.id, authorId: user.id, authorName: user.name, stars, text: esc(req.body.text || ''), createdAt: nowISO() });
  save('ratings');
  // auto level from activity
  const posts = load('listings').filter(l => l.authorId === params.id).length;
  const deals = load('listings').filter(l => l.authorId === params.id && l.sold).length;
  const score = posts + deals * 3 + ratings.filter(r => r.targetId === params.id).length;
  target.level = score >= 50 ? 'Gold' : score >= 20 ? 'Silver' : 'Bronze';
  save('users');
  sendJSON(res, 201, { ok: true });
});
route('POST', '/api/members/:id/block', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  user.blocked = user.blocked || [];
  if (!user.blocked.includes(params.id)) user.blocked.push(params.id);
  save('users');
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/members/:id/mute', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  user.muted = user.muted || [];
  if (!user.muted.includes(params.id)) user.muted.push(params.id);
  save('users');
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/members/:id/favourite', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const target = load('users').find(u => u.id === params.id);
  if (!target) return sendErr(res, 404, 'member not found');
  user.favourites = user.favourites || [];
  const i = user.favourites.indexOf(params.id);
  if (i >= 0) user.favourites.splice(i, 1); else user.favourites.push(params.id);
  save('users');
  sendJSON(res, 200, { ok: true, favourited: i < 0 });
});
route('GET', '/api/me/favourites', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const favs = (user.favourites || []).map(id => publicUser(load('users').find(u => u.id === id))).filter(Boolean);
  sendJSON(res, 200, { ok: true, favourites: favs });
});
route('GET', '/api/me/following', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const following = load('follows').filter(f => f.followerId === user.id)
    .map(f => publicUser(load('users').find(u => u.id === f.followingId))).filter(Boolean);
  sendJSON(res, 200, { ok: true, following });
});

/* ------------------------------------------------------------------ */
/* Membership                                                          */
/* ------------------------------------------------------------------ */
route('GET', '/api/membership/plans', (req, res) => {
  const s = getSettings();
  sendJSON(res, 200, { ok: true, pricing: s.pricing, fxRate: s.fxRate, currency: s.defaultCurrency, bankDetails: s.bankDetails,
    freePeriodEndsAt: s.freePeriodEndsAt, freePeriodActive: isFreePeriod(), freePeriodDaysLeft: freePeriodDaysLeft(),
    plans: [
      { id: 'free', name: 'Free', priceAED: 0, postsPerDay: s.pricing.free.postsPerDay, featuredPerDay: s.pricing.free.featuredPerDay },
      { id: 'monthly', name: 'Monthly', priceAED: s.pricing.monthly, welcomePriceAED: s.pricing.welcomeFirstMonth, postsPer30Days: (s.pricing.paid && s.pricing.paid.postsPer30Days) || 30, featuredPerDay: (s.pricing.paid && s.pricing.paid.featuredPerDay) || 3 },
      { id: 'yearly', name: 'Yearly', priceAED: s.pricing.yearly, postsPer30Days: (s.pricing.paid && s.pricing.paid.postsPer30Days) || 30, featuredPerDay: (s.pricing.paid && s.pricing.paid.featuredPerDay) || 3 },
    ] });
});
route('POST', '/api/membership/buy', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const plan = req.body.plan;
  if (!['monthly', 'yearly'].includes(plan)) return sendErr(res, 400, 'plan must be monthly|yearly');
  const s = getSettings();
  let total = plan === 'monthly' ? s.pricing.monthly : s.pricing.yearly;
  // welcome offer: first month only AED 5
  const isFirst = !user.everPaid;
  if (plan === 'monthly' && isFirst) total = s.pricing.welcomeFirstMonth;
  if (req.body.addon) {
    total += req.body.addon === 'highlight' ? s.pricing.highlight : req.body.addon === 'urgent' ? s.pricing.urgent : s.pricing.combo;
  }
  const payments = load('payments');
  const pay = { id: uid(), receiptId: 'JNP-' + Date.now().toString(36).toUpperCase(), userId: user.id,
    kind: 'membership', plan, addon: req.body.addon || null, listingId: req.body.listingId || null,
    amountAED: total, status: 'pending', welcomeApplied: isFirst && plan === 'monthly',
    screenshotUrl: esc(req.body.screenshotUrl || ''), reference: esc(req.body.reference || ''), createdAt: nowISO() };
  payments.unshift(pay); save('payments');
  sendJSON(res, 201, { ok: true, paymentId: pay.id, totalAED: total, bankAccounts: s.bankAccounts, receiptId: pay.receiptId });
});
route('POST', '/api/membership/confirm', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const payments = load('payments');
  const pay = payments.find(p => p.id === req.body.paymentId && p.userId === user.id);
  if (!pay) return sendErr(res, 404, 'payment not found');
  if (pay.status === 'approved' || pay.status === 'confirmed') return sendJSON(res, 200, { ok: true, already: true, receiptId: pay.receiptId });
  if (pay.status === 'rejected') return sendErr(res, 400, 'this request was rejected by admin — please buy again with a valid payment proof');
  // Membership plans NEVER activate automatically: the buyer must attach a payment
  // screenshot (bank transfer proof) and the admin approves ("Grant access") first.
  if (pay.kind === 'membership' || pay.kind === 'upgrade') {
    const shot = esc(req.body.screenshotUrl || pay.screenshotUrl || '');
    if (!shot) return sendErr(res, 400, 'payment screenshot is required — upload your bank transfer proof first');
    pay.screenshotUrl = shot;
    pay.reference = esc(req.body.reference || pay.reference || '');
    pay.status = 'awaiting_review'; pay.proofSubmittedAt = nowISO();
    save('payments');
    // tell every admin a payment is waiting for review
    for (const a of load('users').filter(u => u.role === 'admin')) notify(a.id, 'payment', 'New payment to review', user.name + ' (' + user.email + ') paid ' + pay.amountAED + ' AED for ' + pay.plan + ' — screenshot attached. Open Admin → Payments.', '/#/admin');
    logActivity('payment_proof_submitted', user.id, 'Payment proof submitted: ' + pay.receiptId + ' (AED ' + pay.amountAED + ', ' + pay.plan + ')', { paymentId: pay.id });
    return sendJSON(res, 200, { ok: true, receiptId: pay.receiptId, status: 'awaiting_review' });
  }
  // boosts keep the old behaviour (activate on confirm)
  pay.status = 'confirmed'; pay.reference = esc(req.body.reference || ''); pay.confirmedAt = nowISO();
  if (pay.kind === 'boost' && pay.listingId) {
    const l = load('listings').find(x => x.id === pay.listingId);
    if (l) { if (pay.boostType === 'highlight' || pay.boostType === 'combo') l.highlighted = true; if (pay.boostType === 'urgent' || pay.boostType === 'combo') l.urgentUntil = new Date(nowMs() + 24 * 3600 * 1000).toISOString(); save('listings'); }
  }
  save('payments'); save('users');
  logActivity('payment_confirmed', user.id, 'Payment confirmed: ' + pay.receiptId + ' (AED ' + pay.amountAED + ')', { paymentId: pay.id });
  sendJSON(res, 200, { ok: true, receiptId: pay.receiptId, plan: user.plan, planExpiresAt: user.planExpiresAt });
});
route('GET', '/api/membership/payments', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  sendJSON(res, 200, { ok: true, payments: load('payments').filter(p => p.userId === user.id) });
});
route('POST', '/api/membership/pause', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (activePlan(user) === 'free') return sendErr(res, 400, 'no active paid membership to pause');
  user.paused = true; user.resumeDate = req.body.resumeDate ? new Date(req.body.resumeDate).toISOString() : null;
  save('users');
  sendJSON(res, 200, { ok: true, paused: true, resumeDate: user.resumeDate });
});
route('POST', '/api/membership/resume', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  user.paused = false; user.resumeDate = null; save('users');
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/membership/cancel', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  user.plan = 'free'; user.planExpiresAt = null; user.paused = false; save('users');
  logActivity('membership_cancelled', user.id, 'Membership cancelled', {});
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/membership/upgrade', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (user.plan !== 'monthly') return sendErr(res, 400, 'upgrade is monthly → yearly only');
  const s = getSettings();
  const remainingMs = new Date(user.planExpiresAt).getTime() - nowMs();
  const remainingDays = Math.max(0, remainingMs / 86400000);
  const credit = Math.round((remainingDays / 30) * s.pricing.monthly * 100) / 100;
  const total = Math.max(0, s.pricing.yearly - credit);
  const payments = load('payments');
  const pay = { id: uid(), receiptId: 'JNP-' + Date.now().toString(36).toUpperCase(), userId: user.id,
    kind: 'upgrade', plan: 'yearly', amountAED: total, creditAED: credit, status: 'pending', createdAt: nowISO() };
  payments.unshift(pay); save('payments');
  sendJSON(res, 200, { ok: true, paymentId: pay.id, totalAED: total, creditAED: credit, bankAccounts: s.bankAccounts });
});
route('POST', '/api/membership/gift', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const to = req.body.toPhoneOrEmail;
  const plan = req.body.plan;
  if (!to || !['monthly', 'yearly'].includes(plan)) return sendErr(res, 400, 'toPhoneOrEmail and plan (monthly|yearly) required');
  const users = load('users');
  const recip = users.find(u => u.email === String(to).toLowerCase() || normalizePhone(u.phone) === normalizePhone(to));
  if (!recip) return sendErr(res, 404, 'recipient not found — they must sign up first');
  const s = getSettings();
  const days = plan === 'yearly' ? 365 : 30;
  const base = recip.planExpiresAt && new Date(recip.planExpiresAt).getTime() > nowMs() ? new Date(recip.planExpiresAt).getTime() : nowMs();
  recip.plan = plan; recip.planExpiresAt = new Date(base + days * 86400000).toISOString();
  save('users');
  notify(recip.id, 'gift', 'Membership gifted', user.name + ' gifted you a ' + plan + ' membership.', '/membership');
  sendJSON(res, 200, { ok: true, giftedTo: recip.name });
});
route('POST', '/api/membership/refund', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const pay = load('payments').find(p => p.id === req.body.paymentId && p.userId === user.id);
  if (!pay) return sendErr(res, 404, 'payment not found');
  const reports = load('reports');
  reports.unshift({ id: uid(), targetType: 'refund', targetId: pay.id, reporterId: user.id, reason: 'refund', text: esc(req.body.reason || ''), status: 'open', createdAt: nowISO() });
  save('reports');
  sendJSON(res, 200, { ok: true, message: 'Refund request sent to admin.' });
});
route('POST', '/api/membership/verify-licence', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (!req.body.licenceUrl) return sendErr(res, 400, 'licenceUrl required');
  // Verified badge is added on upload (per spec).
  user.licenceUrl = req.body.licenceUrl;
  user.verified = true;
  user.verifiedOn = nowISO().slice(0, 10);
  user.verifiedUntil = new Date(nowMs() + 365 * 86400000).toISOString();
  user.verifiedWarned = false;
  if (!user.badges) user.badges = [];
  if (!user.badges.includes('Trusted Trader')) user.badges.push('Trusted Trader');
  save('users');
  sendJSON(res, 200, { ok: true, verified: true, verifiedUntil: user.verifiedUntil });
});

/* ------------------------------------------------------------------ */
/* Seats & referrals                                                   */
/* ------------------------------------------------------------------ */
route('GET', '/api/seats', (req, res) => {
  const users = load('users');
  const seats = [1, 2, 3, 4, 5].map(n => {
    const holder = users.find(u => u.seat === n);
    return { seat: n, holder: holder ? { id: holder.id, name: holder.name, businessName: holder.businessName } : null,
      expiry: holder ? holder.planExpiresAt : null };
  });
  sendJSON(res, 200, { ok: true, seats });
});
route('POST', '/api/seats/claim', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const seat = parseInt(req.body.seat, 10);
  if (![1, 2, 3, 4, 5].includes(seat)) return sendErr(res, 400, 'seat must be 1-5');
  if (activePlan(user) === 'free' && !isFreePeriod()) return sendJSON(res, 200, { ok: false, needMembership: true, error: 'a paid membership is required to claim a Top 5 seat' });
  const users = load('users');
  if (users.some(u => u.seat === seat && u.id !== user.id)) return sendErr(res, 409, 'seat already taken');
  user.seat = seat; save('users');
  sendJSON(res, 200, { ok: true, seat });
});
route('GET', '/api/me/referral', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const s = getSettings();
  const refs = load('referrals').filter(r => r.inviterId === user.id && !r.expired);
  const link = 'https://' + s.domain + '/?ref=' + referralCodeFor(user);
  const milestone = 5; // 5 invites = 1 month free membership
  const invitedCount = refs.length;
  sendJSON(res, 200, { ok: true, code: referralCodeFor(user), link, invitedCount,
    earnedDays: refs.length * s.referralRewardDays, rewardDaysPerInvite: s.referralRewardDays,
    milestone, monthsEarned: Math.floor(invitedCount / milestone), nextIn: milestone - (invitedCount % milestone) });
});
route('GET', '/api/referrals/leaderboard', (req, res) => {
  const refs = load('referrals');
  const counts = {};
  for (const r of refs) counts[r.inviterId] = (counts[r.inviterId] || 0) + 1;
  const board = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10)
    .map(([id, n]) => { const u = load('users').find(x => x.id === id); return { userId: id, name: u ? u.name : 'Member', invited: n, earnedDays: n * getSettings().referralRewardDays }; });
  sendJSON(res, 200, { ok: true, leaderboard: board });
});

/* ------------------------------------------------------------------ */
/* Chat                                                                */
/* ------------------------------------------------------------------ */
function chatVisible(c, userId) {
  return c.participants.includes(userId) && !(c.archivedBy || []).includes(userId) ? true : c.participants.includes(userId);
}
route('GET', '/api/chats', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  // Chats are private: a user sees only chats they participate in.
  // The owner/admin (Mujahid) sees ALL chats, for moderation and disputes.
  const admin = isMod(user);
  const chats = load('chats').filter(c => admin || c.participants.includes(user.id))
    .map(c => ({ ...c, messages: undefined, lastMessage: (c.messages || []).slice(-1)[0] || null, unread: (c.messages || []).filter(m => m.senderId !== user.id && !(m.readBy || []).includes(user.id)).length }));
  sendJSON(res, 200, { ok: true, chats });
});
route('POST', '/api/chats', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const chats = load('chats');
  if (req.body.group) {
    const c = { id: uid(), group: true, name: esc(req.body.name || 'Group'), participants: [user.id],
      adminId: user.id, messages: [], createdAt: nowISO(), mutedBy: [], archivedBy: [], disappearing: false };
    chats.unshift(c); save('chats');
    return sendJSON(res, 201, { ok: true, chat: c });
  }
  const withId = req.body.withUserId || req.body.memberId;
  if (!withId) return sendErr(res, 400, 'withUserId or group:true required');
  const other = load('users').find(u => u.id === withId);
  if (!other) return sendErr(res, 404, 'user not found');
  if ((user.blocked || []).includes(withId) || (other.blocked || []).includes(user.id)) return sendErr(res, 403, 'chat blocked');
  let c = chats.find(x => !x.group && x.participants.length === 2 && x.participants.includes(user.id) && x.participants.includes(withId));
  if (!c) {
    c = { id: uid(), group: false, participants: [user.id, withId], listingId: req.body.listingId || null, messages: [], createdAt: nowISO(), mutedBy: [], archivedBy: [], disappearing: false };
    chats.unshift(c); save('chats');
  } else if (req.body.listingId && !c.listingId) { c.listingId = req.body.listingId; save('chats'); }
  sendJSON(res, 200, { ok: true, chat: c });
});
route('GET', '/api/chats/:id/messages', (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  // Private: only the two participants — plus the owner/admin — may read a chat.
  const c = load('chats').find(x => x.id === params.id && (x.participants.includes(user.id) || isMod(user)));
  if (!c) return sendErr(res, 404, 'chat not found');
  let msgs = c.messages || [];
  if (req.query.before) msgs = msgs.filter(m => new Date(m.createdAt).getTime() < new Date(req.query.before).getTime());
  // read = every other participant has this message in their readBy (WhatsApp blue ticks).
  const others = (c.participants || []).filter(pid => pid !== user.id);
  const out = msgs.slice(-100).map(m => ({ ...m, read: others.length ? others.every(pid => (m.readBy || []).includes(pid)) : false }));
  sendJSON(res, 200, { ok: true, messages: out, chat: { id: c.id, name: c.name || '', title: c.title || '', isGroup: !!c.group, participants: c.participants, listingId: c.listingId || null } });
});
route('POST', '/api/chats/:id/messages', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const chats = load('chats');
  const c = chats.find(x => x.id === params.id && x.participants.includes(user.id));
  if (!c) return sendErr(res, 404, 'chat not found');
  const b = req.body;
  const type = b.type || 'text';
  if (!['text', 'photo', 'voice', 'location', 'document', 'sticker', 'gif', 'poll', 'contact'].includes(type)) return sendErr(res, 400, 'invalid message type');
  if (type === 'text' && !b.text) return sendErr(res, 400, 'text required');
  if (type === 'photo' && !b.photo) return sendErr(res, 400, 'photo required');
  if (type === 'voice' && !b.voice) return sendErr(res, 400, 'voice required');
  if (type === 'document' && !b.document) return sendErr(res, 400, 'document required');
  if (type === 'voice' && b.duration && Number(b.duration) > 60) return sendErr(res, 400, 'voice messages max 1 minute');
  const m = { id: uid(), chatId: c.id, senderId: user.id, senderName: user.name, type,
    text: esc(b.text || ''), url: b.url || b.photo || null, location: b.location || null,
    photo: b.photo || null, voice: b.voice || null, document: b.document || null,
    documentName: b.name || b.documentName || null, sticker: b.sticker || null, gif: b.gif || null,
    poll: b.poll || null, contact: b.contact || null, replyTo: b.replyTo || null,
    reactions: {}, readBy: [user.id], pinned: false, starred: false, editHistory: [],
    scheduled: false, createdAt: nowISO() };
  if (b.at && new Date(b.at).getTime() > nowMs()) {
    m.scheduled = true; m.sendAt = new Date(b.at).toISOString();
  }
  c.messages = c.messages || [];
  c.messages.push(m);
  save('chats');
  // auto-reply when recipient is away/offline
  for (const pid of c.participants) {
    if (pid === user.id) continue;
    const recip = load('users').find(u => u.id === pid);
    if (!recip) continue;
    notify(pid, 'message', 'New message from ' + user.name, (m.text || type).slice(0, 100), '/chat/' + c.id);
    pushToUser(pid, { title: 'JNP Laptop — ' + user.name, body: (m.text || type).slice(0, 100) });
    if ((recip.awayMode || recip.autoReplyEnabled) && recip.autoReplyText) {
      c.messages.push({ id: uid(), chatId: c.id, senderId: pid, senderName: recip.name, type: 'text',
        text: recip.autoReplyText, readBy: [pid], reactions: {}, editHistory: [], createdAt: nowISO(), autoReply: true });
      save('chats');
    }
  }
  sendJSON(res, 201, { ok: true, message: m });
});
route('POST', '/api/chats/:id/read', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const c = load('chats').find(x => x.id === params.id && (x.participants.includes(user.id) || isMod(user)));
  if (!c) return sendErr(res, 404, 'chat not found');
  for (const m of c.messages || []) { m.readBy = m.readBy || []; if (!m.readBy.includes(user.id)) m.readBy.push(user.id); }
  save('chats');
  sendJSON(res, 200, { ok: true });
});
function findMessage(id) {
  for (const c of load('chats')) {
    const m = (c.messages || []).find(x => x.id === id);
    if (m) return { chat: c, message: m };
  }
  return null;
}
route('POST', '/api/messages/:id/react', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const found = findMessage(params.id);
  if (!found) return sendErr(res, 404, 'message not found');
  const { message } = found;
  message.reactions = message.reactions || {};
  message.reactions[user.id] = esc(req.body.emoji || '❤️');
  save('chats');
  sendJSON(res, 200, { ok: true, reactions: message.reactions });
});
route('POST', '/api/messages/:id/edit', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const found = findMessage(params.id);
  if (!found) return sendErr(res, 404, 'message not found');
  if (found.message.senderId !== user.id) return sendErr(res, 403, 'only your own messages');
  found.message.editHistory = found.message.editHistory || [];
  found.message.editHistory.push({ text: found.message.text, at: nowISO() });
  found.message.text = esc(req.body.text || '');
  found.message.edited = true;
  save('chats');
  sendJSON(res, 200, { ok: true, message: found.message });
});
route('POST', '/api/messages/:id/delete', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const found = findMessage(params.id);
  if (!found) return sendErr(res, 404, 'message not found');
  if (found.message.senderId !== user.id) return sendErr(res, 403, 'only your own messages');
  if (req.body.deleteForEveryone) {
    found.chat.messages = found.chat.messages.filter(m => m.id !== params.id);
  } else {
    found.message.deletedFor = found.message.deletedFor || [];
    if (!found.message.deletedFor.includes(user.id)) found.message.deletedFor.push(user.id);
  }
  save('chats');
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/messages/:id/forward', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const found = findMessage(params.id);
  if (!found) return sendErr(res, 404, 'message not found');
  const chats = load('chats');
  const target = chats.find(c => c.id === req.body.toChatId && c.participants.includes(user.id));
  if (!target) return sendErr(res, 404, 'target chat not found');
  const copy = { ...found.message, id: uid(), chatId: target.id, forwarded: true, createdAt: nowISO() };
  target.messages = target.messages || [];
  target.messages.push(copy);
  save('chats');
  sendJSON(res, 201, { ok: true, message: copy });
});
route('POST', '/api/messages/:id/reply', async (req, res, params) => {
  // reply is sent via POST /api/chats/:id/messages {replyTo}; this endpoint is an alias for convenience
  const user = requireAuth(req, res); if (!user) return;
  const found = findMessage(params.id);
  if (!found) return sendErr(res, 404, 'message not found');
  const m = { id: uid(), chatId: found.chat.id, senderId: user.id, senderName: user.name, type: 'text',
    text: esc(req.body.text || ''), replyTo: params.id, readBy: [user.id], reactions: {}, editHistory: [], createdAt: nowISO() };
  found.chat.messages.push(m);
  save('chats');
  sendJSON(res, 201, { ok: true, message: m });
});
route('POST', '/api/messages/:id/pin', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const found = findMessage(params.id);
  if (!found) return sendErr(res, 404, 'message not found');
  found.message.pinned = !found.message.pinned; found.message.starred = found.message.pinned;
  save('chats');
  sendJSON(res, 200, { ok: true, pinned: found.message.pinned });
});
route('GET', '/api/chats/:id/search', (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const c = load('chats').find(x => x.id === params.id && x.participants.includes(user.id));
  if (!c) return sendErr(res, 404, 'chat not found');
  let msgs = c.messages || [];
  if (req.query.q) { const n = req.query.q.toLowerCase(); msgs = msgs.filter(m => (m.text || '').toLowerCase().includes(n)); }
  if (req.query.date) msgs = msgs.filter(m => (m.createdAt || '').slice(0, 10) === req.query.date);
  sendJSON(res, 200, { ok: true, messages: msgs });
});
route('POST', '/api/chats/:id/mute', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const c = load('chats').find(x => x.id === params.id && x.participants.includes(user.id));
  if (!c) return sendErr(res, 404, 'chat not found');
  c.mutedBy = c.mutedBy || [];
  const i = c.mutedBy.indexOf(user.id);
  if (i >= 0) c.mutedBy.splice(i, 1); else c.mutedBy.push(user.id);
  save('chats');
  sendJSON(res, 200, { ok: true, muted: i < 0 });
});
route('POST', '/api/chats/:id/archive', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const c = load('chats').find(x => x.id === params.id && x.participants.includes(user.id));
  if (!c) return sendErr(res, 404, 'chat not found');
  c.archivedBy = c.archivedBy || [];
  if (!c.archivedBy.includes(user.id)) c.archivedBy.push(user.id);
  save('chats');
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/chats/:id/translate', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const c = load('chats').find(x => x.id === params.id && x.participants.includes(user.id));
  if (!c) return sendErr(res, 404, 'chat not found');
  const m = (c.messages || []).find(x => x.id === req.body.messageId);
  if (!m) return sendErr(res, 404, 'message not found');
  const lang = req.body.lang || 'ar';
  const out = translateText(m.text, lang);
  sendJSON(res, 200, { ok: true, original: m.text, translated: out.text, translatedFlag: out.translated, lang });
});
route('POST', '/api/chats/:id/translate-all', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const c = load('chats').find(x => x.id === params.id && x.participants.includes(user.id));
  if (!c) return sendErr(res, 404, 'chat not found');
  const lang = req.body.lang || 'ar';
  const messages = (c.messages || []).map(m => { const t = translateText(m.text, lang); return { id: m.id, original: m.text, translated: t.text, translatedFlag: t.translated }; });
  sendJSON(res, 200, { ok: true, lang, messages });
});
route('POST', '/api/me/auto-reply', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  user.autoReplyEnabled = !!req.body.enabled;
  user.autoReplyText = esc(req.body.text || user.autoReplyText || 'I will reply later.');
  save('users');
  sendJSON(res, 200, { ok: true, enabled: user.autoReplyEnabled, text: user.autoReplyText });
});
route('POST', '/api/me/quick-replies', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  user.quickReplies = Array.isArray(req.body.replies) ? req.body.replies.map(r => esc(r)).slice(0, 20) : [];
  save('users');
  sendJSON(res, 200, { ok: true, replies: user.quickReplies });
});
route('POST', '/api/me/chat-settings', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  user.chatSettings = { disappearing: !!req.body.disappearing, theme: esc(req.body.theme || 'default') };
  save('users');
  // apply disappearing flag to own chats
  const chats = load('chats');
  for (const c of chats) if (c.participants.includes(user.id)) c.disappearing = !!req.body.disappearing;
  save('chats');
  sendJSON(res, 200, { ok: true, chatSettings: user.chatSettings });
});
route('GET', '/api/chats/:id/transcript', (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const c = load('chats').find(x => x.id === params.id && x.participants.includes(user.id));
  if (!c) return sendErr(res, 404, 'chat not found');
  const lines = (c.messages || []).map(m => '[' + m.createdAt + '] ' + m.senderName + ': ' + (m.text || '[' + m.type + ']'));
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': 'attachment; filename="chat-' + c.id + '.txt"' });
  res.end(lines.join('\n'));
});
route('POST', '/api/chats/:id/schedule-message', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const c = load('chats').find(x => x.id === params.id && x.participants.includes(user.id));
  if (!c) return sendErr(res, 404, 'chat not found');
  if (!req.body.at || new Date(req.body.at).getTime() <= nowMs()) return sendErr(res, 400, 'schedule time must be in the future');
  const m = { id: uid(), chatId: c.id, senderId: user.id, senderName: user.name, type: 'text',
    text: esc(req.body.text || ''), readBy: [user.id], reactions: {}, editHistory: [],
    scheduled: true, sendAt: new Date(req.body.at).toISOString(), createdAt: nowISO() };
  c.messages.push(m); save('chats');
  sendJSON(res, 201, { ok: true, message: m });
});
route('POST', '/api/chats/:id/poll', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const c = load('chats').find(x => x.id === params.id && x.participants.includes(user.id));
  if (!c) return sendErr(res, 404, 'chat not found');
  const opts = Array.isArray(req.body.options) ? req.body.options.map(o => esc(o)).filter(Boolean).slice(0, 6) : [];
  if (!req.body.question || opts.length < 2) return sendErr(res, 400, 'question and at least 2 options required');
  const m = { id: uid(), chatId: c.id, senderId: user.id, senderName: user.name, type: 'poll',
    text: '', poll: { question: esc(req.body.question), options: opts.map(t => ({ text: t, votes: 0 })), voters: {} },
    readBy: [user.id], reactions: {}, editHistory: [], createdAt: nowISO() };
  c.messages.push(m); save('chats');
  sendJSON(res, 201, { ok: true, message: m });
});
route('POST', '/api/chats/:id/members', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const c = load('chats').find(x => x.id === params.id && x.participants.includes(user.id));
  if (!c) return sendErr(res, 404, 'chat not found');
  if (!c.group) return sendErr(res, 400, 'not a group chat');
  if (c.adminId !== user.id) return sendErr(res, 403, 'only the group admin can add/remove members');
  const targetId = req.body.userId;
  if (req.body.action === 'add') {
    if (!load('users').some(u => u.id === targetId)) return sendErr(res, 404, 'user not found');
    if (!c.participants.includes(targetId)) c.participants.push(targetId);
  } else if (req.body.action === 'remove') {
    c.participants = c.participants.filter(p => p !== targetId);
  } else return sendErr(res, 400, 'action must be add|remove');
  save('chats');
  sendJSON(res, 200, { ok: true, participants: c.participants });
});

/* ------------------------------------------------------------------ */
/* Notifications / wants / push                                        */
/* ------------------------------------------------------------------ */
route('GET', '/api/notifications', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const list = load('notifications').filter(n => n.userId === user.id).slice(0, 100);
  sendJSON(res, 200, { ok: true, notifications: list, unread: list.filter(n => !n.read).length });
});
route('POST', '/api/notifications/read', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const notifs = load('notifications');
  if (req.body.all) { for (const n of notifs) if (n.userId === user.id) n.read = true; }
  else if (req.body.id) { const n = notifs.find(x => x.id === req.body.id && x.userId === user.id); if (n) n.read = true; }
  save('notifications');
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/me/wants', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (!req.body.query) return sendErr(res, 400, 'query required');
  const wants = load('wants');
  const w = { id: uid(), userId: user.id, query: esc(req.body.query), category: esc(req.body.category || ''), brand: esc(req.body.brand || ''), createdAt: nowISO() };
  wants.unshift(w); save('wants');
  sendJSON(res, 201, { ok: true, want: w });
});
route('GET', '/api/me/wants', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  sendJSON(res, 200, { ok: true, wants: load('wants').filter(w => w.userId === user.id) });
});
route('DELETE', '/api/me/wants/:id', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  cache.wants = load('wants').filter(w => !(w.id === params.id && w.userId === user.id));
  save('wants');
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/me/notification-prefs', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  user.notificationPrefs = { categories: Array.isArray(req.body.categories) ? req.body.categories : [],
    email: !!req.body.email, push: !!req.body.push };
  save('users');
  sendJSON(res, 200, { ok: true, prefs: user.notificationPrefs });
});
route('GET', '/api/push/vapid-public-key', (req, res) => {
  const v = load('vapid');
  sendJSON(res, 200, { ok: true, publicKey: v.publicKey || null, available: !!webPush });
});
route('POST', '/api/push/subscribe', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (!req.body.subscription) return sendErr(res, 400, 'subscription required');
  const subs = load('subscriptions');
  const ep = req.body.subscription.endpoint;
  if (!subs.some(s => s.endpoint === ep)) subs.push({ id: uid(), userId: user.id, endpoint: ep, subscription: req.body.subscription, createdAt: nowISO() });
  save('subscriptions');
  sendJSON(res, 201, { ok: true });
});
route('POST', '/api/push/test', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (!isAdmin(user)) return sendErr(res, 403, 'admin only');
  if (!webPush) return sendJSON(res, 200, { ok: false, error: 'web-push not installed — run npm install' });
  const vapid = load('vapid');
  if (!vapid.publicKey) return sendErr(res, 500, 'VAPID keys not generated');
  const subs = load('subscriptions').filter(s => s.userId === user.id);
  if (!subs.length) return sendErr(res, 404, 'no push subscription for this admin');
  let sent = 0;
  for (const s of subs) { try { await webPush.sendNotification(s.subscription, JSON.stringify({ title: 'JNP Laptop test', body: 'Push notifications are working.' })); sent++; } catch (e) {} }
  sendJSON(res, 200, { ok: sent > 0, sent });
});

/* ------------------------------------------------------------------ */
/* Forum & articles                                                    */
/* ------------------------------------------------------------------ */
route('GET', '/api/forum', (req, res) => {
  const threads = load('forum').map(t => ({ ...t, replies: undefined, replyCount: (t.replies || []).length }));
  sendJSON(res, 200, { ok: true, threads });
});
route('POST', '/api/forum', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (!req.body.title || !req.body.body) return sendErr(res, 400, 'title and body required');
  const forum = load('forum');
  const t = { id: uid(), title: esc(req.body.title), body: esc(req.body.body), category: esc(req.body.category || 'General'),
    authorId: user.id, authorName: user.name, replies: [], createdAt: nowISO() };
  forum.unshift(t); save('forum');
  sendJSON(res, 201, { ok: true, thread: t });
});
route('GET', '/api/forum/:id', (req, res, params) => {
  const t = load('forum').find(x => x.id === params.id);
  if (!t) return sendErr(res, 404, 'thread not found');
  sendJSON(res, 200, { ok: true, thread: t });
});
route('POST', '/api/forum/:id/replies', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const t = load('forum').find(x => x.id === params.id);
  if (!t) return sendErr(res, 404, 'thread not found');
  if (!req.body.body) return sendErr(res, 400, 'body required');
  t.replies = t.replies || [];
  const r = { id: uid(), authorId: user.id, authorName: user.name, body: esc(req.body.body), createdAt: nowISO() };
  t.replies.push(r); save('forum');
  sendJSON(res, 201, { ok: true, reply: r });
});
/* ------------------------------------------------------------------ */
/* Groups — official groups only. Only the admin creates groups;      */
/* members join and chat. (Forum stays separate.)                      */
/* ------------------------------------------------------------------ */
function groupPublic(g, reqUser) {
  const msgs = load('group_messages').filter(m => m.groupId === g.id);
  const users = load('users');
  return { id: g.id, name: g.name, description: g.description, official: !!g.official,
    createdAt: g.createdAt, memberCount: (g.members || []).length, messageCount: msgs.length,
    isMember: reqUser ? (g.members || []).includes(reqUser.id) : false,
    members: (g.members || []).map(id => { const u = users.find(x => x.id === id); return u ? { id: u.id, name: u.name } : null; }).filter(Boolean) };
}
/* Contact form + dispute reports: stored in the reports queue so the admin
   sees them in Admin -> Reports and can resolve them. Public (guests too),
   lightly throttled per IP. */
const contactHits = new Map();
route('POST', '/api/contact', async (req, res) => {
  const b = req.body || {};
  const kind = b.type === 'dispute' ? 'dispute' : 'contact';
  const name = String(b.name || (req.user && req.user.name) || 'Guest').slice(0, 80);
  const text = String(b.message || b.text || '').trim().slice(0, 2000);
  const link = String(b.postLink || '').slice(0, 300);
  // Phone is optional here (the contact/dispute forms have no phone field;
  // the Support Chat is the place where phone is required). A missing phone
  // must never crash the handler.
  const phone = String(b.phone || (req.user && req.user.phone) || '').slice(0, 40);
  if (!text) return sendErr(res, 400, 'message is required');
  const ip = clientIp(req);
  const now = nowMs();
  const hits = (contactHits.get(ip) || []).filter(t => now - t < 10 * 60 * 1000);
  if (hits.length >= 5) return sendErr(res, 429, 'too many messages - please wait a few minutes');
  hits.push(now); contactHits.set(ip, hits);
  const reports = load('reports');
  reports.unshift({ id: uid(), targetType: kind, type: kind === 'dispute' ? 'Dispute report' : 'Contact message',
    reporterId: req.user ? req.user.id : null, reporterName: name, reporterPhone: phone || '',
    reason: kind === 'dispute' ? 'Dispute' : '', text: (kind === 'dispute' ? (link ? 'Post: ' + link + '\n' : '') : ('From: ' + name + (phone ? ' (' + phone + ')' : '') + '\n')) + text,
    status: 'open', createdAt: nowISO() });
  save('reports');
  sendJSON(res, 200, { ok: true });
});

route('GET', '/api/groups', (req, res) => {
  const reqUser = getSessionUser(req);
  sendJSON(res, 200, { ok: true, groups: load('groups').map(g => groupPublic(g, reqUser)) });
});
route('GET', '/api/groups/:id', (req, res, params) => {
  const g = load('groups').find(x => x.id === params.id);
  if (!g) return sendErr(res, 404, 'group not found');
  const reqUser = getSessionUser(req);
  const messages = load('group_messages').filter(m => m.groupId === g.id)
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)).slice(-100);
  sendJSON(res, 200, { ok: true, group: groupPublic(g, reqUser), messages });
});
route('POST', '/api/groups', async (req, res) => {
  const admin = requireAdminOnly(req, res); if (!admin) return;
  const name = esc(req.body.name || '').trim();
  const description = esc(req.body.description || '').trim();
  if (!name) return sendErr(res, 400, 'group name required');
  const groups = load('groups');
  const g = { id: uid(), name, description, official: true, createdBy: admin.id, createdAt: nowISO(), members: [admin.id] };
  groups.unshift(g); save('groups');
  sendJSON(res, 201, { ok: true, group: groupPublic(g, admin) });
});
route('PUT', '/api/groups/:id', async (req, res, params) => {
  const admin = requireAdminOnly(req, res); if (!admin) return;
  const g = load('groups').find(x => x.id === params.id);
  if (!g) return sendErr(res, 404, 'group not found');
  if (req.body.name !== undefined) g.name = esc(req.body.name || '').trim() || g.name;
  if (req.body.description !== undefined) g.description = esc(req.body.description || '');
  save('groups');
  sendJSON(res, 200, { ok: true, group: groupPublic(g, admin) });
});
route('DELETE', '/api/groups/:id', async (req, res, params) => {
  const admin = requireAdminOnly(req, res); if (!admin) return;
  const groups = load('groups');
  const i = groups.findIndex(x => x.id === params.id);
  if (i < 0) return sendErr(res, 404, 'group not found');
  groups.splice(i, 1); save('groups');
  cache.group_messages = load('group_messages').filter(m => m.groupId !== params.id); save('group_messages');
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/groups/:id/join', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const g = load('groups').find(x => x.id === params.id);
  if (!g) return sendErr(res, 404, 'group not found');
  g.members = g.members || [];
  if (!g.members.includes(user.id)) { g.members.push(user.id); save('groups'); }
  sendJSON(res, 200, { ok: true, isMember: true });
});
route('POST', '/api/groups/:id/leave', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const g = load('groups').find(x => x.id === params.id);
  if (!g) return sendErr(res, 404, 'group not found');
  g.members = (g.members || []).filter(id => id !== user.id); save('groups');
  sendJSON(res, 200, { ok: true, isMember: false });
});
route('POST', '/api/groups/:id/messages', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const g = load('groups').find(x => x.id === params.id);
  if (!g) return sendErr(res, 404, 'group not found');
  if (!(g.members || []).includes(user.id)) return sendErr(res, 403, 'join the group to chat');
  const text = esc(req.body.text || '').trim();
  if (!text) return sendErr(res, 400, 'message required');
  const msgs = load('group_messages');
  const m = { id: uid(), groupId: g.id, authorId: user.id, authorName: user.name, text, createdAt: nowISO() };
  msgs.push(m); save('group_messages');
  sendJSON(res, 201, { ok: true, message: m });
});
route('DELETE', '/api/groups/:id/members/:userId', async (req, res, params) => {
  const admin = requireAdminOnly(req, res); if (!admin) return;
  const g = load('groups').find(x => x.id === params.id);
  if (!g) return sendErr(res, 404, 'group not found');
  g.members = (g.members || []).filter(id => id !== params.userId); save('groups');
  sendJSON(res, 200, { ok: true });
});
route('DELETE', '/api/groups/:id/messages/:messageId', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  const msgs = load('group_messages');
  const i = msgs.findIndex(m => m.id === params.messageId && m.groupId === params.id);
  if (i < 0) return sendErr(res, 404, 'message not found');
  if (msgs[i].authorId !== user.id && !isAdmin(user)) return sendErr(res, 403, 'not allowed');
  msgs.splice(i, 1); save('group_messages');
  sendJSON(res, 200, { ok: true });
});
/* Sample listings: admin can remove them all at once */
route('DELETE', '/api/admin/sample-listings', async (req, res) => {
  const admin = requireAdminOnly(req, res); if (!admin) return;
  const listings = load('listings');
  let removed = 0;
  for (const l of listings) if (l.isSample && !l.deleted) { l.deleted = true; removed++; }
  if (removed) save('listings');
  sendJSON(res, 200, { ok: true, removed });
});
route('GET', '/api/articles', (req, res) => {
  const p = path.join(PUBLIC_DIR, 'data', 'articles.json');
  try {
    if (fs.existsSync(p)) return sendJSON(res, 200, { ok: true, articles: JSON.parse(fs.readFileSync(p, 'utf8')) });
  } catch (e) {}
  sendJSON(res, 200, { ok: true, articles: [] });
});
route('GET', '/api/articles/:slug', (req, res, params) => {
  const p = path.join(PUBLIC_DIR, 'data', 'articles.json');
  try {
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      const list = Array.isArray(parsed) ? parsed : (parsed.articles || []);
      const a = list.find(x => x.slug === params.slug);
      if (a) return sendJSON(res, 200, { ok: true, article: a });
    }
  } catch (e) {}
  sendErr(res, 404, 'article not found');
});

/* ------------------------------------------------------------------ */
/* Admin                                                               */
/* ------------------------------------------------------------------ */
/* Admin gate endpoints (public): status / unlock / change-password / lock */
route('GET', '/api/admin/status', (req, res) => {
  const g = getAdminGate();
  const viaToken = adminTokenValid(req);
  const viaSession = !!(req.user && isMod(req.user));
  sendJSON(res, 200, { ok: true, unlocked: viaToken || viaSession, viaToken, needsSetup: !g.passwordHash });
});
route('POST', '/api/admin/unlock', async (req, res) => {
  const ip = clientIp(req);
  const b = req.body || {};
  const g = getAdminGate();
  if (!g.passwordHash) {
    // No password set yet (fresh install, or data/admin.json was deleted):
    // the owner sets their own password — new + confirm only. There is no
    // current password and no default password.
    const np = String(b.newPassword || '');
    if (np.length < 4) return sendErr(res, 400, 'new password must be at least 4 characters');
    if (np !== String(b.confirmPassword || '')) return sendErr(res, 400, 'new passwords do not match');
    setAdminPassword(np);
    logActivity('admin_password_set', null, 'Admin password was set (first use)', {});
    return sendJSON(res, 200, { ok: true, token: issueAdminToken(res), changed: true });
  }
  // The RIGHT password always opens the panel — even during a lockout.
  // The lock only stops guessing: a wrong password counts as a failure and,
  // while locked, returns 429 with the remaining wait time. So the owner is
  // never locked out by someone else's (or a bot's) failed attempts.
  if (b.password && verifyAdminPassword(b.password)) {
    loginOk('admin', ip);
    return sendJSON(res, 200, { ok: true, token: issueAdminToken(res) });
  }
  loginFail('admin', ip);
  if (loginLocked('admin', ip)) {
    const mins = Math.max(1, Math.ceil(lockRemainingMs('admin', ip) / 60000));
    return sendErr(res, 429, 'too many failed attempts — try again in ' + mins + ' minute' + (mins === 1 ? '' : 's'));
  }
  return sendErr(res, 401, 'wrong password');
});
route('POST', '/api/admin/change-password', async (req, res) => {
  const user = requireAdminOnly(req, res); if (!user) return;
  const b = req.body || {};
  if (!b.currentPassword || !verifyAdminPassword(b.currentPassword)) return sendErr(res, 401, 'current password is wrong');
  const np = String(b.newPassword || '');
  if (np.length < 4) return sendErr(res, 400, 'new password must be at least 4 characters');
  if (np !== String(b.confirmPassword || '')) return sendErr(res, 400, 'new passwords do not match');
  setAdminPassword(np); // invalidates every issued token; old password stops working at once
  logActivity('admin_password_changed', user.id, 'Admin password changed', {});
  sendJSON(res, 200, { ok: true, token: issueAdminToken(res) });
});
route('POST', '/api/admin/lock', async (req, res) => {
  const cookies = parseCookies(req);
  const tok = req.headers['x-admin-token'] || cookies.ls_admin || '';
  if (tok) adminTokens.delete(tok);
  res.setHeader('Set-Cookie', 'ls_admin=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');
  sendJSON(res, 200, { ok: true });
});
route('GET', '/api/admin/overview', (req, res) => {
  const user = requireAdmin(req, res); if (!user) return;
  const weekAgo = nowMs() - 7 * 86400000;
  const dayAgo = nowMs() - 86400000;
  const users = load('users');
  const newMembers = users.filter(u => new Date(u.createdAt).getTime() > weekAgo).length;
  const newMembersToday = users.filter(u => new Date(u.createdAt).getTime() > dayAgo).length;
  const payments = load('payments');
  const paymentsReceived = payments.filter(p => p.status === 'confirmed' || p.status === 'approved').reduce((a, p) => a + (p.amountAED || 0), 0);
  const pendingPayments = payments.filter(p => p.status === 'awaiting_review' || (p.status === 'pending' && p.screenshotUrl)).length;
  const reportsCount = load('reports').filter(r => r.status === 'open').length;
  const live = liveListings();
  const livePosts = live.length;
  const expiringSoon = live.filter(l => l.expiresAt && new Date(l.expiresAt).getTime() - nowMs() < 86400000).length;
  const unreadSupport = load('support').filter(m => !m.resolved).length;
  const recentMembers = users.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5).map(u => ({ id: u.id, name: u.name, businessName: u.businessName, phone: u.phone, createdAt: u.createdAt }));
  const allListings = load('listings');
  const recentPosts = allListings.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5).map(l => ({ id: l.id, title: l.title, board: l.board, createdAt: l.createdAt, expiresAt: l.expiresAt }));
  sendJSON(res, 200, { ok: true, totalMembers: users.length, newMembers, newMembersToday, paymentsReceived, pendingPayments, reportsCount, livePosts, expiringSoon, unreadSupport, recentMembers, recentPosts });
});
/* Payment approval (Admin → Payments tab) + manual access grant.
   Membership NEVER activates on payment alone: buyer uploads a bank-transfer
   screenshot, the payment waits as 'awaiting_review', and only the admin's
   "Grant access" (approve) activates it. "Don't grant access" (reject) leaves it inactive. */
route('GET', '/api/admin/payments', (req, res) => {
  const user = requireAdmin(req, res); if (!user) return;
  const users = load('users');
  const payments = load('payments').map(p => {
    const m = users.find(u => u.id === p.userId);
    return { ...p, member: m ? { id: m.id, name: m.name, email: m.email, phone: m.phone } : { id: p.userId, name: 'Unknown', email: '', phone: '' } };
  });
  sendJSON(res, 200, { ok: true, payments });
});
route('POST', '/api/admin/payments/:id/approve', async (req, res, params) => {
  const user = requireAdminOnly(req, res); if (!user) return;
  const payments = load('payments');
  const pay = payments.find(p => p.id === params.id);
  if (!pay) return sendErr(res, 404, 'payment not found');
  if (pay.status === 'approved') return sendJSON(res, 200, { ok: true, already: true });
  if (pay.status === 'rejected') return sendErr(res, 400, 'this request was already rejected');
  if (pay.kind !== 'membership' && pay.kind !== 'upgrade') return sendErr(res, 400, 'only membership payments can be approved here');
  const users = load('users');
  const member = users.find(u => u.id === pay.userId);
  if (!member) return sendErr(res, 404, 'member not found');
  const plan = pay.plan === 'yearly' ? 'yearly' : 'monthly';
  const days = plan === 'yearly' ? 365 : 30;
  const base = member.planExpiresAt && new Date(member.planExpiresAt).getTime() > nowMs() ? new Date(member.planExpiresAt).getTime() : nowMs();
  member.plan = plan; member.planExpiresAt = new Date(base + days * 86400000).toISOString();
  member.everPaid = true; member.expiryWarned = false;
  pay.status = 'approved'; pay.approvedBy = user.id; pay.approvedAt = nowISO();
  save('payments'); save('users');
  notify(member.id, 'membership', 'Membership approved ✓', 'Your ' + plan + ' membership is now active until ' + new Date(member.planExpiresAt).toLocaleDateString() + '. Welcome to JNP Laptop!', '/membership');
  logActivity('payment_approved', user.id, 'Access granted: approved ' + pay.receiptId + ' (' + plan + ', AED ' + pay.amountAED + ') for ' + member.name, { paymentId: pay.id, userId: member.id });
  sendJSON(res, 200, { ok: true, plan: member.plan, planExpiresAt: member.planExpiresAt });
});
route('POST', '/api/admin/payments/:id/reject', async (req, res, params) => {
  const user = requireAdminOnly(req, res); if (!user) return;
  const payments = load('payments');
  const pay = payments.find(p => p.id === params.id);
  if (!pay) return sendErr(res, 404, 'payment not found');
  if (pay.status === 'rejected') return sendJSON(res, 200, { ok: true, already: true });
  if (pay.status === 'approved' || pay.status === 'confirmed') return sendErr(res, 400, 'this payment was already approved — membership is active');
  pay.status = 'rejected'; pay.rejectedBy = user.id; pay.rejectedAt = nowISO(); pay.rejectReason = esc(req.body.reason || '');
  save('payments');
  const member = load('users').find(u => u.id === pay.userId);
  if (member) notify(member.id, 'membership', 'Membership request rejected', 'Your ' + (pay.plan || 'membership') + ' payment request was not approved' + (pay.rejectReason ? ': ' + pay.rejectReason : '') + '. Your membership stays inactive — please contact the admin or buy again with a valid payment proof.', '/membership');
  logActivity('payment_rejected', user.id, 'Access not granted: rejected ' + pay.receiptId + ' (AED ' + pay.amountAED + ')' + (pay.rejectReason ? ' — ' + pay.rejectReason : ''), { paymentId: pay.id });
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/admin/grant-access', async (req, res) => {
  const user = requireAdminOnly(req, res); if (!user) return;
  const email = String(req.body.email || '').trim().toLowerCase();
  const plan = req.body.plan === 'yearly' ? 'yearly' : 'monthly';
  if (!email) return sendErr(res, 400, 'member email required');
  const users = load('users');
  const target = users.find(u => String(u.email || '').toLowerCase() === email);
  if (!target) return sendErr(res, 404, 'no member found with this email — they must sign up first');
  const days = req.body.days ? parseInt(req.body.days, 10) : (plan === 'yearly' ? 365 : 30);
  const base = target.planExpiresAt && new Date(target.planExpiresAt).getTime() > nowMs() ? new Date(target.planExpiresAt).getTime() : nowMs();
  target.plan = plan; target.planExpiresAt = new Date(base + days * 86400000).toISOString();
  save('users');
  notify(target.id, 'membership', 'Membership access granted ✓', 'The JNP Laptop admin gave you a ' + plan + ' membership — active until ' + new Date(target.planExpiresAt).toLocaleDateString() + '. No payment needed.', '/membership');
  logActivity('grant_access', user.id, 'Granted ' + plan + ' access to ' + target.name + ' (' + target.email + ') for ' + days + ' days', { userId: target.id });
  sendJSON(res, 200, { ok: true, member: target.name, email: target.email, plan: target.plan, planExpiresAt: target.planExpiresAt });
});
route('GET', '/api/admin/settings', (req, res) => {
  const user = requireAdmin(req, res); if (!user) return;
  sendJSON(res, 200, { ok: true, settings: getSettings() });
});
route('PUT', '/api/admin/settings', async (req, res) => {
  const user = requireAdminOnly(req, res); if (!user) return;
  const s = getSettings();
  const b = req.body;
  // deep-merge pricing, shallow-merge the rest
  for (const k of Object.keys(b)) {
    if (k === 'pricing' && typeof b.pricing === 'object') s.pricing = { ...s.pricing, ...b.pricing };
    else if (k === 'siteColors' && typeof b.siteColors === 'object') s.siteColors = { ...s.siteColors, ...b.siteColors };
    else if (k === 'sms' && typeof b.sms === 'object') s.sms = { ...s.sms, ...b.sms };
    else if (k === 'bankDetails' && typeof b.bankDetails === 'object') s.bankDetails = { ...s.bankDetails, ...b.bankDetails };
    else if (k === 'whatsapp' && typeof b.whatsapp === 'object') s.whatsapp = { ...s.whatsapp, ...b.whatsapp };
    else s[k] = b[k];
  }
  cache.settings = s; save('settings');
  sendJSON(res, 200, { ok: true, settings: s });
});
route('GET', '/api/admin/members', (req, res) => {
  const user = requireAdmin(req, res); if (!user) return;
  sendJSON(res, 200, { ok: true, members: load('users').map(u => publicUser(u)) });
});
route('POST', '/api/admin/members/:id/gift', async (req, res, params) => {
  const user = requireAdminOnly(req, res); if (!user) return;
  const target = load('users').find(u => u.id === params.id);
  if (!target) return sendErr(res, 404, 'member not found');
  const plan = req.body.plan || 'monthly';
  const days = req.body.days ? parseInt(req.body.days, 10) : (plan === 'yearly' ? 365 : 30);
  const base = target.planExpiresAt && new Date(target.planExpiresAt).getTime() > nowMs() ? new Date(target.planExpiresAt).getTime() : nowMs();
  target.plan = plan; target.planExpiresAt = new Date(base + days * 86400000).toISOString();
  save('users');
  notify(target.id, 'gift', 'Free membership from admin', 'The JNP Laptop admin gifted you a ' + plan + ' membership (' + days + ' days).', '/membership');
  logActivity('gift_membership', user.id, 'Gifted ' + plan + ' membership to ' + target.name, { userId: target.id });
  sendJSON(res, 200, { ok: true, plan: target.plan, planExpiresAt: target.planExpiresAt });
});
route('POST', '/api/admin/members/:id/suspend', async (req, res, params) => {
  const user = requireAdmin(req, res); if (!user) return;
  const target = load('users').find(u => u.id === params.id);
  if (!target) return sendErr(res, 404, 'member not found');
  const days = parseInt(req.body.days || '7', 10);
  target.suspendedUntil = new Date(nowMs() + days * 86400000).toISOString();
  save('users');
  logActivity('member_suspended', user.id, 'Suspended ' + target.name + ' for ' + days + ' days', { userId: target.id });
  sendJSON(res, 200, { ok: true, suspendedUntil: target.suspendedUntil });
});
route('POST', '/api/admin/members/:id/reset-password', async (req, res, params) => {
  const user = requireAdminOnly(req, res); if (!user) return;
  const users = load('users');
  const target = users.find(u => u.id === params.id);
  if (!target) return sendErr(res, 404, 'member not found');
  if (target.role === 'admin') return sendErr(res, 400, 'cannot reset the admin password here');
  const np = String((req.body || {}).newPassword || '');
  if (np.length < 6) return sendErr(res, 400, 'new password must be at least 6 characters');
  const { salt, hash } = hashPassword(np);
  target.salt = salt; target.passwordHash = hash; target.resetHash = null; target.resetExpires = null; target.otpHash = null; target.otpExpires = null;
  save('users');
  notify(target.id, 'password_reset', 'Password reset by admin', 'The JNP Laptop admin reset your password. Please login with the new password and change it in My Account → Settings.', '/me');
  logActivity('member_password_reset', user.id, 'Reset password for ' + target.name, { userId: target.id });
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/admin/members/:id/notes', async (req, res, params) => {
  const user = requireAdmin(req, res); if (!user) return;
  const target = load('users').find(u => u.id === params.id);
  if (!target) return sendErr(res, 404, 'member not found');
  target.notes = esc(req.body.text || '');
  save('users');
  sendJSON(res, 200, { ok: true });
});
route('GET', '/api/admin/reports', (req, res) => {
  const user = requireAdmin(req, res); if (!user) return;
  sendJSON(res, 200, { ok: true, reports: load('reports') });
});
route('POST', '/api/admin/reports/:id/resolve', async (req, res, params) => {
  const user = requireAdmin(req, res); if (!user) return;
  const r = load('reports').find(x => x.id === params.id);
  if (!r) return sendErr(res, 404, 'report not found');
  const action = req.body.action || 'dismissed';
  r.status = action; r.resolvedBy = user.id; r.resolvedAt = nowISO();
  if (action === 'delete' && r.targetType === 'listing') {
    const l = load('listings').find(x => x.id === r.targetId);
    if (l) { l.deleted = true; save('listings'); }
  }
  if (action === 'unhide' && r.targetType === 'listing') {
    const l = load('listings').find(x => x.id === r.targetId);
    if (l) { l.hidden = false; l.autoHidden = false; save('listings'); }
  }
  if (action === 'approve' && r.targetType === 'appeal') {
    const l = load('listings').find(x => x.id === r.targetId);
    if (l) { l.hidden = false; l.autoHidden = false; save('listings'); }
  }
  save('reports');
  sendJSON(res, 200, { ok: true, report: r });
});
route('GET', '/api/admin/support', (req, res) => {
  const user = requireAdmin(req, res); if (!user) return;
  sendJSON(res, 200, { ok: true, messages: load('support') });
});
route('POST', '/api/admin/support/:id/resolve', async (req, res, params) => {
  const user = requireAdmin(req, res); if (!user) return;
  const m = load('support').find(x => x.id === params.id);
  if (!m) return sendErr(res, 404, 'message not found');
  const action = req.body.action || 'resolved';
  m.status = action; m.resolvedBy = user.id; m.resolvedAt = nowISO();
  save('support');
  sendJSON(res, 200, { ok: true, message: m });
});
route('POST', '/api/admin/broadcast', async (req, res) => {
  const user = requireAdminOnly(req, res); if (!user) return;
  if (!req.body.text) return sendErr(res, 400, 'text required');
  const users = load('users');
  for (const u of users) { notify(u.id, 'broadcast', 'JNP Laptop announcement', esc(req.body.text), '/'); pushToUser(u.id, { title: 'JNP Laptop', body: esc(req.body.text).slice(0, 120) }); }
  logActivity('broadcast', user.id, 'Broadcast: ' + String(req.body.text).slice(0, 100), {});
  sendJSON(res, 200, { ok: true, sentTo: users.length });
});
route('GET', '/api/admin/analytics', (req, res) => {
  const user = requireAdmin(req, res); if (!user) return;
  const byDay = (arr, days) => {
    const out = {};
    for (let i = days - 1; i >= 0; i--) { const d = new Date(nowMs() - i * 86400000).toISOString().slice(0, 10); out[d] = 0; }
    for (const x of arr) { const d = (x.createdAt || '').slice(0, 10); if (out[d] !== undefined) out[d]++; }
    return out;
  };
  const listings = load('listings');
  const viewsByCountry = {};
  for (const l of listings) viewsByCountry[l.country || 'Unknown'] = (viewsByCountry[l.country || 'Unknown'] || 0) + (l.viewCount || 0);
  const searchTrends = {};
  for (const a of load('activity')) if (a.type === 'search') searchTrends[a.text] = (searchTrends[a.text] || 0) + 1;
  const topSearches = Object.entries(searchTrends).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([q, n]) => ({ query: q, count: n }));
  const peakHours = {};
  for (const l of listings) { const h = new Date(l.createdAt).getHours(); peakHours[h] = (peakHours[h] || 0) + 1; }
  sendJSON(res, 200, { ok: true, visitorsByDay: byDay(load('activity').filter(a => a.type === 'search'), 14),
    postsByDay: byDay(listings, 14), newMembersByDay: byDay(load('users'), 14),
    viewsByCountry, viewsByDevice: {}, peakHours, searchTrends: topSearches });
});
route('GET', '/api/admin/backup', (req, res) => {
  const user = requireAdminOnly(req, res); if (!user) return;
  const dump = {};
  for (const n of FILES) { if (n === 'vapid') continue; dump[n] = load(n); }
  res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="jnplaptop-backup-' + new Date().toISOString().slice(0, 10) + '.json"' });
  res.end(JSON.stringify(dump, null, 2));
});
route('POST', '/api/admin/restore', async (req, res) => {
  const user = requireAdminOnly(req, res); if (!user) return;
  const files = req.body.files || req.body;
  if (!files || typeof files !== 'object') return sendErr(res, 400, 'files object required');
  let restored = 0;
  for (const n of FILES) {
    if (n === 'vapid') continue;
    if (files[n] !== undefined) { cache[n] = files[n]; save(n); restored++; }
  }
  logActivity('restore', user.id, 'Backup restored (' + restored + ' files)', {});
  sendJSON(res, 200, { ok: true, restored });
});
route('GET', '/api/admin/activity', (req, res) => {
  const user = requireAdmin(req, res); if (!user) return;
  sendJSON(res, 200, { ok: true, activity: load('activity').slice(0, 200) });
});
route('GET', '/api/admin/storage', (req, res) => {
  const user = requireAdmin(req, res); if (!user) return;
  let size = 0, count = 0;
  try {
    for (const f of fs.readdirSync(UPLOADS_DIR)) {
      const st = fs.statSync(path.join(UPLOADS_DIR, f));
      if (st.isFile()) { size += st.size; count++; }
    }
  } catch (e) {}
  sendJSON(res, 200, { ok: true, uploadsBytes: size, uploadsCount: count, uploadsMB: Math.round(size / 1048576 * 100) / 100 });
});
route('POST', '/api/admin/demo-data', async (req, res) => {
  const user = requireAdminOnly(req, res); if (!user) return;
  const users = load('users');
  const demoUsers = [];
  const names = [['Ahmed Khan', 'Ahmed Traders'], ['Sara Ali', 'Sara Laptops'], ['Omar Sheikh', 'Omar Tech']];
  for (const [name, biz] of names) {
    const { salt, hash } = hashPassword('demo1234');
    const u = { id: uid(), name, businessName: biz, phone: '', email: 'demo-' + uid().slice(0, 6) + '@example.com',
      passwordHash: hash, salt, role: 'member', plan: 'free', createdAt: nowISO(), lastActiveAt: nowISO(),
      badges: ['New Trader'], level: 'Bronze', demo: true };
    users.push(u); demoUsers.push(u);
  }
  save('users');
  const listings = load('listings');
  const samples = [
    ['WTS', 'Dell Latitude 5420 — Grade A', 'Laptops', 'Dell', '5420', 'UAE'],
    ['WTS', 'ThinkPad T480 — Bulk 20 pcs', 'Laptops', 'Lenovo', 'T480', 'UAE'],
    ['WTB', 'HP EliteBook 840 — Need 10 pcs', 'Laptops', 'HP', '840', 'India'],
    ['WTS', 'MacBook Pro 14" — Grade A+', 'Laptops', 'Apple', 'MacBook Pro 14', 'USA'],
    ['WTS', 'Dell LCD Panel 15.6" FHD', 'LCD', 'Dell', '15.6 FHD', 'UAE'],
    ['WTS', 'Laptop Battery — HP 840 G5', 'Battery', 'HP', '840 G5', 'Saudi Arabia'],
    ['WTB', 'Lenovo RAM 16GB DDR4 — 100 pcs', 'Parts', 'Lenovo', 'DDR4 16GB', 'UAE'],
    ['WTS', 'Polorazer Screen 14" — Wholesale', 'LCD', 'Polorazer', '14 inch', 'UAE'],
  ];
  for (const [board, title, category, brand, model, country] of samples) {
    listings.unshift({ id: uid(), board, title, category, subcategory: '', brand, model, specs: 'Demo sample listing',
      quantity: 1, grade: 'Grade A', country, description: 'Demo listing — sample data. Ask for price.',
      photoUrls: [], videoUrl: null, authorId: demoUsers[0].id, authorName: demoUsers[0].name,
      authorBusiness: demoUsers[0].businessName, createdAt: nowISO(),
      expiresAt: new Date(nowMs() + POST_LIFETIME_MS).toISOString(), viewCount: 0, shareCount: 0,
      whatsappClicks: 0, likes: [], featured: false, highlighted: false, urgentUntil: null,
      boost: null, sold: false, hidden: false, demo: true });
  }
  save('listings');
  sendJSON(res, 201, { ok: true, demo: true, members: demoUsers.length, listings: samples.length });
});
route('POST', '/api/admin/moderators', async (req, res) => {
  const user = requireAdminOnly(req, res); if (!user) return;
  const target = load('users').find(u => u.id === req.body.userId);
  if (!target) return sendErr(res, 404, 'user not found');
  target.role = 'moderator'; save('users');
  sendJSON(res, 200, { ok: true, user: publicUser(target) });
});
route('DELETE', '/api/admin/moderators', async (req, res) => {
  const user = requireAdminOnly(req, res); if (!user) return;
  const target = load('users').find(u => u.id === req.body.userId);
  if (!target) return sendErr(res, 404, 'user not found');
  target.role = 'member'; save('users');
  sendJSON(res, 200, { ok: true });
});

/* ------------------------------------------------------------------ */
/* Drafts & bulk                                                       */
/* ------------------------------------------------------------------ */
route('GET', '/api/me/drafts', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  sendJSON(res, 200, { ok: true, drafts: load('drafts').filter(d => d.userId === user.id) });
});
route('POST', '/api/me/drafts', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const drafts = load('drafts');
  const d = { id: uid(), userId: user.id, data: req.body.data || req.body, createdAt: nowISO(), updatedAt: nowISO() };
  drafts.unshift(d); save('drafts');
  sendJSON(res, 201, { ok: true, draft: d });
});
route('DELETE', '/api/me/drafts/:id', async (req, res, params) => {
  const user = requireAuth(req, res); if (!user) return;
  cache.drafts = load('drafts').filter(d => !(d.id === params.id && d.userId === user.id));
  save('drafts');
  sendJSON(res, 200, { ok: true });
});
route('POST', '/api/listings/bulk', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
  if (!rows.length) return sendErr(res, 400, 'rows[] required');
  if (rows.length > 100) return sendErr(res, 400, 'max 100 rows per bulk upload');
  const s = getSettings();
  const plan = activePlan(user);
  const lim = postLimits(plan, s);
  const used = postsUsedInWindow(user.id, lim.postsWindow);
  if (used + rows.length > lim.posts) return sendErr(res, 429, 'post limit would be exceeded (' + used + '/' + lim.posts + (lim.postsWindow === 'day' ? ' today)' : ' in 30 days)'));
  const listings = load('listings');
  const created = [];
  for (const r of rows) {
    if (!r.title) continue;
    const l = { id: uid(), board: (r.board || 'WTS').toUpperCase(), title: esc(r.title), category: esc(r.category || ''),
      subcategory: esc(r.subcategory || ''), brand: esc(r.brand || ''), model: esc(r.model || ''),
      specs: esc(r.specs || ''), quantity: parseInt(r.quantity || '1', 10) || 1, grade: esc(r.grade || ''),
      country: esc(r.country || ''), description: esc(r.description || ''), photoUrls: r.photoUrls || [],
      videoUrl: null, authorId: user.id, authorName: user.name, authorBusiness: user.businessName || '',
      createdAt: nowISO(), expiresAt: new Date(nowMs() + POST_LIFETIME_MS).toISOString(),
      viewCount: 0, shareCount: 0, whatsappClicks: 0, likes: [], featured: false, highlighted: false,
      urgentUntil: null, boost: null, sold: false, hidden: false, demo: false };
    listings.unshift(l); created.push(l);
  }
  save('listings');
  logActivity('bulk_upload', user.id, 'Bulk upload: ' + created.length + ' listings', {});
  sendJSON(res, 201, { ok: true, created: created.length, listings: created.map(l => listingPublic(l, req.user, req.viewerCountryIso)) });
});
route('POST', '/api/me/posts/bulk-delete', async (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
  const listings = load('listings');
  let n = 0;
  for (const l of listings) {
    if (ids.includes(l.id) && l.authorId === user.id && !l.deleted) { l.deleted = true; n++; }
  }
  save('listings');
  sendJSON(res, 200, { ok: true, deleted: n });
});
route('GET', '/api/me/posts/export', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  const list = load('listings').filter(l => l.authorId === user.id && !l.deleted);
  const escCsv = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const rows = [['Title', 'Board', 'Category', 'Brand', 'Model', 'Quantity', 'Grade', 'Country', 'Views', 'Created', 'Expires', 'Sold'].map(escCsv).join(',')];
  for (const l of list) rows.push([l.title, l.board, l.category, l.brand, l.model, l.quantity, l.grade, l.country, l.viewCount, l.createdAt, l.expiresAt, l.sold ? 'Yes' : 'No'].map(escCsv).join(','));
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="my-posts.csv"' });
  res.end(rows.join('\n'));
});

/* ------------------------------------------------------------------ */
/* Static serving + SPA fallback                                       */
/* ------------------------------------------------------------------ */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.pdf': 'application/pdf',
  '.woff2': 'font/woff2', '.woff': 'font/woff' };
/* Performance: gzip text assets (app.js 174KB -> ~45KB) + cache headers.
   HTML is no-cache so deploys show at once; js/css/images cache 1 day.
   Gzipped buffers are cached in memory keyed by file mtime. */
const GZIP_TYPES = new Set(['.html', '.js', '.css', '.json', '.svg', '.xml', '.txt', '.md']);
/* Agent-native discoverability (AI visibility): Content-Signal states how
   content may be used; the Link header advertises llms.txt + the Markdown
   alternate of the homepage (RFC 8288). */
const CONTENT_SIGNAL = 'search=yes, ai-train=no';
const AGENT_LINK = '<https://jnplaptop.shop/llms.txt>; rel="llms", <https://jnplaptop.shop/home.md>; rel="alternate"; type="text/markdown"';
/* Known client-side (SPA) routes — clean URLs that must still get the app
   shell with 200. Anything else that is not a real file is a real 404. */
const SPA_ROUTES = new Set(['board', 'listing', 'categories', 'category', 'top', 'post', 'bulk', 'login', 'signup', 'membership', 'plans', 'chat', 'members', 'member', 'me', 'notifications', 'admin', 'page', 'articles', 'article', 'forum', 'groups']);
const _gzipCache = {};
function serveFile(req, res, filePath) {
  try {
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return false;
    const ext = path.extname(filePath).toLowerCase();
    const stat = fs.statSync(filePath);
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
    // Speed (2026-11-29): versioned assets (?v=) are immutable — cache 1 year.
    // Unversioned files keep 1 day so a changed file is picked up quickly.
    const isVersioned = req && req.url && /[?&]v=[\w.-]+/.test(req.url);
    headers['Cache-Control'] = ext === '.html' ? 'no-cache' : (isVersioned ? 'public, max-age=31536000, immutable' : 'public, max-age=86400');
    if (ext === '.html') { headers['Content-Signal'] = CONTENT_SIGNAL; headers['Link'] = AGENT_LINK; }
    const isHead = req && req.method === 'HEAD';
    const acceptGzip = req && req.headers && /gzip/.test(req.headers['accept-encoding'] || '');
    if (GZIP_TYPES.has(ext) && acceptGzip && stat.size > 512 && stat.size <= 2 * 1024 * 1024) {
      const key = filePath + ':' + stat.mtimeMs;
      let buf = _gzipCache[key];
      if (!buf) {
        buf = _gzipCache[key] = zlib.gzipSync(fs.readFileSync(filePath));
        if (Object.keys(_gzipCache).length > 40) { for (const k of Object.keys(_gzipCache)) if (k !== key) delete _gzipCache[k]; }
      }
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
      headers['Content-Length'] = buf.length;
      res.writeHead(200, headers);
      if (!isHead) res.end(buf); else res.end();
      return true;
    }
    headers['Content-Length'] = stat.size;
    res.writeHead(200, headers);
    if (!isHead) fs.createReadStream(filePath).pipe(res); else res.end();
    return true;
  } catch (e) { return false; }
}

/* Server-rendered article pages (SEO): Google treats the SPA shell as a
   Soft 404 when the article only appears after JS + API calls, and the
   canonical was wrong (/articles) until the async render finished. So for
   /articles/<slug> and /article/<slug> the server injects the article's
   title, description, canonical and full body into the HTML before sending
   it — crawlers see a real article page with no JS. Unknown slugs get a
   real 404 instead of the shell. */
function escHtml(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function serveArticleSSR(req, res, slug) {
  try {
    const p = path.join(PUBLIC_DIR, 'data', 'articles.json');
    if (!fs.existsSync(p)) return false;
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    const list = Array.isArray(parsed) ? parsed : (parsed.articles || []);
    const a = list.find(x => x.slug === slug);
    if (!a) return 'notfound';
    let html = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
    const url = 'https://jnplaptop.shop/articles/' + a.slug;
    const title = escHtml(a.title) + ' | JNP Laptop';
    const desc = escHtml(String(a.excerpt || a.title).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 155));
    html = html.replace(/<title>.*?<\/title>/, '<title>' + title + '</title>');
    html = html.replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + desc + '">');
    html = html.replace(/<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="' + url + '">');
    html = html.replace(/<meta property="og:title" content="[^"]*">/, '<meta property="og:title" content="' + escHtml(a.title) + '">');
    html = html.replace(/<meta property="og:description" content="[^"]*">/, '<meta property="og:description" content="' + desc + '">');
    html = html.replace(/<meta property="og:url" content="[^"]*">/, '<meta property="og:url" content="' + url + '">');
    html = html.replace(/<meta property="og:type" content="[^"]*">/, '<meta property="og:type" content="article">');
    html = html.replace(/<meta name="twitter:title" content="[^"]*">/, '<meta name="twitter:title" content="' + escHtml(a.title) + '">');
    html = html.replace(/<meta name="twitter:description" content="[^"]*">/, '<meta name="twitter:description" content="' + desc + '">');
    html = html.replace(/<h1 id="staticH1" class="sr-only">.*?<\/h1>/, '');
    const body = '<h1>' + escHtml(a.title) + '</h1><p class="muted">' + escHtml(a.category || '') + ' · ' + escHtml(a.date || '') + '</p><article class="page-body" data-slug="' + escHtml(a.slug) + '">' + (a.bodyHtml || '') + '</article><p><a href="/articles">← All articles</a></p>';
    html = html.replace('<main id="app" aria-live="polite"></main>', '<main id="app" aria-live="polite">' + body + '</main>');
    const ld = '<script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org', '@type': 'Article', headline: a.title, datePublished: a.date || undefined, author: { '@type': 'Organization', name: 'JNP Laptop' }, publisher: { '@type': 'Organization', name: 'JNP Laptop', url: 'https://jnplaptop.shop' } }) + '</script>';
    html = html.replace('</head>', ld + '</head>');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Signal': CONTENT_SIGNAL, 'Link': AGENT_LINK });
    if (req.method === 'HEAD') res.end(); else res.end(html);
    return true;
  } catch (e) { return false; }
}

async function handle(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    // Canonical host: www.jnplaptop.shop always redirects to jnplaptop.shop,
    // so www and non-www never show different cached versions of the site.
    if ((req.method === 'GET' || req.method === 'HEAD') && (req.headers.host || '').toLowerCase() === 'www.jnplaptop.shop') {
      res.writeHead(301, { 'Location': 'https://jnplaptop.shop' + pathname + url.search, 'Cache-Control': 'no-cache' });
      return res.end();
    }
    req.query = Object.fromEntries(url.searchParams.entries());
    req.user = getSessionUser(req);
    // Viewer region (from the browser's timezone, sent by the app as x-viewer-tz).
    // Used to decide whose phone number a listing shows: a viewer in the SAME
    // country as the listing sees the seller's number; a viewer in another
    // country sees the owner's number instead. No header (old cached app) =
    // unknown country, so the rule is not applied (current behaviour).
    req.viewerTz = String(req.headers['x-viewer-tz'] || '');
    req.viewerCountryIso = isoForTimezone(req.viewerTz);
    if (req.method === 'GET' && pathname.startsWith('/uploads/')) {
      const file = path.join(UPLOADS_DIR, path.basename(decodeURIComponent(pathname)));
      if (serveFile(req, res, file)) return;
      return sendErr(res, 404, 'file not found');
    }
    // MCP Server Card endpoint — serves the same card published at
    // /.well-known/mcp/server-card.json (SEP-1649).
    if (req.method === 'GET' && pathname === '/mcp') {
      const card = path.join(PUBLIC_DIR, '.well-known', 'mcp', 'server-card.json');
      if (serveFile(req, res, card)) return;
      return sendErr(res, 404, 'server card not found');
    }
    // Dynamic ads.txt — uses the AdSense publisher ID from Admin → Settings
    // when set, so the owner never needs a redeploy to activate AdSense.
    // Without a real ID it serves a comment only — never a placeholder ID,
    // which Google would read as an unauthorized seller declaration.
    if (req.method === 'GET' && pathname === '/ads.txt') {
      const s = getSettings();
      const id = String(s.adsensePublisherId || 'pub-6263973502485982').trim();
      const body = /^pub-\d{16}$/.test(id) && id !== 'pub-0000000000000000'
        ? 'google.com, ' + id + ', DIRECT, f08c47fec0942fa0\n'
        : '# No AdSense publisher ID yet. Add the real google.com line after AdSense approval.\n';
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' });
      return res.end(body);
    }
    if (pathname.startsWith('/api/')) {
      const m = matchRoute(req.method, pathname);
      if (!m) return sendErr(res, 404, 'unknown API endpoint');
      if (req.method === 'POST' || req.method === 'PUT' || req.method === 'DELETE') {
        try { req.body = await readBody(req); } catch (e) { return sendErr(res, 400, e.message); }
      } else req.body = {};
      try { await m.fn(req, res, m.params); } catch (e) { console.error(e); return sendErr(res, 500, 'server error'); }
      return;
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      // maintenance mode (public pages show the message; API stays up)
      const s = getSettings();
      if (s.maintenanceMode && pathname !== '/api/health') {
        res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8' });
        return req.method === 'HEAD' ? res.end() : res.end('<!doctype html><html><head><title>We will be back soon — JNP Laptop</title></head><body style="font-family:sans-serif;text-align:center;padding:80px 20px"><h1>We will be back soon</h1><p>' + (s.maintenanceMessage || 'JNP Laptop is under maintenance. Please check back shortly.') + '</p></body></html>');
      }
      // Agent-native: serve Markdown when an agent asks for it (Accept: text/markdown).
      if ((req.headers.accept || '').includes('text/markdown') && pathname === '/') {
        const md = path.join(PUBLIC_DIR, 'home.md');
        if (serveFile(req, res, md)) return;
      }
      // Calculators (static SEO pages in public/calculators/) — clean URLs:
      // /calculators and /calculators/<slug> (no .html in the address bar).
      if (pathname === '/calculators' || pathname === '/calculators/') {
        if (serveFile(req, res, path.join(PUBLIC_DIR, 'calculators', 'index.html'))) return;
      }
      const calcMatch = pathname.match(/^\/calculators\/([a-z0-9-]+)\/?$/);
      if (calcMatch) {
        if (serveFile(req, res, path.join(PUBLIC_DIR, 'calculators', calcMatch[1] + '.html'))) return;
      }
      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const safe = path.normalize(path.join(PUBLIC_DIR, rel));
      if (!safe.startsWith(PUBLIC_DIR)) return sendErr(res, 403, 'forbidden');
      if (serveFile(req, res, safe)) return;
      // SPA fallback — only for known client-side routes. Anything else is a
      // genuinely missing page and must return a real 404 (agents treat
      // HTTP 200 as "this page exists").
      const firstSeg = pathname.split('/').filter(Boolean)[0] || '';
      const secondSeg = pathname.split('/').filter(Boolean)[1] || '';
      if ((firstSeg === 'articles' || firstSeg === 'article') && secondSeg) {
        const r = serveArticleSSR(req, res, decodeURIComponent(secondSeg));
        if (r === true) return;
        if (r === 'notfound') {
          res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Signal': CONTENT_SIGNAL });
          if (req.method === 'HEAD') return res.end();
          return res.end('<!doctype html><html lang="en"><head><meta charset="UTF-8"><title>Page not found — JNP Laptop</title><meta name="robots" content="noindex, follow"></head><body style="font-family:sans-serif;text-align:center;padding:80px 20px"><h1>Page not found</h1><p>The page you are looking for does not exist or was moved.</p><p><a href="/">← Back to JNP Laptop home</a></p></body></html>');
        }
      }
      if (SPA_ROUTES.has(firstSeg)) {
        const index = path.join(PUBLIC_DIR, 'index.html');
        if (fs.existsSync(index)) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Signal': CONTENT_SIGNAL, 'Link': AGENT_LINK }); if (req.method === 'HEAD') res.end(); else fs.createReadStream(index).pipe(res); return; }
      }
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Signal': CONTENT_SIGNAL });
      if (req.method === 'HEAD') return res.end();
      return res.end('<!doctype html><html lang="en"><head><meta charset="UTF-8"><title>Page not found — JNP Laptop</title><meta name="robots" content="noindex, follow"></head><body style="font-family:sans-serif;text-align:center;padding:80px 20px"><h1>Page not found</h1><p>The page you are looking for does not exist or was moved.</p><p><a href="/">← Back to JNP Laptop home</a></p></body></html>');
    }
    sendErr(res, 404, 'not found');
  } catch (e) {
    console.error(e);
    try { sendErr(res, 500, 'server error'); } catch (e2) {}
  }
}

seed();
sweeper();
setInterval(sweeper, 10 * 60 * 1000);
const server = http.createServer(handle);
server.listen(PORT, HOST, () => {
  console.log('JNP Laptop backend listening on http://' + HOST + ':' + PORT);
});
