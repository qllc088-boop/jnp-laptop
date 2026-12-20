/* Hani — JNP Laptop Hub marketplace assistant (hani-widget-jnp.js)
 * FULLY SELF-CONTAINED: koi backend nahi chahiye.
 * Marketplace knowledge isi file mein hai, jawab browser mein hi banta hai.
 * MARKETPLACE RULES (kabhi na todna):
 *  - Is site par koi price nahi dikhayi jati — Hani kabhi kisi laptop ki
 *    price NA bataye, NA andaza lagaye. Hamesha: listing par "Ask for price"
 *    dabayein aur seller se in-site Messenger par poochhein.
 *  - Kisi seller ka phone number kabhi na dein. Buyers seller se sirf
 *    in-site Messenger / "Ask for price" / "Chat" button se rabta karte hain.
 *  - JNP ka apna public number (footer/contact) dena theek hai:
 *    +1 (272) 438-9542 / info@jnplaptop.shop
 *  - Chat/Messenger sab logged-in users ke liye FREE hai.
 *  - Kabhi maafi wala jawab na dein — har sawal ka madadgar jawab dein.
 * Agar smart (Ollama) mode chahiye to server.py chalao aur page mein
 *   window.HANI_API_URL = "https://tumhara-server/chat";
 * set karo — phir widget pehle backend try karega, warna local jawab dega.
 */
