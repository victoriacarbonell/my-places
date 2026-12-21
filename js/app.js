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
 *             lat, lng, created}]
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
const fresh=()=>({places:[],cats:DEF_CATS.map(c=>({...c,updated:0})),catsV:CATS_V});
const load=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}};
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
function save(){stamp();try{localStorage.setItem(KEY,JSON.stringify(D))}catch(e){toast('No se ha podido guardar')}if(typeof scheduleSync==='function')scheduleSync()}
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
const cat=id=>D.cats.find(c=>c.id===id)||{name:'Sin categoría',color:'#94a3b8'};
const emo=c=>c.emoji||'📍';
const EMOJIS=['📍','⭐','❤️','✨','🛍️','👗','🧥','👟','💍','🕶️','🪴','💐','🍽️','🍕','🍣','🍜','🌮','🍔','🥐','🥗','🍷','🍺','🍸','🍹','☕','🧋','🍦','🍰','🧁','🍫','🧺','🎨','🧶','🏺','📷','🎭','🎬','🎵','🏛️','⛪','🎡','🎢','🌅','📚','🌳','⛰️','🏖️','🏊','🧘','💆','🛏️','🐶'];
// First user-perceived character, so "🏳️‍🌈" or "👍🏽" count as one emoji.
const firstChar=s=>{s=(s||'').trim();if(!s)return '';try{return [...new Intl.Segmenter().segment(s)][0].segment}catch(e){return [...s][0]}};
// Full emoji picker (all emojis, Spanish search and categories), loaded on first use.
// The short list above is the fallback when the picker cannot load (e.g. offline).
const EPK='https://cdn.jsdelivr.net/npm/emoji-picker-element@1.29.1/';
const EDATA='https://cdn.jsdelivr.net/npm/emoji-picker-element-data@1.8.0/es/cldr/data.json';
let pickerLib=null;
async function newPicker(){
  pickerLib=pickerLib||Promise.all([import(EPK+'picker.js'),import(EPK+'i18n/es.js')]);
  const [{default:Picker},{default:es}]=await pickerLib;
  const p=new Picker({locale:'es',dataSource:EDATA,i18n:es});
  const t=document.documentElement.dataset.theme;if(t)p.classList.add(t);
  return p;
}
const emojiGrid=()=>`<div class="egrid" hidden><div class="epk"></div><div class="efb" hidden><div class="eg">${EMOJIS.map(e=>`<button type="button" data-e="${e}" aria-label="${e}">${e}</button>`).join('')}</div><input placeholder="O escribe otro con el teclado de emojis" aria-label="Otro emoji"></div></div>`;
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
async function setPhoto(id,url){try{if(url){PH.set(id,url);await photoDB.set(id,url)}else{PH.delete(id);await photoDB.del(id)}}catch(e){toast('No se ha podido guardar la foto')}}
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
const starsHTML=n=>n?`<span class="stars" aria-label="${n} de 5">${[1,2,3,4,5].map(i=>`<i class="${i<=n?'f':''}">★</i>`).join('')}</span>`:'<span class="nostar">Sin nota</span>';
let tt;function toast(m,ms){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),ms||2600)}

