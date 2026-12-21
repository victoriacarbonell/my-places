/*!
 * Mis sitios — personal map of recommended places
 * Copyright (c) 2026 Victoria Carbonell Sánchez.
 * Licensed under the PolyForm Strict License 1.0.0. See LICENSE.
 */
(() => {
'use strict';

/* Data model (persisted in localStorage under KEY):
 *   places: [{id, name, cat, rating 0-5, status 'want'|'been',
 *             web, gmaps, source (reel/TikTok where it was found), notes, address, city, region, country,
 *             lat, lng, created,
 *             who (who recommended it), visited 'YYYY-MM-DD', again ''|'yes'|'no' (would go back),
 *             hours (opening hours in OpenStreetMap syntax, e.g. "Mo-Fr 09:00-14:00; Sa 10:00-14:00")}]
 *   cats:   [{id, name, color, emoji}]   emoji is shown on map pins, the category list and cards
 *   catsV:  version of the category data already migrated
 *   sync:   cloud bookkeeping (see "Cloud sync" below)
 * Photos live in IndexedDB (store 'photos', key = place id, value = JPEG data URL),
 * because localStorage is too small for images. They are kept in memory in PH.
 * UI state (view, filters, sort) is stored separately under UIKEY.
 */
const $=s=>document.querySelector(s);
const KEY='mis-sitios-v1',UIKEY='mis-sitios-ui-v1',CATS_V=3;
// A short starting set for new users; anyone can add their own types (e.g. "Tiendas vintage").
const DEF_CATS_EN={rest:'Restaurants',cafe:'Cafés & sweets',bar:'Bars',tienda:'Shops',museo:'Culture & fun',naturaleza:'Outdoors',alojamiento:'Stays',otro:'Other'};
const DEF_CATS=[
  {id:'rest',name:'Restaurantes',color:'#ef4444',emoji:'🍽️'},
  {id:'cafe',name:'Cafeterías y dulces',color:'#a16207',emoji:'☕'},
  {id:'bar',name:'Bares',color:'#db2777',emoji:'🍸'},
  {id:'tienda',name:'Tiendas',color:'#c026d3',emoji:'🛍️'},
  {id:'museo',name:'Cultura y ocio',color:'#4338ca',emoji:'🏛️'},
  {id:'naturaleza',name:'Aire libre',color:'#65a30d',emoji:'🌳'},
  {id:'alojamiento',name:'Alojamientos',color:'#334155',emoji:'🛏️'},
  {id:'otro',name:'Otros',color:'#94a3b8',emoji:'📍'}];
const PALETTE=['#e11d48','#7c3aed','#0d9488','#ca8a04','#9333ea','#16a34a','#dc2626','#0284c7','#d97706','#4d7c0f'];
// Default categories start with updated=0 so that, on first sign-in, the user's cloud versions win.
const fresh=()=>({places:[],cats:DEF_CATS.map(c=>({...c,name:EN?DEF_CATS_EN[c.id]:c.name,updated:0})),catsV:CATS_V});
const load=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}};
// Language: the saved choice ('es' or 'en', in the UI state) or the device's. Every visible text is
// written in both languages where it is used, with T(spanish, english), so none can go missing.
const LANG=(l=>l==='es'||l==='en'?l:((navigator.language||'es').toLowerCase().startsWith('es')?'es':'en'))((load(UIKEY)||{}).lang);
const EN=LANG==='en',T=(es,en)=>EN?en:es,LOC=EN?'en-GB':'es-ES';
const nPlaces=n=>n+' '+(EN?(n===1?'place':'places'):(n===1?'sitio':'sitios'));
document.documentElement.lang=LANG;
let D=load(KEY)||fresh();
let U=Object.assign({view:'map',cats:[],zone:'all',status:'all',sort:'recent',q:'',mapStyle:'soft',theme:'auto'},load(UIKEY)||{});
// Type filter: U.cats lists the selected type ids; empty means all types. (Older versions kept one id in U.cat.)
if(U.cat)U.cats=U.cat==='all'?[]:[U.cat];
if(!Array.isArray(U.cats))U.cats=[];
delete U.cat;
let me=null,draft=null,picking=false,armed=null;

const SYNC0=()=>({owner:null,seen:{p:{},c:{}},pushed:{p:{},c:{}},ph:{},have:{},last:0});
if(!D.sync)D.sync=SYNC0();
// Content signature of a place or category, ignoring bookkeeping fields.
const sig=o=>JSON.stringify(Object.keys(o).filter(k=>k!=='updated'&&k[0]!=='_').sort().map(k=>[k,o[k]]));
// Stamps `updated` on whatever changed since the last save, so sync can resolve conflicts (last write wins).
function stamp(){
  const S=D.sync,now=Date.now();
  D.cats.forEach((c,i)=>c.pos=i);
  for(const [t,arr] of [['p',D.places],['c',D.cats]]){
    const live=new Set();
    for(const o of arr){
      live.add(o.id);const prev=S.seen[t][o.id],s=sig(o);
      if(prev===undefined){if(o.updated==null)o.updated=t==='p'?(o.created||0):0}
      else if(prev!==s)o.updated=now;
      S.seen[t][o.id]=s;
    }
    for(const id in S.seen[t])if(!live.has(id))delete S.seen[t][id];
  }
}
function save(){stamp();try{localStorage.setItem(KEY,JSON.stringify(D))}catch(e){toast(T('No se ha podido guardar','Could not save'))}if(typeof scheduleSync==='function')scheduleSync()}
const saveUI=()=>{try{localStorage.setItem(UIKEY,JSON.stringify(U))}catch(e){}};

// Merge new default categories into existing data once, keeping "Otros" last.
if((D.catsV||1)<CATS_V){
  if((D.catsV||1)<2){  // v2: new default categories
    DEF_CATS.forEach(c=>{if(!D.cats.some(x=>x.id===c.id))D.cats.push({...c})});
    const o=D.cats.findIndex(c=>c.id==='otro');if(o>-1)D.cats.push(D.cats.splice(o,1)[0]);
  }
  // v3: emojis instead of letters
  D.cats.forEach(c=>{if(!c.emoji)c.emoji=(DEF_CATS.find(d=>d.id===c.id)||{}).emoji||'📍';delete c.ic});
  D.catsV=CATS_V;save();
}

// Appearance: 'auto' follows the device; 'light'/'dark' are forced via data-theme on <html>.
function applyTheme(){const t=U.theme;if(t==='light'||t==='dark')document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme}
applyTheme();

// Categories act as the lists; the old free-form lists (e.g. by city) are dropped.
if(D.lists){delete D.lists;D.places.forEach(p=>delete p.lists);save()}
delete U.list;

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const cat=id=>D.cats.find(c=>c.id===id)||{name:T('Sin categoría','No type'),color:'#94a3b8'};
const emo=c=>c.emoji||'📍';
// Everyone who has recommended a place, most frequent first.
const people=()=>{const n=new Map();D.places.forEach(p=>{const w=(p.who||'').trim();if(w)n.set(w,(n.get(w)||0)+1)});return [...n.keys()].sort((a,b)=>n.get(b)-n.get(a)||a.localeCompare(b,'es'))};
const EMOJIS=['📍','⭐','❤️','✨','🛍️','👗','🧥','👟','💍','🕶️','🪴','💐','🍽️','🍕','🍣','🍜','🌮','🍔','🥐','🥗','🍷','🍺','🍸','🍹','☕','🧋','🍦','🍰','🧁','🍫','🧺','🎨','🧶','🏺','📷','🎭','🎬','🎵','🏛️','⛪','🎡','🎢','🌅','📚','🌳','⛰️','🏖️','🏊','🧘','💆','🛏️','🐶'];
// First user-perceived character, so "🏳️‍🌈" or "👍🏽" count as one emoji.
const firstChar=s=>{s=(s||'').trim();if(!s)return '';try{return [...new Intl.Segmenter().segment(s)][0].segment}catch(e){return [...s][0]}};
// Full emoji picker (all emojis, Spanish search and categories), loaded on first use.
// The short list above is the fallback when the picker cannot load (e.g. offline).
const EPK='https://cdn.jsdelivr.net/npm/emoji-picker-element@1.29.1/';
const EDATA=`https://cdn.jsdelivr.net/npm/emoji-picker-element-data@1.8.0/${EN?'en':'es'}/cldr/data.json`;
let pickerLib=null;
async function newPicker(){
  pickerLib=pickerLib||Promise.all([import(EPK+'picker.js'),import(EPK+'i18n/'+LANG+'.js')]);
  const [{default:Picker},{default:i18n}]=await pickerLib;
  const p=new Picker({locale:LANG,dataSource:EDATA,i18n});
  const t=document.documentElement.dataset.theme;if(t)p.classList.add(t);
  return p;
}
const emojiGrid=()=>`<div class="egrid" hidden><div class="epk"></div><div class="efb" hidden><div class="eg">${EMOJIS.map(e=>`<button type="button" data-e="${e}" aria-label="${e}">${e}</button>`).join('')}</div><input placeholder="${T('O escribe otro con el teclado de emojis','Or type another with the emoji keyboard')}" aria-label="${T('Otro emoji','Other emoji')}"></div></div>`;
// Emoji buttons (.ebtn inside an .erow) open the shared grid under their row.
function wireEmoji(root,onPick){
  const g=root.querySelector('.egrid');let cur=null,ready=false;
  const pick=v=>{if(!cur||!v)return;cur.textContent=v;cur.dataset.v=v;g.hidden=true;onPick&&onPick(cur,v)};
  const show=()=>requestAnimationFrame(()=>g.scrollIntoView({block:'nearest',behavior:'smooth'}));
  async function mount(){
    if(ready)return;ready=true;
    try{const p=await newPicker();p.addEventListener('emoji-click',e=>pick(e.detail.unicode));g.querySelector('.epk').append(p)}
    catch(e){g.querySelector('.efb').hidden=false}  // offline: short list + emoji keyboard
    show();
  }
  root.querySelectorAll('.ebtn').forEach(b=>b.onclick=()=>{if(cur===b&&!g.hidden){g.hidden=true;return}cur=b;b.closest('.erow').after(g);g.hidden=false;mount();show()});
  g.querySelector('.eg').onclick=e=>{const x=e.target.closest('[data-e]');if(x)pick(x.dataset.e)};
  const inp=g.querySelector('.efb input');inp.onchange=()=>{pick(firstChar(inp.value));inp.value=''};
}
const nextColor=()=>PALETTE.find(p=>!D.cats.some(c=>c.color.toLowerCase()===p))||PALETTE[D.cats.length%PALETTE.length];
const okUrl=u=>/^https?:\/\//i.test(u||'')?u:(u?'https://'+u:'');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

/* ---------- Photos (IndexedDB) ---------- */
const PH=new Map();
const photoDB=(()=>{
  let dbp=null;
  const open=()=>dbp||(dbp=new Promise((res,rej)=>{const r=indexedDB.open('mis-sitios',1);r.onupgradeneeded=()=>r.result.createObjectStore('photos');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}));
  const run=async(mode,fn)=>{const db=await open();return new Promise((res,rej)=>{const t=db.transaction('photos',mode),r=fn(t.objectStore('photos'));t.oncomplete=()=>res(r&&r.result);t.onerror=()=>rej(t.error)})};
  return {
    set:(k,v)=>run('readwrite',s=>s.put(v,k)),
    del:k=>run('readwrite',s=>s.delete(k)),
    clear:()=>run('readwrite',s=>s.clear()),
    async loadAll(){const keys=await run('readonly',s=>s.getAllKeys()),vals=await run('readonly',s=>s.getAll());keys.forEach((k,i)=>PH.set(k,vals[i]))}
  };
})();
async function setPhoto(id,url){try{if(url){PH.set(id,url);await photoDB.set(id,url)}else{PH.delete(id);await photoDB.del(id)}}catch(e){toast(T('No se ha podido guardar la foto','Could not save the photo'))}}
// Resize to max 1000 px and re-encode as JPEG so each photo stays around 100 KB.
async function shrink(file){
  const url=URL.createObjectURL(file);
  try{
    const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=url});
    const k=Math.min(1,1000/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');
    c.width=Math.round(img.naturalWidth*k);c.height=Math.round(img.naturalHeight*k);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.75);
  }finally{URL.revokeObjectURL(url)}
}
// Cover image: the place's photo, or an illustration made from its category's emoji and colour.
const hero=(c,photo,cls='')=>photo?`<div class="hero ${cls}"><img src="${esc(photo)}" alt=""></div>`:`<div class="hero art ${cls}" style="--c:${esc(c.color)}"><span>${esc(emo(c))}</span></div>`;
function dist(a,b){const r=x=>x*Math.PI/180,R=6371,dl=r(b.lat-a.lat),dn=r(b.lng-a.lng);const h=Math.sin(dl/2)**2+Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(h))}
const dd=p=>me&&p.lat!=null?dist(me,p):Infinity;
const fmtD=k=>k<1?Math.round(k*1000)+' m':(k<10?k.toFixed(1):Math.round(k)).toString().replace('.',',')+' km';
const starsHTML=n=>n?`<span class="stars" aria-label="${n} ${T('de','of')} 5">${[1,2,3,4,5].map(i=>`<i class="${i<=n?'f':''}">★</i>`).join('')}</span>`:`<span class="nostar">${T('Sin nota','No rating')}</span>`;
let tt;function toast(m,ms){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),ms||2600)}

