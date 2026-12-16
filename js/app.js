/*!
 * Mis sitios — personal map of recommended places
 * Copyright (c) 2026 Victoria Carbonell Sánchez.
 * Licensed under the PolyForm Strict License 1.0.0. See LICENSE.
 */
(() => {
'use strict';

/* Data model (persisted in localStorage under KEY):
 *   places: [{id, name, cat, lists[], rating 0-5, status 'want'|'been',
 *             web, gmaps, notes, address, city, lat, lng, created}]
 *   lists:  ['Murcia', ...]
 *   cats:   [{id, name, color}]
 * UI state (view, filters, sort) is stored separately under UIKEY.
 */
const $=s=>document.querySelector(s);
const KEY='mis-sitios-v1',UIKEY='mis-sitios-ui-v1';
const DEF_CATS=[
  {id:'vintage',name:'Tiendas vintage',color:'#8b5cf6'},
  {id:'rest',name:'Restaurantes',color:'#ff5a36'},
  {id:'bar',name:'Bares',color:'#e11d74'},
  {id:'cafe',name:'Cafeterías',color:'#b7791f'},
  {id:'taller',name:'Talleres',color:'#0f9d76'},
  {id:'otro',name:'Otros',color:'#64748b'}];
const load=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}};
let D=load(KEY)||{places:[],lists:['Murcia'],cats:DEF_CATS.map(c=>({...c}))};
let U=Object.assign({view:'map',cat:'all',list:'all',status:'all',sort:'recent',q:''},load(UIKEY)||{});
let me=null,draft=null,picking=false,armed=null;

const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(D))}catch(e){toast('No se ha podido guardar')}};
const saveUI=()=>{try{localStorage.setItem(UIKEY,JSON.stringify(U))}catch(e){}};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const cat=id=>D.cats.find(c=>c.id===id)||{name:'Sin categoría',color:'#94a3b8'};
const okUrl=u=>/^https?:\/\//i.test(u||'')?u:(u?'https://'+u:'');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
function dist(a,b){const r=x=>x*Math.PI/180,R=6371,dl=r(b.lat-a.lat),dn=r(b.lng-a.lng);const h=Math.sin(dl/2)**2+Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(h))}
const dd=p=>me&&p.lat!=null?dist(me,p):Infinity;
const fmtD=k=>k<1?Math.round(k*1000)+' m':(k<10?k.toFixed(1):Math.round(k)).toString().replace('.',',')+' km';
const starsHTML=n=>n?`<span class="stars" aria-label="${n} de 5">${[1,2,3,4,5].map(i=>`<i class="${i<=n?'f':''}">★</i>`).join('')}</span>`:'<span class="nostar">Sin nota</span>';
let tt;function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),2600)}

/* ---------- Filtering & sorting ---------- */
function filtered(){
  const q=U.q.trim().toLowerCase();
  const a=D.places.filter(p=>(U.cat==='all'||p.cat===U.cat)&&(U.list==='all'||(p.lists||[]).includes(U.list))&&(U.status==='all'||p.status===U.status)&&(!q||[p.name,p.address,p.city,p.notes].join(' ').toLowerCase().includes(q)));
  if(U.sort==='near'&&me)a.sort((x,y)=>dd(x)-dd(y));
  else if(U.sort==='rating')a.sort((x,y)=>(y.rating||0)-(x.rating||0));
  else if(U.sort==='name')a.sort((x,y)=>x.name.localeCompare(y.name,'es'));
  else a.sort((x,y)=>(y.created||0)-(x.created||0));
  return a;
}

