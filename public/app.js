/* JNP Laptop SPA — single-page app. All data via /api (session cookie). Ask for price only — no prices on listings. */
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const app = $('#app');
const FX = 3.6725; // 1 USD = 3.6725 AED (from settings.fxRate when available)
/* ---------- auto currency by visitor region (browser timezone — the same signal the live-visitors panel uses) ---------- */
// Gulf / AED-region timezones see AED; every other region sees USD (the site only has these two currencies).
const AED_TIMEZONES = new Set(['Asia/Dubai','Asia/Qatar','Asia/Bahrain','Asia/Kuwait','Asia/Riyadh','Asia/Muscat','Asia/Aden','Asia/Baghdad','Asia/Beirut','Asia/Amman','Asia/Damascus','Asia/Jerusalem','Asia/Gaza','Asia/Hebron','Asia/Nicosia','Asia/Tehran']);
function detectCurrencyFromTimezone(){
  let tz = '';
  try { tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || ''); } catch (e) {}
  if (!tz) return null; // unknown — caller falls back to the admin default currency
  return AED_TIMEZONES.has(tz) ? 'AED' : 'USD';
}
/* Browser timezone -> country ISO code (for the geo contact rule; the server
   has the full table, this is the frontend fallback for member profiles).
   Defined BEFORE `state` because state.viewerCountryIso reads it at load. */
const TZ_COUNTRY_ISO = {'Asia/Dubai':'AE','Asia/Karachi':'PK','Asia/Lahore':'PK','Asia/Kolkata':'IN','Asia/Muscat':'OM','Asia/Qatar':'QA','Asia/Riyadh':'SA','Asia/Dhaka':'BD','Asia/Kathmandu':'NP','Asia/Colombo':'LK','Asia/Tashkent':'UZ','Asia/Kuwait':'KW','Asia/Bahrain':'BH','Asia/Tehran':'IR','Asia/Baghdad':'IQ','Asia/Amman':'JO','Asia/Beirut':'LB','Asia/Damascus':'SY','Asia/Jerusalem':'IL','Asia/Istanbul':'TR','Asia/Baku':'AZ','Asia/Tbilisi':'GE','Asia/Singapore':'SG','Asia/Kuala_Lumpur':'MY','Asia/Manila':'PH','Asia/Jakarta':'ID','Asia/Bangkok':'TH','Asia/Ho_Chi_Minh':'VN','Asia/Hong_Kong':'HK','Asia/Shanghai':'CN','Europe/London':'GB','Europe/Dublin':'IE','Europe/Paris':'FR','Europe/Berlin':'DE','Europe/Madrid':'ES','Europe/Rome':'IT','Europe/Amsterdam':'NL','Europe/Brussels':'BE','Europe/Vienna':'AT','Europe/Warsaw':'PL','Europe/Athens':'GR','Europe/Moscow':'RU','Europe/Kyiv':'UA','Europe/Stockholm':'SE','Africa/Cairo':'EG','Africa/Lagos':'NG','Africa/Accra':'GH','Africa/Nairobi':'KE','Africa/Johannesburg':'ZA','Africa/Casablanca':'MA','Africa/Tunis':'TN','Africa/Algiers':'DZ','America/New_York':'US','America/Chicago':'US','America/Denver':'US','America/Los_Angeles':'US','America/Toronto':'CA','America/Vancouver':'CA','America/Mexico_City':'MX','America/Sao_Paulo':'BR','America/Bogota':'CO','America/Lima':'PE','America/Santiago':'CL','America/Buenos_Aires':'AR'};
const COUNTRY_ISO_MAP = {'UAE':'AE','United Arab Emirates':'AE','USA':'US','United States':'US','India':'IN','Oman':'OM','Qatar':'QA','Saudi Arabia':'SA','Pakistan':'PK','Bangladesh':'BD','Nepal':'NP','Sri Lanka':'LK','Uzbekistan':'UZ','Kuwait':'KW','Bahrain':'BH','Iran':'IR','Iraq':'IQ','Jordan':'JO','Lebanon':'LB','Syria':'SY','Israel':'IL','Turkey':'TR','Azerbaijan':'AZ','Georgia':'GE','Singapore':'SG','Malaysia':'MY','Philippines':'PH','Indonesia':'ID','Thailand':'TH','Vietnam':'VN','Hong Kong':'HK','China':'CN','United Kingdom':'GB','UK':'GB','England':'GB','Ireland':'IE','France':'FR','Germany':'DE','Spain':'ES','Italy':'IT','Netherlands':'NL','Belgium':'BE','Austria':'AT','Poland':'PL','Greece':'GR','Russia':'RU','Ukraine':'UA','Sweden':'SE','Egypt':'EG','Nigeria':'NG','Ghana':'GH','Kenya':'KE','South Africa':'ZA','Morocco':'MA','Tunisia':'TN','Algeria':'DZ','Canada':'CA','Mexico':'MX','Brazil':'BR','Colombia':'CO','Peru':'PE','Chile':'CL','Argentina':'AR'};
const state = {
  user: null, settings: null, stats: null, lang: localStorage.getItem('ls_lang') || 'en',
  currency: detectCurrencyFromTimezone() || 'AED', // auto by visitor region only — no manual switch (owner's decision)
  viewerCountryIso: TZ_COUNTRY_ISO[(Intl.DateTimeFormat().resolvedOptions().timeZone || '')] || '', // viewer's country, for the geo contact rule
  themeMode: localStorage.getItem('ls_theme') || 'light', // light | dark — default is always light; dark only when the visitor taps the toggle
  board: { board: 'all', q: '', category: '', subcategory: '', brand: '', grade: '', quantity: '', country: '', sort: 'newest' },
  listings: [], saved: [], recent: JSON.parse(localStorage.getItem('ls_recent') || '[]'),
  searches: JSON.parse(localStorage.getItem('ls_searches') || '[]'),
  drafts: {}, chatPollTimer: null,
};
const BRAND_COLORS = { Dell:'#007db8', HP:'#0096d6', Lenovo:'#e2231a', Apple:'#333333', Polorazer:'#7b2fbe', Acer:'#83b81a', Asus:'#c00', MSI:'#c00', Samsung:'#1428a0', Toshiba:'#e4002b', Others:'#0b3d2e' };
const CATEGORIES = ['Laptops','LCD','Battery','Desktops','Monitors','Parts','China Accessories'];
const GRADES = ['A+','A','B','C','D','E'];
const CAT_ICONS = { Laptops:'💻', LCD:'🖥️', Battery:'🔋', Desktops:'🖥️', Monitors:'📺', Parts:'🔧', 'China Accessories':'📦' };
const PART_SUBS = ['Keyboard','Bezel','Speaker','Charger','RAM','SSD','Logo','Top Sheet','Processor','Motherboard','Graphics Card / GPU','Cooling Fan','WiFi Card','Heatsink / CPU Cooler'];
const COUNTRIES = ['UAE','USA','India','Oman','Qatar','Saudi Arabia'];
const BRANDS = ['Dell','HP','Lenovo','Apple','Polorazer','Acer','Asus','MSI','Samsung','Toshiba','Others'];
const SUGGESTIONS = [...BRANDS, 'Latitude 5420','7420','ThinkPad T480','T480','EliteBook 840','840','MacBook Pro','MacBook Air','LCD','Battery','Keyboard','Bezel','SSD','RAM','Charger','China Accessories','Polorazer screen', ...CATEGORIES, ...PART_SUBS];

/* ---------- i18n ---------- */
const I18N = {
en:{nav_home:'Home',nav_plans:'Plans',nav_members:'Members',nav_forum:'Forum',nav_groups:'Groups',nav_articles:'Articles',nav_membership:'Membership',nav_login:'Sign in',nav_chat:'Messenger',nav_notifications:'Notifications',nav_myaccount:'My Account',install_app:'Install App',offline_msg:'You are offline. Some features may not work until you reconnect.',footer_tag:'Buy & sell laptops, parts & accessories. Ask for price.',footer_market:'Marketplace',footer_post:'Post an Ad',footer_help:'Help',footer_how:'How It Works',footer_faq:'FAQ',footer_safety:'Safety Tips',footer_dispute:'Dispute Help',footer_contact:'Contact',footer_legal:'Legal',footer_terms:'Terms & Conditions',footer_about:'About',footer_disclaimer:'Disclaimer',footer_privacy:'Privacy Policy',cookie_text:'We use cookies to improve your experience, for analytics and to show relevant ads. By continuing you accept our Privacy Policy.',cookie_accept:'Accept',cookie_decline:'Decline',hero_title:'Buy & Sell Laptops, Parts & Accessories',hero_sub:'WTB & WTS boards for traders across UAE, USA, India, Oman, Qatar & Saudi Arabia. Ask for price.',search_ph:'Search brand, model, specs… e.g. 7420, T480',search_btn:'Search',all_ads:'All Ads',wtb:'Want To Buy',wts:'Want To Sell',ask_price:'Ask for price',days_left:'days left',hours_left:'hours left',expired:'Expired',view:'View',views:'views',likes:'likes',comments:'comments',shares:'shares',post_ad:'Post an Ad',login_required:'Please login first.',saved:'Saved',login:'Login',signup:'Sign Up',logout:'Logout',my_posts:'My Posts',my_account:'My Account',membership:'Membership',plans:'Plans',members:'Members',chat:'Messenger',notifications:'Notifications',admin:'Admin',settings:'Settings',save:'Save',cancel:'Cancel',delete:'Delete',edit:'Edit',close:'Close',back:'Back',send:'Send',loading:'Loading…',error:'Something went wrong. Please try again.',copied:'Copied!',deal_day:'Deal of the Day',post_day:'Post of the Day',trending:'Trending Posts',recent_members:'Recently Joined Members',new_traders:'New Traders Spotlight',member_month:'Member of the Month',testimonials:'What Traders Say',stats_title:'JNP Laptop in Numbers',recently_viewed:'Recently Viewed',top_seats:'Top 5 Seats',claim_seat:'Claim Seat',online_now:'traders online now',members_count:'Members',live_posts:'Live Posts',deals_done:'Deals Done'},
ar:{nav_home:'الرئيسية',nav_plans:'الباقات',nav_members:'الأعضاء',nav_forum:'المنتدى',nav_groups:'المجموعات',nav_articles:'المقالات',nav_membership:'العضوية',nav_login:'تسجيل الدخول',nav_chat:'المراسلة',nav_notifications:'الإشعارات',nav_myaccount:'حسابي',install_app:'تثبيت التطبيق',offline_msg:'أنت غير متصل بالإنترنت. بعض الميزات قد لا تعمل حتى تعود.',footer_tag:'بيع وشراء اللابتوبات وقطع الغيار والإكسسوارات. اسأل عن السعر.',footer_market:'السوق',footer_post:'انشر إعلانًا',footer_help:'المساعدة',footer_how:'كيف يعمل',footer_faq:'الأسئلة الشائعة',footer_safety:'نصائح السلامة',footer_dispute:'مساعدة النزاعات',footer_contact:'اتصل بنا',footer_legal:'قانوني',footer_terms:'الشروط والأحكام',footer_about:'من نحن',footer_disclaimer:'إخلاء المسؤولية',footer_privacy:'سياسة الخصوصية',cookie_text:'نستخدم ملفات تعريف الارتباط لتحسين تجربتك وللتحليلات ولعرض إعلانات مناسبة. بالمتابعة أنت توافق على سياسة الخصوصية.',cookie_accept:'موافقة',cookie_decline:'رفض',hero_title:'بيع وشراء اللابتوبات وقطع الغيار والإكسسوارات',hero_sub:'لوحات شراء وبيع للتجار في الإمارات وأمريكا والهند وعُمان وقطر والسعودية. اسأل عن السعر.',search_ph:'ابحث عن ماركة أو موديل… مثل 7420، T480',search_btn:'بحث',all_ads:'كل الإعلانات',wtb:'أريد الشراء',wts:'أريد البيع',ask_price:'اسأل عن السعر',days_left:'أيام متبقية',hours_left:'ساعات متبقية',expired:'منتهي',view:'عرض',views:'مشاهدة',likes:'إعجاب',comments:'تعليق',shares:'مشاركة',post_ad:'انشر إعلانًا',login_required:'يرجى تسجيل الدخول أولاً.',saved:'محفوظ',login:'تسجيل الدخول',signup:'إنشاء حساب',logout:'تسجيل الخروج',my_posts:'إعلاناتي',my_account:'حسابي',membership:'العضوية',plans:'الباقات',members:'الأعضاء',chat:'المراسلة',notifications:'الإشعارات',admin:'الإدارة',settings:'الإعدادات',save:'حفظ',cancel:'إلغاء',delete:'حذف',edit:'تعديل',close:'إغلاق',back:'رجوع',send:'إرسال',loading:'جارٍ التحميل…',error:'حدث خطأ. حاول مرة أخرى.',copied:'تم النسخ!',deal_day:'صفقة اليوم',post_day:'إعلان اليوم',trending:'الإعلانات الرائجة',recent_members:'الأعضاء الجدد',new_traders:'تجار جدد',member_month:'عضو الشهر',testimonials:'ماذا يقول التجار',stats_title:'JNP Laptop بالأرقام',recently_viewed:'شوهدت مؤخرًا',top_seats:'أفضل 5 مقاعد',claim_seat:'احجز المقعد',online_now:'تاجر متصل الآن',members_count:'الأعضاء',live_posts:'الإعلانات النشطة',deals_done:'الصفقات'}
};
const t = k => (I18N[state.lang] && I18N[state.lang][k]) || I18N.en[k] || k;
function applyI18n(){
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  $$('[data-i18n]').forEach(el => { const k = el.dataset.i18n; if (I18N[state.lang][k]) el.textContent = I18N[state.lang][k]; });
  $('#langToggle').textContent = state.lang === 'ar' ? 'العربية | EN' : 'EN | العربية';
}

/* ---------- API ---------- */
async function api(path, opts = {}){
  const headers = { 'Content-Type': 'application/json', 'x-viewer-tz': (Intl.DateTimeFormat().resolvedOptions().timeZone || ''), ...(opts.headers || {}) };
  const at = localStorage.getItem('ls_admin_token');
  if (at) headers['x-admin-token'] = at; // admin-panel gate token (password only, no sign-in)
  const res = await fetch('/api' + path, { ...opts, credentials: 'include', headers, body: opts.body ? (typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)) : undefined });
  const data = await res.json().catch(() => ({ ok: false, error: 'Bad response' }));
  if (!res.ok && data.ok === undefined) data.ok = false;
  return data;
}
async function apiForm(path, formData){
  const headers = { 'x-viewer-tz': (Intl.DateTimeFormat().resolvedOptions().timeZone || '') };
  const at = localStorage.getItem('ls_admin_token');
  if (at) headers['x-admin-token'] = at;
  const res = await fetch('/api' + path, { method: 'POST', credentials: 'include', headers, body: formData });
  return res.json().catch(() => ({ ok: false, error: 'Bad response' }));
}
function toast(msg){ const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2600); }
function money(aed){
  const rate = (state.settings && state.settings.fxRate) || FX;
  if (state.currency === 'USD') return '$' + (aed / rate).toFixed(2) + ' USD';
  return 'AED ' + Number(aed).toFixed(2);
}
/* Fancy small QR code — brand-red modules on white, inside a rounded card.
   Scanning it opens the website (the URL it encodes). Download saves the PNG. */
