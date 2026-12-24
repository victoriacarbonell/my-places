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
 *             hours (opening hours in OpenStreetMap syntax, e.g. "Mo-Fr 09:00-14:00; Sa 10:00-14:00"),
 *             tags [free labels, e.g. "terraza"], price 0-4 (0 = not set, 1-4 = € to €€€€),
 *             dishes (what to order), starts/ends 'YYYY-MM-DD' or '' (places that are only on for some dates)}]
 *   Fields added later may be missing on older places: read them with defaults (tagsOf(p), p.price||0).
 *   cats:   [{id, name, color, emoji}]   emoji is shown on map pins, the category list and cards
 *   plans:  [{id, name, date 'YYYY-MM-DD' or '', items: [place ids in visiting order]}]
 *   catsV:  version of the category data already migrated
 *   sync:   cloud bookkeeping (see "Cloud sync" below)
 *   Each place lists its photos in `photos` (photo keys; the first is the cover). A photo saved
 *   before several were allowed has the place id as its key.
 * Photos live in IndexedDB (store 'photos', key = photo key, value = JPEG data URL),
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
const fresh=()=>({places:[],plans:[],cats:DEF_CATS.map(c=>({...c,name:EN?DEF_CATS_EN[c.id]:c.name,updated:0})),catsV:CATS_V});
const load=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}};
// Language: the saved choice ('es' or 'en', in the UI state) or the device's. Every visible text is
// written in both languages where it is used, with T(spanish, english), so none can go missing.
const LANG=(l=>l==='es'||l==='en'?l:((navigator.language||'es').toLowerCase().startsWith('es')?'es':'en'))((load(UIKEY)||{}).lang);
const EN=LANG==='en',T=(es,en)=>EN?en:es,LOC=EN?'en-GB':'es-ES';
const nPlaces=n=>n+' '+(EN?(n===1?'place':'places'):(n===1?'sitio':'sitios'));
document.documentElement.lang=LANG;
let D=load(KEY)||fresh();
let U=Object.assign({view:'map',cats:[],tags:[],prices:[],minRate:0,zone:'all',status:'all',sort:'recent',q:'',mapStyle:'soft',theme:'auto'},load(UIKEY)||{});
// Type filter: U.cats lists the selected type ids; empty means all types. (Older versions kept one id in U.cat.)
if(U.cat)U.cats=U.cat==='all'?[]:[U.cat];
if(!Array.isArray(U.cats))U.cats=[];
if(!Array.isArray(U.tags))U.tags=[];
if(!Array.isArray(U.prices))U.prices=[];
delete U.cat;
let me=null,draft=null,picking=false,armed=null;

// up: photo keys known to be in the cloud.
const SYNC0=()=>({owner:null,seen:{p:{},c:{},l:{}},pushed:{p:{},c:{},l:{}},up:{},last:0});
if(!D.sync)D.sync=SYNC0();
if(!D.plans)D.plans=[];
if(!D.sync.seen.l){D.sync.seen.l={};D.sync.pushed.l={}}
// One photo per place → a list of photos. The old photo keeps its key (the place id), so its
// cloud file stays where it is. The seen signature is updated so this is not taken as an edit.
if(!D.sync.up){const S=D.sync;S.up={};for(const id in S.ph||{})if(S.ph[id])S.up[id]=1;delete S.ph;delete S.have}
D.places.forEach(p=>{if(Array.isArray(p.photos))return;const was=D.sync.seen.p[p.id]===undefined?null:JSON.stringify(Object.keys(p).filter(k=>k!=='updated'&&k[0]!=='_').sort().map(k=>[k,p[k]]));
  p.photos=p.photoV?[p.id]:[];delete p.photoV;if(was!==null)D.sync.seen.p[p.id]=JSON.stringify(Object.keys(p).filter(k=>k!=='updated'&&k[0]!=='_').sort().map(k=>[k,p[k]]))});