/* ---------- Map (Leaflet + OpenStreetMap tiles) ---------- */
const map=L.map('map',{zoomControl:false}).setView([37.9922,-1.1307],13);
// Standard OpenStreetMap tiles: no API key needed. Dark mode is a CSS filter on .osm-tiles.
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,className:'osm-tiles',attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
// Recompute the map size when the layout changes (rotation, Split View on iPad, etc.)
addEventListener('resize',()=>map.invalidateSize());
addEventListener('load',()=>map.invalidateSize());
const layer=L.layerGroup().addTo(map);let meMk=null;
function renderMap(){
  layer.clearLayers();
  filtered().forEach(p=>{
    if(p.lat==null)return;const c=cat(p.cat);
    L.marker([p.lat,p.lng],{title:p.name,icon:L.divIcon({className:'',html:`<div class="pin${p.status==='been'?' been':''}" style="--c:${esc(c.color)}"><b>${esc((c.name||'?')[0])}</b></div>`,iconSize:[30,34],iconAnchor:[15,34]})}).on('click',()=>openDetail(p.id)).addTo(layer);
  });
}
function fitAll(){const pts=filtered().filter(p=>p.lat!=null).map(p=>[p.lat,p.lng]);if(pts.length)map.fitBounds(pts,{padding:[50,50],maxZoom:15})}
function drawMe(){if(!me)return;if(meMk)meMk.setLatLng([me.lat,me.lng]);else meMk=L.marker([me.lat,me.lng],{interactive:false,icon:L.divIcon({className:'',html:'<div class="me"></div>',iconSize:[18,18],iconAnchor:[9,9]})}).addTo(map)}
function locate(then){
  if(!navigator.geolocation){toast('Este navegador no da la ubicación');return}
  toast('Buscando tu ubicación…');
  navigator.geolocation.getCurrentPosition(pos=>{me={lat:pos.coords.latitude,lng:pos.coords.longitude};drawMe();then&&then()},
    ()=>toast('No he podido obtener tu ubicación. Revisa los permisos.'),{enableHighAccuracy:true,timeout:12000,maximumAge:60000});
}
map.on('click',e=>{if(!picking||!draft)return;draft.lat=+e.latlng.lat.toFixed(6);draft.lng=+e.latlng.lng.toFixed(6);endPick();openForm()});
function startPick(){picking=true;closeSheet();setView('map');$('#pickBar').hidden=false;if(draft.lat!=null)map.setView([draft.lat,draft.lng],17)}
function endPick(){picking=false;$('#pickBar').hidden=true}

/* ---------- Views: chips, list selector, cards ---------- */
function renderChips(){
  const n=id=>D.places.filter(p=>id==='all'||p.cat===id).length;
  $('#chips').innerHTML=[{id:'all',name:'Todo',color:'var(--ink)'},...D.cats].map(c=>`<button class="chip${U.cat===c.id?' on':''}" data-cat="${esc(c.id)}" style="--c:${esc(c.color)}">${c.id==='all'?'':'<i></i>'}${esc(c.name)} <small>${n(c.id)}</small></button>`).join('');
}
function renderListSel(){
  if(U.list!=='all'&&!D.lists.includes(U.list))U.list='all';
  $('#listSel').innerHTML='<option value="all">Todas las listas</option>'+D.lists.map(l=>`<option value="${esc(l)}"${U.list===l?' selected':''}>${esc(l)}</option>`).join('');
}
function renderList(){
  const a=filtered();
  $('#count').textContent=a.length+(a.length===1?' sitio':' sitios');
  $('#cards').innerHTML=a.length?a.map(p=>{const c=cat(p.cat),d=dd(p);return `<li><button class="card" data-id="${esc(p.id)}"><span class="dot" style="--c:${esc(c.color)}"></span><span class="ct"><b>${esc(p.name)}</b><small>${esc(c.name)}${p.city?' · '+esc(p.city):''}${d<Infinity?' · '+fmtD(d):''}</small>${p.notes?`<em>${esc(p.notes)}</em>`:''}</span><span class="rt">${starsHTML(p.rating)}<span class="st ${p.status==='been'?'been':''}">${p.status==='been'?'Ya fui':'Pendiente'}</span></span></button></li>`}).join('')
   :D.places.length?'<li class="empty"><h3>Nada por aquí</h3>Prueba a quitar algún filtro.</li>'
   :'<li class="empty"><h3>Tu primera lista empieza aquí</h3>Toca <b>+</b> para guardar una tienda, un bar o un taller que te hayan recomendado.</li>';
}
function syncControls(){
  $('#q').value=U.q;$('#statusSel').value=U.status;$('#sortSel').value=U.sort;
  document.querySelectorAll('.seg button').forEach(b=>b.classList.toggle('on',b.dataset.view===U.view));
  $('#listView').hidden=U.view!=='list';$('#locBtn').hidden=U.view!=='map';
}
function renderAll(){renderChips();renderListSel();renderMap();renderList();syncControls();saveUI()}
function setView(v){U.view=v;syncControls();saveUI();if(v==='map')setTimeout(()=>map.invalidateSize(),0)}