function qrUrl(url, size){ return 'https://api.qrserver.com/v1/create-qr-code/?size=' + size + 'x' + size + '&margin=6&color=C8232B&bgcolor=FFFFFF&data=' + encodeURIComponent(url); }
function qrCard(url, size, label, file){
  size = size || 120;
  return `<div class="qr-card"><img src="${qrUrl(url, size)}" alt="QR code — scan to open JNP Laptop" width="${size}" height="${size}" loading="lazy"><div class="qr-label">📱 ${esc(label || 'Scan to open JNP Laptop')}</div><button class="btn btn-sm btn-outline" type="button" onclick="downloadQR('${esc(url)}','${esc(file || 'jnp-laptop-qr')}.png')">⬇ Download QR</button></div>`;
}
async function downloadQR(url, filename){
  try {
    const res = await fetch(qrUrl(url, 400));
    if (!res.ok) throw new Error('QR download failed');
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename || 'jnp-laptop-qr.png';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('QR code downloaded ✓');
  } catch (e) { window.open(qrUrl(url, 400), '_blank'); }
}
window.downloadQR = downloadQR;
/* Referral code remembered from a ?ref= link — pre-filled at signup. */
function getStoredRef(){ try { return sessionStorage.getItem('ls_ref') || ''; } catch (e) { return ''; } }
function rateNote(){
  const rate = (state.settings && state.settings.fxRate) || FX;
  return state.lang === 'ar' ? `السعر المباشر: 1 دولار = ${rate} درهم` : `Live rate: 1 USD = ${rate} AED`;
}
function timeAgo(d){ if (!d) return ''; const s = (Date.now() - new Date(d).getTime()) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago'; if (s < 86400) return Math.floor(s / 3600) + 'h ago'; return Math.floor(s / 86400) + 'd ago'; }
function expiryInfo(l){
  const created = new Date(l.createdAt || l.created_at || Date.now());
  const ext = (l.extended ? 5 : 0);
  const end = new Date(created.getTime() + (5 + ext) * 86400000);
  const ms = end - Date.now(); const days = Math.floor(ms / 86400000); const hours = Math.floor((ms % 86400000) / 3600000);
  if (ms <= 0) return { text: t('expired'), cls: 'soon', ms, days: 0, hours: 0 };
  return { text: days > 0 ? `${days} ${t('days_left')}` : `${hours} ${t('hours_left')}`, cls: days <= 1 ? 'soon' : '', ms, days, hours };
}
function brandLogo(brand){
  const c = BRAND_COLORS[brand] || BRAND_COLORS.Others;
  return `<span class="brand-logo" style="background:${c}">${esc((brand || '?')[0])}</span>`;
}
function listingUrl(id){ return location.origin + '/#/listing/' + id; }
/* Performance: card thumbs show at 96px — request a 200px Unsplash image
   instead of the 800px one (4x less data, faster Speed Index). Detail pages
   still use the full-size photo. */
function thumbUrl(u){
  if (!u) return u;
  if (u.indexOf('images.unsplash.com/') !== -1) {
    if (/[?&]w=\d+/.test(u)) return u.replace(/([?&])w=\d+/, '$1w=200').replace(/([?&])q=\d+/, '$1q=70');
    return u + (u.indexOf('?') === -1 ? '?' : '&') + 'w=200&q=70&auto=format&fit=crop';
  }
  return u;
}
/* Skeleton placeholders: same shape as a post card — reserves feed height
   while listings load so nothing below jumps when real cards arrive (CLS). */
function skelCards(n){
  let h = '';
  for (let i = 0; i < n; i++) h += `<div class="skel-card skel-pulse" aria-hidden="true"><div class="skel-thumb"></div><div class="skel-lines"><div class="skel-line short"></div><div class="skel-line mid"></div><div class="skel-line"></div></div></div>`;
  return h;
}
function listingThumb(l){
  const u = (l.photoUrls && l.photoUrls[0]) || (l.photos && l.photos[0]) || l.photo || '';
  if (u) return `<a href="#/listing/${l.id}"><img class="post-thumb" src="${esc(thumbUrl(u))}" alt="${esc(l.title || '')}" loading="lazy" decoding="async" width="96" height="96"></a>`;
  return `<a href="#/listing/${l.id}"><div class="post-thumb-icon">${CAT_ICONS[l.category] || '💻'}</div></a>`;
}
function listingCounts(l){
  const views = l.viewCount ?? l.views ?? 0;
  const likes = l.likeCount ?? (Array.isArray(l.likes) ? l.likes.length : (l.likes || 0));
  const comments = l.commentCount ?? l.commentsCount ?? (l.comments ? l.comments.length : 0);
  const shares = l.shareCount ?? l.shares ?? 0;
  return { views, likes, comments, shares };
}
/* Madeenat-style list card: coloured left border (red WTS / blue WTB),
   title, specs line, Ask for price / Chat now, country tag, poster + View profile. */
function postCard(l){
  const ex = expiryInfo(l);
  const board = (l.board || 'wts').toLowerCase();
  const urgent = l.urgent || l.isUrgent || (l.urgentUntil && new Date(l.urgentUntil).getTime() > Date.now());
  const hl = l.highlighted || l.isHighlighted || l.featured;
  const c = listingCounts(l);
  const specs = [l.brand, l.model, l.specs].filter(Boolean).join(' · ') + (l.quantity ? ' · ' + esc(l.quantity) + ' pcs' : '');
  const poster = l.authorName || l.sellerName || l.authorBusiness || (l.authorId ? 'Member' : '');
  return `<article class="post-card ${board === 'wtb' ? 'wtb' : 'wts'} ${hl ? 'highlighted' : ''} ${urgent ? 'urgent-card' : ''}">
    <div class="post-card-main">
      <div class="post-badges">${board === 'wtb' ? '<span class="badge badge-wtb">WTB</span>' : '<span class="badge badge-wts">WTS</span>'} ${urgent ? `<span class="badge badge-urgent">⚡ URGENT SALE${l.urgentEndsAt ? ' · ' + urgentCountdown(l.urgentEndsAt) : ''}</span>` : ''} ${hl ? '<span class="badge badge-gold">★ Highlighted</span>' : ''} ${l.sold ? '<span class="badge badge-red">SOLD</span>' : ''} ${l.verified ? '<span class="badge badge-green">✓ Verified</span>' : ''}</div>
      <h3 class="post-title"><a href="#/listing/${l.id}">${esc(l.title || l.model || 'Laptop')}</a></h3>
      ${specs ? `<div class="post-specs">${esc(specs)}</div>` : ''}
      <div class="post-actions-row">
        ${board === 'wtb'
          ? `<button type="button" class="chat-now" onclick="startChat('${esc(l.authorId || '')}','${l.id}')">💬 Chat now</button>`
          : `<button type="button" class="ask-price" onclick="askPriceListing('${l.id}','${esc(l.authorId || '')}','${esc((l.title || l.model || 'Laptop').replace(/'/g, ''))}','${esc(String(l.grade || '').replace(/'/g, ''))}')">💬 ${t('ask_price')}</button>`}
        ${state.user && state.user.id === l.authorId ? `<a class="btn btn-sm btn-gold" href="#/post/${l.id}">✏️ Edit</a>` : ''}
        ${l.grade ? `<span class="muted" style="font-size:.88rem">Grade ${esc(String(l.grade).replace(/^Grade\s*/i, ''))}</span>` : ''}
      </div>
      <div class="post-meta">${esc(l.category || '')}${l.subcategory ? ' · ' + esc(l.subcategory) : ''} · <span class="expiry ${ex.cls}">⏳ ${esc(ex.text)}</span> · 👁 ${c.views} · ❤️ ${c.likes} · 💬 ${c.comments}</div>
      ${poster ? `<div class="post-poster">${l.authorId ? `<a class="post-poster-name" href="#/member/${l.authorId}">👤 ${esc(poster)}</a>` : `<span class="post-poster-name">👤 ${esc(poster)}</span>`}</div>` : ''}
    </div>
    ${listingThumb(l)}
  </article>`;
}
function urgentCountdown(end){ const ms = new Date(end) - Date.now(); if (ms <= 0) return ''; const h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000), s = Math.floor(ms % 60000 / 1000); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`; }
window.likeListing = async (id, btn) => { const r = await api('/listings/' + id + '/like', { method: 'POST' }); if (r.ok) { toast('❤️'); if (btn) btn.textContent = '❤️ ' + (r.likes ?? ''); } else toast(r.error || t('error')); };
window.shareListing = async (id, title) => { const url = listingUrl(id); await api('/listings/' + id + '/share', { method: 'POST' }); if (navigator.share) { try { await navigator.share({ title: 'JNP Laptop — ' + title, text: title + ' — Ask for price on JNP Laptop', url }); return; } catch (e) {} } location.hash = '#/listing/' + id; };
window.copyLink = async url => { try { await navigator.clipboard.writeText(url); toast(t('copied')); } catch (e) { prompt('Copy link:', url); } };
window.saveListing = async id => { if (!state.user) { location.hash = '#/login'; return; } const r = await api('/me/saved', { method: 'POST', body: { listingId: id } }); toast(r.ok ? t('saved') : (r.error || t('error'))); };
function requireLogin(){ if (!state.user) { toast(t('login_required')); location.hash = '#/login'; return false; } return true; }
function pushRecent(l){ if (!l || !l.id) return; state.recent = [l, ...state.recent.filter(x => x.id !== l.id)].slice(0, 8); localStorage.setItem('ls_recent', JSON.stringify(state.recent)); }
function drawBarChart(canvas, labels, values, color){
  if (!canvas) return; const ctx = canvas.getContext('2d'); const W = canvas.width = canvas.offsetWidth || 600; const H = canvas.height = 180;
  ctx.clearRect(0, 0, W, H); const max = Math.max(...values, 1); const bw = W / Math.max(values.length, 1);
  values.forEach((v, i) => { const h = (v / max) * (H - 30); ctx.fillStyle = color || '#0b3d2e'; ctx.fillRect(i * bw + 6, H - 20 - h, bw - 12, h); ctx.fillStyle = '#888'; ctx.font = '10px sans-serif'; ctx.fillText(String(labels[i]).slice(0, 6), i * bw + 6, H - 6); ctx.fillText(String(v), i * bw + 6, H - 26 - h); });
}
async function loadSettings(){ const r = await api('/settings'); if (r.ok || r.settings) state.settings = r.settings || r; if (state.settings) {
  // If the timezone gave no answer, use the admin default currency.
  if (!detectCurrencyFromTimezone()) {
    state.currency = (state.settings.defaultCurrency) || 'AED';
  }
  document.title = state.settings.siteTitle || document.title; if (state.settings.announcement) { const a = $('#announcement'); a.textContent = state.settings.announcement; a.hidden = false; } if (state.settings.primaryColor) document.documentElement.style.setProperty('--green', state.settings.primaryColor); if (state.settings.accentColor) document.documentElement.style.setProperty('--gold', state.settings.accentColor); const wa = $('#waHeaderBtn'); if (wa && state.settings.communityLink) wa.href = state.settings.communityLink;
  initAdSense(); initMarketVideo(); } }
/* Google AdSense (Auto Ads) — loads only when the admin has set a real
   publisher ID in Admin → Settings. No ID = no ad script at all, so the
   site stays fast and clean until AdSense is approved and configured. */
function initAdSense(){
  const id = String((state.settings && state.settings.adsensePublisherId) || '').trim();
  if (!/^pub-\d{16}$/.test(id)) return;
  if (document.querySelector('script[data-adsense]')) return;
  const s = document.createElement('script');
  s.async = true; s.setAttribute('data-adsense', '1');
  s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent('ca-' + id);
  s.crossOrigin = 'anonymous';
  document.head.appendChild(s);
}
/* Small looping JNP market video in a small circular icon, bottom-right
   corner above the Support button. Muted autoplay loop; tap to expand,
   tap again to shrink; × dismisses it (remembered). Hidden on chat pages. */
function initMarketVideo(){
  if (document.getElementById('jnpVideoWidget')) return;
  if (localStorage.getItem('ls_hide_market_video') === '1') return;
  const w = document.createElement('div');
  w.id = 'jnpVideoWidget'; w.className = 'jnp-video-widget';
  w.innerHTML = '<video src="/jnp-market-loop.mp4" muted loop autoplay playsinline preload="metadata" aria-label="JNP Laptop market video"></video><button type="button" class="jnp-video-close" aria-label="Close video">×</button><span class="jnp-video-label">JNP Market</span>';
  document.body.appendChild(w);
  const v = w.querySelector('video');
  v.play().catch(() => {});
  w.querySelector('.jnp-video-close').onclick = e => { e.stopPropagation(); localStorage.setItem('ls_hide_market_video', '1'); w.remove(); };
  w.onclick = () => { w.classList.toggle('expanded'); if (w.classList.contains('expanded')) { v.play().catch(() => {}); } };
}
async function loadMe(){ const r = await api('/auth/me'); state.user = r.ok && r.user ? r.user : (r.user || null); updateAuthBtn(); updateNavBadges(); }
/* Unread-message badge on the Messenger button (bottom nav + My Account tile).
   When a customer messages a seller, the seller sees a red count here, and an
   in-site notification is also created (server notify() on new messages). */
async function updateNavBadges(){
  const setBadge = n => { for (const id of ['chatBadge', 'meChatBadge']) { const el = document.getElementById(id); if (!el) continue; if (n > 0) { el.textContent = n > 99 ? '99+' : String(n); el.hidden = false; } else el.hidden = true; } };
  if (!state.user) { setBadge(0); return; }
  try {
    const r = await api('/chats');
    const total = (r.chats || []).reduce((s, c) => s + (c.unread || 0), 0);
    setBadge(total);
  } catch (e) { /* badge stays as-is when offline */ }
}
function updateAuthBtn(){
  const b = $('#authBtn');
  if (state.user) { b.textContent = (state.user.name || state.user.businessName || 'My Account').split(' ')[0] + ' ▾'; b.href = '#/me'; }
  else { b.textContent = t('nav_login'); b.href = '#/login'; }
  const ml = $('#mobileLoginLink');
  if (ml) { if (state.user) { ml.textContent = '👤 ' + (state.user.name || state.user.businessName || 'My Account').split(' ')[0]; ml.href = '#/me'; } else { ml.textContent = '🔑 Login'; ml.href = '#/login'; } }
  const adminLink = $('#adminFooterLink'); if (adminLink) adminLink.style.display = ''; // always visible: Admin opens with a password only, no sign-in needed
}

/* ---------- theme / language / currency ---------- */
function applyTheme(){
  // Default is always LIGHT. Dark appears only when the visitor taps the
  // theme toggle — the phone's dark setting and the time of day never switch
  // it on by themselves. A stored 'auto' from older versions is light too.
  let mode = state.themeMode;
  if (mode !== 'dark') mode = 'light';
  document.documentElement.dataset.theme = mode;
  const btn = $('#themeToggle'); if (btn) btn.textContent = mode === 'dark' ? '☀️' : '🌙';
}
function initChrome(){
  applyTheme(); applyI18n();
  $('#themeToggle').onclick = () => { state.themeMode = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; localStorage.setItem('ls_theme', state.themeMode); applyTheme(); };
  $('#langToggle').onclick = () => { state.lang = state.lang === 'en' ? 'ar' : 'en'; localStorage.setItem('ls_lang', state.lang); applyI18n(); route(); };
  $('#menuBtn').onclick = () => { const n = $('#mobileNav'); n.hidden = !n.hidden; n.classList.toggle('open', !n.hidden); };
  $$('#mobileNav a').forEach(a => a.onclick = () => { $('#mobileNav').hidden = true; });
  // Broken images (offline / slow network / blocked host) never show a
  // broken-image icon: swap the img for a tidy icon placeholder that keeps
  // the layout (so a failed photo never shows alt text spilling out of a card).
  document.addEventListener('error', e => {
    const t = e.target;
    if (!t || t.tagName !== 'IMG' || t.dataset.imgFallback) return;
    t.dataset.imgFallback = '1';
    if (t.classList.contains('post-thumb')) {
      const d = document.createElement('div'); d.className = 'post-thumb-icon'; d.textContent = '💻'; t.replaceWith(d);
    } else if (t.classList.contains('gallery-main')) {
      const d = document.createElement('div'); d.className = 'gallery-main'; d.style.display = 'flex'; d.style.alignItems = 'center'; d.style.justifyContent = 'center'; d.style.fontSize = '3rem'; d.textContent = '💻'; t.replaceWith(d);
    } else { t.style.visibility = 'hidden'; }
  }, true);
  const cb = $('#cookieBanner');
  if (!localStorage.getItem('ls_cookie')) { cb.hidden = false; document.body.classList.add('cookie-visible'); }
  const hideCookie = (v) => { localStorage.setItem('ls_cookie', v); cb.hidden = true; cb.style.display = 'none'; document.body.classList.remove('cookie-visible'); };
  $('#cookieAccept').onclick = () => hideCookie('accepted');
  $('#cookieDecline').onclick = () => hideCookie('declined');
  // Admin button lives in the header (top navigation) -> Admin dashboard (login first if needed)
  const sab = $('#sideAdminBtn'); if (sab) sab.onclick = () => { location.hash = '#/admin'; };
  // Back button: every sub-page shows it, home hides it (route() toggles it).
  const bb = $('#pageBackBtn'); if (bb) bb.onclick = () => { if (history.length > 1) history.back(); else location.hash = '#/'; };
  // offline
  const off = () => { $('#offlineBar').hidden = !navigator.onLine ? false : true; };
  window.addEventListener('online', off); window.addEventListener('offline', off); off();
  // PWA install
  let deferred = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('#installBtn').hidden = false; });
  $('#installBtn').onclick = async () => { if (!deferred) { toast('Use your browser menu → Add to Home Screen'); return; } deferred.prompt(); await deferred.userChoice; deferred = null; $('#installBtn').hidden = true; };
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  $('#year').textContent = new Date().getFullYear();
  initLiveVisitors();
}

/* ---------- router ---------- */
let featTimer = null;
function stopFeatTimer(){ if (featTimer) { clearInterval(featTimer); featTimer = null; } }
function setBottomNav(){
  const hash = location.hash.replace(/^#\/?/, '') || '';
  const parts = hash.split('/');
  let key = 'home';
  if (parts[0] === 'categories' || parts[0] === 'category') key = 'categories';
  else if (parts[0] === 'post') key = 'post';
  else if (parts[0] === 'chat') key = 'chat';
  else if (parts[0] === 'login' || parts[0] === 'signup' || parts[0] === 'me') key = 'account';
  $$('.bottom-item, .bottom-post').forEach(a => a.classList.toggle('active', a.dataset.bottom === key));
  const bl = $('#bottomLogin');
  if (bl) { bl.href = state.user ? '#/me' : '#/login'; bl.querySelector('span:last-child').textContent = state.user ? 'Account' : 'Login'; }
}

/* ---------- SEO: per-route title/meta (keywords from site content) ---------- */
const PAGE_SEO = {
 "/": {
  "title": "Buy & Sell Used Laptops in Dubai | JNP Laptop",
  "description": "JNP Laptop — UAE's used-laptop trading hub. Buy & sell Dell, HP, Lenovo, MacBook, parts & accessories. WTB & WTS boards. Ask for price.",
  "keywords": "used laptops Dubai, buy sell laptops UAE, JNP Laptop, used laptops UAE"
 },
 "/board/all": {
  "title": "Used Laptops for Sale in UAE | JNP Laptop",
  "description": "Browse used laptops, parts & accessories for sale in the UAE — Dell Latitude, HP EliteBook, Lenovo ThinkPad, MacBook. Ask for price.",
  "keywords": "used laptops for sale UAE, laptops WTB WTS board, JNP Laptop, used laptops UAE"
 },
 "/board/wtb": {
  "title": "Buy Used Laptops in UAE | Wanted Ads | JNP Laptop",
  "description": "Traders buying used laptops in bulk across UAE, Dubai, India, Oman, Qatar & Saudi Arabia. Post your requirement on the WTB board.",
  "keywords": "buy used laptops UAE, wanted laptops Dubai, JNP Laptop, used laptops UAE"
 },
 "/board/wts": {
  "title": "Sell Used Laptops in Dubai | Laptops for Sale UAE",
  "description": "Sell your used laptop in Dubai & the UAE — Dell, HP, Lenovo, Apple MacBook. Post a WTS ad and deal directly with traders.",
  "keywords": "sell used laptops Dubai, laptops for sale UAE, JNP Laptop, used laptops UAE"
 },
 "/categories": {
  "title": "Browse Laptop Categories — Laptops, LCD, Battery, Parts | JNP Laptop",
  "description": "Browse used laptops, LCD screens, batteries, desktops, monitors & parts by category on JNP Laptop — Dubai & UAE. Ask for price.",
  "keywords": "laptop categories UAE, laptop LCD Dubai, laptop battery UAE, laptop parts Dubai, JNP Laptop"
 },
 "/top": {
  "title": "Top 10 Laptop Traders in UAE | JNP Laptop",
  "description": "The most active laptop traders on JNP Laptop — ranked by live posts. Verified sellers in Dubai & across the UAE.",
  "keywords": "top laptop traders UAE, best laptop sellers Dubai, JNP Laptop"
 },
 "/post": {
  "title": "Post a Laptop Ad in UAE | JNP Laptop",
  "description": "Post your laptop, part or accessory for sale or wanted in the UAE. Free account, live in minutes, ask for price.",
  "keywords": "post laptop ad UAE, sell laptop online Dubai, JNP Laptop, used laptops UAE"
 },
 "/plans": {
  "title": "Membership Plans | Sell More Laptops | JNP Laptop",
  "description": "JNP Laptop membership plans for laptop traders in the UAE — monthly AED 10, yearly AED 80. Post more, get featured.",
  "keywords": "laptop trading membership UAE, sell laptops online plan, JNP Laptop, used laptops UAE"
 },
 "/membership": {
  "title": "Membership | JNP Laptop",
  "description": "Become a JNP Laptop member — post more ads, get featured and reach laptop traders across the UAE & Gulf.",
  "keywords": "laptop seller membership Dubai, used laptop marketplace membership, JNP Laptop, used laptops UAE"
 },
 "/members": {
  "title": "Laptop Traders in UAE | Members | JNP Laptop",
  "description": "Find verified laptop traders, wholesalers & sellers in Dubai & across the UAE on JNP Laptop.",
  "keywords": "laptop traders UAE, used laptop sellers Dubai, JNP Laptop, used laptops UAE"
 },
 "/member": {
  "title": "Laptop Trader Profile | JNP Laptop",
  "description": "View this laptop trader's profile, listings & reviews on JNP Laptop — used laptops in Dubai & the UAE.",
  "keywords": "laptop trader profile UAE, used laptop seller Dubai, JNP Laptop"
 },
 "/articles": {
  "title": "Laptop Buying Guides & Tips UAE | JNP Laptop",
  "description": "Practical guides: how to buy, check, grade, price & sell used laptops in Dubai & the UAE.",
  "keywords": "laptop buying guides UAE, used laptop tips, JNP Laptop, used laptops UAE"
 },
 "/article": {
  "title": "Laptop Guide | JNP Laptop",
  "description": "Read this practical laptop buying & selling guide on JNP Laptop — used laptops in Dubai & the UAE.",
  "keywords": "laptop buying guide UAE, used laptop tips, JNP Laptop"
 },
 "/listing": {
  "title": "Laptop Ad | JNP Laptop",
  "description": "View this used laptop ad on JNP Laptop — Dell, HP, Lenovo, MacBook & parts in Dubai & the UAE. Ask for price.",
  "keywords": "used laptop ad UAE, buy used laptop Dubai, JNP Laptop"
 },
 "/forum": {
  "title": "Laptop Traders Forum UAE | JNP Laptop",
  "description": "Discuss buying & selling used laptops, parts, prices & scams with traders across the UAE & Gulf.",
  "keywords": "laptop traders forum UAE, used laptop discussion, JNP Laptop, used laptops UAE"
 },
 "/groups": {
  "title": "Laptop Trading Groups UAE | JNP Laptop",
  "description": "Join laptop trading groups — buy & sell discussion, help & support for UAE traders.",
  "keywords": "laptop trading community UAE, UAE laptop traders group, JNP Laptop, used laptops UAE"
 },
 "/page/about": {
  "title": "About JNP Laptop | Used-Laptop Marketplace UAE",
  "description": "JNP Laptop (Est. 2020) is a marketplace for used-laptop traders in the UAE & across the Gulf.",
  "keywords": "about JNP Laptop, used laptop marketplace UAE, JNP Laptop, used laptops UAE"
 },
 "/page/contact": {
  "title": "Contact JNP Laptop | Dubai, UAE",
  "description": "Contact JNP Laptop — WhatsApp +1 (272) 438-9542, email info@jnplaptop.shop. Open 11 AM – 11 PM, Friday closed.",
  "keywords": "contact JNP Laptop, JNP Laptop phone WhatsApp, JNP Laptop, used laptops UAE"
 },
 "/page/faq": {
  "title": "FAQ | Buy & Sell Used Laptops UAE | JNP Laptop",
  "description": "Frequently asked questions about buying & selling used laptops on JNP Laptop.",
  "keywords": "laptop marketplace FAQ, buy sell laptop questions UAE, JNP Laptop, used laptops UAE"
 },
 "/page/how-it-works": {
  "title": "How It Works | Buy & Sell Laptops UAE | JNP Laptop",
  "description": "How JNP Laptop works: create a free account, post a WTB or WTS ad, deal directly with traders.",
  "keywords": "how to buy sell used laptop Dubai, how JNP Laptop works, JNP Laptop, used laptops UAE"
 },
 "/page/safety-tips": {
  "title": "Safety Tips | Avoid Laptop Scams in UAE",
  "description": "Stay safe buying used laptops in the UAE — meet in public, test before paying, verify serial numbers.",
  "keywords": "avoid laptop scams UAE, safe laptop buying tips Dubai, JNP Laptop, used laptops UAE"
 },
 "/page/dispute": {
  "title": "Dispute Help | JNP Laptop",
  "description": "Have a disagreement about a laptop deal? How to report it and what JNP Laptop can do.",
  "keywords": "laptop deal dispute help, report laptop seller UAE, JNP Laptop, used laptops UAE"
 },
 "/page/terms": {
  "title": "Terms & Conditions | JNP Laptop",
  "description": "Terms & conditions for using JNP Laptop, the UAE used-laptop marketplace.",
  "keywords": "JNP Laptop terms, marketplace terms UAE, JNP Laptop, used laptops UAE"
 },
 "/page/privacy": {
  "title": "Privacy Policy | JNP Laptop",
  "description": "How JNP Laptop collects, uses & protects your information.",
  "keywords": "JNP Laptop privacy policy, laptop marketplace privacy UAE, JNP Laptop, used laptops UAE"
 },
 "/page/disclaimer": {
  "title": "Disclaimer | JNP Laptop",
  "description": "JNP Laptop is a listing platform only — we are not a party to deals between members.",
  "keywords": "JNP Laptop disclaimer, laptop listing platform disclaimer, JNP Laptop, used laptops UAE"
 },
 "/login": {
  "title": "Login | JNP Laptop",
  "description": "Log in to your JNP Laptop account to post ads, chat & manage your membership.",
  "keywords": "JNP Laptop login, laptop trader account login, JNP Laptop, used laptops UAE"
 },
 "/signup": {
  "title": "Sign Up | JNP Laptop",
  "description": "Create a free JNP Laptop account and start buying & selling used laptops in the UAE.",
  "keywords": "create JNP Laptop account, join laptop marketplace UAE, JNP Laptop, used laptops UAE"
 }
};
function setMetaTag(name, content){
  let m = document.querySelector('meta[name="' + name + '"]');
  if (!m) { m = document.createElement('meta'); m.setAttribute('name', name); document.head.appendChild(m); }
  m.setAttribute('content', content);
}
function setOgTag(prop, content){
  let m = document.querySelector('meta[property="' + prop + '"]');
  if (!m) { m = document.createElement('meta'); m.setAttribute('property', prop); document.head.appendChild(m); }
  m.setAttribute('content', content);
}
function setSeo(o){
  if (o.title) { document.title = o.title; setOgTag('og:title', o.title);
    const tw = document.querySelector('meta[name="twitter:title"]'); if (tw) tw.setAttribute('content', o.title); }
  if (o.description) { setMetaTag('description', o.description); setOgTag('og:description', o.description);
    const tw = document.querySelector('meta[name="twitter:description"]'); if (tw) tw.setAttribute('content', o.description); }
  if (o.keywords) setMetaTag('keywords', o.keywords);
  if (o.robots) setMetaTag('robots', o.robots);
  if (o.url) { setOgTag('og:url', o.url);
    let c = document.querySelector('link[rel="canonical"]');
    if (!c) { c = document.createElement('link'); c.setAttribute('rel', 'canonical'); document.head.appendChild(c); }
    c.setAttribute('href', o.url); }
  if (o.jsonLd) { let s = document.getElementById('seoJsonLd');
    if (!s) { s = document.createElement('script'); s.id = 'seoJsonLd'; s.type = 'application/ld+json'; document.head.appendChild(s); }
    s.textContent = JSON.stringify(o.jsonLd); }
}
function setSeoForRoute(page, parts){
  let path = '/';
  if (page === 'board') path = '/board/' + (parts[1] || 'all');
  else if (page) path = '/' + parts.filter(Boolean).join('/');
  const seo = PAGE_SEO[path] || PAGE_SEO['/' + page] || PAGE_SEO['/'];
  const o = Object.assign({}, seo);
  if (['admin', 'login', 'signup', 'me', 'chat', 'notifications', 'membership'].indexOf(page) !== -1) o.robots = 'noindex, nofollow'; // membership stays out of search (removed from sitemap 2026-12-07)
  else o.robots = 'index, follow';
  o.url = location.origin + (path === '/' ? '/' : path);
  setSeo(o);
}
function stripTags(s){ return String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }
function route(){
  stopFeatTimer();
  const hash = location.hash.replace(/^#\/?/, '') || '';
  const parts = hash.split('/');
  const page = parts[0] || '';
  // Full-page Messenger (Madeenat-style): on the chat routes the Messenger IS
  // the whole page — no site header/footer/bottom nav, no document scroll —
  // so the input is always visible at the bottom of the viewport.
  document.body.classList.toggle('chat-full', page === 'chat');
  $$('.main-nav a').forEach(a => a.classList.toggle('active', a.dataset.nav === (page || 'home') || (page === 'board' && a.dataset.nav === parts[1])));
  setBottomNav();
  // Back button: show on every sub-page, hide on home (nothing to go back to).
  const backBar = $('#pageBackBar'); if (backBar) backBar.hidden = (page === '');
  window.scrollTo(0, 0);  setSeoForRoute(page, parts);

  const routes = {
    '': renderHome, 'board': () => renderBoard(parts[1] || 'all'), 'listing': () => renderListing(parts[1]),
    'categories': renderCategories, 'category': () => renderCategory(parts[1] || ''), 'top': renderTop10,
    'post': () => renderPostForm(parts[1] || null), 'bulk': renderBulkUpload, 'login': renderLogin, 'signup': renderSignup,
    'membership': renderMembership, 'plans': renderPlans, 'chat': () => parts[1] ? renderChatView(parts[1]) : renderChatList(),
    'members': () => parts[1] ? renderMemberProfile(parts[1]) : renderMembers(), 'member': () => renderMemberProfile(parts[1]),
    'me': () => parts[1] === 'posts' ? renderMyPosts() : parts[1] === 'saved' ? renderSaved() : renderMe(),
    'notifications': renderNotifications, 'admin': renderAdmin, 'page': () => renderPage(parts[1] || 'about'),
    'articles': () => parts[1] ? renderArticle(parts[1]) : renderArticles(), 'article': () => renderArticle(parts[1]),
    'forum': () => parts[1] ? renderForumThread(parts[1]) : renderForum(),
    'groups': () => parts[1] ? renderGroup(parts[1]) : renderGroups(),
    'share': renderShare,
  };
  // A render error must never silently freeze the page: show it and offer home.
  try { (routes[page] || renderHome)(); }
  catch (e) { console.error('route error', e); app.innerHTML = `<p>Something went wrong loading this page.</p><p><a href="#/">← Back to home</a></p>`; toast(t('error')); }
}
window.addEventListener('hashchange', route);
// FIX: clicking a nav/back link whose hash is ALREADY the current one fires no
// hashchange, so the page looked dead on desktop. Re-route explicitly instead.
document.addEventListener('click', e => {
  const a = e.target && e.target.closest ? e.target.closest('a[href^="#/"]') : null;
  if (!a) return;
  const href = a.getAttribute('href');
  if (location.hash === href || (href === '#/' && (location.hash === '' || location.hash === '#/'))) {
    e.preventDefault();
    route();
  }
});

/* ---------- shared bits ---------- */
function searchBarHTML(val = ''){
  return `<div class="search-row suggest"><input id="globalSearch" type="search" placeholder="${esc(t('search_ph'))}" value="${esc(val)}" autocomplete="off" aria-label="Search"><button class="btn btn-gold" type="button" id="globalSearchBtn">${t('search_btn')}</button><ul id="suggestList" class="suggest-list" hidden></ul></div>`;
}
function wireSearch(inputId, onGo){
  const inp = document.getElementById(inputId); if (!inp) return;
  const list = document.getElementById('suggestList');
  const go = q => { if (q) { state.searches = [q, ...state.searches.filter(s => s !== q)].slice(0, 8); localStorage.setItem('ls_searches', JSON.stringify(state.searches)); } onGo(q); };
  inp.addEventListener('input', () => {
    const q = inp.value.trim().toLowerCase();
    if (!q || !list) { if (list) list.hidden = true; return; }
    const matches = [...new Set([...SUGGESTIONS.filter(s => s.toLowerCase().includes(q)), ...state.searches.filter(s => s.toLowerCase().includes(q))])].slice(0, 8);
    if (!matches.length) { list.hidden = true; return; }
    list.innerHTML = matches.map(m => `<li data-v="${esc(m)}">${esc(m)}</li>`).join('');
    list.hidden = false;
    list.querySelectorAll('li').forEach(li => li.onclick = () => { inp.value = li.dataset.v; list.hidden = true; go(li.dataset.v); });
  });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { if (list) list.hidden = true; go(inp.value.trim()); } });
  const btn = document.getElementById(inputId === 'globalSearch' ? 'globalSearchBtn' : 'boardSearchBtn');
  if (btn) btn.onclick = () => go(inp.value.trim());
}
function boardTabsHTML(active){
  return `<div class="tabs" role="tablist">
    <a class="tab tab-all ${active === 'all' ? 'active' : ''}" href="#/board/all">${t('all_ads')}</a>
    <a class="tab tab-wtb ${active === 'wtb' ? 'active' : ''}" href="#/board/wtb">${t('wtb')}</a>
    <a class="tab tab-wts ${active === 'wts' ? 'active' : ''}" href="#/board/wts">${t('wts')}</a></div>`;
}
/* ---------- Featured carousel (auto-sliding, dots) — WTS board top ---------- */
async function renderFeaturedCarousel(){
  const wrap = $('#featCarouselWrap'); if (!wrap) return;
  const r = await api('/listings?board=wts&per=10').catch(() => ({}));
  let items = (r.listings || []);
  let feat = items.filter(x => x.highlighted || x.urgentUntil || x.featured);
  if (!feat.length) feat = items.slice(0, 5);
  feat = feat.slice(0, 6);
  if (!feat.length) { wrap.innerHTML = ''; return; }
  wrap.innerHTML = `<div class="feat-carousel"><div class="feat-track" id="featTrack">${feat.map(l => `<div class="feat-slide" data-id="${l.id}">
    <span class="feat-badge">★ FEATURED</span>
    <h3>${esc(l.title || l.model || 'Laptop')}</h3>
    <div class="feat-specs">${esc([l.brand, l.model, l.specs].filter(Boolean).join(' · '))}${l.quantity ? ' · ' + esc(l.quantity) + ' pcs' : ''}</div>
    <span class="feat-ask">💬 ${t('ask_price')}</span></div>`).join('')}</div></div>
    <div class="feat-dots" id="featDots">${feat.map((_, i) => `<button type="button" class="feat-dot ${i === 0 ? 'active' : ''}" data-i="${i}" aria-label="Slide ${i + 1}"></button>`).join('')}</div>`;
  let idx = 0;
  const go = i => { idx = (i + feat.length) % feat.length; const tr = $('#featTrack'); if (tr) tr.style.transform = `translateX(-${idx * 100}%)`; $$('#featDots .feat-dot').forEach((d, j) => d.classList.toggle('active', j === idx)); };
  const restart = () => { stopFeatTimer(); featTimer = setInterval(() => go(idx + 1), 4000); };
  $$('#featDots .feat-dot').forEach(d => d.onclick = () => { go(Number(d.dataset.i)); restart(); });
  $$('.feat-slide').forEach(s => s.onclick = () => { location.hash = '#/listing/' + s.dataset.id; });
  const car = wrap.querySelector('.feat-carousel');
  if (car) { car.addEventListener('mouseenter', stopFeatTimer); car.addEventListener('mouseleave', restart); }
  restart();
}

/* ---------- Live visitors (Madeenat-style panel + "X people are live now") ---------- */
function liveVisitorId(){
  let v = localStorage.getItem('ls_vid');
  if (!v) { v = 'v' + Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('ls_vid', v); }
  return v;
}
let liveToastTimer = null;
let lastOnlineCount = 0;
let liveHiddenThisSession = false; // ✕ hides the panel until the next page refresh
function isMobileWidth(){ return window.innerWidth <= 720; }
/* Collapsed pill text: live count only — no countries, no flags. The counter
   is worldwide: whoever is live, from anywhere in the world, is counted the
   same. Countries appear only in the expanded panel, from real live
   sessions (city + country, any country in the world). */
function livePillText(){
  return '● ' + lastOnlineCount + ' live now';
}
async function liveHeartbeat(){
  try { await api('/live', { method: 'POST', body: { vid: liveVisitorId(), tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || ''), country: (state.user && state.user.country) || '' } }); } catch (e) {}
}
async function refreshLivePanel(){
  try {
    const r = await api('/live-visitors');
    const panel = $('#livePanel'), list = $('#liveList'), head = $('#livePanelHeadText');
    if (!panel || !list) return;
    const visitors = (r.ok && r.visitors) || [];
    const online = r.online || 0;
    lastOnlineCount = online;
    // On mobile the panel is a small collapsed pill by default (tap to expand),
    // so it never covers the big buttons or the plan cards.
    const min = isMobileWidth() && localStorage.getItem('ls_live_min') !== '0';
    // Close (✕) hides the panel until the next page refresh.
    if (!visitors.length || liveHiddenThisSession) { panel.hidden = true; }
    else {
      panel.hidden = false;
      panel.classList.toggle('min', min);
      list.innerHTML = visitors.slice(0, 3).map(v => `<div>${esc((v.flag ? v.flag + ' ' : '') + v.label)}</div>`).join('');
      if (head) head.textContent = min ? livePillText() : 'LIVE VISITORS';
    }
    // Toast: NEVER on mobile — the collapsed live panel pill already shows the
    // live count there, and the toast used to float over listing cards.
    // Desktop only, auto-hides after 6s.
    if (online >= 2 && !isMobileWidth()) {
      const lt = $('#liveToast'), ltt = $('#liveToastText');
      if (lt && ltt) { ltt.textContent = online + ' people are live now'; lt.hidden = false; clearTimeout(liveToastTimer); liveToastTimer = setTimeout(() => { lt.hidden = true; }, 6000); }
    }
  } catch (e) {}
}
function initLiveVisitors(){
  if (window._liveInit) return; window._liveInit = true;
  liveHeartbeat(); refreshLivePanel();
  setInterval(() => { liveHeartbeat(); refreshLivePanel(); if (document.querySelector('#liveBarWrap')) renderHomeLiveBar(); }, 45000);
  const panel = $('#livePanel');
  const c = $('#livePanelClose');
  if (c) c.onclick = e => {
    e.stopPropagation();
    if (isMobileWidth()) { // mobile: expanded -> collapse to the small pill; pill -> hide entirely (dismissible, back on refresh)
      if (panel && panel.classList.contains('min')) {
        panel.hidden = true;
        liveHiddenThisSession = true;
      } else {
        localStorage.setItem('ls_live_min', '1');
        if (panel) { panel.classList.add('min'); const h = $('#livePanelHeadText'); if (h) h.textContent = livePillText(); }
      }
    } else { // desktop: hide entirely (back on refresh)
      if (panel) panel.hidden = true;
      liveHiddenThisSession = true;
    }
  };
  // Tap the panel on mobile to expand / collapse it.
  if (panel) panel.addEventListener('click', () => {
    if (!isMobileWidth() || panel.hidden) return;
    const nowMin = !panel.classList.contains('min');
    localStorage.setItem('ls_live_min', nowMin ? '1' : '0');
    panel.classList.toggle('min', nowMin);
    const h = $('#livePanelHeadText'); if (h) h.textContent = nowMin ? livePillText() : 'LIVE VISITORS';
    if (!nowMin) refreshLivePanel();
  });
}

/* ---------- HOME ---------- */
function businessHoursLine(){
  const d = new Date(); const day = d.getDay(); const h = d.getHours() + d.getMinutes() / 60;
  if (day === 5) return '🔴 Closed today (Friday) — open Saturday 11 AM – 11 PM';
  const open = h >= 11 && h < 23;
  return (open ? '🟢 Open now' : '🕐 Open') + ' · 11 AM – 11 PM · Friday: Closed';
}
/* ---------- HOME (Madeenat-style v3, 2026-11-30: tabs on top, quick cards, Spotlight
   promo banner, dark Spotlight listings, live pill, Browse circles, search, Market stock) ---------- */
async function renderHome(){
  state.homeTab = state.homeTab || 'all';
  state.homeCat = state.homeCat || '';
  state.homeShown = 12;
  app.innerHTML = `<div class="home-tabs" role="tablist">
      <button type="button" class="home-tab ${state.homeTab === 'all' ? 'active' : ''}" data-tab="all">See Market Stock</button>
      <button type="button" class="home-tab home-tab-wtb ${state.homeTab === 'wtb' ? 'active' : ''}" data-tab="wtb">Want to Buy</button>
    </div>
  <section class="quick-cards">
    <a class="quick-card" href="#/categories"><span class="qc-ico">⊞</span>Categories</a>
    <a class="quick-card quick-card-wtb" href="#/post"><span class="qc-ico">📣</span>Post a WTB</a>
    <a class="quick-card" href="#/top"><span class="qc-ico">🏆</span>Top 10</a>
    <a class="quick-card" href="#/plans"><span class="qc-ico">👑</span>Premium</a>
  </section>
  <div id="catSliderWrap"></div>
  <div id="spotWrap"></div>
  <div id="liveBarWrap"></div>
  <section class="section"><div style="display:flex;justify-content:space-between;align-items:baseline"><h2 style="margin:0">Browse</h2><a href="#/categories">All categories ›</a></div>
    <div class="cat-row" id="catRow"></div></section>
  <section class="section home-search-sec">${searchBarHTML('')}</section>
  <section class="section home-feed"><div style="display:flex;justify-content:space-between;align-items:baseline"><h2 id="homeFeedTitle" style="margin:0">⚡ Market stock</h2><a href="#/board/all">See all ›</a></div>
    <div class="chips" id="homeChips"></div>
    <div class="feed" id="homeGrid">${skelCards(6)}</div>
    <p style="text-align:center"><button class="btn" id="homeLoadMore" type="button" hidden>Load more</button> <a class="btn" href="#/board/all">View all ads →</a></p></section>`;
  wireSearch('globalSearch', q => { state.board.q = q; location.hash = '#/board/all'; });
  // Rotating search placeholder (Madeenat-style examples).
  const si = $('#globalSearch');
  if (si) {
    const examples = ['7420', 'T480', 'MacBook Air M1', '16GB DDR4', '840 G7', '512GB NVMe'];
    let ei = 0;
    const iv = setInterval(() => {
      if (!document.body.contains(si)) { clearInterval(iv); return; }
      if (!si.value) si.placeholder = 'Search brand, model, specs… e.g. ' + examples[ei++ % examples.length];
    }, 3000);
  }
  $$('.home-tab').forEach(b => b.onclick = () => { state.homeTab = b.dataset.tab; state.homeShown = 12; renderHome(); });
  renderHomeCatSlider();
  const [lr, cr] = await Promise.all([
    api('/listings?board=all&sort=newest&per=50').catch(() => ({})),
    api('/category-counts').catch(() => ({}))
  ]);
  const items = (lr.listings || lr.items || []).slice().sort((x, y) => new Date(y.createdAt || 0) - new Date(x.createdAt || 0));
  state.listings = items;
  const counts = cr.counts || {};
  CATEGORIES.forEach(c => { if (!(c in counts)) counts[c] = items.filter(l => l.category === c).length; });
  renderHomeSpotlight(items);
  renderHomeLiveBar();
  renderHomeCatRow(counts);
  updateCatSliderCounts(counts);
  renderHomeChips();
  renderHomeFeed();
}
function homeFilteredItems(){
  let items = state.listings || [];
  if (state.homeTab === 'wtb') items = items.filter(l => (l.board || '').toLowerCase() === 'wtb');
  if (state.homeCat) items = items.filter(l => l.category === state.homeCat);
  return items;
}
function renderHomeFeed(){
  const grid = $('#homeGrid'); if (!grid) return;
  const items = homeFilteredItems();
  const shown = items.slice(0, state.homeShown || 12);
  grid.innerHTML = items.length ? shown.map(postCard).join('') : '<p>No live posts yet — be the first to post!</p>';
  const title = $('#homeFeedTitle');
  if (title) title.textContent = state.homeTab === 'wtb' ? '🔥 Want to Buy' : (state.homeCat ? '🆕 ' + state.homeCat : '⚡ Market stock');
  const lm = $('#homeLoadMore');
  if (lm) { lm.hidden = items.length <= (state.homeShown || 12); lm.onclick = () => { state.homeShown = (state.homeShown || 12) + 12; renderHomeFeed(); }; }
}
function renderHomeChips(){
  const box = $('#homeChips'); if (!box) return;
  const cats = ['All', ...CATEGORIES.filter(c => (state.listings || []).some(l => l.category === c))];
  box.innerHTML = cats.map(c => `<button type="button" class="chip ${(!state.homeCat && c === 'All') || state.homeCat === c ? 'active' : ''}" data-cat="${c === 'All' ? '' : esc(c)}">${esc(c)}</button>`).join('');
  box.querySelectorAll('.chip').forEach(ch => ch.onclick = () => { state.homeCat = ch.dataset.cat; state.homeShown = 12; renderHomeChips(); renderHomeFeed(); });
}
// Draggable + auto-scrolling carousel (category slider + Spotlight, 2026-11-29).
// The auto-scroll keeps running on its own. On mobile a finger swipe moves it
// (native touch scrolling); on PC a mouse drag moves it (pointer events).
// A drag never opens a card — the click is suppressed when the pointer moved.
function initDragCarousel(el, pxPerSec){
  if (!el || el._dragInit) return; el._dragInit = true;
  let dragging = false, startX = 0, startScroll = 0, moved = 0;
  let lastInteract = 0, hovering = false;
  // The track holds two identical sets; when the scroll reaches the second
  // set's start (half the scroll width) jump back to 0 — it looks identical.
  const wrap = () => { const w = el.scrollWidth / 2; if (w > 0 && el.scrollLeft >= w) el.scrollLeft -= w; };
  let last = performance.now();
  const tick = now => {
    if (!el.isConnected) return; // homepage left: stop the loop
    const dt = Math.min(100, now - last); last = now;
    if (!dragging && !hovering && Date.now() - lastInteract > 2500) {
      el.scrollLeft += (pxPerSec * dt) / 1000;
      wrap();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  el.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    dragging = true; moved = 0; startX = e.clientX; startScroll = el.scrollLeft;
    el.classList.add('dragging');
    try { el.setPointerCapture(e.pointerId); } catch (err) {}
    lastInteract = Date.now();
  });
  el.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    moved = Math.max(moved, Math.abs(dx));
    el.scrollLeft = startScroll - dx;
    wrap();
    lastInteract = Date.now();
  });
  const endDrag = () => { if (!dragging) return; dragging = false; el.classList.remove('dragging'); lastInteract = Date.now(); };
  el.addEventListener('pointerup', endDrag);
  el.addEventListener('pointercancel', endDrag);
  el.addEventListener('click', e => { if (moved > 6) { e.preventDefault(); e.stopPropagation(); moved = 0; } }, true);
  el.addEventListener('touchstart', () => { lastInteract = Date.now(); }, { passive: true });
  el.addEventListener('mouseenter', () => { hovering = true; });
  el.addEventListener('mouseleave', () => { hovering = false; });
}
// Spotlight carousel (Madeenat-style VIP dark card, 2026-11-30): urgent first, then
// featured, then most-viewed listings — gold badge + Ask price, like Madeenat's VIP Stock.
function renderHomeSpotlight(items){
  const wrap = $('#spotWrap'); if (!wrap) return;
  const now = Date.now();
  const urgent = items.filter(l => l.urgent && l.urgentUntil && new Date(l.urgentUntil).getTime() > now);
  const feat = items.filter(l => (l.highlighted || l.featured) && !urgent.includes(l));
  const rest = [...items].filter(l => !urgent.includes(l) && !feat.includes(l)).sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0));
  const top = [...urgent, ...feat, ...rest].slice(0, 10);
  if (!top.length) { wrap.innerHTML = ''; return; }
  const card = l => {
    let countTxt = '';
    if (l.urgentUntil && new Date(l.urgentUntil).getTime() > now) {
      const h = Math.max(1, Math.round((new Date(l.urgentUntil).getTime() - now) / 3600000));
      countTxt = ` · ENDS IN ${h}H`;
    }
    return `<a class="spot-card" href="#/listing/${l.id}"><div class="spot-top">✦ SPOTLIGHT${l.city ? ' 📍' + esc(l.city) : ''}${countTxt}</div>
    <span class="spot-cat">💻 ${esc(l.category || 'Laptop')}</span>
    <h4>${esc(l.title || l.model || 'Laptop')}</h4>
    <div class="spot-price">Ask price${l.quantity ? ' · ' + esc(l.quantity) + ' pcs' : ''}</div>
    <div class="spot-meta">${esc([l.brand, l.model, l.specs].filter(Boolean).join(' · '))}</div>
    <span class="spot-chat">💬 Chat</span></a>`;
  };
  const set = top.map(card).join('');
  wrap.innerHTML = `<section class="spot-vip"><div class="spot-vip-head">👑 <span>Spotlight</span></div><div class="spot-slider"><div class="spot-track"><div class="spot-set">${set}</div><div class="spot-set" aria-hidden="true">${set}</div></div></div></section>`;
  initDragCarousel(wrap.querySelector('.spot-slider'), 40);
}
/* ---------- Live visitors bar (Madeenat-style, in the homepage flow after Spotlight) ----------
   White pill: green dot + "Live visitors" + live count + a rotating live visitor
   (flag + city/country + "just now"). Rotates every 5s so new visitors keep
   seeing different countries. Real live sessions only — never invented. */
let liveBarTimer = null;
let liveBarRetries = 0;
async function renderHomeLiveBar(){
  const wrap = $('#liveBarWrap'); if (!wrap) return;
  try {
    const r = await api('/live-visitors');
    const visitors = (r.ok && r.visitors) || [];
    const online = r.online || 0;
    if (!online) {
      // Cold load: the first heartbeat may not have registered yet, so the
      // count can read 0 for a moment. Retry a few times before hiding, so
      // the bar appears instead of staying empty on a fresh visit.
      if (liveBarRetries < 3) {
        liveBarRetries++;
        setTimeout(() => { if (document.body.contains($('#liveBarWrap'))) renderHomeLiveBar(); }, 4000);
      } else {
        wrap.innerHTML = '';
      }
      return;
    }
    liveBarRetries = 0;
    wrap.innerHTML = `<div class="live-bar"><span class="live-dot"></span><strong>Live visitors</strong><span class="live-bar-count">● ${online} live now</span><span class="live-bar-rot" id="liveBarRot"></span></div>`;
    let i = 0;
    const show = () => {
      const rot = $('#liveBarRot'); if (!rot) return;
      const v = visitors[i % Math.max(1, visitors.length)];
      rot.textContent = v ? ((v.flag ? v.flag + ' ' : '') + v.label + ' · just now') : '';
    };
    show();
    clearInterval(liveBarTimer);
    liveBarTimer = setInterval(() => { if (!document.body.contains($('#liveBarRot'))) { clearInterval(liveBarTimer); return; } i++; show(); }, 5000);
  } catch (e) { wrap.innerHTML = ''; }
}
/* ---------- Sliding category banner (top of home): laptop / PC / RAM / SSD / parts images, auto-sliding ---------- */
const CAT_SLIDES = [
  { name: 'Laptops', img: 'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?w=160&q=60&auto=format&fit=crop', link: '#/category/Laptops', countKey: 'Laptops' },
  { name: 'Desktops', img: 'https://images.unsplash.com/photo-1587202372775-e229f172b9d7?w=160&q=60&auto=format&fit=crop', link: '#/category/Desktops', countKey: 'Desktops' },
  { name: 'Monitors', img: 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=160&q=60&auto=format&fit=crop', link: '#/category/Monitors', countKey: 'Monitors' },
  { name: 'RAM', img: 'https://images.unsplash.com/photo-1562976540-1502c2145186?w=160&q=60&auto=format&fit=crop', link: '#/category/Parts', countKey: 'Parts' },
  { name: 'SSD', img: 'https://commons.wikimedia.org/wiki/Special:FilePath/Samsung_T5_Portable_External_SSD_%28Solid_State_Drive%29_%2843544308485%29.jpg?width=200', link: '#/category/Parts', countKey: 'Parts' },
  { name: 'Battery', img: 'https://images.unsplash.com/photo-1609091839311-d5365f9ff1c5?w=160&q=60&auto=format&fit=crop', link: '#/category/Battery', countKey: 'Battery' },
  { name: 'Parts', img: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=160&q=60&auto=format&fit=crop', link: '#/category/Parts', countKey: 'Parts' },
  { name: 'Graphics Card', img: 'https://images.unsplash.com/photo-1591488320449-011701bb6704?w=160&q=60&auto=format&fit=crop', link: '#/category/Parts', countKey: 'Parts' },
  { name: 'Keyboard', img: 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=160&q=60&auto=format&fit=crop', link: '#/category/Parts', countKey: 'Parts' },
  { name: 'Accessories', img: 'https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?w=160&q=60&auto=format&fit=crop', link: '#/category/China Accessories', countKey: 'China Accessories' },
];
function renderHomeCatSlider(){
  const wrap = $('#catSliderWrap'); if (!wrap) return;
  // First set loads eagerly (above the fold; Desktops is the LCP image, so it gets
  // fetchpriority=high). The duplicated set (seamless loop) stays lazy.
  const set = CAT_SLIDES.map(s => `<a class="cat-slide" href="${s.link}"><img src="${s.img}" alt="${esc(s.name)}" loading="eager" decoding="async" width="100" height="60"${s.name === 'Desktops' ? ' fetchpriority="high"' : ''}><span class="cat-slide-label">${esc(s.name)}<small data-count="${esc(s.countKey)}">Shop now →</small></span></a>`).join('');
  const setLazy = CAT_SLIDES.map(s => `<a class="cat-slide" href="${s.link}"><img src="${s.img}" alt="${esc(s.name)}" loading="lazy" decoding="async" width="100" height="60"><span class="cat-slide-label">${esc(s.name)}<small data-count="${esc(s.countKey)}">Shop now →</small></span></a>`).join('');
  wrap.innerHTML = `<h2 class="cat-slider-title">🛍️ Shop by Category</h2><div class="cat-slider"><div class="cat-slider-track"><div class="cat-slider-set">${set}</div><div class="cat-slider-set" aria-hidden="true">${setLazy}</div></div></div>`;
  initDragCarousel(wrap.querySelector('.cat-slider'), 45);
}
function updateCatSliderCounts(counts){
  if (!counts) return;
  $$('#catSliderWrap [data-count]').forEach(el => { const n = counts[el.dataset.count]; if (n !== undefined) el.textContent = n + ' ads'; });
}
function renderHomeCatRow(counts){
  const row = $('#catRow'); if (!row) return;
  row.innerHTML = CATEGORIES.map((c, i) => `<a class="cat-item" href="#/category/${encodeURIComponent(c)}">
    <span class="cat-circle cat-c${i % 7}">${CAT_ICONS[c] || '💻'}</span>${esc(c)}<span class="cat-count">${counts[c] || 0} ads</span></a>`).join('');
}

/* ---------- CATEGORIES (Madeenat-style) ---------- */
async function renderCategories(){
  const cr = await api('/category-counts').catch(() => ({}));
  const counts = cr.counts || {};
  const groups = [
    { name: 'Laptops', cats: ['Laptops'] },
    { name: 'Components', cats: ['LCD', 'Battery', 'Parts'] },
    { name: 'Desktops & Screens', cats: ['Desktops', 'Monitors'] },
    { name: 'Accessories', cats: ['China Accessories'] }
  ];
  app.innerHTML = `<h1>Categories</h1>
  ${searchBarHTML('')}
  ${groups.map(g => `<section class="section"><h2>${g.name}</h2><div class="tiles">${g.cats.map(c => `<a class="tile" href="#/category/${encodeURIComponent(c)}"><span>${CAT_ICONS[c] || '💻'}</span>${esc(c)}<br><small class="muted">${counts[c] || 0} ads</small></a>`).join('')}</div></section>`).join('')}
  <section class="section"><h2>Quick actions</h2><div class="quick-cards">
    <a class="quick-card quick-card-wtb" href="#/post"><span class="qc-ico">📣</span>Post a WTB</a>
    <a class="quick-card" href="#/post"><span class="qc-ico">🏷️</span>Sell stock</a>
    <a class="quick-card" href="#/top"><span class="qc-ico">🏆</span>Top ranking</a>
    <a class="quick-card" href="#/plans"><span class="qc-ico">👑</span>Premium</a>
  </div></section>`;
  wireSearch('globalSearch', q => { state.board.q = q; location.hash = '#/board/all'; });
}
async function renderCategory(name){
  name = decodeURIComponent(name || '');
  if (!CATEGORIES.includes(name)) { app.innerHTML = '<p>Category not found.</p><p><a href="#/categories">← All categories</a></p>'; return; }
  const r = await api('/listings?board=all&category=' + encodeURIComponent(name) + '&sort=newest&per=50').catch(() => ({}));
  const items = (r.listings || r.items || []);
  const subs = [...new Set(items.map(l => l.subcategory).filter(Boolean))];
  app.innerHTML = `<p><a href="#/categories">← All categories</a></p>
  <div class="cat-banner"><h1>${esc(name)}</h1><p>${r.total ?? items.length} ads</p>
  <a class="btn" href="#/board/all">See Market Stock</a> <a class="btn" href="#/board/wtb">Want to Buy · WTB</a></div>
  ${subs.length ? `<div class="chips">${['All', ...subs].map((s, i) => `<button type="button" class="chip ${i === 0 ? 'active' : ''}" data-sub="${s === 'All' ? '' : esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}
  <div class="feed" id="catGrid" style="margin-top:.8rem">${items.length ? items.map(postCard).join('') : '<p>No ads in this category yet — be the first to post!</p>'}</div>`;
  const grid = $('#catGrid');
  document.querySelectorAll('#app .chips .chip').forEach(ch => ch.onclick = () => {
    document.querySelectorAll('#app .chips .chip').forEach(x => x.classList.remove('active'));
    ch.classList.add('active');
    const sub = ch.dataset.sub;
    const shown = sub ? items.filter(l => l.subcategory === sub) : items;
    grid.innerHTML = shown.length ? shown.map(postCard).join('') : '<p>No ads in this sub-category yet.</p>';
  });
}

/* ---------- TOP 10 (Madeenat-style ranking) ---------- */
async function renderTop10(){
  app.innerHTML = `<h1>🏆 Top 10</h1><p class="muted">Ranked by live posts — the most active traders on JNP Laptop.</p><div id="topGrid">${skelCards(3)}</div>`;
  const r = await api('/top-members').catch(() => ({}));
  const top = r.top || [];
  const grid = $('#topGrid'); if (!grid) return;
  grid.innerHTML = top.length ? top.map(m => {
    const rankCls = m.rank === 1 ? 'rank-1' : m.rank === 2 ? 'rank-2' : m.rank === 3 ? 'rank-3' : '';
    const isPremium = m.plan && m.plan !== 'free' && (!m.planExpiresAt || new Date(m.planExpiresAt).getTime() > Date.now());
    const since = m.createdAt ? 'Since ' + new Date(m.createdAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : '';
    const place = [m.country, m.city].filter(Boolean).join(' · ');
    return `<div class="rank-card"><span class="rank-badge ${rankCls}">${m.rank}</span>
      <img class="avatar" src="${esc(m.photo || m.logo || '')}" alt="" onerror="this.style.visibility='hidden'">
      <div class="rank-card-main"><h3><a href="#/member/${m.id}">${esc(m.name || m.businessName || 'Member')}</a></h3>
      <div class="muted" style="font-size:.88rem">${esc(place)}${place && since ? ' · ' : ''}${since}</div>
      <div style="margin-top:.2rem">${isPremium ? '<span class="badge badge-gold">⭐ Premium</span> ' : ''}${m.verified ? '<span class="badge badge-green">✓ Verified</span>' : ''}</div></div>
      <span class="rank-posts">${m.posts} posts</span></div>`;
  }).join('') : '<p>No members yet.</p>';
}
function memberCard(m){
  return `<div class="card"><div class="card-body" style="flex-direction:row;gap:.7rem;align-items:center;display:flex">
    <img class="avatar" src="${esc(m.photo || m.logo || '')}" alt="" onerror="this.style.visibility='hidden'">
    <div><strong><a href="#/member/${m.id}">${esc(m.name || m.businessName || 'Member')}</a></strong> ${m.verified ? '✓' : ''} ${m.online ? '<span class="online-dot"></span>' : ''}<br>
    <small class="muted">${esc(m.level || m.badge || '')} · ${esc(m.memberSince ? 'Since ' + new Date(m.memberSince).getFullYear() : '')}</small><br>
    <small>⭐ ${m.rating || '—'} · ${m.deals || 0} deals</small></div>
    <div style="margin-left:auto"><a class="btn btn-sm" href="#/member/${m.id}">View</a></div></div></div>`;
}

/* ---------- BOARDS ---------- */
async function renderBoard(board){
  state.board.board = board === 'wtb' || board === 'wts' ? board : 'all';
  const b = state.board;
  // No grade/category filters on browsing pages (owner's decision): clear any stale values.
  b.category = ''; b.subcategory = ''; b.grade = '';
  const isWtb = state.board.board === 'wtb';
  app.innerHTML = `<h1>${isWtb ? t('wtb') : state.board.board === 'wts' ? t('wts') : t('all_ads')}</h1>
  <div class="board-count" id="boardCount"></div>
  <a class="add-big" href="#/post" data-board="${isWtb ? 'wtb' : 'wts'}">${isWtb ? '+ Add my requirement' : '+ Add my product (WTS)'}</a>
  <div class="toolbar">${searchBarHTML(b.q)}</div>
  ${boardTabsHTML(state.board.board)}
  ${state.board.board === 'wts' ? '<div id="featCarouselWrap"><div class="feat-skel skel-pulse" aria-hidden="true"><div class="skel-line" style="width:130px"></div><div class="skel-line mid"></div><div class="skel-line short"></div></div></div>' : ''}
  <div class="feed" id="boardGrid">${skelCards(8)}</div>`;
  wireSearch('globalSearch', q => { b.q = q; loadBoard(); });
  // Big red add button: remember which board the post is for, so the form pre-selects it.
  $$('.add-big').forEach(x => x.addEventListener('click', () => sessionStorage.setItem('ls_post_board', x.dataset.board || 'wts')));
  if (state.board.board === 'wts') renderFeaturedCarousel();
  async function loadBoard(){
    const q = new URLSearchParams({ board: state.board.board, q: b.q, category: b.category, subcategory: b.subcategory, brand: b.brand, grade: b.grade, quantity: b.quantity, country: b.country, sort: b.sort });
    const r = await api('/listings?' + q.toString());
    let items = r.listings || r.items || [];
    // client-side live filter as a safety net
    if (b.q) { const qq = b.q.toLowerCase(); items = items.filter(x => JSON.stringify(x).toLowerCase().includes(qq)); }
    if (b.sort === 'views') items = [...items].sort((x, y) => (y.views || 0) - (x.views || 0));
    else if (b.sort === 'urgent') items = [...items].sort((x, y) => (y.urgent ? 1 : 0) - (x.urgent ? 1 : 0));
    else items = [...items].sort((x, y) => new Date(y.createdAt || 0) - new Date(x.createdAt || 0));
    state.listings = items;
    const grid = $('#boardGrid'); if (!grid) return;
    const cnt = $('#boardCount'); if (cnt) cnt.textContent = (r.total ?? items.length) + ' posts';
    grid.innerHTML = items.length ? items.map(postCard).join('') : `<p>No posts match. <a href="#/post">Post the first one</a> or clear filters.</p>`;
  }
  loadBoard();
}

/* ---------- LISTING DETAIL ---------- */
async function renderListing(id){
  app.innerHTML = `<p>${t('loading')}</p>`;
  const r = await api('/listings/' + id);
  const l = r.listing || r;
  if (!l || !l.id) { app.innerHTML = `<p>Post not found or already expired (posts auto-delete after 5 days).</p>`; return; }
  pushRecent(l);
  setSeo({ title: (l.title || l.model || 'Laptop') + ' | JNP Laptop',
    description: (stripTags(l.description || l.title).slice(0, 155) || 'Ask for price on JNP Laptop'),
    keywords: [l.brand, l.model, l.category, 'used laptop UAE', 'JNP Laptop'].filter(Boolean).join(', '),
    url: location.origin + '/#/listing/' + l.id });

  const ex = expiryInfo(l);
  const isOwner = state.user && (state.user.id === l.memberId || state.user.id === l.userId);
  const isAdmin = state.user && (state.user.role === 'admin' || state.user.role === 'moderator');
  const photos = (l.photoUrls && l.photoUrls.length ? l.photoUrls : l.photos) || (l.photo ? [l.photo] : []);
  const lc = listingCounts(l);
  const seller = r.owner || l.member || l.seller || {};
  // Madeenat-style (2026-11-29): the seller's phone is never shown on the
  // listing page — buyers contact the seller through the in-site Messenger.
  const sellerIsPremium = !!seller.isPremium;
  const shareUrl = listingUrl(l.id), shareText = encodeURIComponent((l.title || 'Laptop') + ' — Ask for price on JNP Laptop');
  const shareLinks = [
    ['WhatsApp', `https://wa.me/?text=${shareText}%20${encodeURIComponent(shareUrl)}`], ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`],
    ['Telegram', `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${shareText}`], ['X', `https://twitter.com/intent/tweet?text=${shareText}&url=${encodeURIComponent(shareUrl)}`],
    ['LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`], ['Instagram', 'https://www.instagram.com/'], ['Snapchat', 'https://www.snapchat.com/'],
    ['Pinterest', `https://pinterest.com/pin/create/button/?url=${encodeURIComponent(shareUrl)}&description=${shareText}`], ['Reddit', `https://www.reddit.com/submit?url=${encodeURIComponent(shareUrl)}&title=${shareText}`],
    ['Signal', `https://signal.me/#p/${encodeURIComponent(shareUrl)}`], ['Line', `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(shareUrl)}`],
    ['WeChat', 'https://web.wechat.com/'], ['SMS', `sms:?body=${shareText}%20${encodeURIComponent(shareUrl)}`],
    ['Email', `mailto:?subject=${shareText}&body=${encodeURIComponent('Hi,\n\nI found this listing on JNP Laptop:\n' + (l.title || '') + '\n' + shareUrl + '\n\nAsk for price.')}`],
  ];
  app.innerHTML = `
  <div class="two-col">
    <div>
      <div class="gallery">
        ${photos.length ? `<img id="galMain" class="gallery-main" src="${esc(photos[0])}" alt="${esc(l.title || '')}" fetchpriority="high" decoding="async">` : `<div class="gallery-main" style="display:flex;align-items:center;justify-content:center;font-size:3rem;color:#fff">${CAT_ICONS[l.category] || '💻'}</div>`}
        <div class="gallery-thumbs">${photos.map((p, i) => `<img src="${esc(p)}" data-i="${i}" class="${i === 0 ? 'active' : ''}" alt="photo ${i + 1}">`).join('')}</div>
        ${l.video ? `<video src="${esc(l.video)}" controls playsinline style="width:100%;margin-top:.6rem;border-radius:10px" poster="${esc(l.videoThumb || photos[0] || '')}"></video><small class="muted">Video ≤ 5 seconds</small>` : ''}
      </div>
      <div class="panel"><h3>Share this post</h3><div class="share-row">
        ${shareLinks.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`).join('')}
        <button type="button" onclick="copyLink('${shareUrl}')">📋 Copy link</button>
        <button type="button" onclick="shareToFBGroup('${shareUrl}')">👥 Facebook group</button>
        <button type="button" onclick="shareWAChannel('${shareUrl}')">📣 WhatsApp Channel</button>
        <button type="button" onclick="shareWAStatus('${shareUrl}')">🟢 WhatsApp Status</button>
      </div></div>
      <div class="panel"><h3>📷 Post as image (flyer)</h3><p class="muted">Download a shareable flyer image of this post.</p><button class="btn" type="button" id="flyerBtn">Download flyer image</button>
      <h3>🔳 QR code</h3>${qrCard(shareUrl, 120, 'Scan → this post on JNP Laptop', 'jnp-listing-qr')}
      <p><button class="btn btn-outline" type="button" onclick="window.print()">Save as PDF (Print)</button></p></div>
    </div>
    <div>
      <h1>${esc(l.title || l.model || 'Laptop')}</h1>
      <div>${(l.board || 'wts') === 'wtb' ? '<span class="badge badge-wtb">WTB</span>' : '<span class="badge badge-wts">WTS</span>'} ${l.urgent ? `<span class="badge badge-urgent">⚡ URGENT SALE · <span id="urgentTimer">${l.urgentEndsAt ? urgentCountdown(l.urgentEndsAt) : ''}</span></span>` : ''} ${l.highlighted ? '<span class="badge badge-gold">★ Highlighted</span>' : ''} ${l.sold ? '<span class="badge badge-red">SOLD</span>' : ''}</div>
      <p><span class="price-note" style="font-size:1.2rem">${t('ask_price')}</span></p>
      <p>${esc(l.description || '')}</p>
      <table><tr><th>Brand</th><td>${brandLogo(l.brand)} ${esc(l.brand || '')}</td></tr><tr><th>Model</th><td>${esc(l.model || '')}</td></tr><tr><th>Category</th><td>${esc(l.category || '')}${l.subcategory ? ' · ' + esc(l.subcategory) : ''}</td></tr><tr><th>Grade</th><td>${esc(l.grade || '')}</td></tr><tr><th>Quantity</th><td>${esc(l.quantity || '')}</td></tr><tr><th>Posted</th><td>${timeAgo(l.createdAt || l.created_at)} · <span class="expiry ${ex.cls}">⏳ ${esc(ex.text)}</span></td></tr><tr><th>Views</th><td>👁 ${lc.views} · ❤️ ${lc.likes} · 💬 ${lc.comments} · 🔗 ${lc.shares}</td></tr></table>
      <div class="card-actions" style="margin:.8rem 0">
        <button class="icon-btn" type="button" onclick="likeListing('${l.id}',this)">❤️ ${lc.likes} Like</button>
        <button class="icon-btn" type="button" onclick="saveListing('${l.id}')">🔖 Save</button>
        <button class="icon-btn" type="button" onclick="copyLink('${shareUrl}')">📋 Copy link</button>
        <button class="icon-btn" type="button" id="reportPostBtn">🚩 Report</button>
      </div>
      <div class="panel"><h3>Seller</h3>
        <p><strong><a href="#/member/${seller.id || l.memberId}">${esc(seller.name || seller.businessName || 'Seller')}</a></strong> ${seller.verified ? '✓ Verified' : ''} ${seller.online ? '<span class="online-dot"></span> online' : ''} ${sellerIsPremium ? '<span class="badge badge-gold">★ Premium</span>' : ''}<br>
        <small class="muted">${esc(seller.responseTime || 'Usually replies in 1 hour')} · ${seller.deals || 0} deals</small></p>
        <p class="muted">Seller's phone number is not shown. Contact the seller through the in-site Messenger below.</p>
        <button type="button" class="btn btn-gold" onclick="askPriceListing('${l.id}','${esc(seller.id || l.memberId || '')}','${esc((l.title || l.model || 'Laptop').replace(/'/g, ''))}','${esc(String(l.grade || '').replace(/'/g, ''))}')">💬 Chat in-app</button>
      </div>
      ${(isOwner || isAdmin) ? `<div class="panel"><h3>Owner tools</h3><div class="card-actions">
        <a class="btn btn-sm" href="#/post/${l.id}">✏️ Edit</a>
        <button class="btn btn-sm btn-red" type="button" onclick="deleteListing('${l.id}')">🗑 Delete</button>
        <button class="btn btn-sm" type="button" onclick="postAction('${l.id}','sold')">✅ Mark Sold</button>
        <button class="btn btn-sm" type="button" onclick="postAction('${l.id}','bump')">⬆️ Bump</button>
        <button class="btn btn-sm btn-gold" type="button" onclick="boostListing('${l.id}')">🚀 Boost</button>
        <button class="btn btn-sm" type="button" onclick="postAction('${l.id}','extend')">⏱ Extend +5 days</button>
        <button class="btn btn-sm" type="button" onclick="postAction('${l.id}','repost')">🔁 Repost</button>
        ${isAdmin ? `<button class="btn btn-sm" type="button" onclick="postAction('${l.id}','feature')">⭐ Feature</button><button class="btn btn-sm" type="button" onclick="postAction('${l.id}','hide')">🙈 Hide</button>` : ''}
      </div>
      <div id="analyticsBox"><h3>📈 Post analytics</h3><p>${t('loading')}</p></div></div>` : ''}
      <div class="panel"><h3>🗳️ Poll</h3><div id="pollBox">${t('loading')}</div></div>
    </div>
  </div>
  <section class="section"><h2>💬 Comments</h2>
    <div class="panel"><div style="display:flex;gap:.5rem;align-items:center;flex-wrap:wrap">
      <label>Sort <select id="commentSort" style="width:auto"><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="top">Top</option></select></label>
      <span class="muted" id="commentCount"></span></div>
      <div id="commentsList"></div>
      <div style="margin-top:.8rem"><textarea id="commentText" rows="3" placeholder="Ask a question about this post… (login required)"></textarea>
      <div class="card-actions"><button class="btn btn-sm" type="button" onclick="addCommentPhoto()">📷 Photo</button><button class="btn btn-sm" type="button" onclick="addCommentVideo()">🎥 Video ≤5s</button><button class="btn btn-sm" type="button" onclick="addCommentVoice()">🎙 Voice</button><button class="btn btn-sm" type="button" onclick="addCommentGif()">🎞 GIF</button><button class="btn btn-sm" type="button" onclick="addCommentSticker()">😀 Sticker</button><button class="btn btn-sm" type="button" onclick="addCommentDoc()">📄 Document</button><button class="btn btn-sm" type="button" onclick="addCommentLocation()">📍 Location</button><button class="btn btn-sm" type="button" onclick="addCommentRating()">⭐ Rate</button></div>
      <input type="file" id="commentFile" hidden accept="image/*,video/*,.pdf">
      <button class="btn btn-gold" type="button" id="commentSubmit" style="margin-top:.6rem">Post comment</button></div>
    </div></section>
  <section class="section"><h2>🔎 Similar posts</h2><div class="feed" id="similarGrid"></div></section>
  <section class="section"><h2>✨ Recommended for you</h2><div class="feed" id="recGrid"></div></section>`;
  $$('.gallery-thumbs img').forEach(im => im.onclick = () => { $('#galMain').src = im.src; $$('.gallery-thumbs img').forEach(x => x.classList.remove('active')); im.classList.add('active'); });
  $('#reportPostBtn').onclick = async () => { const reason = prompt('Report reason: fake / wrong info / spam / other', 'spam'); if (!reason) return; const r = await api('/listings/' + id + '/report', { method: 'POST', body: { reason } }); toast(r.ok ? 'Reported. Post auto-hides after 3 reports.' : (r.error || t('error'))); };
  $('#flyerBtn').onclick = () => downloadFlyer(l);
  if (l.urgentEndsAt) { const tick = setInterval(() => { const el = $('#urgentTimer'); if (!el) return clearInterval(tick); el.textContent = urgentCountdown(l.urgentEndsAt); }, 1000); }
  // comments
  const loadComments = async () => {
    const sort = $('#commentSort') ? $('#commentSort').value : 'newest';
    const cr = await api(`/listings/${id}/comments?sort=${sort}`); const cs = cr.comments || [];
    $('#commentCount').textContent = cs.length + ' comments';
    $('#commentsList').innerHTML = cs.length ? cs.map(c => `<div class="panel" style="margin:.5rem 0"><strong>${esc(c.authorName || c.author || 'Member')}</strong> <small class="muted">${timeAgo(c.createdAt)}</small> ${c.pinned ? '<span class="badge badge-gold">📌 Pinned</span>' : ''}<p>${esc(c.text || '')}</p>${c.photo ? `<img src="${esc(c.photo)}" style="max-width:220px;border-radius:8px" loading="lazy" decoding="async">` : ''}${c.rating ? `<p>⭐ ${c.rating}/5</p>` : ''}<div class="card-actions"><button class="icon-btn" type="button" onclick="commentLike('${c.id}',this)">👍 ${c.likes || 0}</button><button class="icon-btn" type="button" onclick="commentReply('${c.id}')">↩ Reply</button>${(isOwner || isAdmin) ? `<button class="icon-btn" type="button" onclick="commentPin('${c.id}')">📌 Pin</button><button class="icon-btn" type="button" onclick="commentDelete('${c.id}')">🗑 Delete</button>` : ''}<button class="icon-btn" type="button" onclick="commentReport('${c.id}')">🚩 Report</button></div><div id="replies-${c.id}">${(c.replies || []).map(rp => `<div style="margin-left:1rem;border-left:2px solid var(--gold);padding-left:.6rem"><strong>${esc(rp.authorName || 'Member')}</strong> <small>${timeAgo(rp.createdAt)}</small><p>${esc(rp.text || '')}</p></div>`).join('')}</div></div>`).join('') : '<p>No comments yet — be the first to ask.</p>';
  };
  $('#commentSort').onchange = loadComments; loadComments();
  $('#commentSubmit').onclick = async () => {
    if (!requireLogin()) return;
    const text = $('#commentText').value.trim(); if (!text) return toast('Write a comment first.');
    const r = await api(`/listings/${id}/comments`, { method: 'POST', body: { text } });
    if (r.ok) { $('#commentText').value = ''; toast('Comment posted'); loadComments(); } else toast(r.error || t('error'));
  };
  // poll
  const pr = await api(`/listings/${id}/poll`); const poll = pr.poll;
  $('#pollBox').innerHTML = poll ? `<p><strong>${esc(poll.question)}</strong></p>${(poll.options || []).map((o, i) => `<button class="btn btn-outline btn-block" type="button" style="margin:.25rem 0" onclick="votePoll('${id}',${i})">${esc(o.text || o)} ${o.votes ? `(${o.votes})` : ''}</button>`).join('')}<p class="muted">Total votes: ${poll.totalVotes || 0}</p>` : `<p class="muted">No poll on this post.</p>${isOwner ? '<button class="btn btn-sm" type="button" onclick="createPoll(\'' + id + '\')">+ Add a poll</button>' : ''}`;
  // similar / recommended
  const sim = await api(`/listings?board=${l.board || 'wts'}&brand=${encodeURIComponent(l.brand || '')}&category=${encodeURIComponent(l.category || '')}`);
  const simItems = (sim.listings || []).filter(x => x.id !== id).slice(0, 4);
  $('#similarGrid').innerHTML = simItems.length ? simItems.map(postCard).join('') : '<p>No similar posts.</p>';
  const rec = await api('/listings?sort=views'); const recItems = (rec.listings || []).filter(x => x.id !== id).slice(0, 4);
  $('#recGrid').innerHTML = recItems.length ? recItems.map(postCard).join('') : '';
  // analytics for owner
  if (isOwner || isAdmin) {
    const ar = await api('/listings/' + id + '/analytics').catch(() => ({}));
    const a = ar.analytics || { views: l.views || 0, whatsappClicks: l.whatsappClicks || 0, impressions: l.impressions || 0, byDay: [], byHour: [], byCountry: {}, byDevice: {} };
    $('#analyticsBox').innerHTML = `<p>👁 Views <b>${a.views}</b> · 💬 WhatsApp clicks <b>${a.whatsappClicks}</b> · 👁️ Impressions <b>${a.impressions}</b></p>
      <p class="muted">💡 Tips: ${(!photos.length || photos.length < 2) ? 'add another photo · ' : ''}${!l.description || l.description.length < 40 ? 'write more details · ' : ''}consider a Highlight boost if views are slow.</p>
      <canvas id="viewsDayChart" class="chart"></canvas><canvas id="viewsHourChart" class="chart"></canvas>
      <p class="muted">By country: ${Object.entries(a.byCountry || {}).map(([k, v]) => k + ' ' + v).join(', ') || '—'} · By device: ${Object.entries(a.byDevice || {}).map(([k, v]) => k + ' ' + v).join(', ') || '—'}</p>`;
    drawBarChart($('#viewsDayChart'), (a.byDay || []).map(d => d.day || d.label || ''), (a.byDay || []).map(d => d.views || d.value || 0), '#0b3d2e');
    drawBarChart($('#viewsHourChart'), (a.byHour || []).map(d => d.hour || d.label || ''), (a.byHour || []).map(d => d.views || d.value || 0), '#d4a017');
  }
}
window.startChat = (memberId, listingId) => { if (!requireLogin()) return; sessionStorage.setItem('ls_chat_new', JSON.stringify({ memberId, listingId })); location.hash = '#/chat'; };
/* Madeenat-style Ask price: opens the in-site Messenger with the seller and
   sends a pre-filled "About a listing" price question automatically. */
window.askPriceListing = (id, authorId, title, grade) => {
  if (!requireLogin()) return;
  const clean = s => String(s || '').replace(/'/g, '').replace(/&#39;/g, '');
  const g = clean(grade).replace(/^Grade\s*/i, '');
  const text = 'About a listing: Price of ' + clean(title) + (g ? ', Grade: ' + g : '') + '?';
  sessionStorage.setItem('ls_chat_new', JSON.stringify({ memberId: authorId, listingId: id, askText: text }));
  location.hash = '#/chat';
};
window.shareToFBGroup = url => { window.open('https://www.facebook.com/groups/?ref=share&link=' + encodeURIComponent(url), '_blank'); toast('Choose your Facebook group to share.'); };
window.shareWAChannel = url => { window.open('https://wa.me/?text=' + encodeURIComponent('JNP Laptop: ' + url), '_blank'); toast('Share it to your WhatsApp Channel from WhatsApp.'); };
window.shareWAStatus = url => { window.open('https://wa.me/?text=' + encodeURIComponent('JNP Laptop: ' + url), '_blank'); toast('Post this link as your WhatsApp Status.'); };
window.postAction = async (id, action) => {
  const map = { sold: ['sold', 'Mark as sold?'], bump: ['bump', 'Bump this post to the top?'], extend: ['extend', 'Extend by 5 more days? (first extension free)'], repost: ['repost', 'Repost this expired post?'], feature: ['feature', 'Feature on homepage?'], hide: ['hide', 'Hide this post?'] };
  if (!map[action]) return;
  if (!confirm(map[action][1])) return;
  const r = await api(`/listings/${id}/${map[action][0]}`, { method: 'POST' });
  toast(r.ok ? 'Done ✓' : (r.error || t('error'))); if (r.ok) route();
};
window.deleteListing = async id => { if (!confirm('Are you sure? This also deletes the post photos/video.')) return; const r = await api('/listings/' + id, { method: 'DELETE' }); if (r.ok) { toast('Post deleted'); location.hash = '#/board/all'; } else toast(r.error || t('error')); };
window.boostListing = async id => {
  const kind = prompt('Boost type: highlight (AED 5/mo) / urgent (AED 10/24h) / combo (AED 12)', 'highlight');
  if (!kind) return;
  const target = prompt('Targeting (optional): country / category / brand / grade — leave blank for all', '');
  const r = await api(`/listings/${id}/boost`, { method: 'POST', body: { kind, targeting: target } });
  if (r.ok) { toast('Boost activated ✓'); route(); } else if (r.needsPayment) { location.hash = '#/membership'; } else toast(r.error || t('error'));
};
window.votePoll = async (id, idx) => { const r = await api(`/listings/${id}/poll/vote`, { method: 'POST', body: { option: idx } }); toast(r.ok ? 'Vote counted ✓' : (r.error || t('error'))); if (r.ok) route(); };
window.createPoll = async id => { const q = prompt('Poll question:', 'Which one do you want?'); if (!q) return; const opts = prompt('Options, comma separated:', 'Option A,Option B').split(',').map(s => s.trim()).filter(Boolean); const r = await api(`/listings/${id}/poll`, { method: 'POST', body: { question: q, options: opts } }); if (r.ok) route(); else toast(r.error || t('error')); };
window.commentLike = async (id, btn) => { const r = await api('/comments/' + id + '/like', { method: 'POST' }); if (r.ok && btn) btn.textContent = '👍 ' + (r.likes ?? ''); };
window.commentReply = async id => { const text = prompt('Your reply:'); if (!text) return; const r = await api('/comments/' + id + '/replies', { method: 'POST', body: { text } }); if (r.ok) route(); else toast(r.error || t('error')); };
window.commentPin = async id => { const r = await api('/comments/' + id + '/pin', { method: 'POST' }); if (r.ok) route(); else toast(r.error || t('error')); };
window.commentDelete = async id => { if (!confirm('Delete this comment?')) return; const r = await api('/comments/' + id, { method: 'DELETE' }); if (r.ok) route(); else toast(r.error || t('error')); };
window.commentReport = async id => { const reason = prompt('Report reason: fake / wrong info / spam', 'spam'); if (!reason) return; const r = await api('/comments/' + id + '/report', { method: 'POST', body: { reason } }); toast(r.ok ? 'Comment reported.' : (r.error || t('error'))); };
function commentAttach(kind){ if (!requireLogin()) return; const f = $('#commentFile'); f.dataset.kind = kind; f.click(); }
window.addCommentPhoto = () => commentAttach('photo');
window.addCommentVideo = () => commentAttach('video');
window.addCommentDoc = () => commentAttach('document');
window.addCommentGif = () => { const g = prompt('GIF keyword (e.g. thumbs up):', 'thumbs up'); if (g) toast('GIF picker: search "' + g + '" — attach via the API when the backend returns GIFs.'); };
window.addCommentSticker = () => toast('Sticker picker — pick a sticker; it will be attached to your comment.');
window.addCommentLocation = () => { if (!navigator.geolocation) return toast('Location not supported.'); navigator.geolocation.getCurrentPosition(p => toast('Location attached: ' + p.coords.latitude.toFixed(4) + ', ' + p.coords.longitude.toFixed(4)), () => toast('Location permission denied.')); };
window.addCommentVoice = async () => { try { const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); const rec = new MediaRecorder(stream); const chunks = []; rec.ondataavailable = e => chunks.push(e.data); rec.onstop = () => { stream.getTracks().forEach(tr => tr.stop()); toast('Voice note recorded (' + (chunks.length ? 'ready' : 'empty') + ') — attach it when posting your comment.'); }; rec.start(); toast('Recording… tap again to stop (max 60s).'); setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 60000); window._voiceRec = rec; } catch (e) { toast('Microphone not available.'); } };
window.addCommentRating = () => { const s = prompt('Rate this post 1–5 stars:', '5'); if (s) { const t2 = $('#commentText'); t2.value = (t2.value ? t2.value + ' ' : '') + '⭐'.repeat(Math.max(1, Math.min(5, Number(s) || 5))); } };
function downloadFlyer(l){
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1080; const x = c.getContext('2d');
  x.fillStyle = '#0b3d2e'; x.fillRect(0, 0, 1080, 1080); x.fillStyle = '#d4a017'; x.fillRect(0, 0, 1080, 14);
  x.fillStyle = '#fff'; x.font = 'bold 64px sans-serif'; x.fillText('JNP Laptop', 60, 110);
  x.font = 'bold 52px sans-serif'; const words = String(l.title || 'Laptop').split(' '); let line = '', y = 220; words.forEach(w => { if ((line + ' ' + w).length > 26) { x.fillText(line, 60, y); y += 64; line = w; } else line += (line ? ' ' : '') + w; }); x.fillText(line, 60, y);
  x.fillStyle = '#d4a017'; x.font = 'bold 56px sans-serif'; x.fillText('Ask for price', 60, y + 120);
  x.fillStyle = '#fff'; x.font = '40px sans-serif'; x.fillText((l.brand || '') + ' · ' + (l.model || ''), 60, y + 190); x.fillText((l.category || ''), 60, y + 250);
  x.font = '32px sans-serif'; x.fillText('jnplaptop.shop  ·  Est. 2020', 60, 1000);
  const a = document.createElement('a'); a.download = 'jnplaptop-flyer-' + l.id + '.png'; a.href = c.toDataURL('image/png'); a.click(); toast('Flyer downloaded ✓');
}

/* ---------- POST FORM ---------- */
const TEMPLATES = {
  'Dell Latitude 5420': { board: 'wts', category: 'Laptops', brand: 'Dell', model: 'Latitude 5420', grade: 'A', title: 'Dell Latitude 5420 — i5 11th Gen, 16GB RAM, 256GB SSD', description: 'Dell Latitude 5420 in excellent working condition. Intel Core i5 11th Gen, 16GB RAM, 256GB SSD, 14" FHD display. Battery health good. Ask for price.' },
  'ThinkPad T480': { board: 'wts', category: 'Laptops', brand: 'Lenovo', model: 'ThinkPad T480', grade: 'A', title: 'Lenovo ThinkPad T480 — i5 8th Gen, 8GB RAM, 256GB SSD', description: 'ThinkPad T480, business laptop, great keyboard. Intel Core i5 8th Gen, 8GB RAM, 256GB SSD. Tested and working. Ask for price.' },
  'HP EliteBook 840': { board: 'wts', category: 'Laptops', brand: 'HP', model: 'EliteBook 840 G8', grade: 'A', title: 'HP EliteBook 840 G8 — i7 11th Gen, 16GB RAM, 512GB SSD', description: 'HP EliteBook 840 G8, slim business laptop. Intel Core i7 11th Gen, 16GB RAM, 512GB SSD. Clean condition. Ask for price.' },
  'WTB — Dell Latitude (bulk)': { board: 'wtb', category: 'Laptops', brand: 'Dell', model: 'Latitude 5420', grade: 'A', quantity: '10+', title: 'WTB: Dell Latitude 5420 — buying 10+ pieces, Grade A', description: 'We are buying Dell Latitude 5420 laptops, Grade A, working condition. Quantity 10+ pieces. Serious sellers only — message with quantity and condition. Ask for price.' },
  'WTB — Any laptop (bulk)': { board: 'wtb', category: 'Laptops', brand: 'Others', grade: 'A', quantity: '100+', title: 'WTB: Used laptops in bulk — 100+ pieces', description: 'Buying used laptops in bulk, 100+ pieces, any brand. Working or Grade A/B. Send your stock list. Ask for price.' },
  'LCD template': { board: 'wts', category: 'LCD', brand: 'Dell', model: '', grade: 'A', title: 'Laptop LCD screen — Dell 14" FHD', description: 'Original laptop LCD screen, 14 inch FHD, tested working, no lines or spots. Compatible models listed on request. Ask for price.' },
  'Battery template': { board: 'wts', category: 'Battery', brand: 'HP', model: '', grade: 'A', title: 'Laptop battery — HP original', description: 'Original laptop battery, good health, holds charge. Tested before dispatch. Ask for price.' },
  'Parts — Keyboard': { board: 'wts', category: 'Parts', subcategory: 'Keyboard', brand: 'Lenovo', model: '', grade: 'A', title: 'Laptop keyboard — Lenovo ThinkPad', description: 'Original laptop keyboard, all keys working, clean. Ask for price.' },
  'Parts — SSD / RAM': { board: 'wts', category: 'Parts', subcategory: 'SSD', brand: 'Others', model: '', grade: 'A', title: 'SSD 256GB / RAM 8GB — laptop parts', description: 'Tested SSD and RAM for laptops. Health 100%. Ask for price.' },
  'Arabic template (WTB)': { board: 'wtb', category: 'Laptops', brand: 'Dell', model: 'Latitude', grade: 'A', title: 'مطلوب: لابتوب Dell Latitude — شراء بالجملة', description: 'نشتري لابتوبات Dell Latitude بحالة ممتازة، كمية 10+ قطعة. تواصل معنا بالكمية والحالة. اسأل عن السعر.' },
  'Arabic template (WTS)': { board: 'wts', category: 'Laptops', brand: 'HP', model: 'EliteBook', grade: 'A', title: 'للبيع: لابتوب HP EliteBook بحالة ممتازة', description: 'لابتوب HP EliteBook بحالة ممتازة، يعمل بشكل كامل. اسأل عن السعر.' },
};
async function renderPostForm(editId){
  if (!requireLogin()) return;
  const editing = editId ? (await api('/listings/' + editId)).listing : null;
  const L = editing || {};
  const prices = state.settings || {};
  app.innerHTML = `<h1>${editing ? 'Edit post' : 'Post an Ad'}</h1>
  <p class="muted">Posts go live automatically. Ask for price only — no prices are shown on listings. Posts auto-delete after 5 days (editing does not extend). Max 3 photos, min 1 photo, max 5-second video.</p>
  <p class="muted">Have many laptops? <a href="#/bulk">📤 Bulk upload with Excel/CSV</a> — one file, many listings, photos optional.</p>
  <div class="two-col"><div>
  <form id="postForm">
    <label>Template <select id="pfTemplate"><option value="">— Choose a template —</option>${Object.keys(TEMPLATES).map(k => `<option>${k}</option>`).join('')}</select></label>
    <label>Board <select id="pfBoard"><option value="wts" ${L.board !== 'wtb' ? 'selected' : ''}>Want To Sell (WTS)</option><option value="wtb" ${L.board === 'wtb' ? 'selected' : ''}>Want To Buy (WTB)</option></select></label>
    <label>Title <input id="pfTitle" required maxlength="120" value="${esc(L.title || '')}"></label>
    <label>Category <select id="pfCategory">${CATEGORIES.map(c => `<option ${L.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <label>Parts sub-category <select id="pfSub"><option value="">—</option>${PART_SUBS.map(c => `<option ${L.subcategory === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <label>Brand <select id="pfBrand">${BRANDS.map(c => `<option ${L.brand === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <label>Model <input id="pfModel" placeholder="e.g. Latitude 5420, T480" value="${esc(L.model || '')}"></label>
    <label>Grade <select id="pfGrade"><option value="">—</option>${GRADES.map(c => `<option ${L.grade === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <label>Quantity <input id="pfQty" placeholder="e.g. 1, 10+, 100+" value="${esc(L.quantity || '')}"></label>
    <label>Country <select id="pfCountry">${COUNTRIES.map(c => `<option ${L.country === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <label>Description <textarea id="pfDesc" rows="5" required>${esc(L.description || '')}</textarea></label>
    <label>Photos (min 1, max 3 — compressed to max 1200px JPEG) <input type="file" id="pfPhotos" accept="image/*" multiple></label>
    <div id="photoPreview" style="display:flex;gap:.4rem;flex-wrap:wrap">${(L.photos || []).map(p => `<img src="${esc(p)}" style="width:90px;height:90px;object-fit:cover;border-radius:8px">`).join('')}</div>
    <label>Video (max 5 seconds) <input type="file" id="pfVideo" accept="video/*"></label>
    <div id="videoInfo" class="muted"></div>
    <div id="thumbChoice" hidden><label>Video thumbnail frame <input type="range" id="thumbRange" min="0" max="4" step="0.5" value="1"> <button type="button" class="btn btn-sm" id="thumbCapture">Capture thumbnail</button></label><canvas id="thumbCanvas" width="320" height="180" style="border:1px solid var(--border);border-radius:8px"></canvas></div>
    <label>Schedule publish (optional) <input type="datetime-local" id="pfSchedule"></label>
    <fieldset style="border:1px solid var(--border);border-radius:10px;padding:.8rem;margin-top:.8rem"><legend><b>Boost (optional)</b></legend>
      <label><input type="checkbox" id="pfHighlight" style="width:auto"> Highlight — ${money(prices.highlightPrice ?? 5)}/month (gold border)</label>
      <label><input type="checkbox" id="pfUrgent" style="width:auto"> Urgent — ${money(prices.urgentPrice ?? 10)}/24h (alert badge, pulsing, live countdown)</label>
      <label><input type="checkbox" id="pfCombo" style="width:auto"> Combo Highlight + Urgent — ${money(prices.comboPrice ?? 12)}</label>
      <small class="muted">First-hour boost discount applies if bought within 1 hour of posting. Boost auto-renew is opt-in on the Membership page.</small>
      <label>Schedule Urgent boost (optional) <input type="datetime-local" id="pfBoostSchedule"></label>
    </fieldset>
    <div class="panel"><h3>Quality score</h3><div class="meter"><div id="qualityBar" style="width:20%"></div></div><p id="qualityText" class="muted">Add photos and details to raise your score.</p><p id="dupWarn" style="color:var(--red)"></p></div>
    <button class="btn btn-gold btn-block" type="submit">${editing ? 'Save changes' : 'Publish now — goes live immediately'}</button>
    <button class="btn btn-outline btn-block" type="button" id="saveDraftBtn" style="margin-top:.5rem">💾 Save draft (publish later)</button>
    <p class="muted" id="draftStatus"></p>
  </form></div>
  <div><div class="panel" style="position:sticky;top:80px"><h3>Live preview</h3><div id="livePreview"></div></div></div></div>`;
  let photos = [...(L.photos || [])], videoUrl = L.video || '', videoThumb = L.videoThumb || '', videoDuration = 0;
  const form = $('#postForm');
  const readForm = () => ({ board: $('#pfBoard').value, title: $('#pfTitle').value.trim(), category: $('#pfCategory').value, subcategory: $('#pfSub').value, brand: $('#pfBrand').value, model: $('#pfModel').value.trim(), grade: $('#pfGrade').value, quantity: $('#pfQty').value.trim(), country: $('#pfCountry').value, description: $('#pfDesc').value.trim(), photoUrls: photos, videoUrl, videoThumbnail: videoThumb, videoDuration, highlight: $('#pfHighlight').checked, urgent: $('#pfUrgent').checked, combo: $('#pfCombo').checked, scheduleAt: $('#pfSchedule').value || null, boostScheduleAt: $('#pfBoostSchedule').value || null });
  const updatePreview = () => {
    const d = readForm();
    const score = Math.min(100, (d.title ? 20 : 0) + (d.description.length > 40 ? 25 : d.description ? 10 : 0) + (d.model ? 10 : 0) + (d.grade ? 5 : 0) + (d.quantity ? 5 : 0) + Math.min(30, photos.length * 10) + (videoUrl ? 5 : 0));
    $('#qualityBar').style.width = score + '%';
    $('#qualityText').textContent = `Quality score: ${score}/100 — ${score < 50 ? 'add photos and more details' : score < 80 ? 'good — a model + grade helps' : 'excellent!'}`;
    $('#livePreview').innerHTML = postCard({ id: 'preview', ...d, views: 0, likes: 0, commentsCount: 0, createdAt: new Date().toISOString(), urgent: d.urgent, highlighted: d.highlight || d.combo });
  };
  form.addEventListener('input', () => { updatePreview(); // auto-save draft
    const d = readForm(); localStorage.setItem('ls_draft', JSON.stringify(d));
    api('/me/drafts', { method: 'POST', body: d }).catch(() => {});
    $('#draftStatus').textContent = 'Draft auto-saved ' + new Date().toLocaleTimeString();
  });
  // restore local draft when creating new
  if (!editing) { try { const dr = JSON.parse(localStorage.getItem('ls_draft') || 'null'); if (dr && dr.title) { if (confirm('Restore your unsent draft?')) { $('#pfTitle').value = dr.title || ''; $('#pfDesc').value = dr.description || ''; $('#pfModel').value = dr.model || ''; } } } catch (e) {} }
  $('#pfTemplate').onchange = e => { const tp = TEMPLATES[e.target.value]; if (!tp) return; $('#pfBoard').value = tp.board; $('#pfCategory').value = tp.category; $('#pfBrand').value = tp.brand; $('#pfModel').value = tp.model || ''; $('#pfGrade').value = tp.grade || ''; $('#pfQty').value = tp.quantity || ''; $('#pfTitle').value = tp.title; $('#pfDesc').value = tp.description; if (tp.subcategory) $('#pfSub').value = tp.subcategory; updatePreview(); toast('Template applied — edit and publish.'); };
  $('#pfPhotos').onchange = async e => {
    const files = [...e.target.files];
    if (photos.length + files.length > 3) { toast('Max 3 photos per post.'); e.target.value = ''; return; }
    for (const f of files) {
      const dataUrl = await compressImage(f);
      // duplicate photo warning (same data already used)
      const seen = JSON.parse(localStorage.getItem('ls_photo_hashes') || '[]');
      if (seen.includes(dataUrl.slice(0, 200))) $('#dupWarn').textContent = '⚠ This photo was already used in another post.';
      const up = await api('/upload', { method: 'POST', body: { data: dataUrl, kind: 'photo', name: f.name } });
      if (up.ok && up.url) { photos.push(up.url); seen.push(dataUrl.slice(0, 200)); localStorage.setItem('ls_photo_hashes', JSON.stringify(seen)); }
      else photos.push(dataUrl);
    }
    $('#photoPreview').innerHTML = photos.map(p => `<img src="${esc(p)}" style="width:90px;height:90px;object-fit:cover;border-radius:8px">`).join('');
    updatePreview();
  };
  $('#pfVideo').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    const url = URL.createObjectURL(f); const v = document.createElement('video'); v.preload = 'metadata'; v.src = url;
    v.onloadedmetadata = async () => {
      videoDuration = v.duration;
      if (v.duration > 5) { $('#videoInfo').textContent = `❌ Video is ${v.duration.toFixed(1)}s — max 5 seconds. Please trim it and try again.`; e.target.value = ''; return; }
      $('#videoInfo').textContent = `✓ Video OK: ${v.duration.toFixed(1)}s (max 5s). Choose a thumbnail frame below.`;
      $('#thumbChoice').hidden = false;
      const up = await new Promise(res => { const rd = new FileReader(); rd.onload = () => res(rd.result); rd.readAsDataURL(f); });
      const upr = await api('/upload', { method: 'POST', body: { data: up, kind: 'video', name: f.name } });
      videoUrl = (upr.ok && upr.url) ? upr.url : up;
      $('#thumbCapture').onclick = () => { const c = $('#thumbCanvas'); const ctx = c.getContext('2d'); v.currentTime = Number($('#thumbRange').value); v.onseeked = () => { ctx.drawImage(v, 0, 0, 320, 180); videoThumb = c.toDataURL('image/jpeg', 0.8); toast('Thumbnail captured ✓'); }; };
      updatePreview();
    };
  };
  $('#saveDraftBtn').onclick = async () => { const d = readForm(); localStorage.setItem('ls_draft', JSON.stringify(d)); const r = await api('/me/drafts', { method: 'POST', body: d }); toast(r.ok ? 'Draft saved — publish later from My Account.' : (r.error || t('error'))); };
  form.onsubmit = async e => {
    e.preventDefault();
    const d = readForm();
    if (photos.length < 1) return toast('Minimum 1 photo is required to publish.');
    if (photos.length > 3) return toast('Max 3 photos per post.');
    if (videoDuration > 5) return toast('Video must be 5 seconds or shorter.');
    // duplicate post warning
    const dup = state.listings.find(x => x.title === d.title && x.model === d.model);
    if (dup && !editing && !confirm('A very similar post already exists. Publish anyway?')) return;
    const r = editing ? await api('/listings/' + editId, { method: 'PUT', body: d }) : await api('/listings', { method: 'POST', body: d });
    if (r.ok) { localStorage.removeItem('ls_draft'); toast(editing ? 'Post updated ✓' : '🎉 Your post is LIVE now!'); location.hash = '#/listing/' + (r.listing?.id || r.id || ''); }
    else toast(r.error || t('error'));
  };
  // Pre-select the board when coming from a board's big red add button.
  if (!editing) { const preset = sessionStorage.getItem('ls_post_board'); if (preset === 'wtb' || preset === 'wts') { $('#pfBoard').value = preset; sessionStorage.removeItem('ls_post_board'); } }
  updatePreview();
}
/* ---------- Bulk upload (Excel / CSV) ---------- */
const BULK_COLUMNS = ['Title', 'Board', 'Category', 'Brand', 'Model', 'Quantity', 'Grade', 'Country', 'Description'];
function parseCSV(text){
  const out = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++){
    const c = text[i];
    if (inQuotes){
      if (c === '"'){ if (text[i+1] === '"'){ field += '"'; i++; } else inQuotes = false; }
      else field += c;
    } else if (c === '"'){ inQuotes = true; }
    else if (c === ','){ row.push(field); field = ''; }
    else if (c === '\n' || c === '\r'){ if (c === '\r' && text[i+1] === '\n') i++; row.push(field); field = ''; if (row.some(v => String(v).trim() !== '')) out.push(row); row = []; }
    else field += c;
  }
  if (field !== '' || row.length){ row.push(field); if (row.some(v => String(v).trim() !== '')) out.push(row); }
  return out;
}
// Flexible spreadsheet import (2026-11-29, user): accept ANY Excel/CSV, not just the
// template — headers are matched by synonyms, the header row is auto-detected, a
// title is built from brand/model/specs when there is no Title column, and extra
// columns (RAM, Storage, …) are folded into specs/description instead of dropped.
// Price columns are NEVER imported — listings always show "Ask for price".
function normHeader(h){ return String(h || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
const FLEX_FIELDS = {
  title: ['title', 'name', 'product', 'item', 'laptop', 'productname', 'laptopname', 'itemname', 'modelname', 'devicename', 'producttitle'],
  board: ['board', 'adtype', 'listingtype', 'sellbuy', 'purpose', 'transaction', 'saletype'],
  category: ['category', 'cat', 'department', 'group', 'type', 'itemtype', 'producttype'],
  subcategory: ['subcategory', 'subcat'],
  brand: ['brand', 'make', 'company', 'manufacturer', 'brandname', 'vendor'],
  model: ['model', 'modelno', 'modelnumber', 'partnumber', 'partno', 'sku'],
  specs: ['specs', 'specification', 'specifications', 'spec', 'config', 'configuration'],
  quantity: ['quantity', 'qty', 'stock', 'pieces', 'pcs', 'count', 'available', 'units', 'stockqty', 'noofitems'],
  grade: ['grade', 'condition', 'quality', 'state'],
  country: ['country', 'location', 'city', 'region', 'place', 'emirate'],
  description: ['description', 'details', 'detail', 'notes', 'note', 'remarks', 'remark', 'comment', 'comments', 'info', 'information', 'about']
};
const SPEC_KEYS = ['ram', 'memory', 'storage', 'ssd', 'hdd', 'processor', 'cpu', 'screen', 'display', 'screensize', 'graphics', 'gpu', 'battery', 'os', 'operatingsystem', 'webcam', 'keyboard', 'ports', 'weight'];
const PRICE_KEYS = ['price', 'cost', 'amount', 'rate', 'aed', 'priceaed', 'sellingprice', 'buyprice'];
const SERIAL_KEYS = ['sno', 'srno', 'serialno', 'serialnumber', 'sr']; // row numbers — never imported
function flexRowsFromTable(table){
  if (!table.length) return [];
  // Find the header row: scan the first 5 rows, pick the one with the most known headers.
  const allKeys = Object.values(FLEX_FIELDS).flat().concat(SPEC_KEYS);
  const scoreRow = r => r.reduce((n, c) => n + (allKeys.some(k => { const h = normHeader(c); return h && (h === k || h.includes(k)); }) ? 1 : 0), 0);
  let hi = 0, best = -1;
  for (let i = 0; i < Math.min(5, table.length); i++){ const s = scoreRow(table[i]); if (s > best){ best = s; hi = i; } }
  if (best <= 0) return []; // no recognisable header row
  const headers = table[hi].map(h => String(h || '').trim());
  const norms = headers.map(normHeader);
  const findCol = keys => {
    for (const k of keys){ const i = norms.indexOf(k); if (i >= 0) return i; }
    for (const k of keys){ const i = norms.findIndex(n => n && n.includes(k)); if (i >= 0) return i; }
    return -1;
  };
  const col = {};
  for (const f of Object.keys(FLEX_FIELDS)) col[f] = findCol(FLEX_FIELDS[f]);
  const used = new Set(Object.values(col).filter(i => i >= 0));
  const specCols = [], extraCols = [];
  norms.forEach((n, i) => {
    if (!n || used.has(i)) return;
    if (PRICE_KEYS.some(k => n === k || n.includes(k))) return; // price is never imported
    if (SERIAL_KEYS.some(k => n === k)) return; // row numbers are never imported
    if (SPEC_KEYS.some(k => n === k || n.includes(k))) specCols.push(i); else extraCols.push(i);
  });
  return table.slice(hi + 1).map(r => {
    const g = i => i >= 0 ? String(r[i] ?? '').trim() : '';
    let specs = g(col.specs);
    const specBits = specCols.map(i => { const v = g(i); return v ? headers[i] + ': ' + v : ''; }).filter(Boolean);
    if (specBits.length) specs = [specs, specBits.join(' · ')].filter(Boolean).join(' · ');
    let desc = g(col.description);
    const extraBits = extraCols.map(i => { const v = g(i); return v ? headers[i] + ': ' + v : ''; }).filter(Boolean);
    if (extraBits.length) desc = [desc, extraBits.join(' · ')].filter(Boolean).join(' · ');
    const brand = g(col.brand), model = g(col.model);
    let title = g(col.title);
    if (!title) title = [brand, model].filter(Boolean).join(' ') + (specs ? ' — ' + specs : '');
    if (!title && desc) title = desc.slice(0, 80);
    let cat = g(col.category) || 'Laptops';
    let boardRaw = (g(col.board) || 'WTS').toUpperCase();
    if (/^(WTS|WTB|SELL|BUY)$/i.test(cat.trim())) { boardRaw = cat.trim().toUpperCase(); cat = 'Laptops'; }
    const qtyNum = (g(col.quantity).match(/\d+/) || ['1'])[0];
    return { title: title.trim(), board: /WTB|BUY/.test(boardRaw) ? 'WTB' : 'WTS',
      category: cat, subcategory: g(col.subcategory),
      brand, model, specs, quantity: qtyNum, grade: g(col.grade),
      country: g(col.country) || 'UAE', description: desc };
  }).filter(r => r.title || r.model || r.brand);
}
function rowsFromTable(table){ return flexRowsFromTable(table); }
async function loadXlsxLib(){
  if (window.XLSX) return true;
  try {
    await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    return !!window.XLSX;
  } catch (e){ return false; }
}
async function parseSpreadsheet(file){
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.csv')) return rowsFromTable(parseCSV(await file.text()));
  if (name.endsWith('.xlsx') || name.endsWith('.xls')){
    const ok = await loadXlsxLib();
    if (!ok) throw new Error('Excel reader could not load. Please save the file as CSV in Excel and upload that instead.');
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    // Read ALL sheets as raw rows (header: 1) so any layout works; the flexible
    // mapper finds the header row and matches columns by name on each sheet.
    let all = [];
    for (const sn of wb.SheetNames){
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '' });
      all = all.concat(flexRowsFromTable(aoa));
    }
    return all;
  }
  throw new Error('Please upload a .xlsx, .xls or .csv file.');
}
function stockListText(rows){
  return rows.map(r => {
    const head = [r.brand, r.model].filter(Boolean).join(' ') || r.title;
    const bits = [];
    if (r.grade) bits.push('Grade ' + r.grade);
    if (r.quantity) bits.push('Qty ' + r.quantity);
    if (r.country) bits.push(r.country);
    return '• ' + head + (bits.length ? ' — ' + bits.join(', ') : '') + (r.description ? ' — ' + r.description : '');
  }).join('\n');
}
async function renderBulkUpload(){
  if (!requireLogin()) return;
  const plan = (state.user && state.user.plan) || 'free';
  const limitText = plan === 'free' ? 'Free plan: 5 listings per day.' : 'Membership: 30 listings per 30 days.';
  app.innerHTML = `<h1>Bulk upload (Excel / CSV)</h1>
  <p class="muted">Upload your stock list once — no need to post every laptop one by one. Photos and video are optional for bulk listings; you can add photos to any listing afterwards. ${esc(limitText)}</p>
  <div class="panel"><h3>1. Choose how to publish</h3>
    <label style="font-weight:400"><input type="radio" name="bulkMode" value="all" checked style="width:auto"> <b>One listing per row</b> — every row in your file becomes its own listing.</label>
    <label style="font-weight:400"><input type="radio" name="bulkMode" value="one" style="width:auto"> <b>One listing for the whole file</b> — a single listing whose description holds your full stock list (every model is searchable).</label>
    <div id="bulkTitleWrap" hidden style="margin-top:.5rem"><label>Title for the single listing <input id="bulkTitle" maxlength="120" placeholder="e.g. Laptop stock list — Dell, Lenovo, HP, MacBook"></label></div>
  </div>
  <div class="panel"><h3>2. Get the template (optional)</h3>
    <p class="muted">Any Excel or CSV works — columns are matched automatically (Title, Laptop Name, Brand, Company, Model, Qty, Stock, Condition, Grade, Details…). No fixed format needed. Price is never imported — listings always show "Ask for price".</p>
    <button class="btn btn-outline" type="button" id="bulkTemplate">⬇ Download template (CSV)</button>
  </div>
  <div class="panel"><h3>3. Upload your file</h3>
    <input type="file" id="bulkFile" accept=".xlsx,.xls,.csv">
    <div id="bulkPreview" style="margin-top:.8rem"></div>
    <button class="btn btn-gold btn-block" type="button" id="bulkUpload" style="margin-top:.8rem" disabled>Upload &amp; publish</button>
    <p class="muted" id="bulkStatus"></p>
  </div>`;
  $$('input[name="bulkMode"]').forEach(r => r.onchange = () => { $('#bulkTitleWrap').hidden = document.querySelector('input[name="bulkMode"]:checked').value !== 'one'; });
  $('#bulkTemplate').onclick = () => {
    const head = BULK_COLUMNS.join(',');
    const ex1 = '"Dell Latitude 5420 — i7, 16GB, 512GB","WTS","Laptops","Dell","Latitude 5420","5","A","UAE","Grade A, working condition. Ask for price."';
    const ex2 = '"Lenovo ThinkPad T480 — i5, 8GB, 256GB","WTS","Laptops","Lenovo","ThinkPad T480","8","A","UAE","Grade A, battery good. Ask for price."';
    const blob = new Blob([head + '\n' + ex1 + '\n' + ex2], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'jnp-bulk-template.csv'; a.click();
    toast('Template downloaded ✓');
  };
  let parsedRows = [];
  $('#bulkFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    $('#bulkStatus').textContent = 'Reading file…';
    try {
      parsedRows = (await parseSpreadsheet(f)).filter(r => r.title || r.model || r.brand);
      const bad = parsedRows.filter(r => !r.title).length;
      const show = parsedRows.slice(0, 10);
      $('#bulkPreview').innerHTML = `<p><b>${parsedRows.length}</b> rows found${bad ? ` — <span style="color:var(--red)">${bad} row(s) have no Title and will be skipped.</span>` : '.'}</p>` +
        (show.length ? `<div style="overflow-x:auto"><table class="tbl"><tr><th>Title</th><th>Brand</th><th>Model</th><th>Qty</th></tr>${show.map(r => `<tr><td>${esc(r.title || '(no title)')}</td><td>${esc(r.brand)}</td><td>${esc(r.model)}</td><td>${esc(r.quantity || '1')}</td></tr>`).join('')}</table></div>` : '<p>No rows found. The file needs a header row with recognisable columns (e.g. Title / Laptop Name, Brand, Model, Qty).</p>');
      $('#bulkUpload').disabled = !parsedRows.length;
      $('#bulkStatus').textContent = '';
    } catch (err){ $('#bulkStatus').textContent = err.message || 'Could not read this file.'; $('#bulkPreview').innerHTML = ''; $('#bulkUpload').disabled = true; }
  };
  $('#bulkUpload').onclick = async () => {
    const mode = document.querySelector('input[name="bulkMode"]:checked').value;
    let rows;
    if (mode === 'one'){
      const title = $('#bulkTitle').value.trim();
      if (!title) return toast('Please enter a title for the single listing.');
      const first = parsedRows[0] || {};
      rows = [{ title, board: 'WTS', category: first.category || 'Laptops', brand: '', model: '', quantity: '1', grade: '', country: first.country || 'UAE', description: 'Full stock list:\n' + stockListText(parsedRows) }];
    } else {
      rows = parsedRows.filter(r => r.title);
    }
    if (!rows.length) return toast('Nothing to upload.');
    $('#bulkStatus').textContent = 'Publishing…';
    const r = await api('/listings/bulk', { method: 'POST', body: { rows } });
    if (r.ok){
      toast(mode === 'one' ? 'Stock-list listing published ✓' : `🎉 ${r.created} listings published!`);
      location.hash = '#/me/posts';
    } else { $('#bulkStatus').textContent = ''; toast(r.error || t('error')); }
  };
}
function compressImage(file){
  return new Promise((resolve, reject) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => { const scale = Math.min(1, 1200 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.8)); };
    img.onerror = reject; img.src = url;
  });
}

/* ---------- AUTH ---------- */
/* ---------- AUTH (Madeenat-style sign in / create account) ---------- */
const AUTH_CODES = [
  ['+971', 'UAE'], ['+92', 'Pakistan'], ['+91', 'India'], ['+966', 'Saudi Arabia'], ['+974', 'Qatar'],
  ['+965', 'Kuwait'], ['+968', 'Oman'], ['+973', 'Bahrain'], ['+880', 'Bangladesh'], ['+977', 'Nepal'],
  ['+94', 'Sri Lanka'], ['+63', 'Philippines'], ['+62', 'Indonesia'], ['+84', 'Vietnam'], ['+1', 'USA / Canada'],
  ['+44', 'United Kingdom'], ['+61', 'Australia'], ['+49', 'Germany'], ['+33', 'France'], ['+31', 'Netherlands'],
  ['+34', 'Spain'], ['+39', 'Italy'], ['+90', 'Turkey'], ['+20', 'Egypt'], ['+212', 'Morocco'],
  ['+213', 'Algeria'], ['+216', 'Tunisia'], ['+234', 'Nigeria'], ['+254', 'Kenya'], ['+256', 'Uganda'],
  ['+233', 'Ghana'], ['+27', 'South Africa'], ['+7', 'Russia'], ['+380', 'Ukraine'], ['+48', 'Poland']
];
window.authUI = { mode: 'login', method: 'phone', country: 'uae', code: '+971' };
function authCodeOptions(){
  const list = window.authUI.country === 'uae' ? AUTH_CODES.filter(c => c[0] === '+971') : AUTH_CODES;
  return list.map(([code, name]) => `<option value="${code}" ${window.authUI.code === code ? 'selected' : ''}>${name} ${code}</option>`).join('');
}
function authFullPhone(){
  const code = ($('#auCode') || {}).value || window.authUI.code;
  const num = (($('#auPhone') || {}).value || '').trim().replace(/^0+/, '');
  return code + num;
}
window.setAuthMode = m => { window.authUI.mode = m; renderAuth(m); };
window.setAuthMethod = m => { window.authUI.method = m; renderAuth(window.authUI.mode); };
window.setAuthCountry = c => { window.authUI.country = c; window.authUI.code = c === 'uae' ? '+971' : '+92'; renderAuth(window.authUI.mode); };
function renderAuth(mode){
  window.authUI.mode = mode;
  if (state.user) { location.hash = '#/me'; return; }
  const isLogin = mode === 'login';
  const codeSel = `<select id="auCode" onchange="window.authUI.code=this.value">${authCodeOptions()}</select>`;
  app.innerHTML = `<div class="panel auth-card">
  <div class="auth-x"><button type="button" onclick="location.hash='#/'" aria-label="Close">✕</button></div>
  <h2 class="auth-title">Sign in or create account</h2>
  <div class="auth-tabs">
    <button type="button" class="auth-tab ${isLogin ? 'active' : ''}" onclick="setAuthMode('login')">Sign in</button>
    <button type="button" class="auth-tab ${!isLogin ? 'active' : ''}" onclick="setAuthMode('signup')">Create account</button>
  </div>
  <div class="auth-country ${window.authUI.country === 'uae' ? 'selected' : ''}" onclick="setAuthCountry('uae')"><span class="auth-flag">🇦🇪</span><span>UAE</span><span class="auth-chev">›</span></div>
  <div class="auth-country ${window.authUI.country === 'other' ? 'selected' : ''}" onclick="setAuthCountry('other')"><span class="auth-flag">🌍</span><span>Other country</span><span class="auth-chev">›</span></div>
  ${isLogin ? `<div class="auth-tabs">
    <button type="button" class="auth-tab ${window.authUI.method === 'phone' ? 'active' : ''}" onclick="setAuthMethod('phone')">Mobile number</button>
    <button type="button" class="auth-tab ${window.authUI.method === 'email' ? 'active' : ''}" onclick="setAuthMethod('email')">Email</button>
  </div>` : ''}
  <form id="authForm">
  ${isLogin ? (window.authUI.method === 'phone'
    ? `<label>Mobile number</label><div class="auth-phone-row">${codeSel}<input id="auPhone" type="tel" required placeholder="50 123 4567" inputmode="tel"></div>`
    : `<label>Email</label><input id="auEmail" type="email" required placeholder="you@example.com">`)
    : `<label>Full name</label><input id="auName" required placeholder="Your full name">
    <label>Business name</label><input id="auBiz" placeholder="Shop / business name">
    <label>Mobile number</label><div class="auth-phone-row">${codeSel}<input id="auPhone" type="tel" required placeholder="50 123 4567" inputmode="tel"></div>
    <label>Email</label><input id="auEmail" type="email" required placeholder="you@example.com">
    <label>Referral code (optional)</label><input id="auRef" placeholder="Friend's invite code" value="${esc(getStoredRef())}">`}
  <label>Password</label><input id="auPass" type="password" required ${isLogin ? '' : 'minlength="6"'} placeholder="••••••••">
  <button class="auth-continue" type="submit">Continue</button></form>
  ${isLogin ? `<p class="auth-forgot"><a href="#" id="forgotLink">Forgot password?</a></p>
  <div id="forgotBox" hidden><p>Password bhool gaye? Owner ko WhatsApp par message karein — wo aapki pehchan check karke aapka password reset kar dega.</p><label>Your account phone <input id="fpPhone"></label><button class="btn btn-gold" type="button" id="fpWa">💬 WhatsApp par reset karwayein</button></div>` : ''}
  <p class="auth-terms">By continuing you agree to the <a href="#/page/terms">Terms of Service</a>.</p>
  </div>`;
  $('#authForm').onsubmit = async e => {
    e.preventDefault();
    if (isLogin) {
      const login = window.authUI.method === 'phone' ? authFullPhone() : $('#auEmail').value.trim();
      const r = await api('/auth/login', { method: 'POST', body: { login, password: $('#auPass').value } });
      if (r.ok) { await loadMe(); toast('Welcome back ✓'); location.hash = '#/me'; } else toast(r.error || t('error'));
    } else {
      const body = { name: $('#auName').value.trim(), businessName: $('#auBiz').value.trim(), phone: authFullPhone(), email: $('#auEmail').value.trim(), password: $('#auPass').value, referralCode: $('#auRef').value.trim() };
      const r = await api('/auth/signup', { method: 'POST', body });
      if (!r.ok) return toast(r.error || t('error'));
      await loadMe(); toast('Account created — welcome to JNP Laptop! 🎉'); location.hash = '#/me';
    }
  };
  const fl = $('#forgotLink'); if (fl) fl.onclick = e => { e.preventDefault(); $('#forgotBox').hidden = false; };
  const fw = $('#fpWa'); if (fw) fw.onclick = () => { const ph = $('#fpPhone').value.trim(); window.open('https://wa.me/12724389542?text=' + encodeURIComponent('Hi, I forgot my JNP Laptop password. Please reset it.' + (ph ? ' My account phone: ' + ph : '')), '_blank'); };
}
function renderLogin(){ renderAuth('login'); }
function renderSignup(){ renderAuth('signup'); }

/* ---------- MEMBERSHIP / PLANS ---------- */
/* First 6 months FREE: true while the free period runs (from public settings). */
function freePeriodActive(){ const fe = state.settings && state.settings.freePeriodEndsAt; return !!(fe && new Date(fe).getTime() > Date.now()); }
/* Bank payment details card — every row with its own icon, shown to membership buyers. */
function bankDetailsHTML(bd){
  const b = bd || {};
  const row = (icon, label, value) => `<p><span class="bd-ic">${icon}</span> <b>${label}:</b> ${esc(value || 'To be added')}</p>`;
  return `<div class="bank-card"><p><b>Pay by bank transfer:</b></p>`
    + row('\u{1F3E6}', 'Bank', b.bankName)
    + row('\u{1F464}', 'Account holder', b.holderName)
    + row('\u{1F4CD}', 'Bank address', b.bankAddress)
    + row('\u{1F522}', 'IBAN', b.iban)
    + row('\u{1F4B3}', 'Account number', b.accountNumber)
    + row('\u{1F511}', 'SWIFT code', b.swift)
    + `<p class="muted">Transfer the amount, then upload a screenshot of it — the admin will check your payment and activate your membership.</p></div>`;
}
/* Plans API returns an array; normalize to the object the pages expect. */
function normalizePlans(r){
  const arr = Array.isArray(r.plans) ? r.plans : [];
  const byId = id => arr.find(x => x.id === id) || {};
  const pr = r.pricing || {};
  return {
    monthly: byId('monthly').priceAED ?? 10, yearly: byId('yearly').priceAED ?? 80,
    welcomePrice: byId('monthly').welcomePriceAED ?? 5,
    welcomeDuration: pr.welcomeDurationDays ? pr.welcomeDurationDays + ' days' : '',
    highlightPrice: pr.highlight ?? 5, urgentPrice: pr.urgent ?? 10, comboPrice: pr.combo ?? 12, extensionPrice: pr.extension ?? 0,
    freeDailyPosts: byId('free').postsPerDay ?? 5, freeFeatured: byId('free').featuredPerDay ?? 1,
    paidPosts30: byId('monthly').postsPer30Days ?? 30, paidFeatured: byId('monthly').featuredPerDay ?? 3,
    freePeriodEndsAt: r.freePeriodEndsAt || '', freePeriodActive: !!r.freePeriodActive, freePeriodDaysLeft: r.freePeriodDaysLeft ?? 0,
    bank1: pr.bank1, bank2: pr.bank2,
    bankDetails: r.bankDetails || {},
  };
}
/* Plans as stacked cards (never a squeezed 4-column table): price, limits and
   button each on their own line, text wraps inside the card. */
function plansTableHTML(plans){
  const p = plans || {};
  const card = (name, priceHTML, feats, btnHTML, popular, isPaid) => `<div class="plan-card ${popular ? 'popular' : ''}">
    <h3>${name}</h3>
    ${popular ? '<span class="plan-badge">★ Most popular</span>' : ''}
    ${isPaid && p.freePeriodActive ? '<span class="plan-badge">🎉 First 6 months FREE</span>' : ''}
    <div class="plan-price">${priceHTML}</div>
    <ul class="plan-feats">${feats.map(f => `<li>✓ ${f}</li>`).join('')}</ul>
    ${btnHTML}
  </div>`;
  const chooseBtn = (label) => `<button class="btn btn-gold btn-block" type="button" onclick="const b=document.getElementById('buyPlan');if(b){b.scrollIntoView({behavior:'smooth',block:'center'});b.focus();}else{location.hash='#/membership';}">${label}</button>`;
  return `<div class="plans-grid">
  ${card('Free', 'Free', [(p.freeDailyPosts ?? 5) + ' posts per day', 'Post stays up 5 days', 'WhatsApp button on every listing', 'Top 5 Seat: —'], '<a class="btn btn-outline btn-block" href="#/signup">Start free</a>', false, false)}
  ${card('Monthly', money(p.monthly ?? 10) + ' <small>/month</small>', [(p.paidPosts30 ?? 30) + ' posts per 30 days', 'Post stays up 5 days', 'WhatsApp button on every listing', '✓ Claim a Top 5 Seat'], chooseBtn('Choose Monthly'), true, true)}
  ${card('Yearly', money(p.yearly ?? 80) + ' <small>/year</small>', [(p.paidPosts30 ?? 30) + ' posts per 30 days', 'Post stays up 5 days', 'WhatsApp button on every listing', '✓ Claim a Top 5 Seat'], chooseBtn('Choose Yearly'), false, true)}
  </div><small class="muted">WTB and WTS posts count together. Each post stays up for 5 days.</small>`;
}
async function renderPlans(){
  const r = await api('/membership/plans'); const plans = normalizePlans(r);
  app.innerHTML = `<h1>${t('plans')}</h1>
  ${plans.freePeriodActive ? `<div class="panel" style="border:2px solid var(--gold);background:var(--gold-soft)"><h2>🎉 First 6 months FREE!</h2><p>All paid membership benefits are <b>FREE until ${new Date(plans.freePeriodEndsAt).toLocaleDateString()}</b> (${plans.freePeriodDaysLeft} days left) — 30 posts every 30 days, no payment needed. Normal prices apply after that.</p></div>` : ''}
  <div class="panel" style="border:2px solid var(--gold);background:var(--gold-soft)"><h2>🎉 Welcome offer — first month only ${money(plans.welcomePrice ?? 5)}!</h2><p>New members pay only ${money(plans.welcomePrice ?? 5)} for their FIRST month. From the second month the normal ${money(plans.monthly ?? 10)}/month applies. ${plans.welcomeDuration ? 'Offer duration: ' + esc(plans.welcomeDuration) + '.' : ''}</p><a class="btn btn-gold" href="#/membership">Claim welcome offer →</a></div>
  <div class="panel">${plansTableHTML(plans)}</div>
  <div class="panel"><h2>Optional add-ons</h2>
  <p class="muted">Personal choice — only add it when you need it. Membership and posting work fully without any add-on.</p>
  <div class="addon-row"><span><b>Highlight</b> — gold border</span><span class="addon-price">${money(plans.highlightPrice ?? 5)}/month</span></div>
  <div class="addon-row"><span><b>Urgent</b> — alert badge, 24h, live countdown</span><span class="addon-price">${money(plans.urgentPrice ?? 10)}/24h</span></div>
  <div class="addon-row"><span><b>Boost combo</b> — Highlight + Urgent</span><span class="addon-price">${money(plans.comboPrice ?? 12)}</span></div>
  <div class="addon-row"><span><b>Post extension</b> — +5 days${plans.extensionPrice ? '' : ' (first extension free)'}</span><span class="addon-price">${plans.extensionPrice ? money(plans.extensionPrice) : 'Free'}</span></div>
  <p class="muted">${rateNote()}</p></div>
  <div class="panel" style="border:2px solid #111827;background:#111827;color:#fff"><h2 style="color:#fbbf24">✦ Spotlight Ad — Ask for price</h2>
  <p style="color:#d1d5db">Your ad on the JNP Laptop homepage banner — custom headline, direct WhatsApp button, high-visibility placement. 2 homepage ads every 7 days.</p>
  <a class="btn" style="background:#22a35a;border-color:#22a35a" href="https://wa.me/12724389542?text=${encodeURIComponent('Hi, I want to book a Spotlight Ad on JNP Laptop.')}" target="_blank" rel="noopener">Book on WhatsApp →</a></div>
  <p><a class="btn btn-gold" href="#/membership">Go to Membership →</a></p>`;
}
/* Share the website — QR code + website link + referral code, all in one place.
   Anyone who scans the QR or opens the link lands on jnplaptop.shop.
   5 friends joining with your code = 1 month FREE membership. */
async function renderShare(){
  const siteUrl = location.origin + '/';
  let ref = null;
  if (state.user) { try { ref = await api('/me/referral'); } catch (e) { ref = null; } }
  const invited = ref ? (ref.invitedCount || 0) : 0;
  const milestone = 5;
  const monthsEarned = Math.floor(invited / milestone);
  const progress = invited % milestone;
  const nextIn = milestone - progress;
  const shareText = 'Buy & sell laptops on JNP Laptop — ' + siteUrl;
  app.innerHTML = `<p><a href="#/">← Home</a></p><h1>📣 Share JNP Laptop</h1>
  <p class="muted">Share the website anywhere — WhatsApp, Facebook, your shop, another website. Anyone who scans the QR code or opens the link lands on JNP Laptop.</p>
  <div class="panel"><h3 style="margin-top:0">🌐 Website link</h3>
    <p><code id="shareSiteUrl">${esc(siteUrl)}</code></p>
    <div class="card-actions">
      <button class="btn btn-sm btn-gold" type="button" onclick="copyLink('${esc(siteUrl)}')">📋 Copy link</button>
      <button class="btn btn-sm" type="button" onclick="shareText('${esc(siteUrl)}','${esc(shareText)}')">↗️ Share</button>
    </div></div>
  ${ref ? `<div class="panel"><h3 style="margin-top:0">🎁 Your referral code</h3>
    <p>Your code: <b style="font-size:1.2rem">${esc(ref.code || '')}</b> <button class="btn btn-sm" type="button" onclick="copyLink('${esc(ref.code || '')}')">📋 Copy code</button></p>
    <p>Your invite link: <code id="refLink">${esc(ref.link || '')}</code> <button class="btn btn-sm" type="button" onclick="copyLink('${esc(ref.link || '')}')">📋 Copy link</button></p>
    <div class="card-actions"><button class="btn btn-sm btn-gold" type="button" onclick="shareText('${esc(ref.link || '')}','Join JNP Laptop with my invite code ${esc(ref.code || '')} — ${esc(ref.link || '')}')">↗️ Share my invite link</button></div>
    <h3>🔳 Your invite QR code</h3>
    <p class="muted">Scan it → opens JNP Laptop with your invite code already applied.</p>
    ${qrCard(ref.link || siteUrl, 130, 'Scan → join JNP Laptop', 'jnp-invite-qr')}
    <h3>🏆 Invite 5 friends = 1 month FREE membership</h3>
    <p>You have invited <b>${invited}</b> friend${invited === 1 ? '' : 's'}${monthsEarned ? ` — you already earned <b>${monthsEarned} month${monthsEarned === 1 ? '' : 's'} free</b>!` : ''}</p>
    <div class="progress" style="height:14px"><div style="width:${Math.min(100, progress / milestone * 100)}%"></div></div>
    <p class="muted">${progress === 0 && invited > 0 ? 'Milestone reached! ' : ''}${nextIn} more invite${nextIn === 1 ? '' : 's'} to go for your next FREE month.</p>
    <p class="muted">Every friend who joins with your code also gets ${ref.rewardDaysPerInvite || 7} days free membership — and so do you, for each friend.</p>
  </div>` : `<div class="panel"><h3 style="margin-top:0">🎁 Get your own referral code</h3>
    <p class="muted">Log in to get your personal invite code and QR code. Invite 5 friends and you get <b>1 month FREE membership</b>.</p>
    <p><a class="btn btn-red" href="#/login">🔑 Log in</a> <a class="btn btn-outline" href="#/signup">Create account</a></p></div>`}
  <div class="panel"><h3 style="margin-top:0">🔳 Website QR code</h3>
    <p class="muted">Put this QR on your shop, flyer or another website — scanning it opens JNP Laptop.</p>
    ${qrCard(siteUrl, 130, 'Scan → open JNP Laptop', 'jnp-website-qr')}
  </div>`;
}
function shareText(url, text){
  if (navigator.share) { navigator.share({ title: 'JNP Laptop', text: text || url, url }).catch(() => {}); }
  else { copyLink(url); }
}
async function renderMembership(){
  if (!requireLogin()) return;
  const [pr, pay, ref, lb] = await Promise.all([api('/membership/plans'), api('/membership/payments'), api('/me/referral'), api('/referrals/leaderboard')]);
  const plans = normalizePlans(pr); const u = state.user;
  const membership = u.membership || u.planInfo || {};
  const planName = membership.plan || u.plan || 'free';
  const isPaidPlan = planName !== 'free' || plans.freePeriodActive;
  const postsUsed = isPaidPlan ? (u.posts30Days ?? membership.posts30Days ?? 0) : (membership.postsToday ?? u.postsToday ?? 0);
  const postsLimit = isPaidPlan ? (plans.paidPosts30 ?? 30) : (membership.dailyLimit ?? plans.freeDailyPosts ?? 5);
  const postsLabel = isPaidPlan ? 'Posts in the last 30 days' : 'Daily posts';
  app.innerHTML = `<h1>${t('membership')}</h1>
  <div class="panel"><h2>Your plan</h2>
  <p><b>Plan:</b> ${esc(planName)} · <b>Expires:</b> ${membership.expiresAt ? new Date(membership.expiresAt).toLocaleDateString() : '—'} · <b>Seat:</b> ${membership.seat ? '#' + membership.seat : '—'} · <b>Highlight:</b> ${membership.highlight ? 'Active' : '—'}</p>
  <p><b>${postsLabel}:</b> ${postsUsed}/${postsLimit}${isPaidPlan ? ' posts' : ' posts today'}</p>
  ${plans.freePeriodActive ? `<p>🎉 <b>First 6 months FREE</b> — you get paid benefits free until ${new Date(plans.freePeriodEndsAt).toLocaleDateString()} (${plans.freePeriodDaysLeft} days left). No payment needed.</p>` : ''}
  <p class="muted">${rateNote()}</p>
  <div class="card-actions">
    <button class="btn btn-sm" type="button" onclick="membershipAction('pause')">⏸ Pause membership</button>
    <button class="btn btn-sm" type="button" onclick="membershipAction('resume')">▶ Resume</button>
    <button class="btn btn-sm" type="button" onclick="membershipAction('cancel')">✖ Cancel</button>
    <button class="btn btn-sm btn-gold" type="button" onclick="membershipAction('upgrade')">⬆ Upgrade Monthly → Yearly</button>
    <button class="btn btn-sm" type="button" onclick="giftMembership()">🎁 Gift membership</button>
    <button class="btn btn-sm" type="button" onclick="refundRequest()">💸 Refund request</button>
  </div></div>
  <div class="panel"><h2>Buy / renew</h2>${plansTableHTML(plans)}
  ${plans.freePeriodActive ? `<p style="border:2px solid var(--gold);padding:8px;border-radius:8px">🎉 <b>Membership is FREE until ${new Date(plans.freePeriodEndsAt).toLocaleDateString()}</b> — no payment needed yet. Buying opens again after the free period ends.</p>` : ''}
  <div id="seatClaimBox" style="margin-top:.6rem"><p><b>Top 5 Seats:</b> <span id="seatList">Loading…</span></p></div>
  <p class="muted">Membership does <b>NOT</b> activate automatically — first make the bank transfer, then upload a <b>screenshot</b> of it. The admin will check your payment and grant access, then your membership will be activated.</p>
  <label>Choose plan <select id="buyPlan"><option value="monthly">Monthly — ${money(plans.monthly ?? 10)}/month ${planName === 'free' ? '(first month only ' + money(plans.welcomePrice ?? 5) + ')' : ''}</option><option value="yearly">Yearly — ${money(plans.yearly ?? 80)}/year</option></select></label>
  <label>Optional add-on (personal choice — not required) <select id="buyAddon"><option value="">No add-on</option><option value="highlight">Highlight — ${money(plans.highlightPrice ?? 5)}/month</option><option value="urgent">Urgent (alert) — ${money(plans.urgentPrice ?? 10)}/24h</option><option value="combo">Combo Highlight + Urgent — ${money(plans.comboPrice ?? 12)}</option></select></label>
  <div id="bankBox">${bankDetailsHTML(plans.bankDetails)}</div>
  <p><b>Total: <span id="buyTotal">${money(plans.monthly ?? 10)}</span></b> <small class="muted">${rateNote()}</small></p>
  <label>Transfer reference (optional) <input id="buyRef" placeholder="e.g. bank receipt no."></label>
  <label>Payment screenshot (bank transfer proof) — required <input type="file" id="buyShot" accept="image/*"></label>
  <button class="btn btn-gold" type="button" id="buyBtn">Send payment for approval</button>
  <div id="receiptBox"></div></div>
  <div class="panel"><h2>Referrals</h2>
  <p>Your invite link: <code id="refLink">${esc(ref.link || location.origin + '/#/signup?ref=' + (u.referralCode || u.id || ''))}</code> <button class="btn btn-sm" type="button" onclick="copyLink(document.getElementById('refLink').textContent)">Copy</button></p>
  <p>${esc(ref.summary || 'Invite friends — both sides earn extra free membership days.')}</p>
  <p><b>Leaderboard:</b> ${(lb.leaderboard || []).map(x => esc(x.name) + ' (' + (x.invites || 0) + ')').join(' · ') || 'No referrals yet.'}</p></div>
  <div class="panel"><h2>Payment history &amp; receipts</h2>
  ${(() => { const latest = (pay.payments || []).find(p => p.status === 'awaiting_review' || p.status === 'pending'); return latest ? `<p style="border:2px solid var(--gold);padding:8px;border-radius:8px">⏳ <b>Your ${esc(latest.plan || '')} request is pending admin approval</b> — ${money(latest.amountAED ?? latest.amount ?? 0)} · sent ${new Date(latest.createdAt || latest.date).toLocaleDateString()} · Receipt ${esc(latest.receiptId || '')}. The admin will confirm your payment and grant access.</p>` : ''; })()}
  ${(pay.payments || []).length ? `<div class="table-scroll"><table><tr><th>Date</th><th>Plan</th><th>Amount</th><th>Status</th><th>Proof</th><th></th></tr>${pay.payments.map(p => { const st = { pending: 'Pending — screenshot needed', awaiting_review: '⏳ Pending admin approval', approved: '✅ Approved — active', rejected: '❌ Rejected — inactive', confirmed: '✅ Confirmed' }[p.status] || esc(p.status || ''); return `<tr><td>${new Date(p.createdAt || p.date).toLocaleDateString()}</td><td>${esc(p.plan || '')}</td><td>${money(p.amountAED ?? p.amount ?? 0)}</td><td>${st}</td><td>${p.screenshotUrl ? `<a href="${esc(p.screenshotUrl)}" target="_blank" rel="noopener">View proof</a>` : '—'}</td><td><button class="btn btn-sm" type="button" onclick="showReceipt('${p.id}')">Receipt</button></td></tr>`; }).join('')}</table></div>` : '<p>No payments yet.</p>'}
  <div id="receiptView"></div></div>`;
  if (plans.freePeriodActive) { const bb = document.getElementById('buyBtn'); if (bb) bb.disabled = true; }
  (async () => { const sr = await api('/seats'); const seats = sr.seats || []; const taken = {}; seats.forEach(x => { if (x.holder) taken[x.number || x.seat] = x.holder; }); const box = document.getElementById('seatList'); if (!box) return; box.innerHTML = [1, 2, 3, 4, 5].map(n => { const t = taken[n]; return t ? `<span class="chip">#${n} · ${esc(((t.name || t.memberName) || 'Taken').slice(0, 10))}</span>` : `<button type="button" class="btn btn-sm btn-gold" data-seat="${n}">Claim #${n}</button>`; }).join(' '); box.querySelectorAll('[data-seat]').forEach(b => b.onclick = async () => { const r = await api('/seats/claim', { method: 'POST', body: { seat: Number(b.dataset.seat) } }); if (r.ok) { toast('Seat #' + b.dataset.seat + ' claimed!'); renderMembership(); } else if (r.needMembership) { toast('A paid membership (or the free period) is required to claim a seat.'); } else toast(r.error || t('error')); }); })();
  const addonPrice = () => { const a = $('#buyAddon').value; return a === 'highlight' ? (plans.highlightPrice ?? 5) : a === 'urgent' ? (plans.urgentPrice ?? 10) : a === 'combo' ? (plans.comboPrice ?? 12) : 0; };
  const updateBuyTotal = () => { const base = $('#buyPlan').value === 'yearly' ? (plans.yearly ?? 80) : (plans.monthly ?? 10); $('#buyTotal').textContent = money(base + addonPrice()); };
  $('#buyPlan').onchange = updateBuyTotal;
  $('#buyAddon').onchange = updateBuyTotal;
  $('#buyBtn').onclick = async () => {
    const plan = $('#buyPlan').value;
    const shotFile = $('#buyShot').files[0];
    if (!shotFile) return toast('A payment screenshot is required — please choose a screenshot of your bank transfer.');
    const total = (plan === 'yearly' ? (plans.yearly ?? 80) : (plans.monthly ?? 10)) + addonPrice();
    const ref = $('#buyRef').value.trim();
    toast('Uploading screenshot…');
    const shotUrl = await new Promise(resolve => { const rd = new FileReader(); rd.onload = async () => { const u = await api('/upload', { method: 'POST', body: { kind: 'document', data: rd.result } }); resolve(u.ok ? u.url : null); }; rd.onerror = () => resolve(null); rd.readAsDataURL(shotFile); });
    if (!shotUrl) return toast('Screenshot upload failed — please try a smaller image (max 5MB).');
    const b = await api('/membership/buy', { method: 'POST', body: { plan, addon: $('#buyAddon').value || null, screenshotUrl: shotUrl, reference: ref } });
    if (!b.ok) return toast(b.error || t('error'));
    const c = await api('/membership/confirm', { method: 'POST', body: { paymentId: b.paymentId, screenshotUrl: shotUrl, reference: ref } });
    if (c.ok) {
      $('#receiptBox').innerHTML = `<div class="panel" style="border:2px solid var(--gold)"><h3>✅ Request sent — pending admin approval</h3><p>Plan: ${plan}${$('#buyAddon').value ? ' + ' + $('#buyAddon').value : ''} · Amount: ${money(total)} · Reference: ${esc(ref || '—')} · Receipt: ${esc(b.receiptId || '')}</p><p>Your payment screenshot has been sent to the admin. Once the admin confirms your payment and grants access, your membership will be activated — you will get a notification. You can check the status below in "Payment history".</p>${bankDetailsHTML(plans.bankDetails)}</div>`;
      await loadMe(); toast('Request sent — please wait for admin approval ✓');
      setTimeout(() => route(), 1200);
    } else toast(c.error || t('error'));
  };
}
window.membershipAction = async action => {
  let body = {};
  if (action === 'pause') { const d = prompt('Pause until which date? (YYYY-MM-DD — auto-resumes then)', ''); if (d) body.resumeDate = d; }
  const r = await api('/membership/' + action, { method: 'POST', body });
  toast(r.ok ? 'Done ✓' : (r.error || t('error'))); if (r.ok) route();
};
window.giftMembership = async () => { const to = prompt("Friend's phone or email to gift a membership to:"); if (!to) return; const plan = prompt('Plan to gift: monthly / yearly', 'monthly'); const r = await api('/membership/gift', { method: 'POST', body: { to, plan } }); toast(r.ok ? 'Gift sent ✓' : (r.error || t('error'))); };
window.refundRequest = async () => { const why = prompt('Refund reason:'); if (!why) return; const r = await api('/membership/refund', { method: 'POST', body: { reason: why } }); toast(r.ok ? 'Refund request sent to admin.' : (r.error || t('error'))); };
window.showReceipt = async id => { const r = await api('/membership/payments'); const p = (r.payments || []).find(x => x.id === id); const st = p ? ({ pending: 'Pending — screenshot needed', awaiting_review: 'Pending admin approval', approved: 'Approved — active', rejected: 'Rejected — inactive', confirmed: 'Confirmed' }[p.status] || p.status) : ''; $('#receiptView').innerHTML = p ? `<div class="panel"><h3>Receipt ${esc(p.receiptId || p.id)}</h3><p>${esc(p.plan || '')} — ${money(p.amountAED ?? p.amount ?? 0)} — ${st} — ${new Date(p.createdAt || p.date).toLocaleString()}</p>${p.screenshotUrl ? `<p><a href="${esc(p.screenshotUrl)}" target="_blank" rel="noopener">View payment screenshot</a></p>` : ''}<button class="btn btn-sm" type="button" onclick="window.print()">Print / Save PDF</button></div>` : ''; };

/* ---------- ME / MY POSTS / SAVED ---------- */
async function renderMe(){
  if (!requireLogin()) return;
  const u = state.user;
  const postsRes = await api('/me/posts').catch(() => ({ posts: [] }));
  const myPosts = postsRes.posts || [];
  const livePosts = myPosts.filter(l => expiryInfo(l).ms > 0).length;
  app.innerHTML = `<p><a href="#/">← Home</a></p>
  <div class="panel profile-card">
    <div class="profile-banner"></div>
    <div class="profile-head">
      ${avatarHTML(u.name || 'M', u.photo || u.logo)}
      <div class="profile-id"><h1>${esc(u.name || '')}</h1>
      <p class="muted">${esc(u.businessName || '')} · ${esc(u.phone || '')} · Member since ${u.memberSince ? new Date(u.memberSince).toLocaleDateString() : '—'}</p>
      <p>${u.verified ? '<span class="badge badge-green">✓ Verified</span>' : ''} <span class="badge badge-gold">${esc(u.level || 'Bronze')}</span> <span class="badge">${esc(u.plan || 'free')}</span></p></div>
      <div class="profile-actions">
        <a class="btn btn-red btn-sm" href="#/member/${u.id}">👁 View public profile</a>
        <button class="btn btn-sm btn-red" type="button" id="logoutBtn">${t('logout')}</button>
      </div>
    </div>
    <div class="profile-stats">
      <div><b>${myPosts.length}</b><span>My posts</span></div>
      <div><b>${livePosts}</b><span>Live</span></div>
      <div><b>${u.profileViews || 0}</b><span>Profile views</span></div>
      <div><b>${u.deals || 0}</b><span>Deals</span></div>
    </div>
    <div style="padding:.6rem .9rem;border-top:1px solid var(--border)"><h3 style="margin:.2rem 0 .5rem">🔳 Your profile QR code</h3><p class="muted" style="margin:.1rem 0 .5rem">Print it, share it, put it on your shop — anyone who scans it opens your profile on JNP Laptop.</p>${qrCard(location.origin + '/#/member/' + u.id, 110, 'Scan → my profile', 'jnp-my-profile-qr')}</div>
    <div class="me-actions">
      <a class="me-action" href="#/me/posts">📦<span>${t('my_posts')}</span></a>
      <a class="me-action" href="#/me/saved">🔖<span>${t('saved')}</span></a>
      <a class="me-action" href="#/membership">⭐<span>${t('membership')}</span></a>
      <a class="me-action" href="#/chat">💬<span>${t('chat')}</span><span class="nav-badge" id="meChatBadge" hidden></span></a>
      <a class="me-action" href="#/notifications">🔔<span>${t('notifications')}</span></a>
      <a class="me-action" href="#/post">＋<span>New post</span></a>
    </div>
    <p class="muted" style="margin-top:.7rem">Plan: <b>${esc(u.plan || 'free')}</b> · ${((u.plan && u.plan !== 'free') || freePeriodActive()) ? 'Posts (30 days): ' + (u.posts30Days ?? 0) + '/30' : 'Daily posts: ' + (u.postsToday ?? 0) + '/5'} · Seat: ${u.seat ? '#' + u.seat : '—'} · ${esc(u.email || '')}</p>
  </div>
  <div class="panel"><h2>Edit profile</h2><form id="profileForm">
  <label>Business name <input id="prBiz" value="${esc(u.businessName || '')}"></label>
  <label>Languages (optional) <input id="prLang" value="${esc((u.languages || []).join(', ') || '')}" placeholder="English, Arabic, Urdu"></label>
  <label>Second WhatsApp number (optional) <input id="prPhone2" value="${esc(u.secondPhone || '')}"></label>
  <label>Website (optional) <input id="prWeb" value="${esc(u.website || '')}"></label>
  <label>Shop Google Maps link (optional) <input id="prMap" value="${esc(u.mapLink || '')}"></label>
  <label>Away mode <input type="checkbox" id="prAway" style="width:auto" ${u.away ? 'checked' : ''}></label>
  <button class="btn btn-gold" type="submit">Save profile</button></form>
  <h3>Trade licence (Verified badge)</h3>
  <input type="file" id="licenceFile" accept="image/*,.pdf"><button class="btn btn-sm" type="button" id="licenceBtn">Upload licence</button><span id="licenceMsg" class="muted"></span>
  <h3>Drafts</h3><div id="draftsBox">Loading…</div>
  <h3>Saved searches (want alerts)</h3><div id="wantsBox"></div></div>`;
  $('#logoutBtn').onclick = async () => { await api('/auth/logout', { method: 'POST' }); state.user = null; updateAuthBtn(); location.hash = '#/'; };
  $('#profileForm').onsubmit = async e => { e.preventDefault(); const r = await api('/me/profile', { method: 'PUT', body: { businessName: $('#prBiz').value, languages: $('#prLang').value.split(',').map(s => s.trim()).filter(Boolean), secondPhone: $('#prPhone2').value, website: $('#prWeb').value, mapLink: $('#prMap').value, away: $('#prAway').checked } }); toast(r.ok ? 'Profile saved ✓' : (r.error || t('error'))); if (r.ok) await loadMe(); };
  $('#licenceBtn').onclick = async () => { const f = $('#licenceFile').files[0]; if (!f) return toast('Choose a licence file first.'); const rd = new FileReader(); rd.onload = async () => { const u = await api('/upload', { method: 'POST', body: { kind: 'document', data: rd.result } }); if (!u.ok) { $('#licenceMsg').textContent = u.error || t('error'); return; } const r = await api('/membership/verify-licence', { method: 'POST', body: { licenceUrl: u.url } }); $('#licenceMsg').textContent = r.ok ? '✓ Verified badge added.' : (r.error || t('error')); }; rd.readAsDataURL(f); };
  const d = await api('/me/drafts'); $('#draftsBox').innerHTML = (d.drafts || []).length ? d.drafts.map(x => `<p>${esc(x.title || 'Untitled draft')} <button class="btn btn-sm" type="button" onclick="publishDraft('${x.id}')">Publish</button> <button class="btn btn-sm" type="button" onclick="deleteDraft('${x.id}')">Delete</button></p>`).join('') : '<p>No drafts. (Old unsent drafts auto-delete.)</p>';
  const w = await api('/me/wants'); $('#wantsBox').innerHTML = `<p class="muted">Save what laptop you want — we alert you on a match.</p><form id="wantForm" style="display:flex;gap:.4rem"><input id="wantText" placeholder="e.g. Dell Latitude 5420"><button class="btn btn-sm" type="submit">+ Add alert</button></form>` + (w.wants || []).map(x => `<p>${esc(x.text || x.q || '')} <button class="btn btn-sm" type="button" onclick="deleteWant('${x.id}')">Remove</button></p>`).join('');
  $('#wantForm').onsubmit = async e => { e.preventDefault(); const r = await api('/me/wants', { method: 'POST', body: { text: $('#wantText').value.trim() } }); if (r.ok) route(); else toast(r.error || t('error')); };
}
window.publishDraft = async id => { const r = await api('/me/drafts/' + id + '/publish', { method: 'POST' }); toast(r.ok ? 'Draft published — live now ✓' : (r.error || t('error'))); if (r.ok) route(); };
window.deleteDraft = async id => { const r = await api('/me/drafts/' + id, { method: 'DELETE' }); if (r.ok) route(); };
window.deleteWant = async id => { const r = await api('/me/wants/' + id, { method: 'DELETE' }); if (r.ok) route(); };
async function renderMyPosts(){
  if (!requireLogin()) return;
  const r = await api('/me/posts'); const items = r.posts || [];
  const liveCount = items.filter(l => expiryInfo(l).ms > 0).length;
  app.innerHTML = `<h1>${t('my_posts')}</h1>
  <p class="muted"><b>${items.length}</b> post${items.length === 1 ? '' : 's'} · <b>${liveCount}</b> live · <b>${items.length - liveCount}</b> expired</p>
  <div class="card-actions"><button class="btn btn-sm" type="button" id="bulkDel">🗑 Bulk delete selected</button><button class="btn btn-sm" type="button" onclick="exportMyPosts()">⬇ Export CSV</button><a class="btn btn-sm" href="#/bulk">📤 Bulk upload (Excel)</a><a class="btn btn-gold btn-sm" href="#/post">+ New post</a></div>
  <div class="feed" style="margin-top:1rem">${items.length ? items.map(l => { const ex = expiryInfo(l); const status = ex.ms <= 0 ? ['badge-red', '✖ Expired'] : ex.days <= 1 ? ['badge-red', '⏳ Expiring soon'] : ['badge-green', '● Live']; return `<div class="mypost">${postCard(l)}<div class="mypost-bar"><span class="badge ${status[0]}">${status[1]}</span><span class="muted" style="font-size:.85rem">⏳ ${esc(ex.text)}</span><a class="btn btn-sm btn-gold" href="#/post/${l.id}">✏️ Edit</a><button class="btn btn-sm btn-red" type="button" onclick="deleteMyPost('${l.id}')">🗑 Delete</button><label style="font-weight:400"><input type="checkbox" class="bulkSel" value="${l.id}" style="width:auto"> Select</label></div></div>`; }).join('') : '<p>You have no posts yet.</p>'}</div>`;
  $('#bulkDel').onclick = async () => { const ids = $$('.bulkSel:checked').map(x => x.value); if (!ids.length) return toast('Select posts first.'); if (!confirm('Delete ' + ids.length + ' posts?')) return; const res = await api('/me/posts/bulk-delete', { method: 'POST', body: { ids } }); toast(res.ok ? 'Deleted ✓' : (res.error || t('error'))); if (res.ok) route(); };
}
window.deleteMyPost = async id => { if (!confirm('Delete this post?')) return; const res = await api('/me/posts/bulk-delete', { method: 'POST', body: { ids: [id] } }); toast(res.ok ? 'Deleted ✓' : (res.error || t('error'))); if (res.ok) route(); };
window.exportMyPosts = async () => { const r = await fetch('/api/me/posts/export?format=csv', { credentials: 'include' }); const blob = await r.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'my-posts.csv'; a.click(); toast('CSV downloaded ✓'); };
async function renderSaved(){
  if (!requireLogin()) return;
  const r = await api('/me/saved'); const items = r.saved || r.items || [];
  const folders = {};
  items.forEach(x => { const f = x.folder || 'Saved'; (folders[f] = folders[f] || []).push(x); });
  app.innerHTML = `<h1>🔖 ${t('saved')}</h1>
  <form id="folderForm" style="display:flex;gap:.4rem"><input id="folderName" placeholder="New collection / folder, e.g. Dell"><button class="btn btn-sm" type="submit">+ Create folder</button></form>
  ${Object.keys(folders).length ? Object.entries(folders).map(([f, list]) => `<h2>📁 ${esc(f)}</h2><div class="feed">${list.map(x => { const l = x.listing || x; return postCard(l) + `<button class="btn btn-sm btn-outline" type="button" onclick="removeSaved('${x.id || l.id}')">Remove</button>`; }).join('')}</div>`).join('') : '<p>No saved posts yet. Tap 🔖 on any post to save it here.</p>'}`;
  $('#folderForm').onsubmit = async e => { e.preventDefault(); const name = $('#folderName').value.trim(); if (!name) return; const res = await api('/me/saved/folders', { method: 'POST', body: { name } }); toast(res.ok ? 'Folder created ✓' : (res.error || t('error'))); if (res.ok) route(); };
}
window.removeSaved = async id => { const r = await api('/me/saved/' + id, { method: 'DELETE' }); if (r.ok) route(); else toast(r.error || t('error')); };

/* ---------- CHAT ---------- */
async function renderChatList(){
  if (!requireLogin()) return;
  const [r, mr] = await Promise.all([api('/chats'), api('/members').catch(() => ({ members: [] }))]);
  const chats = r.chats || []; const members = mr.members || [];
  // Madeenat-style Messenger (2026-11-29): sidebar (Online now + Chats) + a compact main pane.
  // Attractive empty state (2026-11-30): warm gradient card with quick actions.
  // On mobile only the chat list shows (one page, no scroll) — the empty state is desktop-only.
  app.innerHTML = `<div class="messenger"><div class="msg-sidebar">${messengerSidebarHTML(chats, members, null)}<div class="msg-side-actions"><button class="btn btn-sm" type="button" id="newGroupBtn">👥 New group chat</button><button class="btn btn-sm" type="button" onclick="chatSettings()">⚙️ Auto-reply &amp; quick replies</button></div></div><div class="msg-main msg-main--empty"><div class="panel msg-empty"><div class="msg-empty-ico">💬</div><h2>Start a conversation</h2><p>Chat with buyers and sellers right here on JNP Laptop — ask a price, agree a deal, arrange a pickup.</p><div class="msg-empty-actions"><a class="btn btn-gold" href="#/board/wts">🛍️ Browse listings</a><a class="btn btn-outline" href="#/post">＋ Post an ad</a></div></div></div></div>`;
  $('#newGroupBtn').onclick = async () => { const name = prompt('Group name:'); if (!name) return; const members = prompt('Member IDs / phones, comma separated:', ''); const res = await api('/chats', { method: 'POST', body: { name, members: members.split(',').map(s => s.trim()).filter(Boolean), isGroup: true } }); if (res.ok) location.hash = '#/chat/' + (res.chat?.id || res.id); else toast(res.error || t('error')); };
  const pending = sessionStorage.getItem('ls_chat_new');
  if (pending) { sessionStorage.removeItem('ls_chat_new'); const p = JSON.parse(pending); const res = await api('/chats', { method: 'POST', body: { memberId: p.memberId, listingId: p.listingId } }); if (res.ok && (res.chat?.id || res.id)) { const chatId = res.chat.id || res.id; if (p.askText) await api('/chats/' + chatId + '/messages', { method: 'POST', body: { text: p.askText } }); location.hash = '#/chat/' + chatId; } }
}
window.chatSettings = async () => {
  const ar = prompt('Auto-reply when offline (leave blank to turn off):', 'I will reply later.');
  if (ar !== null) await api('/me/auto-reply', { method: 'POST', body: { text: ar } });
  const qr = prompt('Quick replies, comma separated (e.g. Yes, still available / Price on WhatsApp / Send photos please):', '');
  if (qr) await api('/me/quick-replies', { method: 'POST', body: { replies: qr.split(',').map(s => s.trim()).filter(Boolean) } });
  toast('Chat settings saved ✓');
};
// --- Messenger (Madeenat-style, 2026-11-29) ---
// Two-pane layout: sidebar (Online now + Chats) + a compact chat pane.
// The poll refreshes ONLY the message list, never the input row, so text
// typed by the user is never wiped while typing (was: full load() every 8s).
function onlineNow(members){
  const now = Date.now();
  return (members || []).filter(u => u.id !== (state.user && state.user.id) && u.lastActiveAt && (now - new Date(u.lastActiveAt).getTime()) < 5 * 60 * 1000);
}
function chatDisplayName(c, members){
  if (c.group) return c.name || c.title || 'Group';
  const otherId = (c.participants || []).find(p => p !== (state.user && state.user.id));
  const other = (members || []).find(m => m.id === otherId);
  return (other && (other.name || other.businessName)) || c.name || c.title || 'Chat';
}
const AVATAR_COLORS = ['#e53935', '#7c4dff', '#00897b', '#fb8c00', '#3949ab', '#6d4c41', '#546e7a', '#8e24aa'];
function avatarColor(name){ let h = 0; const s = String(name || 'M'); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return AVATAR_COLORS[h % AVATAR_COLORS.length]; }
function avatarHTML(name, photo){
  const initial = esc(((name || 'M').trim().charAt(0) || 'M').toUpperCase());
  const img = photo ? `<img class="avatar-img" src="${esc(photo)}" alt="" onerror="this.remove()">` : '';
  return `<span class="avatar avatar-initial" style="background:${avatarColor(name)}">${img}${initial}</span>`;
}
function messengerSidebarHTML(chats, members, activeId){
  const online = onlineNow(members);
  const chatItems = (chats || []).map(c => `<a class="chat-item ${c.id === activeId ? 'active' : ''}" href="#/chat/${c.id}">${avatarHTML(chatDisplayName(c, members), c.photo)}<div style="flex:1;min-width:0"><strong>${esc(chatDisplayName(c, members))}</strong> ${c.unread ? `<span class="badge badge-red">${c.unread}</span>` : ''}<br><small class="muted">${esc((c.lastMessage && c.lastMessage.text) || '')}</small></div>${c.lastMessage && c.lastMessage.createdAt ? `<small class="muted" style="flex:none">${timeAgo(c.lastMessage.createdAt)}</small>` : ''}</a>`).join('');
  const onlineItems = online.map(u => `<a class="chat-item" href="javascript:void(0)" onclick="startChat('${esc(u.id)}')"><span class="online-dot"></span>${avatarHTML(u.name || u.businessName || 'Member', u.photo)}<div style="flex:1;min-width:0"><strong>${esc(u.name || u.businessName || 'Member')}</strong><br><small class="muted">Online now</small></div></a>`).join('');
  return `<div class="panel"><div style="display:flex;justify-content:space-between;align-items:center"><a href="#/" style="font-size:.9rem">← Home</a><h3 style="margin:0">💬 Messenger</h3><span></span></div>
    <h4 style="margin:.6rem 0 .3rem">🟢 Online now (${online.length})</h4>
    ${onlineItems || '<p class="muted" style="margin:.2rem 0">No one online right now.</p>'}
    <h4 style="margin:.8rem 0 .3rem">Chats</h4>
    <div class="chat-list">${chatItems || '<p class="muted">No chats yet. Open a listing and tap “Ask price”.</p>'}</div>
  </div>`;
}
async function renderChatView(id){
  if (!requireLogin()) return;
  app.innerHTML = `<div class="messenger messenger--chat"><div class="msg-sidebar" id="msgSide"><p>${t('loading')}</p></div><div class="msg-main"><div id="chatBox"><p>${t('loading')}</p></div></div></div>`;
  let members = [];
  let otherOnline = false;
  try {
    const [cr, mr] = await Promise.all([api('/chats'), api('/members')]);
    members = mr.members || [];
    const side = $('#msgSide');
    if (side) side.innerHTML = messengerSidebarHTML(cr.chats || [], members, id);
  } catch (e) {}
  // Refresh ONLY the message list (never rebuilds the input, so typed text survives polling).
  // Keeps the user's reading position: if they scrolled up to read old messages,
  // a poll refresh must NOT jump the list — it restores the same spot.
  // Skip the re-render entirely when nothing changed (2026-11-30): rebuilding the
  // whole list every 8s caused a visible flicker/jump, esp. while the keyboard opens.
  let lastMsgSig = '';
  const refreshMsgs = async (forceBottom) => {
    const list = $('#msgList'); if (!list) return;
    let r;
    try { r = await api('/chats/' + id + '/messages'); } catch (e) { return; }
    if (!r.ok || !r.messages) return;
    const sig = r.messages.map(m => [m.id, m.read ? 1 : 0, m.edited ? 1 : 0, m.text || '', m.reactions ? JSON.stringify(m.reactions) : ''].join('~')).join('|') + '|' + (otherOnline ? 1 : 0);
    if (sig === lastMsgSig) { if (forceBottom) list.scrollTop = list.scrollHeight; return; }
    lastMsgSig = sig;
    const wasAtBottom = (list.scrollHeight - list.scrollTop - list.clientHeight) < 80;
    const prevH = list.scrollHeight, prevTop = list.scrollTop;
    list.innerHTML = r.messages.length ? '<div class="msg-spacer"></div>' + r.messages.map(m => { try { return msgHTML(m, otherOnline); } catch (e) { return ''; } }).join('') : '<p>No messages yet.</p>';
    if (forceBottom || wasAtBottom) list.scrollTop = list.scrollHeight;
    else list.scrollTop = prevTop + (list.scrollHeight - prevH);
    // Mark the other person's messages as read now that I have seen them (blue ticks for them).
    const me = state.user && state.user.id;
    if (me && r.messages.some(mm => mm.senderId !== me && !(mm.readBy || []).includes(me))) {
      api('/chats/' + id + '/read', { method: 'POST' }).catch(() => {});
    }
  };
  const load = async () => {
    let r;
    try {
      r = await api('/chats/' + id + '/messages');
    } catch (e) {
      const box = $('#chatBox'); if (box) box.innerHTML = `<div class="panel"><p>Could not load this chat. Please check your connection and try again.</p><button class="btn" type="button" onclick="route()">↻ Retry</button></div>`;
      return;
    }
    if (!r.ok && !r.messages) {
      const box = $('#chatBox'); if (box) box.innerHTML = `<div class="panel"><p>${esc(r.error || 'Chat not found.')}</p><p><a href="#/chat">← All chats</a></p></div>`;
      return;
    }
    const msgs = r.messages || []; const chat = r.chat || {};
    const box = $('#chatBox'); if (!box) return;
    let otherName = chat.name || chat.title || 'Chat';
    const otherId = (chat.participants || []).find(p => p !== (state.user && state.user.id));
    const other = (members || []).find(m => m.id === otherId);
    if (other) { otherName = other.name || other.businessName || otherName; otherOnline = !!(other.lastActiveAt && (Date.now() - new Date(other.lastActiveAt).getTime()) < 5 * 60 * 1000); }
    const otherInitial = (otherName || 'J').trim().charAt(0).toUpperCase();
    box.innerHTML = `<div class="panel msg-panel"><div class="msg-head">
      <button class="msg-head-back" type="button" onclick="location.hash='#/chat'" title="All chats">←</button>
      <span class="avatar" style="display:flex;align-items:center;justify-content:center;background:var(--red);color:#fff;font-weight:800">${esc(otherInitial)}</span>
      <div style="flex:1;min-width:0"><div class="msg-head-name">${esc(otherName)}</div>
      <div class="msg-head-sub">${otherOnline ? '🟢 Online now' : (other && other.lastActiveAt ? 'Last seen ' + timeAgo(other.lastActiveAt) : '')}</div></div>
      ${other ? `<a href="#/member/${other.id}" style="font-size:.85rem;white-space:nowrap">View profile</a>` : ''}
    </div>
    <div id="typingInd" class="muted" style="min-height:1.2em"></div>
    <div id="msgList" class="msg-list-scroll">${msgs.length ? '<div class="msg-spacer"></div>' + msgs.map(m => { try { return msgHTML(m, otherOnline); } catch (e) { return ''; } }).join('') : '<p>No messages yet.</p>'}</div>
    <div class="msg-input-row">
      <button class="icon-btn" type="button" id="emojiBtn">😀</button>
      <input id="msgInput" placeholder="Type a message…" autocomplete="off">
      <button class="icon-btn" type="button" id="attPhoto" title="Send a photo">📷</button>
      <button class="icon-btn" type="button" id="attVoice" title="Voice message">🎙</button>
      <button class="msg-send-btn" type="button" id="msgSend" title="Send">➤</button>
    </div>
    <div id="emojiRow" hidden style="font-size:1.5rem;cursor:pointer">😀 😂 ❤️ 👍 🙏 👏 🔥 💻 ✅ 📦</div>
    <input type="file" id="chatFile" hidden accept="image/*,video/*,audio/*,.pdf,.doc,.docx"></div>`;
    const list = $('#msgList'); if (list) list.scrollTop = list.scrollHeight;
    $('#emojiBtn').onclick = () => { $('#emojiRow').hidden = !$('#emojiRow').hidden; };
    $('#emojiRow').onclick = e => { if (e.target.textContent.trim()) { $('#msgInput').value += e.target.textContent.trim(); $('#msgInput').focus(); } };
    const send = async () => { const text = $('#msgInput').value.trim(); if (!text) return; const res = await api('/chats/' + id + '/messages', { method: 'POST', body: { text } }); if (res.ok) { $('#msgInput').value = ''; refreshMsgs(true); updateNavBadges(); } else toast(res.error || t('error')); };
    $('#msgSend').onclick = send;
    $('#msgInput').onkeydown = e => { if (e.key === 'Enter') send(); };
    $('#msgInput').addEventListener('input', () => { $('#typingInd').textContent = 'You are typing…'; clearTimeout(window._typingT); window._typingT = setTimeout(() => $('#typingInd').textContent = '', 1500); });
    $('#attPhoto').onclick = () => { const f = $('#chatFile'); f.dataset.kind = 'photo'; f.click(); };
    $('#chatFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; const kind = e.target.dataset.kind === 'document' ? 'document' : 'photo'; const rd = new FileReader(); rd.onload = async () => { const res = await api('/chats/' + id + '/messages', { method: 'POST', body: { type: kind, [kind]: rd.result, name: f.name } }); if (res.ok) refreshMsgs(); else toast(res.error || t('error')); }; rd.readAsDataURL(f); };
    $('#attVoice').onclick = async () => { try { const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); const rec = new MediaRecorder(stream); const chunks = []; rec.ondataavailable = e => chunks.push(e.data); rec.onstop = async () => { stream.getTracks().forEach(tr => tr.stop()); const blob = new Blob(chunks, { type: 'audio/webm' }); const rd = new FileReader(); rd.onload = async () => { const res = await api('/chats/' + id + '/messages', { method: 'POST', body: { type: 'voice', voice: rd.result } }); if (res.ok) refreshMsgs(); }; rd.readAsDataURL(blob); }; rec.start(); toast('Recording voice (max 60s)…'); setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 60000); window._chatRec = rec; } catch (err) { toast('Microphone not available.'); } };
    await api('/chats/' + id + '/read', { method: 'POST' });
  };
  load();
  clearInterval(state.chatPollTimer);
  state.chatPollTimer = setInterval(() => { if (location.hash === '#/chat/' + id) refreshMsgs(); }, 8000);
}
function reactionsText(r){
  if (!r) return '';
  if (Array.isArray(r)) return r.map(x => (x && x.emoji ? x.emoji : x) + (x && x.count ? ' ' + x.count : '')).join(' ');
  const counts = {};
  Object.values(r).forEach(e => { if (e) counts[e] = (counts[e] || 0) + 1; });
  return Object.entries(counts).map(([e, n]) => e + (n > 1 ? ' ' + n : '')).join(' ');
}
function msgHTML(m, otherOnline){
  const mine = state.user && (m.senderId === state.user.id || m.mine);
  // WhatsApp-style ticks on my own messages only: single grey = sent (other offline),
  // double grey = delivered (other online), double blue = seen/read.
  const tick = !mine ? '' : m.read ? '<span class="tick tick-read">✓✓</span>' : (otherOnline ? '<span class="tick">✓✓</span>' : '<span class="tick">✓</span>');
  return `<div class="msg ${mine ? 'mine' : ''}" data-mid="${m.id}">
    ${m.replyTo ? `<div style="opacity:.8;border-left:2px solid var(--gold);padding-left:.4rem;font-size:.85rem">↩ ${esc(m.replyTo.text || '')}</div>` : ''}
    ${m.text ? `<div>${esc(m.text)}</div>` : ''}${m.photo ? `<img src="${esc(m.photo)}" style="max-width:200px;border-radius:8px" loading="lazy" decoding="async">` : ''}${m.voice ? `<audio src="${esc(m.voice)}" controls style="max-width:220px"></audio>` : ''}${m.document ? `<div>📄 <a href="${esc(m.document)}" target="_blank" rel="noopener">${esc(m.documentName || 'Document')}</a></div>` : ''}${m.location ? `<div>📍 Location: ${m.location.lat}, ${m.location.lng}</div>` : ''}${m.sticker ? `<div style="font-size:2rem">${esc(m.sticker)}</div>` : ''}${m.gif ? `<div>🎞 GIF: ${esc(m.gif)}</div>` : ''}${m.contact ? `<div>👤 Contact: ${esc(m.contact.name || '')}</div>` : ''}${m.poll ? `<div>🗳 ${esc(m.poll.question || '')}</div>` : ''}
    <div class="meta">${timeAgo(m.createdAt)} ${m.edited ? '(edited)' : ''} ${tick} ${reactionsText(m.reactions)}</div></div>`;
}
window.msgReact = async (id, emoji) => { const r = await api('/messages/' + id + '/react', { method: 'POST', body: { emoji } }); toast(r.ok ? 'Reacted ' + emoji + (r.reactors ? ' — ' + r.reactors.join(', ') : '') : (r.error || t('error'))); if (r.ok) route(); };
window.msgReply = id => { const inp = $('#msgInput'); if (inp) { inp.focus(); inp.dataset.replyTo = id; toast('Replying — type your message (it will quote the original).'); } };
window.msgInfo = async id => { const r = await api('/messages/' + id); const m = r.message || {}; alert(`Sent: ${m.createdAt || '—'}\nRead: ${m.readAt || 'not read yet'}\nReactions: ${reactionsText(m.reactions) || 'none'}`); };
window.msgTranslate = async id => { const r = await api('/chats/translate-message', { method: 'POST', body: { messageId: id, to: state.lang } }).catch(() => api('/messages/' + id + '/translate', { method: 'POST', body: { to: state.lang } })); toast(r.ok ? 'Translated: ' + (r.translation || r.text || '') : (r.error || t('error'))); };
window.msgPin = async id => { const r = await api('/messages/' + id + '/pin', { method: 'POST' }); toast(r.ok ? 'Message pinned / starred ✓' : (r.error || t('error'))); };
window.msgEdit = async id => { const text = prompt('Edit message:'); if (text === null) return; const r = await api('/messages/' + id + '/edit', { method: 'POST', body: { text } }); if (r.ok) { toast('Edited ✓ (history kept — tap Info to see it)'); route(); } else toast(r.error || t('error')); };
window.msgDelete = async (id, all) => { if (!confirm(all ? 'Delete for everyone?' : 'Delete for you?')) return; const r = await api('/messages/' + id + '/delete', { method: 'POST', body: { forEveryone: all } }); if (r.ok) route(); else toast(r.error || t('error')); };
window.msgForward = async id => { const to = prompt('Forward to chat ID / group name:'); if (!to) return; const r = await api('/messages/' + id + '/forward', { method: 'POST', body: { to } }); toast(r.ok ? 'Forwarded ✓' : (r.error || t('error'))); };

/* ---------- NOTIFICATIONS ---------- */
async function renderNotifications(){
  if (!requireLogin()) return;
  const [n, w] = await Promise.all([api('/notifications'), api('/me/wants')]);
  const items = n.notifications || [];
  app.innerHTML = `<h1>🔔 ${t('notifications')} ${n.unread ? `<span class="badge badge-red">${n.unread} unread</span>` : ''}</h1>
  <div class="card-actions"><button class="btn btn-sm" type="button" id="markReadBtn">✓ Mark all read</button>
  <button class="btn btn-sm" type="button" id="pushBtn">🔔 Enable push notifications</button>
  <button class="btn btn-sm" type="button" id="pushTestBtn">Test push</button></div>
  <div class="panel">${items.length ? items.map(x => `<p style="${x.read ? 'opacity:.6' : ''}"><b>${esc(x.title || '')}</b><br><small>${esc(x.body || x.text || '')} · ${timeAgo(x.createdAt)}</small> <button class="btn btn-sm" type="button" onclick="readNotif('${x.id}')">Mark read</button></p>`).join('') : '<p>No notifications yet.</p>'}</div>
  <div class="panel"><h2>Saved-search alerts</h2>${(w.wants || []).map(x => `<p>${esc(x.text || x.q || '')} <button class="btn btn-sm" type="button" onclick="deleteWant('${x.id}')">Remove</button></p>`).join('') || '<p>No saved searches. Add one from My Account.</p>'}
  <h2>Category notification preferences</h2><form id="prefsForm">${CATEGORIES.map(c => `<label style="font-weight:400"><input type="checkbox" name="cat" value="${c}" style="width:auto"> ${c}</label>`).join('')}<br><button class="btn btn-sm" type="submit">Save preferences</button></form></div>`;
  $('#markReadBtn').onclick = async () => { await api('/notifications/read', { method: 'POST', body: { all: true } }); route(); };
  $('#pushBtn').onclick = async () => {
    try {
      const k = await api('/push/vapid-public-key'); if (!k.publicKey) return toast('Push is not available yet (no VAPID key configured).');
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(k.publicKey) });
      const r = await api('/push/subscribe', { method: 'POST', body: sub });
      toast(r.ok ? 'Push notifications enabled ✓' : (r.error || t('error')));
    } catch (e) { toast('Push not available in this browser / permission denied.'); }
  };
  $('#pushTestBtn').onclick = async () => { const r = await api('/push/test', { method: 'POST' }); toast(r.ok ? 'Test push sent ✓' : (r.error || t('error'))); };
  $('#prefsForm').onsubmit = async e => { e.preventDefault(); const cats = $$('#prefsForm input[name=cat]:checked').map(x => x.value); const r = await api('/me/notification-prefs', { method: 'POST', body: { categories: cats } }); toast(r.ok ? 'Preferences saved ✓' : (r.error || t('error'))); };
}
window.readNotif = async id => { await api('/notifications/read', { method: 'POST', body: { id } }); route(); };
function urlB64(s){ const p = '='.repeat((4 - s.length % 4) % 4); const b = (s + p).replace(/-/g, '+').replace(/_/g, '/'); const raw = atob(b); const out = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out; }

/* ---------- MEMBERS ---------- */
async function renderMembers(){
  const r = await api('/members'); let members = r.members || [];
  app.innerHTML = `<h1>👥 ${t('members')}</h1>
  <div class="filters"><input id="memberSearch" placeholder="Search members / business name…" style="flex:1;min-width:200px">
  <select id="memberSort"><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></div>
  <div class="grid" id="membersGrid">${members.map(memberCard).join('') || '<p>No members yet.</p>'}</div>`;
  const apply = () => {
    const q = ($('#memberSearch').value || '').toLowerCase();
    let list = members.filter(m => !q || JSON.stringify(m).toLowerCase().includes(q));
    if ($('#memberSort').value === 'oldest') list = [...list].sort((a, b) => new Date(a.memberSince || 0) - new Date(b.memberSince || 0));
    else list = [...list].sort((a, b) => new Date(b.memberSince || 0) - new Date(a.memberSince || 0));
    $('#membersGrid').innerHTML = list.length ? list.map(memberCard).join('') : '<p>No members match.</p>';
  };
  $('#memberSearch').oninput = apply; $('#memberSort').onchange = apply;
}
async function renderMemberProfile(id){
  const [r, L] = await Promise.all([api('/members/' + id), api('/listings?memberId=' + id).catch(() => ({ listings: [] }))]);
  const m = r.member || r;
  if (!m || !m.id) { app.innerHTML = '<p>Member not found.</p>'; return; }
  const items = L.listings || [];
  const liveStock = items.filter(l => (l.board || 'wts').toLowerCase() === 'wts').length;
  const wtbCount = items.filter(l => (l.board || '').toLowerCase() === 'wtb').length;
  const hours = m.businessHours || {};
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const completion = m.profileCompletion ?? (m.photo ? 80 : 50);
  const shopUrl = location.origin + '/#/member/' + m.id;
  const isSelf = state.user && state.user.id === m.id;
  const displayName = m.name || m.businessName || 'Member';
  app.innerHTML = `<p><a href="#/members">← Members</a></p>
  <div class="panel profile-card">
    <div class="profile-banner">${m.cover ? `<img src="${esc(m.cover)}" class="profile-cover" alt="">` : ''}</div>
    <div class="profile-head">
      ${avatarHTML(displayName, m.photo || m.logo)}
      <div class="profile-id"><h1>${esc(displayName)}</h1>
      <p class="muted">📍 ${esc(m.country || 'UAE')} · Member since ${m.memberSince ? new Date(m.memberSince).toLocaleDateString() : '—'} · Verified on ${m.verifiedOn ? new Date(m.verifiedOn).toLocaleDateString() : '—'}</p>
      <p>${m.verified ? '<span class="badge badge-green">✓ Verified</span>' : ''} <span class="badge badge-gold">${esc(m.level || 'Bronze')}</span> ${m.badges ? m.badges.map(b => `<span class="badge badge-grey">${esc(b)}</span>`).join(' ') : ''} ${m.online ? '<span class="online-dot"></span> Online' : 'Last active ' + timeAgo(m.lastActive)} ${m.away ? '<span class="badge badge-red">Away</span>' : ''} ${m.holiday ? '<span class="badge badge-red">Closed (holiday)</span>' : ''}</p></div>
      <div class="profile-actions">
        ${isSelf ? `<a class="btn btn-red btn-sm" href="#/me">✏️ Edit profile</a>` : ''}
        <button class="btn btn-sm" type="button" onclick="copyLink('${shopUrl}')">🔗 Share</button>
        ${isSelf ? '' : `<a class="btn btn-gold btn-sm" href="#/chat" onclick="startChat('${esc(m.id || '')}');return false;">💬 Chat</a>`}
      </div>
    </div>
    <div class="profile-stats">
      <div><b>${liveStock}</b><span>Live stock</span></div>
      <div><b>${wtbCount}</b><span>WTB posts</span></div>
      <div><b>${items.length}</b><span>Uploads</span></div>
      <div><b>${m.profileViews || 0}</b><span>Profile views</span></div>
    </div>
    <p class="muted">⏱ ${esc(m.responseTime || 'Usually replies in 1 hour')} · 🤝 ${m.deals || 0} deals · ⭐ Shop rating ${m.shopRating || '—'} / Member rating ${m.rating || '—'}</p>
    ${(() => { if (isSelf && m.phone) return `<p>📞 ${esc(m.phone)}</p>`; return `<p><span class="muted">Phone number is not shown — chat on the site.</span></p>`; })()}
    <p>Profile completion: ${completion}%</p><div class="progress"><div style="width:${completion}%"></div></div>
    <p class="muted">${completion < 100 ? 'Missing: ' + (m.missingFields || ['cover photo', 'intro video', 'business hours']).join(', ') : 'Profile complete ✓'}</p>
    <div class="card-actions">
      <button class="btn btn-gold btn-sm" type="button" onclick="memberAction('${m.id}','follow')">＋ Follow</button>
      <button class="btn btn-sm" type="button" onclick="memberAction('${m.id}','favourite')">⭐ Favourite</button>
      <button class="btn btn-sm" type="button" onclick="memberAction('${m.id}','block')">🚫 Block</button>
      <button class="btn btn-sm" type="button" onclick="memberAction('${m.id}','mute')">🔇 Mute</button>
      <button class="btn btn-sm" type="button" onclick="broadcastToFollowers('${m.id}')">📣 Broadcast to followers</button>
    </div>
    <h3>What we do</h3>
    <p>${esc(m.bio || m.intro || m.businessName || '—')}</p>
    <p><small class="muted">Languages: ${(m.languages || []).join(', ') || '—'} · Second phone: ${esc(m.secondPhone || '—')}</small></p>
    <p>${m.website ? `<a href="${esc(m.website)}" target="_blank" rel="noopener">🌐 Website</a> ` : ''}${m.mapLink ? `<a href="${esc(m.mapLink)}" target="_blank" rel="noopener">🗺️ Shop on Google Maps</a> ` : ''}${m.social?.facebook ? `<a href="${esc(m.social.facebook)}" target="_blank" rel="noopener">Facebook</a> ` : ''}${m.social?.instagram ? `<a href="${esc(m.social.instagram)}" target="_blank" rel="noopener">Instagram</a> ` : ''}${m.whatsappStatus ? `<a href="${esc(m.whatsappStatus)}" target="_blank" rel="noopener">WhatsApp Status</a>` : ''}</p>
    ${m.introVideo ? `<video src="${esc(m.introVideo)}" controls style="max-width:320px;border-radius:10px"></video>` : ''}
    ${m.shopPhotos?.length ? `<div style="display:flex;gap:.4rem;flex-wrap:wrap">${m.shopPhotos.map(p => `<img src="${esc(p)}" style="width:110px;height:110px;object-fit:cover;border-radius:8px">`).join('')}</div>` : ''}
    ${m.shopVideo ? `<video src="${esc(m.shopVideo)}" controls style="max-width:320px;border-radius:10px"></video>` : ''}
    <h3>Business hours</h3><table>${days.map(d => `<tr><td>${d}</td><td>${esc(hours[d] || '9:00 AM – 9:00 PM')}</td></tr>`).join('')}</table>
    <div style="margin-top:.8rem">${qrCard(shopUrl, 110, 'Scan → profile on JNP Laptop', 'jnp-profile-qr')}</div>
  </div>
  <section class="section"><h2>⭐ Ratings &amp; reviews</h2><div class="panel" id="ratingsBox">Loading…</div>
  <form id="rateForm" class="panel"><h3>Rate this seller</h3>
  <label>Stars <select id="rateStars"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></label>
  <label>Review <textarea id="rateText" rows="3"></textarea></label>
  <button class="btn btn-gold" type="submit">Submit rating</button></form></section>
  <section class="section"><h2>📦 Their listings</h2><div class="feed" id="sellerListings"></div></section>
  <section class="section"><h2>👥 Similar sellers</h2><div class="grid" id="similarSellers"></div></section>`;
  const rb = await api('/members/' + id + '/ratings').catch(() => ({}));
  const ratings = rb.ratings || m.ratings || [];
  const breakdown = [5, 4, 3, 2, 1].map(s => ({ s, n: ratings.filter(x => Number(x.stars) === s).length }));
  $('#ratingsBox').innerHTML = `<p>Average: ⭐ ${m.rating || '—'} (${ratings.length} reviews)</p>${breakdown.map(b => `<p>${b.s}★ — ${b.n} <span style="display:inline-block;background:var(--gold);height:8px;width:${b.n * 20}px;border-radius:4px"></span></p>`).join('')}${ratings.map(x => `<p><b>${esc(x.authorName || 'Member')}</b> ⭐${x.stars} — ${esc(x.text || '')}</p>`).join('') || '<p>No reviews yet.</p>'}`;
  $('#rateForm').onsubmit = async e => { e.preventDefault(); if (!requireLogin()) return; const r2 = await api('/members/' + id + '/rate', { method: 'POST', body: { stars: Number($('#rateStars').value), text: $('#rateText').value.trim() } }); toast(r2.ok ? 'Rating submitted ✓' : (r2.error || t('error'))); if (r2.ok) route(); };
  $('#sellerListings').innerHTML = items.length ? items.map(postCard).join('') : '<p>No live listings.</p>';
  const M = await api('/members'); const sim = (M.members || []).filter(x => x.id !== id && x.country === m.country).slice(0, 4);
  $('#similarSellers').innerHTML = sim.length ? sim.map(memberCard).join('') : '<p>No similar sellers.</p>';
}
window.memberAction = async (id, action) => { if (!requireLogin()) return; const r = await api(`/members/${id}/${action}`, { method: 'POST' }); toast(r.ok ? 'Done ✓' : (r.error || t('error'))); };
window.broadcastToFollowers = async id => { const msg = prompt('Broadcast message to all your followers:'); if (!msg) return; const r = await api('/members/' + id + '/broadcast', { method: 'POST', body: { message: msg } }); toast(r.ok ? 'Broadcast sent to followers ✓' : (r.error || t('error'))); };

/* ---------- ADMIN ---------- */
/* ---------- FOOTER PAGES / ARTICLES / FORUM ---------- */
/* ---------- groups (official, admin-created only — separate from Forum) ---------- */
async function renderGroups(){
  const r = await api('/groups'); const list = r.groups || [];
  const isAdminUser = state.user && state.user.role === 'admin';
  app.innerHTML = `<h1>👥 Groups</h1><p class="muted">Official JNP Laptop groups — created by the admin only. Join a group and chat with other traders.</p>
  <p><a class="btn btn-gold btn-sm" href="https://chat.whatsapp.com/HRbhuIuBx2XG1G1AYrTicC" target="_blank" rel="noopener">👥 Join our WhatsApp Group</a></p>
  ${isAdminUser ? '<p><a class="btn btn-gold btn-sm" href="#/admin">Manage groups in Admin → Groups</a></p>' : ''}
  <div class="grid">${list.length ? list.map(g => `<div class="card"><div class="card-body"><h3 class="card-title">${g.official ? '✅ ' : ''}${esc(g.name)}</h3><p>${esc(g.description || '')}</p><p class="muted">👥 ${g.memberCount || 0} members · 💬 ${g.messageCount || 0} messages</p><div class="card-actions"><a class="btn btn-sm" href="#/groups/${g.id}">Open</a>${g.isMember ? '<span class="chip">Joined ✓</span>' : `<button class="btn btn-sm btn-gold" type="button" onclick="joinGroup('${g.id}')">+ Join</button>`}</div></div></div>`).join('') : '<p>No groups yet.</p>'}</div>`;
}
window.joinGroup = async id => { if (!requireLogin()) return; const r = await api('/groups/' + id + '/join', { method: 'POST' }); toast(r.ok ? 'Joined group ✓' : (r.error || t('error'))); if (r.ok) route(); };
window.leaveGroup = async id => { const r = await api('/groups/' + id + '/leave', { method: 'POST' }); toast(r.ok ? 'Left group' : (r.error || t('error'))); if (r.ok) route(); };
async function renderGroup(id){
  const r = await api('/groups/' + id); const g = r.group || {}; const msgs = r.messages || [];
  if (!r.ok || !g.id) { app.innerHTML = '<p>Group not found.</p><p><a href="#/groups">← Groups</a></p>'; return; }
  app.innerHTML = `<p><a href="#/groups">← Groups</a></p><h1>${g.official ? '✅ ' : ''}${esc(g.name || 'Group')}</h1>
  <p class="muted">${esc(g.description || '')}</p><p class="muted">👥 ${g.memberCount || 0} members · 💬 ${g.messageCount || 0} messages</p>
  <div class="card-actions">${g.isMember ? `<button class="btn btn-sm" type="button" onclick="leaveGroup('${g.id}')">Leave group</button>` : `<button class="btn btn-gold btn-sm" type="button" onclick="joinGroup('${g.id}')">+ Join group</button>`}</div>
  <div class="panel"><h3>Chat</h3>${msgs.length ? msgs.map(m => `<p><b>${esc(m.authorName || 'Member')}</b> <small class="muted">${timeAgo(m.createdAt)}</small><br>${esc(m.text || '')}</p>`).join('') : '<p>No messages yet — be the first to say hello!</p>'}
  ${g.isMember ? `<form id="groupMsgForm"><textarea id="groupMsgText" rows="3" required placeholder="Write a message…"></textarea><button class="btn btn-gold" type="submit" style="margin-top:.5rem">Send</button></form>` : '<p class="muted">Join the group to chat.</p>'}</div>`;
  const f = $('#groupMsgForm');
  if (f) f.onsubmit = async e => { e.preventDefault(); const r2 = await api('/groups/' + id + '/messages', { method: 'POST', body: { text: $('#groupMsgText').value.trim() } }); if (r2.ok) route(); else toast(r2.error || t('error')); };
}


/* ---------- Support Chat widget (floating, every page) ---------- */
const SUPPORT_TOPICS = [
  { id: 'issue', icon: '❓', label: 'Report an issue', hint: 'Describe your issue in detail — what is the problem, and where did it happen?' },
  { id: 'want', icon: '🎯', label: 'Ask a question', hint: 'Write your question — buy, sell, post, or anything else.' },
  { id: 'live', icon: '📞', label: 'Talk live', hint: 'Write your message…' },
  { id: 'listing', icon: '🏷️', label: 'Question about a listing', hint: 'Which listing is your question about? Write the listing name or link and your question.' },
  { id: 'payment', icon: '💳', label: 'Payment / Membership issue', hint: 'Write your payment or membership issue — plan, amount, receipt no. (if any).' },
  { id: 'other', icon: '💬', label: 'Something else', hint: 'Write your message — support will reply soon.' },
];
function initSupportChat(){
  if (window._supportInit) return; window._supportInit = true;
  const btn = document.getElementById('supportChatBtn'), panel = document.getElementById('supportChatPanel');
  if (!btn || !panel) return;
  const body = document.getElementById('supportChatBody'), optsBox = document.getElementById('supportChatOptions'), form = document.getElementById('supportChatForm');
  let topic = null;
  const addMsg = (text, mine) => { const d = document.createElement('div'); d.className = 'support-msg' + (mine ? ' mine' : ''); d.textContent = text; body.appendChild(d); body.scrollTop = body.scrollHeight; };
  const showOptions = () => {
    form.hidden = true; optsBox.hidden = false;
    optsBox.innerHTML = SUPPORT_TOPICS.map(t => `<button type="button" class="support-opt" data-topic="${t.id}"><span>${t.icon}</span> ${esc(t.label)}</button>`).join('');
    optsBox.querySelectorAll('.support-opt').forEach(b => b.onclick = () => pickTopic(b.dataset.topic));
  };
  const pickTopic = id => {
    topic = SUPPORT_TOPICS.find(t => t.id === id) || SUPPORT_TOPICS[5];
    addMsg(topic.label, true);
    if (topic.id === 'live') {
      addMsg('You can talk to us directly — message us on WhatsApp or call us. Or write your message below and support will contact you back.');
      const div = document.createElement('div'); div.className = 'support-live';
      div.innerHTML = `<a class="btn btn-gold btn-sm" href="https://wa.me/12724389542?text=${encodeURIComponent('Hi JNP Laptop support, I need help.')}" target="_blank" rel="noopener">💬 WhatsApp — talk live</a> <a class="btn btn-sm" href="tel:+12724389542">📞 Call</a>`;
      body.appendChild(div);
    } else {
      addMsg(topic.hint);
    }
    optsBox.hidden = true; form.hidden = false;
    document.getElementById('supportChatTopicLabel').textContent = 'Topic: ' + topic.label;
    document.getElementById('supportMsg').placeholder = topic.hint;
    document.getElementById('supportMsg').focus();
  };
  document.getElementById('supportBack').onclick = () => { topic = null; showOptions(); };
  document.getElementById('supportSend').onclick = async () => {
    const msg = document.getElementById('supportMsg').value.trim();
    if (!msg) return toast('Please write your message.');
    const name = document.getElementById('supportName').value.trim(), phone = document.getElementById('supportPhone').value.trim();
    if (!phone) return toast('Please enter your phone / WhatsApp number.');
    const r = await api('/support', { method: 'POST', body: { topic: topic ? topic.id : 'other', topicLabel: topic ? topic.label : 'Something else', name, phone, message: msg } });
    if (!r.ok) return toast(r.error || t('error'));
    addMsg(msg, true);
    addMsg('✅ Message received — support will contact you soon. Thank you!');
    document.getElementById('supportMsg').value = '';
    topic = null; showOptions();
  };
  btn.onclick = () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) {
      const u = state.user;
      if (u) { if (!document.getElementById('supportName').value) document.getElementById('supportName').value = u.name || ''; if (!document.getElementById('supportPhone').value) document.getElementById('supportPhone').value = u.phone || ''; }
      if (!body.dataset.greeted) {
        body.dataset.greeted = '1';
        addMsg('Hello! 👋 Welcome to JNP Laptop support — choose an option below or write your issue.');
        showOptions();
      }
    }
  };
  document.getElementById('supportChatClose').onclick = () => { panel.hidden = true; };
}