/* ---------- Opening hours ----------
 * A small reader for the common forms of OSM's opening_hours ("Mo-Fr 09:00-14:00,17:00-20:00; Su off",
 * "24/7", times past midnight). Anything fancier (months, holidays, sunrise…) returns null
 * and the raw text is shown instead.
 */
const DAYS=['Mo','Tu','We','Th','Fr','Sa','Su'];
function parseHours(txt){
  txt=(txt||'').trim();if(!txt)return null;
  if(txt==='24/7')return DAYS.map(()=>[[0,1440]]);
  const week=DAYS.map(()=>null),hm=t=>{const [h,m]=t.split(':').map(Number);return h*60+m};
  for(let rule of txt.split(';')){
    rule=rule.trim();if(!rule)continue;
    if(/^PH\b/.test(rule))continue;                       // public holidays: ignored
    const m=rule.match(/^((?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?(?:,(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)*)?(?:,PH)?\s*(.*)$/);
    if(!m)return null;
    const days=new Set();
    if(!m[1])DAYS.forEach((_,i)=>days.add(i));
    else for(const part of m[1].split(',')){const [a,b]=part.split('-').map(d=>DAYS.indexOf(d));for(let i=a;;i=(i+1)%7){days.add(i);if(i===(b<0||b==null?a:b))break}}
    const t=m[2].trim();let iv;
    if(/^(off|closed)$/i.test(t))iv=[];
    else{
      iv=[];for(const r of t.split(',')){const x=r.trim().match(/^(\d\d?:\d\d)-(\d\d?:\d\d)\+?$/);if(!x)return null;
        let a=hm(x[1]),b=hm(x[2]);if(b<=a)b+=1440;iv.push([a,b])}
    }
    days.forEach(d=>week[d]=iv);                           // later rules win, as in OSM
  }
  return week.some(Boolean)?week.map(x=>x||[]):null;
}
// {open, text} for the given moment, or null when the hours are unknown or unreadable.
function openState(p,now=new Date()){
  const w=parseHours(p.hours);if(!w)return null;
  const d=(now.getDay()+6)%7,m=now.getHours()*60+now.getMinutes(),f=x=>{x%=1440;return String(Math.floor(x/60)).padStart(2,'0')+':'+String(x%60).padStart(2,'0')};
  const cur=w[d].find(([a,b])=>a<=m&&m<b)||w[(d+6)%7].map(([a,b])=>[a-1440,b-1440]).find(([a,b])=>a<=m&&m<b);
  if(cur)return {open:true,text:cur[1]-cur[0]>=1440?T('Abierto 24 horas','Open 24 hours'):T('Abierto · cierra a las ','Open · closes at ')+f(cur[1])};
  const later=w[d].filter(([a])=>a>m).sort((x,y)=>x[0]-y[0])[0];
  if(later)return {open:false,text:T('Cerrado · abre a las ','Closed · opens at ')+f(later[0])};
  for(let k=1;k<=7;k++){const n=w[(d+k)%7];if(n.length){const a=n.slice().sort((x,y)=>x[0]-y[0])[0][0];
    const day=k===1?T('mañana','tomorrow'):(EN?['on Monday','on Tuesday','on Wednesday','on Thursday','on Friday','on Saturday','on Sunday']:['el lunes','el martes','el miércoles','el jueves','el viernes','el sábado','el domingo'])[(d+k)%7];
    return {open:false,text:T('Cerrado · abre ','Closed · opens ')+day+T(' a las ',' at ')+f(a)}}}
  return {open:false,text:T('Cerrado','Closed')};
}

/* ---------- Filtering & sorting ---------- */
const ZONES=[['country',T('Países','Countries')],['region',T('Regiones','Regions')],['city',T('Ciudades','Cities')]];
function zoneOk(p){if(U.zone==='all')return true;const i=U.zone.indexOf(':');return p[U.zone.slice(0,i)]===U.zone.slice(i+1)}
function filtered(){
  const q=U.q.trim().toLowerCase();
  const a=D.places.filter(p=>(!U.cats.length||U.cats.includes(p.cat))&&zoneOk(p)&&(U.status==='all'||p.status===U.status)
    &&(!q||[p.name,p.address,p.city,p.region,p.country,p.notes,p.who].join(' ').toLowerCase().includes(q)));
  if(U.sort==='near'&&me)a.sort((x,y)=>dd(x)-dd(y));
  else if(U.sort==='rating')a.sort((x,y)=>(y.rating||0)-(x.rating||0));
  else if(U.sort==='name'||U.sort==='city'||U.sort==='cat'||U.sort==='who')a.sort((x,y)=>x.name.localeCompare(y.name,'es'));
  else a.sort((x,y)=>(y.created||0)-(x.created||0));
  return a;
}

/* ---------- Map (Leaflet + OpenStreetMap tiles) ---------- */
const map=L.map('map',{zoomControl:false}).setView([37.9922,-1.1307],13);
// Basemap: OpenFreeMap vector styles (free, no API key) rendered by MapLibre GL.
//   soft  = Positron recoloured with warm land, blue water and green parks (default)
//   gray  = plain Positron
//   color = Liberty, a fuller-colour style
// Falls back to standard OpenStreetMap raster tiles if the libraries are unavailable.
// Dark mode is a CSS filter on either layer.
const MAP_STYLES={soft:[T('Suave','Soft'),'positron'],gray:[T('Gris','Grey'),'positron'],color:[T('Colorido','Colourful'),'liberty']};
if(!MAP_STYLES[U.mapStyle])U.mapStyle='soft';
const styleUrl=()=>'https://tiles.openfreemap.org/styles/'+MAP_STYLES[U.mapStyle][1];
let base=null,gl=null;
try{
  if(window.maplibregl&&L.maplibreGL){
    base=L.maplibreGL({style:styleUrl(),
      attribution:'<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
    gl=base.getMaplibreMap();
    gl.on('style.load',tint);
  }
}catch(e){base=null}
// Recolours layers by their ids, so it keeps working if the style adds or renames a few.
function tint(){
  if(!gl||U.mapStyle!=='soft')return;
  for(const l of gl.getStyle().layers){
    const id=l.id,t=l.type,set=(p,v)=>{try{gl.setPaintProperty(id,p,v)}catch(e){}};
    if(t==='background')set('background-color','#f6f2ea');
    else if(/water|ocean|river|lake|sea/.test(id)){if(t==='fill')set('fill-color','#bcd9ee');else if(t==='line')set('line-color','#bcd9ee')}
    else if(/park|wood|forest|grass|wetland|nature|garden|scrub|landcover/.test(id)&&t==='fill')set('fill-color','#d8e9cc');
    else if(/building/.test(id)&&t==='fill')set('fill-color','#ebe4d8');
    else if(/landuse|residential/.test(id)&&t==='fill')set('fill-color','#f1ebe0');
    else if(/sand|beach/.test(id)&&t==='fill')set('fill-color','#f3e6c4');
  }
}
function setMapStyle(k){U.mapStyle=k;saveUI();if(gl)try{gl.setStyle(styleUrl(),{diff:false})}catch(e){}}
if(!base)L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,className:'osm-tiles',attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
// Recompute the map size when the layout changes (rotation, Split View on iPad, etc.)
addEventListener('resize',()=>map.invalidateSize());
addEventListener('load',()=>map.invalidateSize());
const layer=L.layerGroup().addTo(map);let meMk=null;
function renderMap(){
  layer.clearLayers();
  filtered().forEach(p=>{
    if(p.lat==null)return;const c=cat(p.cat);
    L.marker([p.lat,p.lng],{title:p.name,icon:L.divIcon({className:'',html:`<div class="pin${p.status==='been'?' been':''}" style="--c:${esc(c.color)}"><span>${esc(emo(c))}</span></div>`,iconSize:[36,40],iconAnchor:[18,40]})}).on('click',()=>openDetail(p.id)).addTo(layer);
  });
}
function fitAll(){const pts=filtered().filter(p=>p.lat!=null).map(p=>[p.lat,p.lng]);if(pts.length)map.fitBounds(pts,{padding:[50,50],maxZoom:15})}
function drawMe(){if(!me)return;if(meMk)meMk.setLatLng([me.lat,me.lng]);else meMk=L.marker([me.lat,me.lng],{interactive:false,icon:L.divIcon({className:'',html:'<div class="me"></div>',iconSize:[18,18],iconAnchor:[9,9]})}).addTo(map)}
const DENIED=T('La ubicación está bloqueada. En Safari: botón de la izquierda de la barra de direcciones → Ajustes del sitio web → Ubicación → Permitir.','Location is blocked. In Safari: button on the left of the address bar → Website Settings → Location → Allow.');
function locate(then,quiet,fail){
  if(!navigator.geolocation){if(!quiet)toast(T('Este navegador no da la ubicación','This browser does not share your location'));fail&&fail();return}
  if(!quiet)toast(T('Buscando tu ubicación…','Finding your location…'));
  navigator.geolocation.getCurrentPosition(pos=>{me={lat:pos.coords.latitude,lng:pos.coords.longitude};drawMe();then&&then()},
    err=>{
      // A denied permission is always explained (even on launch); other failures only when asked.
      if(err&&err.code===1)toast(DENIED,9000);else if(!quiet)toast(T('No he podido obtener tu ubicación. Inténtalo de nuevo.','Could not get your location. Please try again.'));
      fail&&fail();
    },{enableHighAccuracy:true,timeout:12000,maximumAge:60000});
}
const bias=()=>me||(c=>({lat:c.lat,lng:c.lng}))(map.getCenter());
map.on('click',e=>{if(!picking||!draft)return;draft.lat=+e.latlng.lat.toFixed(6);draft.lng=+e.latlng.lng.toFixed(6);endPick();openForm();autoFill()});
function startPick(){picking=true;closeSheet();setView('map');$('#pickBar').hidden=false;if(draft.lat!=null)map.setView([draft.lat,draft.lng],17)}
function endPick(){picking=false;$('#pickBar').hidden=true}

/* ---------- Views: category list, zone selector, cards ---------- */
// One list of categories, shown as a sidebar on wide screens and in a sheet on phones.
function catListHTML(){
  const n=id=>D.places.filter(p=>id==='all'||p.cat===id).length;
  return [{id:'all',name:T('Todos los tipos','All types'),emoji:'✨',color:'#888'},...D.cats].map(c=>{const k=n(c.id);
    return `<li><button data-cat="${esc(c.id)}" class="${catOn(c.id)?'on':''}${k||c.id==='all'?'':' zero'}" aria-pressed="${catOn(c.id)}" style="--c:${esc(c.color)}"><span class="e">${esc(emo(c))}</span>${esc(c.name)}<small>${k}</small></button></li>`}).join('');
}
// "Todos los tipos" clears the selection; any other type is toggled, so several can be combined.
const catOn=id=>id==='all'?!U.cats.length:U.cats.includes(id);
function toggleCat(id){
  if(id==='all')U.cats=[];else{const i=U.cats.indexOf(id);if(i>-1)U.cats.splice(i,1);else U.cats.push(id)}
  renderAll();if(U.view==='map')fitAll();
}
// Short label of the current selection, for the filter button.
function catLabel(){
  const a=U.cats.map(cat);
  return !a.length?T('Todos los tipos','All types'):a.length===1?emo(a[0])+' '+a[0].name:a.map(emo).join('')+' '+a.length+T(' tipos',' types');
}
const addTile=`<li><button class="addcat" data-add="1"><span class="e">＋</span>${T('Nuevo tipo','New type')}</button></li>`;
// Creates a category (kept before "Otros") or returns the existing one with that name.
function addCat(name,emoji){
  const ex=D.cats.find(c=>c.name.toLowerCase()===name.toLowerCase());if(ex)return ex;
  const c={id:uid(),name,color:nextColor(),emoji:emoji||'📍'};
  const o=D.cats.findIndex(x=>x.id==='otro');D.cats.splice(o>-1?o:D.cats.length,0,c);save();renderAll();return c;
}
function renderCats(){
  U.cats=U.cats.filter(id=>D.cats.some(c=>c.id===id));
  $('#sideList').innerHTML=catListHTML()+addTile;
  const b=$('#catBtn');
  b.innerHTML=`<span>${esc(catLabel())}</span>`;
  b.classList.toggle('on',U.cats.length>0);
  $('#sideOpen').textContent=(U.cats.length?catLabel():T('Tipos','Types'))+' »';
}
function openCats(adding){
  openSheet(`<h2>${T('Tipos','Types')}</h2><p class="sub">${T('Elige qué tipos de sitios quieres ver. Puedes marcar varios.','Choose which types of places to see. You can pick several.')}</p><ul class="clist">${catListHTML()}${addTile}</ul>
    <div id="c-box" hidden><p class="hint" style="margin:14px 0 6px">${T('Toca el emoji para cambiarlo.','Tap the emoji to change it.')}</p>
    <div class="row erow" style="margin-top:0"><button type="button" class="ebtn" id="c-emo" data-v="📍" aria-label="${T('Elegir emoji','Choose emoji')}">📍</button><input id="c-name" placeholder="${T('Nombre del tipo nuevo','Name of the new type')}" autocomplete="off"><button type="button" class="btn main" id="c-make" style="flex:none">${T('Crear','Create')}</button><button type="button" class="x" id="c-cancel" aria-label="${T('Cancelar','Cancel')}">×</button></div></div>
    ${emojiGrid()}
    <div class="row" style="margin-top:16px"><button type="button" class="btn main" id="c-done"></button></div>`);
  const s=$('#sheet');wireEmoji(s);
  // The sheet stays open while choosing; the button shows how many places the selection gives.
  const mark=()=>{s.querySelectorAll('.clist [data-cat]').forEach(b=>{const on=catOn(b.dataset.cat);b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
    const n=filtered().length;$('#c-done').textContent=T('Ver ','Show ')+nPlaces(n)};
  mark();$('#c-done').onclick=closeSheet;
  const tile=s.querySelector('.clist [data-add]').parentElement;
  const open=()=>{tile.hidden=true;$('#c-box').hidden=false;requestAnimationFrame(()=>$('#c-box').scrollIntoView({block:'nearest',behavior:'smooth'}))};
  $('#c-cancel').onclick=()=>{$('#c-box').hidden=true;s.querySelector('.egrid').hidden=true;tile.hidden=false;$('#c-name').value=''};
  s.querySelector('.clist').onclick=e=>{
    if(e.target.closest('[data-add]')){open();return}
    const b=e.target.closest('[data-cat]');if(!b)return;toggleCat(b.dataset.cat);mark()};
  const make=()=>{const v=$('#c-name').value.trim();if(!v){$('#c-name').focus();return}
    const c=addCat(v,$('#c-emo').dataset.v);toast(T('Tipo “'+c.name+'” creado','Type “'+c.name+'” created'));openCats()};
  $('#c-make').onclick=make;$('#c-name').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();make()}});
  if(adding)open();
}
function renderZoneSel(){
  const z={};ZONES.forEach(([k])=>z[k]=new Set(D.places.map(p=>p[k]).filter(Boolean)));
  if(U.zone!=='all'){const i=U.zone.indexOf(':');if(!z[U.zone.slice(0,i)]?.has(U.zone.slice(i+1)))U.zone='all'}
  $('#zoneSel').innerHTML=`<option value="all">${T('Todas las zonas','All areas')}</option>`+ZONES.map(([k,t])=>z[k].size?`<optgroup label="${t}">${[...z[k]].sort((a,b)=>a.localeCompare(b,'es')).map(v=>{const val=k+':'+v;return `<option value="${esc(val)}"${U.zone===val?' selected':''}>${esc(v)}</option>`}).join('')}</optgroup>`:'').join('');
}
const card=p=>{const c=cat(p.cat),d=dd(p),where=p.city||p.region||p.country;return `<li><button class="card" data-id="${esc(p.id)}">${PH.has(p.id)?`<img class="thumb" src="${esc(PH.get(p.id))}" alt="">`:`<span class="emo" style="--c:${esc(c.color)}">${esc(emo(c))}</span>`}<span class="ct"><b>${esc(p.name)}</b><small>${esc(c.name)}${where?' · '+esc(where):''}${d<Infinity?' · '+fmtD(d):''}${(o=>o?` · <span class="oh ${o.open?'on':''}">${o.open?T('Abierto','Open'):T('Cerrado','Closed')}</span>`:'')(openState(p))}</small>${p.notes?`<em>${esc(p.notes)}</em>`:''}</span><span class="rt">${starsHTML(p.rating)}<span class="st ${p.status==='been'?'been':''}">${p.status==='been'?T('Ya fui','Been'):T('Pendiente','To visit')}</span></span></button></li>`};
function renderList(){
  const a=filtered();
  $('#count').textContent=nPlaces(a.length);
  // "Por ciudad" / "Por tipo" / "Por persona" group the list under headings.
  const key=U.sort==='city'?p=>p.city||T('Sin ciudad','No city'):U.sort==='cat'?p=>cat(p.cat).name:U.sort==='who'?p=>p.who||T('Sin recomendación','Not recommended'):null;
  let html='';
  if(key){const g=new Map();a.forEach(p=>{const k=key(p);g.has(k)?g.get(k).push(p):g.set(k,[p])});
    [...g.keys()].sort((x,y)=>x.localeCompare(y,'es')).forEach(k=>{html+=`<li class="grp">${esc(k)} <small>${g.get(k).length}</small></li>`+g.get(k).map(card).join('')})}
  else html=a.map(card).join('');
  $('#cards').innerHTML=a.length?html
   :D.places.length?T('<li class="empty"><h3>Nada por aquí</h3>Prueba a quitar algún filtro.</li>','<li class="empty"><h3>Nothing here</h3>Try removing a filter.</li>')
   :T('<li class="empty"><h3>Tu primera lista empieza aquí</h3>Toca <b>+</b> y pega el enlace de Google Maps de un sitio que te hayan recomendado.</li>','<li class="empty"><h3>Your first list starts here</h3>Tap <b>+</b> and paste the Google Maps link of a place someone recommended to you.</li>');
  renderAlbum();
}
// Album: the photos of the places that pass the filters, newest visit first, grouped by month.
const when=p=>(p.visited&&Date.parse(p.visited))||p.created||0;
const fmtDay=d=>{const [y,m,n]=d.split('-').map(Number);return new Date(y,m-1,n).toLocaleDateString(LOC,{day:'numeric',month:'long',year:'numeric'})};
function renderAlbum(){
  const a=filtered().filter(p=>PH.has(p.id)).sort((x,y)=>when(y)-when(x));
  $('#acount').textContent=a.length+(EN?(a.length===1?' photo':' photos'):(a.length===1?' foto':' fotos'));
  let html='',last='';
  for(const p of a){
    const t=when(p),m=t?new Date(t).toLocaleDateString(LOC,{month:'long',year:'numeric'}):T('Sin fecha','No date');
    if(m!==last){last=m;html+=`<li class="grp">${esc(m[0].toUpperCase()+m.slice(1))}</li>`}
    html+=`<li><button class="ph" data-id="${esc(p.id)}"><img src="${esc(PH.get(p.id))}" alt=""><span>${esc(p.name)}</span></button></li>`;
  }
  $('#album').innerHTML=html||(PH.size?T('<li class="empty"><h3>Ninguna foto por aquí</h3>Prueba a quitar algún filtro.</li>','<li class="empty"><h3>No photos here</h3>Try removing a filter.</li>')
    :T('<li class="empty"><h3>Tu álbum está vacío</h3>Cuando vayas a un sitio, edítalo y añade una foto: aparecerá aquí, ordenada por la fecha de tu visita.</li>','<li class="empty"><h3>Your album is empty</h3>When you visit a place, edit it and add a photo: it will show up here, sorted by the date of your visit.</li>'));
}
function syncControls(){
  $('#q').value=U.q;$('#statusSel').value=U.status;$('#sortSel').value=U.sort;
  document.querySelectorAll('.seg button').forEach(b=>b.classList.toggle('on',b.dataset.view===U.view));
  $('#listView').hidden=U.view!=='list';$('#albumView').hidden=U.view!=='album';$('#locBtn').hidden=$('#nearBtn').hidden=U.view!=='map';
}
function renderAll(){renderCats();renderZoneSel();renderMap();renderList();syncControls();saveUI()}
// Sidebar (wide screens only): open by default, can be folded away.
function applySide(){document.body.classList.toggle('side-off',U.side==='off');setTimeout(()=>map.invalidateSize(),0)}
function setView(v){if(!['map','list','album'].includes(v))v='map';U.view=v;syncControls();saveUI();if(v==='map')setTimeout(()=>map.invalidateSize(),0)}

/* ---------- Bottom sheet & place detail ---------- */
function openSheet(html,keepScroll){const s=$('#sheet'),y=s.scrollTop;s.dataset.pid='';s.innerHTML='<div class="grab"></div>'+html;s.scrollTop=keepScroll?y:0;s.classList.add('on');$('#back').classList.add('on');armed=null}
function closeSheet(){$('#sheet').classList.remove('on');$('#back').classList.remove('on')}
$('#back').onclick=closeSheet;

function gmapsUrl(p){
  if(p.gmaps)return okUrl(p.gmaps);
  const q=[p.name,p.address,p.city].filter(Boolean).join(', ');
  return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q||(p.lat+','+p.lng));
}
const srcLabel=u=>/tiktok\./i.test(u)?T('Ver el TikTok donde lo descubrí','See the TikTok where I found it'):/instagram\./i.test(u)?T('Ver el reel donde lo descubrí','See the reel where I found it'):/youtu/i.test(u)?T('Ver el vídeo donde lo descubrí','See the video where I found it'):T('Ver dónde lo descubrí','See where I found it');
function openDetail(id){
  const p=D.places.find(x=>x.id===id);if(!p)return;const c=cat(p.cat),d=dd(p);
  const web=okUrl(p.web),src=okUrl(p.source),dir=p.lat!=null?`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`:'';
  openSheet(`
    ${hero(c,PH.get(p.id))}
    <span class="badge" style="--c:${esc(c.color)}">${esc(emo(c))} ${esc(c.name)}</span>
    <h2>${esc(p.name)}</h2>
    <p class="sub">${esc([p.address,p.city,p.country].filter(Boolean).join(' · ')||T('Sin dirección','No address'))}${d<Infinity?T(' · a ',' · ')+fmtD(d)+T('',' away'):''}</p>
    ${p.hours?(o=>`<details class="hours"><summary>${o?`<span class="oh ${o.open?'on':''}">${esc(o.text)}</span>`:T('🕒 Horario','🕒 Opening hours')}</summary><p>${esc(p.hours).replace(/;\s*/g,'<br>')}</p><small>${T('Según OpenStreetMap. Puede no estar al día: si importa, confírmalo en Google Maps.','From OpenStreetMap. It may be out of date: if it matters, check Google Maps.')}</small></details>`)(openState(p)):''}
    <div class="rate" data-id="${esc(p.id)}">${[1,2,3,4,5].map(i=>`<button data-r="${i}" class="${i<=(p.rating||0)?'f':''}" aria-label="${i} ${T('estrellas','stars')}">★</button>`).join('')}</div>
    <div class="tog" id="d-status">${[['want',T('Pendiente','To visit')],['been',T('Ya he ido','Been there')]].map(([v,t])=>`<button data-status="${v}" class="${p.status===v?'on':''}">${t}</button>`).join('')}</div>
    ${p.status==='been'?`<div class="diary"><span>${p.visited?T('📅 Fuiste el ','📅 You went on ')+esc(fmtDay(p.visited)):T('📅 Sin fecha de visita','📅 No visit date')}</span>
      <div class="tog sm" id="d-again"><span>${T('¿Repetirías?','Would you go back?')}</span>${[['yes',T('👍 Sí','👍 Yes')],['no','👎 No']].map(([v,t])=>`<button data-again="${v}" class="${p.again===v?'on':''}">${t}</button>`).join('')}</div></div>`:''}
    ${p.who?`<button class="who" id="d-who">${T('👤 Te lo recomendó','👤 Recommended by')} <b>${esc(p.who)}</b><small>${T('Ver sus sitios','See their places')}</small></button>`:''}
    ${p.notes?`<div class="notes">${esc(p.notes)}</div>`:''}
    <div class="acts">
      <a class="${web?'':'off'}" href="${esc(web||'#')}" target="_blank" rel="noopener">Web</a>
      <a href="${esc(gmapsUrl(p))}" target="_blank" rel="noopener">Google Maps</a>
      <a class="main ${dir?'':'off'}" href="${esc(dir||'#')}" target="_blank" rel="noopener">${T('Cómo llegar','Directions')}</a>
      ${src?`<a class="wide" href="${esc(src)}" target="_blank" rel="noopener">${esc(srcLabel(src))}</a>`:''}
    </div>
    <div class="row"><button class="btn" data-act="edit">${T('Editar','Edit')}</button><button class="btn danger" data-act="del">${T('Borrar','Delete')}</button></div>`);
  const s=$('#sheet');s.dataset.pid=id;
  // Places saved before hours were stored: look them up once, in the background.
  if(!p.hours&&!p._h&&p.lat!=null&&p.name){p._h=1;nomNear(p.name,p.lat,p.lng).then(r=>{const h=r&&r.extratags&&r.extratags.opening_hours;
    if(h&&!p.hours){p.hours=h;save();renderList();if(s.classList.contains('on')&&s.dataset.pid===id)openDetail(id)}else save()}).catch(()=>{})}
  s.querySelectorAll('.rate button').forEach(b=>b.onclick=()=>{const r=+b.dataset.r;p.rating=p.rating===r?0:r;save();renderAll();openDetail(id)});
  s.querySelectorAll('#d-status button').forEach(b=>b.onclick=()=>{p.status=b.dataset.status;if(p.status==='been'&&!p.visited)p.visited=today();save();renderAll();openDetail(id)});
  s.querySelectorAll('#d-again button').forEach(b=>b.onclick=()=>{p.again=p.again===b.dataset.again?'':b.dataset.again;save();openDetail(id)});
  const w=$('#d-who');if(w)w.onclick=()=>{U.q=p.who;U.sort='who';closeSheet();setView('list');renderAll()};
  s.querySelector('[data-act=edit]').onclick=()=>{draft=JSON.parse(JSON.stringify(p));draft._catAuto=false;openForm()};
  const del=s.querySelector('[data-act=del]');
  del.onclick=()=>{if(armed!=='del'){armed='del';del.textContent=T('Toca otra vez para borrar','Tap again to delete');return}D.places=D.places.filter(x=>x.id!==id);save();setPhoto(id,null);closeSheet();renderAll();toast(T('Sitio borrado','Place deleted'))};
}

/* ---------- Geodata: OpenStreetMap lookups ---------- */
// OSM "key:value" tags → category ids, in order of preference (the first one the user has is used).
// First matching rule wins, so specific rules go first.
const OSM_CAT=[
  ['rest',/^amenity:(restaurant|fast_food|food_court)$/],
  ['bar',/^amenity:(bar|pub|biergarten|nightclub)$/],
  ['cafe',/^amenity:cafe$|^shop:(coffee|tea)$/],
  ['dulces cafe',/^amenity:ice_cream$|^shop:(pastry|confectionery|chocolate|bakery)$/],
  ['vintage tienda',/^shop:(second_hand|antiques|charity|vintage)$/],
  ['libreria tienda',/^shop:books$/],
  ['mercadillo tienda',/^amenity:marketplace$/],
  ['mirador naturaleza',/^tourism:viewpoint$/],
  ['museo',/^tourism:(museum|gallery)$|^amenity:(arts_centre|theatre)$|^historic:/],
  ['atraccion museo',/^tourism:(attraction|theme_park|zoo|aquarium)$|^leisure:(water_park|escape_game|amusement_arcade)$/],
  ['playa naturaleza',/^natural:beach$|^leisure:beach_resort$/],
  ['naturaleza',/^leisure:(park|garden|nature_reserve)$|^natural:|^boundary:(national_park|protected_area)$/],
  ['alojamiento',/^tourism:(hotel|hostel|guest_house|apartment|motel|camp_site)$/],
  ['taller',/^craft:|^shop:craft$|^amenity:(studio|workshop)$/],
  ['tienda',/^shop:/]];
function catFromOsm(k,v){const s=k+':'+v;for(const [ids,re] of OSM_CAT)if(re.test(s)){const id=ids.split(' ').find(id=>D.cats.some(c=>c.id===id));if(id)return id}return null}
function adminFrom(a){
  return {address:[a.road||a.pedestrian||a.square||a.footway,a.house_number].filter(Boolean).join(' '),
    city:a.city||a.town||a.village||a.municipality||'',region:a.state||a.province||'',country:a.country||''};
}
const NOM='https://nominatim.openstreetmap.org';
async function getJSON(u){const r=await fetch(u);if(!r.ok)throw new Error(r.status);return r.json()}
// Nominatim asks for at most 1 request per second: calls queue up behind each other.
let nomNext=0;
async function nomGet(u){const now=Date.now(),wait=Math.max(0,nomNext-now);nomNext=now+wait+1100;if(wait)await sleep(wait);return getJSON(u)}
// Photon: fast search biased towards a point. Returns local names, so admin areas are filled later by Nominatim in Spanish.
async function photon(q,b){
  const j=await getJSON(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${b.lat}&lon=${b.lng}&limit=6`);
  return (j.features||[]).map(f=>{const p=f.properties;return{name:p.name||q,lat:f.geometry.coordinates[1],lng:f.geometry.coordinates[0],
    address:[p.street,p.housenumber].filter(Boolean).join(' '),city:p.city||p.town||p.village||'',cat:catFromOsm(p.osm_key,p.osm_value)}});
}
// Nominatim: the named place within ~400 m of a point, with extra tags (website).
async function nomNear(name,lat,lng){
  const d=.004,vb=[lng-d,lat+d,lng+d,lat-d].join(',');
  const j=await nomGet(`${NOM}/search?format=jsonv2&limit=1&addressdetails=1&extratags=1&accept-language=${LANG}&bounded=1&viewbox=${vb}&q=${encodeURIComponent(name)}`);
  return j[0]||null;
}
const nomReverse=(lat,lng)=>nomGet(`${NOM}/reverse?format=jsonv2&addressdetails=1&extratags=1&accept-language=${LANG}&zoom=18&lat=${lat}&lon=${lng}`);

/* ---------- Add / edit form ---------- */
function parseGmaps(url){
  // Extracts coordinates and the place name from a full Google Maps URL.
  // Short links (maps.app.goo.gl) carry neither and cannot be resolved from the browser.
  const out={};let m;
  if(m=url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/))[out.lat,out.lng]=[+m[1],+m[2]];
  else if(m=url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/))[out.lat,out.lng]=[+m[1],+m[2]];
  else if(m=url.match(/[?&](?:q|query|ll|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/))[out.lat,out.lng]=[+m[1],+m[2]];
  if(m=url.match(/\/place\/([^/@?]+)/)||url.match(/[?&](?:q|query)=([^&]+)/)){try{const n=decodeURIComponent(m[1].replace(/\+/g,' '));if(!/^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(n))out.name=n}catch(e){}}
  return out;
}
// What the Google Maps share sheet copies: "Name\n[address]\nhttps://maps.app.goo.gl/…" or just the URL.
function splitPaste(t){
  const i=t.search(/https?:\/\//);if(i<0)return null;
  const url=t.slice(i).trim().split(/\s/)[0],lines=t.slice(0,i).split(/\n/).map(x=>x.trim()).filter(Boolean);
  const first=(lines[0]||'').split(' · ');
  return {url,name:first[0]||'',hint:first[1]||lines[1]||''};
}
function newDraft(){
  return {id:null,name:'',cat:U.cats.length===1?U.cats[0]:'otro',rating:0,status:'want',web:'',gmaps:'',source:'',notes:'',
    address:'',city:'',region:'',country:'',lat:null,lng:null,who:'',visited:'',again:'',hours:'',_catAuto:U.cats.length!==1,_auto:''};
}
const setAuto=(msg,busy)=>{draft._auto=msg;draft._busy=!!busy;const el=$('#f-auto');if(el){el.textContent=msg;el.hidden=!msg;el.classList.toggle('busy',!!busy)}};

// Fills the empty fields of the draft from OpenStreetMap around its coordinates.
async function enrich(){
  const p=draft,got=[];if(!p||p.lat==null)return got;
  const set=(k,v,label)=>{if(v&&!p[k]){p[k]=v;if(label&&!got.includes(label))got.push(label)}};
  let hit=null;
  if(p.name){try{hit=await nomNear(p.name,p.lat,p.lng)}catch(e){}}
  let info=hit;
  if(!info){await sleep(1000);try{info=await nomReverse(p.lat,p.lng)}catch(e){}}  // Nominatim asks for max 1 request/s
  if(!info||draft!==p)return got;
  const a=adminFrom(info.address||{});
  set('address',a.address,'dirección');set('city',a.city,'ciudad');set('region',a.region);set('country',a.country,'país');
  const t=info.extratags||{};
  set('web',t.website||t['contact:website']||t.url||t['contact:instagram'],'web');
  set('hours',t.opening_hours,'horario');
  const c=catFromOsm(info.category,info.type);
  if(c&&p._catAuto&&p.cat!==c){p.cat=c;got.push('tipo')}
  if(!p.name&&info.name){p.name=info.name;got.push('nombre')}
  return got;
}
async function autoFill(){
  const p=draft;if(!p||p.lat==null)return;
  setAuto(T('Buscando los datos del sitio…','Looking up the place…'),true);
  const got=await enrich();if(draft!==p)return;
  draft._auto=got.length||p.address?T('Datos completados desde OpenStreetMap. Revisa que esté todo bien.','Details filled in from OpenStreetMap. Check that everything is right.'):T('Ubicación puesta. El resto de datos no aparece en OpenStreetMap: complétalos a mano.','Location set. The other details are not in OpenStreetMap: fill them in yourself.');
  draft._busy=false;openForm(true);
}
let lastPaste='';
async function fromGoogle(text){
  const s=splitPaste(text);if(!s||s.url===lastPaste)return;lastPaste=s.url;
  const p=draft,g=parseGmaps(s.url);
  p.gmaps=s.url;
  if(!p.name)p.name=g.name||s.name;
  if(g.lat!=null){p.lat=g.lat;p.lng=g.lng}
  openForm(true);
  if(p.lat==null){
    // Short link: no coordinates, so find the place by its name near you.
    if(!p.name){setAuto(T('Este enlace corto no trae el nombre del sitio. Escríbelo y pulsa Buscar.','This short link does not include the place name. Type it and tap Search.'));return}
    setAuto(T('Buscando “','Searching for “')+p.name+'”…',true);
    let items=[];
    try{items=await photon(s.hint?p.name+' '+s.hint:p.name,bias());if(!items.length&&s.hint)items=await photon(p.name,bias())}catch(e){}
    if(draft!==p)return;
    if(!items.length){setAuto(T('No lo encuentro en OpenStreetMap. Busca la dirección o usa “Elegir en el mapa”.','I cannot find it in OpenStreetMap. Search for the address or use “Pick on the map”.'));return}
    applyItem(items[0]);p._alts=items.slice(1);
  }
  await autoFill();
}
// Pasted or shared text: a video link (reel, TikTok…) goes to "Dónde lo descubriste",
// a map link fills the place, and plain text is searched as the place's name.
const SOCIAL=/^https?:\/\/([^/]+\.)?(instagram\.com|tiktok\.com|youtube\.com|youtu\.be|facebook\.com|fb\.watch|threads\.net|pinterest\.[a-z.]+|pin\.it|x\.com|twitter\.com)\//i;
function takeText(t){
  const p=draft;t=(t||'').trim();if(!p||!t)return;
  const soc=(t.match(/https?:\/\/\S+/g)||[]).find(u=>SOCIAL.test(u)),rest=(soc?t.replace(soc,' '):t).trim();
  if(soc){p.source=soc;$('#f-gmaps').value=''}
  if(/https?:\/\//.test(rest)){openForm(true);fromGoogle(rest);return}
  if(soc){
    const saved=T('Enlace del vídeo guardado en «Dónde lo descubriste».','Video link saved in “Where you found it”.');
    p._auto=p.lat!=null?saved:saved+T(' Ahora dime qué sitio es: pega su enlace de Google Maps o búscalo por el nombre en Ubicación.',' Now tell me which place it is: paste its Google Maps link or search for it by name under Location.');
    p._busy=false;openForm(true);return;
  }
  // Plain text (e.g. a name shared from a note): use it as the name and search for it.
  if(!p.name)p.name=rest.split('\n')[0].slice(0,120);
  openForm(true);$('#geoQ').value=p.name;geoSearch();
}
function applyItem(it){
  Object.assign(draft,{lat:+it.lat.toFixed(6),lng:+it.lng.toFixed(6)});
  if(!draft.address)draft.address=it.address;if(!draft.city)draft.city=it.city;
  if(!draft.name)draft.name=it.name;
  if(it.cat&&draft._catAuto)draft.cat=it.cat;
}
function openForm(keep){
  const p=draft,has=p.lat!=null,alts=p._alts||[];
  openSheet(`
    <h2>${p.id?T('Editar sitio','Edit place'):T('Nuevo sitio','New place')}</h2>
    <form id="f" novalidate>
      <div class="lrow"><label for="f-gmaps">${T('Enlace de Google Maps, Instagram o TikTok','Google Maps, Instagram or TikTok link')}</label>${navigator.clipboard&&navigator.clipboard.readText?`<button type="button" class="btn" id="f-paste">${T('📋 Pegar','📋 Paste')}</button>`:''}</div>
      <textarea id="f-gmaps" rows="2" placeholder="${T('Pega aquí lo que copias con Compartir y relleno el resto','Paste what you copy with Share and I will fill in the rest')}">${esc(p.gmaps)}</textarea>
      <p class="auto ${p._busy?'busy':''}" id="f-auto" role="status"${p._auto?'':' hidden'}>${esc(p._auto)}</p>
      ${alts.length?`<p class="hint">${T('¿No es este? Otros resultados:','Not this one? Other results:')}</p><ul id="altRes">${alts.map((it,i)=>`<li><button type="button" data-a="${i}"><b>${esc(it.name)}</b>${esc([it.address,it.city].filter(Boolean).join(', '))}</button></li>`).join('')}</ul>`:''}

      <label>${T('Foto','Photo')}</label>
      ${hero(cat(p.cat),p._photo!==undefined?p._photo:PH.get(p.id),'small')}
      <div class="row" style="margin-top:8px"><label class="btn" for="f-photo" style="margin:0">${(p._photo!==undefined?p._photo:PH.get(p.id))?T('Cambiar foto','Change photo'):T('Añadir foto','Add photo')}</label>${(p._photo!==undefined?p._photo:PH.get(p.id))?`<button type="button" class="btn danger" id="f-nophoto">${T('Quitar foto','Remove photo')}</button>`:''}</div>
      <input type="file" id="f-photo" accept="image/*" hidden>
      <p class="hint">${T('Si no pones foto, se muestra el dibujo de su tipo.','Without a photo, its type\'s illustration is shown.')}</p>

      <label for="f-name">${T('Nombre','Name')}</label>
      <input id="f-name" data-f="name" value="${esc(p.name)}" placeholder="${T('Ej. La Trastienda Vintage','E.g. The Corner Café')}" autocomplete="off">

      <label for="f-cat">${T('Tipo','Type')}</label>
      <div class="row" style="margin-top:0"><select id="f-cat">${D.cats.map(c=>`<option value="${esc(c.id)}"${p.cat===c.id?' selected':''}>${esc(emo(c)+' '+c.name)}</option>`).join('')}</select><button type="button" class="btn" id="f-newcat" style="flex:none">${T('+ Nuevo','+ New')}</button></div>
      <div class="row erow" id="f-catbox" hidden><button type="button" class="ebtn" id="f-cate" data-v="📍" aria-label="${T('Elegir emoji','Choose emoji')}">📍</button><input id="f-catname" placeholder="${T('Nombre del tipo nuevo','Name of the new type')}" autocomplete="off"><button type="button" class="btn main" id="f-catadd" style="flex:none">${T('Crear','Create')}</button></div>
      ${emojiGrid()}

      <label>${T('Ubicación','Location')}</label>
      <div class="loc ${has?'ok':''}">${has?esc(p.address||T('Ubicación guardada','Location saved')):T('Todavía sin ubicación','No location yet')}</div>
      <div class="row"><input id="geoQ" type="search" placeholder="${T('Busca el nombre o la dirección','Search by name or address')}" value="${esc(p.name)}"><button type="button" class="btn main" id="geoGo" style="flex:none">${T('Buscar','Search')}</button></div>
      <ul id="geoRes"></ul>
      <div class="row"><button type="button" class="btn" id="pickMap">${T('Elegir en el mapa','Pick on the map')}</button><button type="button" class="btn" id="useMe">${T('Estoy aquí','I am here')}</button></div>
      <div class="trio">
        <div><label for="f-city">${T('Ciudad','City')}</label><input id="f-city" data-f="city" value="${esc(p.city)}"></div>
        <div><label for="f-region">${T('Región','Region')}</label><input id="f-region" data-f="region" value="${esc(p.region)}"></div>
        <div><label for="f-country">${T('País','Country')}</label><input id="f-country" data-f="country" value="${esc(p.country)}"></div>
      </div>

      <label for="f-web">${T('Página web o Instagram','Website or Instagram')}</label>
      <input id="f-web" data-f="web" type="url" value="${esc(p.web)}" placeholder="https://…" inputmode="url">

      <label for="f-hours">${T('Horario','Opening hours')}</label>
      <input id="f-hours" data-f="hours" value="${esc(p.hours)}" placeholder="Mo-Fr 09:00-14:00,17:00-20:00; Sa 10:00-14:00; Su off" autocomplete="off">
      <p class="hint">${T('Se rellena solo desde OpenStreetMap cuando lo tiene. Días: Mo Tu We Th Fr Sa Su.','Filled in from OpenStreetMap when it has them. Days: Mo Tu We Th Fr Sa Su.')}</p>

      <label for="f-source">${T('Dónde lo descubriste','Where you found it')}</label>
      <input id="f-source" data-f="source" type="url" value="${esc(p.source)}" placeholder="${T('Enlace al reel, TikTok o post','Link to the reel, TikTok or post')}" inputmode="url">

      <label for="f-who">${T('Quién te lo recomendó','Who recommended it')}</label>
      <input id="f-who" data-f="who" list="f-people" value="${esc(p.who)}" placeholder="${T('Ej. Laura, mi hermana, @cuenta','E.g. Laura, my sister, @account')}" autocomplete="off">
      <datalist id="f-people">${people().map(n=>`<option value="${esc(n)}">`).join('')}</datalist>

      <label>${T('Valoración','Rating')}</label>
      <div class="rate" id="f-rate">${[1,2,3,4,5].map(i=>`<button type="button" data-r="${i}" class="${i<=(p.rating||0)?'f':''}" aria-label="${i} ${T('estrellas','stars')}">★</button>`).join('')}</div>
      <div class="tog" id="f-status">${[['want',T('Pendiente','To visit')],['been',T('Ya he ido','Been there')]].map(([v,t])=>`<button type="button" data-status="${v}" class="${p.status===v?'on':''}">${t}</button>`).join('')}</div>
      <div id="f-diary"${p.status==='been'?'':' hidden'}>
        <label for="f-visited">${T('Fecha de la visita','Date of the visit')}</label>
        <input id="f-visited" data-f="visited" type="date" value="${esc(p.visited)}" max="${today()}">
        <label>${T('¿Repetirías?','Would you go back?')}</label>
        <div class="tog" id="f-again">${[['yes',T('👍 Sí','👍 Yes')],['no','👎 No']].map(([v,t])=>`<button type="button" data-again="${v}" class="${p.again===v?'on':''}">${t}</button>`).join('')}</div>
      </div>

      <label for="f-notes">${T('Notas','Notes')}</label>
      <textarea id="f-notes" data-f="notes" rows="3" placeholder="${T('Qué pedir, horarios, con quién ir…','What to order, when to go, who to go with…')}">${esc(p.notes)}</textarea>

      <div class="row" style="margin-top:20px"><button type="button" class="btn" id="f-cancel">${T('Cancelar','Cancel')}</button><button type="submit" class="btn main">${T('Guardar','Save')}</button></div>
    </form>`,keep);
  const s=$('#sheet');
  s.querySelectorAll('[data-f]').forEach(el=>el.addEventListener('input',()=>{draft[el.dataset.f]=el.value}));
  let deb;
  $('#f-gmaps').addEventListener('input',e=>{const v=e.target.value;clearTimeout(deb);
    if(!v.trim()){draft.gmaps='';lastPaste='';return}
    deb=setTimeout(()=>{if(/https?:\/\//.test(v))takeText(v);else draft.gmaps=v.trim()},400)});
  s.querySelectorAll('#altRes button').forEach(b=>b.onclick=()=>{const it=alts[+b.dataset.a];
    Object.assign(draft,{address:'',city:'',region:'',country:'',web:draft.web});draft.lat=null;applyItem(it);draft._alts=[];openForm(true);autoFill()});
  $('#f-cat').onchange=e=>{draft.cat=e.target.value;draft._catAuto=false};
  wireEmoji(s);
  $('#f-newcat').onclick=()=>{$('#f-catbox').hidden=false;$('#f-catname').focus()};
  $('#f-catadd').onclick=()=>{const v=$('#f-catname').value.trim();if(!v)return;
    const c=addCat(v,$('#f-cate').dataset.v);
    draft.cat=c.id;draft._catAuto=false;openForm(true);toast(T('Tipo “'+v+'” creado','Type “'+v+'” created'))};
  s.querySelectorAll('#f-rate button').forEach(b=>b.onclick=()=>{const r=+b.dataset.r;draft.rating=draft.rating===r?0:r;s.querySelectorAll('#f-rate button').forEach(x=>x.classList.toggle('f',+x.dataset.r<=draft.rating))});
  s.querySelectorAll('#f-status button').forEach(b=>b.onclick=()=>{draft.status=b.dataset.status;s.querySelectorAll('#f-status button').forEach(x=>x.classList.toggle('on',x===b));
    const been=draft.status==='been';$('#f-diary').hidden=!been;if(been&&!draft.visited){draft.visited=today();$('#f-visited').value=draft.visited}});
  s.querySelectorAll('#f-again button').forEach(b=>b.onclick=()=>{draft.again=draft.again===b.dataset.again?'':b.dataset.again;s.querySelectorAll('#f-again button').forEach(x=>x.classList.toggle('on',x.dataset.again===draft.again))});
  const pa=$('#f-paste');if(pa)pa.onclick=async()=>{let t='';try{t=await navigator.clipboard.readText()}catch(e){}
    if(t.trim())takeText(t);else toast(T('No hay nada copiado. Copia el enlace con Compartir → Copiar enlace','Nothing copied. Copy the link with Share → Copy link'))};
  $('#geoGo').onclick=geoSearch;
  $('#geoQ').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();geoSearch()}});
  $('#pickMap').onclick=startPick;
  $('#useMe').onclick=()=>locate(()=>{draft.lat=+me.lat.toFixed(6);draft.lng=+me.lng.toFixed(6);openForm(true);autoFill()});
  $('#f-photo').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
    try{draft._photo=await shrink(f);openForm(true)}catch(err){toast(T('No he podido leer esa imagen','Could not read that image'))}};
  const np=$('#f-nophoto');if(np)np.onclick=()=>{draft._photo=null;openForm(true)};
  $('#f-cancel').onclick=()=>{closeSheet();draft=null};
  $('#f').onsubmit=e=>{e.preventDefault();saveDraft()};
}
function saveDraft(){
  const p=draft;p.name=(p.name||'').trim();
  if(!p.name){toast(T('Ponle un nombre','Give it a name'));$('#f-name').focus();return}
  const photo=p._photo;
  ['_catAuto','_auto','_busy','_alts','_c','_photo'].forEach(k=>delete p[k]);
  ['city','region','country'].forEach(k=>p[k]=(p[k]||'').trim());
  if(p.id){const i=D.places.findIndex(x=>x.id===p.id);if(i>-1)D.places[i]=p}
  else{p.id=uid();p.created=Date.now();D.places.push(p)}
  if(photo!==undefined){setPhoto(p.id,photo);p.photoV=photo?Date.now():0;D.sync.have[p.id]=p.photoV}
  save();closeSheet();renderAll();
  if(p.lat!=null&&U.view==='map')map.setView([p.lat,p.lng],Math.max(map.getZoom(),15));
  toast(p.lat!=null?T('Guardado','Saved'):T('Guardado sin ubicación: solo saldrá en la lista','Saved without a location: it will only show in the list'));
  draft=null;lastPaste='';
}

/* Manual place search: Photon biased to your position or the visible map, with Nominatim as fallback */
async function geoSearch(){
  const q=$('#geoQ').value.trim(),res=$('#geoRes');if(!q)return;
  res.innerHTML=`<li class="hint">${T('Buscando…','Searching…')}</li>`;
  let items=[];
  try{items=await photon(q,bias())}catch(e){}
  if(!items.length){try{
    const j=await getJSON(`${NOM}/search?format=jsonv2&limit=6&addressdetails=1&accept-language=${LANG}&q=${encodeURIComponent(q)}`);
    items=j.map(x=>{const a=adminFrom(x.address||{});return{name:x.name||q,lat:+x.lat,lng:+x.lon,address:a.address,city:a.city,cat:catFromOsm(x.category,x.type)}});
  }catch(e){}}
  if(!items.length){res.innerHTML=`<li class="hint">${T('Sin resultados. Prueba con la dirección o usa “Elegir en el mapa”.','No results. Try the address or use “Pick on the map”.')}</li>`;return}
  res.innerHTML=items.map((it,i)=>`<li><button type="button" data-i="${i}"><b>${esc(it.name)}</b>${esc([it.address,it.city].filter(Boolean).join(', '))}</button></li>`).join('');
  res.querySelectorAll('button').forEach(b=>b.onclick=()=>{
    Object.assign(draft,{address:'',city:'',region:'',country:''});applyItem(items[+b.dataset.i]);openForm(true);autoFill()});
}

/* Fill city/region/country for places saved before those fields existed (max 25 per visit, 1 request/s). */
async function backfill(){
  const todo=D.places.filter(p=>p.lat!=null&&!p.country).slice(0,25);
  for(const p of todo){
    try{const a=adminFrom((await nomReverse(p.lat,p.lng)).address||{});['city','region','country'].forEach(k=>{if(!p[k]&&a[k])p[k]=a[k]});save()}catch(e){}
    await sleep(1100);
  }
  if(todo.length)renderAll();
}

/* ---------- Cloud sync (Supabase) ----------
 * Local-first: the app always reads and writes local data, then syncs in the background.
 * Tables `places` and `categories` (one row per item, keyed by user_id + id) and the private
 * `photos` bucket (<user_id>/<place_id>.jpg) are protected by Row Level Security: each user
 * can only reach their own rows and files. See supabase/schema.sql.
 * Sync = pull everything and merge by `updated` (last write wins), then push what differs
 * from the last pushed version, with deletions sent as tombstones (deleted = true).
 */
const CFG=window.MIS_SITIOS_CONFIG||{};
// `var` so save() can safely call scheduleSync() before this section has run.
var sb=null,session=null,syncing=false,again=false,syncT=null,syncErr=false;
try{if(CFG.supabaseUrl&&CFG.supabaseKey&&window.supabase)sb=window.supabase.createClient(CFG.supabaseUrl,CFG.supabaseKey,{auth:{flowType:'pkce',persistSession:true,detectSessionInUrl:true}})}catch(e){sb=null}
const PLACE_COLS=['name','cat','rating','status','web','gmaps','source','notes','address','city','region','country','lat','lng','who','visited','again','hours'];
const rowP=p=>{const r={user_id:session.user.id,id:p.id,photo_v:p.photoV||0,created:p.created||0,updated:p.updated||0,deleted:false};PLACE_COLS.forEach(k=>r[k]=p[k]??null);r.rating=p.rating||0;r.status=p.status||'want';r.name=p.name||'';return r};
const placeFromRow=r=>{const p={id:r.id,photoV:+r.photo_v||0,created:+r.created||0,updated:+r.updated||0};PLACE_COLS.forEach(k=>p[k]=r[k]??(k==='lat'||k==='lng'?null:''));p.rating=r.rating||0;p.status=r.status||'want';return p};
const rowC=(c,i)=>({user_id:session.user.id,id:c.id,name:c.name||'',color:c.color||'#94a3b8',emoji:c.emoji||'📍',position:i,updated:c.updated||0,deleted:false});
const catFromRow=r=>({id:r.id,name:r.name,color:r.color,emoji:r.emoji||'📍',pos:r.position,updated:+r.updated||0});
const photoPath=id=>`${session.user.id}/${id}.jpg`;
const blobToDataURL=b=>new Promise((res,rej)=>{const f=new FileReader();f.onload=()=>res(f.result);f.onerror=rej;f.readAsDataURL(b)});

async function pull(){
  const S=D.sync;
  const [{data:cats,error:e1},{data:places,error:e2}]=await Promise.all([sb.from('categories').select('*'),sb.from('places').select('*')]);
  if(e1||e2)throw e1||e2;
  let catsChanged=false;
  for(const [t,rows,list,from] of [['c',cats,()=>D.cats,catFromRow],['p',places,()=>D.places,placeFromRow]]){
    for(const r of rows){
      const arr=list(),i=arr.findIndex(o=>o.id===r.id),local=i>-1?arr[i]:null;
      if(local&&(local.updated||0)>(+r.updated||0))continue;           // local edit is newer: it will be pushed
      if(!local&&S.pushed[t][r.id]&&!r.deleted)continue;               // deleted here, not pushed yet
      if(r.deleted){if(local){arr.splice(i,1);if(t==='p'){PH.delete(r.id);photoDB.del(r.id).catch(()=>{})}}delete S.pushed[t][r.id];continue}
      const o=from(r);if(i>-1)arr[i]=o;else arr.push(o);
      S.seen[t][o.id]=S.pushed[t][o.id]=sig(o);if(t==='c')catsChanged=true;
      if(t==='p'){S.ph[o.id]=o.photoV;if(!o.photoV&&PH.has(o.id)){PH.delete(o.id);photoDB.del(o.id).catch(()=>{});delete S.have[o.id]}}
    }
  }
  if(catsChanged){D.cats.sort((a,b)=>(a.pos??1e9)-(b.pos??1e9));D.cats.forEach((c,i)=>{c.pos=i;S.seen.c[c.id]=sig(c)})}
  // Download photos we do not have in their latest version.
  for(const p of D.places)if(p.photoV&&S.have[p.id]!==p.photoV){
    const {data,error}=await sb.storage.from('photos').download(photoPath(p.id));
    if(!error&&data){await setPhoto(p.id,await blobToDataURL(data));S.have[p.id]=p.photoV}
  }
}
async function push(){
  const S=D.sync,now=Date.now();
  // Photos first, so a row never points to a file that is not there yet.
  for(const p of D.places){
    const v=p.photoV||0;if((S.ph[p.id]||0)===v)continue;
    if(v&&PH.has(p.id)){const blob=await (await fetch(PH.get(p.id))).blob();const {error}=await sb.storage.from('photos').upload(photoPath(p.id),blob,{upsert:true,contentType:'image/jpeg'});if(error)throw error}
    else if(!v){await sb.storage.from('photos').remove([photoPath(p.id)])}
    S.ph[p.id]=v;
  }
  for(const [t,table,arr,toRow] of [['c','categories',D.cats,rowC],['p','places',D.places,rowP]]){
    const live=new Set(arr.map(o=>o.id));
    const rows=arr.map((o,i)=>[o,i]).filter(([o])=>S.pushed[t][o.id]!==sig(o)).map(([o,i])=>toRow(o,i));
    const gone=Object.keys(S.pushed[t]).filter(id=>!live.has(id));
    const tomb=gone.map(id=>({user_id:session.user.id,id,deleted:true,updated:now}));
    if(!rows.length&&!tomb.length)continue;
    const {error}=await sb.from(table).upsert([...rows,...tomb],{onConflict:'user_id,id'});if(error)throw error;
    arr.forEach(o=>S.pushed[t][o.id]=sig(o));
    for(const id of gone){delete S.pushed[t][id];if(t==='p'&&S.ph[id]){await sb.storage.from('photos').remove([photoPath(id)]);delete S.ph[id]}}
  }
}
async function sync(){
  if(!sb||!session)return;
  if(syncing){again=true;return}
  syncing=true;
  try{
    await pull();await push();
    D.sync.last=Date.now();try{localStorage.setItem(KEY,JSON.stringify(D))}catch(e){}
    syncErr=false;renderAll();
  }catch(e){if(!syncErr)toast(T('No se ha podido sincronizar. Lo reintentaré.','Could not sync. I will try again.'));syncErr=true}
  finally{syncing=false;if(again){again=false;scheduleSync()}}
}
function scheduleSync(){if(!sb||!session)return;clearTimeout(syncT);syncT=setTimeout(sync,1200)}
async function onSession(s){
  const was=session&&session.user.id;session=s;
  if(!s)return;
  if(D.sync.owner&&D.sync.owner!==s.user.id){  // another account used this device before: start clean
    D=fresh();D.sync=SYNC0();PH.clear();await photoDB.clear().catch(()=>{});
  }
  D.sync.owner=s.user.id;
  if(was!==s.user.id){renderAll();sync()}
}
async function signIn(){
  const {error}=await sb.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname}});
  if(error)toast(T('No se ha podido iniciar sesión','Could not sign in'));
}
async function signOut(){
  try{await sb.auth.signOut()}catch(e){}
  session=null;D=fresh();D.sync=SYNC0();PH.clear();await photoDB.clear().catch(()=>{});
  try{localStorage.setItem(KEY,JSON.stringify(D))}catch(e){}
  U.cats=[];U.zone='all';renderAll();closeSheet();toast(T('Sesión cerrada','Signed out'));
}
const ago=t=>{if(!t)return T('todavía no','not yet');const m=Math.round((Date.now()-t)/60000);return m<1?T('ahora mismo','just now'):m<60?T(`hace ${m} min`,`${m} min ago`):T(`hace ${Math.round(m/60)} h`,`${Math.round(m/60)} h ago`)};
function accountHTML(){
  if(!sb)return `<p class="hint" style="margin:0">${T('La sincronización en la nube no está configurada en esta copia de la app.','Cloud sync is not set up in this copy of the app.')}</p>`;
  if(!session)return `<p class="hint" style="margin:0 0 8px">${T('Inicia sesión para guardar tus sitios en la nube: no se pierden si borras el navegador y los tienes en todos tus dispositivos.','Sign in to keep your places in the cloud: they are not lost if you clear the browser, and you have them on all your devices.')}</p>
    <button class="btn main" id="s-login" style="width:100%">${T('Continuar con Google','Continue with Google')}</button>`;
  const u=session.user,name=u.user_metadata?.full_name||u.email;
  return `<div class="acct"><b>${esc(name)}</b><small>${esc(u.email||'')}</small><small>${T('Sincronizado','Synced')} ${esc(ago(D.sync.last))}</small></div>
    <div class="row"><button class="btn" id="s-sync">${T('Sincronizar ahora','Sync now')}</button><button class="btn danger" id="s-logout">${T('Cerrar sesión','Sign out')}</button></div>`;
}
function wireAccount(s){
  const li=s.querySelector('#s-login');if(li)li.onclick=signIn;
  const sy=s.querySelector('#s-sync');if(sy)sy.onclick=async()=>{sy.textContent=T('Sincronizando…','Syncing…');await sync();openSettings()};
  const lo=s.querySelector('#s-logout');if(lo)lo.onclick=()=>{if(armed!=='out'){armed='out';lo.textContent=T('¿Seguro? Toca otra vez','Sure? Tap again');toast(T('Se borrarán los datos de este dispositivo; siguen en tu cuenta','The data on this device will be removed; it stays in your account'),4000);return}signOut()};
}
if(sb){
  sb.auth.onAuthStateChange((ev,s)=>{onSession(s);if(s&&/[?&]code=/.test(location.search))history.replaceState(null,'',location.pathname+location.hash)});
  sb.auth.getSession().then(({data})=>onSession(data.session)).catch(()=>{});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleSync()});
  addEventListener('online',scheduleSync);
}

/* ---------- Settings: categories, backup ---------- */
function openSettings(){
  openSheet(`
    <h2>${T('Ajustes','Settings')}</h2>
    <p class="sub">${nPlaces(D.places.length)} ${T(D.places.length===1?'guardado':'guardados','saved')}.</p>
    <h3>${T('Cuenta','Account')}</h3>
    ${accountHTML()}
    <h3>${T('Tipos de sitio (tus listas)','Place types (your lists)')}</h3>
    <div>${D.cats.map((c,i)=>`<div class="mng erow"><button class="ebtn" data-ci="${i}" data-v="${esc(emo(c))}" aria-label="${T('Cambiar emoji','Change emoji')}">${esc(emo(c))}</button><input type="color" data-cc="${i}" value="${esc(c.color)}" aria-label="Color"><input data-cn="${i}" value="${esc(c.name)}" aria-label="${T('Nombre del tipo','Type name')}"><button class="x" data-dc="${i}" aria-label="${T('Borrar tipo','Delete type')}">×</button></div>`).join('')}</div>
    <div class="row erow"><button class="ebtn" id="s-newe" data-v="📍" aria-label="${T('Elegir emoji','Choose emoji')}">📍</button><input id="s-newc" placeholder="${T('Nuevo tipo (ej. Floristerías)','New type (e.g. Florists)')}"><button class="btn" id="s-addc" style="flex:none">${T('Añadir','Add')}</button></div>
    ${emojiGrid()}
    <h3>${T('Guardar desde Instagram, TikTok o Google Maps','Save from Instagram, TikTok or Google Maps')}</h3>
    <p class="hint" style="margin:0">${T('En Android, con la app instalada en la pantalla de inicio, toca <b>Compartir</b> en el reel o en el sitio y elige <b>Mis sitios</b>.<br>En iPhone: toca <b>Compartir → Copiar enlace</b>, abre la app, toca <b>+</b> y luego <b>📋 Pegar</b>.','On Android, with the app installed on your home screen, tap <b>Share</b> on the reel or the place and choose <b>Mis sitios</b>.<br>On iPhone: tap <b>Share → Copy link</b>, open the app, tap <b>+</b> and then <b>📋 Paste</b>.')}</p>
    <h3>${T('Idioma','Language')}</h3>
    <div class="tog" id="s-lang">${[['auto',T('Automático','Automatic')],['es','Español'],['en','English']].map(([k,t])=>`<button data-lang="${k}" class="${(U.lang||'auto')===k?'on':''}">${t}</button>`).join('')}</div>
    <h3>${T('Apariencia','Appearance')}</h3>
    <div class="tog" id="s-theme">${[['auto',T('Automático','Automatic')],['light',T('Claro','Light')],['dark',T('Oscuro','Dark')]].map(([k,t])=>`<button data-th="${k}" class="${U.theme===k?'on':''}">${t}</button>`).join('')}</div>
    <h3>${T('Estilo del mapa','Map style')}</h3>
    <div class="tog" id="s-style">${Object.entries(MAP_STYLES).map(([k,[t]])=>`<button data-st="${k}" class="${U.mapStyle===k?'on':''}">${t}</button>`).join('')}</div>
    <h3>${T('Copia de seguridad','Backup')}</h3>
    <p class="hint" style="margin:0 0 8px">${session?T('Tus sitios ya se guardan en la nube. Esta copia es un extra.','Your places are already saved in the cloud. This copy is an extra.'):T('Sin cuenta, tus sitios solo viven en este navegador. Descarga una copia de vez en cuando.','Without an account, your places only live in this browser. Download a copy now and then.')}</p>
    <div class="row"><button class="btn main" id="s-exp">${T('Descargar copia','Download copy')}</button><button class="btn" id="s-imp">${T('Importar copia','Import copy')}</button></div>
    <div class="row"><button class="btn" id="s-copy">${T('Copiar como texto','Copy as text')}</button><button class="btn danger" id="s-wipe">${T('Borrar todos los sitios','Delete all places')}</button></div>`);
  const s=$('#sheet');
  wireAccount(s);
  s.querySelectorAll('#s-lang button').forEach(b=>b.onclick=()=>{const v=b.dataset.lang;if(v==='auto')delete U.lang;else U.lang=v;saveUI();location.reload()});
  s.querySelectorAll('#s-theme button').forEach(b=>b.onclick=()=>{U.theme=b.dataset.th;saveUI();applyTheme();s.querySelectorAll('#s-theme button').forEach(x=>x.classList.toggle('on',x===b))});
  s.querySelectorAll('#s-style button').forEach(b=>b.onclick=()=>{setMapStyle(b.dataset.st);s.querySelectorAll('#s-style button').forEach(x=>x.classList.toggle('on',x===b))});
  s.querySelectorAll('[data-cn]').forEach(el=>el.onchange=()=>{const v=el.value.trim();if(v){const c=D.cats[+el.dataset.cn];c.name=v;save();renderAll()}});
  wireEmoji(s,(b,v)=>{if(b.dataset.ci!=null){D.cats[+b.dataset.ci].emoji=v;save();renderAll()}});
  s.querySelectorAll('[data-cc]').forEach(el=>el.oninput=()=>{D.cats[+el.dataset.cc].color=el.value;save();renderAll()});
  s.querySelectorAll('[data-dc]').forEach(b=>b.onclick=()=>{if(D.cats.length<2){toast(T('Necesitas al menos un tipo','You need at least one type'));return}
    const c=D.cats[+b.dataset.dc];if(armed!=='c'+c.id){armed='c'+c.id;b.textContent='?';toast(T('Toca otra vez: sus sitios pasarán a otro tipo','Tap again: its places will move to another type'));return}
    D.cats=D.cats.filter(x=>x.id!==c.id);const to=(D.cats.find(x=>x.id==='otro')||D.cats[0]).id;D.places.forEach(p=>{if(p.cat===c.id)p.cat=to});U.cats=U.cats.filter(x=>x!==c.id);save();renderAll();openSettings()});
  $('#s-addc').onclick=()=>{const v=$('#s-newc').value.trim();if(!v)return;addCat(v,$('#s-newe').dataset.v);openSettings()};
  $('#s-exp').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({...D,photos:Object.fromEntries(PH)},null,2)],{type:'application/json'}));a.download=`mis-sitios-${today()}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};
  $('#s-imp').onclick=()=>$('#impFile').click();
  $('#s-copy').onclick=async()=>{try{await navigator.clipboard.writeText(JSON.stringify(D));toast(T('Copiado. Pégalo en una nota para guardarlo','Copied. Paste it into a note to keep it'))}catch(e){toast(T('No se ha podido copiar','Could not copy'))}};
  const w=$('#s-wipe');w.onclick=()=>{if(armed!=='wipe'){armed='wipe';w.textContent=T('¿Seguro? Toca otra vez','Sure? Tap again');return}D.places=[];save();PH.clear();photoDB.clear().catch(()=>{});U.cats=[];U.zone='all';renderAll();closeSheet();toast(T('Sitios borrados','Places deleted'))};
}
$('#impFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const j=JSON.parse(await f.text());if(!Array.isArray(j.places))throw 0;
    const ids=new Map(D.places.map((p,i)=>[p.id,i]));
    j.places.forEach(p=>{if(!p||!p.name)return;if(!p.id)p.id=uid();delete p.lists;if(!j.photos?.[p.id])p.photoV=0;ids.has(p.id)?D.places[ids.get(p.id)]=p:D.places.push(p)});
    (j.cats||[]).forEach(c=>{if(c&&c.id&&!D.cats.some(x=>x.id===c.id))D.cats.push(c)});
    for(const [k,v] of Object.entries(j.photos||{}))if(typeof v==='string'&&v.startsWith('data:image/')){
      await setPhoto(k,v);const p=D.places.find(x=>x.id===k);if(p){if(!p.photoV)p.photoV=Date.now();D.sync.have[k]=p.photoV}}
    save();renderAll();fitAll();closeSheet();toast(T('Importados ','Imported ')+nPlaces(j.places.length));backfill();
  }catch(err){toast(T('Ese archivo no es una copia válida','That file is not a valid backup'))}
};

/* ---------- Nearby: pending places around you ---------- */
// Respects the type filter (e.g. only cafés) but ignores the rest: the question is "what can I visit now?".
function openNear(){
  if(!me){locate(openNear);return}
  const a=D.places.filter(p=>p.status==='want'&&p.lat!=null&&(!U.cats.length||U.cats.includes(p.cat))).sort((x,y)=>dd(x)-dd(y));
  const close=a.filter(p=>dd(p)<=2),openOnes=close.filter(p=>openState(p)?.open),pool=openOnes.length?openOnes:close.length?close:a.slice(0,5);
  openSheet(`<h2>${T('Pendientes cerca','To visit nearby')}</h2>
    <p class="sub">${EN?(a.length?(close.length?`${close.length} ${close.length===1?'place':'places'} to visit within 2 km.`:'Nothing to visit within 2 km. These are the closest.'):'You have no places to visit'+(U.cats.length?' of these types.':'.'))+(openOnes.length?` ${openOnes.length} ${openOnes.length===1?'is':'are'} open now.`:'')+(U.cats.length?' Only the types you have selected.':'')
      :(a.length?(close.length?`${close.length} ${close.length===1?'sitio pendiente':'sitios pendientes'} a menos de 2 km.`:'Nada pendiente a menos de 2 km. Estos son los más cercanos.'):'No tienes sitios pendientes'+(U.cats.length?' de estos tipos.':'.'))+(openOnes.length?` ${openOnes.length} ${openOnes.length===1?'está abierto':'están abiertos'} ahora.`:'')+(U.cats.length?' Solo de los tipos que tienes elegidos.':'')}</p>
    ${a.length?`<div class="row"><button class="btn main" id="n-rand">${T('🎲 Sorpréndeme','🎲 Surprise me')}</button></div>`:''}
    <ul id="n-list" class="cards">${(close.length?close:a).slice(0,close.length?20:5).map(card).join('')}</ul>`);
  const s=$('#sheet');
  s.querySelector('#n-list').onclick=e=>{const b=e.target.closest('[data-id]');if(b)openDetail(b.dataset.id)};
  const r=$('#n-rand');if(r)r.onclick=()=>openDetail(pool[Math.floor(Math.random()*pool.length)].id);
}

/* ---------- Share a selection by link ----------
 * The places (no photos) travel inside the link itself, compressed in the #fragment,
 * so no server is involved and nothing is sent anywhere until the person shares the link.
 */
const b64u=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
const unb64u=t=>Uint8Array.from(atob(t.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
async function packShare(o){
  const raw=new TextEncoder().encode(JSON.stringify(o));
  if(!window.CompressionStream)return 'j'+b64u(raw);
  const z=new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return 'z'+b64u(new Uint8Array(await new Response(z).arrayBuffer()));
}
async function unpackShare(t){
  let bytes=unb64u(t.slice(1));
  if(t[0]==='z'){
    // Read at most 2 MB, so a crafted link cannot exhaust memory.
    const rd=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),parts=[];let n=0;
    for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>2e6){rd.cancel();throw new Error('too big')}parts.push(value)}
    bytes=new Uint8Array(n);let o=0;for(const v of parts){bytes.set(v,o);o+=v.length}
  }else if(t[0]!=='j')throw new Error('format');
  return JSON.parse(new TextDecoder().decode(bytes));
}
const MAX_SHARE=150;
function openShareOut(){
  const a=filtered();if(!a.length){toast(T('No hay sitios que compartir con estos filtros','There are no places to share with these filters'));return}
  openSheet(`<h2>${T('Compartir sitios','Share places')}</h2>
    <p class="sub">${EN?`You are about to share ${a.length>MAX_SHARE?`the first ${MAX_SHARE} of the ${a.length} places`:a.length===1?'the place':`the ${a.length} places`} you see now in the list, with your filters. Whoever opens the link can see them and add them to their app.`
      :`Vas a compartir ${a.length>MAX_SHARE?`los ${MAX_SHARE} primeros de los ${a.length}`:a.length===1?'el sitio':`los ${a.length} sitios`} que ves ahora en la lista, con tus filtros. Quien abra el enlace podrá verlos y añadirlos a su app.`}</p>
    <label for="sh-name">${T('Tu nombre','Your name')}</label>
    <input id="sh-name" value="${esc(U.myName||'')}" placeholder="${T('Para que sepan quién se los recomienda','So they know who is recommending them')}" autocomplete="name">
    <div class="checks" style="margin-top:12px"><label><input type="checkbox" id="sh-notes"> ${T('Incluir mis notas','Include my notes')}</label><label><input type="checkbox" id="sh-rate"> ${T('Incluir mis estrellas','Include my stars')}</label></div>
    <p class="hint">${T('No se comparten tus fotos, ni quién te los recomendó, ni nada de tu cuenta.','Your photos, who recommended them to you and your account are not shared.')}</p>
    <div class="row" style="margin-top:16px"><button class="btn main" id="sh-go">${T('Compartir enlace','Share link')}</button></div>`);
  $('#sh-go').onclick=async()=>{
    const by=$('#sh-name').value.trim().slice(0,60),notes=$('#sh-notes').checked,rate=$('#sh-rate').checked;
    U.myName=by;saveUI();
    const list=a.slice(0,MAX_SHARE),ci=new Map(),c=[];
    const p=list.map(x=>{const k=cat(x.cat);if(!ci.has(x.cat)){ci.set(x.cat,c.length);c.push([k.name,emo(k),k.color])}
      return [x.name,ci.get(x.cat),x.lat,x.lng,x.address||'',x.city||'',x.region||'',x.country||'',x.gmaps||'',x.web||'',x.source||'',notes?x.notes||'':'',rate?x.rating||0:0,x.hours||'']});
    let url;try{url=location.origin+location.pathname+'#s='+await packShare({v:1,by,c,p})}catch(e){toast(T('No se ha podido crear el enlace','Could not create the link'));return}
    const title=(by?by+T(' te recomienda ',' recommends '):T('Te recomiendo ','I recommend '))+nPlaces(list.length);
    if(navigator.share){try{await navigator.share({title,text:title,url});return}catch(e){if(e&&e.name==='AbortError')return}}
    try{await navigator.clipboard.writeText(url);toast(T('Enlace copiado. Pégalo en WhatsApp o donde quieras','Link copied. Paste it in WhatsApp or wherever you like'))}catch(e){toast(T('No se ha podido copiar el enlace','Could not copy the link'))}
  };
}
// Everything in a shared link comes from someone else: validate and trim it before use.
const str=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const num=(v,lo,hi)=>typeof v==='number'&&isFinite(v)&&v>=lo&&v<=hi?v:null;
function readShare(d){
  if(!d||d.v!==1||!Array.isArray(d.p))throw new Error('format');
  const cs=(Array.isArray(d.c)?d.c:[]).slice(0,100).map(x=>Array.isArray(x)?{name:str(x[0],60)||T('Otros','Other'),emoji:firstChar(str(x[1],20))||'📍'}:{name:T('Otros','Other'),emoji:'📍'});
  const ps=d.p.slice(0,MAX_SHARE).filter(Array.isArray).map(x=>{const lat=num(x[2],-90,90),lng=num(x[3],-180,180),ok=lat!=null&&lng!=null;
    return {name:str(x[0],120),c:cs[x[1]]||{name:T('Otros','Other'),emoji:'📍'},lat:ok?lat:null,lng:ok?lng:null,address:str(x[4],200),city:str(x[5],100),region:str(x[6],100),country:str(x[7],100),
      gmaps:str(x[8],2000),web:str(x[9],500),source:str(x[10],500),notes:str(x[11],2000),rating:Math.round(num(x[12],0,5)||0),hours:str(x[13],300)}}).filter(p=>p.name);
  return {by:str(d.by,60),places:ps};
}
const isDup=p=>D.places.some(x=>x.name.toLowerCase()===p.name.toLowerCase()&&(x.lat==null||p.lat==null||dist(x,p)<.3));
function openShareIn(d){
  const {by,places}=d,fresh=places.filter(p=>!isDup(p)),who=by||T('Alguien','Someone');
  if(!places.length){toast(T('Ese enlace no tiene sitios','That link has no places'));return}
  openSheet(`<h2>${esc(who)} ${T('te recomienda','recommends')} ${nPlaces(places.length)}</h2>
    <p class="sub">${fresh.length?(EN?`They will be added as places to visit${by?', with “'+esc(by)+'” as who recommended them':''}.`:`Se añadirán como pendientes${by?', con «'+esc(by)+'» como quien te los recomendó':''}.`):T('Ya los tienes todos guardados.','You already have them all.')}</p>
    <ul class="shlist">${places.map(p=>`<li class="${isDup(p)?'dup':''}"><span class="e">${esc(p.c.emoji)}</span><span><b>${esc(p.name)}</b><small>${esc([p.c.name,p.city].filter(Boolean).join(' · '))}${isDup(p)?T(' · Ya lo tienes',' · Already saved'):''}</small></span></li>`).join('')}</ul>
    <div class="row" style="margin-top:16px"><button class="btn" id="si-no">${T('Ahora no','Not now')}</button>${fresh.length?`<button class="btn main" id="si-add">${T('Añadir','Add')} ${fresh.length}</button>`:''}</div>`);
  $('#si-no').onclick=closeSheet;
  const add=$('#si-add');if(add)add.onclick=()=>{
    const now=Date.now();
    fresh.forEach((p,i)=>{const c=addCat(p.c.name,p.c.emoji),stars=p.rating?`${'★'.repeat(p.rating)}${'☆'.repeat(5-p.rating)} ${T('según','from')} ${who}`:'';
      D.places.push({id:uid(),name:p.name,cat:c.id,rating:0,status:'want',web:p.web,gmaps:p.gmaps,source:p.source,notes:[p.notes,stars].filter(Boolean).join('\n'),
        address:p.address,city:p.city,region:p.region,country:p.country,lat:p.lat,lng:p.lng,who:by,visited:'',again:'',hours:p.hours,created:now+i})});
    save();renderAll();fitAll();closeSheet();toast(T('Añadidos ','Added ')+nPlaces(fresh.length));backfill();
  };
}
// Links opened from outside: "#s=…" (a shared selection) and "?share_text=…" (Android share sheet).
async function handleIncoming(){
  const h=location.hash,q=new URLSearchParams(location.search);
  const shared=['share_title','share_text','share_url'].map(k=>q.get(k)||'').filter(Boolean).join('\n');
  if(h.startsWith('#s=')||shared)history.replaceState(null,'',location.pathname);
  if(h.startsWith('#s=')){try{openShareIn(readShare(await unpackShare(h.slice(3))))}catch(e){toast(T('Ese enlace de sitios no es válido o está incompleto','That link is not valid or is incomplete'),4000)}}
  else if(shared){endPick();lastPaste='';draft=newDraft();openForm();takeText(shared)}
}
addEventListener('hashchange',()=>{if(location.hash.startsWith('#s='))handleIncoming()});