/* ---------- Bottom sheet & place detail ---------- */
function openSheet(html){const s=$('#sheet');s.innerHTML='<div class="grab"></div>'+html;s.scrollTop=0;s.classList.add('on');$('#back').classList.add('on');armed=null}
function closeSheet(){$('#sheet').classList.remove('on');$('#back').classList.remove('on')}
$('#back').onclick=closeSheet;

function gmapsUrl(p){
  if(p.gmaps)return okUrl(p.gmaps);
  const q=[p.name,p.address,p.city].filter(Boolean).join(', ');
  return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q||(p.lat+','+p.lng));
}
function openDetail(id){
  const p=D.places.find(x=>x.id===id);if(!p)return;const c=cat(p.cat),d=dd(p);
  const web=okUrl(p.web),dir=p.lat!=null?`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`:'';
  openSheet(`
    <span class="badge" style="--c:${esc(c.color)}">${esc(c.name)}</span>
    <h2>${esc(p.name)}</h2>
    <p class="sub">${esc([p.address,p.city].filter(Boolean).join(' · ')||'Sin dirección')}${d<Infinity?' · a '+fmtD(d):''}</p>
    <div class="rate" data-id="${esc(p.id)}">${[1,2,3,4,5].map(i=>`<button data-r="${i}" class="${i<=(p.rating||0)?'f':''}" aria-label="${i} estrellas">★</button>`).join('')}</div>
    <div class="tog">${[['want','Pendiente'],['been','Ya he ido']].map(([v,t])=>`<button data-status="${v}" class="${p.status===v?'on':''}">${t}</button>`).join('')}</div>
    ${p.notes?`<div class="notes">${esc(p.notes)}</div>`:''}
    ${(p.lists||[]).length?`<div class="tags">${p.lists.map(l=>`<span>${esc(l)}</span>`).join('')}</div>`:''}
    <div class="acts">
      <a class="${web?'':'off'}" href="${esc(web||'#')}" target="_blank" rel="noopener">Web</a>
      <a href="${esc(gmapsUrl(p))}" target="_blank" rel="noopener">Google Maps</a>
      <a class="main ${dir?'':'off'}" href="${esc(dir||'#')}" target="_blank" rel="noopener">Cómo llegar</a>
    </div>
    <div class="row"><button class="btn" data-act="edit">Editar</button><button class="btn danger" data-act="del">Borrar</button></div>`);
  const s=$('#sheet');
  s.querySelectorAll('.rate button').forEach(b=>b.onclick=()=>{const r=+b.dataset.r;p.rating=p.rating===r?0:r;save();renderAll();openDetail(id)});
  s.querySelectorAll('.tog button').forEach(b=>b.onclick=()=>{p.status=b.dataset.status;save();renderAll();openDetail(id)});
  s.querySelector('[data-act=edit]').onclick=()=>{draft=JSON.parse(JSON.stringify(p));openForm()};
  const del=s.querySelector('[data-act=del]');
  del.onclick=()=>{if(armed!=='del'){armed='del';del.textContent='Toca otra vez para borrar';return}D.places=D.places.filter(x=>x.id!==id);save();closeSheet();renderAll();toast('Sitio borrado')};
}