// Content signature of a place or category, ignoring bookkeeping fields.
const sig=o=>JSON.stringify(Object.keys(o).filter(k=>k!=='updated'&&k[0]!=='_').sort().map(k=>[k,o[k]]));
// Stamps `updated` on whatever changed since the last save, so sync can resolve conflicts (last write wins).
function stamp(){
  const S=D.sync,now=Date.now();
  D.cats.forEach((c,i)=>c.pos=i);
  for(const [t,arr] of [['p',D.places],['c',D.cats],['l',D.plans]]){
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
const EPK=new URL('vendor/emoji-picker/',location.href).href;  // copied into the app by scripts/vendor.mjs
const EDATA=EPK+`data/${EN?'en':'es'}.json`;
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
// A colour goes into a style attribute, so only a hex colour is let through: anything else in
// data from outside (an imported copy, a shared link or list) could load things from other servers.
const col=c=>/^#[0-9a-f]{3,8}$/i.test(c||'')?c:'#94a3b8';
const nextColor=()=>PALETTE.find(p=>!D.cats.some(c=>String(c.color||'').toLowerCase()===p))||PALETTE[D.cats.length%PALETTE.length];
const okUrl=u=>/^https?:\/\//i.test(u||'')?u:(u?'https://'+u:'');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

/* ---------- Photos (IndexedDB) ---------- */
const PH=new Map();
// Resolves once the photos on this device are loaded; sync waits for it so it does not download them again.
let phReady=Promise.resolve();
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
// Photo keys of a place that are on this device, cover first.
const pics=p=>(p.photos||[]).filter(k=>PH.has(k));
const coverURL=p=>{const k=pics(p)[0];return k?PH.get(k):null};
// Drops photos no place refers to any more (after a delete here or on another device).
function gcPhotos(){const live=new Set(D.places.flatMap(p=>p.photos||[]));for(const k of [...PH.keys()])if(!live.has(k))setPhoto(k,null)}
const MAX_PICS=20;
const hero=(c,photo,cls='')=>photo?`<div class="hero ${cls}"><img src="${esc(photo)}" alt=""></div>`:`<div class="hero art ${cls}" style="--c:${col(c.color)}"><span>${esc(emo(c))}</span></div>`;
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

/* ---------- Tags, price and dates ---------- */
const tagsOf=p=>Array.isArray(p.tags)?p.tags:[];
const DEF_TAGS=EN?['terrace','dog friendly','gluten free','vegan','great views','date night','kid friendly','for groups','book ahead']
  :['terraza','admite perros','sin gluten','vegano','buenas vistas','para una cita','con niños','para grupos','reservar antes'];
// Every tag in use, most used first; the same tag written with other capitals or accents counts once.
function allTags(){
  const n=new Map();D.places.forEach(p=>tagsOf(p).forEach(t=>{const k=normName(t),e=n.get(k);if(e)e.n++;else n.set(k,{t,n:1})}));
  return [...n.values()].sort((a,b)=>b.n-a.n||a.t.localeCompare(b.t,'es')).map(x=>x.t);
}
const sameTag=(a,b)=>normName(a)===normName(b);
const hasTag=(p,t)=>tagsOf(p).some(x=>sameTag(x,t));
const PRICES=['€','€€','€€€','€€€€'];
const priceTxt=n=>n?PRICES[n-1]:'';
const dayOf=d=>{const [y,m,n]=d.split('-').map(Number);return new Date(y,m-1,n)};
const shortDay=d=>dayOf(d).toLocaleDateString(LOC,{day:'numeric',month:'short'}).replace('.','');
const daysTo=d=>{const t=new Date();return Math.round((dayOf(d)-new Date(t.getFullYear(),t.getMonth(),t.getDate()))/864e5)};
// Places that are only on for some dates (a Christmas market, an exhibition): where they are today.
function evState(p){
  if(!p.starts&&!p.ends)return null;
  if(p.ends&&daysTo(p.ends)<0)return {ended:true,text:T('Ya terminó','It is over')};
  if(p.starts&&daysTo(p.starts)>0)return {future:true,text:T('Empieza el ','Starts on ')+shortDay(p.starts)};
  if(!p.ends)return {on:true,text:T('Desde el ','Since ')+shortDay(p.starts)};
  const d=daysTo(p.ends);
  return {on:true,soon:d<=7,days:d,text:d===0?T('Último día: hoy','Last day: today'):d===1?T('Acaba mañana','Ends tomorrow'):d<=7?T(`Acaba en ${d} días`,`Ends in ${d} days`):T('Hasta el ','Until ')+shortDay(p.ends)};
}
const dateRange=p=>p.starts&&p.ends?shortDay(p.starts)+' – '+shortDay(p.ends):p.ends?T('hasta el ','until ')+shortDay(p.ends):T('desde el ','from ')+shortDay(p.starts);
const evHTML=(p,big)=>{const e=evState(p);return e?`<span class="ev${big?' big':''}${e.soon?' soon':''}${e.ended?' end':''}">⏳ ${esc(e.text)}${big?` <small>${esc(dateRange(p))}</small>`:''}</span>`:''};
// Places to visit that end within a week, soonest first.
const endingSoon=()=>D.places.filter(p=>p.status==='want'&&(evState(p)||{}).soon).sort((a,b)=>a.ends<b.ends?-1:a.ends>b.ends?1:0);
// Filters other than the type: tags (all of them), prices (any of them) and minimum rating.
const moreFilters=()=>U.tags.length+U.prices.length+(U.minRate?1:0);

/* ---------- Filtering & sorting ---------- */
const ZONES=[['country',T('Países','Countries')],['region',T('Regiones','Regions')],['city',T('Ciudades','Cities')]];
function zoneOk(p){if(U.zone==='all')return true;const i=U.zone.indexOf(':');return p[U.zone.slice(0,i)]===U.zone.slice(i+1)}
function filtered(){
  const q=U.q.trim().toLowerCase();
  const a=D.places.filter(p=>(!U.cats.length||U.cats.includes(p.cat))&&zoneOk(p)&&(U.status==='all'||p.status===U.status)
    &&(!U.tags.length||U.tags.every(t=>hasTag(p,t)))&&(!U.prices.length||U.prices.includes(p.price||0))&&(!U.minRate||(p.rating||0)>=U.minRate)
    &&(!q||[p.name,p.address,p.city,p.region,p.country,p.notes,p.who,p.dishes,...tagsOf(p)].join(' ').toLowerCase().includes(q)));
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
// With a plan open on the map (U.plan), only its places show, numbered and joined in order.
const plan=id=>D.plans.find(l=>l.id===id);
const planPlaces=l=>l?l.items.map(id=>D.places.find(p=>p.id===id)).filter(Boolean):[];
// With a shared list open on the map (U.slist), only its places show, with the type each person gave them.
const inShared=()=>!(U.plan&&plan(U.plan))&&!!(U.slist&&typeof slist==='function'&&slist(U.slist));
const onMap=()=>U.plan&&plan(U.plan)?planPlaces(plan(U.plan)):inShared()?slPlaces(U.slist):filtered();
function renderMap(){
  layer.clearLayers();
  const inPlan=!!(U.plan&&plan(U.plan)),sh=inShared(),a=onMap();
  if(sh)a.forEach(sp=>{if(sp.lat==null)return;
    L.marker([sp.lat,sp.lng],{title:sp.name,icon:L.divIcon({className:'',html:`<div class="pin" style="--c:${col(sp.color)}"><span>${esc(sp.emoji||'📍')}</span></div>`,iconSize:[36,40],iconAnchor:[18,40]})}).on('click',()=>openSPlace(U.slist,sp.id)).addTo(layer)});
  else a.forEach((p,i)=>{
    if(p.lat==null)return;const c=cat(p.cat);
    L.marker([p.lat,p.lng],{title:p.name,icon:L.divIcon({className:'',html:`<div class="pin${p.status==='been'?' been':''}${inPlan?' num':''}" style="--c:${col(c.color)}"><span>${inPlan?i+1:esc(emo(c))}</span></div>`,iconSize:[36,40],iconAnchor:[18,40]})}).on('click',()=>openDetail(p.id)).addTo(layer);
  });
  if(inPlan){const pts=a.filter(p=>p.lat!=null).map(p=>[p.lat,p.lng]);if(pts.length>1)L.polyline(pts,{color:'#E84C88',weight:3,opacity:.8,dashArray:'6 8'}).addTo(layer)}
  const chip=$('#planChip');if(chip){chip.hidden=!inPlan&&!sh;if(inPlan||sh)chip.innerHTML=`${inPlan?'🗓️':'👯'} <span>${esc(inPlan?plan(U.plan).name:slist(U.slist).name)}</span> <b aria-hidden="true">×</b>`}
  renderSoon();
}
function fitAll(){const pts=onMap().filter(p=>p.lat!=null).map(p=>[p.lat,p.lng]);if(pts.length)map.fitBounds(pts,{padding:[50,50],maxZoom:15})}
function drawMe(){if(!me)return;if(meMk)meMk.setLatLng([me.lat,me.lng]);else meMk=L.marker([me.lat,me.lng],{interactive:false,icon:L.divIcon({className:'',html:'<div class="me"></div>',iconSize:[18,18],iconAnchor:[9,9]})}).addTo(map)}
const DENIED=T('La ubicación está bloqueada. En Safari: botón de la izquierda de la barra de direcciones → Ajustes del sitio web → Ubicación → Permitir.','Location is blocked. In Safari: button on the left of the address bar → Website Settings → Location → Allow.');
function locate(then,quiet,fail){
  if(!navigator.geolocation){if(!quiet)toast(T('Este navegador no da la ubicación','This browser does not share your location'));fail&&fail();return}
  if(!quiet)toast(T('Buscando tu ubicación…','Finding your location…'));
  navigator.geolocation.getCurrentPosition(pos=>{me={lat:pos.coords.latitude,lng:pos.coords.longitude};drawMe();then&&then()},
    err=>{
      // A denied permission is always explained (even on launch); other failures only when asked.
      if(err&&err.code===1){if(draft&&$('#f'))toast(DENIED,9000);else if(!quiet)openLocSheet(true)}else if(!quiet)toast(T('No he podido obtener tu ubicación. Inténtalo de nuevo.','Could not get your location. Please try again.'));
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
    return `<li><button data-cat="${esc(c.id)}" class="${catOn(c.id)?'on':''}${k||c.id==='all'?'':' zero'}" aria-pressed="${catOn(c.id)}" style="--c:${col(c.color)}"><span class="e">${esc(emo(c))}</span>${esc(c.name)}<small>${k}</small></button></li>`}).join('');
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
  const tags=allTags();U.tags=U.tags.filter(t=>tags.some(x=>sameTag(x,t)));
  const k=moreFilters();
  $('#sideList').innerHTML=catListHTML()+addTile+`<li><button class="morefil${k?' on':''}" data-more="1"><span class="e">⚙️</span>${T('Etiquetas, precio y nota','Tags, price and rating')}${k?`<small>${k}</small>`:''}</button></li>`;
  const b=$('#catBtn');
  b.innerHTML=`<span>${esc(catLabel())}${k?` <b>+${k}</b>`:''}</span>`;
  b.classList.toggle('on',U.cats.length>0||k>0);
  $('#sideOpen').textContent=(U.cats.length?catLabel():T('Tipos','Types'))+' »';
}
function openCats(adding){
  const tags=allTags(),chip=(on,attr,label)=>`<button type="button" class="chip${on?' on':''}" ${attr} aria-pressed="${on}">${label}</button>`;
  openSheet(`<h2>${T('Filtros','Filters')}</h2><h3 style="margin-top:8px">${T('Tipos','Types')}</h3><p class="sub">${T('Elige qué tipos de sitios quieres ver. Puedes marcar varios.','Choose which types of places to see. You can pick several.')}</p><ul class="clist">${catListHTML()}${addTile}</ul>
    <div id="c-box" hidden><p class="hint" style="margin:14px 0 6px">${T('Toca el emoji para cambiarlo.','Tap the emoji to change it.')}</p>
    <div class="row erow" style="margin-top:0"><button type="button" class="ebtn" id="c-emo" data-v="📍" aria-label="${T('Elegir emoji','Choose emoji')}">📍</button><input id="c-name" placeholder="${T('Nombre del tipo nuevo','Name of the new type')}" autocomplete="off"><button type="button" class="btn main" id="c-make" style="flex:none">${T('Crear','Create')}</button><button type="button" class="x" id="c-cancel" aria-label="${T('Cancelar','Cancel')}">×</button></div></div>
    ${emojiGrid()}
    <h3 id="c-more">${T('Etiquetas','Tags')} <small>${T('salen los sitios que tienen todas las que marques','shows the places that have all the ones you pick')}</small></h3>
    ${tags.length?`<div class="chips" id="c-tags">${tags.map(t=>chip(U.tags.some(x=>sameTag(x,t)),`data-t="${esc(t)}"`,esc(t))).join('')}</div>`
      :`<p class="hint" style="margin:0">${T('Aún no has puesto etiquetas. Añádelas al editar un sitio (terraza, admite perros…).','You have not added tags yet. Add them when editing a place (terrace, dog friendly…).')}</p>`}
    <h3>${T('Precio','Price')}</h3>
    <div class="chips" id="c-price">${PRICES.map((t,i)=>chip(U.prices.includes(i+1),`data-p="${i+1}"`,t)).join('')}</div>
    <h3>${T('Tu nota','Your rating')}</h3>
    <div class="tog" id="c-rate">${[[0,T('Cualquiera','Any')],[3,'3★ +'],[4,'4★ +'],[5,'5★']].map(([v,t])=>`<button type="button" data-r="${v}" class="${U.minRate===v?'on':''}">${t}</button>`).join('')}</div>
    <div class="row" style="margin-top:16px"><button type="button" class="btn" id="c-clear">${T('Quitar filtros','Clear filters')}</button><button type="button" class="btn main" id="c-done"></button></div>`);
  const s=$('#sheet');wireEmoji(s);
  // The sheet stays open while choosing; the button shows how many places the selection gives.
  const mark=()=>{s.querySelectorAll('.clist [data-cat]').forEach(b=>{const on=catOn(b.dataset.cat);b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
    s.querySelectorAll('#c-tags [data-t]').forEach(b=>{const on=U.tags.some(x=>sameTag(x,b.dataset.t));b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
    s.querySelectorAll('#c-price [data-p]').forEach(b=>{const on=U.prices.includes(+b.dataset.p);b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
    s.querySelectorAll('#c-rate [data-r]').forEach(b=>b.classList.toggle('on',+b.dataset.r===U.minRate));
    $('#c-clear').hidden=!U.cats.length&&!moreFilters();
    const n=filtered().length;$('#c-done').textContent=T('Ver ','Show ')+nPlaces(n)};
  const changed=()=>{renderAll();if(U.view==='map')fitAll();mark()};
  const ct=$('#c-tags');if(ct)ct.onclick=e=>{const b=e.target.closest('[data-t]');if(!b)return;const t=b.dataset.t,i=U.tags.findIndex(x=>sameTag(x,t));if(i>-1)U.tags.splice(i,1);else U.tags.push(t);changed()};
  $('#c-price').onclick=e=>{const b=e.target.closest('[data-p]');if(!b)return;const v=+b.dataset.p,i=U.prices.indexOf(v);if(i>-1)U.prices.splice(i,1);else U.prices.push(v);changed()};
  $('#c-rate').onclick=e=>{const b=e.target.closest('[data-r]');if(!b)return;U.minRate=+b.dataset.r;changed()};
  $('#c-clear').onclick=()=>{U.cats=[];U.tags=[];U.prices=[];U.minRate=0;changed()};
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
  if(adding===true)open();
  else if(adding==='more')requestAnimationFrame(()=>$('#c-more').scrollIntoView({block:'start'}));
}
function renderZoneSel(){
  const z={};ZONES.forEach(([k])=>z[k]=new Set(D.places.map(p=>p[k]).filter(Boolean)));
  if(U.zone!=='all'){const i=U.zone.indexOf(':');if(!z[U.zone.slice(0,i)]?.has(U.zone.slice(i+1)))U.zone='all'}
  $('#zoneSel').innerHTML=`<option value="all">${T('Todas las zonas','All areas')}</option>`+ZONES.map(([k,t])=>z[k].size?`<optgroup label="${t}">${[...z[k]].sort((a,b)=>a.localeCompare(b,'es')).map(v=>{const val=k+':'+v;return `<option value="${esc(val)}"${U.zone===val?' selected':''}>${esc(v)}</option>`}).join('')}</optgroup>`:'').join('');
}
const card=p=>{const c=cat(p.cat),d=dd(p),where=p.city||p.region||p.country;return `<li><button class="card" data-id="${esc(p.id)}">${coverURL(p)?`<img class="thumb" src="${esc(coverURL(p))}" alt="">`:`<span class="emo" style="--c:${col(c.color)}">${esc(emo(c))}</span>`}<span class="ct"><b>${esc(p.name)}</b><small>${esc(c.name)}${p.price?' · '+priceTxt(p.price):''}${where?' · '+esc(where):''}${d<Infinity?' · '+fmtD(d):''}${(o=>o?` · <span class="oh ${o.open?'on':''}">${o.open?T('Abierto','Open'):T('Cerrado','Closed')}</span>`:'')(openState(p))}</small>${evHTML(p)}${p.notes?`<em>${esc(p.notes)}</em>`:''}${tagsOf(p).length?`<span class="ctags">${tagsOf(p).slice(0,4).map(t=>`<i>${esc(t)}</i>`).join('')}</span>`:''}</span><span class="rt">${starsHTML(p.rating)}<span class="st ${p.status==='been'?'been':''}">${p.status==='been'?T('Ya fui','Been'):T('Pendiente','To visit')}</span></span></button></li>`};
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
  const a=filtered().filter(p=>pics(p).length).sort((x,y)=>when(y)-when(x)),n=a.reduce((t,p)=>t+pics(p).length,0);
  $('#acount').textContent=n+(EN?(n===1?' photo':' photos'):(n===1?' foto':' fotos'));
  let html='',last='';
  for(const p of a){
    const t=when(p),m=t?new Date(t).toLocaleDateString(LOC,{month:'long',year:'numeric'}):T('Sin fecha','No date');
    if(m!==last){last=m;html+=`<li class="grp">${esc(m[0].toUpperCase()+m.slice(1))}</li>`}
    html+=pics(p).map((k,i)=>`<li><button class="ph" data-id="${esc(p.id)}"><img src="${esc(PH.get(k))}" alt="${esc(p.name)}" loading="lazy">${i?'':`<span>${esc(p.name)}</span>`}</button></li>`).join('');
  }
  $('#album').innerHTML=html||(PH.size?T('<li class="empty"><h3>Ninguna foto por aquí</h3>Prueba a quitar algún filtro.</li>','<li class="empty"><h3>No photos here</h3>Try removing a filter.</li>')
    :T('<li class="empty"><h3>Tu álbum está vacío</h3>Cuando vayas a un sitio, edítalo y añade una foto: aparecerá aquí, ordenada por la fecha de tu visita.</li>','<li class="empty"><h3>Your album is empty</h3>When you visit a place, edit it and add a photo: it will show up here, sorted by the date of your visit.</li>'));
}
function syncControls(){
  $('#q').value=U.q;$('#statusSel').value=U.status;$('#sortSel').value=U.sort;
  document.querySelectorAll('.seg button').forEach(b=>b.classList.toggle('on',b.dataset.view===U.view));
  $('#listView').hidden=U.view!=='list';$('#albumView').hidden=U.view!=='album';$('#locBtn').hidden=$('#nearBtn').hidden=U.view!=='map'||!!(U.plan&&plan(U.plan))||inShared();
  renderSoon();
}
function renderAll(){renderCats();renderZoneSel();renderMap();renderList();syncControls();saveUI()}
// Sidebar (wide screens only): open by default, can be folded away.
function applySide(){document.body.classList.toggle('side-off',U.side==='off');setTimeout(()=>map.invalidateSize(),0)}
function setView(v){if(!['map','list','album'].includes(v))v='map';U.view=v;syncControls();saveUI();if(v==='map')setTimeout(()=>map.invalidateSize(),0)}

/* ---------- Bottom sheet & place detail ---------- */
function openSheet(html,keepScroll){if(sheetMap){sheetMap.remove();sheetMap=null}const s=$('#sheet'),y=s.scrollTop;s.dataset.pid='';s.innerHTML='<div class="grab"></div>'+html;const h=s.querySelector('h1,h2');if(h){h.id=h.id||'sheet-title';s.setAttribute('aria-labelledby',h.id)}else s.removeAttribute('aria-labelledby');s.scrollTop=keepScroll?y:0;s.classList.add('on');$('#back').classList.add('on');armed=null}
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
    ${pics(p).length>1?`<div class="hero gal">${pics(p).map(k=>`<img src="${esc(PH.get(k))}" alt="" loading="lazy">`).join('')}</div><p class="galn">${pics(p).length} ${T('fotos · desliza para verlas','photos · swipe to see them')}</p>`:hero(c,coverURL(p))}
    <span class="badge" style="--c:${col(c.color)}">${esc(emo(c))} ${esc(c.name)}</span>
    <h2>${esc(p.name)}</h2>
    <p class="sub">${esc([p.address,p.city,p.country].filter(Boolean).join(' · ')||T('Sin dirección','No address'))}${d<Infinity?T(' · a ',' · ')+fmtD(d)+T('',' away'):''}</p>
    ${evHTML(p,true)}
    ${p.price||tagsOf(p).length?`<div class="chips dtags">${p.price?`<span class="chip pr" title="${T('Precio','Price')}">${priceTxt(p.price)}</span>`:''}${tagsOf(p).map(t=>`<button class="chip" data-tag="${esc(t)}" title="${T('Ver los sitios con esta etiqueta','See the places with this tag')}">${esc(t)}</button>`).join('')}</div>`:''}
    ${p.hours?(o=>`<details class="hours"><summary>${o?`<span class="oh ${o.open?'on':''}">${esc(o.text)}</span>`:T('🕒 Horario','🕒 Opening hours')}</summary><p>${esc(p.hours).replace(/;\s*/g,'<br>')}</p><small>${T('Según OpenStreetMap. Puede no estar al día: si importa, confírmalo en Google Maps.','From OpenStreetMap. It may be out of date: if it matters, check Google Maps.')}</small></details>`)(openState(p)):''}
    <div class="rate" data-id="${esc(p.id)}">${[1,2,3,4,5].map(i=>`<button data-r="${i}" class="${i<=(p.rating||0)?'f':''}" aria-label="${i} ${T('estrellas','stars')}">★</button>`).join('')}</div>
    <div class="tog" id="d-status">${[['want',T('Pendiente','To visit')],['been',T('Ya he ido','Been there')]].map(([v,t])=>`<button data-status="${v}" class="${p.status===v?'on':''}">${t}</button>`).join('')}</div>
    ${p.status==='been'?`<div class="diary"><span>${p.visited?T('📅 Fuiste el ','📅 You went on ')+esc(fmtDay(p.visited)):T('📅 Sin fecha de visita','📅 No visit date')}</span>
      <div class="tog sm" id="d-again"><span>${T('¿Repetirías?','Would you go back?')}</span>${[['yes',T('👍 Sí','👍 Yes')],['no','👎 No']].map(([v,t])=>`<button data-again="${v}" class="${p.again===v?'on':''}">${t}</button>`).join('')}</div></div>`:''}
    ${p.who?`<button class="who" id="d-who">${T('👤 Te lo recomendó','👤 Recommended by')} <b>${esc(p.who)}</b><small>${T('Ver sus sitios','See their places')}</small></button>`:''}
    ${p.dishes?`<div class="notes dish"><b>${T('🍴 Qué pedir','🍴 What to order')}</b>
${esc(p.dishes)}</div>`:''}
    ${p.notes?`<div class="notes">${esc(p.notes)}</div>`:''}
    <div class="acts">
      <a class="${web?'':'off'}" href="${esc(web||'#')}" target="_blank" rel="noopener">Web</a>
      <a href="${esc(gmapsUrl(p))}" target="_blank" rel="noopener">Google Maps</a>
      <a class="main ${dir?'':'off'}" href="${esc(dir||'#')}" target="_blank" rel="noopener">${T('Cómo llegar','Directions')}</a>
      ${src?`<a class="wide" href="${esc(src)}" target="_blank" rel="noopener">${esc(srcLabel(src))}</a>`:''}
    </div>
    ${(p.starts||p.ends)&&!(evState(p)||{}).ended?`<button class="btn wide" id="d-cal">📅 ${T('Añadir al calendario, con aviso','Add to calendar, with a reminder')}</button>`:''}
    ${sb&&session?`<button class="btn wide" id="d-slist">👯 ${T('Añadir a una lista compartida','Add to a shared list')}</button>`:''}
    <button class="btn wide" id="d-plan">🗓️ ${(n=>n?T(`En ${n} ${n===1?'plan':'planes'} · cambiar`,`In ${n} ${n===1?'plan':'plans'} · change`):T('Añadir a un plan','Add to a plan'))(D.plans.filter(l=>l.items.includes(p.id)).length)}</button>
    <div class="row"><button class="btn" data-act="edit">${T('Editar','Edit')}</button><button class="btn danger" data-act="del">${T('Borrar','Delete')}</button></div>`);
  const s=$('#sheet');s.dataset.pid=id;
  // Places saved before hours were stored: look them up once, in the background.
  if(!p.hours&&!p._h&&p.lat!=null&&p.name){p._h=1;nomNear(p.name,p.lat,p.lng).then(r=>{const h=r&&r.extratags&&r.extratags.opening_hours;
    if(h&&!p.hours){p.hours=h;save();renderList();if(s.classList.contains('on')&&s.dataset.pid===id)openDetail(id)}else save()}).catch(()=>{})}
  s.querySelectorAll('.rate button').forEach(b=>b.onclick=()=>{const r=+b.dataset.r;p.rating=p.rating===r?0:r;save();renderAll();openDetail(id)});
  s.querySelectorAll('#d-status button').forEach(b=>b.onclick=()=>{p.status=b.dataset.status;if(p.status==='been'&&!p.visited)p.visited=today();save();renderAll();openDetail(id)});
  s.querySelectorAll('#d-again button').forEach(b=>b.onclick=()=>{p.again=p.again===b.dataset.again?'':b.dataset.again;save();openDetail(id)});
  const w=$('#d-who');if(w)w.onclick=()=>{U.q=p.who;U.sort='who';closeSheet();setView('list');renderAll()};
  $('#d-plan').onclick=()=>openPlanPick(id);
  const cl=$('#d-cal');if(cl)cl.onclick=()=>icsPlace(p);
  const sl=$('#d-slist');if(sl)sl.onclick=()=>openSPick(id);
  s.querySelectorAll('[data-tag]').forEach(b=>b.onclick=()=>{U.tags=[b.dataset.tag];closeSheet();setView('list');renderAll()});
  s.querySelector('[data-act=edit]').onclick=()=>{draft=JSON.parse(JSON.stringify(p));draft._catAuto=false;openForm()};
  const del=s.querySelector('[data-act=del]');
  del.onclick=()=>{if(armed!=='del'){armed='del';del.textContent=T('Toca otra vez para borrar','Tap again to delete');return}D.places=D.places.filter(x=>x.id!==id);D.plans.forEach(l=>{if(l.items.includes(id))l.items=l.items.filter(x=>x!==id)});save();gcPhotos();closeSheet();renderAll();toast(T('Sitio borrado','Place deleted'))};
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
  else if(m=url.match(/\/maps\/search\/(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/))[out.lat,out.lng]=[+m[1],+m[2]];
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
    address:'',city:'',region:'',country:'',lat:null,lng:null,photos:[],who:'',visited:'',again:'',hours:'',tags:[],price:0,dishes:'',starts:'',ends:'',_catAuto:U.cats.length!==1,_auto:''};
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
  // Photos being edited: _ph is the working list of keys, _new holds the ones added in this form.
  if(!draft._ph){draft._ph=pics(draft);draft._new={}}
  const p=draft,has=p.lat!=null,alts=p._alts||[];
  openSheet(`
    <h2>${p.id?T('Editar sitio','Edit place'):T('Nuevo sitio','New place')}</h2>
    <form id="f" novalidate>
      <div class="lrow"><label for="f-gmaps">${T('Enlace de Google Maps, Instagram o TikTok','Google Maps, Instagram or TikTok link')}</label>${navigator.clipboard&&navigator.clipboard.readText?`<button type="button" class="btn" id="f-paste">${T('📋 Pegar','📋 Paste')}</button>`:''}</div>
      <textarea id="f-gmaps" rows="2" placeholder="${T('Pega aquí lo que copias con Compartir y relleno el resto','Paste what you copy with Share and I will fill in the rest')}">${esc(p.gmaps)}</textarea>
      <p class="auto ${p._busy?'busy':''}" id="f-auto" role="status"${p._auto?'':' hidden'}>${esc(p._auto)}</p>
      ${alts.length?`<p class="hint">${T('¿No es este? Otros resultados:','Not this one? Other results:')}</p><ul id="altRes">${alts.map((it,i)=>`<li><button type="button" data-a="${i}"><b>${esc(it.name)}</b>${esc([it.address,it.city].filter(Boolean).join(', '))}</button></li>`).join('')}</ul>`:''}

      <label>${T('Fotos','Photos')}</label>
      ${p._ph.length?'':hero(cat(p.cat),null,'small')}
      <div class="phs">${p._ph.map((k,i)=>`<div class="phi"><img src="${esc(p._new[k]||PH.get(k)||'')}" alt=""><button type="button" class="rm" data-rm="${i}" aria-label="${T('Quitar foto','Remove photo')}">×</button>${i?`<button type="button" class="cv" data-cv="${i}" aria-label="${T('Poner de portada','Make it the cover')}">☆</button>`:`<span class="cv on">★ ${T('Portada','Cover')}</span>`}</div>`).join('')}${p._ph.length<MAX_PICS?`<label class="phadd" for="f-photo">＋<span>${p._ph.length?T('Añadir','Add'):T('Añadir fotos','Add photos')}</span></label>`:''}</div>
      <input type="file" id="f-photo" accept="image/*" multiple hidden>
      <p class="hint">${T('La primera es la portada. Si no pones fotos, se muestra el dibujo de su tipo.','The first one is the cover. Without photos, its type\'s illustration is shown.')}</p>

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

      <label>${T('Precio','Price')}</label>
      <div class="tog" id="f-price">${['–',...PRICES].map((t,i)=>`<button type="button" data-pr="${i}" class="${(p.price||0)===i?'on':''}" aria-label="${i?t:T('Sin precio','No price')}">${t}</button>`).join('')}</div>

      <label for="f-tag">${T('Etiquetas','Tags')}</label>
      <div class="tagbox">${tagsOf(p).map((t,i)=>`<span class="chip on">${esc(t)}<button type="button" data-rt="${i}" aria-label="${T('Quitar','Remove')} ${esc(t)}">×</button></span>`).join('')}<input id="f-tag" list="f-taglist" placeholder="${tagsOf(p).length?T('Otra nueva…','Another new one…'):T('Escribe una nueva…','Type a new one…')}" autocomplete="off" enterkeyhint="done" maxlength="30"><button type="button" class="btn sm" id="f-tagadd">${T('＋ Añadir','＋ Add')}</button></div>
      <p class="hint" style="margin:4px 0 0">${T('Crea las que quieras: escríbela y pulsa «Añadir» o Intro. También puedes tocar una de abajo.','Make any you like: type it and tap “Add” or Enter. You can also tap one below.')}</p>
      <datalist id="f-taglist">${allTags().map(t=>`<option value="${esc(t)}">`).join('')}</datalist>
      ${(sug=>sug.length?`<div class="chips sugg">${sug.map(t=>`<button type="button" class="chip" data-at="${esc(t)}">＋ ${esc(t)}</button>`).join('')}</div>`:'')([...allTags(),...DEF_TAGS].filter((t,i,a)=>!hasTag(p,t)&&a.findIndex(x=>sameTag(x,t))===i).slice(0,10))}

      <label for="f-dishes">${T('Qué pedir','What to order')}</label>
      <textarea id="f-dishes" data-f="dishes" rows="2" placeholder="${T('Lo que te recomendaron probar o lo que te gustó','What you were told to try, or what you liked')}">${esc(p.dishes||'')}</textarea>

      <div class="checks" style="margin-top:16px"><label><input type="checkbox" id="f-dated"${p.starts||p.ends?' checked':''}> ${T('Solo durante unas fechas','Only on certain dates')}</label></div>
      <div id="f-dates"${p.starts||p.ends?'':' hidden'}>
        <div class="duo"><div><label for="f-starts">${T('Desde','From')}</label><input id="f-starts" data-f="starts" type="date" value="${esc(p.starts||'')}"></div><div><label for="f-ends">${T('Hasta','Until')}</label><input id="f-ends" data-f="ends" type="date" value="${esc(p.ends||'')}"></div></div>
        <p class="hint">${T('Para mercadillos, exposiciones o pop-ups. La app te avisa cuando les quede una semana.','For markets, exhibitions or pop-ups. The app lets you know when they have a week left.')}</p>
      </div>

      <label for="f-notes">${T('Notas','Notes')}</label>
      <textarea id="f-notes" data-f="notes" rows="3" placeholder="${T('Cuándo ir, con quién, cualquier cosa…','When to go, who with, anything…')}">${esc(p.notes)}</textarea>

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
  $('#f-photo').onchange=async e=>{const fs=[...e.target.files];e.target.value='';const d=draft;let bad=0;
    for(const f of fs){if(d._ph.length>=MAX_PICS){toast(T('Máximo '+MAX_PICS+' fotos por sitio','At most '+MAX_PICS+' photos per place'));break}
      try{const k='ph'+uid();d._new[k]=await shrink(f);d._ph.push(k)}catch(err){bad++}}
    if(bad)toast(T('No he podido leer alguna imagen','Could not read some images'));
    if(draft===d)openForm(true)};
  s.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{const k=draft._ph.splice(+b.dataset.rm,1)[0];delete draft._new[k];openForm(true)});
  s.querySelectorAll('[data-cv]').forEach(b=>b.onclick=()=>{const k=draft._ph.splice(+b.dataset.cv,1)[0];draft._ph.unshift(k);openForm(true)});
  s.querySelectorAll('#f-price button').forEach(b=>b.onclick=()=>{draft.price=+b.dataset.pr;s.querySelectorAll('#f-price button').forEach(x=>x.classList.toggle('on',x===b))});
  const ti=$('#f-tag'),addTag=v=>{takeTag(draft,v);openForm(true);requestAnimationFrame(()=>{const i=$('#f-tag');if(i)i.focus()})};
  ti.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addTag(ti.value)}else if(e.key==='Backspace'&&!ti.value&&tagsOf(draft).length){draft.tags=tagsOf(draft).slice(0,-1);addTag('')}});
  // A comma ends a tag (phone keyboards do not always report it as a key), and so does picking a suggestion.
  ti.addEventListener('input',e=>{if(ti.value.includes(','))addTag(ti.value.replace(/,/g,''));else if(e.inputType==='insertReplacementText'||e.inputType===undefined&&allTags().some(t=>t===ti.value))addTag(ti.value)});
  $('#f-tagadd').onclick=()=>{if(!ti.value.trim()){ti.focus();toast(T('Escribe primero el nombre de la etiqueta','Type the name of the tag first'));return}addTag(ti.value)};
  s.querySelectorAll('[data-rt]').forEach(b=>b.onclick=()=>{draft.tags=tagsOf(draft).filter((_,i)=>i!==+b.dataset.rt);openForm(true)});
  s.querySelectorAll('[data-at]').forEach(b=>b.onclick=()=>{takeTag(draft,b.dataset.at);openForm(true)});
  $('#f-dated').onchange=e=>{$('#f-dates').hidden=!e.target.checked;if(!e.target.checked){draft.starts=draft.ends='';$('#f-starts').value=$('#f-ends').value=''}};
  $('#f-cancel').onclick=()=>{closeSheet();draft=null};
  $('#f').onsubmit=e=>{e.preventDefault();saveDraft()};
}
// Adds a tag to a place unless it already has it (in any capitals). Returns whether it was added.
function takeTag(p,v){
  v=(v||'').replace(/^#/,'').replace(/\s+/g,' ').trim().slice(0,30);const t=tagsOf(p);
  if(!v||t.some(x=>sameTag(x,v)))return false;
  if(t.length>=15){toast(T('Máximo 15 etiquetas por sitio','At most 15 tags per place'));return false}
  p.tags=[...t,v];return true;
}
function saveDraft(){
  const p=draft;p.name=(p.name||'').trim();
  if(!p.name){toast(T('Ponle un nombre','Give it a name'));$('#f-name').focus();return}
  if(p.starts&&p.ends&&p.ends<p.starts){toast(T('La fecha «Hasta» es anterior a «Desde»','The “Until” date is before “From”'));$('#f-ends').focus();return}
  const tg=$('#f-tag');if(tg&&tg.value.trim())takeTag(p,tg.value);
  p.tags=tagsOf(p);p.price=p.price||0;p.dishes=(p.dishes||'').trim();p.starts=p.starts||'';p.ends=p.ends||'';
  const ks=p._ph||pics(p),nw=p._new||{},old=(D.places.find(x=>x.id===p.id)||{}).photos||[];
  ['_catAuto','_auto','_busy','_alts','_c','_photo','_ph','_new'].forEach(k=>delete p[k]);
  // Keys of cloud photos not downloaded yet (not shown in the form) are kept, after the others.
  const pending=old.filter(k=>!PH.has(k)&&!ks.includes(k));
  for(const k of ks)if(nw[k])setPhoto(k,nw[k]);
  for(const k of old)if(!ks.includes(k)&&!pending.includes(k))setPhoto(k,null);
  p.photos=[...ks,...pending];
  ['city','region','country'].forEach(k=>p[k]=(p[k]||'').trim());
  if(p.id){const i=D.places.findIndex(x=>x.id===p.id);if(i>-1)D.places[i]=p}
  else{p.id=uid();p.created=Date.now();D.places.push(p)}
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
const PLACE_COLS=['name','cat','rating','status','web','gmaps','source','notes','address','city','region','country','lat','lng','who','visited','again','hours','dishes','starts','ends'];
const rowP=p=>{const r={user_id:session.user.id,id:p.id,photos:p.photos||[],photo_v:(p.photos||[]).length?1:0,tags:tagsOf(p),price:p.price||0,created:p.created||0,updated:p.updated||0,deleted:false};PLACE_COLS.forEach(k=>r[k]=p[k]??null);r.rating=p.rating||0;r.status=p.status||'want';r.name=p.name||'';return r};
const placeFromRow=r=>{const p={id:r.id,created:+r.created||0,updated:+r.updated||0};
  // Rows written before several photos were allowed only have photo_v: their photo's key is the place id.
  p.photos=Array.isArray(r.photos)&&r.photos.length?r.photos.filter(k=>typeof k==='string'):(+r.photo_v?[r.id]:[]);PLACE_COLS.forEach(k=>p[k]=r[k]??(k==='lat'||k==='lng'?null:''));p.rating=r.rating||0;p.status=r.status||'want';
  p.tags=Array.isArray(r.tags)?r.tags.filter(t=>typeof t==='string'):[];p.price=r.price||0;return p};
const rowC=(c,i)=>({user_id:session.user.id,id:c.id,name:c.name||'',color:c.color||'#94a3b8',emoji:c.emoji||'📍',position:i,updated:c.updated||0,deleted:false});
const rowL=l=>({user_id:session.user.id,id:l.id,name:l.name||'',date:l.date||'',items:l.items||[],updated:l.updated||0,deleted:false});
const planFromRow=r=>({id:r.id,name:r.name||'',date:r.date||'',items:Array.isArray(r.items)?r.items.filter(x=>typeof x==='string'):[],updated:+r.updated||0});
const catFromRow=r=>({id:r.id,name:r.name,color:col(r.color),emoji:r.emoji||'📍',pos:r.position,updated:+r.updated||0});
const photoPath=id=>`${session.user.id}/${id}.jpg`;
const blobToDataURL=b=>new Promise((res,rej)=>{const f=new FileReader();f.onload=()=>res(f.result);f.onerror=rej;f.readAsDataURL(b)});

// Supabase answers at most a fixed number of rows per request (1000 by default), so tables are
// read in pages, in a stable order, until the count it reports has been reached.
async function selectAll(table,...order){
  const rows=[];
  for(;;){
    let q=sb.from(table).select('*',{count:'exact'});
    for(const c of order)q=q.order(c);
    const {data,error,count}=await q.range(rows.length,rows.length+999);
    if(error)throw error;
    rows.push(...(data||[]));
    if(!data||!data.length||rows.length>=(count??0))return rows;
  }
}
async function pull(){
  const S=D.sync;
  const [cats,places,plans]=await Promise.all(['categories','places','plans'].map(t=>selectAll(t,'id')));
  let catsChanged=false;
  for(const [t,rows,list,from] of [['c',cats,()=>D.cats,catFromRow],['p',places,()=>D.places,placeFromRow],['l',plans,()=>D.plans,planFromRow]]){
    for(const r of rows){
      const arr=list(),i=arr.findIndex(o=>o.id===r.id),local=i>-1?arr[i]:null;
      if(local&&(local.updated||0)>(+r.updated||0))continue;           // local edit is newer: it will be pushed
      if(!local&&S.pushed[t][r.id]&&!r.deleted)continue;               // deleted here, not pushed yet
      if(r.deleted){if(local)arr.splice(i,1);delete S.pushed[t][r.id];continue}
      const o=from(r);if(i>-1)arr[i]=o;else arr.push(o);
      S.seen[t][o.id]=S.pushed[t][o.id]=sig(o);if(t==='c')catsChanged=true;
    }
  }
  if(catsChanged){D.cats.sort((a,b)=>(a.pos??1e9)-(b.pos??1e9));D.cats.forEach((c,i)=>{c.pos=i;S.seen.c[c.id]=sig(c)})}
  // Photos are never changed in place (a new photo gets a new key), so a key is downloaded once.
  gcPhotos();
  for(const p of D.places)for(const k of p.photos||[])if(!PH.has(k)){
    const {data,error}=await sb.storage.from('photos').download(photoPath(k));
    if(!error&&data){await setPhoto(k,await blobToDataURL(data));S.up[k]=1}
  }
}
async function push(){
  const S=D.sync,now=Date.now();
  // New photos first, so a row never points to a file that is not there yet.
  for(const p of D.places)for(const k of p.photos||[])if(!S.up[k]&&PH.has(k)){
    const blob=await (await fetch(PH.get(k))).blob();
    const {error}=await sb.storage.from('photos').upload(photoPath(k),blob,{upsert:true,contentType:'image/jpeg'});if(error)throw error;
    S.up[k]=1;
  }
  for(const [t,table,arr,toRow] of [['c','categories',D.cats,rowC],['p','places',D.places,rowP],['l','plans',D.plans,rowL]]){
    const live=new Set(arr.map(o=>o.id));
    // Signatures are taken now, before the upload: an edit made while it is on its way must
    // still count as not pushed, or it would never be sent.
    const changed=arr.map((o,i)=>({o,i,s:sig(o)})).filter(x=>S.pushed[t][x.o.id]!==x.s);
    const rows=changed.map(x=>toRow(x.o,x.i));
    const gone=Object.keys(S.pushed[t]).filter(id=>!live.has(id));
    const tomb=gone.map(id=>({user_id:session.user.id,id,deleted:true,updated:now}));
    if(!rows.length&&!tomb.length)continue;
    const {error}=await sb.from(table).upsert([...rows,...tomb],{onConflict:'user_id,id'});if(error)throw error;
    for(const x of changed)S.pushed[t][x.o.id]=x.s;
    for(const id of gone)delete S.pushed[t][id];
  }
  // Then remove the cloud files of photos no place uses any more.
  const live=new Set(D.places.flatMap(p=>p.photos||[])),dead=Object.keys(S.up).filter(k=>!live.has(k));
  if(dead.length){const {error}=await sb.storage.from('photos').remove(dead.map(photoPath));if(!error)dead.forEach(k=>delete S.up[k])}
}
async function sync(){
  if(!sb||!session)return;
  if(syncing){again=true;return}
  syncing=true;
  try{
    await phReady.catch(()=>{});await pull();await push();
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
  if(SL.owner&&SL.owner!==s.user.id){SL={owner:null,lists:[],members:[],places:[]};saveSL();delete U.slist}
  if(was!==s.user.id){renderAll();sync();refreshShared().catch(()=>{});if(U.joinCode)openJoin()}
}
async function signIn(){
  const {error}=await sb.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname}});
  if(error)toast(T('No se ha podido iniciar sesión','Could not sign in'));
}
/* Sign-in with a username and a password, next to Google (as in Mis loterías). There is no
 * email: the username becomes a made-up address on a reserved domain that never receives mail,
 * so Supabase can tell taken usernames apart and slow down guessing. In Supabase, the Email
 * provider must be on and "Confirm email" off. Without email a forgotten password cannot be
 * reset: the account is lost (the places stay on the phone). A username account and a Google
 * account are two different accounts, even for the same person.
 */
const USER_DOMAIN='usuarios.mis-sitios.example';  // .example is reserved: it never receives mail
const MIN_PASS=8;      // what older accounts may have: still accepted to sign in
const MIN_NEW_PASS=10; // for new accounts
// The username and password form asks for Cloudflare Turnstile when js/config.js has its public
// site key (captcha); Supabase checks each answer with the secret key, set only in its dashboard.
const CAPTCHA=typeof CFG.captcha==='string'&&/^[\w-]{10,100}$/.test(CFG.captcha)?CFG.captcha:'';
const COMMON_PASSWORDS=new Set([
  '1234567890','0123456789','9876543210','12345678910','123456789a','a123456789',
  '1q2w3e4r5t','qwertyuiop','asdfghjkl','asdfghjklñ','zxcvbnm123','qwerty1234',
  'password','password1','password12','password123','contrasena','contrasena1',
  'contrasena123','micontrasena','iloveyou12','tequiero123','abcdefghij','abc1234567',
  'missitios','missitios1','missitios123','myplaces123','restaurante','madrid2026',
  'realmadrid','realmadrid1','barcelona1','futbol1234','princesa12','mariposa12','superman12']);
// Why a new password is too easy to guess, in words for the person, or null if it is fine:
// long enough, not a well-known one, not the username, not one repeated character or a run of digits.
function weakPassword(pw,user){
  const t=String(pw??'');
  if(t.length<MIN_NEW_PASS)return T(`Debe tener al menos ${MIN_NEW_PASS} caracteres.`,`It must have at least ${MIN_NEW_PASS} characters.`);
  const plain=t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  if(COMMON_PASSWORDS.has(plain))return T('Es de las primeras que prueba quien intenta adivinarlas. Elige otra.','It is one of the first ones people try when guessing. Choose another.');
  if(user&&plain.includes(user.toLowerCase()))return T('No puede llevar dentro tu usuario.','It cannot contain your username.');
  if(/^(.)\1+$/.test(plain))return T('No puede ser el mismo carácter repetido.','It cannot be one character repeated.');
  if(/^\d+$/.test(plain)&&('01234567890123456789'.includes(plain)||'98765432109876543210'.includes(plain)))return T('No puede ser una serie de números seguidos.','It cannot be a run of consecutive digits.');
  return null;
}
// While the Google app is in "Testing", Google only lets in the accounts added as test users.
// Set to false once the app is published in Google Cloud, to hide the notice.
const GOOGLE_TESTING=true;
const normUser=t=>{const n=String(t??'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,'.');
  return /^[a-z0-9][a-z0-9._-]{2,29}$/.test(n)?n:null};
const userEmail=u=>u+'@'+USER_DOMAIN;
// The username of an account made here, or '' for a Google account.
const userOf=u=>{const e=(u&&u.email)||'';return e.endsWith('@'+USER_DOMAIN)?e.slice(0,-USER_DOMAIN.length-1):''};
function loginHTML(){
  const up=U.lgMode==='up';
  return `<div id="lg-box"><button class="btn main" id="lg-google" style="width:100%">${T('Continuar con Google','Continue with Google')}</button>
    ${GOOGLE_TESTING?`<p class="hint" style="margin:6px 0 0">${T('Con Google solo pueden entrar las cuentas que haya autorizado quien gestiona la app. Si no te deja, pídeselo o crea una cuenta con usuario y contraseña.','With Google, only the accounts allowed by whoever runs the app can sign in. If it does not let you in, ask them, or create an account with a username and password.')}</p>`:''}
    <p class="orline"><span>${T('o con usuario y contraseña','or with a username and password')}</span></p>
    <div class="tog"><button type="button" data-lg="in" class="${up?'':'on'}" aria-pressed="${!up}">${T('Entrar','Sign in')}</button><button type="button" data-lg="up" class="${up?'on':''}" aria-pressed="${up}">${T('Crear cuenta','Create account')}</button></div>
    <form id="lg-form" autocomplete="on">
      <input id="lg-user" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="30" placeholder="${T('Usuario','Username')}" aria-label="${T('Usuario','Username')}">
      ${up?`<input id="lg-name" autocomplete="name" maxlength="60" placeholder="${T('Tu nombre (lo verán en las listas compartidas)','Your name (shown in shared lists)')}" aria-label="${T('Tu nombre','Your name')}">`:''}
      <div class="pwrow"><input id="lg-pass" name="password" type="password" autocomplete="${up?'new-password':'current-password'}" placeholder="${T('Contraseña','Password')}" aria-label="${T('Contraseña','Password')}"><button type="button" class="btn" id="lg-show" aria-pressed="false">${T('Ver','Show')}</button></div>
      ${up?`<p class="hint" style="margin:6px 0 0">${T(`Al menos ${MIN_NEW_PASS} caracteres; mejor tres o cuatro palabras que solo tú relaciones («gato-tejado-lunes-azul»). Usuario: letras, números, punto, guion o guion bajo.`,`At least ${MIN_NEW_PASS} characters; better three or four words only you would connect (“cat-roof-monday-blue”). Username: letters, numbers, dot, dash or underscore.`)}</p>
      <div class="checks" style="margin-top:10px"><label><input type="checkbox" id="lg-ack"> ${T('La he apuntado: si la olvido, no se puede recuperar (no hay correo).','I have written it down: if I forget it, it cannot be recovered (there is no email).')}</label></div>`:''}
      <div id="lg-cap" class="captcha"></div>
      <button class="btn wide" id="lg-go" type="submit">${up?T('Crear cuenta','Create account'):T('Entrar','Sign in')}</button>
    </form>
    <p class="hint">${T('Con Google y con usuario son cuentas distintas: entra siempre de la misma forma para ver tus sitios.','Google and a username are separate accounts: always sign in the same way to see your places.')}</p></div>`;
}
// root: the sheet holding loginHTML(); redraw: draws that sheet again (switching tabs or once signed in).
function wireLogin(root,redraw){
  const captcha=window.mountCaptcha?mountCaptcha(root.querySelector('#lg-cap'),CAPTCHA,LANG):{token:async()=>'',reset(){}};
  const q=id=>root.querySelector('#'+id);
  q('lg-google').onclick=signIn;
  root.querySelectorAll('[data-lg]').forEach(b=>b.onclick=()=>{if(U.lgMode===b.dataset.lg)return;U.lgMode=b.dataset.lg;saveUI();const u=q('lg-user').value;redraw();const n=root.querySelector('#lg-user');if(n)n.value=u});
  // Safari on iPhone may refuse to change the type of a password field after offering a strong
  // password, so the field is swapped for a new one with the same value.
  q('lg-show').onclick=()=>{const old=q('lg-pass'),show=old.type==='password',n=old.cloneNode();n.type=show?'text':'password';n.value=old.value;old.replaceWith(n);
    q('lg-show').textContent=show?T('Ocultar','Hide'):T('Ver','Show');q('lg-show').setAttribute('aria-pressed',show)};
  q('lg-form').onsubmit=async e=>{e.preventDefault();
    const up=U.lgMode==='up',user=normUser(q('lg-user').value),pass=q('lg-pass').value,go=q('lg-go');
    const no=(m,f)=>{toast(m,4500);if(f){const x=q(f);if(x)x.focus()}};
    if(!user)return no(T('El usuario debe tener de 3 a 30 letras o números (también vale punto, guion o guion bajo).','The username must have 3 to 30 letters or numbers (dot, dash and underscore are fine too).'),'lg-user');
    if(up){const weak=weakPassword(pass,user);if(weak)return no(T('Esa contraseña es fácil de adivinar. ','That password is easy to guess. ')+weak,'lg-pass')}
    else if(pass.length<MIN_PASS)return no(T(`La contraseña debe tener al menos ${MIN_PASS} caracteres.`,`The password must have at least ${MIN_PASS} characters.`),'lg-pass');
    if(up&&!q('lg-ack').checked)return no(T('Marca que la has apuntado: si la olvidas, no se puede recuperar.','Tick that you have written it down: if you forget it, it cannot be recovered.'));
    go.disabled=true;go.textContent=T('Un momento…','One moment…');
    const name=up?q('lg-name').value.trim().slice(0,60):'',idle=()=>{go.disabled=false;go.textContent=up?T('Crear cuenta','Create account'):T('Entrar','Sign in')};
    let token='';try{token=await captcha.token()}catch(err){idle();return no(T('No se ha podido comprobar que no eres un robot. Revisa la conexión y vuelve a pulsar.','Could not check that you are not a robot. Check your connection and tap again.'))}
    const cap=token?{captchaToken:token}:{};
    let r;try{r=up?await sb.auth.signUp({email:userEmail(user),password:pass,options:{data:{full_name:name||user},...cap}})
      :await sb.auth.signInWithPassword({email:userEmail(user),password:pass,options:cap})}catch(err){r={error:{message:String(err)}}}
    captcha.reset();  // each answer works only once
    const er=r.error,code=er&&(er.code||''),msg=er&&(er.message||'');
    if(!er&&r.data&&r.data.session){U.lgMode='in';saveUI();toast(up?T('Cuenta creada','Account created'):T('Sesión iniciada','Signed in'));redraw();return}
    idle();
    if(!er)return no(T('La cuenta se ha creado, pero Supabase pide confirmar el correo. Desactiva «Confirm email» en Supabase (Authentication → Sign In / Providers → Email).','The account was created, but Supabase asks to confirm the email. Turn off “Confirm email” in Supabase (Authentication → Sign In / Providers → Email).'));
    if(code==='user_already_exists'||code==='email_exists'||/already registered/i.test(msg))return no(T('Ese usuario ya existe. Elige otro, o entra si es tuyo.','That username is taken. Choose another, or sign in if it is yours.'),'lg-user');
    if(code==='invalid_credentials'||/invalid login/i.test(msg))return no(T('Usuario o contraseña incorrectos.','Wrong username or password.'),'lg-pass');
    if(code==='email_not_confirmed')return no(T('Supabase pide confirmar el correo: desactiva «Confirm email» en Supabase.','Supabase asks to confirm the email: turn off “Confirm email” in Supabase.'));
    if(code==='weak_password')return no(T('Esa contraseña es demasiado fácil. Prueba con una más larga.','That password is too easy. Try a longer one.'),'lg-pass');
    if(code==='email_provider_disabled'||code==='signup_disabled')return no(T('El acceso con usuario no está activado en Supabase (proveedor Email).','Username sign-in is not turned on in Supabase (Email provider).'));
    if(code==='captcha_failed'||/captcha/i.test(msg))return no(CAPTCHA?T('No se ha podido comprobar que no eres un robot. Vuelve a pulsar.','Could not check that you are not a robot. Tap again.'):T('Supabase pide comprobar que no eres un robot, pero esta copia de la app no tiene la clave de Cloudflare Turnstile (captcha en js/config.js).','Supabase asks for the “not a robot” check, but this copy of the app has no Cloudflare Turnstile key (captcha in js/config.js).'));
    if(er.status===429||code==='over_request_rate_limit')return no(T('Demasiados intentos seguidos. Espera un poco y vuelve a probar.','Too many attempts in a row. Wait a little and try again.'));
    no(T('No se ha podido. ¿Tienes conexión?','That did not work. Are you online?')+(msg?' ('+msg.slice(0,80)+')':''));
  };
}
// Sign-in on its own sheet (from shared lists or an invite); then(): what to show once signed in.
function openLogin(then){
  const draw=()=>{if(session){then?then():closeSheet();return}
    openSheet(`<h2>${T('Iniciar sesión','Sign in')}</h2><p class="sub">${T('Tus sitios personales siguen siendo solo tuyos.','Your own places stay yours only.')}</p>${loginHTML()}`,true);wireLogin($('#sheet'),draw)};
  draw();
}
async function signOut(){
  try{await sb.auth.signOut()}catch(e){}
  session=null;D=fresh();D.sync=SYNC0();PH.clear();await photoDB.clear().catch(()=>{});
  SL={owner:null,lists:[],members:[],places:[]};try{localStorage.removeItem(SKEY)}catch(e){}delete U.slist;
  try{localStorage.setItem(KEY,JSON.stringify(D))}catch(e){}
  U.cats=[];U.zone='all';renderAll();closeSheet();toast(T('Sesión cerrada','Signed out'));
}
const ago=t=>{if(!t)return T('todavía no','not yet');const m=Math.round((Date.now()-t)/60000);return m<1?T('ahora mismo','just now'):m<60?T(`hace ${m} min`,`${m} min ago`):T(`hace ${Math.round(m/60)} h`,`${Math.round(m/60)} h ago`)};
function accountHTML(){
  if(!sb)return `<p class="hint" style="margin:0">${T('La sincronización en la nube no está configurada en esta copia de la app.','Cloud sync is not set up in this copy of the app.')}</p>`;
  if(!session)return `<p class="hint" style="margin:0 0 8px">${T('Inicia sesión para guardar tus sitios en la nube: no se pierden si borras el navegador y los tienes en todos tus dispositivos.','Sign in to keep your places in the cloud: they are not lost if you clear the browser, and you have them on all your devices.')}</p>
    ${loginHTML()}`;
  const u=session.user,un=userOf(u),name=u.user_metadata?.full_name||un||u.email;
  return `<div class="acct"><b>${esc(name)}</b><small>${un?esc(T('Usuario: ','Username: ')+un):esc(u.email||'')}</small><small>${T('Sincronizado','Synced')} ${esc(ago(D.sync.last))}</small></div>
    <div class="row"><button class="btn" id="s-sync">${T('Sincronizar ahora','Sync now')}</button><button class="btn danger" id="s-logout">${T('Cerrar sesión','Sign out')}</button></div>`;
}
function wireAccount(s){
  if(s.querySelector('#lg-box'))wireLogin(s,()=>openSettings());
  const sy=s.querySelector('#s-sync');if(sy)sy.onclick=async()=>{sy.textContent=T('Sincronizando…','Syncing…');await sync();openSettings()};
  const lo=s.querySelector('#s-logout');if(lo)lo.onclick=()=>{if(armed!=='out'){armed='out';lo.textContent=T('¿Seguro? Toca otra vez','Sure? Tap again');toast(T('Se borrarán los datos de este dispositivo; siguen en tu cuenta','The data on this device will be removed; it stays in your account'),4000);return}signOut()};
}
if(sb){
  sb.auth.onAuthStateChange((ev,s)=>{onSession(s);if(s&&/[?&]code=/.test(location.search))history.replaceState(null,'',location.pathname+location.hash)});
  sb.auth.getSession().then(({data})=>onSession(data.session)).catch(()=>{});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){scheduleSync();if(U.slist)refreshShared().catch(()=>{})}});
  addEventListener('online',scheduleSync);
}

/* ---------- Settings: categories, backup ---------- */
function openSettings(){
  openSheet(`
    <h2>${T('Ajustes','Settings')}</h2>
    <div class="row" style="margin:6px 0 4px"><button class="btn" id="s-stats">📊 ${T('Estadísticas','Stats')}</button><button class="btn" id="s-world">🗺️ ${T('Mapa recorrido','Travel map')}</button></div>
    <p class="sub">${nPlaces(D.places.length)} ${T(D.places.length===1?'guardado':'guardados','saved')}.</p>
    <h3>${T('Cuenta','Account')}</h3>
    ${accountHTML()}
    <h3>${T('Tipos de sitio (tus listas)','Place types (your lists)')}</h3>
    <div>${D.cats.map((c,i)=>`<div class="mng erow"><button class="ebtn" data-ci="${i}" data-v="${esc(emo(c))}" aria-label="${T('Cambiar emoji','Change emoji')}">${esc(emo(c))}</button><input type="color" data-cc="${i}" value="${col(c.color)}" aria-label="Color"><input data-cn="${i}" value="${esc(c.name)}" aria-label="${T('Nombre del tipo','Type name')}"><button class="x" data-dc="${i}" aria-label="${T('Borrar tipo','Delete type')}">×</button></div>`).join('')}</div>
    <div class="row erow"><button class="ebtn" id="s-newe" data-v="📍" aria-label="${T('Elegir emoji','Choose emoji')}">📍</button><input id="s-newc" placeholder="${T('Nuevo tipo (ej. Floristerías)','New type (e.g. Florists)')}"><button class="btn" id="s-addc" style="flex:none">${T('Añadir','Add')}</button></div>
    ${emojiGrid()}
    <h3>${T('Importar tus listas de Google Maps','Import your Google Maps lists')}</h3>
    <p class="hint" style="margin:0 0 8px">${T('En <b>takeout.google.com</b> marca solo <b>Guardado</b>, descarga el .zip y elígelo aquí (también valen los .csv o .json de dentro).','On <b>takeout.google.com</b> select only <b>Saved</b>, download the .zip and choose it here (the .csv or .json files inside also work).')}</p>
    <button class="btn" id="s-gm" style="width:100%">${T('Elegir archivo de Google Takeout','Choose a Google Takeout file')}</button>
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
  $('#s-gm').onclick=()=>$('#gmFile').click();
  $('#s-stats').onclick=openStats;$('#s-world').onclick=openWorld;
  $('#s-copy').onclick=async()=>{try{await navigator.clipboard.writeText(JSON.stringify(D));toast(T('Copiado. Pégalo en una nota para guardarlo','Copied. Paste it into a note to keep it'))}catch(e){toast(T('No se ha podido copiar','Could not copy'))}};
  const w=$('#s-wipe');w.onclick=()=>{if(armed!=='wipe'){armed='wipe';w.textContent=T('¿Seguro? Toca otra vez','Sure? Tap again');return}D.places=[];save();PH.clear();photoDB.clear().catch(()=>{});U.cats=[];U.zone='all';renderAll();closeSheet();toast(T('Sitios borrados','Places deleted'))};
}
$('#impFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const j=JSON.parse(await f.text());if(!Array.isArray(j.places))throw 0;
    const ids=new Map(D.places.map((p,i)=>[p.id,i]));
    const ph=j.photos&&typeof j.photos==='object'?j.photos:{},okPh=k=>typeof ph[k]==='string'&&ph[k].startsWith('data:image/');
    j.places.forEach(p=>{if(!p||!p.name)return;if(!p.id)p.id=uid();delete p.lists;
      // Older backups: one photo per place, stored under the place id.
      if(!Array.isArray(p.photos))p.photos=okPh(p.id)?[p.id]:[];
      p.photos=p.photos.filter(k=>typeof k==='string'&&(okPh(k)||PH.has(k)));delete p.photoV;
      ids.has(p.id)?D.places[ids.get(p.id)]=p:D.places.push(p)});
    (Array.isArray(j.cats)?j.cats:[]).forEach(c=>{if(c&&typeof c.id==='string'&&!D.cats.some(x=>x.id===c.id))D.cats.push({...c,name:String(c.name||'').slice(0,60),emoji:String(c.emoji||'📍').slice(0,16),color:col(c.color)})});
    const used=new Set(D.places.flatMap(p=>p.photos));
    for(const k of Object.keys(ph))if(okPh(k)&&used.has(k))await setPhoto(k,ph[k]);
    save();renderAll();fitAll();closeSheet();toast(T('Importados ','Imported ')+nPlaces(j.places.length));backfill();
  }catch(err){toast(T('Ese archivo no es una copia válida','That file is not a valid backup'))}
};

/* ---------- Import from Google Maps (Google Takeout) ----------
 * Takeout's "Saved" gives one CSV per list (Title, Note, URL, Comment) and "Saved Places.json"
 * (GeoJSON with coordinates). CSV links carry no coordinates, so after importing, each place is
 * looked up by name near you with Photon and placed only if the name found matches.
 */
// Minimal .zip reader (stored or deflated entries), enough for a Takeout export.
async function unzip(buf){
  const v=new DataView(buf),out=[],dec=new TextDecoder();
  let e=-1;for(let i=buf.byteLength-22;i>=Math.max(0,buf.byteLength-65557);i--)if(v.getUint32(i,true)===0x06054b50){e=i;break}
  if(e<0)throw new Error('zip');
  let o=v.getUint32(e+16,true);const n=v.getUint16(e+10,true);
  for(let i=0;i<n;i++){
    if(v.getUint32(o,true)!==0x02014b50)throw new Error('zip');
    const method=v.getUint16(o+10,true),size=v.getUint32(o+20,true),nl=v.getUint16(o+28,true),xl=v.getUint16(o+30,true),cl=v.getUint16(o+32,true),lo=v.getUint32(o+42,true);
    const name=dec.decode(new Uint8Array(buf,o+46,nl));o+=46+nl+xl+cl;
    if(!/\.(csv|json)$/i.test(name))continue;
    const start=lo+30+v.getUint16(lo+26,true)+v.getUint16(lo+28,true),data=new Uint8Array(buf,start,size);
    let bytes=data;
    if(method===8)bytes=new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    else if(method!==0)continue;
    out.push({name,text:dec.decode(bytes)});
  }
  return out;
}
function parseCSV(t){
  const rows=[];let row=[],f='',q=false;t=t.replace(/^\uFEFF/,'');
  for(let i=0;i<t.length;i++){const ch=t[i];
    if(q){if(ch==='"'){if(t[i+1]==='"'){f+='"';i++}else q=false}else f+=ch}
    else if(ch==='"')q=true;else if(ch===',')row.push(f),f='';
    else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&t[i+1]==='\n')i++;row.push(f);rows.push(row);row=[];f=''}
    else f+=ch}
  if(f||row.length){row.push(f);rows.push(row)}
  return rows.filter(r=>r.some(x=>x.trim()));
}
// One file → one list {name, items:[{name, note, url, lat, lng, address}]}, or null if it is not a Takeout list.
function readTakeout(fname,text){
  const base=fname.split('/').pop().replace(/\.(csv|json)$/i,'');
  if(/\.csv$/i.test(fname)){
    const rows=parseCSV(text);if(!rows.length)return null;
    const h=rows[0].map(x=>x.trim().toLowerCase()),col=(...n)=>h.findIndex(x=>n.includes(x));
    const ti=col('title','título','titulo'),ni=col('note','nota'),ui=col('url'),ci=col('comment','comentario');
    if(ti<0||ui<0)return null;
    const items=rows.slice(1).map(r=>{const url=(r[ui]||'').trim(),g=parseGmaps(url);
      return {name:(r[ti]||'').trim()||g.name||'',note:[r[ni],r[ci]].map(x=>(x||'').trim()).filter(Boolean).join('\n'),url,lat:g.lat??null,lng:g.lng??null,address:''}}).filter(x=>x.name);
    return {name:base,items};
  }
  let j;try{j=JSON.parse(text)}catch(e){return null}
  if(!j||!Array.isArray(j.features))return null;
  const items=j.features.map(f=>{const pr=f.properties||{},loc=pr.location||pr.Location||{},c=f.geometry&&f.geometry.coordinates||[],
    lat=+c[1],lng=+c[0],ok=isFinite(lat)&&isFinite(lng)&&(lat||lng);
    return {name:(loc.name||loc['Business Name']||pr.Title||'').trim(),note:'',url:pr.google_maps_url||pr['Google Maps URL']||'',lat:ok?lat:null,lng:ok?lng:null,address:loc.address||loc.Address||''}}).filter(x=>x.name);
  return items.length?{name:base,items}:null;
}
const normName=s=>(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
// Same place if most words of the shorter name appear in the longer one.
function sameName(a,b){
  a=normName(a);b=normName(b);if(!a||!b)return false;if(a.includes(b)||b.includes(a))return true;
  const [x,y]=a.length<b.length?[a,b]:[b,a],w=x.split(' '),ys=new Set(y.split(' '));
  return w.filter(t=>ys.has(t)).length/w.length>=.6;
}
async function importGoogle(files){
  const lists=[];
  try{
    for(const f of files){
      const parts=/\.zip$/i.test(f.name)?await unzip(await f.arrayBuffer()):[{name:f.name,text:await f.text()}];
      for(const x of parts){const l=readTakeout(x.name,x.text);if(l&&l.items.length)lists.push(l)}
    }
  }catch(e){toast(T('No he podido leer ese archivo','Could not read that file'));return}
  if(!lists.length){toast(T('No encuentro listas de Google Maps en ese archivo','No Google Maps lists found in that file'),4000);return}
  lists.forEach(l=>{l.on=true;l.status=/favorit|visitad|been|starred|destacad/i.test(l.name)?'been':'want'});
  const draw=()=>{const n=lists.filter(l=>l.on).reduce((t,l)=>t+l.items.length,0);
    openSheet(`<h2>${T('Importar de Google Maps','Import from Google Maps')}</h2>
      <p class="sub">${T('Elige qué listas importar y si son sitios pendientes o en los que ya has estado.','Choose which lists to import and whether they are places to visit or places you have been.')}</p>
      ${lists.map((l,i)=>`<div class="gml"><label><input type="checkbox" data-on="${i}"${l.on?' checked':''}> <b>${esc(l.name)}</b> <small>${l.items.length}</small></label>
        <div class="tog sm">${[['want',T('Pendientes','To visit')],['been',T('Ya he ido','Been there')]].map(([v,t])=>`<button type="button" data-st="${i}" data-v="${v}" class="${l.status===v?'on':''}">${t}</button>`).join('')}</div></div>`).join('')}
      <p class="hint">${T('Google no incluye la ubicación en sus listas: buscaré cada sitio por su nombre cerca de ti. Los que no encuentre quedarán en la lista, sin ubicación.','Google does not include the location in its lists: I will look up each place by name near you. Those I cannot find stay in the list, without a location.')}</p>
      <div class="row" style="margin-top:16px"><button class="btn" id="gm-no">${T('Cancelar','Cancel')}</button><button class="btn main" id="gm-go"${n?'':' disabled'}>${T('Importar','Import')} ${nPlaces(n)}</button></div>`,true);
    const s=$('#sheet');
    s.querySelectorAll('[data-on]').forEach(b=>b.onchange=()=>{lists[+b.dataset.on].on=b.checked;draw()});
    s.querySelectorAll('[data-st]').forEach(b=>b.onclick=()=>{lists[+b.dataset.st].status=b.dataset.v;draw()});
    $('#gm-no').onclick=closeSheet;$('#gm-go').onclick=()=>runImport(lists.filter(l=>l.on));
  };
  draw();
}
async function runImport(lists){
  const now=Date.now(),added=[];let dup=0;
  for(const l of lists){
    const type=D.cats.find(c=>normName(c.name)===normName(l.name));
    for(const it of l.items){
      const p={id:uid(),name:it.name.slice(0,120),cat:type?type.id:(D.cats.find(c=>c.id==='otro')||D.cats[D.cats.length-1]).id,rating:0,status:l.status,web:'',gmaps:it.url,source:'',
        notes:it.note,address:it.address,city:'',region:'',country:'',lat:it.lat,lng:it.lng,photos:[],who:'',visited:'',again:'',hours:'',created:now+added.length,_t:!type};
      if(isDup(p)){dup++;continue}
      added.push(p);
    }
  }
  if(!added.length){closeSheet();toast(T('Ya tenías todos esos sitios','You already had all those places'));return}
  // Look up the ones without coordinates, one by one, near you (or the visible map).
  const todo=added.filter(p=>p.lat==null),b=bias();let found=0;
  openSheet(`<h2>${T('Importando…','Importing…')}</h2><p class="sub" id="gm-prog"></p>`);
  const prog=t=>{const e=$('#gm-prog');if(e)e.textContent=t};
  for(let i=0;i<todo.length;i++){
    const p=todo[i];prog(T(`Buscando ubicaciones: ${i+1} de ${todo.length}…`,`Finding locations: ${i+1} of ${todo.length}…`));
    try{const it=(await photon(p.name,b)).find(x=>sameName(x.name,p.name));
      if(it){p.lat=+it.lat.toFixed(6);p.lng=+it.lng.toFixed(6);p.address=p.address||it.address;p.city=it.city||'';if(p._t&&it.cat)p.cat=it.cat;found++}}catch(e){}
    await sleep(250);
  }
  added.forEach(p=>{delete p._t;D.places.push(p)});
  save();renderAll();fitAll();backfill();
  const miss=added.filter(p=>p.lat==null).length;
  openSheet(`<h2>${T('Importación terminada','Import finished')}</h2>
    <p class="sub">${T('Añadidos','Added')} ${nPlaces(added.length)}${dup?T(` (${dup} ya los tenías)`,` (${dup} you already had)`):''}.</p>
    ${miss?`<p>${T(`${miss} no tienen ubicación: salen en la lista y puedes buscarlos al editarlos.`,`${miss} have no location: they show in the list and you can find them when editing.`)}</p>`:''}
    <p class="hint">${T('Revisa que las ubicaciones encontradas sean las buenas: la búsqueda por nombre a veces se equivoca.','Check that the locations found are right: searching by name is sometimes wrong.')}</p>
    <div class="row" style="margin-top:16px"><button class="btn main" id="gm-ok">${T('Ver la lista','See the list')}</button></div>`);
  $('#gm-ok').onclick=()=>{closeSheet();U.sort='recent';setView('list');renderAll()};
}
$('#gmFile').onchange=e=>{const fs=[...e.target.files];e.target.value='';if(fs.length)importGoogle(fs)};

/* ---------- Statistics ---------- */
// Horizontal bars: label, bar (length = value / max) and the value as text. Colour only marks identity.
const hbars=(rows,max)=>`<ul class="hb">${rows.map(r=>`<li title="${esc(r.label)}: ${r.v}"><span class="hl">${r.pre?esc(r.pre)+' ':''}${esc(r.label)}</span><span class="ht"><i style="width:${Math.max(2,r.v/max*100)}%;--c:${r.c?col(r.c):'var(--acc)'}"></i></span><b>${r.v}</b></li>`).join('')}</ul>`;
function openStats(){
  const P=D.places,been=P.filter(p=>p.status==='been'),want=P.length-been.length,photos=P.reduce((t,p)=>t+(p.photos||[]).length,0);
  const rated=P.filter(p=>p.rating),avg=rated.length?(rated.reduce((t,p)=>t+p.rating,0)/rated.length).toFixed(1).replace('.',EN?'.':','):'–';
  // Visits per month, last 12 months.
  const now=new Date(),months=[...Array(12)].map((_,i)=>{const d=new Date(now.getFullYear(),now.getMonth()-11+i,1);return {k:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'),d,v:0}});
  been.forEach(p=>{const m=months.find(x=>p.visited&&p.visited.startsWith(x.k));if(m)m.v++});
  const mMax=Math.max(1,...months.map(m=>m.v)),mLab=m=>m.d.toLocaleDateString(LOC,{month:'short'}).replace('.',''),mFull=m=>m.d.toLocaleDateString(LOC,{month:'long',year:'numeric'});
  const top=months.reduce((a,m)=>m.v>a.v?m:a,months[0]);
  // Types by places visited, cities by places saved.
  const byType=D.cats.map(c=>({label:c.name,pre:emo(c),c:c.color,v:been.filter(p=>p.cat===c.id).length})).filter(r=>r.v).sort((a,b)=>b.v-a.v).slice(0,6);
  const cities=new Map();P.forEach(p=>{if(p.city)cities.set(p.city,(cities.get(p.city)||0)+1)});
  const byCity=[...cities].map(([label,v])=>({label,v})).sort((a,b)=>b.v-a.v).slice(0,5);
  // Who recommends best: of their places you have been to, how many you would go back to.
  const ppl=people().map(n=>{const a=P.filter(p=>(p.who||'').trim()===n),b=a.filter(p=>p.status==='been');
    return {n,total:a.length,been:b.length,yes:b.filter(p=>p.again==='yes').length,no:b.filter(p=>p.again==='no').length}})
    .sort((x,y)=>(y.yes-y.no)-(x.yes-x.no)||y.been-x.been||y.total-x.total).slice(0,8);
  const pl=(n,es1,es,en1,en)=>n===1?T(es1,en1):T(es,en);
  const tile=(v,l)=>`<div class="kpi"><b>${v}</b><span>${l}</span></div>`;
  openSheet(`<h2>${T('Tus estadísticas','Your stats')}</h2>
    <button class="btn wide" id="st-world" style="margin-top:8px">🗺️ ${T('Tu mapa recorrido: países y ciudades','Your travel map: countries and cities')}</button>
    ${P.length?`<div class="kpis">${tile(P.length,pl(P.length,'sitio','sitios','place','places'))}${tile(been.length+(P.length?` <small>${Math.round(been.length/P.length*100)}%</small>`:''),pl(been.length,'visitado','visitados','visited','visited'))}${tile(want,pl(want,'pendiente','pendientes','to visit','to visit'))}${tile(photos,pl(photos,'foto','fotos','photo','photos'))}${tile(avg+(rated.length?' ★':''),T('nota media','average rating'))}${tile(D.plans.length,pl(D.plans.length,'plan','planes','plan','plans'))}</div>
    <h3>${T('Visitas en los últimos 12 meses','Visits in the last 12 months')}</h3>
    ${been.some(p=>p.visited)?`<div class="vb" role="img" aria-label="${esc(months.map(m=>mFull(m)+': '+m.v).join(', '))}">${months.map(m=>`<div class="vc" title="${esc(mFull(m))}: ${m.v}"><span class="vv">${m===top&&m.v?m.v:''}</span><i style="height:${m.v/mMax*100}%"></i><small>${esc(mLab(m))}</small></div>`).join('')}</div>
      <details class="tbl"><summary>${T('Ver como tabla','Show as a table')}</summary><table>${months.map(m=>`<tr><td>${esc(mFull(m))}</td><td>${m.v}</td></tr>`).join('')}</table></details>`
      :`<p class="hint">${T('Cuando marques sitios como «Ya he ido», verás aquí tus visitas por mes.','When you mark places as “Been there”, your visits per month will show here.')}</p>`}
    ${byType.length?`<h3>${T('Tus tipos favoritos','Your favourite types')} <small>${T('por sitios visitados','by places visited')}</small></h3>${hbars(byType,byType[0].v)}`:''}
    ${byCity.length?`<h3>${T('Ciudades con más sitios','Cities with most places')}</h3>${hbars(byCity,byCity[0].v)}`:''}
    ${ppl.length?`<h3>${T('Quién te recomienda mejor','Who recommends best')}</h3>
      <table class="ppl"><thead><tr><th>${T('Persona','Person')}</th><th>${T('Sitios','Places')}</th><th>${T('Visitados','Visited')}</th><th>${T('¿Repetirías?','Go back?')}</th></tr></thead><tbody>
      ${ppl.map(r=>`<tr><td>${esc(r.n)}</td><td>${r.total}</td><td>${r.been}</td><td>${r.yes||r.no?`👍 ${r.yes} · 👎 ${r.no}`:'–'}</td></tr>`).join('')}</tbody></table>
      <p class="hint">${T('Ordenado por los sitios a los que repetirías.','Sorted by the places you would go back to.')}</p>`:''}`
    :`<p class="hint">${T('Guarda tus primeros sitios y aquí verás tus números.','Save your first places and your numbers will show here.')}</p>`}`);
  $('#st-world').onclick=openWorld;
}

/* ---------- Plans: places for a day or a trip, in visiting order ---------- */
function openPlans(){
  const ls=D.plans.slice().sort((a,b)=>(a.date||'9')<(b.date||'9')?-1:(a.date||'9')>(b.date||'9')?1:a.name.localeCompare(b.name,'es'));
  openSheet(planTabs('plans')+`<h2>${T('Planes','Plans')}</h2>
    <p class="sub">${T('Junta sitios para un día o un viaje y míralos en orden en el mapa.','Group places for a day or a trip and see them in order on the map.')}</p>
    ${ls.length?`<ul class="plist">${ls.map(l=>{const a=planPlaces(l);return `<li><button data-plan="${esc(l.id)}"><span><b>${esc(l.name)}</b><small>${l.date?esc(fmtDay(l.date))+' · ':''}${nPlaces(a.length)}</small></span><span class="pe">${a.slice(0,5).map(p=>esc(emo(cat(p.cat)))).join('')}</span></button></li>`}).join('')}</ul>`
      :`<p class="hint">${T('Aún no tienes planes. Crea uno y añade sitios desde su ficha, con «Añadir a un plan».','You have no plans yet. Create one and add places from their card, with “Add to a plan”.')}</p>`}
    <div class="row" style="margin-top:14px"><input id="pl-new" placeholder="${T('Nuevo plan (ej. Sábado en Valencia)','New plan (e.g. Saturday in Lisbon)')}" autocomplete="off"><button class="btn main" id="pl-add" style="flex:none">${T('Crear','Create')}</button></div>`);
  const s=$('#sheet');wireTabs();
  s.querySelectorAll('[data-plan]').forEach(b=>b.onclick=()=>openPlan(b.dataset.plan));
  const add=()=>{const v=$('#pl-new').value.trim();if(!v){$('#pl-new').focus();return}const l={id:uid(),name:v.slice(0,80),date:'',items:[]};D.plans.push(l);save();openPlan(l.id)};
  $('#pl-add').onclick=add;$('#pl-new').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();add()}});
}
// Directions in Google Maps from where you are through every stop (Google takes up to 9 stops in between).
function planRoute(a){
  const pts=a.filter(p=>p.lat!=null).slice(0,10).map(p=>p.lat+','+p.lng);if(!pts.length)return '';
  const last=pts.pop();return 'https://www.google.com/maps/dir/?api=1&destination='+last+(pts.length?'&waypoints='+encodeURIComponent(pts.join('|')):'');
}
function openPlan(id,keep){
  const l=plan(id);if(!l){openPlans();return}
  const a=planPlaces(l),route=planRoute(a);
  openSheet(`<button class="back" id="pl-back">‹ ${T('Planes','Plans')}</button>
    <input class="ptitle" id="pl-name" value="${esc(l.name)}" aria-label="${T('Nombre del plan','Plan name')}">
    <div class="row" style="margin-top:4px;align-items:center"><label for="pl-date" style="margin:0;flex:none">${T('Fecha','Date')}</label><input id="pl-date" type="date" value="${esc(l.date)}"></div>
    ${a.length?`<ol class="pitems">${a.map((p,i)=>{const prev=a[i-1],c=cat(p.cat);return `<li><span class="num" style="--c:${col(c.color)}">${i+1}</span>
      <button class="pit" data-open="${esc(p.id)}"><b>${esc(p.name)}</b><small>${esc(emo(c))} ${esc(c.name)}${prev&&prev.lat!=null&&p.lat!=null?' · '+T('a ','')+fmtD(dist(prev,p))+T(' del anterior',' from the previous one'):''}</small></button>
      <span class="pmv"><button data-up="${i}" aria-label="${T('Subir','Move up')}"${i?'':' disabled'}>↑</button><button data-down="${i}" aria-label="${T('Bajar','Move down')}"${i<a.length-1?'':' disabled'}>↓</button><button data-rm="${i}" aria-label="${T('Quitar del plan','Remove from plan')}">×</button></span></li>`}).join('')}</ol>`
      :`<p class="hint">${T('Este plan está vacío. Abre un sitio y toca «Añadir a un plan».','This plan is empty. Open a place and tap “Add to a plan”.')}</p>`}
    ${a.length?`<div class="acts">
      <a href="#" id="pl-map">${T('Ver en el mapa','See on map')}</a>
      <a href="#" id="pl-sort" class="${a.length>2?'':'off'}">${T('Ordenar por cercanía','Sort by distance')}</a>
      <a class="main ${route?'':'off'}" href="${esc(route||'#')}" target="_blank" rel="noopener">${T('Ruta','Route')}</a>
      <a href="#" id="pl-share" class="wide">${T('Compartir el plan','Share the plan')}</a>
      ${l.date?`<a href="#" id="pl-cal" class="wide">📅 ${T('Añadir al calendario, con aviso la víspera','Add to calendar, with a reminder the day before')}</a>`:''}</div>`:''}
    <button class="btn danger" id="pl-del" style="width:100%;margin-top:6px">${T('Borrar plan','Delete plan')}</button>`,keep);
  const s=$('#sheet'),move=(i,j)=>{const it=l.items.filter(x=>D.places.some(p=>p.id===x));[it[i],it[j]]=[it[j],it[i]];l.items=it;save();renderMap();openPlan(id,true)};
  $('#pl-back').onclick=openPlans;
  $('#pl-name').onchange=e=>{const v=e.target.value.trim();if(v){l.name=v.slice(0,80);save();renderMap()}};
  $('#pl-date').onchange=e=>{l.date=e.target.value;save();openPlan(id,true)};
  s.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openDetail(b.dataset.open));
  s.querySelectorAll('[data-up]').forEach(b=>b.onclick=()=>move(+b.dataset.up,+b.dataset.up-1));
  s.querySelectorAll('[data-down]').forEach(b=>b.onclick=()=>move(+b.dataset.down,+b.dataset.down+1));
  s.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{const x=a[+b.dataset.rm];l.items=l.items.filter(i=>i!==x.id);save();renderMap();openPlan(id,true)});
  const mp=$('#pl-map');if(mp)mp.onclick=e=>{e.preventDefault();U.plan=id;delete U.slist;closeSheet();setView('map');renderAll();fitAll()};
  // Nearest-neighbour order, starting from you if your location is known, else from the first stop.
  const so=$('#pl-sort');if(so)so.onclick=e=>{e.preventDefault();
    const left=a.filter(p=>p.lat!=null),out=[];let cur=me||left[0];
    while(left.length){let k=0;left.forEach((p,i)=>{if(dist(cur,p)<dist(cur,left[k]))k=i});cur=left.splice(k,1)[0];out.push(cur)}
    l.items=[...out.map(p=>p.id),...a.filter(p=>p.lat==null).map(p=>p.id)];save();renderMap();openPlan(id,true);toast(T('Ordenado por cercanía','Sorted by distance'))};
  const sh=$('#pl-share');if(sh)sh.onclick=e=>{e.preventDefault();openShareOut(a,l.name)};
  const pc=$('#pl-cal');if(pc)pc.onclick=e=>{e.preventDefault();icsPlan(l)};
  const del=$('#pl-del');del.onclick=()=>{if(armed!=='pl'){armed='pl';del.textContent=T('Toca otra vez para borrar el plan','Tap again to delete the plan');return}
    D.plans=D.plans.filter(x=>x.id!==id);if(U.plan===id)delete U.plan;save();renderAll();openPlans();toast(T('Plan borrado','Plan deleted'))};
}
// From a place: tick the plans it belongs to, or create one.
function openPlanPick(pid){
  const p=D.places.find(x=>x.id===pid);if(!p)return;
  openSheet(`<h2>${T('Añadir a un plan','Add to a plan')}</h2><p class="sub">${esc(p.name)}</p>
    ${D.plans.length?`<div class="checks col">${D.plans.map(l=>`<label><input type="checkbox" data-pl="${esc(l.id)}"${l.items.includes(pid)?' checked':''}> ${esc(l.name)}${l.date?` <small>${esc(fmtDay(l.date))}</small>`:''}</label>`).join('')}</div>`:''}
    <div class="row" style="margin-top:14px"><input id="pp-new" placeholder="${T('Nuevo plan','New plan')}" autocomplete="off"><button class="btn" id="pp-add" style="flex:none">${T('Crear','Create')}</button></div>
    <div class="row" style="margin-top:16px"><button class="btn main" id="pp-done">${T('Listo','Done')}</button></div>`);
  const s=$('#sheet');
  s.querySelectorAll('[data-pl]').forEach(b=>b.onchange=()=>{const l=plan(b.dataset.pl);if(!l)return;
    l.items=b.checked?[...l.items.filter(x=>x!==pid),pid]:l.items.filter(x=>x!==pid);save();renderMap()});
  const add=()=>{const v=$('#pp-new').value.trim();if(!v){$('#pp-new').focus();return}D.plans.push({id:uid(),name:v.slice(0,80),date:'',items:[pid]});save();openPlanPick(pid)};
  $('#pp-add').onclick=add;$('#pp-new').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();add()}});
  $('#pp-done').onclick=()=>openDetail(pid);
}

/* ---------- Location on launch ----------
 * Like a phone app: if the permission is not decided yet, explain why and ask (the button
 * triggers the system prompt). If it is blocked, a web page cannot show that prompt again,
 * so explain how to unblock it. "Ahora no" stops asking for 3 days.
 */
const IOS=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1),ANDROID=/Android/.test(navigator.userAgent);
// Opened from the share sheet or a shared link: that comes first, so do not ask for location this time.
const INCOMING=/^#[sj]=/.test(location.hash)||/[?&](share_|a=)/.test(location.search);
const centreOnMe=()=>{map.setView([me.lat,me.lng],14);renderList()};
async function bootLocation(){
  if(!navigator.geolocation){fitAll();return}
  let perm=null;try{perm=await navigator.permissions.query({name:'geolocation'})}catch(e){}
  // Unblocked from the phone's settings while the app is open: use it straight away.
  if(perm)perm.onchange=()=>{if(perm.state==='granted')locate(()=>{centreOnMe();if($('#loc-sheet'))closeSheet()},true)};
  if(!perm||perm.state==='granted'){locate(centreOnMe,true,fitAll);return}
  fitAll();
  if(INCOMING||(U.locAsk&&Date.now()-U.locAsk<3*864e5))return;
  openLocSheet(perm.state==='denied');
}
function askLocation(){
  navigator.geolocation.getCurrentPosition(pos=>{me={lat:pos.coords.latitude,lng:pos.coords.longitude};drawMe();delete U.locAsk;saveUI();closeSheet();centreOnMe()},
    err=>{if(err&&err.code===1)openLocSheet(true);
      else toast(T('No encuentro tu ubicación. Revisa que la ubicación del móvil esté activada.','I cannot find your location. Check that location is turned on in your phone.'),5000)},
    {enableHighAccuracy:true,timeout:12000,maximumAge:60000});
}
function openLocSheet(blocked){
  const ios=T(`<li>Abre <b>Ajustes</b> del iPhone → <b>Privacidad y seguridad</b> → <b>Localización</b> y actívala.</li>
      <li>En esa misma pantalla, entra en <b>Sitios web de Safari</b> y elige <b>Mientras se usa la app</b>.</li>
      <li>Si abres la app desde Safari: toca <b>aA</b> en la barra de direcciones → <b>Ajustes del sitio web</b> → <b>Ubicación</b> → <b>Permitir</b>.</li>`,
    `<li>Open the iPhone <b>Settings</b> → <b>Privacy & Security</b> → <b>Location Services</b> and turn it on.</li>
      <li>On that same screen, open <b>Safari Websites</b> and choose <b>While Using the App</b>.</li>
      <li>If you open the app in Safari: tap <b>aA</b> in the address bar → <b>Website Settings</b> → <b>Location</b> → <b>Allow</b>.</li>`);
  const android=T(`<li>Activa la <b>ubicación</b> del móvil (desliza desde arriba y toca Ubicación).</li>
      <li>Si tienes la app instalada: mantén pulsado su icono → <b>Información de la app</b> → <b>Permisos</b> → <b>Ubicación</b> → <b>Permitir</b>.</li>
      <li>Si la abres en Chrome: toca el icono a la izquierda de la dirección → <b>Permisos</b> → <b>Ubicación</b> → <b>Permitir</b>.</li>`,
    `<li>Turn on your phone's <b>location</b> (swipe down and tap Location).</li>
      <li>If the app is installed: press and hold its icon → <b>App info</b> → <b>Permissions</b> → <b>Location</b> → <b>Allow</b>.</li>
      <li>If you open it in Chrome: tap the icon left of the address → <b>Permissions</b> → <b>Location</b> → <b>Allow</b>.</li>`);
  const steps=IOS?`<ol class="steps">${ios}</ol>`:ANDROID?`<ol class="steps">${android}</ol>`
    :`<h3>iPhone</h3><ol class="steps">${ios}</ol><h3>Android</h3><ol class="steps">${android}</ol>`;
  openSheet(`<div id="loc-sheet" class="locsheet"><div class="locic">📍</div>
    <h2>${blocked?T('La ubicación está bloqueada','Location is blocked'):T('¿Activamos tu ubicación?','Turn on your location?')}</h2>
    <p class="sub">${T('Sirve para abrir el mapa donde estás, ver a qué distancia tienes cada sitio y encontrar tus pendientes cerca. No se guarda ni se envía a ningún sitio.','It is used to open the map where you are, show how far each place is and find places to visit nearby. It is not stored or sent anywhere.')}</p>
    ${blocked?`<p>${T('El navegador no deja que una web vuelva a pedir el permiso, así que tienes que activarlo tú:','The browser does not let a web page ask again, so you need to turn it on yourself:')}</p>${steps}`:''}
    <div class="row" style="margin-top:16px"><button class="btn" id="loc-no">${T('Ahora no','Not now')}</button><button class="btn main" id="loc-yes">${blocked?T('Ya lo he activado','I have turned it on'):T('Activar ubicación','Turn on location')}</button></div></div>`);
  $('#loc-no').onclick=()=>{U.locAsk=Date.now();saveUI();closeSheet()};
  $('#loc-yes').onclick=askLocation;
}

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
function openShareOut(only,planName){
  const a=only||filtered();if(!a.length){toast(T('No hay sitios que compartir con estos filtros','There are no places to share with these filters'));return}
  openSheet(`<h2>${planName?T('Compartir plan','Share plan'):T('Compartir sitios','Share places')}</h2>
    <p class="sub">${planName?T(`Vas a compartir «${esc(planName)}» con sus ${a.length} sitios, en orden. Quien abra el enlace podrá añadirlo a su app.`,`You are about to share “${esc(planName)}” with its ${a.length} places, in order. Whoever opens the link can add it to their app.`):EN?`You are about to share ${a.length>MAX_SHARE?`the first ${MAX_SHARE} of the ${a.length} places`:a.length===1?'the place':`the ${a.length} places`} you see now in the list, with your filters. Whoever opens the link can see them and add them to their app.`
      :`Vas a compartir ${a.length>MAX_SHARE?`los ${MAX_SHARE} primeros de los ${a.length}`:a.length===1?'el sitio':`los ${a.length} sitios`} que ves ahora en la lista, con tus filtros. Quien abra el enlace podrá verlos y añadirlos a su app.`}</p>
    <label for="sh-name">${T('Tu nombre','Your name')}</label>
    <input id="sh-name" value="${esc(U.myName||'')}" placeholder="${T('Para que sepan quién se los recomienda','So they know who is recommending them')}" autocomplete="name">
    <div class="checks" style="margin-top:12px"><label><input type="checkbox" id="sh-notes"> ${T('Incluir mis notas y qué pedir','Include my notes and what to order')}</label><label><input type="checkbox" id="sh-rate"> ${T('Incluir mis estrellas','Include my stars')}</label></div>
    <p class="hint">${T('No se comparten tus fotos, ni quién te los recomendó, ni nada de tu cuenta.','Your photos, who recommended them to you and your account are not shared.')}</p>
    <div class="row" style="margin-top:16px"><button class="btn main" id="sh-go">${T('Compartir enlace','Share link')}</button></div>`);
  $('#sh-go').onclick=async()=>{
    const by=$('#sh-name').value.trim().slice(0,60),notes=$('#sh-notes').checked,rate=$('#sh-rate').checked;
    U.myName=by;saveUI();
    const list=a.slice(0,MAX_SHARE),ci=new Map(),c=[];
    const p=list.map(x=>{const k=cat(x.cat);if(!ci.has(x.cat)){ci.set(x.cat,c.length);c.push([k.name,emo(k),k.color])}
      return [x.name,ci.get(x.cat),x.lat,x.lng,x.address||'',x.city||'',x.region||'',x.country||'',x.gmaps||'',x.web||'',x.source||'',notes?x.notes||'':'',rate?x.rating||0:0,x.hours||'',tagsOf(x),x.price||0,notes?x.dishes||'':'',x.starts||'',x.ends||'']});
    let url;try{url=location.origin+location.pathname+'#s='+await packShare(planName?{v:1,by,c,p,n:planName}:{v:1,by,c,p})}catch(e){toast(T('No se ha podido crear el enlace','Could not create the link'));return}
    const title=planName?(by?by+T(' te comparte el plan «',' shares the plan “'):T('Plan «','Plan “'))+planName+T('»','”'):(by?by+T(' te recomienda ',' recommends '):T('Te recomiendo ','I recommend '))+nPlaces(list.length);
    if(navigator.share){try{await navigator.share({title,text:title,url});return}catch(e){if(e&&e.name==='AbortError')return}}
    try{await navigator.clipboard.writeText(url);toast(T('Enlace copiado. Pégalo en WhatsApp o donde quieras','Link copied. Paste it in WhatsApp or wherever you like'))}catch(e){toast(T('No se ha podido copiar el enlace','Could not copy the link'))}
  };
}
// Everything in a shared link comes from someone else: validate and trim it before use.
const str=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const num=(v,lo,hi)=>typeof v==='number'&&isFinite(v)&&v>=lo&&v<=hi?v:null;
const isoDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:'';
function readShare(d){
  if(!d||d.v!==1||!Array.isArray(d.p))throw new Error('format');
  const cs=(Array.isArray(d.c)?d.c:[]).slice(0,100).map(x=>Array.isArray(x)?{name:str(x[0],60)||T('Otros','Other'),emoji:firstChar(str(x[1],20))||'📍'}:{name:T('Otros','Other'),emoji:'📍'});
  const ps=d.p.slice(0,MAX_SHARE).filter(Array.isArray).map(x=>{const lat=num(x[2],-90,90),lng=num(x[3],-180,180),ok=lat!=null&&lng!=null;
    return {name:str(x[0],120),c:cs[x[1]]||{name:T('Otros','Other'),emoji:'📍'},lat:ok?lat:null,lng:ok?lng:null,address:str(x[4],200),city:str(x[5],100),region:str(x[6],100),country:str(x[7],100),
      gmaps:str(x[8],2000),web:str(x[9],500),source:str(x[10],500),notes:str(x[11],2000),rating:Math.round(num(x[12],0,5)||0),hours:str(x[13],300),
      tags:(Array.isArray(x[14])?x[14]:[]).slice(0,15).map(t=>str(t,30)).filter(Boolean),price:Math.round(num(x[15],0,4)||0),dishes:str(x[16],2000),starts:isoDay(x[17]),ends:isoDay(x[18])}}).filter(p=>p.name);
  return {by:str(d.by,60),plan:str(d.n,80),places:ps};
}
const dupOf=p=>D.places.find(x=>x.name.toLowerCase()===p.name.toLowerCase()&&(x.lat==null||p.lat==null||dist(x,p)<.3));
const isDup=p=>!!dupOf(p);
function openShareIn(d){
  const {by,places,plan:pn}=d,fresh=places.filter(p=>!isDup(p)),who=by||T('Alguien','Someone');
  if(!places.length){toast(T('Ese enlace no tiene sitios','That link has no places'));return}
  openSheet(`<h2>${pn?`${esc(who)} ${T('te comparte el plan','shares the plan')} «${esc(pn)}»`:`${esc(who)} ${T('te recomienda','recommends')} ${nPlaces(places.length)}`}</h2>
    <p class="sub">${fresh.length?(EN?`They will be added as places to visit${by?', with “'+esc(by)+'” as who recommended them':''}.`:`Se añadirán como pendientes${by?', con «'+esc(by)+'» como quien te los recomendó':''}.`):T('Ya los tienes todos guardados.','You already have them all.')}</p>
    <ul class="shlist">${places.map(p=>`<li class="${isDup(p)?'dup':''}"><span class="e">${esc(p.c.emoji)}</span><span><b>${esc(p.name)}</b><small>${esc([p.c.name,p.city].filter(Boolean).join(' · '))}${isDup(p)?T(' · Ya lo tienes',' · Already saved'):''}</small></span></li>`).join('')}</ul>
    <div class="row" style="margin-top:16px"><button class="btn" id="si-no">${T('Ahora no','Not now')}</button>${fresh.length||pn?`<button class="btn main" id="si-add">${pn?T('Añadir el plan','Add the plan'):T('Añadir','Add')+' '+fresh.length}</button>`:''}</div>`);
  $('#si-no').onclick=closeSheet;
  const add=$('#si-add');if(add)add.onclick=()=>{
    const now=Date.now(),ids=places.map(p=>{const x=dupOf(p);return x?x.id:null});
    fresh.forEach((p,i)=>{const c=addCat(p.c.name,p.c.emoji),stars=p.rating?`${'★'.repeat(p.rating)}${'☆'.repeat(5-p.rating)} ${T('según','from')} ${who}`:'';
      D.places.push({id:uid(),name:p.name,cat:c.id,rating:0,status:'want',web:p.web,gmaps:p.gmaps,source:p.source,notes:[p.notes,stars].filter(Boolean).join('\n'),
        address:p.address,city:p.city,region:p.region,country:p.country,lat:p.lat,lng:p.lng,photos:[],who:by,visited:'',again:'',hours:p.hours,
        tags:p.tags,price:p.price,dishes:p.dishes,starts:p.starts,ends:p.ends,created:now+i});ids[places.indexOf(p)]=D.places[D.places.length-1].id});
    if(pn){const l={id:uid(),name:pn,date:'',items:ids.filter(Boolean)};D.plans.push(l);save();renderAll();openPlan(l.id);toast(T('Plan añadido','Plan added'));backfill();return}
    save();renderAll();fitAll();closeSheet();toast(T('Añadidos ','Added ')+nPlaces(fresh.length));backfill();
  };
}
// Links opened from outside: "#s=…" (a shared selection) and "?share_text=…" (Android share sheet).
async function handleIncoming(){
  const h=location.hash,q=new URLSearchParams(location.search);
  const shared=['share_title','share_text','share_url'].map(k=>q.get(k)||'').filter(Boolean).join('\n');
  const act=q.get('a');
  if(h.startsWith('#s=')||h.startsWith('#j=')||shared||act)history.replaceState(null,'',location.pathname);
  // Shortcuts from the home-screen icon (press and hold, on Android): see manifest.webmanifest.
  if(act==='add'&&!shared){endPick();lastPaste='';draft=newDraft();openForm();return}
  if(act==='pick'){openPick();return}
  if(act==='near'){openNear();return}
  if(h.startsWith('#j=')){const c=h.slice(3);if(/^[a-f0-9]{16,64}$/i.test(c)){U.joinCode=c;saveUI()}else toast(T('Ese enlace de invitación no es válido','That invite link is not valid'));openJoin();return}
  if(U.joinCode){openJoin();return}  // an invite still waiting (e.g. after signing in)
  if(h.startsWith('#s=')){try{openShareIn(readShare(await unpackShare(h.slice(3))))}catch(e){toast(T('Ese enlace de sitios no es válido o está incompleto','That link is not valid or is incomplete'),4000)}}
  else if(shared){endPick();lastPaste='';draft=newDraft();openForm();takeText(shared)}
}
addEventListener('hashchange',()=>{if(/^#[sj]=/.test(location.hash))handleIncoming()});

/* ---------- "¿Dónde vamos hoy?": one place picked at random among those that fit now ----------
 * The choices are kept in U.pick. Places that are over, or have not started yet, never come up;
 * "closed now" only drops the places whose hours say so (unknown hours still count).
 */
const PICK0=()=>({what:'want',cats:[],dist:0,open:true,price:0,tags:[]});
function pickPool(o){
  return D.places.filter(p=>{
    if(o.what==='want'&&p.status!=='want')return false;
    if(o.what==='fav'&&!(p.status==='been'&&(p.again==='yes'||(p.rating||0)>=4)))return false;
    if(o.cats.length&&!o.cats.includes(p.cat))return false;
    if(o.dist&&!(dd(p)<=o.dist))return false;
    if(o.open){const st=openState(p);if(st&&!st.open)return false}
    if(o.price&&(p.price||0)>o.price)return false;
    if(o.tags.length&&!o.tags.every(t=>hasTag(p,t)))return false;
    const e=evState(p);return !(e&&(e.ended||e.future));
  });
}
let pickSeen=[];
function openPick(){
  const o=U.pick=Object.assign(PICK0(),U.pick||{}),tags=allTags();
  o.cats=o.cats.filter(id=>D.cats.some(c=>c.id===id));o.tags=o.tags.filter(t=>tags.some(x=>sameTag(x,t)));
  if(o.dist&&!me){o.dist=0}
  const n=pickPool(o).length,chip=(on,attr,label)=>`<button type="button" class="chip${on?' on':''}" ${attr} aria-pressed="${on}">${label}</button>`;
  const used=D.cats.filter(c=>D.places.some(p=>p.cat===c.id));
  openSheet(`<div id="pk-sheet"><h2>${T('¿Dónde vamos hoy?','Where shall we go today?')}</h2>
    <p class="sub">${T('Dime qué te apetece y elijo yo.','Tell me what you fancy and I will choose.')}</p>
    <div class="tog" id="pk-what">${[['want',T('Pendientes','To visit')],['fav',T('Favoritos','Favourites')],['any',T('Cualquiera','Any')]].map(([v,t])=>`<button type="button" data-v="${v}" class="${o.what===v?'on':''}">${t}</button>`).join('')}</div>
    ${o.what==='fav'?`<p class="hint">${T('Sitios en los que ya has estado y a los que repetirías, o con 4 estrellas o más.','Places you have been to and would go back to, or rated 4 stars or more.')}</p>`:''}
    ${used.length>1?`<h3>${T('Tipo','Type')}</h3><div class="chips" id="pk-cats">${chip(!o.cats.length,'data-c=""',T('Todos','All'))}${used.map(c=>chip(o.cats.includes(c.id),`data-c="${esc(c.id)}"`,esc(emo(c)+' '+c.name))).join('')}</div>`:''}
    <h3>${T('Distancia','Distance')}</h3>
    <div class="tog" id="pk-dist">${[[0,T('Da igual','Any')],[1.5,T('A pie','On foot')],[5,'< 5 km'],[20,'< 20 km']].map(([v,t])=>`<button type="button" data-v="${v}" class="${o.dist===v?'on':''}">${t}</button>`).join('')}</div>
    <h3>${T('Precio máximo','Maximum price')}</h3>
    <div class="tog" id="pk-price">${[0,1,2,3].map(v=>`<button type="button" data-v="${v}" class="${o.price===v?'on':''}">${v?priceTxt(v):T('Da igual','Any')}</button>`).join('')}</div>
    ${tags.length?`<h3>${T('Que tenga','With')}</h3><div class="chips" id="pk-tags">${tags.slice(0,24).map(t=>chip(o.tags.some(x=>sameTag(x,t)),`data-t="${esc(t)}"`,esc(t))).join('')}</div>`:''}
    <div class="checks" style="margin-top:14px"><label><input type="checkbox" id="pk-open"${o.open?' checked':''}> ${T('Descartar los que estén cerrados ahora','Skip the ones that are closed now')}</label></div>
    <p class="hint">${T('Los sitios sin precio o sin horario también cuentan.','Places with no price or no opening hours also count.')}</p>
    <div class="row" style="margin-top:12px"><button type="button" class="btn main" id="pk-go"${n?'':' disabled'}>🎲 ${n?T('Elegir entre ','Choose from ')+nPlaces(n):T('Ningún sitio encaja','Nothing fits')}</button></div></div>`,true);
  const s=$('#sheet'),redo=()=>{saveUI();pickSeen=[];openPick()};
  s.querySelectorAll('#pk-what [data-v]').forEach(b=>b.onclick=()=>{o.what=b.dataset.v;redo()});
  s.querySelectorAll('#pk-cats [data-c]').forEach(b=>b.onclick=()=>{const c=b.dataset.c;if(!c)o.cats=[];else{const i=o.cats.indexOf(c);if(i>-1)o.cats.splice(i,1);else o.cats.push(c)}redo()});
  s.querySelectorAll('#pk-dist [data-v]').forEach(b=>b.onclick=()=>{const v=+b.dataset.v;if(v&&!me){locate(()=>{o.dist=v;redo()});return}o.dist=v;redo()});
  s.querySelectorAll('#pk-price [data-v]').forEach(b=>b.onclick=()=>{o.price=+b.dataset.v;redo()});
  s.querySelectorAll('#pk-tags [data-t]').forEach(b=>b.onclick=()=>{const t=b.dataset.t,i=o.tags.findIndex(x=>sameTag(x,t));if(i>-1)o.tags.splice(i,1);else o.tags.push(t);redo()});
  $('#pk-open').onchange=e=>{o.open=e.target.checked;redo()};
  $('#pk-go').onclick=pickOne;
}
// Shows one place of the pool; "Otro" does not repeat a place until all have come up.
function pickOne(){
  const pool=pickPool(U.pick||PICK0());if(!pool.length){openPick();return}
  let left=pool.filter(p=>!pickSeen.includes(p.id));
  // All have come up: start again, but not with the one just shown.
  if(!left.length){const last=pickSeen[pickSeen.length-1];pickSeen=[];left=pool.length>1?pool.filter(p=>p.id!==last):pool}
  const p=left[Math.floor(Math.random()*left.length)];pickSeen.push(p.id);
  const c=cat(p.cat),d=dd(p),o=openState(p),dir=p.lat!=null?`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`:'';
  openSheet(`<p class="pkhead">🎲 ${T('Hoy toca…','Today it is…')}</p>
    ${hero(c,coverURL(p))}
    <span class="badge" style="--c:${col(c.color)}">${esc(emo(c))} ${esc(c.name)}</span>
    <h2>${esc(p.name)}</h2>
    <p class="sub">${[p.city,d<Infinity?T('a ','')+fmtD(d)+T('',' away'):'',priceTxt(p.price)].filter(Boolean).map(esc).join(' · ')}${o?` · <span class="oh ${o.open?'on':''}">${esc(o.text)}</span>`:''}</p>
    ${evHTML(p,true)}
    ${tagsOf(p).length?`<div class="chips dtags">${tagsOf(p).map(t=>`<span class="chip">${esc(t)}</span>`).join('')}</div>`:''}
    ${p.dishes?`<div class="notes dish"><b>${T('🍴 Qué pedir','🍴 What to order')}</b>\n${esc(p.dishes)}</div>`:''}
    ${p.who?`<p class="hint">${T('👤 Te lo recomendó ','👤 Recommended by ')}<b>${esc(p.who)}</b></p>`:''}
    <div class="acts"><a href="#" id="pk-more">${T('Ver ficha','Details')}</a><a href="#" id="pk-again">🎲 ${T('Otro','Another')}</a><a class="main ${dir?'':'off'}" href="${esc(dir||'#')}" target="_blank" rel="noopener">${T('Cómo llegar','Directions')}</a></div>
    <p class="hint" style="text-align:center">${pool.length>1?T(`Elegido entre ${pool.length} sitios.`,`Chosen from ${pool.length} places.`):T('Es el único que encaja.','It is the only one that fits.')} <a href="#" id="pk-back">${T('Cambiar lo que me apetece','Change what I fancy')}</a></p>`);
  $('#pk-more').onclick=e=>{e.preventDefault();openDetail(p.id)};
  $('#pk-again').onclick=e=>{e.preventDefault();pickOne()};
  $('#pk-back').onclick=e=>{e.preventDefault();openPick()};
}

/* ---------- Places with dates: "ends soon" notice and calendar events ---------- */
function renderSoon(){
  const c=$('#soonChip');if(!c)return;const a=endingSoon();
  const show=a.length>0&&U.soonOff!==today()&&U.view==='map'&&!U.plan&&!U.slist;
  c.hidden=!show;if(!show)return;
  c.innerHTML=`⏳ <span>${a.length===1?esc(a[0].name)+' · '+esc(evState(a[0]).text.toLowerCase()):T(`${a.length} sitios pendientes acaban pronto`,`${a.length} places to visit end soon`)}</span> <b data-x="1" role="button" aria-label="${T('Ocultar hasta mañana','Hide until tomorrow')}">×</b>`;
}
function openSoon(){
  const a=endingSoon();if(!a.length)return;
  openSheet(`<h2>${T('Acaban pronto','Ending soon')}</h2><p class="sub">${T('Sitios pendientes que terminan en los próximos 7 días.','Places to visit that end in the next 7 days.')}</p><ul class="cards" id="so-list">${a.map(card).join('')}</ul>`);
  $('#so-list').onclick=e=>{const b=e.target.closest('[data-id]');if(b)openDetail(b.dataset.id)};
}
// Calendar files (.ics). The reminder is a real calendar alarm, so it shows up even if the app is closed.
const icsEsc=s=>String(s||'').replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\r?\n/g,'\\n');
function icsFold(line){const enc=new TextEncoder(),parts=[];let cur='',n=0,max=75;for(const ch of line){const b=enc.encode(ch).length;if(n+b>max){parts.push(cur);cur='';n=0;max=74}cur+=ch;n+=b}parts.push(cur);return parts.join('\r\n ')}
const icsDay=(d,k=0)=>{const x=dayOf(d);x.setDate(x.getDate()+k);return x.getFullYear()+String(x.getMonth()+1).padStart(2,'0')+String(x.getDate()).padStart(2,'0')};
const icsUTC=t=>t.toISOString().replace(/[-:]/g,'').replace(/\.\d+/,'');
function icsText(ev){
  const L=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Mis sitios//'+LANG.toUpperCase(),'CALSCALE:GREGORIAN','METHOD:PUBLISH','BEGIN:VEVENT','UID:'+ev.uid+'@mis-sitios','DTSTAMP:'+icsUTC(new Date()),
    'DTSTART;VALUE=DATE:'+icsDay(ev.start),'DTEND;VALUE=DATE:'+icsDay(ev.end,1),'SUMMARY:'+icsEsc(ev.title),'TRANSP:TRANSPARENT'];
  if(ev.loc)L.push('LOCATION:'+icsEsc(ev.loc));
  if(ev.geo)L.push('GEO:'+ev.geo.lat+';'+ev.geo.lng);
  if(ev.desc)L.push('DESCRIPTION:'+icsEsc(ev.desc));
  if(ev.url)L.push('URL:'+ev.url.replace(/[\r\n]/g,''));
  if(ev.alarm&&ev.alarm>new Date())L.push('BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+icsEsc(ev.alarmText||ev.title),'TRIGGER;VALUE=DATE-TIME:'+icsUTC(ev.alarm),'END:VALARM');
  L.push('END:VEVENT','END:VCALENDAR');
  return L.map(icsFold).join('\r\n')+'\r\n';
}
function saveFile(name,text,type){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
const fileName=s=>(normName(s).replace(/ /g,'-').slice(0,40)||'mis-sitios');
function icsPlace(p){
  const start=p.starts&&daysTo(p.starts)>0?p.starts:today(),end=p.ends||p.starts||start;
  // Reminder: two days before the end at 10:00, or the day it starts if it has no end.
  const al=p.ends?(d=>(d.setDate(d.getDate()-2),d.setHours(10,0,0,0),d))(dayOf(p.ends)):(p.starts?(d=>(d.setHours(10,0,0,0),d))(dayOf(p.starts)):null);
  const where=[p.address,p.city].filter(Boolean).join(', ');
  saveFile(fileName(p.name)+'.ics',icsText({uid:p.id,title:p.name,start,end,loc:where||p.name,geo:p.lat!=null?{lat:p.lat,lng:p.lng}:null,url:gmapsUrl(p),
    desc:[cat(p.cat).name+(p.ends?' · '+T('hasta el ','until ')+shortDay(p.ends):''),p.dishes?T('Qué pedir: ','What to order: ')+p.dishes:'',p.notes,gmapsUrl(p)].filter(Boolean).join('\n'),
    alarm:al,alarmText:p.ends?T(`«${p.name}» acaba en 2 días`,`“${p.name}” ends in 2 days`):T(`«${p.name}» empieza hoy`,`“${p.name}” starts today`)}),'text/calendar');
  toast(T('Abre el archivo para añadirlo a tu calendario','Open the file to add it to your calendar'),4000);
}
function icsPlan(l){
  const a=planPlaces(l),route=planRoute(a),al=(d=>(d.setDate(d.getDate()-1),d.setHours(20,0,0,0),d))(dayOf(l.date));
  saveFile(fileName(l.name)+'.ics',icsText({uid:l.id,title:'🗓️ '+l.name,start:l.date,end:l.date,loc:a[0]?[a[0].name,a[0].address,a[0].city].filter(Boolean).join(', '):'',url:route,
    desc:a.map((p,i)=>`${i+1}. ${p.name}${p.address||p.city?' — '+[p.address,p.city].filter(Boolean).join(', '):''}`).join('\n')+(route?'\n\n'+T('Ruta: ','Route: ')+route:''),
    alarm:al,alarmText:T(`Mañana: ${l.name}`,`Tomorrow: ${l.name}`)}),'text/calendar');
  toast(T('Abre el archivo para añadirlo a tu calendario','Open the file to add it to your calendar'),4000);
}

/* ---------- Your travelled map: the countries and cities you have been to ----------
 * Country outlines: Natural Earth 1:110m (public domain), in assets/world.json, loaded on first use.
 * A place's country comes from its saved country name; if it has none, from its coordinates.
 * Very small countries (Andorra, Malta…) have no outline at this scale, so they are only listed.
 */
const A2='ADAEAFAGAIALAMAOAQARASATAUAWAXAZBABBBDBEBFBGBHBIBJBLBMBNBOBQBRBSBTBVBWBYBZCACCCDCFCGCHCICKCLCMCNCOCRCUCVCWCXCYCZDEDJDKDMDODZECEEEGEHERESETFIFJFKFMFOFRGAGBGDGEGFGGGHGIGLGMGNGPGQGRGSGTGUGWGYHKHMHNHRHTHUIDIEILIMINIOIQIRISITJEJMJOJPKEKGKHKIKMKNKPKRKWKYKZLALBLCLILKLRLSLTLULVLYMAMCMDMEMFMGMHMKMLMMMNMOMPMQMRMSMTMUMVMWMXMYMZNANCNENFNGNINLNONPNRNUNZOMPAPEPFPGPHPKPLPMPNPRPSPTPWPYQARERORSRURWSASBSCSDSESGSHSISJSKSLSMSNSOSRSSSTSVSXSYSZTCTDTFTGTHTJTKTLTMTNTOTRTTTVTWTZUAUGUMUSUYUZVAVCVEVGVIVNVUWFWSXKYEYTZAZMZW';
const flag=c=>String.fromCodePoint(...[...c].map(x=>127397+x.charCodeAt(0)));
let NAME2A2=null,WORLD=null;
var sheetMap=null;
function countryNames(){
  if(NAME2A2)return NAME2A2;NAME2A2=new Map();
  for(const l of ['es','en','pt','fr','it','de','ca']){let dn;try{dn=new Intl.DisplayNames([l],{type:'region'})}catch(e){continue}
    for(let i=0;i<A2.length;i+=2){const c=A2.slice(i,i+2);try{const n=dn.of(c);if(n&&n!==c&&!NAME2A2.has(normName(n)))NAME2A2.set(normName(n),c)}catch(e){}}}
  // Longer forms that OpenStreetMap sometimes uses.
  [['estados unidos de america','US'],['united states of america','US'],['reino unido de gran bretana e irlanda del norte','GB'],['republica checa','CZ'],['chequia','CZ'],['paises bajos','NL'],['holanda','NL']].forEach(([n,c])=>NAME2A2.set(n,c));
  return NAME2A2;
}
function inRing(x,y,r){let ins=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const [xi,yi]=r[i],[xj,yj]=r[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)ins=!ins}return ins}
const inPoly=(x,y,poly)=>inRing(x,y,poly[0])&&!poly.slice(1).some(h=>inRing(x,y,h));
function countryOf(p,w){
  const k=normName(p.country),m=countryNames();if(k&&m.has(k))return m.get(k);
  if(w&&p.lat!=null)for(const c in w)if(w[c].some(poly=>inPoly(p.lng,p.lat,poly)))return c;
  return null;
}
const loadWorld=()=>WORLD||(WORLD=fetch('assets/world.json').then(r=>{if(!r.ok)throw new Error(r.status);return r.json()}).then(j=>j.c).catch(e=>{WORLD=null;throw e}));
async function openWorld(){
  openSheet(`<h2>${T('Tu mapa recorrido','Your travel map')}</h2><p class="sub">${T('Cargando el mapa…','Loading the map…')}</p>`);
  let w=null;try{w=await loadWorld()}catch(e){}
  if(!$('#sheet').classList.contains('on'))return;
  const been=new Map(),want=new Map(),cities=new Map(),dn=(()=>{try{return new Intl.DisplayNames([LANG],{type:'region'})}catch(e){return null}})();
  for(const p of D.places){const c=countryOf(p,w);if(!c)continue;const m=p.status==='been'?been:want;m.set(c,(m.get(c)||0)+1);
    if(p.status==='been'&&p.city){const k=c+'|'+p.city;if(!cities.has(k))cities.set(k,{c,city:p.city,lat:p.lat,lng:p.lng})}}
  for(const c of been.keys())want.delete(c);
  const cname=c=>{try{return (dn&&dn.of(c))||c}catch(e){return c}};
  const byC=[...been].map(([c,n])=>({c,n,k:[...cities.values()].filter(x=>x.c===c).length})).sort((a,b)=>b.n-a.n||cname(a.c).localeCompare(cname(b.c),LANG));
  const tile=(v,l)=>`<div class="kpi"><b>${v}</b><span>${l}</span></div>`,pl=(n,a,b,c,d)=>n===1?T(a,c):T(b,d);
  openSheet(`<h2>${T('Tu mapa recorrido','Your travel map')}</h2>
    <div class="kpis">${tile(been.size,pl(been.size,'país','países','country','countries'))}${tile(cities.size,pl(cities.size,'ciudad','ciudades','city','cities'))}${tile(want.size,T('por descubrir','to discover'))}</div>
    ${w?`<div id="wmap" class="wmap" role="img" aria-label="${esc(T('Mapa del mundo con los países visitados: ','World map with the countries visited: ')+(byC.map(x=>cname(x.c)).join(', ')||T('ninguno','none')))}"></div>
      <p class="legend"><i class="lg been"></i>${T('Has estado','Been there')}<i class="lg want"></i>${T('Tienes sitios pendientes','Places to visit')}<i class="lg dot"></i>${T('Ciudades','Cities')}</p>`
      :`<p class="hint">${T('No he podido cargar el mapa del mundo (¿sin conexión?). Aquí tienes la lista.','I could not load the world map (offline?). Here is the list.')}</p>`}
    ${byC.length?`<h3>${T('Donde has estado','Where you have been')}</h3><ul class="clist wl">${byC.map(x=>`<li><button data-cc="${x.c}"><span class="e">${flag(x.c)}</span>${esc(cname(x.c))}<small>${nPlaces(x.n)}${x.k?' · '+x.k+' '+pl(x.k,'ciudad','ciudades','city','cities'):''}</small></button></li>`).join('')}</ul>`
      :`<p class="hint">${T('Cuando marques sitios como «Ya he ido», sus países se colorearán aquí.','When you mark places as “Been there”, their countries will be coloured here.')}</p>`}
    ${want.size?`<h3>${T('Por descubrir','To discover')} <small>${T('países con sitios pendientes','countries with places to visit')}</small></h3><div class="chips">${[...want].sort((a,b)=>b[1]-a[1]).map(([c,n])=>`<button class="chip" data-cc="${c}">${flag(c)} ${esc(cname(c))} <small>${n}</small></button>`).join('')}</div>`:''}
    ${D.places.some(p=>!countryOf(p,w))?`<p class="hint">${T('Algunos sitios no cuentan porque no sé en qué país están: ponles el país o la ubicación.','Some places do not count because I do not know their country: add the country or the location.')}</p>`:''}`);
  $('#sheet').querySelectorAll('[data-cc]').forEach(b=>b.onclick=()=>{const c=b.dataset.cc,n=D.places.find(p=>countryOf(p,w)===c&&p.country);
    if(n){U.zone='country:'+n.country;closeSheet();setView('list');renderAll()}else toast(T('Esos sitios no tienen el país escrito','Those places do not have the country written down'))});
  if(!w)return;
  const cs=getComputedStyle(document.documentElement),v=k=>cs.getPropertyValue(k).trim(),acc=v('--acc'),bg=v('--bg'),ink=v('--ink'),line=v('--mut');
  const m=sheetMap=L.map('wmap',{zoomControl:false,attributionControl:true,minZoom:1,maxZoom:7,worldCopyJump:false,maxBounds:[[-85,-200],[85,200]]}).setView([25,10],1);
  m.attributionControl.setPrefix(false).addAttribution('Natural Earth');
  L.geoJSON({type:'FeatureCollection',features:Object.entries(w).map(([c,co])=>({type:'Feature',properties:{c},geometry:{type:'MultiPolygon',coordinates:co}}))},
    {interactive:false,style:f=>{const c=f.properties.c,b=been.has(c),x=want.has(c);return {weight:.6,color:b||x?acc:line,opacity:b||x?.9:.35,fillColor:b||x?acc:bg,fillOpacity:b?.85:x?.25:1}}}).addTo(m);
  for(const x of cities.values())if(x.lat!=null)L.circleMarker([x.lat,x.lng],{radius:4,weight:1.5,color:bg,fillColor:ink,fillOpacity:1,interactive:false}).addTo(m);
  const pts=D.places.filter(p=>p.status==='been'&&p.lat!=null).map(p=>[p.lat,p.lng]);
  const fit=()=>{m.invalidateSize();if(pts.length)m.fitBounds(pts,{padding:[30,30],maxZoom:4});else m.setView([25,10],1)};
  fit();setTimeout(fit,320);
}

/* ---------- Shared lists (Supabase) ----------
 * Lists that several people add places to. Unlike your own places they belong to the cloud: the app
 * keeps a copy (SKEY) to show them offline, but reloads them from Supabase whenever it can, and every
 * change is sent straight away. Tables shared_lists, shared_members and shared_places are protected by
 * Row Level Security: only members can read a list, and people join with its invite link (#j=<code>),
 * through the join_shared_list function. The owner can make a new link, which stops the old one working.
 * See supabase/schema.sql.
 */
const SKEY='mis-sitios-shared-v1';
let SL=load(SKEY)||{owner:null,lists:[],members:[],places:[]};
const saveSL=()=>{try{localStorage.setItem(SKEY,JSON.stringify(SL))}catch(e){}};
const slist=id=>SL.lists.find(l=>l.id===id);
const slPlaces=id=>SL.places.filter(p=>p.list_id===id).sort((a,b)=>(a.created||'')<(b.created||'')?1:-1);
const slMembers=id=>SL.members.filter(m=>m.list_id===id).sort((a,b)=>(a.joined||'')<(b.joined||'')?-1:1);
const meId=()=>session&&session.user.id;
const isOwner=l=>!!l&&l.owner===meId();
const myName=()=>{const u=session&&session.user,m=(u&&u.user_metadata)||{};return String(m.full_name||m.name||(u&&u.email||'').split('@')[0]||'').slice(0,60)};
const newCode=()=>[...crypto.getRandomValues(new Uint8Array(12))].map(b=>b.toString(16).padStart(2,'0')).join('');
async function refreshShared(){
  if(!sb||!session)return false;
  const [lists,members,places]=await Promise.all([selectAll('shared_lists','id'),selectAll('shared_members','list_id','user_id'),selectAll('shared_places','list_id','id')]);
  SL={owner:meId(),lists,members,places};saveSL();
  if(U.slist&&!slist(U.slist))delete U.slist;
  renderMap();syncControls();return true;
}
// Runs a change in the cloud, then reloads the lists. Returns false (with a message) if it failed.
async function slDo(q,fail){
  try{const {error}=await q;if(error)throw error;await refreshShared();return true}
  catch(e){toast(fail||T('No se ha podido guardar el cambio. ¿Tienes conexión?','Could not save the change. Are you online?'),4000);return false}
}
const onSheet=id=>$('#sheet').classList.contains('on')&&!!$('#'+id);
const planTabs=on=>`<div class="tog tabs" id="pl-tabs"><button data-tab="plans" class="${on==='plans'?'on':''}">🗓️ ${T('Planes','Plans')}</button><button data-tab="shared" class="${on==='shared'?'on':''}">👯 ${T('Listas compartidas','Shared lists')}</button></div>`;
function wireTabs(){$('#sheet').querySelectorAll('#pl-tabs [data-tab]').forEach(b=>b.onclick=()=>{U.ptab=b.dataset.tab;saveUI();b.dataset.tab==='plans'?openPlans():openShared()})}
function openShared(fresh){
  const head=planTabs('shared')+`<div id="sl-home"><h2>${T('Listas compartidas','Shared lists')}</h2>`;
  if(!sb){openSheet(head+`<p class="sub">${T('Listas en las que tus amigos y tú añadís sitios y los veis todos en el mapa.','Lists where you and your friends add places and see them all on the map.')}</p><p class="hint">${T('Necesitan la nube, y esta copia de la app no la tiene configurada.','They need the cloud, and this copy of the app does not have it set up.')}</p></div>`);wireTabs();return}
  if(!session){openSheet(head+`<p class="sub">${T('Crea una lista con tus amigos: cada uno añade sus sitios y todos los veis en el mapa.','Make a list with your friends: each of you adds places and you all see them on the map.')}</p>
    <p class="hint">${T('Para usarlas, inicia sesión. Tus sitios personales siguen siendo solo tuyos.','Sign in to use them. Your own places stay yours only.')}</p><button class="btn main wide" id="sl-login">${T('Iniciar sesión','Sign in')}</button></div>`);
    wireTabs();$('#sl-login').onclick=()=>openLogin(()=>openShared());return}
  const ls=SL.owner===meId()?SL.lists.slice().sort((a,b)=>a.name.localeCompare(b.name,LANG)):[];
  openSheet(head+`<p class="sub">${T('Tus amigos y tú añadís sitios a la misma lista. Solo la ve quien tenga el enlace de invitación.','You and your friends add places to the same list. Only people with the invite link can see it.')}</p>
    ${ls.length?`<ul class="plist">${ls.map(l=>{const a=slPlaces(l.id),m=slMembers(l.id);return `<li><button data-sl="${esc(l.id)}"><span><b>${esc(l.emoji||'👯')} ${esc(l.name)}</b><small>${nPlaces(a.length)} · ${m.length} ${m.length===1?T('persona','person'):T('personas','people')}${isOwner(l)?'':' · '+T('de ','by ')+esc((m.find(x=>x.user_id===l.owner)||{}).name||'')}</small></span><span class="pe">${a.slice(0,5).map(p=>esc(p.emoji||'📍')).join('')}</span></button></li>`}).join('')}</ul>`
      :`<p class="hint">${fresh?T('Aún no estás en ninguna lista. Crea una, o pide a alguien su enlace de invitación.','You are not in any list yet. Create one, or ask someone for their invite link.'):T('Cargando…','Loading…')}</p>`}
    <div class="row" style="margin-top:14px"><input id="sl-new" placeholder="${T('Nueva lista (ej. Cenas con las amigas)','New list (e.g. Dinners with friends)')}" autocomplete="off" maxlength="80"><button class="btn main" id="sl-add" style="flex:none">${T('Crear','Create')}</button></div></div>`,true);
  wireTabs();
  const s=$('#sheet');
  s.querySelectorAll('[data-sl]').forEach(b=>b.onclick=()=>openSList(b.dataset.sl));
  const add=async()=>{const v=$('#sl-new').value.trim();if(!v){$('#sl-new').focus();return}
    const id=crypto.randomUUID();
    if(await slDo(sb.from('shared_lists').insert({id,name:v.slice(0,80),emoji:'👯',code:newCode()}),T('No se ha podido crear la lista. ¿Tienes conexión?','Could not create the list. Are you online?')))openSList(id)};
  $('#sl-add').onclick=add;$('#sl-new').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();add()}});
  // Redrawn when the lists arrive: keep what was being typed as the new list's name.
  const redraw=()=>{const i=$('#sl-new'),v=i.value,f=document.activeElement===i;openShared(true);const n=$('#sl-new');n.value=v;if(f)n.focus()};
  if(!fresh)refreshShared().then(()=>{if(onSheet('sl-home'))redraw()}).catch(()=>{if(onSheet('sl-home')){if(!ls.length)redraw();toast(T('Sin conexión: te enseño la última copia guardada','Offline: showing the last saved copy'))}});
}
const spCard=sp=>{const d=me&&sp.lat!=null?dist(me,sp):Infinity,mine=D.places.some(x=>sameName(x.name,sp.name)&&(x.lat==null||sp.lat==null||dist(x,sp)<.3));
  return `<li><button class="card" data-sp="${esc(sp.id)}"><span class="emo" style="--c:${col(sp.color)}">${esc(sp.emoji||'📍')}</span><span class="ct"><b>${esc(sp.name)}</b><small>${esc([sp.cat_name,priceTxt(sp.price),sp.city].filter(Boolean).join(' · '))}${d<Infinity?' · '+fmtD(d):''}</small><em>${T('Lo añadió ','Added by ')}${esc(sp.by_name||T('alguien','someone'))}</em></span>${mine?`<span class="rt"><span class="st been">${T('Lo tienes','Saved')}</span></span>`:''}</button></li>`};
function openSList(id,keep){
  const l=slist(id);if(!l){openShared();return}
  const a=slPlaces(id),m=slMembers(id),own=isOwner(l);
  openSheet(`<div id="sl-one"><button class="back" id="sl-back">‹ ${T('Listas compartidas','Shared lists')}</button>
    ${own?`<input class="ptitle" id="sl-name" value="${esc(l.name)}" maxlength="80" aria-label="${T('Nombre de la lista','List name')}">`:`<h2>${esc(l.emoji||'👯')} ${esc(l.name)}</h2>`}
    <p class="sub">${m.map(x=>esc(x.name||T('Sin nombre','No name'))+(x.user_id===l.owner?T(' (creó la lista)',' (made the list)'):'')).join(', ')}</p>
    <div class="acts">
      <a href="#" id="sl-inv" class="main">${T('Invitar','Invite')}</a>
      <a href="#" id="sl-map" class="${a.some(p=>p.lat!=null)?'':'off'}">${T('Ver en el mapa','See on map')}</a>
      <a href="#" id="sl-addp">${T('Añadir sitios','Add places')}</a></div>
    ${a.length?`<ul class="cards" id="sl-list">${a.map(spCard).join('')}</ul>`:`<p class="hint">${T('La lista está vacía. Añade sitios tuyos o invita a alguien para que añada los suyos.','The list is empty. Add some of your places or invite someone to add theirs.')}</p>`}
    ${own?`<details class="tbl" style="margin-top:16px"><summary>${T('Gestionar la lista','Manage the list')}</summary>
      ${m.filter(x=>x.user_id!==l.owner).map(x=>`<div class="mng"><span style="flex:1">${esc(x.name||T('Sin nombre','No name'))}</span><button class="btn" data-kick="${esc(x.user_id)}" style="flex:none">${T('Quitar','Remove')}</button></div>`).join('')}
      <button class="btn wide" id="sl-code">${T('Crear un enlace de invitación nuevo','Make a new invite link')}</button><p class="hint">${T('El enlace anterior dejará de funcionar. Quien ya está dentro sigue dentro.','The old link will stop working. People already in stay in.')}</p>
      <button class="btn danger wide" id="sl-del">${T('Borrar la lista para todos','Delete the list for everyone')}</button></details>`
      :`<button class="btn danger wide" id="sl-leave" style="margin-top:16px">${T('Salir de la lista','Leave the list')}</button>`}</div>`,keep);
  const s=$('#sheet');
  $('#sl-back').onclick=()=>openShared();
  const nm=$('#sl-name');if(nm)nm.onchange=()=>{const v=nm.value.trim();if(v)slDo(sb.from('shared_lists').update({name:v.slice(0,80)}).eq('id',id))};
  $('#sl-inv').onclick=async e=>{e.preventDefault();
    const url=location.origin+location.pathname+'#j='+l.code,title=T(`Únete a mi lista «${l.name}» en Mis sitios`,`Join my list “${l.name}” on Mis sitios`);
    if(navigator.share){try{await navigator.share({title,text:title,url});return}catch(err){if(err&&err.name==='AbortError')return}}
    try{await navigator.clipboard.writeText(url);toast(T('Enlace de invitación copiado. Envíaselo solo a quien quieras invitar.','Invite link copied. Send it only to the people you want to invite.'),4000)}catch(err){toast(T('No se ha podido copiar el enlace','Could not copy the link'))}};
  $('#sl-map').onclick=e=>{e.preventDefault();U.slist=id;delete U.plan;closeSheet();setView('map');renderAll();fitAll()};
  $('#sl-addp').onclick=e=>{e.preventDefault();openSAdd(id)};
  const ul=$('#sl-list');if(ul)ul.onclick=e=>{const b=e.target.closest('[data-sp]');if(b)openSPlace(id,b.dataset.sp)};
  s.querySelectorAll('[data-kick]').forEach(b=>b.onclick=async()=>{if(armed!=='k'+b.dataset.kick){armed='k'+b.dataset.kick;b.textContent=T('¿Seguro?','Sure?');return}
    if(await slDo(sb.from('shared_members').delete().eq('list_id',id).eq('user_id',b.dataset.kick)))openSList(id,true)});
  const cd=$('#sl-code');if(cd)cd.onclick=async()=>{if(await slDo(sb.from('shared_lists').update({code:newCode()}).eq('id',id))){toast(T('Enlace nuevo creado. Toca «Invitar» para enviarlo.','New link made. Tap “Invite” to send it.'),4000);openSList(id,true)}};
  const del=$('#sl-del');if(del)del.onclick=async()=>{if(armed!=='sld'){armed='sld';del.textContent=T('Toca otra vez: se borra para todos','Tap again: it is deleted for everyone');return}
    if(await slDo(sb.from('shared_lists').delete().eq('id',id))){if(U.slist===id)delete U.slist;renderAll();openShared(true);toast(T('Lista borrada','List deleted'))}};
  const lv=$('#sl-leave');if(lv)lv.onclick=async()=>{if(armed!=='sll'){armed='sll';lv.textContent=T('Toca otra vez para salir','Tap again to leave');return}
    if(await slDo(sb.from('shared_members').delete().eq('list_id',id).eq('user_id',meId()))){if(U.slist===id)delete U.slist;renderAll();openShared(true);toast(T('Has salido de la lista','You left the list'))}};
  if(!keep)refreshShared().then(()=>{if(onSheet('sl-one'))openSList(id,true)}).catch(()=>{});
}
// A copy of one of your places for a shared list. Notes only if you say so; photos never.
function toShared(p,lid,notes){
  const c=cat(p.cat);
  return {list_id:lid,id:uid(),by_name:myName(),name:p.name.slice(0,120),cat_name:c.name.slice(0,60),emoji:emo(c),color:c.color,lat:p.lat,lng:p.lng,
    address:(p.address||'').slice(0,200),city:(p.city||'').slice(0,100),region:(p.region||'').slice(0,100),country:(p.country||'').slice(0,100),
    gmaps:(p.gmaps||'').slice(0,2000),web:(p.web||'').slice(0,500),hours:(p.hours||'').slice(0,300),price:p.price||0,tags:tagsOf(p),
    notes:notes?(p.notes||'').slice(0,2000):'',dishes:notes?(p.dishes||'').slice(0,2000):''};
}
const inList=(lid,p)=>slPlaces(lid).some(x=>sameName(x.name,p.name)&&(x.lat==null||p.lat==null||dist(x,p)<.3));
function openSAdd(lid,q=''){
  const l=slist(lid);if(!l)return;
  const nq=normName(q),a=D.places.filter(p=>!nq||normName([p.name,p.city,cat(p.cat).name].join(' ')).includes(nq)).sort((x,y)=>x.name.localeCompare(y.name,LANG)).slice(0,80);
  openSheet(`<button class="back" id="sa-back">‹ ${esc(l.name)}</button><h2>${T('Añadir sitios tuyos','Add your places')}</h2>
    <input id="sa-q" type="search" value="${esc(q)}" placeholder="${T('Buscar en tus sitios','Search your places')}">
    <div class="checks col" style="margin-top:10px">${a.map(p=>`<label><input type="checkbox" data-pid="${esc(p.id)}"${inList(lid,p)?' disabled checked':''}> ${esc(emo(cat(p.cat)))} ${esc(p.name)}<small>${inList(lid,p)?T('ya está','already in'):esc(p.city||'')}</small></label>`).join('')||`<p class="hint">${T('No hay sitios con ese nombre.','No places with that name.')}</p>`}</div>
    <div class="checks" style="margin-top:12px"><label><input type="checkbox" id="sa-notes"> ${T('Incluir mis notas y qué pedir','Include my notes and what to order')}</label></div>
    <p class="hint">${T('Se comparte una copia: si luego cambias el sitio, la lista no cambia. Tus fotos no se comparten.','A copy is shared: if you change the place later, the list does not change. Your photos are not shared.')}</p>
    <div class="row" style="margin-top:12px"><button class="btn main" id="sa-go" disabled>${T('Añadir','Add')}</button></div>`,true);
  const s=$('#sheet'),pick=()=>[...s.querySelectorAll('[data-pid]:checked:not(:disabled)')].map(b=>b.dataset.pid);
  $('#sa-back').onclick=()=>openSList(lid);
  let deb;$('#sa-q').oninput=e=>{clearTimeout(deb);const v=e.target.value;deb=setTimeout(()=>{openSAdd(lid,v);const i=$('#sa-q');i.focus();i.setSelectionRange(v.length,v.length)},250)};
  s.querySelectorAll('[data-pid]').forEach(b=>b.onchange=()=>{const n=pick().length;$('#sa-go').disabled=!n;$('#sa-go').textContent=T('Añadir','Add')+(n?' '+nPlaces(n):'')});
  $('#sa-go').onclick=async()=>{const ids=pick(),notes=$('#sa-notes').checked;if(!ids.length)return;$('#sa-go').disabled=true;
    const rows=ids.map(id=>toShared(D.places.find(p=>p.id===id),lid,notes));
    if(await slDo(sb.from('shared_places').insert(rows))){toast(T('Añadidos ','Added ')+nPlaces(rows.length));openSList(lid)}else $('#sa-go').disabled=false};
}
// From a place's card: add it to one or more shared lists.
function openSPick(pid){
  const p=D.places.find(x=>x.id===pid);if(!p)return;
  const draw=()=>{const ls=SL.owner===meId()?SL.lists:[];
    openSheet(`<div id="sp-pick"><h2>${T('Añadir a una lista compartida','Add to a shared list')}</h2><p class="sub">${esc(p.name)}</p>
      ${ls.length?`<div class="checks col">${ls.map(l=>`<label><input type="checkbox" data-l="${esc(l.id)}"${inList(l.id,p)?' disabled checked':''}> ${esc(l.emoji||'👯')} ${esc(l.name)}${inList(l.id,p)?`<small>${T('ya está','already in')}</small>`:''}</label>`).join('')}</div>
        <div class="checks" style="margin-top:12px"><label><input type="checkbox" id="spk-notes"> ${T('Incluir mis notas y qué pedir','Include my notes and what to order')}</label></div>`
        :`<p class="hint">${T('Aún no estás en ninguna lista compartida. Créala en Planes → Listas compartidas.','You are not in any shared list yet. Create one in Plans → Shared lists.')}</p>`}
      <div class="row" style="margin-top:16px"><button class="btn" id="spk-no">${T('Volver','Back')}</button>${ls.length?`<button class="btn main" id="spk-go">${T('Añadir','Add')}</button>`:''}</div></div>`,true);
    $('#spk-no').onclick=()=>openDetail(pid);
    const go=$('#spk-go');if(go)go.onclick=async()=>{const ids=[...$('#sheet').querySelectorAll('[data-l]:checked:not(:disabled)')].map(b=>b.dataset.l);if(!ids.length){openDetail(pid);return}
      go.disabled=true;if(await slDo(sb.from('shared_places').insert(ids.map(l=>toShared(p,l,$('#spk-notes').checked))))){toast(T('Añadido a la lista','Added to the list'));openDetail(pid)}else go.disabled=false};
  };
  draw();refreshShared().then(()=>{if(onSheet('sp-pick'))draw()}).catch(()=>{});
}
function openSPlace(lid,spid){
  const l=slist(lid),sp=SL.places.find(x=>x.id===spid&&x.list_id===lid);if(!l||!sp){openSList(lid);return}
  const mine=D.places.find(x=>sameName(x.name,sp.name)&&(x.lat==null||sp.lat==null||dist(x,sp)<.3)),canDel=sp.added_by===meId()||isOwner(l);
  const gm=sp.gmaps?okUrl(sp.gmaps):'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent([sp.name,sp.address,sp.city].filter(Boolean).join(', ')||(sp.lat+','+sp.lng));
  const dir=sp.lat!=null?`https://www.google.com/maps/dir/?api=1&destination=${sp.lat},${sp.lng}`:'',web=okUrl(sp.web),tg=Array.isArray(sp.tags)?sp.tags.filter(t=>typeof t==='string'):[];
  openSheet(`<button class="back" id="ss-back">‹ ${esc(l.name)}</button>
    ${hero({color:sp.color||'#94a3b8',emoji:sp.emoji||'📍'},null)}
    <span class="badge" style="--c:${col(sp.color)}">${esc(sp.emoji||'📍')} ${esc(sp.cat_name||'')}</span>
    <h2>${esc(sp.name)}</h2>
    <p class="sub">${esc([sp.address,sp.city,sp.country].filter(Boolean).join(' · ')||T('Sin dirección','No address'))}</p>
    ${sp.price||tg.length?`<div class="chips dtags">${sp.price?`<span class="chip pr">${priceTxt(sp.price)}</span>`:''}${tg.map(t=>`<span class="chip">${esc(t)}</span>`).join('')}</div>`:''}
    <p class="hint">${T('👤 Lo añadió ','👤 Added by ')}<b>${esc(sp.by_name||T('alguien','someone'))}</b></p>
    ${sp.dishes?`<div class="notes dish"><b>${T('🍴 Qué pedir','🍴 What to order')}</b>\n${esc(sp.dishes)}</div>`:''}
    ${sp.notes?`<div class="notes">${esc(sp.notes)}</div>`:''}
    <div class="acts"><a class="${web?'':'off'}" href="${esc(web||'#')}" target="_blank" rel="noopener">Web</a><a href="${esc(gm)}" target="_blank" rel="noopener">Google Maps</a><a class="main ${dir?'':'off'}" href="${esc(dir||'#')}" target="_blank" rel="noopener">${T('Cómo llegar','Directions')}</a></div>
    ${mine?`<button class="btn wide" id="ss-mine">✓ ${T('Ya está en tus sitios · ver','Already in your places · see it')}</button>`:`<button class="btn main wide" id="ss-save">${T('Guardar en mis sitios','Save to my places')}</button>`}
    ${canDel?`<button class="btn danger wide" id="ss-del">${T('Quitar de la lista','Remove from the list')}</button>`:''}`);
  $('#ss-back').onclick=()=>openSList(lid);
  const mi=$('#ss-mine');if(mi)mi.onclick=()=>openDetail(mine.id);
  const sv=$('#ss-save');if(sv)sv.onclick=()=>{const c=addCat(str(sp.cat_name,60)||T('Otros','Other'),firstChar(str(sp.emoji,20))||'📍'),lat=num(sp.lat,-90,90),lng=num(sp.lng,-180,180),ok=lat!=null&&lng!=null;
    const p={id:uid(),name:str(sp.name,120),cat:c.id,rating:0,status:'want',web:str(sp.web,500),gmaps:str(sp.gmaps,2000),source:'',notes:str(sp.notes,2000),address:str(sp.address,200),city:str(sp.city,100),region:str(sp.region,100),country:str(sp.country,100),
      lat:ok?lat:null,lng:ok?lng:null,photos:[],who:str(sp.by_name,60),visited:'',again:'',hours:str(sp.hours,300),tags:tg.slice(0,15).map(t=>str(t,30)).filter(Boolean),price:Math.round(num(sp.price,0,4)||0),dishes:str(sp.dishes,2000),starts:'',ends:'',created:Date.now()};
    D.places.push(p);save();renderAll();toast(T('Guardado en tus sitios','Saved to your places'));openSPlace(lid,spid)};
  const dl=$('#ss-del');if(dl)dl.onclick=async()=>{if(armed!=='ssd'){armed='ssd';dl.textContent=T('Toca otra vez para quitarlo','Tap again to remove it');return}
    if(await slDo(sb.from('shared_places').delete().eq('list_id',lid).eq('id',spid))){toast(T('Quitado de la lista','Removed from the list'));openSList(lid)}};
}
// Invite links (#j=<code>). The code is kept until the person signs in and joins, or says no.
let joining=false;
async function openJoin(){
  const code=U.joinCode;if(!code||joining)return;
  if(!sb){delete U.joinCode;saveUI();toast(T('Esta copia de la app no tiene la nube configurada, así que no puede abrir listas compartidas.','This copy of the app has no cloud set up, so it cannot open shared lists.'),5000);return}
  if(!session){try{const {data}=await sb.auth.getSession();if(data.session)return}catch(e){}}  // onSession will come back here
  if(onSheet('jn-sheet'))return;
  openSheet(`<div id="jn-sheet" class="locsheet"><div class="locic">👯</div><h2>${T('Te han invitado a una lista compartida','You have been invited to a shared list')}</h2>
    <p class="sub">${session?T('Al unirte verás sus sitios y podrás añadir los tuyos. Los demás verán tu nombre.','When you join you will see its places and can add yours. The others will see your name.'):T('Inicia sesión para unirte. Tus sitios personales siguen siendo solo tuyos.','Sign in to join. Your own places stay yours only.')}</p>
    <div class="row" style="margin-top:16px"><button class="btn" id="jn-no">${T('Ahora no','Not now')}</button><button class="btn main" id="jn-yes">${session?T('Unirme','Join'):T('Iniciar sesión','Sign in')}</button></div></div>`);
  $('#jn-no').onclick=()=>{delete U.joinCode;saveUI();closeSheet()};
  $('#jn-yes').onclick=async()=>{if(!session){openLogin(openJoin);return}
    joining=true;$('#jn-yes').disabled=true;
    try{const {data,error}=await sb.rpc('join_shared_list',{p_code:code,p_name:myName()});if(error)throw error;
      delete U.joinCode;saveUI();await refreshShared();openSList(data);toast(T('Ya estás en la lista','You are in the list'))}
    catch(e){delete U.joinCode;saveUI();closeSheet();toast(T('Ese enlace de invitación no funciona: puede que lo hayan cambiado. Pide uno nuevo.','That invite link does not work: it may have been changed. Ask for a new one.'),6000)}
    finally{joining=false}};
}

/* ---------- Static texts of index.html in English ---------- */
if(EN){
  const attr=(q,k,v)=>{const e=$(q);if(e)e.setAttribute(k,v)},txt=(q,v)=>{const e=$(q);if(e)e.textContent=v};
  [['#setBtn','aria-label','Settings, types and backup'],['#pickBtn','aria-label','Where shall we go today?'],['#pickBtn','title','Where shall we go today?'],['#plansBtn','aria-label','Plans and shared lists'],['#planChip','aria-label','Leave the plan or list'],['#plansBtn','title','Plans and shared lists'],['#q','placeholder','Search place, area, note…'],['#q','aria-label','Search'],
   ['#zoneSel','aria-label','City, region or country'],['#side','aria-label','Place types'],['#sideClose','aria-label','Fold the types bar'],
   ['#sideOpen','aria-label','Unfold the types bar'],['#locBtn','aria-label','Centre on my location'],['#statusSel','aria-label','Status'],
   ['#sortSel','aria-label','Sort'],['#shareBtn','aria-label','Share these places'],['#shareBtn','title','Share these places'],['#addBtn','aria-label','Add place']
  ].forEach(([q,k,v])=>attr(q,k,v));
  [['#side h3','Types'],['#statsBtn','📊 Stats'],['#nearBtn','🎯 To visit nearby'],['#pickBar span','Tap the map where the place is'],['#pickCancel','Cancel']].forEach(([q,v])=>txt(q,v));
  const opt={all:'All',want:'To visit',been:'Been there'},sort={recent:'Recent',near:'Near me',rating:'Best rated',name:'A–Z',city:'By city',cat:'By type',who:'By person'};
  document.querySelectorAll('#statusSel option').forEach(o=>o.textContent=opt[o.value]||o.textContent);
  document.querySelectorAll('#sortSel option').forEach(o=>o.textContent=sort[o.value]||o.textContent);
  const view={map:'Map',list:'List',album:'Album'};document.querySelectorAll('.seg button').forEach(b=>b.textContent=view[b.dataset.view]);
}

/* ---------- Event wiring & boot ---------- */
$('#sideList').onclick=e=>{if(e.target.closest('[data-add]')){openCats(true);return}if(e.target.closest('[data-more]')){openCats('more');return}const b=e.target.closest('[data-cat]');if(b)toggleCat(b.dataset.cat)};
$('#catBtn').onclick=()=>openCats();  // not openCats directly: the click event would count as "adding"
$('#sideClose').onclick=()=>{U.side='off';saveUI();applySide()};
$('#sideOpen').onclick=()=>{U.side='on';saveUI();applySide()};
$('#zoneSel').onchange=e=>{U.zone=e.target.value;renderAll();if(U.view==='map')fitAll()};
$('#q').oninput=e=>{U.q=e.target.value;renderMap();renderList();saveUI()};
$('#statusSel').onchange=e=>{U.status=e.target.value;renderAll()};
$('#sortSel').onchange=e=>{U.sort=e.target.value;if(U.sort==='near'&&!me)locate(renderAll);renderAll()};
$('#cards').onclick=$('#album').onclick=e=>{const b=e.target.closest('[data-id]');if(b)openDetail(b.dataset.id)};
$('#nearBtn').onclick=()=>openNear();
$('#plansBtn').onclick=()=>U.ptab==='shared'?openShared():openPlans();
$('#statsBtn').onclick=openStats;
$('#planChip').onclick=()=>{delete U.plan;delete U.slist;renderAll();fitAll()};
$('#soonChip').onclick=e=>{if(e.target.closest('[data-x]')){U.soonOff=today();saveUI();renderSoon();return}openSoon()};
$('#pickBtn').onclick=()=>openPick();
$('#shareBtn').onclick=()=>openShareOut();
document.querySelectorAll('.seg button').forEach(b=>b.onclick=()=>setView(b.dataset.view));
$('#addBtn').onclick=()=>{endPick();lastPaste='';draft=newDraft();openForm()};
$('#setBtn').onclick=openSettings;
$('#locBtn').onclick=()=>locate(()=>{map.setView([me.lat,me.lng],15);U.sort='near';renderAll()});
$('#pickCancel').onclick=()=>{endPick();openForm(true)};
addEventListener('keydown',e=>{if(e.key==='Escape')closeSheet()});

// Boot: show saved places, then centre the map on where you are (falls back to your places).
applySide();renderAll();setView(U.view);
phReady=photoDB.loadAll().then(()=>{
  // A photo saved on this device before cloud sync existed is listed on its place too.
  let ch=false;for(const p of D.places)if(PH.has(p.id)&&!p.photos.includes(p.id)){p.photos.unshift(p.id);ch=true}
  if(ch)save();if(PH.size)renderList();
}).catch(()=>{});
bootLocation();
backfill();handleIncoming();
// Works offline once loaded (see sw.js). Searches and new map areas need a connection.
if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
addEventListener('offline',()=>toast(T('Sin conexión: puedes ver y editar tus sitios. Buscar sitios necesita internet.','Offline: you can view and edit your places. Searching needs a connection.'),5000));
})();