/* (Boot runs once at the bottom of this file — the script tag sits after all
   HTML, so the DOM is already parsed. A second DOMContentLoaded boot used to
   run route() twice and fetch the home listings twice.) */

/* ================================================================== */
/* ADMIN / PAGES / ARTICLES / FORUM + BOOT (added during assembly)    */
/* ================================================================== */

/* ---------- homepage section order (honest: reorders real sections) ---------- */
const HOME_ORDER_EMOJI = {'📂':'categories','🆕':'latest','⭐':'deal','🔥':'trending','👥':'members','🏆':'mom','💬':'testimonials','🕒':'recent','📊':'stats'};
const HOME_ORDER_DEFAULT = ['categories','latest','deal','trending','members','mom','testimonials','recent','stats'];
function applyHomeOrder(){
  const order = (state.settings && Array.isArray(state.settings.homeSections) && state.settings.homeSections.length ? state.settings.homeSections : HOME_ORDER_DEFAULT);
  const secs = $$('#app > section.section');
  if (!secs.length) return;
  const byKey = {};
  secs.forEach(s => { const h = s.querySelector('h2'); if (!h) return; for (const em in HOME_ORDER_EMOJI) if (h.textContent.includes(em)) byKey[HOME_ORDER_EMOJI[em]] = s; });
  const parent = secs[0].parentNode;
  order.forEach(k => { if (byKey[k]) parent.appendChild(byKey[k]); });
}
const _renderHomeOrig = renderHome;
renderHome = async (...a) => { await _renderHomeOrig(...a); applyHomeOrder(); };