/* ---------- Add / edit form ---------- */
function parseGmaps(url){
  // Extracts coordinates (and the place name) from a full Google Maps URL.
  // Short links (maps.app.goo.gl) carry no coordinates and cannot be resolved client-side.
  const out={};let m;
  if(m=url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/))[out.lat,out.lng]=[+m[1],+m[2]];
  else if(m=url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/))[out.lat,out.lng]=[+m[1],+m[2]];
  else if(m=url.match(/[?&](?:q|query|ll|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/))[out.lat,out.lng]=[+m[1],+m[2]];
  if(m=url.match(/\/place\/([^/@?]+)/)){try{out.name=decodeURIComponent(m[1].replace(/\+/g,' '))}catch(e){}}
  return out;
}
function newDraft(){
  const c=map.getCenter();
  return {id:null,name:'',cat:U.cat!=='all'?U.cat:D.cats[0].id,lists:U.list!=='all'?[U.list]:[],rating:0,status:'want',web:'',gmaps:'',notes:'',address:'',city:'',lat:null,lng:null,_c:[c.lat,c.lng]};
}
function openForm(){
  const p=draft,has=p.lat!=null;
  openSheet(`
    <h2>${p.id?'Editar sitio':'Nuevo sitio'}</h2>
    <form id="f" novalidate>
      <label for="f-name">Nombre</label>
      <input id="f-name" data-f="name" value="${esc(p.name)}" placeholder="Ej. La Trastienda Vintage" autocomplete="off">
      <label for="f-cat">Tipo</label>
      <select id="f-cat" data-f="cat">${D.cats.map(c=>`<option value="${esc(c.id)}"${p.cat===c.id?' selected':''}>${esc(c.name)}</option>`).join('')}</select>

      <label>Listas</label>
      <div class="checks">${D.lists.map(l=>`<label><input type="checkbox" data-list="${esc(l)}"${(p.lists||[]).includes(l)?' checked':''}>${esc(l)}</label>`).join('')}</div>
      <div class="row"><input id="f-newlist" placeholder="Nueva lista (ej. Viaje Bruselas)"><button type="button" class="btn" id="f-addlist" style="flex:none">Añadir</button></div>

      <label>Ubicación</label>
      <div class="loc ${has?'ok':''}">${has?esc(p.address||'Ubicación guardada')+(p.city?' · '+esc(p.city):''):'Todavía sin ubicación'}</div>
      <div class="row"><input id="geoQ" type="search" placeholder="Busca el nombre o la dirección" value="${esc(p.name)}"><button type="button" class="btn main" id="geoGo" style="flex:none">Buscar</button></div>
      <ul id="geoRes"></ul>
      <div class="row"><button type="button" class="btn" id="pickMap">Elegir en el mapa</button><button type="button" class="btn" id="useMe">Estoy aquí</button></div>

      <label for="f-gmaps">Enlace de Google Maps</label>
      <input id="f-gmaps" data-f="gmaps" type="url" value="${esc(p.gmaps)}" placeholder="Pega el enlace de la ficha" inputmode="url">
      <p class="hint">Si el enlace trae coordenadas, las uso para colocarlo en el mapa.</p>

      <label for="f-web">Página web o Instagram</label>
      <input id="f-web" data-f="web" type="url" value="${esc(p.web)}" placeholder="https://…" inputmode="url">

      <label>Valoración</label>
      <div class="rate" id="f-rate">${[1,2,3,4,5].map(i=>`<button type="button" data-r="${i}" class="${i<=(p.rating||0)?'f':''}" aria-label="${i} estrellas">★</button>`).join('')}</div>
      <div class="tog" id="f-status">${[['want','Pendiente'],['been','Ya he ido']].map(([v,t])=>`<button type="button" data-status="${v}" class="${p.status===v?'on':''}">${t}</button>`).join('')}</div>

      <label for="f-notes">Notas</label>
      <textarea id="f-notes" data-f="notes" rows="3" placeholder="Quién te lo recomendó, qué pedir, horarios…">${esc(p.notes)}</textarea>

      <div class="row" style="margin-top:20px"><button type="button" class="btn" id="f-cancel">Cancelar</button><button type="submit" class="btn main">Guardar</button></div>
    </form>`);
  const s=$('#sheet');
  s.querySelectorAll('[data-f]').forEach(el=>el.addEventListener('input',()=>{
    draft[el.dataset.f]=el.value;
    if(el.dataset.f==='gmaps'){const g=parseGmaps(el.value);
      if(g.lat!=null){draft.lat=g.lat;draft.lng=g.lng;toast('Ubicación sacada del enlace')}
      if(g.name&&!draft.name){draft.name=g.name}
      if(g.lat!=null||g.name)openForm();
      else if(/goo\.gl|maps\.app/.test(el.value))toast('Los enlaces cortos no traen coordenadas: usa Buscar o Elegir en el mapa');
    }}));
  s.querySelectorAll('[data-list]').forEach(el=>el.onchange=()=>{const l=el.dataset.list;draft.lists=(draft.lists||[]).filter(x=>x!==l);if(el.checked)draft.lists.push(l)});
  $('#f-addlist').onclick=()=>{const v=$('#f-newlist').value.trim();if(!v)return;if(!D.lists.includes(v)){D.lists.push(v);save();renderListSel()}if(!draft.lists.includes(v))draft.lists.push(v);openForm()};
  s.querySelectorAll('#f-rate button').forEach(b=>b.onclick=()=>{const r=+b.dataset.r;draft.rating=draft.rating===r?0:r;s.querySelectorAll('#f-rate button').forEach(x=>x.classList.toggle('f',+x.dataset.r<=draft.rating))});
  s.querySelectorAll('#f-status button').forEach(b=>b.onclick=()=>{draft.status=b.dataset.status;s.querySelectorAll('#f-status button').forEach(x=>x.classList.toggle('on',x===b))});
  $('#geoGo').onclick=geoSearch;
  $('#geoQ').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();geoSearch()}});
  $('#pickMap').onclick=startPick;
  $('#useMe').onclick=()=>locate(()=>{draft.lat=+me.lat.toFixed(6);draft.lng=+me.lng.toFixed(6);openForm()});
  $('#f-cancel').onclick=()=>{closeSheet();draft=null};
  $('#f').onsubmit=e=>{e.preventDefault();saveDraft()};
}
function saveDraft(){
  const p=draft;p.name=(p.name||'').trim();
  if(!p.name){toast('Ponle un nombre');$('#f-name').focus();return}
  delete p._c;
  if(p.id){const i=D.places.findIndex(x=>x.id===p.id);if(i>-1)D.places[i]=p}
  else{p.id=uid();p.created=Date.now();D.places.push(p)}
  save();closeSheet();renderAll();
  if(p.lat!=null&&U.view==='map')map.setView([p.lat,p.lng],Math.max(map.getZoom(),15));
  toast(p.lat!=null?'Guardado':'Guardado sin ubicación: solo saldrá en la lista');
  draft=null;
}