/* ---------- Static texts of index.html in English ---------- */
if(EN){
  const attr=(q,k,v)=>{const e=$(q);if(e)e.setAttribute(k,v)},txt=(q,v)=>{const e=$(q);if(e)e.textContent=v};
  [['#setBtn','aria-label','Settings, types and backup'],['#q','placeholder','Search place, area, note…'],['#q','aria-label','Search'],
   ['#zoneSel','aria-label','City, region or country'],['#side','aria-label','Place types'],['#sideClose','aria-label','Fold the types bar'],
   ['#sideOpen','aria-label','Unfold the types bar'],['#locBtn','aria-label','Centre on my location'],['#statusSel','aria-label','Status'],
   ['#sortSel','aria-label','Sort'],['#shareBtn','aria-label','Share these places'],['#shareBtn','title','Share these places'],['#addBtn','aria-label','Add place']
  ].forEach(([q,k,v])=>attr(q,k,v));
  [['#side h3','Types'],['#nearBtn','🎯 To visit nearby'],['#pickBar span','Tap the map where the place is'],['#pickCancel','Cancel']].forEach(([q,v])=>txt(q,v));
  const opt={all:'All',want:'To visit',been:'Been there'},sort={recent:'Recent',near:'Near me',rating:'Best rated',name:'A–Z',city:'By city',cat:'By type',who:'By person'};
  document.querySelectorAll('#statusSel option').forEach(o=>o.textContent=opt[o.value]||o.textContent);
  document.querySelectorAll('#sortSel option').forEach(o=>o.textContent=sort[o.value]||o.textContent);
  const view={map:'Map',list:'List',album:'Album'};document.querySelectorAll('.seg button').forEach(b=>b.textContent=view[b.dataset.view]);
}

