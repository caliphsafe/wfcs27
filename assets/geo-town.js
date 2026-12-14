/* Geographic data is supplied by OpenFreeMap's OSM vector tiles; never hand-draw roads. */
(() => {
'use strict';
const SHOP=Object.freeze([-70.9257351,41.6344639]);
const GOOGLE="https://www.google.com/maps/dir/?api=1&destination=41.6344639%2C-70.9257351&destination_place_id=ChIJYe-jAYjj5IkRRiPzkeCkDPk", APPLE="https://maps.apple.com/?daddr=41.6344639,-70.9257351&dirflg=w";
const STYLE='https://tiles.openfreemap.org/styles/liberty';
const boundsWide=[[-70.9285,41.6327],[-70.9213,41.6365]];
const boundsTall=[[-70.9278,41.6325],[-70.9220,41.6369]];
const narrow=matchMedia('(max-width:760px)');
const reduced=matchMedia('(prefers-reduced-motion:reduce)');
const roots=[...document.querySelectorAll('.geo-town')];
if(!roots.length)return;
if(!window.maplibregl){roots.forEach(r=>r.querySelector('.geo-town__status').textContent='Interactive map unavailable. Use live directions.');return;}
const rawPromise=fetch(STYLE,{signal:AbortSignal.timeout?AbortSignal.timeout(12000):undefined}).then(r=>{if(!r.ok)throw Error('Map style unavailable');return r.json();});
const clone=s=>JSON.parse(JSON.stringify(s));
function theme(raw){
 const s=clone(raw);
 for(const l of s.layers){
  const id=l.id.toLowerCase(),src=l['source-layer']||'',p=l.paint||(l.paint={});
  if(l.type==='background')p['background-color']='#d6d9aa';
  if(l.type==='fill'){
   if(src==='water'||id.includes('water')){p['fill-color']='#5194B1';p['fill-outline-color']='#07565D';}
   else if(src==='building'){p['fill-color']='#ae6850';p['fill-outline-color']='#594b47';p['fill-opacity']=1;}
   else if(src==='park'||id.includes('park')||id.includes('grass')||id.includes('wood')){p['fill-color']='#82ad62';p['fill-outline-color']='#416C62';}
   else if(src==='landuse'||src==='landcover'){p['fill-color']=id.includes('parking')?'#b9b4a1':'#d6d9aa';}
  }
  if(l.type==='line'&&src==='transportation'){
   if(p['line-color']!==undefined)p['line-color']=/casing|outline/.test(id)?'#8d8272':/rail/.test(id)?'#76695d':'#f2e4c7';
  }
  if(l.type==='symbol'&&l.layout&&l.layout['text-field']){
   p['text-color']='#0c1a2c';p['text-halo-color']='#fff0d3';p['text-halo-width']=1.4;
  }
 }
 return s;
}
// Original 16-bit tile artwork. Patterns are clipped by the real vector polygons.
function tile(kind){
 const cv=document.createElement('canvas');cv.width=cv.height=32;
 const c=cv.getContext('2d');c.imageSmoothingEnabled=false;
 const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
 if(kind==='roof'){
  rect(0,0,32,32,'#b46c4e');
  for(let y=0;y<32;y+=8){rect(0,y,32,2,'#763d32');rect(0,y+2,32,1,'#e1a67a');for(let x=(y%16?4:0);x<32;x+=8)rect(x,y+3,1,5,'#8e4b38');}
 }else if(kind==='water'){
  rect(0,0,32,32,'#5194b1');rect(3,6,10,2,'#84bbca');rect(6,8,4,1,'#b4d9d9');rect(20,21,9,2,'#3a7e9b');rect(18,23,4,1,'#84bbca');
 }else if(kind==='park'){
  rect(0,0,32,32,'#88ad65');rect(2,5,2,2,'#b1cb79');rect(21,25,3,2,'#6b974f');rect(13,12,2,3,'#749b54');rect(27,5,2,2,'#bdd38b');
 }else{
  rect(0,0,32,32,'#d6d9aa');rect(4,6,2,2,'#c5ca92');rect(23,24,2,1,'#e8e2bd');rect(14,14,1,2,'#c3c995');
 }
 return c.getImageData(0,0,32,32);
}
function decorate(map){
 for(const kind of ['roof','water','park','ground'])map.addImage('wf-'+kind,tile(kind),{pixelRatio:2});
 const layers=map.getStyle().layers||[];
 for(const l of layers){
  if(l.type!=='fill')continue;
  const id=l.id.toLowerCase(),src=l['source-layer']||'';
  const kind=src==='building'?'roof':src==='water'?'water':src==='park'||/park|grass|wood/.test(id)?'park':null;
  if(kind)try{map.setPaintProperty(l.id,'fill-pattern','wf-'+kind);}catch(e){/* keep original geometry and color */}
 }
 // Keep real street widths and all original label locations.
}
function popupNode(){
 const el=document.createElement('div');el.className='geo-town__dialogue';
 el.innerHTML='<strong>WATERFRONT CARD SHOP</strong><span>752 PURCHASE ST</span><img src="/assets/storefront.webp" alt="Actual Waterfront Card Shop storefront"><a href="'+GOOGLE.replaceAll('&','&amp;')+'" target="_blank" rel="noopener">Get directions</a><a href="'+APPLE.replaceAll('&','&amp;')+'" target="_blank" rel="noopener">Open Apple Maps</a>';
 return el;
}
function marker(map,open=false){
 const el=document.createElement('button');el.type='button';el.className='geo-town__pin';el.setAttribute('aria-label','Waterfront Card Shop, 752 Purchase Street. Show directions.');
 el.innerHTML='<svg viewBox="0 0 42 52" aria-hidden="true"><path d="M21 50 5 28V9L12 2H30L37 9V28Z" fill="#F5BE42" stroke="#0C1A2C" stroke-width="3" stroke-linejoin="miter"/><path d="M11 10H31V34H11Z" fill="#FFF0D3" stroke="#0C1A2C" stroke-width="2"/></svg><img src="/assets/logo-96.webp" alt="">';
 const pop=new maplibregl.Popup({offset:52,maxWidth:'220px',closeButton:true,closeOnClick:false,focusAfterOpen:false}).setDOMContent(popupNode());
 const m=new maplibregl.Marker({element:el,anchor:'bottom'}).setLngLat(SHOP).setPopup(pop).addTo(map);
 if(open)m.togglePopup();return m;
}
function mapFor(container,style,cam){
 return new maplibregl.Map({container,style,center:cam?.center||SHOP,zoom:cam?.zoom||16.4,bearing:0,pitch:0,dragRotate:false,touchPitch:false,pitchWithRotate:false,cooperativeGestures:true,attributionControl:true,minZoom:14,maxZoom:20,fadeDuration:reduced.matches?0:180});
}
function fit(map){map.fitBounds(narrow.matches?boundsTall:boundsWide,{padding:22,duration:0,bearing:0,pitch:0,maxZoom:17.5});}
function init(root,raw){
 const map=mapFor(root.querySelector('.geo-town__map'),theme(raw));
 const status=root.querySelector('.geo-town__status');
 let compareMaps=[],comparisonSync=false;
 let initial=true;
 map.on('load',()=>{
  root.classList.add('is-ready');
  fit(map);
  try{decorate(map);}catch(e){console.warn('Map textures unavailable',e);}
  marker(map,true);
  map.addControl(new maplibregl.ScaleControl({unit:'imperial',maxWidth:100}),'bottom-left');
 });
 map.on('error',()=>{if(!root.classList.contains('is-ready'))status.textContent='Map data unavailable. Use live directions.';});
 setTimeout(()=>{if(!root.classList.contains('is-ready'))status.textContent='Map is taking longer than expected. Live directions are available.';},10000);
 map.on('dragstart',()=>initial=false);map.on('zoomstart',e=>{if(e.originalEvent)initial=false;});
 narrow.addEventListener('change',()=>{map.resize();if(initial)fit(map);compareMaps.forEach(m=>m.resize());});
 const observer=new ResizeObserver(()=>{map.resize();compareMaps.forEach(m=>m.resize());});observer.observe(root);
 function closeCompare(){
  compareMaps.forEach(m=>m.remove());compareMaps=[];root.querySelector('.geo-town__comparison').hidden=true;root.querySelector('[data-geo=compare]').setAttribute('aria-pressed','false');
 }
 function compare(){
  if(compareMaps.length){closeCompare();return;}
  const pane=root.querySelector('.geo-town__comparison');pane.hidden=false;
  const cam={center:map.getCenter(),zoom:map.getZoom()};
  const a=mapFor(pane.querySelector('[data-reference]'),clone(raw),cam);
  const b=mapFor(pane.querySelector('[data-styled]'),theme(raw),cam);
  compareMaps=[a,b];marker(a);marker(b);b.on('load',()=>{try{decorate(b);}catch(e){}});
  for(const [src,dst] of [[a,b],[b,a]])src.on('move',()=>{if(comparisonSync)return;comparisonSync=true;dst.jumpTo({center:src.getCenter(),zoom:src.getZoom(),bearing:0,pitch:0});comparisonSync=false;});
  root.querySelector('[data-geo=compare]').setAttribute('aria-pressed','true');
  pane.scrollIntoView({block:'nearest',behavior:reduced.matches?'instant':'smooth'});
 }
 const expand=root.querySelector('[data-geo=expand]');
 function enlarge(on){root.classList.toggle('is-expanded',on);document.body.classList.toggle('geo-town-expanded',on);expand.setAttribute('aria-pressed',String(on));expand.textContent=on?'Close map':'Enlarge';requestAnimationFrame(()=>{map.resize();compareMaps.forEach(m=>m.resize());});}
 root.querySelector('.geo-town__tools').addEventListener('click',e=>{
  const action=e.target.closest('button')?.dataset.geo;
  if(!action)return;
  if(!root.classList.contains('is-ready')&&action!=='expand')return;
  if(action==='in'){initial=false;map.zoomIn({duration:reduced.matches?0:180});}
  if(action==='out'){initial=false;map.zoomOut({duration:reduced.matches?0:180});}
  if(action==='reset'){initial=false;map.easeTo({center:SHOP,zoom:Math.max(map.getZoom(),16.8),duration:reduced.matches?0:350});}
  if(action==='compare'&&root.classList.contains('is-ready'))compare();
  if(action==='expand')enlarge(!root.classList.contains('is-expanded'));
 });
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&root.classList.contains('is-expanded')){enlarge(false);expand.focus();}});
 map.on('click',e=>{
  const feature=map.queryRenderedFeatures(e.point).find(f=>f.sourceLayer==='poi'&&(f.properties?.name||f.properties?.['name:en']));
  if(!feature)return;
  const node=document.createElement('div');node.className='geo-town__dialogue';const label=document.createElement('strong');label.textContent=feature.properties['name:en']||feature.properties.name;node.append(label);
  new maplibregl.Popup({closeButton:true}).setLngLat(e.lngLat).setDOMContent(node).addTo(map);
 });
}
rawPromise.then(raw=>roots.forEach(root=>{try{init(root,raw);}catch(e){root.querySelector('.geo-town__status').textContent='Interactive map unavailable. Use live directions.';}})).catch(()=>roots.forEach(r=>r.querySelector('.geo-town__status').textContent='Map data unavailable. Use live directions.'));
})();