/* Place search: Photon (OSM) biased to the visible map area, with Nominatim as fallback */
async function geoSearch(){
  const q=$('#geoQ').value.trim(),res=$('#geoRes');if(!q)return;
  res.innerHTML='<li class="hint">Buscando…</li>';
  const c=map.getCenter();let items=[];
  try{
    const r=await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${c.lat}&lon=${c.lng}&limit=6`);
    const j=await r.json();
    items=(j.features||[]).map(f=>{const p=f.properties;return{name:p.name||q,lat:f.geometry.coordinates[1],lng:f.geometry.coordinates[0],address:[p.street,p.housenumber].filter(Boolean).join(' '),city:p.city||p.town||p.village||p.county||''}});
  }catch(e){}
  if(!items.length){try{
    const r=await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&addressdetails=1&accept-language=es&q=${encodeURIComponent(q)}`);
    const j=await r.json();
    items=j.map(x=>{const a=x.address||{};return{name:x.name||q,lat:+x.lat,lng:+x.lon,address:[a.road,a.house_number].filter(Boolean).join(' '),city:a.city||a.town||a.village||''}});
  }catch(e){}}
  if(!items.length){res.innerHTML='<li class="hint">Sin resultados. Prueba con la dirección o usa “Elegir en el mapa”.</li>';return}
  res.innerHTML=items.map((it,i)=>`<li><button type="button" data-i="${i}"><b>${esc(it.name)}</b>${esc([it.address,it.city].filter(Boolean).join(', '))}</button></li>`).join('');
  res.querySelectorAll('button').forEach(b=>b.onclick=()=>{const it=items[+b.dataset.i];
    Object.assign(draft,{lat:+it.lat.toFixed(6),lng:+it.lng.toFixed(6),address:it.address,city:it.city});
    if(!draft.name)draft.name=it.name;openForm();toast('Ubicación puesta')});
}

