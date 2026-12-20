const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lapCard=p=>`<article class="pcard"><a class="art" href="/product/${esc(p.slug)}/"><img src="${esc(p.image)}" alt="${esc(p.brand)} laptop" loading="lazy"><span class="brand">${esc(p.brand)}</span><span class="scr">${esc(p.screen)}</span>${p.image_level==='model'?'':'<span class="rep">Representative photo</span>'}</a><div class="in"><h3><a href="/product/${esc(p.slug)}/">${esc(p.title)}</a></h3><div class="specs">${esc(p.processor)} · ${esc(p.ram)} RAM · ${esc(p.storage)}</div></div></article>`;
const mobCard=m=>`<article class="pcard"><a class="art mob" href="/mobile/${esc(m.slug)}/"><img src="${esc(m.image)}" alt="${esc(m.title)}" loading="lazy"><span class="brand">${esc(m.brand)}</span><span class="scr">${esc(m.display)}</span>${m.image_level==='model'?'':'<span class="rep">Representative photo</span>'}</a><div class="in"><h3><a href="/mobile/${esc(m.slug)}/">${esc(m.title)}</a></h3><div class="specs">${esc(m.processor)} · ${esc(m.ram)} RAM · ${esc(m.camera)}</div></div></article>`;
async function home(){
 const [ld,md]=await Promise.all([fetch('/data/products.json').then(r=>r.json()),fetch('/data/mobiles.json').then(r=>r.json())]);
 const brands=[...new Set([...ld.products.map(p=>p.brand),...md.mobiles.map(m=>m.brand)])].sort();
 const q0=new URLSearchParams(location.search);
 document.getElementById('app').innerHTML=`
 <section class="hero"><h2>Laptop and Mobile Information</h2>
 <p><strong>200 laptops</strong> and <strong>${md.mobiles.length} mobiles</strong> — full specifications for every model, in clean cards. This is an information website.</p>
 <p>📞 +1 (272) 438-9542</p></section>
 <div class="filters"><input id="q" type="search" placeholder="Search laptops or mobiles, e.g. ThinkPad, iPhone 13" value="${esc(q0.get('q')||'')}">
 <select id="brand"><option value="">All Brands</option>${brands.map(b=>`<option ${q0.get('brand')===b?'selected':''}>${esc(b)}</option>`).join('')}</select></div>
 <h2 class="sec" id="laptops">💻 Laptops <span id="lcount"></span></h2><section class="grid" id="lgrid"></section>
 <h2 class="sec" id="mobiles">📱 Mobiles <span id="mcount"></span></h2><section class="grid" id="mgrid"></section>`;
 const render=()=>{
  const q=document.getElementById('q').value.toLowerCase(),br=document.getElementById('brand').value;
  const laps=ld.products.filter(p=>(!br||p.brand===br)&&(!q||(p.title+' '+p.brand+' '+p.model+' '+p.processor+' '+p.ram).toLowerCase().includes(q)));
  const mobs=md.mobiles.filter(m=>(!br||m.brand===br)&&(!q||(m.title+' '+m.brand+' '+m.processor+' '+m.camera).toLowerCase().includes(q)));
  document.getElementById('lcount').textContent='('+laps.length+')';
  document.getElementById('mcount').textContent='('+mobs.length+')';
  document.getElementById('lgrid').innerHTML=laps.map(lapCard).join('')||'<p>No laptops found.</p>';
  document.getElementById('mgrid').innerHTML=mobs.map(mobCard).join('')||'<p>No mobiles found.</p>';
 };
 ['q','brand'].forEach(id=>document.getElementById(id).addEventListener('input',render));
 render();
}
home();