/* ---------- Filtering & sorting ---------- */
const ZONES=[['country','Países'],['region','Regiones'],['city','Ciudades']];
function zoneOk(p){if(U.zone==='all')return true;const i=U.zone.indexOf(':');return p[U.zone.slice(0,i)]===U.zone.slice(i+1)}
function filtered(){
  const q=U.q.trim().toLowerCase();
  const a=D.places.filter(p=>(!U.cats.length||U.cats.includes(p.cat))&&zoneOk(p)&&(U.status==='all'||p.status===U.status)
    &&(!q||[p.name,p.address,p.city,p.region,p.country,p.notes].join(' ').toLowerCase().includes(q)));
  if(U.sort==='near'&&me)a.sort((x,y)=>dd(x)-dd(y));
  else if(U.sort==='rating')a.sort((x,y)=>(y.rating||0)-(x.rating||0));
  else if(U.sort==='name'||U.sort==='city'||U.sort==='cat')a.sort((x,y)=>x.name.localeCompare(y.name,'es'));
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
const MAP_STYLES={soft:['Suave','positron'],gray:['Gris','positron'],color:['Colorido','liberty']};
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
const DENIED='La ubicación está bloqueada. En Safari: botón de la izquierda de la barra de direcciones → Ajustes del sitio web → Ubicación → Permitir.';
function locate(then,quiet,fail){
  if(!navigator.geolocation){if(!quiet)toast('Este navegador no da la ubicación');fail&&fail();return}
  if(!quiet)toast('Buscando tu ubicación…');
  navigator.geolocation.getCurrentPosition(pos=>{me={lat:pos.coords.latitude,lng:pos.coords.longitude};drawMe();then&&then()},
    err=>{
      // A denied permission is always explained (even on launch); other failures only when asked.
      if(err&&err.code===1)toast(DENIED,9000);else if(!quiet)toast('No he podido obtener tu ubicación. Inténtalo de nuevo.');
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
  return [{id:'all',name:'Todos los tipos',emoji:'✨',color:'#888'},...D.cats].map(c=>{const k=n(c.id);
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
  return !a.length?'Todos los tipos':a.length===1?emo(a[0])+' '+a[0].name:a.map(emo).join('')+' '+a.length+' tipos';
}
const addTile='<li><button class="addcat" data-add="1"><span class="e">＋</span>Nuevo tipo</button></li>';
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
  $('#sideOpen').textContent=(U.cats.length?catLabel():'Tipos')+' »';
}
function openCats(adding){
  openSheet(`<h2>Tipos</h2><p class="sub">Elige qué tipos de sitios quieres ver. Puedes marcar varios.</p><ul class="clist">${catListHTML()}${addTile}</ul>
    <div id="c-box" hidden><p class="hint" style="margin:14px 0 6px">Toca el emoji para cambiarlo.</p>
    <div class="row erow" style="margin-top:0"><button type="button" class="ebtn" id="c-emo" data-v="📍" aria-label="Elegir emoji">📍</button><input id="c-name" placeholder="Nombre del tipo nuevo" autocomplete="off"><button type="button" class="btn main" id="c-make" style="flex:none">Crear</button><button type="button" class="x" id="c-cancel" aria-label="Cancelar">×</button></div></div>
    ${emojiGrid()}
    <div class="row" style="margin-top:16px"><button type="button" class="btn main" id="c-done"></button></div>`);
  const s=$('#sheet');wireEmoji(s);
  // The sheet stays open while choosing; the button shows how many places the selection gives.
  const mark=()=>{s.querySelectorAll('.clist [data-cat]').forEach(b=>{const on=catOn(b.dataset.cat);b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
    const n=filtered().length;$('#c-done').textContent='Ver '+n+(n===1?' sitio':' sitios')};
  mark();$('#c-done').onclick=closeSheet;
  const tile=s.querySelector('.clist [data-add]').parentElement;
  const open=()=>{tile.hidden=true;$('#c-box').hidden=false;requestAnimationFrame(()=>$('#c-box').scrollIntoView({block:'nearest',behavior:'smooth'}))};
  $('#c-cancel').onclick=()=>{$('#c-box').hidden=true;s.querySelector('.egrid').hidden=true;tile.hidden=false;$('#c-name').value=''};
  s.querySelector('.clist').onclick=e=>{
    if(e.target.closest('[data-add]')){open();return}
    const b=e.target.closest('[data-cat]');if(!b)return;toggleCat(b.dataset.cat);mark()};
  const make=()=>{const v=$('#c-name').value.trim();if(!v){$('#c-name').focus();return}
    const c=addCat(v,$('#c-emo').dataset.v);toast('Tipo “'+c.name+'” creado');openCats()};
  $('#c-make').onclick=make;$('#c-name').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();make()}});
  if(adding)open();
}
function renderZoneSel(){
  const z={};ZONES.forEach(([k])=>z[k]=new Set(D.places.map(p=>p[k]).filter(Boolean)));
  if(U.zone!=='all'){const i=U.zone.indexOf(':');if(!z[U.zone.slice(0,i)]?.has(U.zone.slice(i+1)))U.zone='all'}
  $('#zoneSel').innerHTML='<option value="all">Todas las zonas</option>'+ZONES.map(([k,t])=>z[k].size?`<optgroup label="${t}">${[...z[k]].sort((a,b)=>a.localeCompare(b,'es')).map(v=>{const val=k+':'+v;return `<option value="${esc(val)}"${U.zone===val?' selected':''}>${esc(v)}</option>`}).join('')}</optgroup>`:'').join('');
}
function renderList(){
  const a=filtered();
  $('#count').textContent=a.length+(a.length===1?' sitio':' sitios');
  const card=p=>{const c=cat(p.cat),d=dd(p),where=p.city||p.region||p.country;return `<li><button class="card" data-id="${esc(p.id)}">${PH.has(p.id)?`<img class="thumb" src="${esc(PH.get(p.id))}" alt="">`:`<span class="emo" style="--c:${esc(c.color)}">${esc(emo(c))}</span>`}<span class="ct"><b>${esc(p.name)}</b><small>${esc(c.name)}${where?' · '+esc(where):''}${d<Infinity?' · '+fmtD(d):''}</small>${p.notes?`<em>${esc(p.notes)}</em>`:''}</span><span class="rt">${starsHTML(p.rating)}<span class="st ${p.status==='been'?'been':''}">${p.status==='been'?'Ya fui':'Pendiente'}</span></span></button></li>`};
  // "Por ciudad" / "Por tipo" group the list under headings.
  const key=U.sort==='city'?p=>p.city||'Sin ciudad':U.sort==='cat'?p=>cat(p.cat).name:null;
  let html='';
  if(key){const g=new Map();a.forEach(p=>{const k=key(p);g.has(k)?g.get(k).push(p):g.set(k,[p])});
    [...g.keys()].sort((x,y)=>x.localeCompare(y,'es')).forEach(k=>{html+=`<li class="grp">${esc(k)} <small>${g.get(k).length}</small></li>`+g.get(k).map(card).join('')})}
  else html=a.map(card).join('');
  $('#cards').innerHTML=a.length?html
   :D.places.length?'<li class="empty"><h3>Nada por aquí</h3>Prueba a quitar algún filtro.</li>'
   :'<li class="empty"><h3>Tu primera lista empieza aquí</h3>Toca <b>+</b> y pega el enlace de Google Maps de un sitio que te hayan recomendado.</li>';
}
function syncControls(){
  $('#q').value=U.q;$('#statusSel').value=U.status;$('#sortSel').value=U.sort;
  document.querySelectorAll('.seg button').forEach(b=>b.classList.toggle('on',b.dataset.view===U.view));
  $('#listView').hidden=U.view!=='list';$('#locBtn').hidden=U.view!=='map';
}
function renderAll(){renderCats();renderZoneSel();renderMap();renderList();syncControls();saveUI()}
// Sidebar (wide screens only): open by default, can be folded away.
function applySide(){document.body.classList.toggle('side-off',U.side==='off');setTimeout(()=>map.invalidateSize(),0)}
function setView(v){U.view=v;syncControls();saveUI();if(v==='map')setTimeout(()=>map.invalidateSize(),0)}

/* ---------- Bottom sheet & place detail ---------- */
function openSheet(html,keepScroll){const s=$('#sheet'),y=s.scrollTop;s.innerHTML='<div class="grab"></div>'+html;s.scrollTop=keepScroll?y:0;s.classList.add('on');$('#back').classList.add('on');armed=null}
function closeSheet(){$('#sheet').classList.remove('on');$('#back').classList.remove('on')}
$('#back').onclick=closeSheet;

function gmapsUrl(p){
  if(p.gmaps)return okUrl(p.gmaps);
  const q=[p.name,p.address,p.city].filter(Boolean).join(', ');
  return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q||(p.lat+','+p.lng));
}
const srcLabel=u=>/tiktok\./i.test(u)?'Ver el TikTok donde lo descubrí':/instagram\./i.test(u)?'Ver el reel donde lo descubrí':/youtu/i.test(u)?'Ver el vídeo donde lo descubrí':'Ver dónde lo descubrí';
function openDetail(id){
  const p=D.places.find(x=>x.id===id);if(!p)return;const c=cat(p.cat),d=dd(p);
  const web=okUrl(p.web),src=okUrl(p.source),dir=p.lat!=null?`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`:'';
  openSheet(`
    ${hero(c,PH.get(p.id))}
    <span class="badge" style="--c:${esc(c.color)}">${esc(emo(c))} ${esc(c.name)}</span>
    <h2>${esc(p.name)}</h2>
    <p class="sub">${esc([p.address,p.city,p.country].filter(Boolean).join(' · ')||'Sin dirección')}${d<Infinity?' · a '+fmtD(d):''}</p>
    <div class="rate" data-id="${esc(p.id)}">${[1,2,3,4,5].map(i=>`<button data-r="${i}" class="${i<=(p.rating||0)?'f':''}" aria-label="${i} estrellas">★</button>`).join('')}</div>
    <div class="tog">${[['want','Pendiente'],['been','Ya he ido']].map(([v,t])=>`<button data-status="${v}" class="${p.status===v?'on':''}">${t}</button>`).join('')}</div>
    ${p.notes?`<div class="notes">${esc(p.notes)}</div>`:''}
    <div class="acts">
      <a class="${web?'':'off'}" href="${esc(web||'#')}" target="_blank" rel="noopener">Web</a>
      <a href="${esc(gmapsUrl(p))}" target="_blank" rel="noopener">Google Maps</a>
      <a class="main ${dir?'':'off'}" href="${esc(dir||'#')}" target="_blank" rel="noopener">Cómo llegar</a>
      ${src?`<a class="wide" href="${esc(src)}" target="_blank" rel="noopener">${esc(srcLabel(src))}</a>`:''}
    </div>
    <div class="row"><button class="btn" data-act="edit">Editar</button><button class="btn danger" data-act="del">Borrar</button></div>`);
  const s=$('#sheet');
  s.querySelectorAll('.rate button').forEach(b=>b.onclick=()=>{const r=+b.dataset.r;p.rating=p.rating===r?0:r;save();renderAll();openDetail(id)});
  s.querySelectorAll('.tog button').forEach(b=>b.onclick=()=>{p.status=b.dataset.status;save();renderAll();openDetail(id)});
  s.querySelector('[data-act=edit]').onclick=()=>{draft=JSON.parse(JSON.stringify(p));draft._catAuto=false;openForm()};
  const del=s.querySelector('[data-act=del]');
  del.onclick=()=>{if(armed!=='del'){armed='del';del.textContent='Toca otra vez para borrar';return}D.places=D.places.filter(x=>x.id!==id);save();setPhoto(id,null);closeSheet();renderAll();toast('Sitio borrado')};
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
// Photon: fast search biased towards a point. Returns local names, so admin areas are filled later by Nominatim in Spanish.
async function photon(q,b){
  const j=await getJSON(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${b.lat}&lon=${b.lng}&limit=6`);
  return (j.features||[]).map(f=>{const p=f.properties;return{name:p.name||q,lat:f.geometry.coordinates[1],lng:f.geometry.coordinates[0],
    address:[p.street,p.housenumber].filter(Boolean).join(' '),city:p.city||p.town||p.village||'',cat:catFromOsm(p.osm_key,p.osm_value)}});
}
// Nominatim: the named place within ~400 m of a point, with extra tags (website).
async function nomNear(name,lat,lng){
  const d=.004,vb=[lng-d,lat+d,lng+d,lat-d].join(',');
  const j=await getJSON(`${NOM}/search?format=jsonv2&limit=1&addressdetails=1&extratags=1&accept-language=es&bounded=1&viewbox=${vb}&q=${encodeURIComponent(name)}`);
  return j[0]||null;
}
const nomReverse=(lat,lng)=>getJSON(`${NOM}/reverse?format=jsonv2&addressdetails=1&extratags=1&accept-language=es&zoom=18&lat=${lat}&lon=${lng}`);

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
    address:'',city:'',region:'',country:'',lat:null,lng:null,_catAuto:U.cats.length!==1,_auto:''};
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
  const c=catFromOsm(info.category,info.type);
  if(c&&p._catAuto&&p.cat!==c){p.cat=c;got.push('tipo')}
  if(!p.name&&info.name){p.name=info.name;got.push('nombre')}
  return got;
}
async function autoFill(){
  const p=draft;if(!p||p.lat==null)return;
  setAuto('Buscando los datos del sitio…',true);
  const got=await enrich();if(draft!==p)return;
  draft._auto=got.length||p.address?'Datos completados desde OpenStreetMap. Revisa que esté todo bien.':'Ubicación puesta. El resto de datos no aparece en OpenStreetMap: complétalos a mano.';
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
    if(!p.name){setAuto('Este enlace corto no trae el nombre del sitio. Escríbelo y pulsa Buscar.');return}
    setAuto('Buscando “'+p.name+'”…',true);
    let items=[];
    try{items=await photon(s.hint?p.name+' '+s.hint:p.name,bias());if(!items.length&&s.hint)items=await photon(p.name,bias())}catch(e){}
    if(draft!==p)return;
    if(!items.length){setAuto('No lo encuentro en OpenStreetMap. Busca la dirección o usa “Elegir en el mapa”.');return}
    applyItem(items[0]);p._alts=items.slice(1);
  }
  await autoFill();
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
    <h2>${p.id?'Editar sitio':'Nuevo sitio'}</h2>
    <form id="f" novalidate>
      <label for="f-gmaps">Enlace de Google Maps</label>
      <textarea id="f-gmaps" rows="2" placeholder="Pega aquí lo que copias con Compartir en Google Maps y relleno el resto">${esc(p.gmaps)}</textarea>
      <p class="auto ${p._busy?'busy':''}" id="f-auto" role="status"${p._auto?'':' hidden'}>${esc(p._auto)}</p>
      ${alts.length?`<p class="hint">¿No es este? Otros resultados:</p><ul id="altRes">${alts.map((it,i)=>`<li><button type="button" data-a="${i}"><b>${esc(it.name)}</b>${esc([it.address,it.city].filter(Boolean).join(', '))}</button></li>`).join('')}</ul>`:''}

      <label>Foto</label>
      ${hero(cat(p.cat),p._photo!==undefined?p._photo:PH.get(p.id),'small')}
      <div class="row" style="margin-top:8px"><label class="btn" for="f-photo" style="margin:0">${(p._photo!==undefined?p._photo:PH.get(p.id))?'Cambiar foto':'Añadir foto'}</label>${(p._photo!==undefined?p._photo:PH.get(p.id))?'<button type="button" class="btn danger" id="f-nophoto">Quitar foto</button>':''}</div>
      <input type="file" id="f-photo" accept="image/*" hidden>
      <p class="hint">Si no pones foto, se muestra el dibujo de su tipo.</p>

      <label for="f-name">Nombre</label>
      <input id="f-name" data-f="name" value="${esc(p.name)}" placeholder="Ej. La Trastienda Vintage" autocomplete="off">

      <label for="f-cat">Tipo</label>
      <div class="row" style="margin-top:0"><select id="f-cat">${D.cats.map(c=>`<option value="${esc(c.id)}"${p.cat===c.id?' selected':''}>${esc(emo(c)+' '+c.name)}</option>`).join('')}</select><button type="button" class="btn" id="f-newcat" style="flex:none">+ Nuevo</button></div>
      <div class="row erow" id="f-catbox" hidden><button type="button" class="ebtn" id="f-cate" data-v="📍" aria-label="Elegir emoji">📍</button><input id="f-catname" placeholder="Nombre del tipo nuevo" autocomplete="off"><button type="button" class="btn main" id="f-catadd" style="flex:none">Crear</button></div>
      ${emojiGrid()}

      <label>Ubicación</label>
      <div class="loc ${has?'ok':''}">${has?esc(p.address||'Ubicación guardada'):'Todavía sin ubicación'}</div>
      <div class="row"><input id="geoQ" type="search" placeholder="Busca el nombre o la dirección" value="${esc(p.name)}"><button type="button" class="btn main" id="geoGo" style="flex:none">Buscar</button></div>
      <ul id="geoRes"></ul>
      <div class="row"><button type="button" class="btn" id="pickMap">Elegir en el mapa</button><button type="button" class="btn" id="useMe">Estoy aquí</button></div>
      <div class="trio">
        <div><label for="f-city">Ciudad</label><input id="f-city" data-f="city" value="${esc(p.city)}"></div>
        <div><label for="f-region">Región</label><input id="f-region" data-f="region" value="${esc(p.region)}"></div>
        <div><label for="f-country">País</label><input id="f-country" data-f="country" value="${esc(p.country)}"></div>
      </div>

      <label for="f-web">Página web o Instagram</label>
      <input id="f-web" data-f="web" type="url" value="${esc(p.web)}" placeholder="https://…" inputmode="url">

      <label for="f-source">Dónde lo descubriste</label>
      <input id="f-source" data-f="source" type="url" value="${esc(p.source)}" placeholder="Enlace al reel, TikTok o post" inputmode="url">

      <label>Valoración</label>
      <div class="rate" id="f-rate">${[1,2,3,4,5].map(i=>`<button type="button" data-r="${i}" class="${i<=(p.rating||0)?'f':''}" aria-label="${i} estrellas">★</button>`).join('')}</div>
      <div class="tog" id="f-status">${[['want','Pendiente'],['been','Ya he ido']].map(([v,t])=>`<button type="button" data-status="${v}" class="${p.status===v?'on':''}">${t}</button>`).join('')}</div>

      <label for="f-notes">Notas</label>
      <textarea id="f-notes" data-f="notes" rows="3" placeholder="Quién te lo recomendó, qué pedir, horarios…">${esc(p.notes)}</textarea>

      <div class="row" style="margin-top:20px"><button type="button" class="btn" id="f-cancel">Cancelar</button><button type="submit" class="btn main">Guardar</button></div>
    </form>`,keep);
  const s=$('#sheet');
  s.querySelectorAll('[data-f]').forEach(el=>el.addEventListener('input',()=>{draft[el.dataset.f]=el.value}));
  let deb;
  $('#f-gmaps').addEventListener('input',e=>{const v=e.target.value;clearTimeout(deb);
    if(!v.trim()){draft.gmaps='';lastPaste='';return}
    deb=setTimeout(()=>{if(/https?:\/\//.test(v))fromGoogle(v);else draft.gmaps=v.trim()},400)});
  s.querySelectorAll('#altRes button').forEach(b=>b.onclick=()=>{const it=alts[+b.dataset.a];
    Object.assign(draft,{address:'',city:'',region:'',country:'',web:draft.web});draft.lat=null;applyItem(it);draft._alts=[];openForm(true);autoFill()});
  $('#f-cat').onchange=e=>{draft.cat=e.target.value;draft._catAuto=false};
  wireEmoji(s);
  $('#f-newcat').onclick=()=>{$('#f-catbox').hidden=false;$('#f-catname').focus()};
  $('#f-catadd').onclick=()=>{const v=$('#f-catname').value.trim();if(!v)return;
    const c=addCat(v,$('#f-cate').dataset.v);
    draft.cat=c.id;draft._catAuto=false;openForm(true);toast('Tipo “'+v+'” creado')};
  s.querySelectorAll('#f-rate button').forEach(b=>b.onclick=()=>{const r=+b.dataset.r;draft.rating=draft.rating===r?0:r;s.querySelectorAll('#f-rate button').forEach(x=>x.classList.toggle('f',+x.dataset.r<=draft.rating))});
  s.querySelectorAll('#f-status button').forEach(b=>b.onclick=()=>{draft.status=b.dataset.status;s.querySelectorAll('#f-status button').forEach(x=>x.classList.toggle('on',x===b))});
  $('#geoGo').onclick=geoSearch;
  $('#geoQ').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();geoSearch()}});
  $('#pickMap').onclick=startPick;
  $('#useMe').onclick=()=>locate(()=>{draft.lat=+me.lat.toFixed(6);draft.lng=+me.lng.toFixed(6);openForm(true);autoFill()});
  $('#f-photo').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
    try{draft._photo=await shrink(f);openForm(true)}catch(err){toast('No he podido leer esa imagen')}};
  const np=$('#f-nophoto');if(np)np.onclick=()=>{draft._photo=null;openForm(true)};
  $('#f-cancel').onclick=()=>{closeSheet();draft=null};
  $('#f').onsubmit=e=>{e.preventDefault();saveDraft()};
}
function saveDraft(){
  const p=draft;p.name=(p.name||'').trim();
  if(!p.name){toast('Ponle un nombre');$('#f-name').focus();return}
  const photo=p._photo;
  ['_catAuto','_auto','_busy','_alts','_c','_photo'].forEach(k=>delete p[k]);
  ['city','region','country'].forEach(k=>p[k]=(p[k]||'').trim());
  if(p.id){const i=D.places.findIndex(x=>x.id===p.id);if(i>-1)D.places[i]=p}
  else{p.id=uid();p.created=Date.now();D.places.push(p)}
  if(photo!==undefined){setPhoto(p.id,photo);p.photoV=photo?Date.now():0;D.sync.have[p.id]=p.photoV}
  save();closeSheet();renderAll();
  if(p.lat!=null&&U.view==='map')map.setView([p.lat,p.lng],Math.max(map.getZoom(),15));
  toast(p.lat!=null?'Guardado':'Guardado sin ubicación: solo saldrá en la lista');
  draft=null;lastPaste='';
}

/* Manual place search: Photon biased to your position or the visible map, with Nominatim as fallback */
async function geoSearch(){
  const q=$('#geoQ').value.trim(),res=$('#geoRes');if(!q)return;
  res.innerHTML='<li class="hint">Buscando…</li>';
  let items=[];
  try{items=await photon(q,bias())}catch(e){}
  if(!items.length){try{
    const j=await getJSON(`${NOM}/search?format=jsonv2&limit=6&addressdetails=1&accept-language=es&q=${encodeURIComponent(q)}`);
    items=j.map(x=>{const a=adminFrom(x.address||{});return{name:x.name||q,lat:+x.lat,lng:+x.lon,address:a.address,city:a.city,cat:catFromOsm(x.category,x.type)}});
  }catch(e){}}
  if(!items.length){res.innerHTML='<li class="hint">Sin resultados. Prueba con la dirección o usa “Elegir en el mapa”.</li>';return}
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
const PLACE_COLS=['name','cat','rating','status','web','gmaps','source','notes','address','city','region','country','lat','lng'];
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
  }catch(e){if(!syncErr)toast('No se ha podido sincronizar. Lo reintentaré.');syncErr=true}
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
  if(error)toast('No se ha podido iniciar sesión');
}
async function signOut(){
  try{await sb.auth.signOut()}catch(e){}
  session=null;D=fresh();D.sync=SYNC0();PH.clear();await photoDB.clear().catch(()=>{});
  try{localStorage.setItem(KEY,JSON.stringify(D))}catch(e){}
  U.cats=[];U.zone='all';renderAll();closeSheet();toast('Sesión cerrada');
}
const ago=t=>{if(!t)return 'todavía no';const m=Math.round((Date.now()-t)/60000);return m<1?'ahora mismo':m<60?`hace ${m} min`:`hace ${Math.round(m/60)} h`};
function accountHTML(){
  if(!sb)return '<p class="hint" style="margin:0">La sincronización en la nube no está configurada en esta copia de la app.</p>';
  if(!session)return `<p class="hint" style="margin:0 0 8px">Inicia sesión para guardar tus sitios en la nube: no se pierden si borras el navegador y los tienes en todos tus dispositivos.</p>
    <button class="btn main" id="s-login" style="width:100%">Continuar con Google</button>`;
  const u=session.user,name=u.user_metadata?.full_name||u.email;
  return `<div class="acct"><b>${esc(name)}</b><small>${esc(u.email||'')}</small><small>Sincronizado ${esc(ago(D.sync.last))}</small></div>
    <div class="row"><button class="btn" id="s-sync">Sincronizar ahora</button><button class="btn danger" id="s-logout">Cerrar sesión</button></div>`;
}
function wireAccount(s){
  const li=s.querySelector('#s-login');if(li)li.onclick=signIn;
  const sy=s.querySelector('#s-sync');if(sy)sy.onclick=async()=>{sy.textContent='Sincronizando…';await sync();openSettings()};
  const lo=s.querySelector('#s-logout');if(lo)lo.onclick=()=>{if(armed!=='out'){armed='out';lo.textContent='¿Seguro? Toca otra vez';toast('Se borrarán los datos de este dispositivo; siguen en tu cuenta',4000);return}signOut()};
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
    <h2>Ajustes</h2>
    <p class="sub">${D.places.length} ${D.places.length===1?'sitio guardado':'sitios guardados'}.</p>
    <h3>Cuenta</h3>
    ${accountHTML()}
    <h3>Tipos de sitio (tus listas)</h3>
    <div>${D.cats.map((c,i)=>`<div class="mng erow"><button class="ebtn" data-ci="${i}" data-v="${esc(emo(c))}" aria-label="Cambiar emoji">${esc(emo(c))}</button><input type="color" data-cc="${i}" value="${esc(c.color)}" aria-label="Color"><input data-cn="${i}" value="${esc(c.name)}" aria-label="Nombre del tipo"><button class="x" data-dc="${i}" aria-label="Borrar tipo">×</button></div>`).join('')}</div>
    <div class="row erow"><button class="ebtn" id="s-newe" data-v="📍" aria-label="Elegir emoji">📍</button><input id="s-newc" placeholder="Nuevo tipo (ej. Floristerías)"><button class="btn" id="s-addc" style="flex:none">Añadir</button></div>
    ${emojiGrid()}
    <h3>Apariencia</h3>
    <div class="tog" id="s-theme">${[['auto','Automático'],['light','Claro'],['dark','Oscuro']].map(([k,t])=>`<button data-th="${k}" class="${U.theme===k?'on':''}">${t}</button>`).join('')}</div>
    <h3>Estilo del mapa</h3>
    <div class="tog" id="s-style">${Object.entries(MAP_STYLES).map(([k,[t]])=>`<button data-st="${k}" class="${U.mapStyle===k?'on':''}">${t}</button>`).join('')}</div>
    <h3>Copia de seguridad</h3>
    <p class="hint" style="margin:0 0 8px">${session?'Tus sitios ya se guardan en la nube. Esta copia es un extra.':'Sin cuenta, tus sitios solo viven en este navegador. Descarga una copia de vez en cuando.'}</p>
    <div class="row"><button class="btn main" id="s-exp">Descargar copia</button><button class="btn" id="s-imp">Importar copia</button></div>
    <div class="row"><button class="btn" id="s-copy">Copiar como texto</button><button class="btn danger" id="s-wipe">Borrar todos los sitios</button></div>`);
  const s=$('#sheet');
  wireAccount(s);
  s.querySelectorAll('#s-theme button').forEach(b=>b.onclick=()=>{U.theme=b.dataset.th;saveUI();applyTheme();s.querySelectorAll('#s-theme button').forEach(x=>x.classList.toggle('on',x===b))});
  s.querySelectorAll('#s-style button').forEach(b=>b.onclick=()=>{setMapStyle(b.dataset.st);s.querySelectorAll('#s-style button').forEach(x=>x.classList.toggle('on',x===b))});
  s.querySelectorAll('[data-cn]').forEach(el=>el.onchange=()=>{const v=el.value.trim();if(v){const c=D.cats[+el.dataset.cn];c.name=v;save();renderAll()}});
  wireEmoji(s,(b,v)=>{if(b.dataset.ci!=null){D.cats[+b.dataset.ci].emoji=v;save();renderAll()}});
  s.querySelectorAll('[data-cc]').forEach(el=>el.oninput=()=>{D.cats[+el.dataset.cc].color=el.value;save();renderAll()});
  s.querySelectorAll('[data-dc]').forEach(b=>b.onclick=()=>{if(D.cats.length<2){toast('Necesitas al menos un tipo');return}
    const c=D.cats[+b.dataset.dc];if(armed!=='c'+c.id){armed='c'+c.id;b.textContent='?';toast('Toca otra vez: sus sitios pasarán a otro tipo');return}
    D.cats=D.cats.filter(x=>x.id!==c.id);const to=(D.cats.find(x=>x.id==='otro')||D.cats[0]).id;D.places.forEach(p=>{if(p.cat===c.id)p.cat=to});U.cats=U.cats.filter(x=>x!==c.id);save();renderAll();openSettings()});
  $('#s-addc').onclick=()=>{const v=$('#s-newc').value.trim();if(!v)return;addCat(v,$('#s-newe').dataset.v);openSettings()};
  $('#s-exp').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({...D,photos:Object.fromEntries(PH)},null,2)],{type:'application/json'}));a.download=`mis-sitios-${today()}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};
  $('#s-imp').onclick=()=>$('#impFile').click();
  $('#s-copy').onclick=async()=>{try{await navigator.clipboard.writeText(JSON.stringify(D));toast('Copiado. Pégalo en una nota para guardarlo')}catch(e){toast('No se ha podido copiar')}};
  const w=$('#s-wipe');w.onclick=()=>{if(armed!=='wipe'){armed='wipe';w.textContent='¿Seguro? Toca otra vez';return}D.places=[];save();PH.clear();photoDB.clear().catch(()=>{});U.cats=[];U.zone='all';renderAll();closeSheet();toast('Sitios borrados')};
}
$('#impFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const j=JSON.parse(await f.text());if(!Array.isArray(j.places))throw 0;
    const ids=new Map(D.places.map((p,i)=>[p.id,i]));
    j.places.forEach(p=>{if(!p||!p.name)return;if(!p.id)p.id=uid();delete p.lists;if(!j.photos?.[p.id])p.photoV=0;ids.has(p.id)?D.places[ids.get(p.id)]=p:D.places.push(p)});
    (j.cats||[]).forEach(c=>{if(c&&c.id&&!D.cats.some(x=>x.id===c.id))D.cats.push(c)});
    for(const [k,v] of Object.entries(j.photos||{}))if(typeof v==='string'&&v.startsWith('data:image/')){
      await setPhoto(k,v);const p=D.places.find(x=>x.id===k);if(p){if(!p.photoV)p.photoV=Date.now();D.sync.have[k]=p.photoV}}
    save();renderAll();fitAll();closeSheet();toast(`Importados ${j.places.length} sitios`);backfill();
  }catch(err){toast('Ese archivo no es una copia válida')}
};

/* ---------- Event wiring & boot ---------- */
$('#sideList').onclick=e=>{if(e.target.closest('[data-add]')){openCats(true);return}const b=e.target.closest('[data-cat]');if(b)toggleCat(b.dataset.cat)};
$('#catBtn').onclick=()=>openCats();  // not openCats directly: the click event would count as "adding"
$('#sideClose').onclick=()=>{U.side='off';saveUI();applySide()};
$('#sideOpen').onclick=()=>{U.side='on';saveUI();applySide()};
$('#zoneSel').onchange=e=>{U.zone=e.target.value;renderAll();if(U.view==='map')fitAll()};
$('#q').oninput=e=>{U.q=e.target.value;renderMap();renderList();saveUI()};
$('#statusSel').onchange=e=>{U.status=e.target.value;renderAll()};
$('#sortSel').onchange=e=>{U.sort=e.target.value;if(U.sort==='near'&&!me)locate(renderAll);renderAll()};
$('#cards').onclick=e=>{const b=e.target.closest('[data-id]');if(b)openDetail(b.dataset.id)};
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
backfill();
})();