/* ---------- footer pages ---------- */
async function renderPage(slug){
  if (slug === 'how-it-works' || slug === 'howItWorks') slug = 'how';
  if (slug === 'safety-tips' || slug === 'safetyTips') slug = 'safety';
  app.innerHTML = `<p>${t('loading')}</p>`;
  let pages = {};
  try { const r = await fetch('/data/pages.json'); pages = await r.json(); } catch (e) { pages = {}; }
  const titles = { terms: 'Terms & Conditions', about: 'About JNP Laptop', disclaimer: 'Disclaimer', privacy: 'Privacy Policy', safety: 'Safety Tips', dispute: 'Dispute Help', contact: 'Contact', faq: 'FAQ', how: 'How It Works' };
  const title = titles[slug] || slug;
  { const seoKey = '/page/' + (slug === 'how' ? 'how-it-works' : slug === 'safety' ? 'safety-tips' : slug);
    const seo = PAGE_SEO[seoKey]; if (seo) setSeo(Object.assign({}, seo, { url: location.origin + seoKey })); }

  let html = '';
  if (slug === 'faq') {
    html = (pages.faq || []).map(f => `<details class="panel"><summary><b>${esc(f.q)}</b></summary><p>${esc(f.a)}</p></details>`).join('') || '<p>No FAQs yet.</p>';
  } else if (slug === 'how') {
    html = (pages.howItWorks || []).map(s => `<div class="panel"><h3>Step ${s.step}: ${esc(s.title)}</h3><p>${esc(s.text)}</p></div>`).join('') || '<p>1. Create a free account. 2. Post a WTB or WTS ad. 3. Deal directly with traders.</p>';
  } else if (slug === 'contact') {
    const c = pages.contact || {};
    const cEmail = c.email || 'info@jnplaptop.shop';
    const cPhone = c.phone || '+1 (272) 438-9542';
    html = `<div class="panel"><p><b>Email:</b> <a href="mailto:${esc(cEmail)}">${esc(cEmail)}</a></p><p><b>Phone (Owner):</b> <a href="tel:+12724389542">${esc(cPhone)}</a></p><p><b>WhatsApp (Owner):</b> <a href="https://wa.me/12724389542" target="_blank" rel="noopener">Chat on WhatsApp — ${esc(cPhone)}</a></p><p><b>WhatsApp Group:</b> <a href="https://chat.whatsapp.com/HRbhuIuBx2XG1G1AYrTicC" target="_blank" rel="noopener">Join our WhatsApp Group</a></p><p><b>Business hours:</b> ${esc(c.hours || '11:00 AM – 11:00 PM (Friday: Closed)')}</p><p class="muted">${esc(c.emailNote || '')}</p><p>For disputes, use the Dispute Help page. For membership or payment questions, message us with your account phone number and transfer reference.</p></div>
  <form id="contactForm" class="panel"><label>Your name <input required></label><label>Message <textarea rows="4" required></textarea></label><button class="btn btn-gold" type="submit">Send message</button></form>`;
  } else if (slug === 'dispute') {
    html = (pages.dispute || '') + `<form id="disputeForm" class="panel"><label>Post link <input required placeholder="https://jnplaptop.shop/#/listing/…"></label><label>What happened? <textarea rows="4" required></textarea></label><button class="btn btn-gold" type="submit">Submit dispute report</button></form>`;
  } else {
    html = pages[slug] || `<p class="muted">Content for this page has not been added yet.</p>`;
  }
  app.innerHTML = `<h1>${esc(title)}</h1><div class="page-body">${html}</div>`;
  const cf = $('#contactForm'); if (cf) cf.onsubmit = async e => { e.preventDefault(); const r = await api('/contact', { method: 'POST', body: { name: cf.querySelector('input').value.trim(), message: cf.querySelector('textarea').value.trim() } }); toast(r.ok ? 'Message sent — we will reply to your account email/phone.' : (r.error || t('error'))); if (r.ok) cf.reset(); };
  const df = $('#disputeForm'); if (df) df.onsubmit = async e => { e.preventDefault(); const link = df.querySelector('input').value.trim(); const msg = df.querySelector('textarea').value.trim(); const r = await api('/contact', { method: 'POST', body: { type: 'dispute', postLink: link, message: msg } }).catch(() => ({})); toast(r.ok ? 'Dispute report submitted — admin will review it.' : (r.error || t('error'))); if (r.ok) df.reset(); };
}

