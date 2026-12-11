'use strict';
document.documentElement.classList.add('js');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const burger=document.querySelector('#burger'),panel=document.querySelector('#menu-panel');
function menu(open,focus=false){if(!burger||!panel)return;burger.setAttribute('aria-expanded',String(open));burger.setAttribute('aria-label',open?'Close menu':'Open menu');panel.classList.toggle('open',open);if(focus)burger.focus();}
if(burger&&panel){burger.addEventListener('click',()=>menu(burger.getAttribute('aria-expanded')!=='true'));panel.addEventListener('click',e=>{if(e.target.closest('a'))menu(false)});document.addEventListener('click',e=>{if(!panel.contains(e.target)&&!burger.contains(e.target))menu(false)});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&burger.getAttribute('aria-expanded')==='true')menu(false,true)});matchMedia('(min-width:1051px)').addEventListener('change',e=>{if(e.matches)menu(false)});}
const year=document.querySelector('#year');if(year)year.textContent=new Date().getFullYear();
function rotor({items,root,prev,next,pause,count,dots,delay,hidden=false}){if(!items.length||!root)return;let index=0,stopped=reduce.matches,hover=false,focused=false,timer;const icon=pause?.querySelector('svg');const set=(n)=>{index=(n+items.length)%items.length;items.forEach((el,i)=>{el.classList.toggle(hidden?'active':'is-active',i===index);if(hidden)el.hidden=i!==index;else el.setAttribute('aria-hidden',String(i!==index));});if(count)count.textContent=String(index+1).padStart(2,'0')+' / '+String(items.length).padStart(2,'0');dots?.querySelectorAll('button').forEach((d,i)=>d.setAttribute('aria-current',String(i===index)));};function refresh(){clearInterval(timer);if(!stopped&&!hover&&!focused&&!document.hidden)timer=setInterval(()=>set(index+1),delay)}function sync(){if(pause){pause.setAttribute('aria-pressed',String(stopped));pause.setAttribute('aria-label',stopped?'Resume automatic rotation':'Pause automatic rotation');if(icon)icon.innerHTML=stopped?'<path d="m8 5 12 7-12 7Z"/>':'<path d="M9 5v14M15 5v14"/>';else pause.textContent=stopped?'▶':'❚❚';}refresh()}
if(dots){items.forEach((_,i)=>{const d=document.createElement('button');d.type='button';d.setAttribute('aria-label',`Show review ${i+1}`);d.addEventListener('click',()=>{set(i);refresh()});dots.append(d)})}prev?.addEventListener('click',()=>{set(index-1);refresh()});next?.addEventListener('click',()=>{set(index+1);refresh()});pause?.addEventListener('click',()=>{stopped=!stopped;sync()});root.addEventListener('mouseenter',()=>{hover=true;refresh()});root.addEventListener('mouseleave',()=>{hover=false;refresh()});root.addEventListener('focusin',()=>{focused=true;refresh()});root.addEventListener('focusout',e=>{if(!root.contains(e.relatedTarget)){focused=false;refresh()}});document.addEventListener('visibilitychange',refresh);reduce.addEventListener('change',e=>{stopped=e.matches;sync()});set(0);sync();}
rotor({items:[...document.querySelectorAll('.hero-frame')],root:document.querySelector('.hero__art'),prev:document.querySelector('[data-hero-prev]'),next:document.querySelector('[data-hero-next]'),pause:document.querySelector('[data-hero-pause]'),count:document.querySelector('.hero-count'),delay:4000,hidden:true});
rotor({items:[...document.querySelectorAll('.review')],root:document.querySelector('.reviews__wrap'),prev:document.querySelector('#review-prev'),next:document.querySelector('#review-next'),pause:document.querySelector('#review-pause'),dots:document.querySelector('#review-dots'),delay:6500});
const dialog=document.querySelector('#lightbox'),img=document.querySelector('#lightbox-img'),caption=document.querySelector('#lightbox-cap');let opener;if(dialog&&img&&caption&&typeof dialog.showModal==='function'){document.querySelectorAll('[data-lightbox]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();opener=a;img.src=a.href;img.alt=a.querySelector('img')?.alt||'';caption.textContent=a.dataset.caption||'';dialog.showModal();}));document.querySelector('#lightbox-close')?.addEventListener('click',()=>dialog.close());dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});dialog.addEventListener('close',()=>opener?.focus());}
// Foil follows pointer on real card faces and custom Waterfront category cards.
for(const el of document.querySelectorAll('.art-card,.game,.tcard,.lp-art .card')){
 el.addEventListener('pointermove',e=>{if(reduce.matches||e.pointerType==='touch')return;const r=el.getBoundingClientRect();el.style.setProperty('--fx',((e.clientX-r.left)/r.width*100).toFixed(1)+'%');el.style.setProperty('--fy',((e.clientY-r.top)/r.height*100).toFixed(1)+'%');el.classList.add('lit');});el.addEventListener('pointerleave',()=>el.classList.remove('lit'));
}
const galleryDeck=document.querySelector('.collector-deck');if(galleryDeck){for(const a of galleryDeck.querySelectorAll('.game')){a.addEventListener('focus',()=>a.scrollIntoView({block:'nearest',inline:'center',behavior:reduce.matches?'instant':'smooth'}))}}
const heroArt=document.querySelector('.hero__art');heroArt?.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();document.querySelector(e.key==='ArrowRight'?'[data-hero-next]':'[data-hero-prev]')?.click()}});

const guideSearch = document.querySelector('#guide-search');
if (guideSearch) {
  const status = document.querySelector('.guide-status');
  const guides = [...document.querySelectorAll('.guide-index li')];
  const normalize = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function filterGuides() {
    const terms = normalize(guideSearch.value).trim().split(/\s+/);
    let matches = 0;
    for (const guide of guides) {
      const title = normalize(guide.querySelector('a').firstChild.textContent);
      guide.hidden = !terms.every(term => title.includes(term));
      if (!guide.hidden) matches++;
    }
    status.textContent = matches ? matches + (matches === 1 ? ' guide' : ' guides') : 'No guides found. Try another title.';
  }
  guideSearch.hidden = false;
  guideSearch.addEventListener('input', filterGuides);
  filterGuides();
}

const story = document.querySelector('.article__content');
if (story) {
  const header = document.querySelector('.site-header');
  function updateReadingProgress() {
    const bounds = story.getBoundingClientRect();
    const distance = Math.max(1, bounds.height + header.offsetHeight - innerHeight);
    const progress = (header.offsetHeight - bounds.top) / distance;
    header.style.setProperty('--read', Math.min(1, Math.max(0, progress)));
  }
  window.addEventListener('scroll', updateReadingProgress, {passive: true});
  window.addEventListener('resize', updateReadingProgress);
  window.addEventListener('load', updateReadingProgress);
  updateReadingProgress();
}

const townMapMedia = window.matchMedia('(max-width: 760px)');
function updateTownMapLink() {
  document.querySelectorAll('.town-map__enlarge').forEach(link => {
    link.href = '/assets/new-bedford-map-' + (townMapMedia.matches ? 'portrait' : 'landscape') + '.webp';
  });
}
updateTownMapLink();
townMapMedia.addEventListener('change', updateTownMapLink);