/* ---------- Settings: lists, categories, backup ---------- */
function openSettings(){
  openSheet(`
    <h2>Ajustes</h2>
    <p class="sub">${D.places.length} sitios guardados en este dispositivo.</p>
    <h3>Listas</h3>
    <div id="s-lists">${D.lists.map((l,i)=>`<div class="mng"><input data-li="${i}" value="${esc(l)}" aria-label="Nombre de la lista"><button class="x" data-dl="${i}" aria-label="Borrar lista">×</button></div>`).join('')}</div>
    <div class="row"><input id="s-newl" placeholder="Nueva lista"><button class="btn" id="s-addl" style="flex:none">Añadir</button></div>
    <h3>Tipos de sitio</h3>
    <div>${D.cats.map((c,i)=>`<div class="mng"><input type="color" data-cc="${i}" value="${esc(c.color)}" aria-label="Color"><input data-cn="${i}" value="${esc(c.name)}" aria-label="Nombre del tipo"><button class="x" data-dc="${i}" aria-label="Borrar tipo">×</button></div>`).join('')}</div>
    <div class="row"><input id="s-newc" placeholder="Nuevo tipo (ej. Librerías)"><button class="btn" id="s-addc" style="flex:none">Añadir</button></div>
    <h3>Copia de seguridad</h3>
    <p class="hint" style="margin:0 0 8px">Tus sitios viven en este navegador. Descarga una copia de vez en cuando o para pasarlos a otro dispositivo.</p>
    <div class="row"><button class="btn main" id="s-exp">Descargar copia</button><button class="btn" id="s-imp">Importar copia</button></div>
    <div class="row"><button class="btn" id="s-copy">Copiar como texto</button><button class="btn danger" id="s-wipe">Borrar todo</button></div>`);
  const s=$('#sheet');
  s.querySelectorAll('[data-li]').forEach(el=>el.onchange=()=>{const i=+el.dataset.li,old=D.lists[i],v=el.value.trim();if(!v||D.lists.includes(v)){el.value=old;return}
    D.lists[i]=v;D.places.forEach(p=>p.lists=(p.lists||[]).map(x=>x===old?v:x));if(U.list===old)U.list=v;save();renderAll()});
  s.querySelectorAll('[data-dl]').forEach(b=>b.onclick=()=>{const l=D.lists[+b.dataset.dl];if(armed!=='l'+l){armed='l'+l;b.textContent='?';toast('Toca otra vez para borrar la lista (los sitios se quedan)');return}
    D.lists=D.lists.filter(x=>x!==l);D.places.forEach(p=>p.lists=(p.lists||[]).filter(x=>x!==l));save();renderAll();openSettings()});
  $('#s-addl').onclick=()=>{const v=$('#s-newl').value.trim();if(v&&!D.lists.includes(v)){D.lists.push(v);save();renderAll();openSettings()}};
  s.querySelectorAll('[data-cn]').forEach(el=>el.onchange=()=>{const v=el.value.trim();if(v){D.cats[+el.dataset.cn].name=v;save();renderAll()}});
  s.querySelectorAll('[data-cc]').forEach(el=>el.oninput=()=>{D.cats[+el.dataset.cc].color=el.value;save();renderAll()});
  s.querySelectorAll('[data-dc]').forEach(b=>b.onclick=()=>{if(D.cats.length<2){toast('Necesitas al menos un tipo');return}
    const c=D.cats[+b.dataset.dc];if(armed!=='c'+c.id){armed='c'+c.id;b.textContent='?';toast('Toca otra vez: sus sitios pasarán a otro tipo');return}
    D.cats=D.cats.filter(x=>x.id!==c.id);const to=(D.cats.find(x=>x.id==='otro')||D.cats[0]).id;D.places.forEach(p=>{if(p.cat===c.id)p.cat=to});if(U.cat===c.id)U.cat='all';save();renderAll();openSettings()});
  $('#s-addc').onclick=()=>{const v=$('#s-newc').value.trim();if(!v)return;D.cats.push({id:uid(),name:v,color:'#'+Math.floor(Math.random()*0xffffff).toString(16).padStart(6,'0')});save();renderAll();openSettings()};
  $('#s-exp').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(D,null,2)],{type:'application/json'}));a.download=`mis-sitios-${today()}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};
  $('#s-imp').onclick=()=>$('#impFile').click();
  $('#s-copy').onclick=async()=>{try{await navigator.clipboard.writeText(JSON.stringify(D));toast('Copiado. Pégalo en una nota para guardarlo')}catch(e){toast('No se ha podido copiar')}};
  const w=$('#s-wipe');w.onclick=()=>{if(armed!=='wipe'){armed='wipe';w.textContent='¿Seguro? Toca otra vez';return}D={places:[],lists:['Murcia'],cats:DEF_CATS.map(c=>({...c}))};save();U.cat='all';U.list='all';renderAll();closeSheet();toast('Todo borrado')};
}
$('#impFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const j=JSON.parse(await f.text());if(!Array.isArray(j.places))throw 0;
    const ids=new Map(D.places.map((p,i)=>[p.id,i]));
    j.places.forEach(p=>{if(!p||!p.name)return;if(!p.id)p.id=uid();ids.has(p.id)?D.places[ids.get(p.id)]=p:D.places.push(p)});
    (j.lists||[]).forEach(l=>{if(!D.lists.includes(l))D.lists.push(l)});
    (j.cats||[]).forEach(c=>{if(c&&c.id&&!D.cats.some(x=>x.id===c.id))D.cats.push(c)});
    save();renderAll();fitAll();closeSheet();toast(`Importados ${j.places.length} sitios`);
  }catch(err){toast('Ese archivo no es una copia válida')}
};

/* ---------- Event wiring & boot ---------- */
$('#chips').onclick=e=>{const b=e.target.closest('[data-cat]');if(!b)return;U.cat=b.dataset.cat;renderAll()};
$('#listSel').onchange=e=>{U.list=e.target.value;renderAll();if(U.view==='map')fitAll()};
$('#q').oninput=e=>{U.q=e.target.value;renderMap();renderList();saveUI()};
$('#statusSel').onchange=e=>{U.status=e.target.value;renderAll()};
$('#sortSel').onchange=e=>{U.sort=e.target.value;if(U.sort==='near'&&!me)locate(renderAll);renderAll()};
$('#cards').onclick=e=>{const b=e.target.closest('[data-id]');if(b)openDetail(b.dataset.id)};
document.querySelectorAll('.seg button').forEach(b=>b.onclick=()=>setView(b.dataset.view));
$('#addBtn').onclick=()=>{endPick();draft=newDraft();openForm()};
$('#setBtn').onclick=openSettings;
$('#locBtn').onclick=()=>locate(()=>{map.setView([me.lat,me.lng],15);U.sort='near';renderAll()});
$('#pickCancel').onclick=()=>{endPick();openForm()};
addEventListener('keydown',e=>{if(e.key==='Escape')closeSheet()});

renderAll();fitAll();setView(U.view);
})();