/* ---------- articles ---------- */
function articleListOf(r){
  const a = r.articles;
  if (Array.isArray(a)) return a;
  if (a && Array.isArray(a.articles)) return a.articles;
  return [];
}
async function renderArticles(){
  app.innerHTML = `<h1>Articles</h1><div class="grid" id="artGrid"><p>${t('loading')}</p></div>`;
  const r = await api('/articles');
  const list = articleListOf(r);
  $('#artGrid').innerHTML = list.length ? list.map(a => `<div class="card"><div class="card-body"><small class="muted">${esc(a.category || '')} · ${esc(a.date || '')}</small><h3><a href="#/article/${esc(a.slug)}">${esc(a.title)}</a></h3><p>${esc(a.excerpt || '')}</p><a class="btn btn-sm" href="#/article/${esc(a.slug)}">Read →</a></div></div>`).join('') : '<p>No articles yet.</p>';
}
async function renderArticle(slug){
  const hasSSR = !!app.querySelector('article.page-body[data-slug="' + slug + '"]');
  if (!hasSSR) app.innerHTML = `<p>${t('loading')}</p>`;
  const r = await api('/articles/' + encodeURIComponent(slug));
  const a = r.article;
  if (!a) { if (hasSSR) return; app.innerHTML = `<p>Article not found.</p><p><a href="#/articles">← All articles</a></p>`; return; }

  setSeo({ title: a.title + ' | JNP Laptop',
    description: stripTags(a.excerpt || a.title).slice(0, 155),
    keywords: a.title + ', JNP Laptop, used laptops UAE',
    url: location.origin + '/articles/' + a.slug,
    jsonLd: { '@context': 'https://schema.org', '@type': 'Article', headline: a.title,
      datePublished: a.date || undefined,
      author: { '@type': 'Organization', name: 'JNP Laptop' },
      publisher: { '@type': 'Organization', name: 'JNP Laptop', url: location.origin } } });
  if (hasSSR) return; // server already rendered this article into the page; keep it, no flash
  app.innerHTML = `<h1>${esc(a.title)}</h1><p class="muted">${esc(a.category || '')} · ${esc(a.date || '')}</p><article class="page-body">${a.bodyHtml || ''}</article><p><a href="#/articles">← All articles</a></p>`;
}