(function () {
  "use strict";

  /* ---- Languages: visitor jis zaban mein likhe, Hani usi mein jawab de ---- */
  var LANG_LOCALE = { "roman-ur": "ur-PK", "ur": "ur-PK", "en": "en-US", "hi": "hi-IN", "ar": "ar-SA", "pa": "pa-IN" };
  function detectLang(text) {
    var t = (text || "").trim();
    if (!t) return "roman-ur";
    if (/[\u0900-\u097F]/.test(t)) return "hi";
    if (/[\u0A00-\u0A7F]/.test(t)) return "pa";
    if (/[\u0600-\u06FF]/.test(t)) return /[\u0679\u0688\u0691\u06BA\u06D2\u06BE\u06CC\u06C1]/.test(t) ? "ur" : "ar";
    var words = t.toLowerCase().match(/[a-z]+/g) || [];
    var roman = ["kya","hai","mujhe","mera","meri","tumhara","kaise","karo","batao","yaad","kitna","kahan","nahi","salam","kholo","bolo","hain","chahiye","bechna","kharidna","batao"];
    for (var i = 0; i < words.length; i++) if (roman.indexOf(words[i]) !== -1) return "roman-ur";
    return "en";
  }
  function speak(text) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      var lang = detectLang(text);
      var u = new SpeechSynthesisUtterance(text);
      u.lang = LANG_LOCALE[lang] || "ur-PK";
      u.rate = 0.95;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }

  var SHOP = {
    name: "JNP Laptop Hub",
    url: "https://jnplaptop.shop",
    email: "info@jnplaptop.shop",
    phone: "+1 (272) 438-9542",
    hours: "11 AM – 11 PM, Friday closed",
    address: "Emaar Square, Building 6, Dubai, UAE",
    brands: ["Dell", "HP", "Lenovo", "Apple MacBook", "Asus", "Acer"],
    categories: ["Laptops", "LCD screens", "Batteries", "Parts & Accessories"],
    boards: ["WTS — Want To Sell", "WTB — Want To Buy"]
  };

  var GREETING = {
    "roman-ur": "Assalam-o-Alaikum! Main Hani hoon — JNP Laptop Hub ki assistant. Laptop khareedna, bechna, seller se chat, login ya timing — jo poochhna ho poochhein!",
    "en": "Hello! I'm Hani — JNP Laptop Hub's assistant. Ask me about buying or selling a laptop, chatting with a seller, login, timings or buying guides!",
    "ar": "السلام عليكم! أنا هاني — مساعدة JNP Laptop Hub. اسألني عن شراء أو بيع لابتوب، أو مراسلة البائع، أو تسجيل الدخول، أو أوقات العمل، أو أدلة الشراء!"
  };

  /* Har sawal ka madadgar jawab — koi sawal khali nahi jata. */
  var HELPFUL = {
    "roman-ur": "Main aapki madad kar sakti hoon — laptop khareedna, bechna (Post an Ad), seller se in-site chat, login, timing, ya buying guides. Aap kya karna chahte hain? Contact: info@jnplaptop.shop / +1 (272) 438-9542 (11 AM – 11 PM, Friday closed).",
    "en": "I can help you — buying a laptop, selling (Post an Ad), chatting with a seller in-site, login, timings, or buying guides. What would you like to do? Contact: info@jnplaptop.shop / +1 (272) 438-9542 (11 AM – 11 PM, Friday closed).",
    "ar": "أستطيع مساعدتك — شراء لابتوب، أو بيع (انشر إعلانًا)، أو مراسلة بائع داخل الموقع، أو تسجيل الدخول، أو أوقات العمل، أو أدلة الشراء. ماذا تريد أن تفعل؟ للتواصل: info@jnplaptop.shop / +1 (272) 438-9542 (11 صباحًا – 11 مساءً، الجمعة مغلق)."
  };

  var PRICE_ANSWER = {
    "roman-ur": "JNP Laptop par kisi listing ki price nahi dikhayi jati. Price jaanne ke liye listing khol kar 'Ask for price' dabayein aur seller se in-site Messenger par poochhein. Chat ke liye login zaroori hai (phone ya email se, free).",
    "en": "JNP Laptop never shows a price on any listing. To know the price, open the listing, tap 'Ask for price' and ask the seller in the in-site Messenger. You need to log in to chat (free, with phone or email).",
    "ar": "لا يعرض JNP Laptop أي سعر على الإعلانات. لمعرفة السعر افتح الإعلان واضغط 'Ask for price' واسأل البائع في المراسلة داخل الموقع. تحتاج إلى تسجيل الدخول للمراسلة (مجاني، بالهاتف أو البريد الإلكتروني)."
  };

  var SELLER_PHONE_ANSWER = {
    "roman-ur": "Seller ka phone number site par nahi dikhaya jata. Seller se rabte ke liye listing par 'Ask for price' ya 'Chat' dabayein — in-site Messenger se baat hogi. Chat sab logged-in users ke liye FREE hai. JNP se rabte ke liye: info@jnplaptop.shop / +1 (272) 438-9542.",
    "en": "Sellers' phone numbers are never shown on this site. To contact a seller, tap 'Ask for price' or 'Chat' on their listing — you talk in the in-site Messenger. Chat is FREE for all logged-in users. For JNP itself: info@jnplaptop.shop / +1 (272) 438-9542.",
    "ar": "لا تُعرض أرقام هواتف البائعين على هذا الموقع أبدًا. للتواصل مع بائع اضغط 'Ask for price' أو 'Chat' على إعلانه — وتتحدث معه في المراسلة داخل الموقع. المراسلة مجانية لجميع المستخدمين المسجلين. للتواصل مع JNP: info@jnplaptop.shop / +1 (272) 438-9542."
  };

  function haniAnswer(text) {
    var t = (text || "").toLowerCase();
    var lang = detectLang(text);
    if (lang !== "roman-ur" && lang !== "en" && lang !== "ar") lang = "roman-ur";
    function pick(map) { return map[lang] || map["roman-ur"]; }

    /* 1) Price — kabhi price na batana, hamesha "Ask for price" ka rasta. */
    if (/price|kimat|rate|kitne|kitna|how much|kamat|qimat|سعر|ثمن/.test(t)) return pick(PRICE_ANSWER);

    /* 2) Seller ka number — kabhi na dena; JNP ka apna public number theek hai. */
    if (/seller.*(number|phone|no\.?|num|contact)|seller.*no|seller.*phone|phone.*seller|number.*seller|whatsapp.*seller|seller.*whatsapp|بائع.*(رقم|هاتف)/.test(t)) return pick(SELLER_PHONE_ANSWER);
    if (/owner.*(number|phone)|malik.*(number|phone)|owner number|shop.*number|jnp.*number|contact number|phone number|number do|number chahiye|number batao|رقم.*المالك|رقم الهاتف/.test(t))
      return "JNP Laptop Hub — Phone: " + SHOP.phone + " | Email: " + SHOP.email + " | Hours: " + SHOP.hours + " | Address: " + SHOP.address + ". Seller ka number site par nahi dikhaya jata — seller se in-site chat se rabta karein.";

    /* 3) Seller se chat / Messenger. */
    if (/chat|message|messenger|baat|talk.*seller|seller se|مراسلة|محادثة/.test(t))
      return "Seller se chat: listing par 'Ask for price' ya 'Chat' dabayein — in-site Messenger khul jayega. Chat sab logged-in users ke liye FREE hai, koi membership nahi chahiye. Header mein Messenger se apni chats dekhein. Seller ka phone number nahi dikhaya jata — baat sirf in-site chat mein hoti hai.";

    /* 4) Login / signup / account. */
    if (/login|sign ?in|sign ?up|signup|account|register|password|تسجيل/.test(t))
      return "Login/Sign up free hai — apne phone number YA email se login karein. Login ke baad aap listing post kar sakte hain aur sellers se Messenger par chat kar sakte hain. Bina login ke listings dekh sakte hain, chat aur posting ke liye login zaroori hai.";

    /* 5) Articles / buying guides. */
    if (/article|guide|guides|blog|tips|دليل|مقال/.test(t))
      return "Buying guides aur articles: jnplaptop.shop/#/articles par dekhein — jaise 'How to buy a used laptop in Dubai', 'Dell Latitude buying guide', 'HP EliteBook guide', 'Laptop grades explained', 'How to avoid scams'. Kisi guide ko kholne ke liye us par click karein.";

    /* 6) Kaise khareedein (buy). */
    if (/\bbuy\b|buying|kharid|khareed|lena|purchase|listing|اشتري|شراء/.test(t))
      return "Laptop khareedne ke liye: 1) Home ya WTS board par listings dekhein (Dell, HP, Lenovo, MacBook, Asus, Acer). 2) Pasand ki listing kholein — specs, grade aur condition dekhein. 3) 'Ask for price' dabayein aur seller se in-site Messenger par price aur details poochhein. 4) Chat ke liye login karein (phone ya email se, free). Site par koi price nahi dikhayi jati.";

    /* 7) Kaise bechein / listing post karein (sell). */
    if (/\bsell\b|\bselling\b|bech|post an ad|post ad|add.*ad|بيع|انشر/.test(t))
      return "Laptop bechne ke liye: 1) Login karein (phone ya email se, free). 2) 'Post an Ad' dabayein. 3) Brand, model, specs, condition/grade aur photos add karein — listing WTS board par aayegi. 4) Buyer aapse in-site Messenger par rabta karega. Price aap seller se chat mein tay karte hain — site par price nahi dikhayi jati.";

    /* 7) Delivery / shipping. */
    if (/deliver|shipping|courier|delivery|توصيل|شحن/.test(t))
      return "Delivery seller aur listing par depend karti hai — har seller ki apni terms hoti hain. Delivery, location aur charges ke liye seller se in-site chat par poochhein. JNP ek marketplace hai: UAE, USA, India, Oman, Qatar aur Saudi Arabia ke traders yahan listings lagate hain.";

    /* 8) Warranty / guarantee. */
    if (/warrant|guarantee|ضمان/.test(t))
      return "Warranty seller aur listing par depend karti hai — har listing ki condition aur grade alag hoti hai. Warranty ke baare mein seller se in-site chat par poochhein, aur listing ki details aur photos ache se check karein.";

    /* 9) Return / refund / dispute / safety. */
    if (/return|refund|dispute|scam|fraud|safe|safety|trust|إرجاع|احتيال/.test(t))
      return "Safety: pehle seller se in-site chat par saari details (price, condition, delivery) clear karein, phir deal karein. Koi masla ho to JNP support se rabta karein: info@jnplaptop.shop / +1 (272) 438-9542. Site par 'Safety Tips' aur 'Dispute Help' pages bhi hain.";

    /* 10) Brands / categories / kya kya milta hai. */
    if (/brand|dell|hp|lenovo|macbook|apple|asus|acer|thinkpad|latitude|elitebook|category|categories|lcd|battery|parts|accessories|ماركة/.test(t))
      return "JNP par milta hai: Laptops (Dell, HP, Lenovo, Apple MacBook, Asus, Acer), LCD screens, batteries aur parts & accessories. Do boards hain: WTS (Want To Sell) aur WTB (Want To Buy). Search bar mein brand ya model likhein — jaise 'Latitude 5420' ya 'ThinkPad T480'. Price ke liye 'Ask for price' se seller se poochhein.";

    /* 11) Membership / plans. */
    if (/member|plan|plans|premium|subscription|عضوية|باقة/.test(t))
      return "Chat/Messenger sab logged-in users ke liye FREE hai — chat ke liye koi membership nahi chahiye. Plans aur membership options dekhne ke liye site par #/plans page kholein. Listing post karna aur chat karna login ke baad free hai.";

    /* 13) Groups / forum / members. */
    if (/group|forum|communit|member.*list|مجموعة|منتدى/.test(t))
      return "JNP ke official groups aur forum site par hain — Groups aur Forum pages se members se baat kar sakte hain aur laptop buying/selling par discussion kar sakte hain.";

    /* 14) Hours / timing / location / contact. */
    if (/hour|timing|time|open|close|kab|kahan|where|location|address|contact|email|phone|وقت|عنوان|تواصل/.test(t))
      return "JNP Laptop Hub — Hours: " + SHOP.hours + " | Address: " + SHOP.address + " | Phone: " + SHOP.phone + " | Email: " + SHOP.email + " | Website: " + SHOP.url;

    /* 15) About JNP. */
    if (/about|what is jnp|jnp kya|ye site|yeh site|ما هو/.test(t))
      return "JNP Laptop Hub UAE ka used-laptop marketplace hai — yahan traders Dell, HP, Lenovo, MacBook laptops, LCDs, batteries aur parts khareedte aur bechte hain. WTB aur WTS boards hain. Site par koi price nahi dikhayi jati — price seller se 'Ask for price' chat mein poochhte hain.";

    /* 16) Help / kya kar sakti ho. */
    if (/help|madad|kya kar|what can you|menu|options|مساعدة/.test(t)) return pick(HELPFUL);

    /* 17) Greeting. */
    if (/hello|salam|assalam|السلام|^hi$|hey|aoa|adab/.test(t)) return pick(GREETING);

    /* 18) Fallback — hamesha madadgar, kabhi maafi nahi. */
    return pick(HELPFUL);
  }

  /* ---- UI (sirf browser mein) ---- */
  function mount() {
    if (typeof document === "undefined") return;
    var css = "#hani-btn{position:fixed;right:16px;bottom:16px;z-index:9999;width:60px;height:60px;border-radius:50%;border:none;background:#1e40af;color:#fff;font-size:28px;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.3)}" +
      "#hani-panel{position:fixed;right:16px;bottom:88px;z-index:9999;width:320px;max-width:calc(100vw - 32px);height:420px;max-height:70vh;background:#fff;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.25);display:none;flex-direction:column;overflow:hidden;font-family:system-ui,sans-serif}" +
      "#hani-panel.open{display:flex}" +
      "#hani-head{background:#1e40af;color:#fff;padding:12px 14px;font-weight:700}" +
      "#hani-msgs{flex:1;overflow-y:auto;padding:10px;display:flex;flex-direction:column;gap:8px;font-size:14px}" +
      ".hani-m{max-width:85%;padding:8px 10px;border-radius:10px;white-space:pre-line}" +
      ".hani-m.u{align-self:flex-end;background:#dbeafe}" +
      ".hani-m.b{align-self:flex-start;background:#f1f5f9}" +
      "#hani-form{display:flex;border-top:1px solid #e5e7eb}" +
      "#hani-in{flex:1;border:none;padding:12px;font-size:15px;outline:none}" +
      "#hani-send{border:none;background:#1e40af;color:#fff;padding:0 16px;font-size:15px;cursor:pointer}";
    var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

    var btn = document.createElement("button"); btn.id = "hani-btn"; btn.textContent = "💬"; btn.title = "Hani se baat karein";
    var panel = document.createElement("div"); panel.id = "hani-panel";
    panel.innerHTML = '<div id="hani-head">Hani — JNP Laptop Hub</div>' +
      '<div id="hani-msgs"></div>' +
      '<form id="hani-form"><input id="hani-in" placeholder="Sawal likhein..." autocomplete="off"/><button id="hani-send" type="submit">Send</button></form>';
    document.body.appendChild(btn); document.body.appendChild(panel);
    var msgs = panel.querySelector("#hani-msgs");
    var input = panel.querySelector("#hani-in");

    function addMsg(text, cls) {
      var d = document.createElement("div"); d.className = "hani-m " + cls;
      var span = document.createElement("span"); span.textContent = text; d.appendChild(span);
      if (cls === "b") {
        var spk = document.createElement("button");
        spk.textContent = "\uD83D\uDD0A"; spk.title = "Bol kar sunao";
        spk.style.cssText = "background:none;border:none;font-size:14px;cursor:pointer;float:right;";
        spk.onclick = function () { speak(text); };
        d.appendChild(spk);
      }
      msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight;
    }
    btn.onclick = function () {
      panel.classList.toggle("open");
      if (panel.classList.contains("open") && !msgs.children.length)
        addMsg("Assalam-o-Alaikum! Main Hani hoon — JNP Laptop Hub ki assistant. Laptop khareedna, bechna, seller se chat, login ya timing — jo poochhna ho poochhein!", "b");
      if (panel.classList.contains("open")) input.focus();
    };
    panel.querySelector("#hani-form").onsubmit = function (e) {
      e.preventDefault();
      var q = input.value.trim(); if (!q) return;
      addMsg(q, "u"); input.value = "";
      var api = (typeof window !== "undefined" && window.HANI_API_URL) || "";
      if (api) {
        addMsg("...", "b");
        fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: q }) })
          .then(function (r) { return r.json(); })
          .then(function (d) { var r = d.reply || haniAnswer(q); msgs.lastChild.querySelector("span").textContent = r; msgs.scrollTop = msgs.scrollHeight; })
          .catch(function () { msgs.lastChild.querySelector("span").textContent = haniAnswer(q); msgs.scrollTop = msgs.scrollHeight; });
      } else {
        addMsg(haniAnswer(q), "b");
      }
    };
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
    else mount();
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { haniAnswer: haniAnswer, SHOP: SHOP, detectLang: detectLang };
  }
})();
