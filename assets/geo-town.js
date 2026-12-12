/* Geographic data is supplied by OpenFreeMap's OSM vector tiles; never hand-draw roads. */
(() => {
'use strict';
const SHOP=Object.freeze([-70.9257351,41.6344639]);
const GOOGLE="https://www.google.com/maps/dir/?api=1&destination=41.6344639%2C-70.9257351&destination_place_id=ChIJYe-jAYjj5IkRRiPzkeCkDPk", APPLE="https://maps.apple.com/?daddr=41.6344639,-70.9257351&dirflg=w";
const STYLE='https://tiles.openfreemap.org/styles/liberty';
const boundsWide=[[-70.9297,41.6318],[-70.9198,41.6379]];
const boundsTall=[[-70.9289,41.6317],[-70.9206,41.6383]];
const narrow=matchMedia('(max-width:760px)');
const reduced=matchMedia('(prefers-reduced-motion:reduce)');
const roots=[...document.querySelectorAll('.geo-town')];
if(!roots.length)return;
if(!window.maplibregl){roots.forEach(r=>r.querySelector('.geo-town__status').textContent='Interactive map unavailable. Use live directions.');return;}
const rawPromise=fetch(STYLE).then(r=>{if(!r.ok)throw Error('Map style unavailable');return r.json();});
const clone=s=>JSON.parse(JSON.stringify(s));
function theme(raw){
 const s=clone(raw);
 for(const l of s.layers){
  const id=l.id.toLowerCase(),src=l['source-layer']||'',p=l.paint||(l.paint={});
  if(l.type==='background')p['background-color']='#d8cda4';
  if(l.type==='fill'){
   if(src==='water'||id.includes('water')){p['fill-color']='#5194B1';p['fill-outline-color']='#07565D';}
   else if(src==='building'){p['fill-color']=['match',['%', ['to-number',['id'],0], 5],0,'#b26b55',1,'#a83b33',2,'#ce9a72',3,'#8b7770','#bf8165'];p['fill-outline-color']='#594b47';p['fill-opacity']=1;}
   else if(src==='park'||id.includes('park')||id.includes('grass')||id.includes('wood')){p['fill-color']='#82aa78';p['fill-outline-color']='#416C62';}
   else if(src==='landuse'||src==='landcover'){p['fill-color']=id.includes('parking')?'#b9b4a1':'#e2d6ac';}
  }
  if(l.type==='line'&&src==='transportation'){
   if(p['line-color']!==undefined)p['line-color']=/casing|outline/.test(id)?'#897d69':/rail/.test(id)?'#76695d':'#fff0d3';
  }
  if(l.type==='symbol'&&l.layout&&l.layout['text-field']){
   p['text-color']='#0c1a2c';p['text-halo-color']='#fff0d3';p['text-halo-width']=1.4;
  }
 }
 return s;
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
 map.on('load',()=>{fit(map);marker(map,true);map.addControl(new maplibregl.ScaleControl({unit:'imperial',maxWidth:100}),'bottom-left');root.classList.add('is-ready');});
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
  compareMaps=[a,b];marker(a);marker(b);
  for(const [src,dst] of [[a,b],[b,a]])src.on('move',()=>{if(comparisonSync)return;comparisonSync=true;dst.jumpTo({center:src.getCenter(),zoom:src.getZoom(),bearing:0,pitch:0});comparisonSync=false;});
  root.querySelector('[data-geo=compare]').setAttribute('aria-pressed','true');
  pane.scrollIntoView({block:'nearest',behavior:reduced.matches?'instant':'smooth'});
 }
 const expand=root.querySelector('[data-geo=expand]');
 function enlarge(on){root.classList.toggle('is-expanded',on);document.body.classList.toggle('geo-town-expanded',on);expand.setAttribute('aria-pressed',String(on));expand.textContent=on?'Close map':'Enlarge';requestAnimationFrame(()=>{map.resize();compareMaps.forEach(m=>m.resize());});}
 root.querySelector('.geo-town__tools').addEventListener('click',e=>{
  const action=e.target.closest('button')?.dataset.geo;
  if(!action)return;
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
