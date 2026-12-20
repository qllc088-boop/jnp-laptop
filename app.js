
const WA='12724389542';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const waLink=p=>'https://wa.me/'+WA+'?text='+encodeURIComponent('Assalamualaikum, mujhe ye laptop chahiye: '+p.title+' — AED '+p.price+'. Availability confirm karein.');
function card(p){return `<article class="pcard"><div class="art"><div class="lap">💻</div><div class="brand">${esc(p.brand)}</div><div>${esc(p.screen)}</div></div>
<div class="in"><h3><a href="/product/${esc(p.slug)}/">${esc(p.title)}</a></h3>
<div class="price">AED ${p.price.toLocaleString()}</div>
<div class="specs">${esc(p.processor)} · ${esc(p.ram)} RAM · ${esc(p.storage)}<br>${esc(p.graphics)} · ${esc(p.condition)}</div>
<div class="avail">Catalog listing — WhatsApp par availability confirm karein.</div>
<a class="btn btn-gold" href="${waLink(p)}" target="_blank" rel="noopener">💬 WhatsApp par poochein</a></div></article>`}
async function home(){
 const data=await (await fetch('/data/products.json')).json();
 const brands=[...new Set(data.products.map(p=>p.brand))].sort();
 const q0=new URLSearchParams(location.search);
 document.getElementById('app').innerHTML=`
 <section class="hero"><h2>Used Laptops in Dubai &amp; Sharjah</h2>
 <p><strong>200 laptops</strong> — Dell, HP, Lenovo, Apple, Asus, Acer aur zyada. Price har listing par, contact seedha WhatsApp par.</p>
 <p>🕐 11 AM – 11 PM · Friday Closed · 📞 +1 (272) 438-9542</p></section>
 <div class="filters" id="products">
 <input id="q" type="search" placeholder="Search model, e.g. ThinkPad T14" value="${esc(q0.get('q')||'')}">
 <select id="brand"><option value="">All Brands</option>${brands.map(b=>`<option ${q0.get('brand')===b?'selected':''}>${esc(b)}</option>`).join('')}</select>
 <select id="price"><option value="">All Prices</option><option value="0-750">Under AED 750</option><option value="750-1250">AED 750–1,250</option><option value="1250-2000">AED 1,250–2,000</option><option value="2000-99999">AED 2,000+</option></select>
 <select id="sort"><option value="">Sort: Featured</option><option value="low">Price: Low to High</option><option value="high">Price: High to Low</option></select>
 </div><p id="count" style="text-align:center"></p><section class="grid" id="grid"></section>`;
 const render=()=>{
  const q=document.getElementById('q').value.toLowerCase(),br=document.getElementById('brand').value,
        pr=document.getElementById('price').value,so=document.getElementById('sort').value;
  let list=data.products.filter(p=>(!br||p.brand===br)&&(!q||(p.title+' '+p.processor+' '+p.ram).toLowerCase().includes(q)));
  if(pr){const[a,b]=pr.split('-').map(Number);list=list.filter(p=>p.price>=a&&p.price<=b);}
  if(so==='low')list=[...list].sort((a,b)=>a.price-b.price);
  if(so==='high')list=[...list].sort((a,b)=>b.price-a.price);
  document.getElementById('count').textContent=list.length+' laptops milay';
  document.getElementById('grid').innerHTML=list.map(card).join('')||'<p>Koi laptop nahi mila. WhatsApp par poochein.</p>';
 };
 ['q','brand','price','sort'].forEach(id=>document.getElementById(id).addEventListener('input',render));
 render();
}
home();
