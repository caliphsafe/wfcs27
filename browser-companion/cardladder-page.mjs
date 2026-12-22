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
 const certInput=()=>unique(nodes('input').filter(e=>isInput(e)&&/cert(?:ification|ificate)?(?:\s|_|-)*(?:number|no|#|id)?/i.test(label(e))));
 const selectState=e=>e&&(e.checked||e.getAttribute('aria-checked')==='true'||e.getAttribute('aria-selected')==='true'||e.getAttribute('aria-pressed')==='true'||/^(checked|on|active|selected)$/.test(e.getAttribute('data-state')||'')||/\b(selected|active|checked)\b/.test(String(e.className))||e.querySelector('input:checked'));
 const selectNative=(s,o)=>{s.value=o.value;s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));return s.value===o.value};
 const gradeCompany=s=>new RegExp('^(?:'+(grader==='BGS'?'BGS|BECKETT(?: GRADING SERVICES)?':grader)+')$','i').test(normalize(s));
 const setInput=(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))};
 const sameGrade=e=>/^same grade(?:\s+only)?$/i.test(txt(e)||label(e));
 try{
  if(gate())return gate();
  let input=certInput();
  if(!input){
   const trigger=await waitFor(()=>unique(controls().filter(e=>/^(?:#|search by cert(?:ification)?(?: number)?|cert(?:ification)?(?: number)? search|search certificate(?: number)?)$/i.test(txt(e)||label(e))||/search by cert|cert(?:ification)? number search/i.test(e.getAttribute('aria-label')||e.getAttribute('title')||''))));
   if(!trigger)return failure('cert_control','The Card Ladder certificate search (#) could not be identified. No prices were read.');
   trigger.click();
   input=await waitFor(certInput);
  }
  if(!input)return failure('cert_input','The certificate number input could not be verified.');
  const root=input.closest('[role="dialog"],dialog,form')||input.parentElement.parentElement.parentElement;
  let chosen=false;
  for(const s of nodes('select',root)){
   const o=[...s.options].find(o=>gradeCompany(o.textContent));
   if(o){chosen=selectNative(s,o);break}
  }
  if(!chosen){
   let button=unique(controls(root).filter(e=>gradeCompany(txt(e)||label(e))));
   if(!button){
    const open=unique(controls(root).filter(e=>e.getAttribute('role')==='combobox'||/^(grading company|grader|select grader|select grading company|PSA|CGC|BGS|SGC)$/i.test(txt(e))));
    if(open){open.click();await sleep(250);button=unique(controls().filter(e=>gradeCompany(txt(e)||label(e))&&e!==open));}
   }
   if(button){button.click();chosen=true}
  }
  if(!chosen)return failure('grader_control','The requested grading company could not be selected safely.');
  setInput(input,cert);
  let exact=false;
  for(const s of nodes('select',root)){
   const o=[...s.options].find(o=>/^same grade(?: only)?$/i.test(normalize(o.textContent)));
   if(o){exact=selectNative(s,o);break}
  }
  if(!exact){const control=unique(controls(root).filter(sameGrade));if(control){if(!selectState(control))control.click();exact=!!selectState(control);}}
  const submit=unique(controls(root).filter(e=>/^(search|search cert(?:ification)?(?: number)?|lookup|look up|find card|go|submit)$/i.test(txt(e)||label(e))));
  if(!submit)return failure('submit_control','The certificate-search submit control could not be identified.');
  submit.click();
  await sleep(1100);
  if(!exact){
   const control=await waitFor(()=>unique(controls().filter(sameGrade)),8000);
   if(control){if(!selectState(control))control.click();await sleep(600);exact=!!selectState(control)}
  }
  if(!exact)return failure('same_grade','Card Ladder did not confirm the Same Grade filter. No unmatched prices were imported.');
  const money=s=>{const m=String(s).match(/(?:US\s*)?\$\s*([0-9][\d,]*(?:\.\d{1,2})?)(?!\d)/);return m?Number(m[1].replace(/,/g,'')):null};
  const date=s=>{const m=String(s).match(/\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{4}\b/i);if(!m)return null;const d=new Date(m[0]);return isNaN(d)?null:d.toISOString().slice(0,10)};
  const gradeMatch=s=>normalize(s).match(new RegExp('\\b'+(grader==='BGS'?'(?:BGS|Beckett)':grader)+'\\s*(?:[A-Z -]{0,25}\\s)?(10|[1-9](?:\\.5)?)\\b','i'));
  const collect=()=>{
   const body=txt(document.body);
   if(/no (?:matching )?(?:sales|results|cards) found|no results/i.test(body))return {empty:true};
   // Use visible sale rows only, with individually rendered prices, dates, and grades.
   const rows=nodes('tr,[role="row"],article,[data-testid*="sale" i],[class*="sale-card" i],[class*="sale-row" i],[class*="sales-card" i],[class*="sale-item" i]');
   const candidates=rows.map(e=>({e,t:txt(e)})).filter(({t})=>t.length<700&&t.length>15&&date(t)&&money(t)>0&&gradeMatch(t)&&!/(asking price|listed for|active listing|buy now)/i.test(t)&&((t.match(/\$/g)||[]).length===1));
   return candidates.filter(x=>!candidates.some(y=>x!==y&&x.e.contains(y.e)));
  };
  const found=await waitFor(()=>{const a=collect();return a.empty||a.length?a:null},18000);
  if(found?.empty)return failure('not_found','No matching Card Ladder sale records were returned.');
  if(!found?.length)return failure('sale_rows','Card Ladder returned no individually verifiable dated sale rows. No prices were imported.');
  // Require evidence of the searched certification and grade in the result context, not merely an input value.
  const context=nodes('h1,h2,h3,[role="heading"],[class*="cert-result" i],[class*="card-title" i],[class*="card-name" i],[class*="card-detail" i],[class*="search-summary" i]').filter(e=>!found.some(r=>r.e.contains(e))).map(txt).filter(Boolean);
  const certContext=context.find(t=>t.includes(cert))||nodes('span,p,strong').map(txt).find(t=>t.length<220&&new RegExp('(?:cert(?:ification)?(?: number)?|#)\\s*[:#]?\\s*'+cert.replace(/[-]/g,'\\-')+'\\b','i').test(t));
  if(!certContext)return failure('cert_match','The displayed results did not explicitly identify the searched certification number.');
  const gradeContext=context.find(t=>gradeMatch(t))||certContext;
  const gm=gradeMatch(gradeContext);
  if(!gm)return failure('grade_match','The matched card grade could not be verified.');
  const grade=grader+' '+gm[1];
  let title=context.find(t=>t.length>10&&t.length<220&&gradeMatch(t)&&!/^sales history|^search|^cert/i.test(t));
  if(!title)title=context.find(t=>t.length>12&&t.length<180&&/\b(?:19|20)\d{2}\b/.test(t)&&!date(t));
  if(!title)return failure('card_match','The matched card title could not be verified.');
  // The UI must show exact-grade records and newest-first ordering. Never substitute other grades.
  const comps=[];const seen=new Set();
  for(const {e,t} of found){
   if(gradeMatch(t)?.[1]!==gm[1])return failure('mixed_grade','Card Ladder displayed a different grade among the sales.');
   const price=money(t),d=date(t);
   const link=nodes('a[href]',e).map(a=>a.href).find(h=>{try{return new URL(h).origin==='https://app.cardladder.com'&&!/\/sales-history\/?$/.test(new URL(h).pathname)}catch{return false}})||null;
   const key=link||d+'|'+price+'|'+t;
   if(seen.has(key))continue;seen.add(key);
   comps.push({price,date:d,grade,platform:'Recorded sale',url:link});
  }
  if(comps.some((c,i)=>i>0&&c.date>comps[i-1].date))return failure('sale_order','The visible sales were not newest first. No prices were imported.');
  const valueLabels=nodes('span,p,strong,div').filter(e=>/^(card ladder value|cl value)\s*:?\s*(?:US\s*)?\$[\d,.]+$/i.test(txt(e)));
  const values=[...new Set(valueLabels.map(e=>money(txt(e))).filter(x=>x>0))];
  return {ok:true,cert,grader,card:{label:title,grade},sameGrade:true,comps:comps.slice(0,3),cardLadderValue:values.length===1?values[0]:null,profileUrl:location.href};
 }catch(e){return e?.code?e:failure('page_error','The Card Ladder interface could not be read safely. No prices were imported.')}
}