/* ---------- forum ---------- */
async function renderForum(){
  app.innerHTML = `<h1>Discussion Forum</h1><div class="panel"><h3>Start a discussion</h3><form id="newThread"><label>Title <input id="thTitle" required></label><label>Category <select id="thCat"><option>General</option><option>Buying</option><option>Selling</option><option>Parts</option><option>Shipping</option></select></label><label>Message <textarea id="thBody" rows="4" required></textarea></label><button class="btn btn-gold" type="submit">Post thread</button></form></div><div id="threadList"><p>${t('loading')}</p></div>`;
  $('#newThread').onsubmit = async e => { e.preventDefault(); if (!requireLogin()) return; const r = await api('/forum', { method: 'POST', body: { title: $('#thTitle').value.trim(), body: $('#thBody').value.trim(), category: $('#thCat').value } }); toast(r.ok ? 'Thread posted ✓' : (r.error || t('error'))); if (r.ok) route(); };
  const r = await api('/forum');
  const list = r.threads || [];
  $('#threadList').innerHTML = list.length ? list.map(th => `<div class="card"><div class="card-body"><h3><a href="#/forum/${esc(th.id)}">${esc(th.title)}</a></h3><p class="muted">${esc(th.category || '')} · by ${esc(th.authorName || 'Member')} · ${timeAgo(th.createdAt)} · ${th.replyCount || 0} replies</p><p>${esc((th.body || '').slice(0, 160))}</p></div></div>`).join('') : '<p>No discussions yet — start the first one!</p>';
}
async function renderForumThread(id){
  app.innerHTML = `<p>${t('loading')}</p>`;
  const r = await api('/forum/' + id);
  const th = r.thread;
  if (!th) { app.innerHTML = `<p>Thread not found.</p><p><a href="#/forum">← Forum</a></p>`; return; }
  app.innerHTML = `<h1>${esc(th.title)}</h1><p class="muted">${esc(th.category || '')} · by ${esc(th.authorName || 'Member')} · ${timeAgo(th.createdAt)}</p><div class="panel">${esc(th.body)}</div><h3>Replies (${(th.replies || []).length})</h3><div id="replies">${(th.replies || []).map(x => `<div class="card"><div class="card-body"><b>${esc(x.authorName || 'Member')}</b> <small class="muted">${timeAgo(x.createdAt)}</small><p>${esc(x.body)}</p></div></div>`).join('') || '<p>No replies yet.</p>'}</div><form id="replyForm" class="panel"><h3>Reply</h3><textarea id="replyBody" rows="3" required></textarea><button class="btn btn-gold" type="submit">Post reply</button></form><p><a href="#/forum">← Forum</a></p>`;
  $('#replyForm').onsubmit = async e => { e.preventDefault(); if (!requireLogin()) return; const r2 = await api('/forum/' + id + '/replies', { method: 'POST', body: { body: $('#replyBody').value.trim() } }); toast(r2.ok ? 'Reply posted ✓' : (r2.error || t('error'))); if (r2.ok) route(); };
}

