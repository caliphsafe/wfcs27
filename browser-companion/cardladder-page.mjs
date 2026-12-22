// Runs only in the official Card Ladder page. Reads visible controls and rendered sale records.
// No credentials, cookies, private endpoints, or site verification controls are accessed.
export async function readCardLadder({cert,grader}){
 const failure=(code,message)=>({ok:false,code,message});
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const normalize=s=>String(s||'').replace(/\s+/g,' ').trim();
 const visible=e=>e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[hidden],[aria-hidden="true"]');
 const nodes=(sel,root=document)=>[...root.querySelectorAll(sel)].filter(visible);
 const txt=e=>normalize(e?.innerText||e?.textContent);
 const label=e=>normalize([e.getAttribute('aria-label'),e.getAttribute('title'),e.getAttribute('placeholder'),e.getAttribute('name'),...Array.from(e.labels||[],x=>txt(x)),txt(e)].filter(Boolean).join(' '));
 const controls=(root=document)=>nodes('button,[role="button"],[role="option"],[role="radio"],[role="combobox"],label,a',root);
 const unique=a=>{const clean=a.filter(e=>!a.some(other=>other!==e&&e.contains(other)));return clean.length===1?clean[0]:null};
 const gate=()=>{
  if(/\/login|\/sign-in|\/signin|\/auth\//i.test(location.pathname)||nodes('input[type="password"]').length)return failure('login_required','Sign in to Card Ladder on its own tab, then return here and retry.');
  if(/verify you are human|checking your browser|access denied|captcha|unusual traffic|security verification/i.test(txt(document.body).slice(0,1500))||nodes('iframe[src*="captcha"],iframe[title*="challenge" i]').length)return failure('verification_required','Card Ladder requires verification. Complete it on its own tab and retry.');
  return null;
 };
 async function waitFor(fn,ms=12000){const until=Date.now()+ms;while(Date.now()<until){const blocked=gate();if(blocked)throw blocked;const v=fn();if(v)return v;await sleep(250)}return null}
 const isInput=e=>!['hidden','password','checkbox','radio','submit'].includes(e.type);
 const certInput=()=>{
  const named=unique(nodes('input').filter(e=>isInput(e)&&/cert(?:ification|ificate)?(?:\s|_|-)*(?:number|no|#|id)?/i.test(label(e))));
  if(named)return named;
  const heading=unique(nodes('h1,h2,h3,h4,[role="heading"],div,span').filter(e=>/^search sales by cert #$/i.test(txt(e))));
  if(!heading)return null;
  let dialog=heading.closest('[role="dialog"],dialog,form')||heading.parentElement;
  for(let i=0;dialog&&i<5;i++,dialog=dialog.parentElement){
   const inputs=nodes('input',dialog).filter(e=>isInput(e)&&!/^search(?: listing titles)?$/i.test(e.placeholder||''));
   if(inputs.length===1&&nodes('button,[role="button"]',dialog).some(e=>/^submit$/i.test(txt(e))))return inputs[0];
  }
  return null;
 };
 // Card Ladder's Sales History search has a small, icon-only # control inside
 // the "Search listing titles" field. Its SVG is often marked aria-hidden.
 const iconWords=e=>[e,...e.querySelectorAll('svg,use,svg title,i,span')].slice(0,20).map(n=>[n.getAttribute('aria-label'),n.getAttribute('title'),n.getAttribute('data-tooltip'),n.getAttribute('data-testid'),n.getAttribute('data-icon'),n.getAttribute('class'),n.getAttribute('href'),n.getAttribute('xlink:href'),n.tagName.toLowerCase()==='title'?txt(n):''].filter(Boolean).join(' ')).join(' ');
 const hashIcon=e=>/(?:^|[\s_:-])(?:hash(?:tag)?|number-sign|numbericon|tagicon|cert(?:ification)?-?(?:search|number|icon)?)(?:$|[\s_:-])/i.test(iconWords(e))||
  [...e.querySelectorAll('svg')].some(svg=>{
   const lines=[...svg.querySelectorAll('line')].map(l=>({dx:Math.abs(Number(l.getAttribute('x2'))-Number(l.getAttribute('x1'))),dy:Math.abs(Number(l.getAttribute('y2'))-Number(l.getAttribute('y1')))}));
   return lines.length===4&&lines.filter(l=>l.dx>l.dy*3).length===2&&lines.filter(l=>l.dy>l.dx*2).length===2;
  });
 const searchField=()=>unique(nodes('input').filter(e=>isInput(e)&&/^search listing titles$/i.test(normalize(e.getAttribute('placeholder')||e.getAttribute('aria-label')||''))));
 const clickTarget=e=>e.closest('button,[role="button"],[tabindex]:not([tabindex="-1"]),[onclick],a,[aria-haspopup]')||e;
 const click=e=>{if(typeof e.click==='function')e.click();else e.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window}))};
 function certTrigger(){
  const explicit=unique(controls().filter(e=>/^(?:#|search by cert(?:ification)?(?: number| #)?|cert(?:ification)?(?: number| #)? search|search certificate(?: number)?)$/i.test(txt(e)||label(e))||/search by cert|cert(?:ification)? number search/i.test(e.getAttribute('aria-label')||e.getAttribute('title')||'')));
  if(explicit)return explicit;
  // Verified in the signed-in site by inspecting the actual # element:
  // <i class="icon material-icons icon">tag</i>. Its inner text is the
  // Material Icons ligature name, not the displayed # glyph.
  const icons=[...document.querySelectorAll('i.material-icons,i.material-icons-outlined,span.material-icons,span.material-icons-outlined')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&normalize(e.textContent)==='tag'&&!e.closest('[hidden],[aria-disabled="true"],button:disabled'));
  const field=searchField();
  if(icons.length===1)return icons[0];
  if(icons.length>1&&field){
   const f=field.getBoundingClientRect();
   const near=unique(icons.filter(e=>{const r=e.getBoundingClientRect(),cx=(r.left+r.right)/2,cy=(r.top+r.bottom)/2;return Math.abs(cy-(f.top+f.bottom)/2)<=24&&cx>=f.right-80&&cx<=f.right+60}));
   if(near)return near;
  }
  if(!field)return null;
  const f=field.getBoundingClientRect();
  // Examine nearby small controls, including non-button SVGs, but only around
  // the right edge of the exact Sales History field. The separate filter icon
  // is outside this field and is never an unlabeled fallback target.
  let wrapper=field.parentElement;
  for(let i=0;wrapper&&i<5;i++,wrapper=wrapper.parentElement){
   const w=wrapper.getBoundingClientRect();
   if(w.width>f.width+85||w.height>Math.max(96,f.height+35))break;
   const candidates=[...new Set([...wrapper.querySelectorAll('button,[role="button"],[tabindex]:not([tabindex="-1"]),[onclick],a,[aria-haspopup],svg,i,[title]')].filter(e=>e!==field&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(clickTarget))].filter(e=>{
    if(e===field||e.contains(field)||e.disabled)return false;
    const r=e.getBoundingClientRect(),cx=(r.left+r.right)/2,cy=(r.top+r.bottom)/2;
    return r.width>=8&&r.width<=70&&r.height>=8&&r.height<=70&&Math.abs(cy-(f.top+f.bottom)/2)<=24&&cx>=f.right-64&&cx<=f.right+48;
   });
   const hash=unique(candidates.filter(e=>txt(e)==='#'||hashIcon(e)||/cert(?:ification)?(?: number| #)?/i.test(label(e))));
   if(hash)return hash;
   // The official UI places the # inside the listing-title input's border.
   // Only use geometry when the candidate is unique and inside that small
   // wrapper, not the adjacent filters button. Its modal must still verify.
   const end=unique(candidates.filter(e=>{const r=e.getBoundingClientRect(),cx=(r.left+r.right)/2;return cx>=w.right-36&&cx<=w.right-3&&w.width>=f.width&&w.width<=f.width+65&&!/filter|search|clear|close|reset|settings|sliders/i.test(label(e)+' '+iconWords(e))}));
   if(end&&w.width>=100)return end;
  }
  return null;
 }
 const isMaterialCheckbox=e=>!!e&&e.matches('i.material-icons,span.material-icons,i.material-icons-outlined,span.material-icons-outlined')&&/^(?:check_box|check_box_outline_blank)$/.test(normalize(e.textContent));
 const selectState=e=>{
  if(!e)return false;
  // A Material Icons checkbox exposes its state through the ligature
  // itself. Never infer checked/unchecked from the neighboring label.
  if(isMaterialCheckbox(e))return normalize(e.textContent)==='check_box';
  return !!(e.checked||e.control?.checked||e.getAttribute('aria-checked')==='true'||e.getAttribute('aria-selected')==='true'||e.getAttribute('aria-pressed')==='true'||/^(checked|on|active|selected)$/.test(e.getAttribute('data-state')||'')||/\b(selected|active|checked)\b/.test(String(e.className))||e.querySelector('input:checked,[aria-checked="true"]'));
 };
 const selectNative=(s,o)=>{s.value=o.value;s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));return s.value===o.value};
 const gradeCompany=s=>new RegExp('^(?:'+(grader==='BGS'?'BGS|BECKETT(?: GRADING SERVICES)?':grader)+')$','i').test(normalize(s));
 const setInput=(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))};
 const sameGrade=e=>/^(?:same grade(?:\s+only)?|show sales from this grade only)$/i.test(txt(e)||label(e));
 function materialGradeCheckbox(root){
  // Actual authenticated UI markup: <i class="icon material-icons icon
  // active">check_box</i>. Find that glyph FIRST, before any label, even
  // if the label is only a text node or the form is nested in the dialog.
  let scope=root;
  for(let i=0;scope&&scope!==document.body&&i<7;i++,scope=scope.parentElement){
   const t=txt(scope);
   if(t.length>700)break;
   if(!/show sales from this grade only/i.test(t))continue;
   const icons=[...scope.querySelectorAll('i.material-icons,span.material-icons,i.material-icons-outlined,span.material-icons-outlined')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&isMaterialCheckbox(e));
   if(icons.length===1)return icons[0];
  }
  return null;
 }
 function sameGradeControl(root=document){
  const actual=materialGradeCheckbox(root);
  if(actual)return actual;
  const standard=unique(nodes('label,input[type="checkbox"],[role="checkbox"],button,[role="button"],[role="radio"]',root).filter(sameGrade));
  return standard||null;
 }
 function matchingRoot(input){
  const dialog=input.closest('[role="dialog"],dialog,form');
  if(dialog)return dialog;
  let e=input.parentElement;
  for(let i=0;e&&i<7;i++,e=e.parentElement){
   if(nodes('button,[role="button"]',e).some(x=>/^submit$/i.test(txt(x)))&&/grader/i.test(txt(e)))return e;
  }
  return null;
 }
 // The actual cert search result is a profile + grade + grader filter
 // summary. It does not include the original certification number.
 function explicitRouteFilters(){
  try{
   // This is the user-visible address after Card Ladder applies its UI
   // search filters, not a private endpoint or a guessed query.
   const raw=new URL(location.href).searchParams.get('filters')||'';
   const filters=new Map();
   for(const segment of raw.split('|')){
    const m=segment.match(/^\s*(grade|grader|profileId)\s*:\s*(.+?)\s*$/i);
    if(!m)continue;const k=m[1].toLowerCase();
    if(filters.has(k))return null;filters.set(k,m[2]);
   }
   const grade=filters.get('grade'),company=String(filters.get('grader')||'').toUpperCase();
   if(!/^(?:10|[1-9](?:\.5)?)$/.test(grade||'')||!['PSA','CGC','BGS','SGC','BECKETT'].includes(company)||!filters.get('profileid'))return null;
   return {grade,grader:company==='BECKETT'?'BGS':company};
  }catch{return null}
 }
 function profileSummary(){
  const route=explicitRouteFilters();
  const matches=nodes('div,p,span,a,[role="heading"],h1,h2,h3').filter(e=>e.textContent.length<=400).map(e=>({e,t:txt(e)})).filter(({t})=>t.length<=360&&/Profile:\s*\S/i.test(t)&&!/(CL Value|Date Sold|Fixed Price|Best Offer|Auction)/i.test(t));
  const fields=matches.map(({e,t})=>{
   const g=t.match(/(?:^|\s|[,;|])Grade:\s*(10|[1-9](?:\.5)?)(?![\d.])/i);
   const c=t.match(/(?:^|\s|[,;|])Grader:\s*(PSA|CGC|BGS|SGC|Beckett)\b/i);
   const uiCompany=c?(c[1].toUpperCase()==='BECKETT'?'BGS':c[1].toUpperCase()):null;
   return {e,t,g,uiCompany};
  });
  // A visible filter must never contradict the explicit URL filters.
  if(route&&fields.some(({g,uiCompany})=>(g&&g[1]!==route.grade)||(uiCompany&&uiCompany!==route.grader)))return null;
  const results=fields.map(({e,t,g,uiCompany})=>{
   const grade=g?.[1]||route?.grade,company=uiCompany||route?.grader;
   if(!grade||!company)return null;
   const title=t.match(/Profile:\s*(.+)$/i)?.[1].split(/(?:\s*[,;|]\s*|\s+)Grade(?:r)?:\s*/i)[0].replace(/\s*\(Pop\s*[\d,]+\).*$/i,'').replace(/\s*[×✕]$/,'').trim()||'';
   return title.length>5&&title.length<=220?{e,grade,grader:company,title}:null;
  }).filter(Boolean);
  const minimal=results.filter(x=>!results.some(y=>x!==y&&x.e&&y.e&&x.e!==y.e&&x.e.contains(y.e)));
  const distinct=[...new Map(minimal.map(({grade,grader,title})=>[JSON.stringify({grade,grader,title}),{grade,grader,title}])).values()];
  return distinct.length===1?distinct[0]:null;
 }
 try{
  if(gate())return gate();
  let input=certInput();
  if(!input){
   const trigger=await waitFor(certTrigger,18000);
   if(!trigger)return failure('cert_control','The Card Ladder # icon beside Search listing titles could not be verified. No prices were read.');
   click(trigger);
   input=await waitFor(certInput);
  }
  if(!input)return failure('cert_input','The certificate number input could not be verified.');
  const root=matchingRoot(input);
  if(!root)return failure('cert_dialog','The Card Ladder certificate search dialog could not be verified.');
  let chosen=false;
  for(const s of nodes('select',root)){
   const o=[...s.options].find(o=>gradeCompany(o.textContent));
   if(o){chosen=selectNative(s,o);break}
  }
  if(!chosen){
   const graderName=e=>/^(?:PSA|CGC|BGS|SGC|BECKETT(?: GRADING SERVICES)?)$/i.test(txt(e)||e.value||'');
   const dropdown=()=>{
    const formal=unique(controls(root).filter(e=>e.getAttribute('role')==='combobox'));
    if(formal)return formal;
    const current=unique(nodes('button,[role="button"],div,span',root).filter(graderName));
    if(current)return current;
    return unique(controls(root).filter(e=>/^(grader|grading company|select grader|select grading company)$/i.test(txt(e))));
   };
   let open=dropdown();
   if(open){
    const selected=()=>{const e=dropdown();return e&&gradeCompany(txt(e)||e.value||'')};
    if(selected())chosen=true;
    else{
     click(open);
     const option=await waitFor(()=>unique(nodes('[role="option"],[role="menuitem"],li,button,[role="button"],div,span').filter(e=>e!==open&&gradeCompany(txt(e)||label(e))&&(!root.contains(e)||e.getAttribute('role')==='option'||e.getAttribute('role')==='menuitem'||getComputedStyle(e).cursor==='pointer'||e.closest('[role="listbox"],[class*="option" i],[class*="menu" i],[class*="dropdown" i]')))),5000);
     if(option){click(option);chosen=!!await waitFor(selected,3000)}
    }
   }
  }
  if(!chosen)return failure('grader_control','The requested grading company could not be confirmed.');
  setInput(input,cert);
  // Give Vue's input/checkbox state a moment to settle after setting cert.
  await sleep(300);
  let exact=false;
  for(const s of nodes('select',root)){
   const o=[...s.options].find(o=>/^same grade(?: only)?$/i.test(normalize(o.textContent)));
   if(o){exact=selectNative(s,o);break}
  }
  const material=materialGradeCheckbox(root);
  if(material){
   // NEVER click a checked box. If it is off, click the exact glyph once
   // and require its visible text to change from blank to check_box.
   if(!selectState(material))click(material);
   exact=!!await waitFor(()=>selectState(materialGradeCheckbox(root)),3500);
   if(!exact)return failure('same_grade_control','Card Ladder\'s grade-only checkbox could not be enabled. No search was submitted.');
  }else if(!exact){
   const control=sameGradeControl(root);
   if(control){if(!selectState(control))click(control);exact=!!await waitFor(()=>selectState(sameGradeControl(root)),3000)}
  }
  const submit=await waitFor(()=>unique(controls(root).filter(e=>!e.disabled&&e.getAttribute('aria-disabled')!=='true'&&/^(search|search cert(?:ification)?(?: number)?|lookup|look up|find card|go|submit)$/i.test(txt(e)||label(e)))),5000);
  if(!submit)return failure('submit_control','The certificate-search submit control could not be identified or enabled.');
  if(input.value.trim()!==cert)return failure('cert_input','The certificate value did not match the requested number.');
  if(material){
   const recheck=materialGradeCheckbox(root);
   if(!recheck||!selectState(recheck))return failure('same_grade_control','Card Ladder grade-only checkbox changed before submission. No mixed-grade search was submitted.');
   exact=true;
  }
  const previousProfile=profileSummary(),previousUrl=location.href;
  click(submit);
  await sleep(1100);
  // The checkbox is removed as soon as the cert-search dialog closes.
  // Do not try to locate or click it on the result page. The current
  // Card Ladder UI proves the restriction with its Grade, Grader and
  // Profile filter summary, which is stronger than an icon's CSS state.
  // Require a new profile produced by this certificate submission, not
  // a stale query. Old layouts without that summary still need the
  // checkbox to have been verified in the dialog.
  const confirmedProfile=await waitFor(()=>{
   if(visible(root)&&certInput())return null;
   const p=profileSummary();
   if(p&&p.grader===grader&&(location.href!==previousUrl||JSON.stringify(p)!==JSON.stringify(previousProfile)))return p;
   // Keep support for older Card Ladder layouts that explicitly expose
   // the original certificate and matching grade instead of a filter chip.
   const heading=nodes('h1,h2,h3,[role="heading"]').map(txt).find(t=>new RegExp('(?:cert(?:ification)?(?: number)?|#)\\s*[:#]?\\s*'+cert.replace(/[-]/g,'\\-')+'\\b','i').test(t));
   return heading?{legacy:true}:null;
  },28000);
  if(!confirmedProfile)return failure('cert_match','Card Ladder did not display a new certificate-derived profile with an explicit Grade and the requested Grader. No prices were imported.');
  if(confirmedProfile.legacy&&!exact)return failure('same_grade','Card Ladder did not display an exact-grade filter or confirm its grade-only checkbox. No prices were imported.');

  // Card Ladder can abbreviate large displayed prices (e.g. $917.39k).
  // Expand K/M into dollars, preserving the displayed precision. Never
  // silently treat an abbreviated price as the unscaled decimal amount.
  const displayedMoney=(digits,unit)=>{
   const multiplier=({k:1000,m:1000000})[String(unit||'').toLowerCase()]||1;
   const amount=Math.round(Number(digits.replace(/,/g,''))*multiplier*100)/100;
   return Number.isFinite(amount)&&amount>0&&amount<1e9?amount:null;
  };
  const money=s=>{
   const m=String(s).match(/(?:US\s*)?\$\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,6})?)(?:\s*([km]))?(?![\d.,a-z])/i);
   return m?displayedMoney(m[1],m[2]):null;
  };
  const date=s=>{const m=String(s).match(/\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{4}\b/i);if(!m)return null;const d=new Date(m[0]);return isNaN(d)?null:d.toISOString().slice(0,10)};
  const gradeMatch=s=>normalize(s).match(new RegExp('\\b'+(grader==='BGS'?'(?:BGS|Beckett)':grader)+'\\s*(?:[A-Z -]{0,25}\\s)?(10|[1-9](?:\\.5)?)\\b','i'));
  const collect=()=>{
   const body=txt(document.body);
   if(/no (?:matching )?(?:sales|results|cards) found|no results/i.test(body))return {empty:true};
   // Use visible sale rows only, with individually rendered prices, dates, and grades.
   const standard=nodes('tr,[role="row"],article,[data-testid*="sale" i],[class*="sale-card" i],[class*="sale-row" i],[class*="sales-card" i],[class*="sale-item" i]');
   const labeled=nodes('div,a,li').filter(e=>{const t=txt(e);return t.length<700&&/\bDate Sold\b/i.test(t)&&/\bPrice\b/i.test(t)&&/\b(?:Fixed Price|Best Offer|Auction)\b/i.test(t)});
   const rows=[...new Set([...standard,...labeled])].sort((a,b)=>a===b?0:a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1);
   const candidates=rows.map(e=>({e,t:txt(e)})).filter(({t})=>t.length<700&&t.length>15&&date(t)&&money(t)>0&&gradeMatch(t)&&!/(asking price|listed for|active listing|buy now)/i.test(t)&&((t.match(/\$/g)||[]).length===1));
   return candidates.filter(x=>!candidates.some(y=>x!==y&&x.e.contains(y.e)));
  };
  const found=await waitFor(()=>{const a=collect();return a.empty||a.length?a:null},18000);
  if(found?.empty)return failure('not_found','No matching Card Ladder sale records were returned.');
  if(!found?.length)return failure('sale_rows','Card Ladder returned no individually verifiable dated sale rows. No prices were imported.');
  // New Card Ladder layout confirms cert-derived Grade / Grader / Profile.
  // Old layouts must still show the requested cert and card heading.
  let grade,title;
  if(!confirmedProfile.legacy){grade=grader+' '+confirmedProfile.grade;title=confirmedProfile.title;}
  else{
   const context=nodes('h1,h2,h3,[role="heading"],[class*="cert-result" i],[class*="card-title" i],[class*="card-name" i],[class*="card-detail" i],[class*="search-summary" i]').filter(e=>!found.some(r=>r.e.contains(e))).map(txt).filter(Boolean);
   const gradeContext=context.find(t=>gradeMatch(t));
   const gm=gradeMatch(gradeContext);
   if(!gm)return failure('grade_match','The matched card grade could not be verified.');
   grade=grader+' '+gm[1];
   title=context.find(t=>t.length>10&&t.length<220&&gradeMatch(t)&&!/^sales history|^search|^cert/i.test(t));
   if(!title)title=context.find(t=>t.length>12&&t.length<180&&/\b(?:19|20)\d{2}\b/.test(t)&&!date(t));
   if(!title)return failure('card_match','The matched card title could not be verified.');
  }
  // The UI must show exact-grade records and newest-first ordering. Never substitute other grades.
  const comps=[];const seen=new Set();
  for(const {e,t} of found){
   if(gradeMatch(t)?.[1]!==grade.slice(grader.length+1))return failure('mixed_grade','Card Ladder displayed a different grade among the sales.');
   const price=money(t),d=date(t);
   const link=nodes('a[href]',e).map(a=>a.href).find(h=>{try{return new URL(h).origin==='https://app.cardladder.com'&&!/\/sales-history\/?$/.test(new URL(h).pathname)}catch{return false}})||null;
   const key=link||d+'|'+price+'|'+t;
   if(seen.has(key))continue;seen.add(key);
   comps.push({price,date:d,grade,platform:'Recorded sale',url:link});
  }
  if(comps.some((c,i)=>i>0&&c.date>comps[i-1].date))return failure('sale_order','The visible sales were not newest first. No prices were imported.');
  // Card Ladder's CL Value wordmark is an inline SVG image, not DOM
  // text. The actual inspected logo has this unique viewBox and path
  // signature. Resolve only the single displayed amount in its compact
  // value container, never an adjacent sale price or inferred estimate.
  const isValueLogo=e=>{
   if(!visible(e))return false;
   const alt=normalize(e.getAttribute('alt')||e.getAttribute('aria-label')||'');
   if(/^(?:cl|card ladder) value$/i.test(alt))return true;
   const src=e.getAttribute('src')||'';if(!/^data:image\/svg\+xml[,;]/i.test(src))return false;
   try{
    const svg=src.includes(';base64,')?atob(src.split(',')[1]):decodeURIComponent(src.slice(src.indexOf(',')+1));
    return /viewBox=['"]0 0 80\.388 13\.467['"]/.test(svg)&&svg.includes('M12.978-12.636,8.5')&&svg.includes('M6.607,13.147');
   }catch{return false}
  };
  function withoutIcons(e){
   // Ignore the Material Icons "help"/"info" ligatures adjoining the
   // displayed currency; they are decoration, not part of the amount.
   const w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);
   const pieces=[];let n;
   while(n=w.nextNode()){
    const p=n.parentElement;
    if(!p||!visible(p)||p.closest('svg,i.material-icons,span.material-icons,[role="tooltip"],[aria-hidden="true"]'))continue;
    pieces.push(n.textContent);
   }
   return normalize(pieces.join(' '));
  }
  const exactValue=t=>{
   const m=t.match(/^(?:(?:card ladder value|cl value)\s*:?\s*)?(?:US\s*)?\$\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,6})?)\s*([km])?\s*\??$/i);
   return m?displayedMoney(m[1],m[2]):null;
  };
  function cardLadderValue(){
   const values=[];
   // Conventional layouts with an explicit visible text label.
   for(const e of nodes('span,p,strong,div,h1,h2,h3,h4,label').filter(e=>e.textContent.length<140&&/^(?:card ladder value|cl value)\b/i.test(normalize(e.textContent)))){
    const n=exactValue(withoutIcons(e));if(n>0)values.push(n);
   }
   // Actual inspected layout: the wordmark image followed by a price.
   for(const logo of nodes('img').filter(isValueLogo)){
    let p=logo.parentElement;
    for(let i=0;p&&i<5;i++,p=p.parentElement){
     if(p.textContent.length>180||/Date Sold|Best Offer|Fixed Price|Auction/i.test(txt(p)))break;
     const t=withoutIcons(p),n=exactValue(t);
     if(n>0){values.push(n);break}
    }
   }
   const uniqueValues=[...new Set(values)];return uniqueValues.length===1?uniqueValues[0]:null;
  }
  // CL Value can be rendered after the sale list in a background tab.
  const value=await waitFor(cardLadderValue,6500);
  return {ok:true,cert,grader,card:{label:title,grade},sameGrade:true,comps:comps.slice(0,3),cardLadderValue:typeof value==='number'?value:null,profileUrl:location.href};
 }catch(e){return e?.code?e:failure('page_error','The Card Ladder interface could not be read safely. No prices were imported.')}
}