/* ---------- Event wiring & boot ---------- */
$('#sideList').onclick=e=>{if(e.target.closest('[data-add]')){openCats(true);return}const b=e.target.closest('[data-cat]');if(b)toggleCat(b.dataset.cat)};
$('#catBtn').onclick=()=>openCats();  // not openCats directly: the click event would count as "adding"
$('#sideClose').onclick=()=>{U.side='off';saveUI();applySide()};
$('#sideOpen').onclick=()=>{U.side='on';saveUI();applySide()};
$('#zoneSel').onchange=e=>{U.zone=e.target.value;renderAll();if(U.view==='map')fitAll()};
$('#q').oninput=e=>{U.q=e.target.value;renderMap();renderList();saveUI()};
$('#statusSel').onchange=e=>{U.status=e.target.value;renderAll()};
$('#sortSel').onchange=e=>{U.sort=e.target.value;if(U.sort==='near'&&!me)locate(renderAll);renderAll()};
$('#cards').onclick=$('#album').onclick=e=>{const b=e.target.closest('[data-id]');if(b)openDetail(b.dataset.id)};
$('#nearBtn').onclick=()=>openNear();
$('#shareBtn').onclick=openShareOut;
document.querySelectorAll('.seg button').forEach(b=>b.onclick=()=>setView(b.dataset.view));
$('#addBtn').onclick=()=>{endPick();lastPaste='';draft=newDraft();openForm()};
$('#setBtn').onclick=openSettings;
$('#locBtn').onclick=()=>locate(()=>{map.setView([me.lat,me.lng],15);U.sort='near';renderAll()});
$('#pickCancel').onclick=()=>{endPick();openForm(true)};
addEventListener('keydown',e=>{if(e.key==='Escape')closeSheet()});

// Boot: show saved places, then centre the map on where you are (falls back to your places).
applySide();renderAll();setView(U.view);
photoDB.loadAll().then(()=>{
  // Photos saved before cloud sync existed get a version so they are uploaded too.
  let ch=false;for(const p of D.places)if(PH.has(p.id)&&!p.photoV){p.photoV=p.created||1;D.sync.have[p.id]=p.photoV;ch=true}
  if(ch)save();if(PH.size)renderList();
}).catch(()=>{});
locate(()=>{map.setView([me.lat,me.lng],14);renderList()},true,fitAll);
backfill();handleIncoming();
})();