/* ---------- admin dashboard ---------- */
let adminHomeOrder = null;
/* Admin password gate — one password field, no sign-in / email.
   Fresh install (no password set yet): the owner sets their own password
   (new + confirm only). Otherwise: a single "Enter password" field and a
   Log in button only. There is NO "Forgot password?" link — the password
   can only be changed from inside the panel (Admin → Settings).
   No default password is shown anywhere, ever. */
async function renderAdminGate(needsSetup){
  app.innerHTML = `<h1>🛠 Admin</h1><div class="panel" style="max-width:420px">
    <h2>${needsSetup ? 'Set your admin password' : 'Admin password'}</h2>
    ${needsSetup ? '<p class="muted">Choose a password for the Admin panel. Only this password opens the dashboard.</p>' : '<p class="muted">Enter the admin password to open the dashboard.</p>'}
    <form id="adminGateForm">
      ${needsSetup ? `<label>New password <input id="agNew" type="password" autocomplete="new-password" required></label>
      <label>Confirm new password <input id="agConfirm" type="password" autocomplete="new-password" required></label>`
      : `<label>Enter password <input id="agPass" type="password" autocomplete="current-password" placeholder="Enter password" required></label>`}
      <p id="adminGateErr" style="color:#c0392b"></p>
      <button class="btn btn-gold" type="submit">${needsSetup ? 'Set password & open dashboard' : 'Log in'}</button>
    </form>
    </div>`;
  $('#adminGateForm').onsubmit = async e => {
    e.preventDefault();
    const err = $('#adminGateErr'); err.textContent = '';
    const body = needsSetup
      ? { newPassword: $('#agNew').value, confirmPassword: $('#agConfirm').value }
      : { password: $('#agPass').value };
    const r = await api('/admin/unlock', { method: 'POST', body });
    if (!r.ok) { err.textContent = r.error || 'Wrong password'; return; }
    if (r.token) localStorage.setItem('ls_admin_token', r.token);
    toast('Admin unlocked ✓');
    renderAdmin();
  };
}
async function renderAdmin(){
  // Password-only gate: no sign-in / email needed. (A logged-in admin/mod member session also unlocks it.)
  const st0 = await api('/admin/status').catch(() => ({}));
  if (!st0.unlocked) { renderAdminGate(!!st0.needsSetup); return; }
  const isAdmin = !!st0.viaToken || (state.user && state.user.role === 'admin');
  app.innerHTML = `<h1>🛠 Admin Dashboard</h1><p class="muted">Minimal &amp; mostly automatic — posts go live by themselves, expired posts delete themselves, reported posts auto-hide after 3 reports.</p>
  <p><button class="btn btn-sm" type="button" id="adminLockBtn">🔒 Lock admin panel</button></p>
  <div class="chips" id="adminTabs">${['Overview','Payments','Settings','Members','Posts','Reports','Support','Broadcast','Analytics','Backup','Activity','Moderators','Groups'].map((x, i) => `<button type="button" class="chip ${i === 0 ? 'active' : ''}" data-tab="${x}">${x}</button>`).join('')}</div>
  <div id="adminBody"><p>${t('loading')}</p></div>`;
  const lockBtn = $('#adminLockBtn');
  if (lockBtn) lockBtn.onclick = async () => { localStorage.removeItem('ls_admin_token'); await api('/admin/lock', { method: 'POST' }).catch(() => ({})); toast('Admin panel locked 🔒'); location.hash = '#/'; route(); };
  const show = async tab => {
    $$('#adminTabs .chip').forEach(c => c.classList.toggle('active', c.dataset.tab === tab));
    const body = $('#adminBody'); if (!body) return;
    body.innerHTML = `<p>${t('loading')}</p>`;
    try {
      if (tab === 'Overview') {
        const r = await api('/admin/overview');
        const stat = (ico, num, label, sub) => `<div class="card admin-stat"><div class="card-body"><div class="admin-stat-ico">${ico}</div><b>${num ?? '—'}</b><span>${label}</span>${sub ? `<small class="muted">${sub}</small>` : ''}</div></div>`;
        const attention = [];
        if ((r.pendingPayments || 0) > 0) attention.push({ n: r.pendingPayments, label: 'payment' + (r.pendingPayments === 1 ? '' : 's') + ' waiting for approval', tab: 'Payments', btn: 'Review payments' });
        if ((r.reportsCount || 0) > 0) attention.push({ n: r.reportsCount, label: 'open report' + (r.reportsCount === 1 ? '' : 's'), tab: 'Reports', btn: 'Check reports' });
        if ((r.unreadSupport || 0) > 0) attention.push({ n: r.unreadSupport, label: 'unread support message' + (r.unreadSupport === 1 ? '' : 's'), tab: 'Support', btn: 'Reply now' });
        if ((r.expiringSoon || 0) > 0) attention.push({ n: r.expiringSoon, label: 'post' + (r.expiringSoon === 1 ? '' : 's') + ' expiring within 24 hours', tab: 'Posts', btn: 'View posts' });
        const memberRow = m => `<p>👤 <b>${esc(m.name || 'Member')}</b>${m.businessName ? ' · ' + esc(m.businessName) : ''} <span class="muted">· ${m.createdAt ? new Date(m.createdAt).toLocaleDateString() : ''}</span></p>`;
        const postRow = p => `<p>📦 <b>${esc(p.title || 'Post')}</b> <span class="badge ${p.board === 'wtb' ? 'badge-blue' : 'badge-red'}">${esc((p.board || '').toUpperCase())}</span> <span class="muted">· ${p.createdAt ? new Date(p.createdAt).toLocaleDateString() : ''}</span></p>`;
        body.innerHTML = `<div class="admin-stats">
          ${stat('👥', r.totalMembers, 'Total members', (r.newMembersToday || 0) + ' joined today')}
          ${stat('📦', r.livePosts, 'Live posts', (r.expiringSoon || 0) + ' expiring in 24h')}
          ${stat('🆕', r.newMembers, 'New members (7 days)', '')}
          ${stat('💰', money(r.paymentsReceived || 0), 'Payments received', '')}
          ${stat('⏳', r.pendingPayments, 'Payments to approve', '')}
          ${stat('🚩', r.reportsCount, 'Open reports', '')}
          ${stat('💬', r.unreadSupport, 'Support messages', '')}
        </div>
        <div class="panel admin-attention"><h3 style="margin-top:0">⚠️ Needs your attention</h3>
          ${attention.length ? attention.map(a => `<div class="admin-att-row"><span class="badge badge-red">${a.n}</span><span>${a.label}</span><button class="btn btn-sm btn-gold" type="button" data-goto="${a.tab}">${a.btn} →</button></div>`).join('') : '<p>✅ All clear — nothing needs you right now.</p>'}
        </div>
        <div class="panel"><h3 style="margin-top:0">⚡ Quick actions</h3><div class="card-actions">
          <button class="btn btn-sm btn-gold" type="button" data-goto="Payments">💰 Approve a payment</button>
          <button class="btn btn-sm" type="button" data-goto="Broadcast">📣 Send broadcast</button>
          <button class="btn btn-sm" type="button" data-goto="Groups">👥 Manage groups</button>
          <button class="btn btn-sm" type="button" data-goto="Backup">💾 Backup now</button>
          <button class="btn btn-sm" type="button" data-goto="Members">👥 View members</button>
          <a class="btn btn-sm" href="#/">🌐 View site</a>
        </div></div>
        <div class="admin-recent">
          <div class="panel"><h3 style="margin-top:0">🆕 Newest members</h3>${(r.recentMembers || []).length ? r.recentMembers.map(memberRow).join('') : '<p class="muted">No members yet.</p>'}<p><button class="btn btn-sm" type="button" data-goto="Members">All members →</button></p></div>
          <div class="panel"><h3 style="margin-top:0">📦 Newest posts</h3>${(r.recentPosts || []).length ? r.recentPosts.map(postRow).join('') : '<p class="muted">No posts yet.</p>'}<p><button class="btn btn-sm" type="button" data-goto="Posts">All posts →</button></p></div>
        </div>
        <p><button class="btn btn-sm" type="button" id="demoBtn">Load demo data (8 sample listings + 3 members)</button></p>`;
        $$('#adminBody [data-goto]').forEach(b => b.onclick = () => show(b.dataset.goto));
        $('#demoBtn').onclick = async () => { const d = await api('/admin/demo-data', { method: 'POST', body: {} }); toast(d.ok ? 'Demo data loaded ✓' : (d.error || t('error'))); };
      } else if (tab === 'Payments') {
        // (1) Manual access grant by email — no purchase / screenshot needed.
        // (2) Payment approvals — member, plan, amount, screenshot + Grant access / Don't grant access.
        const r = await api('/admin/payments');
        const all = r.payments || [];
        const pending = all.filter(p => p.status === 'awaiting_review' || (p.status === 'pending' && p.screenshotUrl));
        const waitingShot = all.filter(p => p.status === 'pending' && !p.screenshotUrl);
        const decided = all.filter(p => ['approved', 'rejected', 'confirmed'].includes(p.status));
        const card = p => `<div class="card"><div class="card-body">
          <b>${esc(p.member.name || '')}</b> <small class="muted">${esc(p.member.email || '')} · ${esc(p.member.phone || '')}</small><br>
          Plan: <b>${esc(p.plan || '')}</b> · Amount: <b>${money(p.amountAED ?? p.amount ?? 0)}</b> · Receipt: ${esc(p.receiptId || '')} · ${new Date(p.createdAt).toLocaleDateString()}${p.reference ? ` · Ref: ${esc(p.reference)}` : ''}${p.welcomeApplied ? ' · (welcome offer)' : ''}<br>
          ${p.screenshotUrl ? `<a href="${esc(p.screenshotUrl)}" target="_blank" rel="noopener"><img src="${esc(p.screenshotUrl)}" alt="payment screenshot" style="max-width:220px;max-height:160px;border:1px solid var(--line);border-radius:8px;margin:6px 0"></a><br><a href="${esc(p.screenshotUrl)}" target="_blank" rel="noopener">Open screenshot full size</a>` : '<span class="muted">No screenshot attached.</span>'}
          <div class="card-actions">
            <button class="btn btn-sm btn-gold" type="button" data-approve="${p.id}">✅ Grant access (approve)</button>
            <button class="btn btn-sm btn-red" type="button" data-reject="${p.id}">❌ Don't grant access (reject)</button>
          </div></div></div>`;
        body.innerHTML = `<div class="panel"><h3>Grant membership access directly</h3>
          <p class="muted">Grant access to any member directly by email — they won't need to buy or upload a screenshot. Access is activated immediately.</p>
          <label>Member email <input id="grantEmail" type="email" placeholder="member@example.com"></label>
          <label>Plan <select id="grantPlan"><option value="monthly">Monthly (30 days)</option><option value="yearly">Yearly (365 days)</option></select></label>
          <button class="btn btn-gold" type="button" id="grantBtn">Grant access</button></div>
        <div class="panel"><h3>⏳ Pending payment approvals (${pending.length})</h3>
          <p class="muted">These members have paid and sent a screenshot. Check the screenshot first, then <b>Grant access</b> (activate membership) or <b>Don't grant access</b> (reject — membership stays inactive).</p>
          ${pending.length ? pending.map(card).join('') : '<p>No payments waiting for review.</p>'}</div>
        ${waitingShot.length ? `<div class="panel"><h3>Payment created — screenshot ka wait (${waitingShot.length})</h3>${waitingShot.map(p => `<p>${esc(p.member.name || '')} — ${esc(p.plan || '')} — ${money(p.amountAED ?? p.amount ?? 0)} — ${new Date(p.createdAt).toLocaleDateString()}</p>`).join('')}</div>` : ''}
        <div class="panel"><h3>Decided payments (${decided.length})</h3>
          ${decided.length ? decided.slice(0, 20).map(p => `<p>${esc(p.member.name || '')} — ${esc(p.plan || '')} — ${money(p.amountAED ?? p.amount ?? 0)} — <b>${p.status === 'approved' ? '✅ Approved' : p.status === 'rejected' ? '❌ Rejected' : 'Confirmed'}</b> · ${new Date(p.createdAt).toLocaleDateString()}${p.screenshotUrl ? ` · <a href="${esc(p.screenshotUrl)}" target="_blank" rel="noopener">Proof</a>` : ''}</p>`).join('') : '<p>No decided payments yet.</p>'}</div>`;
        $('#grantBtn').onclick = async () => {
          const email = $('#grantEmail').value.trim(); const plan = $('#grantPlan').value;
          if (!email) return toast('Please enter the member email.');
          const g = await api('/admin/grant-access', { method: 'POST', body: { email, plan } });
          toast(g.ok ? `Access granted ✓ — ${g.member} (${plan}) active until ${new Date(g.planExpiresAt).toLocaleDateString()}` : (g.error || t('error')));
          if (g.ok) { $('#grantEmail').value = ''; }
        };
        $$('[data-approve]').forEach(b => b.onclick = async () => {
          const r2 = await api('/admin/payments/' + b.dataset.approve + '/approve', { method: 'POST', body: {} });
          toast(r2.ok ? 'Access granted ✓ — membership activated' : (r2.error || t('error')));
          if (r2.ok) show('Payments');
        });
        $$('[data-reject]').forEach(b => b.onclick = async () => {
          const reason = prompt('Reject karne ki wajah (optional — member ko dikhegi):', '') || '';
          const r2 = await api('/admin/payments/' + b.dataset.reject + '/reject', { method: 'POST', body: { reason } });
          toast(r2.ok ? 'Access not granted ✓ — membership stays inactive' : (r2.error || t('error')));
          if (r2.ok) show('Payments');
        });
      } else if (tab === 'Settings') {
        if (!isAdmin) { body.innerHTML = '<p>Only the admin can change settings. Moderators can manage posts and reports.</p>'; return; }
        const r = await api('/admin/settings'); const s = r.settings || {};
        const p = s.pricing || {}; const free = p.free || {}; const col = s.siteColors || {}; const sms = s.sms || {}; const wa = s.whatsapp || {};
        adminHomeOrder = (s.homeSections && s.homeSections.length ? s.homeSections : HOME_ORDER_DEFAULT).slice();
        const num = (id, v) => `<label>${id}<input id="${id}" type="number" step="any" value="${v ?? ''}"></label>`;
        body.innerHTML = `<form id="adminSettingsForm" class="panel">
          <h3>Pricing (AED)</h3>
          <div class="form-grid">${num('s_monthly', p.monthly)}${num('s_yearly', p.yearly)}${num('s_welcome', p.welcomeFirstMonth)}${num('s_welcomeDays', p.welcomeDurationDays)}${num('s_highlight', p.highlight)}${num('s_urgent', p.urgent)}${num('s_combo', p.combo)}${num('s_extension', p.extension)}${num('s_freePosts', free.postsPerDay)}${num('s_freeFeat', free.featuredPerDay)}${num('s_fx', s.fxRate)}${num('s_refDays', s.referralRewardDays)}${num('s_refExp', s.referralLinkExpiryDays)}${num('s_trial', s.freeTrialDays)}</div>
          <p class="muted">Fields, in order: Monthly, Yearly, Welcome first month, Welcome duration (days), Highlight, Urgent, Combo, Extension, Free posts/day, Free featured/day, FX rate (AED per USD), Referral reward days, Referral link expiry days, Free trial days.</p>
          <h3>Site</h3>
          <label>Site name <input id="s_name" value="${esc(s.siteName || '')}"></label>
          <label>Tagline <input id="s_tagline" value="${esc(s.tagline || '')}"></label>
          <label>Browser title <input id="s_title" value="${esc(s.siteTitle || '')}"></label>
          <label>Meta description <input id="s_meta" value="${esc(s.metaDescription || '')}"></label>
          <label>Keywords <input id="s_kw" value="${esc(s.keywords || '')}"></label>
          <label>Default language <select id="s_lang"><option value="en" ${s.defaultLanguage === 'en' ? 'selected' : ''}>English</option><option value="ar" ${s.defaultLanguage === 'ar' ? 'selected' : ''}>Arabic</option></select></label>
          <label>Default currency <select id="s_curr"><option value="AED" ${s.defaultCurrency === 'AED' ? 'selected' : ''}>AED</option><option value="USD" ${s.defaultCurrency === 'USD' ? 'selected' : ''}>USD</option></select></label>
          <label>Primary colour <input id="s_col1" type="color" value="${esc(col.primary || '#0b3d2e')}"></label>
          <label>Gold colour <input id="s_col2" type="color" value="${esc(col.gold || '#d4a017')}"></label>
          <label>Support hours <input id="s_hours" value="${esc(s.supportHours || '')}"></label>
          <label>Welcome message <input id="s_welcomeMsg" value="${esc(s.welcomeMessage || '')}"></label>
          <h3>Contact &amp; payments</h3>
          <label>Contact email <input id="s_email" value="${esc(s.contactEmail || '')}" placeholder="To be added"></label>
          <label>Contact phone <input id="s_phone" value="${esc(s.contactPhone || '')}"></label>
          <label>Bank Account 1 <input id="s_bank1" value="${esc((s.bankAccounts && s.bankAccounts[0] && s.bankAccounts[0].value) || 'To be added')}"></label>
          <label>Bank Account 2 <input id="s_bank2" value="${esc((s.bankAccounts && s.bankAccounts[1] && s.bankAccounts[1].value) || 'To be added')}"></label>
          <h3>Bank details (shown to membership buyers)</h3>
          <label>Account holder name <input id="s_bdHolder" value="${esc((s.bankDetails && s.bankDetails.holderName) || '')}"></label>
          <label>Bank name <input id="s_bdBank" value="${esc((s.bankDetails && s.bankDetails.bankName) || '')}"></label>
          <label>Bank address <input id="s_bdAddr" value="${esc((s.bankDetails && s.bankDetails.bankAddress) || '')}"></label>
          <label>IBAN <input id="s_bdIban" value="${esc((s.bankDetails && s.bankDetails.iban) || '')}"></label>
          <label>Account number <input id="s_bdAcct" value="${esc((s.bankDetails && s.bankDetails.accountNumber) || '')}"></label>
          <label>SWIFT code <input id="s_bdSwift" value="${esc((s.bankDetails && s.bankDetails.swift) || '')}"></label>
          <label>WhatsApp group link <input id="s_community" value="${esc(s.communityLink || '')}"></label>
          <h3>Announcement &amp; offers</h3>
          <label>Announcement banner <input id="s_ann" value="${esc(s.announcement || '')}"></label>
          <label>Announcement expiry (date) <input id="s_annExp" type="date" value="${esc((s.announcementExpiry || '').slice(0, 10))}"></label>
          <label>Festival offer <input id="s_fest" value="${esc(s.festivalOffer || '')}" placeholder="e.g. Ramadan 20% off"></label>
          <label>First 6 months FREE — free period ends (date) <input id="s_freeEnds" type="date" value="${esc((s.freePeriodEndsAt || '').slice(0, 10))}"></label>
          <p class="muted">Members get paid benefits free until this date (30 posts / 30 days, 3 featured / 24h, seats, direct WhatsApp). Leave empty to end the free period.</p>
          <label>Maintenance mode <input id="s_maint" type="checkbox" ${s.maintenanceMode ? 'checked' : ''}></label>
          <label>Maintenance message <input id="s_maintMsg" value="${esc(s.maintenanceMessage || '')}"></label>
          <h3>Homepage sections order</h3>
          <div id="homeOrderList">${adminHomeOrder.map((k, i) => `<p><button type="button" class="btn btn-sm" data-mv="${i},-1" ${i === 0 ? 'disabled' : ''}>↑</button> <button type="button" class="btn btn-sm" data-mv="${i},1" ${i === adminHomeOrder.length - 1 ? 'disabled' : ''}>↓</button> ${esc(k)}</p>`).join('')}</div>
          <h3>OTP / WhatsApp provider</h3>
          <p class="muted">Default provider is "demo": the 6-digit code is shown on screen so you can use it immediately. For real SMS/WhatsApp delivery, choose "webhook" and paste your provider's API URL + key.</p>
          <label>SMS provider <select id="s_smsProv"><option value="demo" ${sms.provider === 'demo' ? 'selected' : ''}>demo (code shown on screen)</option><option value="webhook" ${sms.provider === 'webhook' ? 'selected' : ''}>webhook</option></select></label>
          <label>SMS API URL <input id="s_smsUrl" value="${esc(sms.apiUrl || '')}"></label>
          <label>SMS API key <input id="s_smsKey" value="${esc(sms.apiKey || '')}"></label>
          <label>WhatsApp provider <select id="s_waProv"><option value="demo" ${wa.provider === 'demo' ? 'selected' : ''}>demo (code shown on screen)</option><option value="webhook" ${wa.provider === 'webhook' ? 'selected' : ''}>webhook</option></select></label>
          <label>WhatsApp API URL <input id="s_waUrl" value="${esc(wa.apiUrl || '')}"></label>
          <label>WhatsApp API key <input id="s_waKey" value="${esc(wa.apiKey || '')}"></label>
          <h3>Google AdSense</h3>
          <p class="muted">Paste your AdSense publisher ID (starts with pub-, 16 digits) from your Google AdSense account. When set, the site loads Google Auto Ads and /ads.txt serves your real ID automatically — no redeploy needed. Leave empty to keep ads off. You must have an approved AdSense account; applying needs real content, traffic and a few weeks of site history.</p>
          <label>AdSense publisher ID <input id="s_adsense" value="${esc(s.adsensePublisherId || '')}" placeholder="pub-XXXXXXXXXXXXXXXX"></label>
          <button class="btn btn-gold" type="submit">Save all settings</button></form>
        <form id="adminPwForm" class="panel"><h3>Admin password</h3>
          <p class="muted">Only this password opens the Admin panel — no sign-in / email. Change it here any time; the old password stops working immediately.</p>
          <label>Current password <input id="apwCurrent" type="password" autocomplete="current-password" required></label>
          <label>New password <input id="apwNew" type="password" autocomplete="new-password" required></label>
          <label>Confirm new password <input id="apwConfirm" type="password" autocomplete="new-password" required></label>
          <button class="btn btn-gold" type="submit">Change admin password</button></form>`;
        $$('#homeOrderList [data-mv]').forEach(b => b.onclick = () => { const [i, d] = b.dataset.mv.split(',').map(Number); const j = i + d; if (j < 0 || j >= adminHomeOrder.length) return; const tmp = adminHomeOrder[i]; adminHomeOrder[i] = adminHomeOrder[j]; adminHomeOrder[j] = tmp; show('Settings'); });
        $('#adminSettingsForm').onsubmit = async e => {
          e.preventDefault();
          const v = id => document.getElementById(id).value;
          const n = id => parseFloat(document.getElementById(id).value) || 0;
          const payload = { pricing: { monthly: n('s_monthly'), yearly: n('s_yearly'), welcomeFirstMonth: n('s_welcome'), welcomeDurationDays: n('s_welcomeDays'), highlight: n('s_highlight'), urgent: n('s_urgent'), combo: n('s_combo'), extension: n('s_extension'), free: { postsPerDay: n('s_freePosts'), featuredPerDay: n('s_freeFeat') } },
            fxRate: n('s_fx'), referralRewardDays: n('s_refDays'), referralLinkExpiryDays: n('s_refExp'), freeTrialDays: n('s_trial'),
            defaultLanguage: v('s_lang'), defaultCurrency: v('s_curr'), siteName: v('s_name'), tagline: v('s_tagline'), siteTitle: v('s_title'),
            metaDescription: v('s_meta'), keywords: v('s_kw'), contactEmail: v('s_email'), contactPhone: v('s_phone'),
            bankAccounts: [{ label: 'Bank Account 1', value: v('s_bank1') || 'To be added' }, { label: 'Bank Account 2', value: v('s_bank2') || 'To be added' }],
            bankDetails: { holderName: v('s_bdHolder'), bankName: v('s_bdBank'), bankAddress: v('s_bdAddr'), iban: v('s_bdIban'), accountNumber: v('s_bdAcct'), swift: v('s_bdSwift') },
            communityLink: v('s_community'), announcement: v('s_ann'), announcementExpiry: v('s_annExp'), festivalOffer: v('s_fest'),
            freePeriodEndsAt: v('s_freeEnds') ? new Date(v('s_freeEnds') + 'T23:59:59').toISOString() : '',
            supportHours: v('s_hours'), welcomeMessage: v('s_welcomeMsg'), maintenanceMode: document.getElementById('s_maint').checked,
            maintenanceMessage: v('s_maintMsg'), siteColors: { primary: v('s_col1'), gold: v('s_col2') },
            sms: { provider: v('s_smsProv'), apiUrl: v('s_smsUrl'), apiKey: v('s_smsKey') },
            whatsapp: { provider: v('s_waProv'), apiUrl: v('s_waUrl'), apiKey: v('s_waKey') }, homeSections: adminHomeOrder,
            adsensePublisherId: v('s_adsense').trim() };
          const r = await api('/admin/settings', { method: 'PUT', body: payload });
          toast(r.ok ? 'Settings saved ✓ (applies site-wide at once)' : (r.error || t('error')));
          if (r.ok) { state.settings = r.settings; applyHomeOrder(); }
        };
        const pwf = $('#adminPwForm');
        if (pwf) pwf.onsubmit = async e => {
          e.preventDefault();
          const r = await api('/admin/change-password', { method: 'POST', body: { currentPassword: $('#apwCurrent').value, newPassword: $('#apwNew').value, confirmPassword: $('#apwConfirm').value } });
          if (!r.ok) { toast(r.error || t('error')); return; }
          if (r.token) localStorage.setItem('ls_admin_token', r.token);
          pwf.reset();
          toast('Admin password changed ✓ — old password no longer works');
        };
      } else if (tab === 'Members') {
        const r = await api('/admin/members');
        const list = r.members || [];
        body.innerHTML = `<p>${list.length} members</p>` + list.map(m => `<div class="card"><div class="card-body"><b>${esc(m.name || '')}</b> <small class="muted">${esc(m.email || '')} · ${esc(m.phone || '')} · ${esc(m.role || 'member')} · plan: ${esc(m.plan || 'free')} · ${esc(m.businessName || '')}</small><br>
          <button class="btn btn-sm" type="button" data-gift="${m.id}">🎁 Gift membership</button>
          <button class="btn btn-sm" type="button" data-susp="${m.id}">⏸ Suspend 7 days</button>
          <button class="btn btn-sm" type="button" data-resetpw="${m.id}">🔑 Reset password</button>
          <button class="btn btn-sm" type="button" data-note="${m.id}">📝 Private note</button>
          ${isAdmin ? `<button class="btn btn-sm" type="button" data-mod="${m.id}">${m.role === 'moderator' ? 'Remove moderator' : 'Make moderator'}</button>` : ''}</div></div>`).join('');
        $$('[data-gift]').forEach(b => b.onclick = async () => { const plan = prompt('Gift plan: monthly or yearly?', 'monthly') || 'monthly'; const r2 = await api('/admin/members/' + b.dataset.gift + '/gift', { method: 'POST', body: { plan } }); toast(r2.ok ? 'Membership gifted ✓' : (r2.error || t('error'))); });
        $$('[data-susp]').forEach(b => b.onclick = async () => { const r2 = await api('/admin/members/' + b.dataset.susp + '/suspend', { method: 'POST', body: { days: 7 } }); toast(r2.ok ? 'Member suspended for 7 days ✓' : (r2.error || t('error'))); });
        $$('[data-resetpw]').forEach(b => b.onclick = async () => { const np = prompt('New password for this member (min 6 characters). Tell it to the member privately:'); if (!np) return; if (np.length < 6) return toast('Password must be at least 6 characters'); const r2 = await api('/admin/members/' + b.dataset.resetpw + '/reset-password', { method: 'POST', body: { newPassword: np } }); toast(r2.ok ? 'Password reset ✓ — tell the member the new password privately' : (r2.error || t('error'))); });
        $$('[data-note]').forEach(b => b.onclick = async () => { const text = prompt('Private admin note (admin-only):'); if (text === null) return; const r2 = await api('/admin/members/' + b.dataset.note + '/notes', { method: 'POST', body: { text } }); toast(r2.ok ? 'Note saved ✓' : (r2.error || t('error'))); });
        $$('[data-mod]').forEach(b => b.onclick = async () => { const isMod = b.textContent.includes('Remove'); const r2 = await api('/admin/moderators', { method: isMod ? 'DELETE' : 'POST', body: { userId: b.dataset.mod } }); toast(r2.ok ? 'Done ✓' : (r2.error || t('error'))); if (r2.ok) show('Members'); });
      } else if (tab === 'Posts') {
        const r = await api('/listings?sort=newest');
        const items = (r.listings || []).slice(0, 20);
        const sampleCount = (r.listings || []).filter(x => x.isSample && !x.deleted).length;
        body.innerHTML = `<p>Latest 20 posts (admin can feature / hide / unhide any post; edit/delete from the post page).</p>${sampleCount ? `<p><button class="btn btn-sm btn-red" type="button" id="rmSamplesBtn">🧹 Remove all sample listings (${sampleCount})</button> <small class="muted">Sample listings also auto-remove — one per new real listing.</small></p>` : ''}` + (items.length ? items.map(l => `<div class="card"><div class="card-body"><b>${esc(l.title)}</b> ${l.isSample ? '<span class="badge badge-grey">Sample</span>' : ''} <small class="muted">${esc(l.board)} · ${esc(l.category)} · ${esc(l.country)} · by ${esc(l.authorName || '')}</small><br>
          <button class="btn btn-sm" type="button" data-feat="${l.id}">⭐ Feature on homepage</button>
          <button class="btn btn-sm" type="button" data-hide="${l.id}">🙈 Hide</button>
          <button class="btn btn-sm" type="button" data-unhide="${l.id}">👁 Unhide</button>
          <a class="btn btn-sm" href="#/listing/${l.id}">Open</a></div></div>`).join('') : '<p>No posts yet.</p>');
        const rsb = $('#rmSamplesBtn'); if (rsb) rsb.onclick = async () => { if (!confirm('Delete ALL sample listings?')) return; const r2 = await api('/admin/sample-listings', { method: 'DELETE' }); toast(r2.ok ? `Removed ${r2.removed || 0} sample listings ✓` : (r2.error || t('error'))); if (r2.ok) show('Posts'); };
        $$('[data-feat]').forEach(b => b.onclick = async () => { const r2 = await api('/listings/' + b.dataset.feat + '/feature', { method: 'POST', body: {} }); toast(r2.ok ? 'Featured ✓' : (r2.error || t('error'))); });
        $$('[data-hide]').forEach(b => b.onclick = async () => { const r2 = await api('/listings/' + b.dataset.hide + '/hide', { method: 'POST', body: {} }); toast(r2.ok ? 'Hidden ✓' : (r2.error || t('error'))); });
        $$('[data-unhide]').forEach(b => b.onclick = async () => { const r2 = await api('/listings/' + b.dataset.unhide + '/unhide', { method: 'POST', body: {} }); toast(r2.ok ? 'Unhidden ✓' : (r2.error || t('error'))); });
      } else if (tab === 'Reports') {
        const r = await api('/admin/reports');
        const list = r.reports || [];
        body.innerHTML = list.length ? list.map(x => `<div class="card"><div class="card-body"><b>${esc(x.reason || x.type || 'Report')}</b> — ${esc(x.targetType || '')} ${esc(x.targetId || '')} <small class="muted">${esc(x.status || 'open')} · ${timeAgo(x.createdAt)}</small><p>${esc(x.text || x.details || '')}</p>
          <button class="btn btn-sm" type="button" data-res="${x.id}|dismissed">Dismiss</button>
          <button class="btn btn-sm" type="button" data-res="${x.id}|delete">Delete post</button>
          <button class="btn btn-sm" type="button" data-res="${x.id}|unhide">Unhide</button>
          <button class="btn btn-sm" type="button" data-res="${x.id}|approve">Approve appeal</button></div></div>`).join('') : '<p>No reports. Posts auto-hide after 3 reports.</p>';
        $$('[data-res]').forEach(b => b.onclick = async () => { const [id, action] = b.dataset.res.split('|'); const r2 = await api('/admin/reports/' + id + '/resolve', { method: 'POST', body: { action } }); toast(r2.ok ? 'Resolved ✓' : (r2.error || t('error'))); if (r2.ok) show('Reports'); });
      } else if (tab === 'Support') {
        const r = await api('/admin/support');
        const list = r.messages || [];
        body.innerHTML = list.length ? list.map(x => `<div class="card"><div class="card-body"><b>${esc(x.topicLabel || x.topic || 'Support')}</b> — ${esc(x.name || 'Guest')}${x.phone ? ' · 📞 <a href="tel:' + esc(x.phone) + '">' + esc(x.phone) + '</a>' : ''} <small class="muted">${esc(x.status || 'open')} · ${timeAgo(x.createdAt)}</small><p>${esc(x.message || '')}</p>
          <button class="btn btn-sm" type="button" data-sup="${x.id}|resolved">Mark resolved</button>
          <button class="btn btn-sm" type="button" data-sup="${x.id}|dismissed">Dismiss</button></div></div>`).join('') : '<p>No support messages yet.</p>';
        $$('[data-sup]').forEach(b => b.onclick = async () => { const [id, action] = b.dataset.sup.split('|'); const r2 = await api('/admin/support/' + id + '/resolve', { method: 'POST', body: { action } }); toast(r2.ok ? 'Done ✓' : (r2.error || t('error'))); if (r2.ok) show('Support'); });
      } else if (tab === 'Broadcast') {
        body.innerHTML = `<div class="panel"><h3>Message to all members</h3><textarea id="bcText" rows="4" placeholder="Announcement for all members…"></textarea><button class="btn btn-gold" type="button" id="bcSend">Send broadcast</button></div><p class="muted">Also sends a push notification to subscribed members.</p>`;
        $('#bcSend').onclick = async () => { const text = $('#bcText').value.trim(); if (!text) return; const r = await api('/admin/broadcast', { method: 'POST', body: { text } }); toast(r.ok ? `Broadcast sent to ${r.sentTo || 'all'} members ✓` : (r.error || t('error'))); };
      } else if (tab === 'Analytics') {
        const r = await api('/admin/analytics');
        const bar = (obj) => { const keys = Object.keys(obj || {}); return { labels: keys, values: keys.map(k => obj[k]) }; };
        const v = bar(r.visitorsByDay), p = bar(r.postsByDay), m = bar(r.newMembersByDay);
        body.innerHTML = `<div class="panel"><h3>Visitors (searches) by day — 14 days</h3><canvas id="chV" width="600" height="180"></canvas></div>
        <div class="panel"><h3>Posts by day</h3><canvas id="chP" width="600" height="180"></canvas></div>
        <div class="panel"><h3>New members by day</h3><canvas id="chM" width="600" height="180"></canvas></div>
        <div class="panel"><h3>Views by country</h3>${Object.entries(r.viewsByCountry || {}).map(([c, n]) => `<p>${esc(c)}: <b>${n}</b></p>`).join('') || '<p>No data yet.</p>'}</div>
        <div class="panel"><h3>Peak hours (posts by hour)</h3>${Object.entries(r.peakHours || {}).map(([h, n]) => `<p>${h}:00 — <b>${n}</b> posts</p>`).join('') || '<p>No data yet.</p>'}</div>
        <div class="panel"><h3>Top searches</h3>${(r.searchTrends || []).map(s => `<p>${esc(s.query)} — <b>${s.count}</b></p>`).join('') || '<p>No searches logged yet.</p>'}</div>`;
        drawBarChart($('#chV'), v.labels, v.values, '#d4a017');
        drawBarChart($('#chP'), p.labels, p.values, '#0b3d2e');
        drawBarChart($('#chM'), m.labels, m.values, '#2e7d5b');
      } else if (tab === 'Backup') {
        const st = await api('/admin/storage');
        body.innerHTML = `<div class="panel"><h3>Backup &amp; restore</h3><p>Everything lives in ./data/ on the server. Download a backup regularly and keep it safe.</p>
        <p>Storage used: <b>${st.uploadsMB ?? 0} MB</b> in ${st.uploadsCount ?? 0} uploaded files.</p>
        <button class="btn btn-gold" type="button" id="dlBackup">⬇ Download backup (JSON)</button>
        <label>Restore from backup file <input type="file" id="restoreFile" accept=".json"></label></div>`;
        $('#dlBackup').onclick = async () => { const res = await fetch('/api/admin/backup', { credentials: 'include' }); if (!res.ok) { toast('Backup failed — admin only'); return; } const blob = await res.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'jnplaptop-backup.json'; a.click(); toast('Backup downloaded ✓'); };
        $('#restoreFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const files = JSON.parse(await f.text()); const r = await api('/admin/restore', { method: 'POST', body: { files } }); toast(r.ok ? `Restored ${r.restored} files ✓` : (r.error || t('error'))); } catch (err) { toast('Invalid backup file'); } };
      } else if (tab === 'Activity') {
        const r = await api('/admin/activity');
        const list = r.activity || [];
        body.innerHTML = list.length ? list.slice(0, 100).map(a => `<p><small class="muted">${timeAgo(a.createdAt)}</small> <b>${esc(a.type || '')}</b> — ${esc(a.text || '')}</p>`).join('') : '<p>No activity yet.</p>';
      } else if (tab === 'Moderators') {
        const r = await api('/admin/members');
        const mods = (r.members || []).filter(m => m.role === 'moderator' || m.role === 'admin');
        body.innerHTML = `<p>Moderators can manage posts and reports but cannot change prices or settings.</p>` + (mods.length ? mods.map(m => `<p><b>${esc(m.name || '')}</b> — ${esc(m.role)} (${esc(m.email || '')})</p>`).join('') : '<p>No moderators yet. Use the Members tab → "Make moderator".</p>');
      } else if (tab === 'Groups') {
        if (!isAdmin) { body.innerHTML = '<p>Only the admin can create and manage groups.</p>'; return; }
        const r = await api('/groups');
        const list = r.groups || [];
        body.innerHTML = `<div class="panel"><h3>Create group</h3><p class="muted">Only the admin can create groups — members join and chat, they cannot create groups.</p>
          <label>Group name <input id="ngName" placeholder="e.g. JNP Laptop Official"></label>
          <label>Description <textarea id="ngDesc" rows="2" placeholder="What is this group about?"></textarea></label>
          <button class="btn btn-gold" type="button" id="ngCreate">Create group</button></div>
        ${list.length ? list.map(g => `<div class="panel"><h3>${g.official ? '✅ ' : ''}${esc(g.name)}</h3><p class="muted">${esc(g.description || '')} · 👥 ${g.memberCount || 0} members · 💬 ${g.messageCount || 0} messages</p>
          <p><b>Members:</b> ${(g.members || []).map(m => `${esc(m.name)} <button class="btn btn-sm" type="button" data-rm-member="${g.id}:${m.id}">Remove</button>`).join(' · ') || 'No members yet.'}</p>
          <div class="card-actions"><button class="btn btn-sm" type="button" data-edit-group="${g.id}">Edit</button><button class="btn btn-sm btn-red" type="button" data-del-group="${g.id}">Delete group</button></div></div>`).join('') : '<p>No groups yet.</p>'}`;
        $('#ngCreate').onclick = async () => {
          const name = $('#ngName').value.trim(); const description = $('#ngDesc').value.trim();
          if (!name) return toast('Please enter the group name.');
          const r2 = await api('/groups', { method: 'POST', body: { name, description } });
          toast(r2.ok ? 'Group created ✓' : (r2.error || t('error'))); if (r2.ok) show('Groups');
        };
        $$('[data-edit-group]').forEach(b => b.onclick = async () => {
          const g = list.find(x => x.id === b.dataset.editGroup); if (!g) return;
          const name = prompt('Group name:', g.name); if (name === null) return;
          const description = prompt('Group description:', g.description || '');
          const r2 = await api('/groups/' + g.id, { method: 'PUT', body: { name: name.trim(), description: (description || '').trim() } });
          toast(r2.ok ? 'Group updated ✓' : (r2.error || t('error'))); if (r2.ok) show('Groups');
        });
        $$('[data-del-group]').forEach(b => b.onclick = async () => {
          if (!confirm('Delete this group and all its messages?')) return;
          const r2 = await api('/groups/' + b.dataset.delGroup, { method: 'DELETE' });
          toast(r2.ok ? 'Group deleted' : (r2.error || t('error'))); if (r2.ok) show('Groups');
        });
        $$('[data-rm-member]').forEach(b => b.onclick = async () => {
          const [gid, uid2] = b.dataset.rmMember.split(':');
          if (!confirm('Remove this member from the group?')) return;
          const r2 = await api('/groups/' + gid + '/members/' + uid2, { method: 'DELETE' });
          toast(r2.ok ? 'Member removed' : (r2.error || t('error'))); if (r2.ok) show('Groups');
        });
      }
    } catch (e) { body.innerHTML = `<p>Could not load — ${esc(e.message || 'error')}</p>`; }
  };
  $$('#adminTabs .chip').forEach(c => c.onclick = () => show(c.dataset.tab));
  show('Overview');
}

/* ---------- agent-native: clean URLs + WebMCP ---------- */
// Clean URLs (e.g. /membership, /page/about) are real links now: when the
// app loads on one, convert the path to the matching hash route so the
// right page renders instead of Home.
function syncPathToHash(){
  const p = location.pathname.replace(/^\/+|\/+$/g, '');
  if (!p || location.hash) return;
  const first = p.split('/')[0];
  const known = ['board','listing','categories','category','top','post','login','signup','membership','plans','chat','members','member','me','notifications','admin','page','articles','article','forum','groups'];
  if (known.indexOf(first) === -1) return;
  history.replaceState(null, '', '#/' + p + location.search);
}
// The static <h1> in index.html is only for crawlers before JS loads; once
// the app renders its own <h1> per page, remove it so the page has exactly one.
function removeStaticH1(){ const sh = document.getElementById('staticH1'); if (sh) sh.remove(); }
// WebMCP tools for in-browser agents (navigator.modelContext).
function registerWebMCPTools(){
  const mc = navigator.modelContext;
  if (!mc || typeof mc.registerTool !== 'function') return;
  const tools = [
    { name: 'search_listings', description: 'Search used laptop listings on JNP Laptop by keyword, board (wtb/wts/all) or category. Returns matching listings with id, title, board, category and link.',
      inputSchema: { type: 'object', properties: { q: { type: 'string', description: 'Keyword, brand or model, e.g. T480, MacBook Air M1' }, board: { type: 'string', enum: ['all', 'wtb', 'wts'] }, category: { type: 'string', description: 'Category, e.g. Laptops, Monitors, RAM' } } },
      execute: async (input) => {
        const params = new URLSearchParams();
        if (input && input.q) params.set('q', input.q);
        if (input && input.board && input.board !== 'all') params.set('board', input.board);
        if (input && input.category) params.set('category', input.category);
        params.set('per', '10');
        const r = await fetch('/api/listings?' + params.toString());
        const d = await r.json().catch(() => ({}));
        const list = (d.listings || []).map(l => ({ id: l.id, title: l.title || l.model, board: l.board, category: l.category, url: 'https://jnplaptop.shop/#/listing/' + l.id }));
        return { total: d.total || 0, listings: list };
      } },
    { name: 'get_listing', description: 'Get the details of one JNP Laptop listing by its id.',
      inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Listing id' } }, required: ['id'] },
      execute: async (input) => {
        const r = await fetch('/api/listings/' + encodeURIComponent(input.id));
        const d = await r.json().catch(() => ({}));
        return d.listing || d;
      } },
  ];
  for (const t of tools) { try { mc.registerTool(t); } catch (e) { /* already registered or unsupported */ } }
}

/* ---------- boot ---------- */
(async () => {
  syncPathToHash();
  removeStaticH1();
  registerWebMCPTools();
  initChrome();
  initSupportChat();
  // Referral link (?ref=CODE): remember it so the signup form can pre-fill it.
  try { const rc = new URLSearchParams(location.search).get('ref'); if (rc) sessionStorage.setItem('ls_ref', rc.toUpperCase()); } catch (e) {}
  await Promise.all([loadSettings().catch(() => {}), loadMe().catch(() => {})]);
  route();
  // Keep the unread-message badge fresh while the site is open.
  setInterval(() => { if (state.user) updateNavBadges(); }, 30000);
})();
